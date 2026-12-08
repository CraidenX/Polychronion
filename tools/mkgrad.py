# U1 (замена T8, по grad_proto.py / regrade): переход цвета земли в плитках ближнего уровня (hi_wc*c, 2× карты); дальний уровень запекается из них (mkbake.py).
# Цвет — только из широкого плавного поля: размытие ~40 px плитки, доля «зелени» сглажена ~20 px плитки, палитра из 5 тонов
#   охра (0,78 0,56 0,24) → выгоревшая трава (0,76 0,66 0,32) → олива (0,62 0,68 0,28) → луг (0,50 0,62 0,26) → сочный луг (0,42 0,58 0,24).
# Яркость — от исходной земли (размытие 3 px плитки): светотень рельефа сохраняется. Фактура — только яркостью: lum(исходное) / lum(размытое),
# без своего цвета (цвет текстур травы и степи пятнами не проступает). Море не трогается. Широкое поле считается по всей карте (без швов).
# V4: крупная светотень суши (RMUL) — после перехода цвета.
# Запуск после NOICONS=1 mkwater.py (и VAR=2) — по свежим плиткам: python3 -I mkgrad.py ..   [VAR=2]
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
WIDE = nblur(mos, 20)                                      # ~40 px плитки
g = WIDE[..., 1] - (WIDE[..., 0] + WIDE[..., 2]) / 2       # «зелёность»
lo, hi = np.percentile(g[L1 > 0.5], [5, 95]); tg = nd.gaussian_filter(np.clip((g - lo) / max(1e-4, hi - lo), 0, 1), 10)   # ~20 px плитки
PAL = np.array([[0.78, 0.56, 0.24], [0.76, 0.66, 0.32], [0.62, 0.68, 0.28], [0.50, 0.62, 0.26], [0.42, 0.58, 0.24]], np.float32)
u = tg * 4; i0 = np.clip(np.floor(u).astype(int), 0, 3); f = (u - i0)[..., None]; PALC = (PAL[i0] * (1 - f) + PAL[i0 + 1] * f).astype(np.float32)
np.save(SP + 'umap/landcolor.npy', PALC[:H, :W].astype(np.float16))   # цвет земли 1× — для подкраски спрайтов (U7)
lum = lambda c: c[..., 0] * 0.3 + c[..., 1] * 0.59 + c[..., 2] * 0.11
n = 0
ODP = np.pad(np.load(SP + 'umap/outerD.npy').astype(np.float32), ((0, T), (0, T)), constant_values=200)   # U8: расстояние от игровой области
BG = np.array([0.66, 0.60, 0.50], np.float32)   # однотонный фон за полосой
# V4: крупная светотень суши (по height_proto.relief), поле множителей считается один раз по всей карте в 1× (без швов), в плитке — билинейно:
#   склоны по высотам, сглаженным ~9 px плитки (4,5 px карты), свет с северо-запада, ±20 %; тень от хребтов на юго-восток до 18 %;
#   высотная тонировка: низины ×(0,86 0,88 0,82), высоты ×(1,14 1,12 1,10); у берега суша темнее на ~18 %, затухание ~8 px карты.
HM = np.asarray(Image.open(SP + 'terrain/height.png')).astype(np.float32); L1m = L1[:H, :W] > 0.5
hs_ = nd.gaussian_filter(HM, 6); p2, p99 = np.percentile(hs_[L1m], [2, 99.5]); hn_ = np.clip((hs_ - p2) / max(p99 - p2, 1e-3), 0, 1)
Hn_ = (HM - HM[L1m].min()) / max(float(np.ptp(HM[L1m])), 1.0); gy_, gx_ = np.gradient(nd.gaussian_filter(Hn_, 4.5) * 700)
sh_ = np.tanh(-(gx_ * -0.7 + gy_ * -0.7) * 0.9)                          # склон к свету (северо-запад) +, от света −
hsc = nd.gaussian_filter(HM, 7); cast_ = np.clip((nd.shift(hsc, (6, 6), order=1, mode='nearest') - hsc) / 30, 0, 1) * 0.18
rim_ = np.exp(-nd.distance_transform_edt(L1m) / 8) * 0.18
tint_ = np.array([0.86, 0.88, 0.82], np.float32) * (1 - hn_[..., None]) + np.array([1.14, 1.12, 1.10], np.float32) * hn_[..., None]
import os as os_
MS_ = nd.gaussian_filter(np.load(SP + 'umap/massif.npy').astype(np.float32), 2) if os_.path.exists(SP + 'umap/massif.npy') else np.zeros_like(sh_)   # AA3: тень полога
cshd_ = 1 - 0.5 * MS_[..., None] * (1 - np.array([0.62, 0.72, 0.52], np.float32))
RMUL = np.pad((((1 + 0.20 * sh_) * (1 - cast_) * (1 - rim_))[..., None] * tint_ * cshd_).astype(np.float32), ((0, T), (0, T), (0, 0)), mode='edge')
del HM, hs_, Hn_, gy_, gx_, hsc
for tx, ty in idx['tiles']:
    im = Image.open(f'{D}/{tx}_{ty}.jpg'); a = np.asarray(im.convert('RGB')).astype(np.float32) / 255; h, w = a.shape[:2]
    y0, x0 = ty * T, tx * T; h1, w1 = (h + 1) // 2, (w + 1) // 2
    up = lambda F: np.stack([np.asarray(Image.fromarray(np.ascontiguousarray(F[y0:y0 + h1, x0:x0 + w1, c])).resize((w, h), Image.BILINEAR)) for c in range(3)], -1)
    land2 = VISP[y0 * 2:y0 * 2 + h, x0 * 2:x0 * 2 + w].astype(np.float32)
    k = nd.gaussian_filter(land2, 3) + 1e-4
    coarse = np.stack([nd.gaussian_filter(a[..., c] * land2, 3) / k for c in range(3)], -1)   # 3 px плитки, только по суше
    P = up(PALC); Lc = lum(coarse)
    base = P * (Lc / np.maximum(lum(P), 1e-3))[..., None]                   # яркость — как у исходного
    detail = lum(a) / np.maximum(Lc, 1e-3)                                  # фактура — только яркостью
    res = np.clip(base * detail[..., None], 0, 1)
    m_ = nd.gaussian_filter(land2, 1.0)[..., None]
    res = np.clip(res * up(RMUL), 0, 1)   # V4: светотень — после перехода цвета, до краёв карты; спрайты (mktone) подкрашиваются уже по ней
    out = a * (1 - m_) + res * m_
    od = np.asarray(Image.fromarray(np.ascontiguousarray(ODP[y0:y0 + h1, x0:x0 + w1])).resize((w, h), Image.BILINEAR))   # U8: края карты
    sp_ = np.clip(od / 8, 0, 1)[..., None]; fl = np.clip((od - 50) / 40, 0, 1)[..., None]; fl = fl * fl * (3 - 2 * fl)
    lo_ = lum(out)[..., None]; sep = np.concatenate([lo_ * 1.07 + 0.06, lo_ * 0.95 + 0.03, lo_ * 0.76], -1)
    out = out * (1 - 0.7 * sp_) + np.clip(sep, 0, 1) * 0.7 * sp_
    out = out * (1 - fl) + BG * fl
    Image.fromarray((out * 255).astype(np.uint8)).save(f'{D}/{tx}_{ty}.jpg', quality=84, optimize=True, progressive=True); n += 1
print('U1: плиток', n, f'(hi_wc{VAR}c), зелёность 5–95 %:', round(float(lo), 3), round(float(hi), 3))
