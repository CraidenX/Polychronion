# Z1–Z3, Z5, AA4: проходимость 1 px, проверка связности, граф кусков 16×16 для поиска пути, растр «видимой высоты» холмов.
# Запуск — в конце сборки (после mkgrid.py, mkroadnet.py, mkroadclear.py): python3 -I mknav.py ..   →   ../nav.bin, tools/nav_report.txt
#
# Проходимость (Z1):
#   — всё, что нарисовано горой (массивы, бурые горы, вершины, уникальные горы), непроходимо; щели между соседними горами
#     до ~6 px закрываются (замыкание), кроме дорог; проход — только перевалами (umap/passes.json): коридор 5 px по самой
#     низкой седловине (height.png) между ближайшими проходимыми точками по обе стороны хребта;
#   — большие реки (umap/rivgraph.npy == 2, утолщены до 3 px) непроходимы, кроме мостов (bridges.json) и паромов (roadnet.ferries);
#     малые реки — броды (остановка MOVE.ford), линия утолщена крестом, чтобы её нельзя было «перешагнуть» по диагонали;
#   — море непроходимо, кроме проливов (флаг 64 сетки: переправа на лодках, остановка 1 день);
#   — вне игровой зоны — непроходимо.
# Скорость: множители местности как в MOVE.mult; лес — только там, где нарисованы деревья (AA4: полог и опушка массива umap/massif.npy,
#   следы деревьев-спрайтов); горы-класс без нарисованных гор — «проходимые горы» (0,4). Множитель местности сглажен гауссом ~3 px
#   (нормированно, только по проходимому; непроходимое не трогается); дороги накладываются после сглаживания, как в 3_core.js.
# Связность (Z2): каждое поселение должно быть достижимо от центра своей провинции и от главной части своего острова;
#   замкнутый карман — пробивается перевал по самой низкой седловине, всё записывается в nav_report.txt.
# Граф (Z3): квадраты 16×16 px, в каждом — связные куски проходимого (8 соседей); узел на кусок; ребро — между касающимися кусками
#   соседних квадратов. Вес ребра считает игра (по центрам кусков и средней стоимости).
# Видимая высота (Z5): над каждым холмом-спрайтом — купол от 0 у кромки подножия до видимой высоты рисунка на вершине,
#   плюс небольшая добавка из height.png, сглажено; байт = px × 8.
# nav.bin: 'NAV1', u32 W, H, SQ, N (узлов), E (рёбер), затем zlib(deflate) одного блока:
#   cost u8[W·H] (0 — непроходимо, 1–254 — стоимость шага × 20, т. е. 20 / множитель), flags u8[W·H] (1 брод, 2 мост, 4 перевал, 8 пролив, 16 паром, 32 непроходимая суша),
#   lift u8[W·H], cx u16[N] (×8), cy u16[N] (×8), ncost u8[N] (средняя стоимость куска), nflag u8[N] (ИЛИ флагов), off u32[N+1], tgt u32[E].
import os, sys, json, zlib, struct, time
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from skimage.graph import route_through_array
T0 = time.time()
SP = os.path.dirname(os.path.abspath(__file__)) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else SP + '..'
MULT = {'plain': 1.0, 'hills': 0.75, 'forest': 0.5, 'mountains': 0.4, 'swamp': 0.4, 'desert': 0.7, 'steppe': 1.0}
RMUL = np.array([1.0, 1.0, 1.15, 1.3, 1.5], np.float32)
F_FORD, F_BRIDGE, F_PASS, F_STRAIT, F_FERRY = 1, 2, 4, 8, 16
SQ = 16
CLOSE_R = int(os.environ.get("CLOSE_R", 6))   # щели между горами до ~2·R px закрываются
m = np.load(SP + 'umap/masks.npz'); land = m['land']; H, W = land.shape
tc = np.load(SP + 'umap/tclass.npy')
HM = np.asarray(Image.open(SP + 'terrain/height.png').convert('L')).astype(np.float32)
REP = []
def disk(r):
    y, x = np.mgrid[-r:r + 1, -r:r + 1]; return x * x + y * y <= r * r + 0.5
# --- местность (без леса и гор — они по рисунку)
mult = np.full((H, W), MULT['plain'], np.float32)
for bit, k in ((64, 'steppe'), (32, 'desert'), (1, 'hills'), (4, 'mountains'), (8, 'mountains'), (16, 'swamp')):
    sel = ((tc & bit) > 0) & (tc != 255); mult[sel] = np.minimum(mult[sel], MULT[k])
TSJ = json.load(open(OUT + '/terrain_sprites.json')); S = TSJ['sets']
lay = {k: Image.new('L', (W, H), 0) for k in ('tree', 'forest', 'hill', 'rock', 'mtn')}
drw = {k: ImageDraw.Draw(v) for k, v in lay.items()}
KIND = {'tree': 'tree', 'forest': 'forest', 'hill': 'hill', 'rock': 'rock', 'mountain': 'mtn', 'impass': 'mtn', 'landmark': 'mtn'}
def ell(d, x, y, rx, ry, ang):
    t = np.radians(ang); c, s_ = np.cos(t), np.sin(t)
    pts = [(x + rx * np.cos(a) * c - ry * np.sin(a) * s_, y + rx * np.cos(a) * s_ + ry * np.sin(a) * c) for a in np.linspace(0, 2 * np.pi, 20, endpoint=False)]
    d.polygon(pts, fill=255)
HILLS = []
for set_, v, x, y, w, *_ in TSJ['items']:
    st = S.get(set_); k = st and KIND.get(st.get('kind'))
    if not k: continue
    rx, ry, ang = st['foot']; ell(drw[k], x, y, rx * w, ry * w, ang)
    if k == 'hill':
        r_ = st['r'][v]; hh = w * r_[3] / r_[2]; HILLS.append((x, y, rx * w, ry * w, hh * st['anchor'] * 0.8))
for l in TSJ['landmarks']:
    if l.get('model') or l['set'] not in S: continue
    rx, ry, ang = S[l['set']]['foot']; ell(drw['mtn'], l['x'], l['y'], rx * l['w'], ry * l['w'], 0)
L_ = {k: np.asarray(v) > 0 for k, v in lay.items()}
MASS = np.load(SP + 'umap/massif.npy') if os.path.exists(SP + 'umap/massif.npy') else np.zeros((H, W), bool)
forest = L_['forest'] | MASS
mult[forest] = np.minimum(mult[forest], MULT['forest']); mult[L_['tree']] = np.minimum(mult[L_['tree']], MULT['forest'] * 1.4)
mult[L_['hill']] = np.minimum(mult[L_['hill']], MULT['hills']); mult[L_['rock']] = np.minimum(mult[L_['rock']], MULT['mountains'] * 1.2)
print('AA4: лес по рисунку, px', int(forest.sum()), '+ деревья', int((L_['tree'] & ~forest).sum()), '| сырая маска леса', int(((tc & 2) > 0).sum()))
# --- дороги
RL = np.load(SP + 'umap/roadlvl.npy') & 7 if os.path.exists(SP + 'umap/roadlvl.npy') else np.zeros((H, W), np.uint8)
road = RL > 0
# --- горы: нарисованное + замыкание щелей (кроме дорог)
mtn = L_['mtn']
clo = nd.binary_closing(np.pad(mtn, 12), structure=disk(CLOSE_R))[12:-12, 12:-12]
roadc = nd.binary_dilation(road, iterations=1)
imp = mtn | (clo & ~roadc)
print('Z1: горы нарисованы px', int(mtn.sum()), '+ щели', int((imp & ~mtn).sum()), '| дорог под горами px', int((road & mtn).sum()))
imp |= mtn   # дорога по нарисованной горе — тоже нет (рисунок главнее)
# --- реки
RG = np.load(SP + 'umap/rivgraph.npy'); cross = nd.generate_binary_structure(2, 1)
big = nd.binary_dilation(RG == 2, structure=cross, iterations=1)
small = nd.binary_dilation(RG == 1, structure=cross, iterations=1) & ~big
# --- сетка: проливы (флаг 64), водные участки больших рек (128)
gb = open(OUT + '/grid.bin', 'rb').read(); h_ = np.frombuffer(gb[:20], np.uint32); GW, GH, C, nl = map(int, h_[1:5]); lens = np.frombuffer(gb[20:20 + 4 * nl], np.uint32)
off = 20 + 4 * nl; LY = []
for l in range(nl):
    src = np.frombuffer(gb[off:off + int(lens[l]) * 2], np.uint16); off += int(lens[l]) * 2
    LY.append(np.repeat(src[0::2], src[1::2]).reshape(GH, GW))
gfl = LY[2]
up = lambda a: np.repeat(np.repeat(a, C, 0), C, 1)[:H, :W]
strait = nd.binary_dilation(up((gfl & 64) > 0), iterations=4) & ~land   # клетки 6 px не доходят до береговых пикселей — расширяем по воде
rwat = up((gfl & 128) > 0) & ~land
zone = nd.binary_dilation(m['zone'], iterations=4)
flags = np.zeros((H, W), np.uint8)
P = land & ~imp & ~big & zone
flags[small & P] |= F_FORD
# мосты и паромы: отрезок поперёк реки ±14 px, ширина 3
br = Image.new('L', (W, H), 0); dbr = ImageDraw.Draw(br); fe = Image.new('L', (W, H), 0); dfe = ImageDraw.Draw(fe)
for b in json.load(open(OUT + '/bridges.json'))['bridges']:
    x, y, a = b[0], b[1], b[2]; dx, dy = np.cos(a) * 14, np.sin(a) * 14; dbr.line([(x - dx, y - dy), (x + dx, y + dy)], fill=255, width=3)
RN = json.load(open(OUT + '/roadnet.json'))
for f in RN.get('ferries', []):
    x, y, a = f; dx, dy = np.cos(a) * 14, np.sin(a) * 14; dfe.line([(x - dx, y - dy), (x + dx, y + dy)], fill=255, width=3)
wat_ = big | (~land & (rwat | strait | nd.binary_dilation(big, iterations=3)))
brp = (np.asarray(br) > 0) & wat_; fep = (np.asarray(fe) > 0) & wat_ & ~brp
P |= brp | fep; flags[brp] |= F_BRIDGE; flags[fep] |= F_FERRY
# переправы — только через узкие проливы из списка (straits.py): отрезок от берега до берега шириной 3 px. Прочие проливы и море
# пока непроходимы (морские высадки — отдельная механика). Список с концами — в ../straits.json (пунктир на карте)
sys.path.insert(0, SP); import straits as STRM
SL = STRM.find(land, zone); sti = Image.new('L', (W, H), 0); dst = ImageDraw.Draw(sti)
for s_ in SL:
    if 'a' in s_: dst.line([tuple(s_['a']), tuple(s_['b'])], fill=255, width=3)
    REP.append(f"переправа «{s_['name']}» ({s_['sub']}): " + (f"{s_['km']} км, {s_['a']} — {s_['b']}" if 'a' in s_ else s_.get('skip', '?')))
stp = (np.asarray(sti) > 0) & ~land & ~P
json.dump({'_': 'Переправы через узкие проливы (tools/straits.py, mknav.py): a, b — концы на берегах, px карты', 'straits': SL}, open(OUT + '/straits.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('Z1: переправ', sum(1 for s_ in SL if 'a' in s_), 'из', len(SL), [s_['name'] for s_ in SL if 'a' not in s_])
P |= stp; flags[stp] |= F_STRAIT
P &= zone | brp | fep | stp
print('Z1: мостов px', int(brp.sum()), 'паромов px', int(fep.sum()), 'проливов px', int(stp.sum()), 'бродов px', int((flags & F_FORD > 0).sum()))
# --- коридор по самой низкой седловине
def carve(ax, ay, bx, by, pad=40, why=''):
    x0, x1 = max(0, min(ax, bx) - pad), min(W, max(ax, bx) + pad + 1); y0, y1 = max(0, min(ay, by) - pad), min(H, max(ay, by) + pad + 1)
    Pw = P[y0:y1, x0:x1]; Hw = HM[y0:y1, x0:x1]; Lw = land[y0:y1, x0:x1] & zone[y0:y1, x0:x1]
    hl = float(Hw[~Pw & Lw].min()) if (~Pw & Lw).any() else 0
    cost = np.where(Pw, 1.0, np.where(Lw, 25 + 4 * np.maximum(Hw - hl, 0), 1e6))
    try: path, _ = route_through_array(cost, (ay - y0, ax - x0), (by - y0, bx - x0), fully_connected=True, geometric=True)
    except Exception: return 0
    pm = np.zeros(Pw.shape, bool)
    for yy, xx in path:
        if not Pw[yy, xx] and Lw[yy, xx]: pm[yy, xx] = True
    if not pm.any(): return 0
    pm = nd.binary_dilation(pm, structure=disk(2)) & Lw & ~big[y0:y1, x0:x1]
    n = int((pm & ~Pw).sum()); P[y0:y1, x0:x1] |= pm; flags[y0:y1, x0:x1][pm] |= F_PASS
    return n
def first_free(x, y, dx, dy, R=90):
    for t in range(0, R):
        xx, yy = int(round(x + dx * t)), int(round(y + dy * t))
        if not (0 <= xx < W and 0 <= yy < H): return None
        if P[yy, xx]: return xx, yy
    return None
PASS = json.load(open(SP + 'umap/passes.json')); PMETA = json.load(open(OUT + '/passes.json'))['passes']
npass = 0
for i, p in enumerate(PASS):
    x, y = p[2], p[3]; d = np.array([p[6] - p[4], p[7] - p[5]], np.float64); d /= max(np.hypot(*d), 1e-6)
    nm = PMETA[i]['name'] if i < len(PMETA) else str(i)
    if P[int(y), int(x)] and not imp[max(0, int(y) - 3):int(y) + 4, max(0, int(x) - 3):int(x) + 4].any():
        R_ = 15; ys_, xs_ = slice(max(0, int(y) - R_), int(y) + R_ + 1), slice(max(0, int(x) - R_), int(x) + R_ + 1)   # зона перевала — круг 15 px по проходимому (как в старой сетке), иначе путь её просто обходит
        yy_, xx_ = np.mgrid[ys_, xs_]; flags[ys_, xs_][P[ys_, xs_] & ((xx_ - x) ** 2 + (yy_ - y) ** 2 <= R_ * R_)] |= F_PASS
        REP.append(f'перевал «{nm}» ({x:.0f}, {y:.0f}): гор рядом нет — только остановка (круг 15 px)'); continue
    best = None
    for dd in (d, np.array([-d[1], d[0]])):
        a_ = first_free(x, y, -dd[0], -dd[1]); b_ = first_free(x, y, dd[0], dd[1])
        if a_ and b_ and (best is None or np.hypot(a_[0] - b_[0], a_[1] - b_[1]) < best[2]): best = (a_, b_, np.hypot(a_[0] - b_[0], a_[1] - b_[1]))
    if not best: REP.append(f'перевал «{nm}» ({x:.0f}, {y:.0f}): не найдено проходимых сторон в 90 px'); continue
    n = carve(*best[0], *best[1]); npass += 1
    REP.append(f'перевал «{nm}» ({x:.0f}, {y:.0f}): коридор {best[2]:.0f} px, пробито {n} px')
print('Z1: перевалов прорублено', npass)
# --- Z2: связность
MI = json.load(open(SP + 'mapinfo3.json')); PROVS = MI['provs']
SET = json.load(open(OUT + '/settlements.json'))['settlements']
# цели войск — тоже: центры провинций и «города» регионов (MAPINFO.pos), к ним идёт ИИ
SET = SET + [{'name': 'центр провинции ' + pv[4], 'x': pv[1], 'y': pv[2], 'prov': k} for k, pv in enumerate(PROVS) if pv[0] >= 0] + [{'name': 'город региона ' + rid, 'x': xy[0], 'y': xy[1], 'prov': -1} for rid, xy in MI['pos'].items()]
landlab, _ = nd.label((land & zone) | stp | brp | fep, structure=np.ones((3, 3)))   # «остров» — суша игровой зоны (с проливами и мостами)
def snap(x, y, R=10):
    x, y = int(round(x)), int(round(y)); y0, y1, x0, x1 = max(0, y - R), min(H, y + R + 1), max(0, x - R), min(W, x + R + 1)
    w_ = P[y0:y1, x0:x1]
    if not w_.any(): return None
    yy, xx = np.nonzero(w_); k = np.argmin((yy + y0 - y) ** 2 + (xx + x0 - x) ** 2); return int(xx[k] + x0), int(yy[k] + y0)
fixed = 0
for it in range(4):
    lab, nlab = nd.label(P, structure=np.ones((3, 3))); sizes = np.bincount(lab.ravel())
    mainOf = {}   # остров → крупнейший проходимый кусок
    li = landlab[P]; lb_ = lab[P]; order = np.argsort(-sizes[lb_], kind='stable')
    for a_, b_ in zip(li[order], lb_[order]):
        if a_ not in mainOf: mainOf[a_] = b_
    bad = []
    for s in SET:
        if not (0 <= int(s['y']) < H and 0 <= int(s['x']) < W) or not zone[int(s['y']), int(s['x'])]: continue
        sp = snap(s['x'], s['y'])
        if not sp: bad.append((s, None, 'нет проходимой земли в 10 px')); continue
        c = lab[sp[1], sp[0]]; isl = landlab[sp[1], sp[0]]; tg = []
        pv = PROVS[s['prov']] if 0 <= s['prov'] < len(PROVS) else None
        if pv:
            cp = snap(pv[1], pv[2])
            if cp and landlab[cp[1], cp[0]] == isl and lab[cp[1], cp[0]] != c: tg.append(('центр провинции', lab[cp[1], cp[0]]))
        mo = mainOf.get(isl)
        if mo is not None and mo != c and not any(t[1] == mo for t in tg): tg.append(('главная часть острова', mo))
        if tg: bad.append((s, sp, tg))
    if not bad: break
    done = set()
    for s, sp, tg in bad:
        key = (s['name'], s['x'], s['y'])
        if key in done: continue
        done.add(key)
        if sp is None:   # поселение среди гор: тропа к ближайшей проходимой земле
            q = snap(s['x'], s['y'], 80)
            n = carve(int(s['x']), int(s['y']), *q) if q else 0
            if land[int(s['y']), int(s['x'])]: P[int(s['y']), int(s['x'])] = True
            REP.append(f'ПОСЕЛЕНИЕ «{s["name"]}» ({s["x"]:.0f}, {s["y"]:.0f}): {tg}; ' + (f'пробита тропа {n} px' if n else 'не исправлено'))
            continue
        cl = lab[sp[1], sp[0]]
        if lab[sp[1], sp[0]] == 0: continue
        for why, t in tg:
            R = 420; y0, y1, x0, x1 = max(0, sp[1] - R), min(H, sp[1] + R + 1), max(0, sp[0] - R), min(W, sp[0] + R + 1)
            tm = lab[y0:y1, x0:x1] == t
            if not tm.any(): REP.append(f'ПОСЕЛЕНИЕ «{s["name"]}» ({s["x"]:.0f}, {s["y"]:.0f}): не связано ({why}), цель дальше {R} px — не исправлено'); continue
            yy, xx = np.nonzero(tm); k = np.argmin((yy + y0 - sp[1]) ** 2 + (xx + x0 - sp[0]) ** 2)
            n = carve(sp[0], sp[1], int(xx[k] + x0), int(yy[k] + y0)); fixed += 1
            if not n: REP.append(f'ПОСЕЛЕНИЕ «{s["name"]}» ({s["x"]:.0f}, {s["y"]:.0f}): карман ({sizes[cl]} px) — не связано ({why}), седловину пробить не удалось'); continue
            REP.append(f'ПОСЕЛЕНИЕ «{s["name"]}» ({s["x"]:.0f}, {s["y"]:.0f}): карман ({sizes[cl]} px) — не связано ({why}); пробит перевал по седловине, {n} px')
lab, nlab = nd.label(P, structure=np.ones((3, 3)))
print('Z2: карманов исправлено', fixed, 'осталось', len(bad) if bad else 0)
# --- Z2b (#24): связность внутри региона. Войско ИИ ходит только по своим и разрешённым регионам; если хребет режет регион
# на куски, связанные лишь через соседа, путь «внутри своих» не находится. Пробиваем перевал по седловине внутри региона.
REGPX = np.where(LY[1] > 0, np.array([pv[0] if pv[0] >= 0 else -1 for pv in PROVS] + [-1], np.int32)[np.maximum(LY[1].astype(np.int32) - 1, 0)], -1)
REGPX = up(REGPX)
isl_, _ = nd.label(land & zone & ~big, structure=np.ones((3, 3)))
def carve_in(ax, ay, bx, by, msk, pad=30):
    x0, x1 = max(0, min(ax, bx) - pad), min(W, max(ax, bx) + pad + 1); y0, y1 = max(0, min(ay, by) - pad), min(H, max(ay, by) + pad + 1)
    Pw = P[y0:y1, x0:x1]; Hw = HM[y0:y1, x0:x1]; Lw = land[y0:y1, x0:x1] & zone[y0:y1, x0:x1] & msk[y0:y1, x0:x1] & ~big[y0:y1, x0:x1]
    if not (~Pw & Lw).any(): return 0
    hl = float(Hw[~Pw & Lw].min())
    cst = np.where(Pw & Lw, 1.0, np.where(Lw, 25 + 4 * np.maximum(Hw - hl, 0), 1e6))
    try: path, c_ = route_through_array(cst, (ay - y0, ax - x0), (by - y0, bx - x0), fully_connected=True, geometric=True)
    except Exception: return 0
    if c_ >= 1e6: return 0
    pm = np.zeros(Pw.shape, bool)
    for yy, xx in path:
        if not Pw[yy, xx]: pm[yy, xx] = True
    if not pm.any(): return 0
    pm = nd.binary_dilation(pm, structure=disk(2)) & Lw
    n = int((pm & ~Pw).sum()); P[y0:y1, x0:x1] |= pm; flags[y0:y1, x0:x1][pm] |= F_PASS
    return n
MINC, MAXD = 300, 70
nreg_, cut_, left_ = 0, 0, []
for r in range(int(REGPX.max()) + 1):
    rm_ = REGPX == r
    if not rm_.any(): continue
    ys_, xs_ = np.nonzero(rm_); y0, y1, x0, x1 = ys_.min(), ys_.max() + 1, xs_.min(), xs_.max() + 1
    rmw = rm_[y0:y1, x0:x1]
    for _ in range(12):
        m_ = P[y0:y1, x0:x1] & rmw; lb, n_ = nd.label(m_, structure=np.ones((3, 3)))
        if n_ < 2: break
        sz = np.bincount(lb.ravel()); sz[0] = 0; main = int(np.argmax(sz))
        iw = isl_[y0:y1, x0:x1]; mi = np.bincount(iw[lb == main]).argmax()
        cand = [k for k in range(1, n_ + 1) if k != main and sz[k] >= MINC and np.bincount(iw[lb == k]).argmax() == mi]
        if not cand: break
        dt, (iy, ix) = nd.distance_transform_edt(lb != main, return_indices=True)
        best = min(cand, key=lambda k: dt[lb == k].min())
        yy, xx = np.nonzero(lb == best); j = np.argmin(dt[yy, xx]); d = dt[yy[j], xx[j]]
        if d > MAXD: left_.append((r, int(sz[best]), round(float(d)))); break
        n = carve_in(int(xx[j] + x0), int(yy[j] + y0), int(ix[yy[j], xx[j]] + x0), int(iy[yy[j], xx[j]] + y0), rm_)
        if not n: left_.append((r, int(sz[best]), 'седловина не пробита')); break
        cut_ += 1; REP.append(f'Z2b: регион {r} — кусок {sz[best]} px связан с основным, перевал {d:.0f} px, пробито {n} px')
    nreg_ += 1
print('Z2b: перевалов внутри регионов', cut_, '| не связано', len(left_), left_[:12])
# --- скорость: сглаживание местности (только по проходимому), затем дороги
Pf = P.astype(np.float32); sm = nd.gaussian_filter(mult * Pf, 3) / np.maximum(nd.gaussian_filter(Pf, 3), 1e-3)
sm = np.where(P, sm, 0)
mtn_ = (((tc & 4) > 0) & (tc != 255))
rm = RMUL[RL]; mm = np.where(road & P, np.where(mtn_, (sm + rm) / 2, np.maximum(sm, rm)), sm)
cost = np.where(P, np.clip(np.round(20 / np.maximum(mm, 0.05)), 1, 254), 0).astype(np.uint8)
cost[(flags & F_FORD) > 0] = np.clip(cost[(flags & F_FORD) > 0].astype(np.int32) * 3 // 2, 1, 254)   # по руслу не идут: вдоль реки — берегом
cost[(brp | fep) & P] = 20; cost[stp & P] = 60   # на лодках по проливу — ≈ 7 км/день (погрузка, ветер), плюс сутки на переправу: короткий Босфор — 1,5 дня, длинные переправы проигрывают суше
flags[land & zone & ~P] |= 32   # непроходимая суша (для отладки J; в поиске не нужен — там cost 0)
# --- Z5: видимая высота
lift = np.zeros((H, W), np.float32)
for x, y, rx, ry, top in HILLS:
    x0, x1, y0, y1 = int(x - rx) - 1, int(x + rx) + 2, int(y - ry) - 1, int(y + ry) + 2
    if x1 <= 0 or y1 <= 0 or x0 >= W or y0 >= H: continue
    x0, y0 = max(0, x0), max(0, y0); x1, y1 = min(W, x1), min(H, y1)
    yy, xx = np.mgrid[y0:y1, x0:x1]; r2 = ((xx + 0.5 - x) / max(rx, 0.5)) ** 2 + ((yy + 0.5 - y) / max(ry, 0.5)) ** 2
    dome = np.where(r2 < 1, top * np.sqrt(np.clip(1 - r2, 0, 1)), 0)
    lift[y0:y1, x0:x1] = np.maximum(lift[y0:y1, x0:x1], dome)
lift += np.clip((nd.gaussian_filter(HM, 2) - 100) * 0.06, 0, 1.5)
lift = nd.gaussian_filter(lift, 1.2) * land
liftb = np.clip(np.round(lift * 8), 0, 255).astype(np.uint8)
print('Z5: холмов', len(HILLS), 'высота до', round(float(lift.max()), 1), 'px')
# --- Z3: граф кусков 16×16
SW, SH = (W + SQ - 1) // SQ, (H + SQ - 1) // SQ
Pp = np.zeros((SH * SQ, SW * SQ), bool); Pp[:H, :W] = P
blk = Pp.reshape(SH, SQ, SW, SQ).transpose(0, 2, 1, 3)
LBp = np.zeros((SH, SW, SQ, SQ), np.int32); N = 0; st8 = np.ones((3, 3))
for sy in range(SH):
    for sx in range(SW):
        b = blk[sy, sx]
        if not b.any(): continue
        l, n = nd.label(b, structure=st8)
        if n: LBp[sy, sx] = np.where(l > 0, l + N, 0); N += n
LB = LBp.transpose(0, 2, 1, 3).reshape(SH * SQ, SW * SQ)[:H, :W]   # номер узла + 1
idx = LB.ravel(); ok = idx > 0; ii = idx[ok] - 1
yy, xx = np.divmod(np.flatnonzero(ok), W)
cnt = np.bincount(ii, minlength=N).astype(np.float64)
cx = np.bincount(ii, xx + 0.5, N) / cnt; cy = np.bincount(ii, yy + 0.5, N) / cnt
nc = np.bincount(ii, cost.ravel()[ok].astype(np.float64), N) / cnt
nf = np.zeros(N, np.uint8)
for b in (1, 2, 4, 8, 16): nf[np.unique(ii[(flags.ravel()[ok] & b) > 0])] |= b
pairs = []
def addp(a, b):
    k = (a > 0) & (b > 0) & (a != b); pairs.append(np.stack([a[k], b[k]], 1) - 1)
xs = np.arange(SQ - 1, W - 1, SQ); ys = np.arange(SQ - 1, H - 1, SQ)
addp(LB[:, xs], LB[:, xs + 1]); addp(LB[:-1, xs], LB[1:, xs + 1]); addp(LB[1:, xs], LB[:-1, xs + 1])
addp(LB[ys, :], LB[ys + 1, :]); addp(LB[ys, :-1], LB[ys + 1, 1:]); addp(LB[ys, 1:], LB[ys + 1, :-1])
E = np.unique(np.concatenate([p.reshape(-1, 2) for p in pairs]), axis=0); E = np.unique(np.concatenate([E, E[:, ::-1]]), axis=0)
order = np.lexsort((E[:, 1], E[:, 0])); E = E[order]
offs = np.zeros(N + 1, np.uint32); np.add.at(offs, E[:, 0] + 1, 1); offs = np.cumsum(offs).astype(np.uint32)
print('Z3: квадратов', SW, '×', SH, 'узлов', N, 'рёбер', len(E))
blob = b''.join([cost.tobytes(), flags.tobytes(), liftb.tobytes(), np.round(cx * 8).astype(np.uint16).tobytes(), np.round(cy * 8).astype(np.uint16).tobytes(),
                 np.clip(np.round(nc), 0, 255).astype(np.uint8).tobytes(), nf.tobytes(), offs.tobytes(), E[:, 1].astype(np.uint32).tobytes()])
open(OUT + '/nav.bin', 'wb').write(b'NAV1' + struct.pack('<IIIII', W, H, SQ, N, len(E)) + zlib.compress(blob, 9))
np.save(SP + 'umap/navpass.npy', P)
# отчёт
comp = np.bincount(lab.ravel()); big_c = (comp[1:] >= 20000).sum()
with open(SP + 'nav_report.txt', 'w') as f:
    f.write('Проверка проходимости (mknav.py)\n')
    f.write(f'проходимо px: {int(P.sum())}; непроходимые горы px: {int((imp & land & zone).sum())}; кусков связности: {nlab} (крупных ≥20000 px: {int(big_c)})\n')
    f.write(f'узлов графа: {N}, рёбер: {len(E)}\n\n')
    for r in REP: f.write(r + '\n')
print('nav.bin КБ', os.path.getsize(OUT + '/nav.bin') // 1024, 'отчёт строк', len(REP), 'время', round(time.time() - T0), 'с')
