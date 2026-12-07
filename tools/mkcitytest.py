# ВРЕМЕННО: тест размеров городов (режим ?sizetest=1 в адресе игры). 15 городов — каждый со своей площадью застройки (px карты).
# Зона застройки растёт от точки поселения по геодезическому расстоянию (8 соседей, диагональ √2) внутри зоны размещения:
# своя провинция ∩ видимая суша ∩ без гор (проходимых и непроходимых) — огибает берег, озёра и горы. Константинополь — вся провинция.
# Внутри — домики (athos_monasteries) с шагом ~3 px и цитадель (athos_karyes) в точке поселения; по контуру — стена (рисует игра).
# Выход: ../citytest.json. Запуск: python3 -I mkcitytest.py ..   (удалить вместе с режимом, когда размер выбран)
import os, sys, json, heapq
import numpy as np
from PIL import Image
from scipy import ndimage as nd
SP = os.path.dirname(os.path.abspath(__file__)) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else SP + '..'
TEST = [(12, 'Мельник', 'горная долина'), (15, 'Тасос', 'остров'), (20, 'Галлиполи', 'узкий полуостров'), (25, 'Родосто', 'берег Мраморного моря'),
        (30, 'Христополь', 'узкая полоса между горами и морем'), (40, 'Драма', 'равнина'), (45, 'Серры', 'равнина у подножия гор'),
        (50, 'Филиппополь', 'долина реки'), (60, 'Дидимотих', 'река'), (80, 'Фессалоники', 'залив'), (90, 'Адрианополь', 'слияние рек'),
        (100, 'Никея', 'берег озера'), (120, 'Никомедия', 'вершина залива'), (130, 'Прусса', 'подножие Олимпа Вифинского'), (140, 'Пергам', 'холмы')]
S = json.load(open(SP + 'settlements.json'))['settlements']
pick = lambda n: next(s for s in S if n in s['name'] and s['type'] == 'город')
I = np.asarray(Image.open(OUT + '/ids.png').convert('RGB')).astype(np.int32); pid = (I[..., 0] << 8) | I[..., 1]; H, W = pid.shape
vis = np.asarray(Image.open(OUT + '/landsoft.png')) > 127
tc = np.load(SP + 'umap/tclass.npy'); mtn = ((tc & (4 | 8)) > 0) & (tc != 255)
def grow(s, area):   # геодезический рост от точки: Дейкстра внутри зоны, первые area пикселей
    zone = (pid == s['prov'] + 1) & vis & ~mtn
    x0, y0 = int(round(s['x'])), int(round(s['y']))
    if not zone[y0, x0]:   # точка на краю — ближайший пиксель зоны
        ys, xs = np.nonzero(zone); i = int(np.argmin((xs - x0) ** 2 + (ys - y0) ** 2)); x0, y0 = int(xs[i]), int(ys[i])
    dist = {(y0, x0): 0.0}; pq = [(0.0, y0, x0)]; got = []
    while pq and len(got) < area:
        d, y, x = heapq.heappop(pq)
        if d > dist.get((y, x), 1e9): continue
        got.append((x, y))
        for dy, dx, c in ((0, 1, 1), (0, -1, 1), (1, 0, 1), (-1, 0, 1), (1, 1, 1.414), (1, -1, 1.414), (-1, 1, 1.414), (-1, -1, 1.414)):
            yy, xx = y + dy, x + dx
            if 0 <= yy < H and 0 <= xx < W and zone[yy, xx] and d + c < dist.get((yy, xx), 1e9): dist[(yy, xx)] = d + c; heapq.heappush(pq, (d + c, yy, xx))
    return got, int(zone.sum()), (x0, y0)
def houses(px, cx, cy, step=3.0):   # домики: сетка ~3 px внутри, без краевых пикселей и центра (там цитадель)
    st = set(px); rng = np.random.default_rng(len(px)); out = []
    for x, y in px:
        if (x + 1, y) not in st or (x - 1, y) not in st or (x, y + 1) not in st or (x, y - 1) not in st: continue
        if (x - cx) ** 2 + (y - cy) ** 2 < 6: continue
        if all((x - a) ** 2 + (y - b) ** 2 >= step * step for a, b in out): out.append((x, y))
    return [[x + round(float(rng.uniform(-0.3, 0.3)), 2), y + round(float(rng.uniform(-0.3, 0.3)), 2)] for x, y in out]
cities = []
for area, name, terr in TEST:
    s = pick(name); px, zarea, (cx, cy) = grow(s, area)
    cities.append({'name': name, 'terrain': terr, 'size': area, 'got': len(px), 'zone': zarea, 'x': cx, 'y': cy, 'px': px, 'houses': houses(px, cx, cy)})
    print(f'{name:12s} {area:4d} px: выросло {len(px):4d} (зона размещения {zarea})')
cp = next(s for s in S if s['name'] == 'Константинополь'); ys, xs = np.nonzero(pid == cp['prov'] + 1); px = [(int(x), int(y)) for x, y in zip(xs, ys)]
cities.append({'name': 'Константинополь', 'terrain': 'вся провинция', 'size': len(px), 'got': len(px), 'zone': len(px), 'x': int(cp['x']), 'y': int(cp['y']), 'px': px, 'houses': houses(px, int(cp['x']), int(cp['y']))})
json.dump({'_': 'ВРЕМЕННО: тест размеров городов (mkcitytest.py), режим ?sizetest=1', 'cities': cities}, open(OUT + '/citytest.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('Константинополь', len(px), 'px; citytest.json КБ', os.path.getsize(OUT + '/citytest.json') // 1024)
