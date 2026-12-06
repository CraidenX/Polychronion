# P1: видимый контур «суша / вода» — по цвету плиток ближнего уровня (hi_wcc, 2× карты), включая озёра и большие реки.
# Безопасная зона — суша, сжатая на ~1 px карты (≈ 3–4 px экрана при 4×). Мягкая маска — для страховки (P3): размытие ~1,2 px.
# Выход: umap/landvis.npz (vis, safe — 2× карты), ../landsoft.png (1× карты, 0..255 — мягкая маска суши для игры и запекания).
# Запуск после NOICONS=1 mkwater.py (нужны плитки hi_wcc) и до mkterrain_sprites.py: python3 -I mklandvis.py ..
import os, sys, json
import numpy as np
from PIL import Image
from scipy import ndimage as nd
SP = os.path.dirname(os.path.abspath(__file__)) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else SP + '..'
m = np.load(SP + 'umap/masks.npz'); land = m['land']; H, W = land.shape
idx = json.load(open(OUT + '/hi_wcc/index.json')); T = idx['T']
vis = np.repeat(np.repeat(land, 2, 0), 2, 1)   # где плитки нет — суша по данным
for tx, ty in idx['tiles']:
    a = np.asarray(Image.open(OUT + f'/hi_wcc/{tx}_{ty}.jpg').convert('RGB')).astype(np.int16); h, w = a.shape[:2]
    sea = (a[..., 2] > a[..., 0] + 18) & (a[..., 2] > a[..., 1] - 5)   # вода по цвету подложки (как в lego_render9.py)
    y0, x0 = ty * T * 2, tx * T * 2; vis[y0:y0 + h, x0:x0 + w] = ~sea[:min(h, 2 * H - y0), :min(w, 2 * W - x0)]
vis = ~nd.binary_opening(~vis, iterations=2)            # шум цвета (тени, блики) — не вода
from PIL import ImageDraw   # большие реки (rivers.json, b = 1) — вода: лента шириной w/4 px карты (как в игре при 4×)
rimg = Image.new('L', (2 * W, 2 * H), 0); dr = ImageDraw.Draw(rimg)
for e in json.load(open(OUT + '/rivers.json'))['edges']:
    if e['b']: p = e['p']; dr.line([(p[i] * 2, p[i + 1] * 2) for i in range(0, len(p), 2)], fill=255, width=max(2, int(round(e['w'] / 2))))
vis &= ~(np.asarray(rimg) > 0)
vis = nd.binary_opening(vis, iterations=1)
safe = nd.binary_erosion(vis, iterations=2)              # ≈ 1 px карты от кромки
np.savez_compressed(SP + 'umap/landvis.npz', vis=vis, safe=safe)
soft = nd.gaussian_filter(vis.astype(np.float32), 2.4)   # 1,2 px карты
soft = np.clip(soft * 1.6 - 0.3, 0, 1).reshape(H, 2, W, 2).mean((1, 3))
Image.fromarray((soft * 255).astype(np.uint8)).save(OUT + '/landsoft.png', optimize=True)
print('видимая суша 2×:', vis.shape, 'расхождение с масками данных, % px', round(100 * float((vis.reshape(H, 2, W, 2).mean((1, 3)) > 0.5) .__ne__(land).mean()), 2),
      'landsoft.png КБ', os.path.getsize(OUT + '/landsoft.png') // 1024)
