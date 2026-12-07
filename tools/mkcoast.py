# Береговая линия — по видимому контуру суши (umap/landvis.npz, mklandvis.py: цвет плиток ближнего уровня, озёра, большие реки),
# а не по политической карте: линия ложится ровно по нарисованному берегу. Изолиния 0,5 мягкой маски (×2) → px карты, упрощение 0,2 px.
# Выход: ../coast.json {'lines': [[x0,y0,dx1,dy1,…] ×10, …]} — первые две — абсолютные (×10), дальше приращения (×10). Запуск после mklandvis.py.
import os, sys, json
import numpy as np
from scipy import ndimage as nd
from skimage import measure
SP = os.path.dirname(os.path.abspath(__file__)) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else SP + '..'
vis = np.load(SP + 'umap/landvis.npz')['vis']
K = vis.shape[1] / np.load(SP + 'umap/masks.npz')['land'].shape[1]   # масштаб маски к px карты (landvis — ×2)
# большие реки рисует сама игра (riversSmall) — их берега не обводим: лента реки (+2 px маски) считается сушей
from PIL import Image, ImageDraw
H2, W2 = vis.shape; rimg = Image.new('L', (W2, H2), 0); dr = ImageDraw.Draw(rimg)
for e in json.load(open(OUT + '/rivers.json'))['edges']:
    p = e['p']; dr.line([(p[i] * K, p[i + 1] * K) for i in range(0, len(p), 2)], fill=255, width=max(2, int(round(e['w'] * K / 4))) + 4)
vis = vis | (np.asarray(rimg) > 0) & ~nd.binary_erosion(~vis, iterations=6)   # открытое море и озёра (дальше 6 px от суши) — не трогаем
f = nd.gaussian_filter(vis.astype(np.float32), 0.4 * K)
def rdp(p, eps):
    if len(p) < 3: return p
    a, b = p[0], p[-1]; ab = b - a; L = np.hypot(*ab)
    if L < 1e-6: d = np.hypot(p[1:-1, 0] - a[0], p[1:-1, 1] - a[1])   # замкнутый контур: делим в самой дальней точке
    else: d = np.abs(ab[0] * (p[1:-1, 1] - a[1]) - ab[1] * (p[1:-1, 0] - a[0])) / L
    i = int(np.argmax(d)) + 1
    if d[i - 1] > eps: return np.vstack([rdp(p[:i + 1], eps)[:-1], rdp(p[i:], eps)])
    return np.vstack([a, b])
OD = np.load(SP + 'umap/outerD.npy').astype(np.float32); HH, WW = OD.shape   # U8: берег — только в игровой области и полосе
lines, npts = [], 0
def pieces(c):
    p = np.stack([(c[:, 1] + 0.5) / K, (c[:, 0] + 0.5) / K], 1); ok = OD[np.clip(p[:, 1].astype(int), 0, HH - 1), np.clip(p[:, 0].astype(int), 0, WW - 1)] <= 60
    i = 0
    while i < len(p):
        if not ok[i]: i += 1; continue
        j = i
        while j < len(p) and ok[j]: j += 1
        yield p[i:j]; i = j
for c0 in measure.find_contours(f, 0.5):
  if len(c0) < 6: continue
  for p in pieces(c0):
    if len(p) < 3: continue
    if np.hypot(*(p.max(0) - p.min(0))) < 1.5: continue   # пылинки
    q = np.round(rdp(p, 0.12) * 10).astype(np.int64)
    if len(q) < 2: continue
    enc = [int(q[0, 0]), int(q[0, 1])] + np.diff(q, axis=0).ravel().astype(int).tolist(); lines.append(enc); npts += len(q)
json.dump({'_': 'Береговая линия по видимому контуру (mkcoast.py)', 'lines': lines}, open(OUT + '/coast.json', 'w'), separators=(',', ':'))
print('береговых линий', len(lines), 'точек', npts, 'КБ', os.path.getsize(OUT + '/coast.json') // 1024)
