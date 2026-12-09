# Холмы (lego_hill) — выступ земли, а не кочка: в атласе вместо травяного холма — карта светотени (серый купол: свет слева-сверху, тень
# справа-снизу из исходного рисунка, сильно сглаженная, + 25 % мелкой фактуры), широкий мягкий край (≈ 22 % размера) и затухание к подножию.
# В игре такой набор («rel» в terrain_sprites.json) красится целиком цветом земли под ним: цвет = земля × (1 + (R − 0,5) · rel) × (1 + (G − 0,5)·2·[0,22 0,3 0,16]).
# Запуск после mkterrain_sprites.py / mktone.py: python3 -I mkhills.py   (повторно — не обрабатывает: метка hillsRel)
import os, json
import numpy as np
from PIL import Image
from scipy import ndimage as nd
SP = os.path.dirname(os.path.abspath(__file__)) + '/'; OUT = SP + '../'
J = json.load(open(OUT + 'terrain_sprites.json'))
if J.get('hillsRel'): raise SystemExit('уже обработано (hillsRel)')
A = Image.open(OUT + 'terrain_atlas.webp').convert('RGBA'); a = np.asarray(A).astype(np.float32).copy()
REL = 0.7   # размах светотени: ±35 % цвета (с прозрачностью 0,8 — около ±28 % на экране)
done = 0
for name in ('lego_hill', 'lego_hill_r'):
    st = J['sets'].get(name)
    if not st: continue
    for x0, y0, w, h in st['r']:
        q = a[y0:y0 + h, x0:x0 + w]; al = q[..., 3] / 255; rgb = q[..., :3] / 255
        lum = rgb @ np.array([0.3, 0.59, 0.11], np.float32)
        m = al > 0.5
        if m.sum() < 50: continue
        # высота — купол по силуэту (расстояние до края, слегка сглаженное), свет слева-сверху; 32 % — светотень исходного рисунка
        dist = nd.distance_transform_edt(m); hgt = nd.gaussian_filter(np.sqrt(dist / max(1.0, dist.max())), max(1.5, 0.022 * w))
        gy, gx = np.gradient(hgt * min(w, h) * 0.35); nz = 1 / np.sqrt(1 + gx * gx + gy * gy); lx, ly, lz = -0.55, -0.45, 0.70
        shade = (-gx * lx - gy * ly + lz) * nz - lz   # 0 — ровная земля, > 0 — к свету, < 0 — в тени
        wsum = nd.gaussian_filter(al, max(1.5, 0.025 * w)) + 1e-4; big = nd.gaussian_filter(lum * al, max(1.5, 0.025 * w)) / wsum
        bv = big[m]; big = (big - np.median(bv)) / max(1e-3, bv.std() * 3)
        L = 0.5 + 0.5 * np.clip(shade / max(1e-3, np.abs(shade[m]).max()) * 0.68 + 0.32 * np.clip(big, -1, 1), -1, 1)
        # G — мелкая травяная фактура: высокие частоты исходного рисунка (σ ≈ 1,2 px), нормированные; в игре дают разброс зелени
        hp = lum - nd.gaussian_filter(lum * al, 1.2) / (nd.gaussian_filter(al, 1.2) + 1e-4); hv = hp[m]
        G = 0.5 + 0.5 * np.clip((hp - np.median(hv)) / max(1e-3, hv.std() * 2.2), -1, 1)
        F = 0.25 * min(w, h); t = np.clip(dist / F, 0, 1); edge = t * t * (3 - 2 * t)
        yy = (np.arange(h)[:, None] + 0.5) / h; an = st.get('anchor', 0.6)
        foot = np.clip((1.0 - yy) / 0.25, 0, 1); foot = foot * foot * (3 - 2 * foot)   # нижняя четверть — растворяется
        aa = al * edge * foot * 0.8   # не выше 0,8: фактура земли просвечивает — холм как светотень на ней
        q[..., 0] = q[..., 2] = np.clip(L, 0, 1) * 255; q[..., 1] = np.clip(G, 0, 1) * 255; q[..., 3] = np.clip(aa, 0, 1) * 255
        a[y0:y0 + h, x0:x0 + w] = q; done += 1
    st['rel'] = REL; st['tint'] = [1.0, 1.0]; st['sat'] = 1
# Горы (massif_*, sum_low, sum_dry): мягкое подножие — нижняя треть силуэта растворяется в земле (без резкого контура снизу и по бокам у земли)
ft = 0
for name, st in J['sets'].items():
    if not name.startswith(('massif_', 'sum_low', 'sum_dry')): continue
    for x0, y0, w, h in st['r']:
        q = a[y0:y0 + h, x0:x0 + w]; al = q[..., 3] / 255; m = al > 0.3
        if m.sum() < 50: continue
        ys = np.nonzero(m.any(1))[0]; top, bot = ys[0], ys[-1]; H_ = max(1, bot - top)
        dist = nd.distance_transform_edt(np.pad(m, 1))[1:-1, 1:-1]
        F = max(3.0, 0.16 * min(w, H_)); t = np.clip(dist / F, 0, 1); soft = t * t * (3 - 2 * t)
        t2 = np.clip(dist / max(1.5, 0.04 * min(w, H_)), 0, 1); rim = t2 * t2 * (3 - 2 * t2)   # весь контур — узкая растушёвка
        yy = (np.arange(h)[:, None] - top) / H_; wgt = np.clip((yy - 0.45) / 0.35, 0, 1); wgt = wgt * wgt * (3 - 2 * wgt)   # с середины вниз — всё мягче
        lo = np.clip((yy - 0.7) / 0.3, 0, 1); lo = lo * lo * (3 - 2 * lo)   # у подошвы — ещё и общее затухание до 30 %
        q[..., 3] = np.clip(al * (0.35 + 0.65 * rim) * (1 - wgt * (1 - soft)) * (1 - 0.7 * lo), 0, 1) * 255; a[y0:y0 + h, x0:x0 + w] = q; ft += 1
print('гор с мягким подножием', ft)
Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA').save(OUT + 'terrain_atlas.webp', quality=86, method=6)   # как в mkterrain_sprites.py
J['hillsRel'] = 1; json.dump(J, open(OUT + 'terrain_sprites.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('холмов переделано', done)
