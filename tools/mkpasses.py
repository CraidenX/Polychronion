# K6: исторические перевалы — tools/passes_historic.json (список автора, ~36 точек) заменяет и дополняет umap/passes.json.
# Формат входа: {"passes": [{"name": "Шипка", "name2": "...", "type": "...", "winter": "закрыт" | "открыт" | "трудный", "info": "справка",
#                             "lat": 42.75, "lon": 25.32}  (или "x", "y" — px карты) , ...]}
# Каждая точка притягивается к ближайшей седловине хребта (поле высот K4: ниже по одной оси, выше по перпендикулярной) или к дороге
# через горы в радиусе ~15 px карты. Стороны перевала — провинции по обе стороны вдоль «низкой» оси.
# Выход: umap/passes.json (формат mkadj: [пров. А, пров. Б, x, y, x1, y1, x2, y2]), ../passes.json (подписи для игры, в порядке перевалов),
#        mapinfo3.json['passes'], тип связи 'pass' в mapinfo3.json['padj'] для новых пар; старые перевалы без пары в новом списке —
#        tools/passes_unmatched.txt (для ручной проверки). Запуск: python3 -I mkpasses.py ..  (затем mkgrid.py, build.py)
import os, sys, json, re
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
SP = os.path.dirname(os.path.abspath(__file__)) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else SP + '..'
SRC = os.environ.get('PASSES_SRC', SP + 'passes_historic.json'); DRY = bool(os.environ.get('DRY'))   # DRY=1 — только отчёт, без записи
if not os.path.exists(SRC): print('нет tools/passes_historic.json — перевалы не менялись'); sys.exit(0)
HP = json.load(open(SRC)); HP = HP['passes'] if isinstance(HP, dict) else HP
m = np.load(SP + 'umap/masks.npz'); land = m['land']; H, W = land.shape
FIT = json.load(open(SP + 'umap/fit.json')); KF = W / FIT.get('W', 2000)
L0, SXF, P0, SYF = FIT['p'][0], FIT['p'][1] * KF, FIT['p'][2], FIT['p'][3] * KF
REL = nd.gaussian_filter(np.load(SP + 'umap/relief.npy').astype(np.float32), 1.5)
I = np.asarray(Image.open(OUT + '/ids.png').convert('RGB')).astype(np.int32); pid = (I[..., 0] << 8) | I[..., 1]
roads = json.loads(re.search(r'=\s*(\[.*\])\s*;', open(OUT + '/roads.js').read(), re.S).group(1))
rimg = Image.new('L', (W, H), 0); dr = ImageDraw.Draw(rimg)
for r in roads:
    if not r: continue
    pts = []; x = y = 0
    for i in range(0, len(r), 2): x += r[i]; y += r[i + 1]; pts.append((x, y))
    if len(pts) > 1: dr.line(pts, fill=255, width=1)
road = np.asarray(rimg) > 0
SEAD = nd.distance_transform_edt(land)   # расстояние до моря: перевал и его тропа не ставятся у самой кромки берега
roadI = road & (SEAD >= 5)
DIRS = [(1, 0), (0, 1), (0.7071, 0.7071), (0.7071, -0.7071)]
def at(a, x, y): return a[int(np.clip(round(y), 0, H - 1)), int(np.clip(round(x), 0, W - 1))]
def saddle(x, y, s=7):   # оценка седловины: (подъём поперёк) + (спуск вдоль); и «низкая» ось
    h0 = at(REL, x, y); best = (-1e9, None)
    for i, (dx, dy) in enumerate(DIRS):
        px, py = -dy, dx
        low = min(at(REL, x + dx * s, y + dy * s), at(REL, x - dx * s, y - dy * s)) - h0   # вдоль низкой оси — ниже
        high = min(at(REL, x + px * s, y + py * s), at(REL, x - px * s, y - py * s)) - h0   # поперёк — выше (хребет)
        sc = high - low
        if sc > best[0]: best = (sc, (dx, dy), high, low)
    return best
R0 = 15
out, meta, log = [], [], []
for k, p in enumerate(HP):
    x0, y0 = (p['x'], p['y']) if 'x' in p else ((p['lon'] - L0) * SXF, (P0 - p['lat']) * SYF)
    kind = p.get('kind', 'pass'); cand = []
    # ущелье и теснина — не седловина хребта: только к дороге (ниже)
    for yy in range(int(y0) - R0, int(y0) + R0 + 1, 1):
        for xx in range(int(x0) - R0, int(x0) + R0 + 1, 1):
            if (xx - x0) ** 2 + (yy - y0) ** 2 > R0 * R0 or not (0 <= yy < H and 0 <= xx < W) or SEAD[yy, xx] < 5: continue
            sc, d, hi, lo = saddle(xx, yy)
            if kind == 'pass' and hi > 8 and lo < 0: cand.append((sc + (25 if road[yy, xx] else 0) - 0.4 * np.hypot(xx - x0, yy - y0), xx, yy, d))
    if cand: _, x, y, d = max(cand); how = 'седловина' + (' на дороге' if road[y, x] else '')
    else:
        ry, rx = np.nonzero(roadI[max(0, int(y0) - R0):int(y0) + R0 + 1, max(0, int(x0) - R0):int(x0) + R0 + 1])
        if len(ry): i = int(np.argmin((rx + max(0, int(x0) - R0) - x0) ** 2 + (ry + max(0, int(y0) - R0) - y0) ** 2)); x, y = int(rx[i] + max(0, int(x0) - R0)), int(ry[i] + max(0, int(y0) - R0)); how = 'дорога'
        else:   # нет ни седловины, ни дороги — ближайшая суша не ближе 5 px к морю
            yy_, xx_ = np.nonzero(SEAD[max(0, int(y0) - 25):int(y0) + 26, max(0, int(x0) - 25):int(x0) + 26] >= 5)
            if len(yy_): i = int(np.argmin((xx_ + max(0, int(x0) - 25) - x0) ** 2 + (yy_ + max(0, int(y0) - 25) - y0) ** 2)); x, y = int(xx_[i] + max(0, int(x0) - 25)), int(yy_[i] + max(0, int(y0) - 25))
            else: x, y = int(round(x0)), int(round(y0))
            how = 'от берега'
        d = saddle(x, y)[1] or (1, 0)
    ry_, rx_ = np.nonzero(road[max(0, y - 8):y + 9, max(0, x - 8):x + 9])   # ось прохода — по дороге (если есть рядом), иначе «низкая» ось седловины
    if len(ry_) >= 5:
        cv_ = np.cov(np.vstack([rx_.astype(float), ry_.astype(float)])); ev_, evv = np.linalg.eigh(cv_); d = (float(evv[0, 1]), float(evv[1, 1]))
    dx, dy = d; a = b = 0
    for s in range(6, 40, 2):   # стороны: провинции вдоль «низкой» оси
        a = a or int(at(pid, x - dx * s, y - dy * s)); b = b or int(at(pid, x + dx * s, y + dy * s))
        if a and b and a != b: break
    if not a: a = b
    if not b: b = a   # с одной стороны — край карты или море: перевал внутри одной провинции
    hl = 10.0   # тропа ±10 px по оси, но концы — только на суше (у берега тропа короче, в море не заходит)
    while hl > 3 and not (at(SEAD, x - dx * hl, y - dy * hl) >= 3 and at(SEAD, x + dx * hl, y + dy * hl) >= 3): hl -= 1   # концы тропы — не ближе 3 px к морю
    e1 = (int(round(x - dx * hl)), int(round(y - dy * hl))); e2 = (int(round(x + dx * hl)), int(round(y + dy * hl)))
    out.append([max(0, a - 1), max(0, b - 1), x, y, *e1, *e2])
    KIND = {'pass': 'горный перевал', 'gorge': 'речное ущелье', 'defile': 'теснина'}; WIN = {'closed': 'закрыт зимой', 'hard': 'зимой труднопроходим', 'open': 'открыт зимой'}
    meta.append({'name': p.get('name', ''), 'name2': p.get('name2', p.get('alt', '')), 'type': KIND.get(kind, kind), 'winter': WIN.get(p.get('winter', ''), p.get('winter', '')),
                 'winterCode': p.get('winter', ''), 'kind': kind, 'ax': [round(dx, 3), round(dy, 3)], 'region': p.get('region', ''), 'info': p.get('info', p.get('note', '')), 'snap': how})
    log.append(f"{p.get('name', k)}: {how}, сдвиг {np.hypot(x - x0, y - y0):.1f} px, стороны {a - 1}/{b - 1}" + ('  (одна провинция — проверить)' if a == b else ''))
old = json.load(open(SP + 'umap/passes_orig.json' if os.path.exists(SP + 'umap/passes_orig.json') else SP + 'umap/passes.json'))
if not DRY and not os.path.exists(SP + 'umap/passes_orig.json'): json.dump(old, open(SP + 'umap/passes_orig.json', 'w'))
MI = json.load(open(SP + 'mapinfo3.json')); PN = lambda i: MI['provs'][i][4] if 0 <= i < len(MI['provs']) else '?'
un = [q for q in old if all((q[2] - n[2]) ** 2 + (q[3] - n[3]) ** 2 > 25 ** 2 for n in out)]
(lambda t: None if DRY else open(SP + 'passes_unmatched.txt', 'w').write(t))('Старые перевалы (umap/passes_orig.json) без пары в passes_historic.json (дальше 25 px) — проверить вручную:\n' +
    ''.join(f'  x={q[2]} y={q[3]}: {PN(q[0])} — {PN(q[1])}\n' for q in un))
if not DRY:
    json.dump(out, open(SP + 'umap/passes.json', 'w'))
    json.dump({'_': 'Перевалы для подсказок (mkpasses.py, порядок как в MAPINFO.passes)', 'passes': meta}, open(OUT + '/passes.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    MI['passes'] = [[q[0], q[1], q[4], q[5], q[6], q[7]] for q in out]
    pairs = {(min(q[0], q[1]), max(q[0], q[1])) for q in out if q[0] != q[1]}
    oldp = {(min(q[0], q[1]), max(q[0], q[1])) for q in old}
    for e in MI['padj']:   # новый список заменяет старый: связи старых перевалов без пары — снова обычные
        k_ = (min(e[0], e[1]), max(e[0], e[1]))
        if k_ in pairs and e[2] == 'land': e[2] = 'pass'
        elif k_ in oldp and k_ not in pairs and e[2] == 'pass': e[2] = 'land'
    json.dump(MI, open(SP + 'mapinfo3.json', 'w'), ensure_ascii=False)
print('перевалов', len(out), '\n' + '\n'.join(log), '\nстарых без пары:', len(un), '→ tools/passes_unmatched.txt')
