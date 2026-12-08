# W4: мини-карта по режиму — minimap_geo.jpg (из дальней карты map_wc.jpg — стиль по умолчанию) и minimap_pol.jpg (начальные владельцы: заливка цветом державы, тёмные границы держав).
# Политическую игра перерисовывает сама (polMini в 6_ui.js) при смене владельцев, не чаще раза в игровой месяц; картинка — до первого пересчёта.
# Запуск из корня: python3 tools/make_minimap.py   (после mkbake.py; для политической — umap/owners0.json из node tools/dumpowners.js)
import json, os
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
W, H = 640, 350
geo = Image.open('map_wc.jpg').convert('RGB').resize((W, H), Image.LANCZOS); geo.save('minimap_geo.jpg', quality=85)
if os.path.exists('tools/umap/owners0.json'):
    O = json.load(open('tools/umap/owners0.json')); P = json.load(open('tools/mapinfo3.json'))['provs']
    I = np.asarray(Image.open('ids.png').convert('RGB')).astype(np.int32); pid = ((I[..., 0] << 8) | I[..., 1]) - 1; h0, w0 = pid.shape
    ys = ((np.arange(H) + 0.5) * h0 / H).astype(int); xs = ((np.arange(W) + 0.5) * w0 / W).astype(int); s = pid[ys[:, None], xs[None, :]]
    fl = sorted(set(f for f in O['prov'] if f)); fi = {f: i for i, f in enumerate(fl)}
    own = np.full(s.shape, -1); ok = s >= 0
    own[ok] = [fi.get(O['prov'][k], -1) if O['prov'][k] not in (None, 'free', 'rebel') and P[k] and P[k][0] >= 0 else -1 for k in s[ok]]
    g = np.asarray(geo).astype(np.float32); l = g @ np.array([0.3, 0.59, 0.11], np.float32)
    out = g.copy(); L_ = s >= 0; out[L_] = 64 + (g[L_] * 0.35 + l[L_][:, None] * 0.65) * 0.75   # суша: обесцвечивание 65 % и высветление — как политическая карта; море — как есть
    col = np.array([[int(O['col'][f][i:i + 2], 16) for i in (1, 3, 5)] for f in fl], np.float32)
    m = own >= 0; out[m] = out[m] * 0.45 + col[own[m]] * 0.55
    b = np.zeros(s.shape, bool); land = s >= 0
    for dy, dx in ((0, 1), (1, 0)):
        a1 = own[:H - dy, :W - dx]; a2 = own[dy:, dx:]; l1 = land[:H - dy, :W - dx]; l2 = land[dy:, dx:]
        e = (a1 != a2) & l1 & l2; b[:H - dy, :W - dx] |= e
    out[b] = [34, 24, 28]
    Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save('minimap_pol.jpg', quality=88)
print('мини-карты готовы')
