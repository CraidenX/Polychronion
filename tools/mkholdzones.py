# AC1: зоны охвата владений (по прототипу zones_proto2.py) — для всех 1300 мест, построенных и нет.
#   Радиус (px карты) по уровню: Посёлок 6, Город 7, Коммуна 8, Полис 10, Мегаполис 13; Башня 5, Кастелл 6, Замок 8, Цитадель с посадом 9;
#   Скит 5, Монастырь 6, Лавра 8; непостроенное место — 6.
#   Точка принадлежит владению с наименьшим «расстояние / радиус» (крупный не режет мелкий и наоборот) и лежит в его круге.
#   Зазор между зонами ≥ 1,5 px карты: точка отдаётся зоне, только если (d2/r2 − d1/r1)·min(r1, r2) ≥ 1,5.
#   Суша — по карте провинций (ids.png); море — не дальше 3 px от берега.
#   Сглаживание: закрыть протоки уже 8 px (замыкание кругом r = 4), заполнить дыры, скруглить (размыкание кругом r = 1);
#   после — снова в пределах своего круга, своей доли, зазора и ≤ 4 px от суши (протока шириной 8 px — не дальше 4 px от берега).
#   Остаётся одна (наибольшая) часть зоны.
# Выход: ../holdzones.json — радиусы и уровни; по каждой зоне: рамка [x0, y0, w, h], маска (RLE по строкам рамки: чередование длин 0/1, base36),
#        контур (марширующие квадраты по слегка размытой маске + сглаживание Чайкина), площадь; ../holdzones.png — растр номеров зон
#        (номер + 1 в R·256 + G; 0 — вне зон) для правил и проверок.
# Запуск: python3 mkholdzones.py   (после mksettlezones.py: берёт центры и уровни из ../settlezones.json)
import os, json
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from skimage import measure

SP = os.path.dirname(os.path.abspath(__file__)) + '/'
OUT = SP + '..'
RAD = {'Посёлок': 6, 'Город': 7, 'Коммуна': 8, 'Полис': 10, 'Мегаполис': 13, 'Башня': 5, 'Кастелл': 6, 'Замок': 8, 'Цитадель с посадом': 9,
       'Скит': 5, 'Монастырь': 6, 'Лавра': 8}
R_UNBUILT, GAP, SEA, CLOSE_R, OPEN_R = 6, 1.5, 3, 4, 1

Z = json.load(open(OUT + '/settlezones.json'))['zones']
I = np.asarray(Image.open(OUT + '/ids.png').convert('RGB')).astype(np.int32); pid = (I[..., 0] << 8) | I[..., 1]; H, W = pid.shape
LAND = pid > 0
LD3 = nd.binary_dilation(LAND, iterations=SEA)                                        # море — не дальше 3 px
LD4 = nd.binary_dilation(LAND, iterations=CLOSE_R)                                    # закрытая протока — не дальше 4 px
C = np.array([q['c'] for q in Z], float)
rad = np.array([RAD.get(q['lname'], 8) if q['built'] else R_UNBUILT for q in Z], float)
tree = cKDTree(C)

def disk(r):
    y, x = np.mgrid[-r:r + 1, -r:r + 1]; return x * x + y * y <= r * r + 0.5

out, raster = [], np.zeros((H, W), np.int32)
for k, q in enumerate(Z):
    r = rad[k]; m = int(np.ceil(r)) + CLOSE_R + 2
    cx, cy = C[k]
    x0, y0 = max(0, int(np.floor(cx)) - m), max(0, int(np.floor(cy)) - m); x1, y1 = min(W, int(np.floor(cx)) + m + 1), min(H, int(np.floor(cy)) + m + 1)
    ys, xs = np.mgrid[y0:y1, x0:x1]; px, py = xs + 0.5, ys + 0.5                 # центр пикселя
    D, J = tree.query(np.c_[px.ravel(), py.ravel()], k=min(12, len(Z)))
    S = D / rad[J]; o = np.argsort(S, 1); a = np.arange(len(o))
    j1, j2 = J[a, o[:, 0]], J[a, o[:, 1]]; s1, s2 = S[a, o[:, 0]], S[a, o[:, 1]]
    own = (j1 == k).reshape(ys.shape)
    gap = ((s2 - s1) * np.minimum(rad[j1], rad[j2]) >= GAP).reshape(ys.shape)
    d = np.hypot(px - cx, py - cy); disc = d <= r
    base = own & gap & disc
    inz = base & LD3[y0:y1, x0:x1]
    if inz.any():
        cm = nd.binary_closing(np.pad(inz, CLOSE_R + 1), structure=disk(CLOSE_R))[CLOSE_R + 1:-CLOSE_R - 1, CLOSE_R + 1:-CLOSE_R - 1]
        cm = nd.binary_fill_holes(cm | inz)
        cm = nd.binary_opening(cm, structure=disk(OPEN_R)) | (inz & nd.binary_erosion(inz))   # скругление без потери тела зоны
        z = cm & base & LD4[y0:y1, x0:x1]
        lab, n = nd.label(z)
        if n > 1:   # одна часть: та, где центр, иначе — наибольшая
            ci, cj = int(cy) - y0, int(cx) - x0
            keep = lab[ci, cj] if 0 <= ci < lab.shape[0] and 0 <= cj < lab.shape[1] and lab[ci, cj] else 1 + int(np.argmax(nd.sum(z, lab, range(1, n + 1))))
            z = lab == keep
    else:
        z = inz
    yy, xx = np.nonzero(z)
    if not len(yy):
        out.append({'bb': [int(round(cx)), int(round(cy)), 0, 0], 'm': '', 'poly': [], 'a': 0}); continue
    bx0, by0, bx1, by1 = xx.min(), yy.min(), xx.max() + 1, yy.max() + 1
    zz = z[by0:by1, bx0:bx1]
    raster[y0 + by0:y0 + by1, x0 + bx0:x0 + bx1][zz] = k + 1
    flat = zz.ravel().astype(np.int8); idx = np.flatnonzero(np.diff(flat)) + 1
    runs = np.diff(np.r_[0, idx, len(flat)])
    if flat[0]: runs = np.r_[0, runs]   # серии начинаются с нулей
    rle = ','.join(np.base_repr(int(v), 36).lower() for v in runs)
    # контур: маска ×4, мягкое размытие, изолиния 0,5, Чайкин
    up = np.kron(np.pad(zz, 1).astype(float), np.ones((4, 4))); up = nd.gaussian_filter(up, 1.6)
    polys = []
    for cont in measure.find_contours(up, 0.5):
        P = np.c_[cont[:, 1] / 4 + x0 + bx0 - 1, cont[:, 0] / 4 + y0 + by0 - 1]
        for _ in range(2):   # Чайкин (замкнутый контур)
            Q = np.roll(P, -1, 0); P = np.stack([0.75 * P + 0.25 * Q, 0.25 * P + 0.75 * Q], 1).reshape(-1, 2)
        P = P[::20]
        if len(P) >= 4: polys.append([round(float(v), 1) for v in P.ravel()])
    out.append({'bb': [int(x0 + bx0), int(y0 + by0), int(bx1 - bx0), int(by1 - by0)], 'm': rle, 'poly': polys, 'a': int(zz.sum())})

# проверка зазора: соседние зоны не касаются (между пикселями разных зон — не меньше одного пустого)
lab = raster
touch = 0
for dy, dx in ((0, 1), (1, 0), (1, 1), (1, -1)):
    A = lab[max(0, -dy):H - max(0, dy), max(0, -dx):W - max(0, dx)]; B = lab[max(0, dy):, max(0, dx):][:A.shape[0], :A.shape[1]]
    touch += int(((A > 0) & (B > 0) & (A != B)).sum())
names = json.load(open(SP + 'settlements.json'))['settlements']
KIND = {'город': 0, 'крепость': 1, 'монастырь': 2}
# h: для правил (AC3) — [провинция, x, y, построено, стены (только у построенного), вид 0 город / 1 крепость / 2 монастырь, уровень, площадь поселения]; n — имена
H_ = [[q['prov'], round(q['c'][0], 1), round(q['c'][1], 1), 1 if q['built'] else 0, 1 if (q['built'] and q['walls']) else 0, KIND.get(q['kind'], 0), q['level'], q['area']] for q in Z]
json.dump({'_': 'AC1 зоны охвата владений (mkholdzones.py)', 'rad': RAD, 'r0': R_UNBUILT, 'gap': GAP, 'r': [float(v) for v in rad], 'h': H_, 'n': [s['name'] for s in names], 'zones': out},
          open(OUT + '/holdzones.json', 'w'), ensure_ascii=False, separators=(',', ':'))
im = np.zeros((H, W, 3), np.uint8); im[..., 0] = (raster >> 8) & 255; im[..., 1] = raster & 255
Image.fromarray(im).save(OUT + '/holdzones.png', optimize=True)
area = np.array([o['a'] for o in out])
print('зон', len(out), 'пустых', int((area == 0).sum()), 'площадь ср', round(float(area.mean()), 1), 'касаний пикселей разных зон', touch)
for nm in ('Константинополь', 'Пера', 'Галата'):
    ks = [k for k, s in enumerate(names) if s['name'] == nm]
    for k in ks: print(nm, k, Z[k]['lname'], 'r', rad[k], 'площадь', out[k]['a'], 'рамка', out[k]['bb'])
