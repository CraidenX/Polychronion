# T1–T4: зоны застройки всех поселений. Уровни и площади (px карты):
#   города:     Посёлок 20, Город 40, Коммуна 60, Полис 90, Мегаполис 130 (один мегаполис на регион);
#   крепости:   Башня 20, Кастелл 30, Замок 45, Цитадель с посадом 60;
#   монастыри:  Скит 20, Монастырь 35, Лавра 50 (крепость и монастырь — не больше Коммуны).
# Начальный уровень: деревня → Посёлок, город → Город (крупные исторические — Коммуна / Полис, Константинополь — Мегаполис),
# крепость → Кастелл, монастырь → Монастырь. Уровень и стены потом меняет механика (поле level, walls в settlements.json).
# Зона растёт от точки по геодезическому расстоянию внутри провинции ∩ видимая суша ∩ без гор (огибает берег, озёра, горы);
# предел — площадь этой зоны. Контур — марширующие квадраты по маске (×4, мягкое размытие) + сглаживание Чайкина, без ступенек.
# Домики — с шагом ~2,1 px (плотность ×2 к пробе). Выход: ../settlezones.json; tools/settlements.json и ../settlements.json — level, walls.
# Запуск после mklandvis.py и mkterrain_sprites.py (нужен umap/tclass.npy), затем — mkterrain_sprites.py ещё раз (зоны свободны от рельефа).
import os, sys, json, heapq, re
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from skimage import measure
SP = os.path.dirname(os.path.abspath(__file__)) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else SP + '..'
LEVELS = {'город': [('Посёлок', 20), ('Город', 40), ('Коммуна', 60), ('Полис', 90), ('Мегаполис', 130)],
          'крепость': [('Башня', 20), ('Кастелл', 30), ('Замок', 45), ('Цитадель с посадом', 60)],
          'монастырь': [('Скит', 20), ('Монастырь', 35), ('Лавра', 50)]}
MEGA = {'Константинополь'}
POLIS = {'Фессалоники', 'Адрианополь', 'Никея', 'Трапезунд', 'Антиохия', 'Тырново', 'Смирна', 'Дамаск', 'Алеппо', 'Иконий', 'Тавриз', 'Тбилиси', 'Венеция', 'Неаполь', 'Палермо'}
COMMUNE = {'Филиппополь', 'Никомедия', 'Прусса', 'Серры', 'Диррахий', 'Охрид', 'Янина', 'Арта', 'Коринф', 'Фивы', 'Афины', 'Синоп', 'Кесария', 'Анкира', 'Эфес',
           'Сердика', 'Видин', 'Белград', 'Скопье', 'Рагуза', 'Месемврия', 'Анхиал', 'Варна', 'Херсон', 'Монемвасия', 'Мистра', 'Кандия', 'Никосия', 'Акра', 'Бейрут', 'Триполи',
           'Эрзурум', 'Феодосиополь', 'Себастия', 'Мелитена', 'Эдесса', 'Амида', 'Ани', 'Мосул', 'Халеб', 'Бари', 'Мессина', 'Рим', 'Генуя', 'Пиза', 'Каффа', 'Сугдея', 'Сарай', 'Тана'}
S_ = json.load(open(SP + 'settlements.json')); S = S_['settlements']
MI = json.load(open(SP + 'mapinfo3.json')); P = MI['provs']
I = np.asarray(Image.open(OUT + '/ids.png').convert('RGB')).astype(np.int32); pid = (I[..., 0] << 8) | I[..., 1]; H, W = pid.shape
vis = nd.binary_erosion(np.asarray(Image.open(OUT + '/landsoft.png')) > 127, iterations=1)   # на 1 px внутрь от видимого берега: сглаженный контур не выходит за берег
tc = np.load(SP + 'umap/tclass.npy'); mtn = ((tc & (4 | 8)) > 0) & (tc != 255)
objs = nd.find_objects(pid)
def kind(s): return 'город' if s['name'] in MEGA | POLIS | COMMUNE else {'деревня': 'город'}.get(s['type'], s['type'])
def start_level(s):
    t = s['type']
    if t == 'деревня' and kind(s) != 'город' or (t == 'деревня' and s['name'] not in MEGA | POLIS | COMMUNE): return 0
    if kind(s) == 'город': return 4 if s['name'] in MEGA else 3 if s['name'] in POLIS else 2 if s['name'] in COMMUNE else 1
    return 1   # крепость → Кастелл, монастырь → Монастырь
mega_reg = set()
for s in sorted(S, key=lambda s: -start_level(s)):
    if 'level' not in s: s['level'] = start_level(s)
    if kind(s) == 'город' and s['level'] == 4:
        reg = P[s['prov']][0]
        if reg in mega_reg: s['level'] = 3   # один мегаполис на регион
        mega_reg.add(reg)
    # стартовая карта: построены только поселения провинций с собственным названием (не «…, земля N»); места остальных — в данных, строятся с нуля
    s['built'] = s['type'] == 'город' or not re.search(r',\s*земля\s*\d+$', P[s['prov']][4])   # исторические города (Адрианополь, Никея…) — всегда, даже в провинции «…, земля N»
    if 'walls' not in s: s['walls'] = (kind(s) == 'крепость') or (kind(s) == 'монастырь' and s['level'] >= 1) or (kind(s) == 'город' and s['level'] >= 2)
# двойники по названию (провинция «Никомедия» с деревней и город Никомедия в соседней «…, земля N»): построен только город (или старший уровень)
_byn = {}
for s in S: _byn.setdefault(s['name'], []).append(s)
for _n, _l in _byn.items():
    if len(_l) < 2: continue
    _k = max(_l, key=lambda s: (s['type'] == 'город', s['level']))
    for s in _l:
        if s is not _k: s['built'] = False
def grow(s, area):
    sl = objs[s['prov']] if s['prov'] < len(objs) else None
    if sl is None: return [], 0
    y0_, x0_ = max(0, sl[0].start - 2), max(0, sl[1].start - 2); y1_, x1_ = min(H, sl[0].stop + 2), min(W, sl[1].stop + 2)
    zone = (pid[y0_:y1_, x0_:x1_] == s['prov'] + 1) & vis[y0_:y1_, x0_:x1_] & ~mtn[y0_:y1_, x0_:x1_]
    if not zone.any(): zone = (pid[y0_:y1_, x0_:x1_] == s['prov'] + 1)
    za = int(zone.sum()); hh, ww = zone.shape
    x, y = int(round(s['x'])) - x0_, int(round(s['y'])) - y0_
    if not (0 <= y < hh and 0 <= x < ww and zone[y, x]): ys, xs = np.nonzero(zone); i = int(np.argmin((xs - x) ** 2 + (ys - y) ** 2)); x, y = int(xs[i]), int(ys[i])
    dist = {(y, x): 0.0}; pq = [(0.0, y, x)]; got = []
    while pq and len(got) < area:
        d, yy, xx = heapq.heappop(pq)
        if d > dist.get((yy, xx), 1e9): continue
        got.append((xx + x0_, yy + y0_))
        for dy, dx, c in ((0, 1, 1), (0, -1, 1), (1, 0, 1), (-1, 0, 1), (1, 1, 1.414), (1, -1, 1.414), (-1, 1, 1.414), (-1, -1, 1.414)):
            a, b = yy + dy, xx + dx
            if 0 <= a < hh and 0 <= b < ww and zone[a, b] and d + c < dist.get((a, b), 1e9): dist[(a, b)] = d + c; heapq.heappush(pq, (d + c, a, b))
    return got, za
def rdp(p, eps):
    if len(p) < 3: return p
    a, b = np.array(p[0]), np.array(p[-1]); ab = b - a; L = np.hypot(*ab) or 1
    d = [abs(ab[0] * (q[1] - a[1]) - ab[1] * (q[0] - a[0])) / L for q in p[1:-1]]; i = int(np.argmax(d)) + 1
    return rdp(p[:i + 1], eps)[:-1] + rdp(p[i:], eps) if d[i - 1] > eps else [p[0], p[-1]]
def chaikin(pts, it=2):
    for _ in range(it):
        q = []
        for i in range(len(pts)):
            a, b = pts[i], pts[(i + 1) % len(pts)]; q += [(0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]), (0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1])]
        pts = q
    return pts
def contour(px):   # маска ×4 с размытием → изолиния 0,5 → Чайкин; координаты в px карты
    xs = np.array([p[0] for p in px]); ys = np.array([p[1] for p in px]); x0, y0 = xs.min() - 2, ys.min() - 2
    m = np.zeros((ys.max() - y0 + 3, xs.max() - x0 + 3), np.float32); m[ys - y0, xs - x0] = 1
    up = nd.gaussian_filter(np.kron(m, np.ones((4, 4), np.float32)), 1.6)
    out = []
    for c in measure.find_contours(up, 0.5):
        if len(c) < 8: continue
        pts = [((p[1] + 0.5) / 4 + x0, (p[0] + 0.5) / 4 + y0) for p in c[::2]]
        q = rdp(chaikin(pts), 0.06); out.append([round(v, 2) for pt in q for v in pt])
    return out
def houses(px, cx, cy, step=2.1):
    st = set(px); rng = np.random.default_rng(len(px) * 7 + int(cx)); out = []; occ = {}
    for x, y in sorted(px, key=lambda p: (p[0] - cx) ** 2 + (p[1] - cy) ** 2):
        n4 = sum((x + dx, y + dy) in st for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
        if n4 < 3: continue
        if (x - cx) ** 2 + (y - cy) ** 2 < 4: continue
        gx, gy = int(x // step), int(y // step); ok = True
        for a in (gx - 1, gx, gx + 1):
            for b in (gy - 1, gy, gy + 1):
                for (u, v) in occ.get((a, b), ()):
                    if (u - x) ** 2 + (v - y) ** 2 < step * step: ok = False
        if ok: occ.setdefault((gx, gy), []).append((x, y)); out.append([round(x + 0.5 + float(rng.uniform(-0.35, 0.35)), 2), round(y + 0.5 + float(rng.uniform(-0.35, 0.35)), 2)])
    return out
Z = []; tot = 0; PXS = []
for s in S:
    lv = LEVELS[kind(s)][s['level']]; area = lv[1]
    px, za = grow(s, area); tot += len(px)
    if not px: Z.append(None); continue
    cx = round(float(np.mean([p[0] for p in px])) + 0.5, 2); cy = round(float(np.mean([p[1] for p in px])) + 0.5, 2)
    Z.append({'prov': s['prov'], 'kind': kind(s), 'level': s['level'], 'lname': lv[0], 'area': len(px), 'zone': za, 'walls': bool(s['walls']), 'built': bool(s['built']),
              'c': [cx, cy], 'poly': contour(px), 'houses': houses(px, cx - 0.5, cy - 0.5)})
    PXS.append(px)
json.dump({'_': 'Зоны застройки поселений (mksettlezones.py): по порядку settlements.json', 'levels': LEVELS, 'zones': Z}, open(OUT + '/settlezones.json', 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump(S_, open(SP + 'settlements.json', 'w'), ensure_ascii=False, indent=1)
zm = np.zeros((H, W), bool)
for px in PXS:
    for x, y in px: zm[y, x] = True
np.save(SP + 'umap/settlezones.npy', zm)   # маска застройки — для mkterrain_sprites (там ничего не ставится)
json.dump({'_': 'Поселения (копия tools/settlements.json)', 'clear': {'город': 12, 'крепость': 9, 'монастырь': 6, 'деревня': 6}, 'settlements': S}, open(OUT + '/settlements.json', 'w'), ensure_ascii=False, separators=(',', ':'))
from collections import Counter
print('зон', sum(1 for z in Z if z), 'px всего', tot, 'уровни', Counter((z['kind'], z['lname']) for z in Z if z), 'стены', sum(1 for z in Z if z and z['walls']),
      'КБ', os.path.getsize(OUT + '/settlezones.json') // 1024)
