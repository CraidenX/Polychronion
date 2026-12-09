# Озёра за краем игровой области (в сером тумане и в сепийной полосе) — спрятать: заливка из окружения («тяни-толкай» по пирамиде),
# в тумане — ровный фон, в полосе — размытая земля. Затрагивает только маленькие водоёмы (< 3000 px) вне игровой области mkouter.py;
# моря, Персидский залив, Красное море, Акаба остаются.
# Правит: ../map_wc*.jpg, ../map_pol*.jpg, ../map.jpg, плитки ../hi_wc*, ../hi (2× карты, 512 px карты на плитку), ../minimap_geo.jpg,
#   ../minimap_pol.jpg, ../landsoft.png (там — суша), ../sea.png (не море), ../coast.json (береговые линии вокруг них убраны).
# Запуск после запекания (mkbake.py и т. п.): python3 -I mklakehide.py    — повторный запуск безопасен (заливка той же области тем же окружением)
import os, json, glob
import numpy as np
from PIL import Image
from scipy import ndimage as nd
Image.MAX_IMAGE_PIXELS = None
SP = os.path.dirname(os.path.abspath(__file__)) + '/'; OUT = SP + '../'
m = np.load(SP + 'umap/masks.npz'); land, zone = m['land'], m['zone']; H, W = land.shape
A = zone | (~land & (nd.distance_transform_edt(~zone) <= 85))   # игровая область — как в mkouter.py
wat = nd.binary_opening(~land, iterations=4); lab, n = nd.label(wat); sz = nd.sum(wat, lab, range(1, n + 1)); ZN = nd.binary_dilation(zone, iterations=15); ina = nd.maximum(ZN, lab, range(1, n + 1))   # озеро у самой зоны (≤ 15 px) — остаётся
# моря (Каспий, Азовское, Красное, Персидский залив, Акаба) — > 40 000 px; всё меньше вне зоны — спрятать (и Урмия). Без «открытия» — и узкие озёра
lab, n = nd.label(~land); sz = np.bincount(lab.ravel())[1:]; ina = nd.maximum(ZN, lab, range(1, n + 1))
hide = np.isin(lab, [i + 1 for i in range(n) if not ina[i] and sz[i] < 40000])
keep = wat & ~hide   # открытая вода, которая остаётся
lake = nd.binary_dilation(hide, iterations=3) & ~land | hide
OD = np.load(SP + 'umap/outerD0.npy').astype(np.float32); FOG = np.array([169, 153, 127], np.float32)   # фон тумана (одинаков в геогр. и полит. подложке)
far = nd.distance_transform_edt(~keep) > 7
llab, ln = nd.label(nd.binary_dilation(lake, iterations=12))
MF = np.zeros((H, W), bool); MB = np.zeros((H, W), bool)   # MF — в тумане (заливка цветом фона), MB — в полосе (заливка из окружения)
for i, sl in enumerate(nd.find_objects(llab)):
    r = llab[sl] == i + 1; fogm = np.median(OD[sl][r]) > 70   # дальше полосы (0–55 px) и перехода — туман
    if fogm: MF[sl] |= r & far[sl] & ~ZN[sl]
    else: MB[sl] |= nd.binary_dilation(lake[sl], iterations=10) & r & ~ZN[sl]
# Мангышлак (восточный берег Каспия, x > 5000) — спрятать целиком вместе с береговой каймой: ровный фон тумана до самой воды
IDS = np.asarray(Image.open(OUT + 'ids.png').convert('RGB'))[..., 2].astype(int)
MG = land & (IDS >= 100) & (IDS < 160) & ~zone; MG[:, :5000] = False; MG[1000:] = False; MG[:400] = False
_cl, _ = nd.label(~land); _cs = _cl == _cl[700, 5100]   # Каспий; суша правее его воды в той же строке — восточный берег
_east = np.zeros_like(MG)
for _y in range(0, 1000):
    _r = np.nonzero(_cs[_y])[0]
    if len(_r): _east[_y, _r.min():] = True
MG &= _east
MG = nd.binary_dilation(MG, iterations=4)   # + 4 px в воду — светлая кайма и тёмная береговая линия
MF |= MG
print('Мангышлак: px', int(MG.sum()))
M = MF | MB
print('озёр спрятать', len(np.unique(lab[hide])), 'px в тумане', int(MF.sum()), 'в полосе', int(MB.sum()))
def fill(img, mask):   # img float HxWxC, mask True — заполнить из окружения
    if not mask.any(): return img
    lv = [(img * ~mask[..., None], (~mask).astype(np.float32))]
    while min(lv[-1][1].shape) > 2 and lv[-1][1][lv[-1][1] > 0].size < lv[-1][1].size:
        a, w = lv[-1]; h2, w2 = (a.shape[0] + 1) // 2 * 2, (a.shape[1] + 1) // 2 * 2
        a = np.pad(a, ((0, h2 - a.shape[0]), (0, w2 - a.shape[1]), (0, 0))); w = np.pad(w, ((0, h2 - w.shape[0]), (0, w2 - w.shape[1])))
        a = a.reshape(h2 // 2, 2, w2 // 2, 2, -1).sum((1, 3)); w = w.reshape(h2 // 2, 2, w2 // 2, 2).sum((1, 3)); lv.append((a, w))
    a, w = lv[-1]; c = a / np.maximum(w, 1e-6)[..., None]
    for a, w in reversed(lv[:-1]):
        up = np.repeat(np.repeat(c, 2, 0), 2, 1)[:a.shape[0], :a.shape[1]]; up = nd.uniform_filter(up, (3, 3, 1))
        k = np.clip(w, 0, 1)[..., None]; c = np.where(w[..., None] > 0, a / np.maximum(w, 1e-6)[..., None], up) * k + up * (1 - k)
    return c
GF = {}   # заливка полосы, посчитанная один раз по всей карте 1× (для плиток — та же, без швов на краях плиток)
def patch(path, scale, x0=0, y0=0, gkey=None):   # scale — px картинки на px карты; x0, y0 — начало картинки в px карты; JPEG — с теми же таблицами квантования
    im = Image.open(path); mode = im.mode; a = np.asarray(im.convert('RGB')).astype(np.float32); h, w = a.shape[:2]
    if gkey and scale == 1.0 and x0 == 0 and y0 == 0 and gkey not in GF: GF[gkey] = fill(a, MB)
    ys = (y0 + (np.arange(h) + 0.5) / scale).astype(int).clip(0, H - 1); xs = (x0 + (np.arange(w) + 0.5) / scale).astype(int).clip(0, W - 1)
    mf, mb = MF[np.ix_(ys, xs)], MB[np.ix_(ys, xs)]
    if not (mf.any() or mb.any()): return 0
    sg = max(1.0, 2.0 * scale)
    if mf.any(): k = np.clip(nd.gaussian_filter(mf.astype(np.float32), sg) * 1.6, 0, 1); k[mf] = np.maximum(k[mf], 0.9); a = a * (1 - k[..., None]) + FOG * k[..., None]
    if mb.any():
        if gkey in GF and scale != 1.0:   # билинейно из общей заливки
            g = GF[gkey]; fy = np.clip(y0 + (np.arange(h) + 0.5) / scale - 0.5, 0, H - 1); fx = np.clip(x0 + (np.arange(w) + 0.5) / scale - 0.5, 0, W - 1)
            iy, ix = np.floor(fy).astype(int), np.floor(fx).astype(int); iy1, ix1 = np.minimum(iy + 1, H - 1), np.minimum(ix + 1, W - 1); ty, tx = (fy - iy)[:, None, None], (fx - ix)[None, :, None]
            f = (g[iy][:, ix] * (1 - tx) + g[iy][:, ix1] * tx) * (1 - ty) + (g[iy1][:, ix] * (1 - tx) + g[iy1][:, ix1] * tx) * ty
        else: f = fill(a, mb)
        k = np.clip(nd.gaussian_filter(mb.astype(np.float32), sg) * 1.6, 0, 1); k[mb] = np.maximum(k[mb], 0.9); a = a * (1 - k[..., None]) + f * k[..., None]
    o = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).convert(mode)
    if path.endswith('.jpg'): o.save(path, qtables=im.quantization, progressive=bool(im.info.get('progressive')), optimize=True)
    else: o.save(path)
    return int(mf.sum() + mb.sum())
# все стили подложки: wc (по умолчанию), wc2, sat (map.jpg, hi)
for f in ('map_wc.jpg', 'map_pol.jpg', 'map_wc2.jpg', 'map_pol2.jpg', 'map.jpg'):
    if os.path.exists(OUT + f): print(f, patch(OUT + f, 1.0, gkey=f))
GSRC = {'hi_wc': 'map_wc.jpg', 'hi_wcc': 'map_wc.jpg', 'hi_wcp': 'map_pol.jpg', 'hi_wc2': 'map_wc2.jpg', 'hi_wc2c': 'map_wc2.jpg', 'hi_wc2p': 'map_pol2.jpg', 'hi': 'map.jpg'}
for d in ('hi_wc', 'hi_wcc', 'hi_wcp', 'hi_wc2', 'hi_wc2c', 'hi_wc2p', 'hi'):
    t = 0
    for p in glob.glob(OUT + d + '/*.jpg'):
        X, Y = map(int, os.path.basename(p)[:-4].split('_')); t += patch(p, 2.0, X * 512, Y * 512, GSRC[d])
    print(d, t)
for f in ('minimap_geo.jpg', 'minimap_pol.jpg'):
    if os.path.exists(OUT + f): im = Image.open(OUT + f); print(f, patch(OUT + f, im.width / W))
ls = np.array(Image.open(OUT + 'landsoft.png')); ls[nd.binary_dilation(lake, iterations=2)] = 255; Image.fromarray(ls).save(OUT + 'landsoft.png')
se = np.array(Image.open(OUT + 'sea.png')); hm = nd.binary_dilation(lake, iterations=2)[::2, ::2][:se.shape[0], :se.shape[1]]; se[..., 1][hm] = 0; Image.fromarray(se, 'LA').save(OUT + 'sea.png')
CJ = json.load(open(OUT + 'coast.json')); keep_l = []; drop = 0
for L in CJ['lines']:
    x, y = L[0], L[1]; pts = [(x, y)]
    for i in range(2, len(L), 2): x += L[i]; y += L[i + 1]; pts.append((x, y))
    inside = sum(1 for px, py in pts if M[min(H - 1, max(0, int(py / 10))), min(W - 1, max(0, int(px / 10)))])
    if inside > len(pts) * 0.5: drop += 1
    else: keep_l.append(L)
CJ['lines'] = keep_l; json.dump(CJ, open(OUT + 'coast.json', 'w'), separators=(',', ':')); print('береговых линий убрано', drop)
# спрайты местности на спрятанных местах (острова Урмии и т. п.) — убрать
TS = json.load(open(OUT + 'terrain_sprites.json')); n0 = len(TS['items']); Md = nd.binary_dilation(M, iterations=6)
keep_i = [i for i, t in enumerate(TS['items']) if not Md[min(H - 1, max(0, int(t[3]))), min(W - 1, max(0, int(t[2])))]]; newi = {o: k for k, o in enumerate(keep_i)}
TS['items'] = [TS['items'][i] for i in keep_i]   # «band» (номера) и «dk» (знак на спрайт) — по тем же номерам
if 'band' in TS: TS['band'] = [newi[i] for i in TS['band'] if i in newi]
if TS.get('dk'): TS['dk'] = ''.join(TS['dk'][i] if i < len(TS['dk']) else '0' for i in keep_i)
json.dump(TS, open(OUT + 'terrain_sprites.json', 'w'), ensure_ascii=False, separators=(',', ':')); print('спрайтов убрано', n0 - len(TS['items']))
