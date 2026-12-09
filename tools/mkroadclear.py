# П3: дорога меняет ландшафт — холмы, рощи и деревья, которые дорога задевает, чуть сдвигаются в сторону от неё, а если сдвиг велик — убираются.
#   Проверка — по силуэту спрайта над дорогой: точки по оси спрайта от подножия до ~70 % высоты, полуширина силуэта ~0,3 ширины.
#   Дороги (уровень ≥ 2): холмы, рощи, деревья; тропы: только деревья и рощи (тропа петляет между холмами сама).
#   Сдвиг — по градиенту расстояния до дороги, не больше max(1,5 px, 0,35 ширины спрайта), на суше и не ближе к воде.
# Входы: umap/roadlvl.npy (mkroadnet.py), ../terrain_sprites.json (mkterrain_sprites.py). Меняет ../terrain_sprites.json (items, band — номера переписываются).
# Запуск: после mkroadnet.py и до mkwater.py (NOICONS) / mktone.py / mkbake.py.
import os, sys, json
import numpy as np
from scipy import ndimage as nd
SP = os.path.dirname(os.path.abspath(__file__)) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else SP + '..'
RL = np.load(SP + 'umap/roadlvl.npy') & 7; H, W = RL.shape
land = np.load(SP + 'umap/masks.npz')['land']
D2 = nd.distance_transform_edt(RL < 2).astype(np.float32); D1 = nd.distance_transform_edt(RL == 0).astype(np.float32)
G2 = np.gradient(nd.gaussian_filter(D2, 1.0)); G1 = np.gradient(nd.gaussian_filter(D1, 1.0))
TSJ = json.load(open(OUT + '/terrain_sprites.json')); S = TSJ['sets']
HALF = {1: 0.5, 2: 0.9}   # полуширина полосы дороги в px карты (с запасом на кромку)
def at(F, x, y): return F[min(H - 1, max(0, int(y))), min(W - 1, max(0, int(x)))]
def clash(x, y, w, hp, D, half):   # самый глубокий заход дороги в силуэт: >0 — задевает
    worst = 0.0
    for t in (0.0, 0.25, 0.5, 0.7):
        need = half + 0.3 * w * (1 - 0.4 * t); worst = max(worst, need - at(D, x, y - t * hp))
    return worst
keep, moved, cut = [], 0, {'hill': 0, 'forest': 0, 'tree': 0}
remap = {}
for i, it in enumerate(TSJ['items']):
    st = S.get(it[0]); k = st and st.get('kind')
    if k not in ('hill', 'forest', 'tree'): remap[i] = len(keep); keep.append(it); continue
    x, y, w = it[2], it[3], it[4]; r = st['r'][it[1] % len(st['r'])]; hp = w * r[3] / r[2] * st['anchor']
    ok = True
    for D, G, half, kinds in ((D2, G2, HALF[2], ('hill', 'forest', 'tree')), (D1, G1, HALF[1], ('forest', 'tree'))):
        if k not in kinds: continue
        c = clash(x, y, w, hp, D, half)
        if c <= 0: continue
        gy, gx = at(G[0], x, y), at(G[1], x, y); n = np.hypot(gx, gy)
        lim = max(1.5, 0.35 * w)
        if n < 1e-3 or c > lim: ok = False; break
        nx, ny = x + gx / n * (c + 0.2), y + gy / n * (c + 0.2)
        if not land[int(min(H - 1, max(0, ny))), int(min(W - 1, max(0, nx)))] or clash(nx, ny, w, hp, D, half) > 0.15: ok = False; break
        x, y = nx, ny; moved += 1
    if not ok: cut[k] += 1; continue
    it = list(it); it[2], it[3] = round(float(x), 1), round(float(y), 2) if isinstance(it[3], float) else round(float(y), 1)
    remap[i] = len(keep); keep.append(it)
TSJ['band'] = [remap[i] for i in TSJ['band'] if i in remap]
if TSJ.get('dk'): dk_ = TSJ['dk']; inv = sorted(remap, key=remap.get); TSJ['dk'] = ''.join(dk_[i] if i < len(dk_) else '0' for i in inv)   # «dk» — знак на спрайт, по тем же номерам
TSJ['items'] = keep
json.dump(TSJ, open(OUT + '/terrain_sprites.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('П3: у дорог сдвинуто', moved, 'убрано', cut, 'осталось спрайтов', len(keep))
