# K2: реки — граф осевых линий с направлением течения и порядком Штралера.
# Вход: umap/rivers.npy (маска рек), umap/masks.npz (суша), terrain/height.png, umap/rivers_big.npy (основное русло больших рек, mkrivvec.py).
# Шаги: скелет → граф (узлы — концы и развилки, рёбра — цепочки пикселей) → удаление обрывков короче 5 px → достройка разрывов до 6 px
#       по направлению → сток (море; у замкнутых систем — самая низкая точка) → направление течения → порядок Штралера → ширина.
# Ширина — px экрана при 4×: малые 1,5–3 (растут с порядком), большие (по big_rivers.json) — 5–9, продолжение той же линии.
# Устья дотягиваются до воды. Выход: ../rivers.json {'edges': [{'p': [x0,y0,…] вниз по течению, 'o': порядок, 'b': 0/1, 'w': ширина}]},
#        umap/rivgraph.npy (uint8: 1 малая река, 2 большая) — для сетки передвижения и деревьев по берегам.
# Запуск после mkrivvec.py: python3 -I mkrivgraph.py ..
import os, sys, json, heapq
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from skimage.morphology import skeletonize
SP = os.path.dirname(os.path.abspath(__file__)) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else SP + '..'
m = np.load(SP + 'umap/masks.npz'); land = m['land']; H, W = land.shape
rv = np.load(SP + 'umap/rivers.npy') > 46
bigm = nd.binary_dilation(np.load(SP + 'umap/rivers_big.npy'), iterations=2)
hgt = nd.gaussian_filter(np.asarray(Image.open(SP + 'terrain/height.png')).astype(np.float32), 2)
sea = ~land
seaD = nd.distance_transform_edt(~sea)
sk = skeletonize(rv & land)
OFF = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]
def deg_map(s):
    d = nd.convolve(s.astype(np.uint8), np.ones((3, 3), np.uint8), mode='constant') - 1; d[~s] = 0; return d
# ---------- граф из скелета ----------
def plen(p): return sum(np.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) for i in range(len(p) - 1))
def graph(s):   # узлы — концы и развилки (соседние пиксели развилки — один узел), рёбра — цепочки пикселей между узлами
    dg = deg_map(s); node = s & (dg != 2)
    lab_, n_ = nd.label(node & (dg >= 3), structure=np.ones((3, 3)))
    nid = -np.ones((H, W), np.int32); nid[lab_ > 0] = lab_[lab_ > 0] - 1
    ey, ex = np.nonzero(node & (dg < 3)); nid[ey, ex] = n_ + np.arange(len(ey))
    nn = n_ + len(ey); sx_ = np.zeros(nn); sy_ = np.zeros(nn); cnt = np.zeros(nn)
    yy_, xx_ = np.nonzero(nid >= 0); np.add.at(sx_, nid[yy_, xx_], xx_); np.add.at(sy_, nid[yy_, xx_], yy_); np.add.at(cnt, nid[yy_, xx_], 1)
    nodes = [(int(round(sx_[k] / cnt[k])), int(round(sy_[k] / cnt[k]))) for k in range(nn)]
    seen = np.zeros((H, W), bool); edges = []
    for y0, x0 in zip(yy_, xx_):   # из каждого пикселя узла — в каждого соседа-«не узел»
        k = int(nid[y0, x0])
        for dy, dx in OFF:
            y, x = y0 + dy, x0 + dx
            if not (0 <= y < H and 0 <= x < W) or not s[y, x] or nid[y, x] >= 0 or seen[y, x]: continue
            pts = [(int(x0), int(y0))]; py, px = y0, x0; cy, cx = y, x; end = -1
            while True:
                seen[cy, cx] = True; pts.append((int(cx), int(cy))); nxt = None
                for ey2, ex2 in OFF:
                    qy, qx = cy + ey2, cx + ex2
                    if (qy, qx) == (py, px) or not (0 <= qy < H and 0 <= qx < W) or not s[qy, qx]: continue
                    if nid[qy, qx] >= 0 and not (nid[qy, qx] == k and len(pts) < 3): end = int(nid[qy, qx]); pts.append((int(qx), int(qy))); nxt = None; break
                    if nid[qy, qx] < 0 and not seen[qy, qx]: nxt = (qy, qx)
                if end >= 0 or nxt is None: break
                py, px = cy, cx; cy, cx = nxt
            if end < 0: nodes.append((int(cx), int(cy))); end = len(nodes) - 1
            if end == k and plen(pts) < 6: continue   # крошечная петля у развилки
            edges.append([k, end, pts])
    # соседние узлы без пикселей между ними — короткое ребро (один раз на пару)
    pairs = set()
    for y0, x0 in zip(yy_, xx_):
        for dy, dx in OFF:
            y, x = y0 + dy, x0 + dx
            if 0 <= y < H and 0 <= x < W and nid[y, x] >= 0 and nid[y, x] != nid[y0, x0]:
                pr = (min(int(nid[y, x]), int(nid[y0, x0])), max(int(nid[y, x]), int(nid[y0, x0])))
                if pr not in pairs: pairs.add(pr); edges.append([int(nid[y0, x0]), int(nid[y, x]), [(int(x0), int(y0)), (int(x), int(y))]])
    return nodes, edges
# ---------- обрывки короче 5 px (висячие рёбра), несколько проходов ----------
for it in range(4):
    nodes, edges = graph(sk)
    deg = np.zeros(len(nodes), int)
    for a, b, p in edges: deg[a] += 1; deg[b] += 1
    cut = 0
    for a, b, p in edges:
        if (deg[a] == 1) != (deg[b] == 1) and plen(p) < 5 and min(seaD[y, x] for x, y in p) > 3:   # висячий обрывок (не устье)
            tip = p if deg[b] == 1 else p[::-1]   # от узла к висячему концу
            for x, y in tip[1:]: sk[y, x] = False
            cut += 1
    if not cut: break
# ---------- достройка разрывов до 6 px по направлению ----------
nodes, edges = graph(sk)
deg = np.zeros(len(nodes), int)
for a, b, p in edges: deg[a] += 1; deg[b] += 1
lab, _ = nd.label(sk, structure=np.ones((3, 3)))
joins = 0; dr = Image.fromarray(sk.astype(np.uint8) * 255); dd = ImageDraw.Draw(dr)
sy, sx = np.nonzero(sk)
for a, b, p in edges:
    for end, pts in ((a, p), (b, p[::-1])):
        if deg[end] != 1: continue
        x, y = pts[0]; tail = pts[1:6] if len(pts) > 2 else pts[1:]
        if not tail or seaD[y, x] <= 3: continue
        tx, ty = x - np.mean([q[0] for q in tail]), y - np.mean([q[1] for q in tail]); L = np.hypot(tx, ty)
        if L < 0.5: continue
        tx, ty = tx / L, ty / L
        sel = (np.abs(sx - x) <= 10) & (np.abs(sy - y) <= 10)
        best = None   # по направлению — до 10 px (≤ 60°); в любую сторону — до 5 px: висячий конец у другой реки впадает в неё
        for qx, qy in zip(sx[sel], sy[sel]):
            if lab[qy, qx] == lab[y, x]: continue
            vx, vy = qx - x, qy - y; d = np.hypot(vx, vy)
            if d < 1 or d > 10: continue
            if d > 5 and (vx * tx + vy * ty) / d < 0.5: continue
            sc_ = d - (vx * tx + vy * ty) / d * 2   # предпочтение — вперёд по течению
            if best is None or sc_ < best[0]: best = (sc_, qx, qy)
        if best: dd.line([(x, y), (best[1], best[2])], fill=255, width=1); joins += 1
sk = skeletonize(np.asarray(dr) > 0)
# ---------- устья: висячий конец у моря — дотянуть до воды ----------
nodes, edges = graph(sk)
deg = np.zeros(len(nodes), int)
for a, b, p in edges: deg[a] += 1; deg[b] += 1
_, (iy, ix) = nd.distance_transform_edt(~sea, return_indices=True)
mouth = set()
for k, (x, y) in enumerate(nodes):
    if deg[k] == 1 and seaD[y, x] <= 12: mouth.add(k)   # устье: до 12 px от моря — дотягивается до воды
# ---------- сток и направление: расстояние по графу до стока ----------
adj = [[] for _ in nodes]
for e, (a, b, p) in enumerate(edges): L = plen(p); adj[a].append((b, e, L)); adj[b].append((a, e, L))
dist = np.full(len(nodes), np.inf); comp = -np.ones(len(nodes), int); c = 0
for s0 in range(len(nodes)):   # компоненты связности графа
    if comp[s0] >= 0: continue
    st = [s0]; comp[s0] = c
    while st:
        u = st.pop()
        for v, e, L in adj[u]:
            if comp[v] < 0: comp[v] = c; st.append(v)
    c += 1
sinks = set(mouth)
for ci in range(c):
    mem = np.nonzero(comp == ci)[0]
    if not any(k in sinks for k in mem):   # нет выхода к морю — сток в самой низкой точке (озеро, впадение в большую реку)
        sinks.add(int(min(mem, key=lambda k: hgt[nodes[k][1], nodes[k][0]])))
par = {}
pq = [(0.0, k) for k in sinks]
for d0, k in pq: dist[k] = 0
heapq.heapify(pq)
while pq:
    d0, u = heapq.heappop(pq)
    if d0 > dist[u]: continue
    for v, e, L in adj[u]:
        if d0 + L < dist[v]: dist[v] = d0 + L; par[v] = e; heapq.heappush(pq, (d0 + L, v))
# петли русел: ребро вне дерева кратчайших путей к стоку замыкает петлю — короткие (< 10 px) и петли на себя убираются (река не раздваивается)
tree = set(par.values()); drop = {e for e, (a, b, p) in enumerate(edges) if e not in tree and (a == b or plen(p) < 10)}
edges = [ed for e, ed in enumerate(edges) if e not in drop]
adj = [[] for _ in nodes]
for e, (a, b, p) in enumerate(edges): L = plen(p); adj[a].append((b, e, L)); adj[b].append((a, e, L))
print('убрано коротких петель', len(drop))
# ---------- порядок Штралера: от дальних узлов к стоку ----------
down = {}   # ребро → (верхний узел, нижний узел)
for e, (a, b, p) in enumerate(edges): down[e] = (a, b) if dist[a] >= dist[b] else (b, a)
inc = [[] for _ in nodes]
for e, (u, d) in down.items(): inc[d].append(e)
order = np.zeros(len(edges), int)
for u in sorted(range(len(nodes)), key=lambda k: -dist[k]):
    ins = [order[e] for e in inc[u]]
    o = 1 if not ins else (max(ins) + 1 if ins.count(max(ins)) >= 2 else max(ins))
    for v, e, L in adj[u]:
        if down[e][0] == u: order[e] = max(order[e], o)
# U9: малые реки — только длиннее ~40 px карты или впадающие прямо в море (озеро) или в большую реку; остальные убираются (и из сетки — бродов нет).
# Сеть малых рёбер делится на «реки»: на слиянии продолжается приток с самой длинной главной цепью вверх, остальные там кончаются.
MINLEN = 40
isbig0 = {e: np.mean([bigm[y, x] for x, y in p]) > 0.5 for e, (a, b, p) in enumerate(edges)}
outs = [[] for _ in nodes]
for e, (u, d) in down.items(): outs[u].append(e)
ML = {}
for u in sorted(range(len(nodes)), key=lambda k: -dist[k]):   # от истоков к стоку: длина главной цепи над ребром
    up_ = max([ML[e] for e in inc[u] if not isbig0[e]] or [0.0])
    for e in outs[u]: ML[e] = plen(edges[e][2]) + up_
main_in = {}   # узел → главный малый приток (продолжается вниз)
for u in range(len(nodes)):
    sm = [e for e in inc[u] if not isbig0[e]]
    if sm and any(not isbig0[f] for f in outs[u]): main_in[u] = max(sm, key=lambda e: ML[e])
sid = {}; streams = []   # река: [рёбра], длина, конец ('sea' | 'big' | номер реки-приёмника по ребру ниже)
for e in range(len(edges)):
    if isbig0[e] or main_in.get(down[e][1]) == e: continue   # не конец реки
    d = down[e][1]; k = len(streams); chain = []; x = e
    while True:
        chain.append(x); sid[x] = k; u = down[x][0]
        if u in main_in and main_in[u] in sid: break
        if u not in main_in: break
        x = main_in[u]
    if d in sinks: term = 'sea'
    elif any(isbig0[f] for f in outs[d] + inc[d]): term = 'big'
    else: term = next((f for f in outs[d] if not isbig0[f]), None)
    streams.append([chain, ML[e], term])
kept = lambda k: streams[k][2] in ('sea', 'big', None) or streams[k][1] >= MINLEN   # длинный приток не может впадать в короткую реку: у приёмника главная цепь длиннее
dropE = {e for k, (ch, L, t) in enumerate(streams) if not kept(k) for e in ch}
print('U9: малых рек', len(streams), 'убрано', sum(1 for k in range(len(streams)) if not kept(k)), 'рёбер', len(dropE))
def rdp(p, eps):
    if len(p) < 3: return p
    a, b = np.array(p[0], float), np.array(p[-1], float); ab = b - a; L = np.hypot(*ab) or 1
    d = [abs(ab[0] * (q[1] - a[1]) - ab[1] * (q[0] - a[0])) / L for q in p[1:-1]]; i = int(np.argmax(d)) + 1
    return rdp(p[:i + 1], eps)[:-1] + rdp(p[i:], eps) if d[i - 1] > eps else [p[0], p[-1]]
omax = max(1, int(order.max()))
# большие реки: ширина растёт к устью плавно — по расстоянию до стока вдоль графа (5 px у верховья → 9 у устья), а не по Штралеру (в протоках он скачет)
isbig = {e: np.mean([bigm[y, x] for x, y in p]) > 0.5 for e, (a, b, p) in enumerate(edges)}
dmaxc = {}
for e, (a, b, p) in enumerate(edges):
    if isbig[e]: u_ = down[e][0]; dmaxc[comp[u_]] = max(dmaxc.get(comp[u_], 0), dist[u_] if np.isfinite(dist[u_]) else 0)
OD_ = np.load(SP + 'umap/outerD0.npy') if os.path.exists(SP + 'umap/outerD0.npy') else None
out = []; ras = Image.new('L', (W, H), 0); dr2 = ImageDraw.Draw(ras)
for e, (a, b, p) in enumerate(edges):
    if e in dropE: continue
    if os.path.exists(SP + 'umap/outerD.npy') and min(OD_[min(H - 1, y), min(W - 1, x)] for x, y in p) > 55: continue   # U8: за полосой края — без рек
    u, d = down[e]; pts = p if a == u else p[::-1]
    big = isbig[e]
    if d in mouth:   # устье — до ближайшей воды
        x, y = pts[-1]; pts = pts + [(int(ix[y, x]), int(iy[y, x]))]
    P_ = np.array([(x + 0.5, y + 0.5) for x, y in pts], np.float64)
    # стыки без зазоров: концы ребра — ровно в центрах узлов (у развилки все рёбра сходятся в одну точку), устье — до воды
    P_[0] = (nodes[u][0] + 0.5, nodes[u][1] + 0.5)
    if d not in mouth: P_[-1] = (nodes[d][0] + 0.5, nodes[d][1] + 0.5)
    if len(P_) == 1: P_ = np.vstack([P_, P_])
    for _ in range(30 if big else 2):   # сглаживание (большие реки — сильнее: ровная лента) лесенки скелета (концы на месте — стыки и устья не расходятся), затем лёгкое упрощение
        if len(P_) > 2: P_[1:-1] = (P_[:-2] + 2 * P_[1:-1] + P_[2:]) / 4
    q = rdp([tuple(t) for t in P_], 0.25)
    o = int(order[e])
    dd_ = dist[d] if np.isfinite(dist[d]) else 0
    w = round(9 - 4 * min(1, dd_ / max(1.0, dmaxc.get(comp[d], 1))), 2) if big else round(1.5 + 1.5 * min(1, (o - 1) / max(1, min(omax, 5) - 1)), 2)
    out.append({'p': [round(float(v), 1) for pt in q for v in pt], 'o': o, 'b': int(big), 'w': w})
    dr2.line([(x + 0.5, y + 0.5) for x, y in pts], fill=2 if big else 1, width=2 if big else 1)
json.dump({'_': 'Реки (mkrivgraph.py): рёбра графа вниз по течению; o — порядок Штралера, b — большая река, w — ширина в px экрана при 4×', 'edges': out},
          open(OUT + '/rivers.json', 'w'), ensure_ascii=False, separators=(',', ':'))
np.save(SP + 'umap/rivgraph.npy', np.asarray(ras))
from collections import Counter
print('рёбер', len(out), 'узлов', len(nodes), 'компонент', c, 'устьев', len(mouth), 'достроено разрывов', joins, 'порядки', sorted(Counter(r['o'] for r in out).items()),
      'больших рёбер', sum(r['b'] for r in out), 'КБ', os.path.getsize(OUT + '/rivers.json') // 1024)
