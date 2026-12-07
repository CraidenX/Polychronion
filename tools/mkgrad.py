# T8: плавный переход цветов земли в плитках ближнего уровня (hi_wc*c, 2× карты); дальний уровень запекается из них (mkbake.py).
# «Крупный» цвет земли (размытие ~5 px экрана при 4× ≈ 2,5 px плитки) заменяется смесью: 35 % исходного, 25 % широко размытого (~26 px экрана ≈ 13 px плитки)
# и 40 % палитры перехода по «зелёности» широкого поля: охра → выгоревшая трава → олива → луг. Яркость сохраняется, насыщенность ×1,25,
# мелкая фактура (исходное − крупное) возвращается поверх ×1,1. Море (видимая вода, mklandvis.py) не трогается. Широкое поле считается по всей карте (без швов).
# Запуск после NOICONS=1 mkwater.py (и VAR=2): python3 -I mkgrad.py ..   [VAR=2]
import os, sys, json
import numpy as np
from PIL import Image
from scipy import ndimage as nd
SP = os.path.dirname(os.path.abspath(__file__)) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else SP + '..'
VAR = os.environ.get('VAR', '')
D = OUT + f'/hi_wc{VAR}c'; idx = json.load(open(D + '/index.json')); T = idx['T']
m = np.load(SP + 'umap/masks.npz'); H, W = m['land'].shape
VIS = np.load(SP + 'umap/landvis.npz')['vis']   # 2×
VISP = np.pad(VIS, ((0, 2 * T * 8), (0, 2 * T * 8)))   # запас для крайних плиток
# широкое поле — по мозаике в 1× (суша; вода не влияет — нормированное размытие)
mos = np.zeros((H + T, W + T, 3), np.float32); L1 = np.pad(VIS.reshape(H, 2, W, 2).mean((1, 3)).astype(np.float32), ((0, T), (0, T)))
for tx, ty in idx['tiles']:
    a = np.asarray(Image.open(f'{D}/{tx}_{ty}.jpg').convert('RGB')).astype(np.float32) / 255; h, w = a.shape[0] // 2, a.shape[1] // 2
    mos[ty * T:ty * T + h, tx * T:tx * T + w] = a[:h * 2, :w * 2].reshape(h, 2, w, 2, 3).mean((1, 3))
def nblur(img, sig):   # размытие только по суше
    k = nd.gaussian_filter(L1, sig) + 1e-4
    return np.stack([nd.gaussian_filter(img[..., c] * L1, sig) / k for c in range(3)], -1)
WIDE = nblur(mos, 6.5)                                     # ~26 px экрана при 4×
g = WIDE[..., 1] - (WIDE[..., 0] + WIDE[..., 2]) / 2       # «зелёность»
lo, hi = np.percentile(g[L1 > 0.5], [5, 95]); tg = np.clip((g - lo) / max(1e-4, hi - lo), 0, 1)
PAL = np.array([[0.74, 0.54, 0.24], [0.70, 0.62, 0.30], [0.55, 0.62, 0.26], [0.40, 0.60, 0.20]], np.float32)
u = tg * 3; i0 = np.clip(np.floor(u).astype(int), 0, 2); f = (u - i0)[..., None]; PALC = PAL[i0] * (1 - f) + PAL[i0 + 1] * f
lum = lambda c: c[..., 0] * 0.3 + c[..., 1] * 0.59 + c[..., 2] * 0.11
n = 0
for tx, ty in idx['tiles']:
    im = Image.open(f'{D}/{tx}_{ty}.jpg'); a = np.asarray(im.convert('RGB')).astype(np.float32) / 255; h, w = a.shape[:2]
    y0, x0 = ty * T, tx * T; h1, w1 = (h + 1) // 2, (w + 1) // 2
    up = lambda F: np.asarray(Image.fromarray(F[y0:y0 + h1, x0:x0 + w1]).resize((w, h), Image.BILINEAR)) if F.ndim == 2 else np.stack([np.asarray(Image.fromarray(np.ascontiguousarray(F[y0:y0 + h1, x0:x0 + w1, c])).resize((w, h), Image.BILINEAR)) for c in range(3)], -1)
    coarse = np.stack([nd.gaussian_filter(a[..., c], 2.5) for c in range(3)], -1); fine = a - coarse
    mix = 0.35 * coarse + 0.25 * up(WIDE) + 0.40 * up(PALC)
    mix *= (lum(coarse) / np.maximum(lum(mix), 1e-3))[..., None]           # яркость — как у исходного
    l_ = lum(mix)[..., None]; mix = l_ + (mix - l_) * 1.25                   # насыщенность ×1,25
    res = np.clip(mix + fine * 1.1, 0, 1)
    land2 = VISP[y0 * 2:y0 * 2 + h, x0 * 2:x0 * 2 + w].astype(np.float32); land2 = nd.gaussian_filter(land2, 1.0)[..., None]
    out = a * (1 - land2) + res * land2
    Image.fromarray((out * 255).astype(np.uint8)).save(f'{D}/{tx}_{ty}.jpg', quality=84, optimize=True, progressive=True); n += 1
print('T8: плиток', n, f'(hi_wc{VAR}c), зелёность 5–95 %:', round(float(lo), 3), round(float(hi), 3))
