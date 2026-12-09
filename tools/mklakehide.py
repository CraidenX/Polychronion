# Озёра за краем игровой области (в сером тумане и в сепийной полосе) — спрятать: заливка из окружения («тяни-толкай» по пирамиде),
# в тумане — ровный фон, в полосе — размытая земля. Затрагивает только маленькие водоёмы (< 3000 px) вне игровой области mkouter.py;
# моря, Персидский залив, Красное море, Акаба остаются.
# Правит: ../map_wc2.jpg, ../map_pol2.jpg, плитки ../hi_wc2, ../hi_wc2c, ../hi_wc2p (2× карты, 512 px карты на плитку), ../minimap_geo.jpg,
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
hide = np.isin(lab, [i + 1 for i in range(n) if not ina[i] and sz[i] < 3000])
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
def patch(path, scale, x0=0, y0=0):   # scale — px картинки на px карты; x0, y0 — начало картинки в px карты; JPEG — с теми же таблицами квантования
    im = Image.open(path); mode = im.mode; a = np.asarray(im.convert('RGB')).astype(np.float32); h, w = a.shape[:2]
    ys = (y0 + (np.arange(h) + 0.5) / scale).astype(int).clip(0, H - 1); xs = (x0 + (np.arange(w) + 0.5) / scale).astype(int).clip(0, W - 1)
    mf, mb = MF[np.ix_(ys, xs)], MB[np.ix_(ys, xs)]
    if not (mf.any() or mb.any()): return 0
    sg = max(1.0, 2.0 * scale)
    if mf.any(): k = np.clip(nd.gaussian_filter(mf.astype(np.float32), sg) * 1.6, 0, 1); k[mf] = np.maximum(k[mf], 0.9); a = a * (1 - k[..., None]) + FOG * k[..., None]
    if mb.any():
        f = fill(a, mb); k = np.clip(nd.gaussian_filter(mb.astype(np.float32), sg) * 1.6, 0, 1); k[mb] = np.maximum(k[mb], 0.9); a = a * (1 - k[..., None]) + f * k[..., None]
    o = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).convert(mode)
    if path.endswith('.jpg'): o.save(path, qtables=im.quantization, progressive=bool(im.info.get('progressive')), optimize=True)
    else: o.save(path)
    return int(mf.sum() + mb.sum())
for f in ('map_wc2.jpg', 'map_pol2.jpg'):
    if os.path.exists(OUT + f): print(f, patch(OUT + f, 1.0))
for d in ('hi_wc2', 'hi_wc2c', 'hi_wc2p'):
    t = 0
    for p in glob.glob(OUT + d + '/*.jpg'):
        X, Y = map(int, os.path.basename(p)[:-4].split('_')); t += patch(p, 2.0, X * 512, Y * 512)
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
