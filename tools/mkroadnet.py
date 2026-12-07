# U2: дорожная сеть на старт 1261 г.
#   уровни: 0 — без дорог, 1 — тропа, 2 — грунтовая, 3 — тракт, 4 — мощёная; state decay — работает на уровень ниже (до восстановления).
#   исторические дороги — tools/roads_hist.json (точки [lon, lat]); между точками — дешевейший путь по растру проходимости (umap/movecost_base.npz, mkmovecost.py);
#   тропы — между поселениями соседних провинций (MAPINFO.padj: суша и перевалы), дешевейший путь; уже проложенные дороги — вдвое дешевле (пути сходятся).
#   U4: через каждый перевал (umap/passes.json) проходит дорога или тропа: если рядом с седловиной сети нет — тропа «поселение — край — седловина — край — поселение».
# Наложения не дублируются: путь делится на «новые» куски (пиксели, ещё не занятые сетью), их и рисуем; порядок — от высшего действующего уровня к тропам.
# Выход: ../roadnet.json — seg: [уровень, упадок 0/1, [x0,y0,dx,dy…] ×10] (сглаживание Чайкина, px карты); links: тропы соседей [провА, провБ, длина px];
#        passes: [x, y, угол дороги] на каждую запись umap/passes.json; umap/roadlvl.npy — действующий уровень в px (бит 3 — упадок).
# Запуск: после mkmovecost.py (база), затем mkgrid.py и снова mkmovecost.py (дороги в растр и сетку).
import os, sys, json
import numpy as np
from skimage.graph import MCP_Geometric
from scipy import ndimage as nd
SP = os.path.dirname(os.path.abspath(__file__)) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else SP + '..'
B = np.load(SP + 'umap/movecost_base.npz'); byte, big = B['byte'], B['big']; H, W = byte.shape
cost = byte.astype(np.float32) / 20; cost[(byte == 255) & ~big] = np.inf; cost[byte == 0] = np.inf
# П1: дорога не выходит за берег — запрет ближе 1,8 px карты к видимой воде (umap/landvis.npz), у самой кромки (до 3 px) — дороже
VIS = np.load(SP + 'umap/landvis.npz')['vis']; v1 = VIS.reshape(H, 2, W, 2).mean((1, 3)) > 0.5
DC = nd.distance_transform_edt(v1); bigd = nd.binary_dilation(big, iterations=1) & (byte > 0)
cost[(DC < 1.8) & ~bigd] = np.inf; cost[(DC >= 1.8) & (DC < 3)] *= 1.5
# П2: горы — только через перевалы: проходимые горы для дороги втрое дороже, круг r = 8 у седловины перевала — вдвое дешевле
TC = np.load(SP + 'umap/tclass.npy'); PS = json.load(open(SP + 'umap/passes.json'))
pd_ = np.zeros((H, W), bool); yy_, xx_ = np.mgrid[-8:9, -8:9]; dsk = np.hypot(yy_, xx_) <= 8
for q in PS:
    cx_, cy_ = int(q[2]), int(q[3]); pd_[max(0, cy_ - 8):cy_ + 9, max(0, cx_ - 8):cx_ + 9] |= dsk[max(0, 8 - cy_):17 - max(0, cy_ + 9 - H), max(0, 8 - cx_):17 - max(0, cx_ + 9 - W)]
mt_ = (((TC & 4) > 0) & (TC != 255)) | (byte >= 45) & (byte < 255)
cost[mt_ & ~pd_] *= 3; cost[pd_ & np.isfinite(cost)] *= 0.5
# большая река без моста — переправа «паромом»: лента реки +1 px (без «просачивания» по диагонали), ≈ 125 на переход
cost[bigd] = 25.0
FIT = json.load(open(SP + 'umap/fit.json')); KF = W / FIT.get('W', 2000); L0, SXF, P0, SYF = FIT['p'][0], FIT['p'][1] * KF, FIT['p'][2], FIT['p'][3] * KF
topx = lambda lo, la: ((lo - L0) * SXF, (P0 - la) * SYF)
ok = np.isfinite(cost) & (byte < 255) & ~bigd
_, (iy, ix) = nd.distance_transform_edt(~ok, return_indices=True)
snap = lambda x, y: (int(iy[int(np.clip(y, 0, H - 1)), int(np.clip(x, 0, W - 1))]), int(ix[int(np.clip(y, 0, H - 1)), int(np.clip(x, 0, W - 1))]))
lvl = np.zeros((H, W), np.uint8); net = np.zeros((H, W), bool); SID = np.full((H, W), -1, np.int32)   # номер отрезка под пикселем
def route(a, b, m0=40):   # a, b — (y, x); путь пикселей
    for m in (max(m0, int(0.5 * np.hypot(a[0] - b[0], a[1] - b[1]))), 300):
        y0, x0 = max(0, min(a[0], b[0]) - m), max(0, min(a[1], b[1]) - m); y1, x1 = min(H, max(a[0], b[0]) + m + 1), min(W, max(a[1], b[1]) + m + 1)
        c = cost[y0:y1, x0:x1].copy(); c[net[y0:y1, x0:x1]] *= 0.5
        mcp = MCP_Geometric(c, fully_connected=True); cc, _ = mcp.find_costs([(a[0] - y0, a[1] - x0)], [(b[0] - y0, b[1] - x0)])
        if np.isfinite(cc[b[0] - y0, b[1] - x0]): return [(y + y0, x + x0) for y, x in mcp.traceback((b[0] - y0, b[1] - x0))]
    return None
def rdp(p, eps):
    if len(p) < 3: return p
    a, b = p[0], p[-1]; ab = b - a; L = np.hypot(*ab)
    d = np.hypot(*(p[1:-1] - a).T) if L < 1e-6 else np.abs(ab[0] * (p[1:-1, 1] - a[1]) - ab[1] * (p[1:-1, 0] - a[0])) / L; i = int(np.argmax(d)) + 1
    return np.vstack([rdp(p[:i + 1], eps)[:-1], rdp(p[i:], eps)]) if d[i - 1] > eps else np.vstack([a, b])
def chaikin(p, it=2):
    for _ in range(it):
        if len(p) < 3: return p
        q = np.empty((2 * (len(p) - 1), 2)); q[0::2] = 0.75 * p[:-1] + 0.25 * p[1:]; q[1::2] = 0.25 * p[:-1] + 0.75 * p[1:]; p = np.vstack([p[:1], q, p[-1:]])
    return p
SEG = []
def add(path, lev, dec):   # новые куски пути → отрезки сети
    eff = max(1, lev - dec); runs = []; cur = []
    for i, (y, x) in enumerate(path):
        if not net[y, x]: cur.append(i)
        elif cur: runs.append(cur); cur = []
    if cur: runs.append(cur)
    for r in runs:
        i0, i1 = max(0, r[0] - 1), min(len(path) - 1, r[-1] + 1)   # на пиксель внахлёст — стык с сетью
        if i1 - i0 < 1: continue
        p = np.array([(x + 0.5, y + 0.5) for y, x in path[i0:i1 + 1]], np.float64)
        q = np.round(chaikin(rdp(p, 0.6)) * 10).astype(np.int64)
        for y, x in path[r[0]:r[-1] + 1]: SID[y, x] = len(SEG)
        SEG.append([int(lev), int(dec), [int(q[0, 0]), int(q[0, 1])] + np.diff(q, axis=0).ravel().astype(int).tolist()])
    for y, x in path:
        net[y, x] = True; v = eff | (8 if dec else 0)
        if (lvl[y, x] & 7) < eff: lvl[y, x] = v
RH = json.load(open(SP + 'roads_hist.json'))['roads']
order = sorted(RH, key=lambda r: -(r['level'] - (r['state'] == 'decay')))
nh = 0; HPX = []
for r in order:
    pts = [snap(*topx(lo, la)) for lo, la in r['points']]
    for a, b in zip(pts[:-1], pts[1:]):
        p = route(a, b)
        if p: add(p, r['level'], 1 if r['state'] == 'decay' else 0); nh += 1; HPX.append(p)
        else: print('нет пути', r['name'], a, b)
MI = json.load(open(SP + 'mapinfo3.json')); P = MI['provs']
S = json.load(open(SP + 'settlements.json'))['settlements']; site = {s['prov']: snap(s['x'], s['y']) for s in S}
for k, pv in enumerate(P): site.setdefault(k, snap(pv[1], pv[2]))
LINKS = []; nt = 0; LPX = []
for a, b, t in MI['padj']:
    if t not in ('land', 'pass'): continue
    p = route(site[a], site[b])
    if not p: continue
    add(p, 1, 0); nt += 1; LPX.append(p); q = np.round(rdp(np.array([(x + 0.5, y + 0.5) for y, x in p], np.float64), 1.2)).astype(int); LINKS.append([a, b, len(p), q.ravel().tolist()])   # U10: путь тропы — для улучшения дороги
# U4: через каждый перевал — дорога или тропа
PS = json.load(open(SP + 'umap/passes.json')); PO = []; nfix = 0
sy, sx = np.array([v[0] for v in site.values()]), np.array([v[1] for v in site.values()])
for q in PS:
    cx, cy = q[2], q[3]; y0, x0 = int(cy) - 4, int(cx) - 4
    if not net[max(0, y0):y0 + 9, max(0, x0):x0 + 9].any():
        e1, e2, c = snap(q[4], q[5]), snap(q[6], q[7]), snap(cx, cy)
        n1 = int(np.argmin((sy - e1[0]) ** 2 + (sx - e1[1]) ** 2)); n2 = int(np.argmin((sy - e2[0]) ** 2 + (sx - e2[1]) ** 2))
        legs = [((sy[n1], sx[n1]), e1), (e1, c), (c, e2), (e2, (sy[n2], sx[n2]))]; full = []
        for u, v in legs:
            p = route((int(u[0]), int(u[1])), (int(v[0]), int(v[1])))
            if p: full += p
        if full: add(full, 1, 0); nfix += 1
    ys, xs = np.nonzero(net[max(0, int(cy) - 12):int(cy) + 13, max(0, int(cx) - 12):int(cx) + 13])
    if len(ys):
        k = int(np.argmin((ys + max(0, int(cy) - 12) - cy) ** 2 + (xs + max(0, int(cx) - 12) - cx) ** 2)); ry, rx = ys[k] + max(0, int(cy) - 12), xs[k] + max(0, int(cx) - 12)
        w_ = net[max(0, ry - 3):ry + 4, max(0, rx - 3):rx + 4]; yy, xx = np.nonzero(w_)
        ang = float(np.arctan2(*np.linalg.eigh(np.cov(np.vstack([xx, yy])))[1][:, 1][::-1])) if len(yy) > 2 else 0.0
        PO.append([round(float(rx) + 0.5, 1), round(float(ry) + 0.5, 1), round(ang, 2)])
    else: PO.append([cx, cy, 0.0])
# U10: какие связи (тропы соседей) идут по историческому отрезку — его видимый уровень в игре следует за их упадком
NH = sum(1 for s_ in SEG if s_[0] >= 2); cov = [dict() for _ in SEG]
for li, p in enumerate(LPX):
    ids_ = SID[tuple(np.array(p).T)]
    for sid, c in zip(*np.unique(ids_[ids_ >= 0], return_counts=True)):
        if SEG[sid][0] >= 2: cov[sid][li] = int(c)
npx = np.bincount(SID[SID >= 0], minlength=len(SEG))
for sid, s_ in enumerate(SEG):
    if s_[0] >= 2: s_.append([li for li, c in cov[sid].items() if c >= 0.5 * npx[sid]])
# паромы: где путь сети пересекает большую реку без моста — середина перехода, угол пути
FER = []
for p in [*LPX, *HPX]:
    a = np.array(p); on_ = bigd[a[:, 0], a[:, 1]]
    if not on_.any(): continue
    d_ = np.diff(np.concatenate([[0], on_.astype(np.int8), [0]])); st_, en_ = np.nonzero(d_ == 1)[0], np.nonzero(d_ == -1)[0]
    for i0, i1 in zip(st_, en_):
        if not big[a[i0:i1, 0], a[i0:i1, 1]].any(): continue
        m_ = (i0 + i1 - 1) // 2; j0, j1 = max(0, i0 - 3), min(len(a) - 1, i1 + 2)
        fx, fy = float(a[m_, 1]) + 0.5, float(a[m_, 0]) + 0.5
        if any(np.hypot(fx - f[0], fy - f[1]) < 8 for f in FER): continue
        FER.append([round(fx, 1), round(fy, 1), round(float(np.arctan2(a[j1, 0] - a[j0, 0], a[j1, 1] - a[j0, 1])), 2)])
np.save(SP + 'umap/roadlvl.npy', lvl)
json.dump({'_': 'Дорожная сеть (mkroadnet.py): seg — [уровень 1–4, упадок 0/1, точки ×10 (первая пара — абсолютная, далее приращения), (у уровня ≥ 2) номера связей links, идущих по отрезку]; ferries — паромы [x, y, угол пути]; links — тропы соседних провинций [провА, провБ, длина px, точки пути x,y…]; passes — место сторожевой башни у дороги [x, y, угол дороги]',
           'levels': {'0': 'без дорог', '1': 'тропа', '2': 'грунтовая дорога', '3': 'тракт', '4': 'мощёная дорога'},
           'mult': [1.0, 1.0, 1.15, 1.3, 1.5], 'seg': SEG, 'links': LINKS, 'passes': PO, 'ferries': FER}, open(OUT + '/roadnet.json', 'w'), ensure_ascii=False, separators=(',', ':'))
from collections import Counter
print('U2: участков исторических дорог', nh, 'троп', nt, 'перевалов дополнено', nfix, 'паромов', len(FER), 'отрезков', len(SEG), 'по уровням', sorted(Counter((s[0], s[1]) for s in SEG).items()),
      'px сети', int(net.sum()), 'КБ', os.path.getsize(OUT + '/roadnet.json') // 1024)
