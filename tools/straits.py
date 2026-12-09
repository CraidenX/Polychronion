# Переправы через узкие проливы (суша — суша), общие для mknav.py (проходимость) и игры (пунктир на карте, ../straits.json).
# Войска переправляются только здесь; море и прочие проливы пока непроходимы (морские высадки — отдельная механика).
# Точка — середина пролива (долгота, широта); концы ищутся сами: ближайшие берега двух разных кусков игровой суши у точки.
# Запуск отдельно — проверка и картинка: python3 -I straits.py [out.png]
import os, sys, json
import numpy as np
from scipy import ndimage as nd
SP = os.path.dirname(os.path.abspath(__file__)) + '/'
CROSS = [
    ('Босфор', 'Константинополь — Хрисополь', 29.03, 41.05),
    ('Геллеспонт', 'Галлиполи — Лампсак', 26.68, 40.37),
    ('Еврип', 'Халкида — Беотия', 23.59, 38.46),
    ('Мессинский пролив', 'Мессина — Реджо', 15.64, 38.22),
    ('Самосский пролив', 'Самос — Микале', 27.06, 37.69),
    ('Рион — Антирион', 'Ахайя — Навпакт', 21.77, 38.32),
    ('Керченский пролив', 'Боспор — Таматарха', 36.58, 45.30),
    ('Ореосский пролив', 'Эвбея — Фессалия', 23.06, 39.0),
    ('Хиосский пролив', 'Хиос — Эрифры', 26.25, 38.36),
]
def to_px(lon, lat, W):
    F = json.load(open(SP + 'umap/fit.json')); KF = W / F.get('W', 2000); L0, SX, P0, SY = F['p'][0], F['p'][1] * KF, F['p'][2], F['p'][3] * KF
    return (lon - L0) * SX, (P0 - lat) * SY
def km_per_px(W, lat):
    F = json.load(open(SP + 'umap/fit.json')); KF = W / F.get('W', 2000); SX, SY = F['p'][1] * KF, F['p'][3] * KF
    return 111.3 * np.cos(np.radians(lat)) / SX, 111.3 / SY
def find(land, zone, R=45):
    """→ список {name, sub, a: [x, y], b: [x, y], km, px} — отрезок через воду между двумя разными кусками суши (оба — в игровой зоне)"""
    H, W = land.shape; out = []
    for name, sub, lon, lat in CROSS:
        x, y = to_px(lon, lat, W); x, y = int(round(x)), int(round(y))
        y0, y1, x0, x1 = max(0, y - R), min(H, y + R + 1), max(0, x - R), min(W, x + R + 1)
        L = land[y0:y1, x0:x1] & nd.binary_dilation(zone, iterations=6)[y0:y1, x0:x1]
        lab, n = nd.label(L, structure=np.ones((3, 3)))
        if n < 2: out.append({'name': name, 'sub': sub, 'skip': 'одна суша у точки'}); continue
        # два куска: ближайшие к точке; концы — ближайшая пара их береговых пикселей
        dt = [nd.distance_transform_edt(lab != k) for k in range(1, n + 1)]
        cy, cx = y - y0, x - x0; near = sorted(range(n), key=lambda k: dt[k][cy, cx])[:2]
        A = np.argwhere(lab == near[0] + 1); B = np.argwhere(lab == near[1] + 1)
        dA = dt[near[1]][A[:, 0], A[:, 1]]; ia = int(np.argmin(dA)); pa = A[ia]
        dB = ((B - pa) ** 2).sum(1); pb = B[int(np.argmin(dB))]
        kx, ky = km_per_px(W, lat); km = float(np.hypot((pb[1] - pa[1]) * kx, (pb[0] - pa[0]) * ky))
        out.append({'name': name, 'sub': sub, 'a': [int(pa[1] + x0), int(pa[0] + y0)], 'b': [int(pb[1] + x0), int(pb[0] + y0)], 'km': round(km, 1), 'px': round(float(np.hypot(*(pb - pa))), 1)})
    return out
if __name__ == '__main__':
    m = np.load(SP + 'umap/masks.npz'); land, zone = m['land'], m['zone']
    S = find(land, zone)
    for s in S: print(s)
    if len(sys.argv) > 1:
        from PIL import Image, ImageDraw
        Image.MAX_IMAGE_PIXELS = None; im = Image.open(SP + '../map_wc.jpg').convert('RGB'); tiles = []
        for s in S:
            if 'a' not in s: continue
            cx, cy = (s['a'][0] + s['b'][0]) // 2, (s['a'][1] + s['b'][1]) // 2; c = im.crop((cx - 60, cy - 60, cx + 60, cy + 60)).resize((240, 240), Image.NEAREST); d = ImageDraw.Draw(c)
            f = lambda p: ((p[0] - cx + 60) * 2, (p[1] - cy + 60) * 2); d.line([f(s['a']), f(s['b'])], fill=(255, 0, 0), width=3); d.text((4, 4), f"{s['name']} {s['km']} км", fill=(255, 255, 255)); tiles.append(c)
        sh = Image.new('RGB', (240 * len(tiles), 240)); [sh.paste(t, (240 * i, 0)) for i, t in enumerate(tiles)]; sh.save(sys.argv[1])
