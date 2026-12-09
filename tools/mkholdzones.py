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
# Нарезка — сразу под наибольший уровень каждого вида (город 13, крепость 9, монастырь 8): зона не отнимает землю, которую сосед получит при росте.
# Наслоение до OVER px допускается (точка — у всех, чьё «расстояние / радиус» хуже лучшего не больше чем на OVER px); ядро каждого места
# (min(4 px, 0,42 расстояния до ближайшего соседа)) — только его. В игре зона = максимальная ∩ круг радиуса текущего уровня (растёт с поселением).
OVER = 1.5
RK = {k: [RAD[n] for n, _ in v] for k, v in json.load(open(OUT + '/settlezones.json'))['levels'].items()}   # радиусы по ступеням вида
RMAX = {k: max(v) for k, v in RK.items()}

Z = json.load(open(OUT + '/settlezones.json'))['zones']
I = np.asarray(Image.open(OUT + '/ids.png').convert('RGB')).astype(np.int32); pid = (I[..., 0] << 8) | I[..., 1]; H, W = pid.shape
LAND = pid > 0
LD3 = nd.binary_dilation(LAND, iterations=SEA)                                        # море — не дальше 3 px
LD4 = nd.binary_dilation(LAND, iterations=CLOSE_R)                                    # закрытая протока — не дальше 4 px
C = np.array([q['c'] for q in Z], float)
rad_cur = np.array([RAD.get(q['lname'], 8) if q['built'] else R_UNBUILT for q in Z], float)   # нынешний радиус
rad = np.array([RMAX.get(q['kind'], 13) for q in Z], float)                                       # наибольший — для нарезки
tree = cKDTree(C); DN = tree.query(C, 2)[0][:, 1]; CORE = np.minimum(4.0, 0.42 * DN)

def disk(r):
    y, x = np.mgrid[-r:r + 1, -r:r + 1]; return x * x + y * y <= r * r + 0.5

out, raster = [], np.zeros((H, W), np.int32); SCORE = np.full((H, W), np.inf, np.float32); CUR_A = []
for k, q in enumerate(Z):
    r = rad[k]; m = int(np.ceil(r)) + CLOSE_R + 2
    cx, cy = C[k]
    x0, y0 = max(0, int(np.floor(cx)) - m), max(0, int(np.floor(cy)) - m); x1, y1 = min(W, int(np.floor(cx)) + m + 1), min(H, int(np.floor(cy)) + m + 1)
    ys, xs = np.mgrid[y0:y1, x0:x1]; px, py = xs + 0.5, ys + 0.5                 # центр пикселя
    D, J = tree.query(np.c_[px.ravel(), py.ravel()], k=min(12, len(Z)))
    S = D / rad[J]; o = np.argsort(S, 1); a = np.arange(len(o))
    j1, j2 = J[a, o[:, 0]], J[a, o[:, 1]]; s1, s2 = S[a, o[:, 0]], S[a, o[:, 1]]
    sk = np.where(J == k, S, np.inf).min(1)   # своё «расстояние / радиус» (k — среди 12 ближайших)
    own = ((sk - s1) * np.minimum(rad[k], rad[j1]) <= OVER).reshape(ys.shape)
    Dj = D.reshape(ys.shape + (-1,)); Jj = J.reshape(ys.shape + (-1,))
    foreign_core = ((Dj <= CORE[Jj]) & (Jj != k)).any(-1)   # ядро соседа — не наше
    d = np.hypot(px - cx, py - cy); disc = d <= r
    base = ((own & ~foreign_core) | (d <= CORE[k])) & disc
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
    rc = rad_cur[k]; dd = np.hypot(xx + x0 + 0.5 - cx, yy + y0 + 0.5 - cy); cur = dd <= rc   # растр — нынешние зоны; в наслоении — у кого «расстояние / радиус» меньше
    ry, rx = yy[cur] + y0, xx[cur] + x0; sc = dd[cur] / rc; better = sc < SCORE[ry, rx]; raster[ry[better], rx[better]] = k + 1; SCORE[ry[better], rx[better]] = sc[better]; CUR_A.append(int(cur.sum()))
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
json.dump({'_': 'AC1 зоны охвата владений (mkholdzones.py); маски — под наибольший уровень, в игре ∩ круг rk[вид][уровень]', 'rad': RAD, 'r0': R_UNBUILT, 'over': OVER, 'rk': RK, 'r': [float(v) for v in rad_cur], 'rmax': [float(v) for v in rad], 'h': H_, 'n': [s['name'] for s in names], 'zones': out},
          open(OUT + '/holdzones.json', 'w'), ensure_ascii=False, separators=(',', ':'))
im = np.zeros((H, W, 3), np.uint8); im[..., 0] = (raster >> 8) & 255; im[..., 1] = raster & 255
Image.fromarray(im).save(OUT + '/holdzones.png', optimize=True)
area = np.array([o['a'] for o in out])
print('зон', len(out), 'пустых', int((area == 0).sum()), 'площадь ср', round(float(area.mean()), 1), 'касаний пикселей разных зон', touch)
for nm in ('Константинополь', 'Пера', 'Галата'):
    ks = [k for k, s in enumerate(names) if s['name'] == nm]
    for k in ks: print(nm, k, Z[k]['lname'], 'r', rad[k], 'площадь', out[k]['a'], 'рамка', out[k]['bb'])
# проверка под наибольший уровень: наслоение и «сжатые» зоны (доля круга, без учёта моря — по суше в круге)
U = np.zeros((H, W), np.uint8)
for k, o in enumerate(out):
    if not o['a']: continue
    x0, y0, w, h = o['bb']; flat = np.zeros(w * h, np.uint8); p = 0; v = 0
    for t in o['m'].split(','): L = int(t, 36); flat[p:p + L] = v; p += L; v ^= 1
    U[y0:y0 + h, x0:x0 + w] += flat.reshape(h, w)
ov = int((U > 1).sum()); tot = int((U > 0).sum())
def landfrac(k, r):
    cx, cy = C[k]; x0, y0 = max(0, int(cx - r)), max(0, int(cy - r)); ys, xs = np.mgrid[y0:min(H, int(cy + r) + 1), x0:min(W, int(cx + r) + 1)]
    dk = np.hypot(xs + 0.5 - cx, ys + 0.5 - cy) <= r; return max(1, int((dk & LD3[ys, xs]).sum()))
fr = np.array([o['a'] / landfrac(k, rad[k]) for k, o in enumerate(out)]); fc = np.array([CUR_A[k] / landfrac(k, rad_cur[k]) if k < len(CUR_A) else 1 for k in range(len(out))])
print(f'наибольший уровень: наслоение {ov} px ({100 * ov / max(1, tot):.1f} % площади зон); доля своего круга (суша): медиана {np.median(fr):.2f}, < 0,5 — {int((fr < 0.5).sum())}, < 0,35 — {int((fr < 0.35).sum())}')
print(f'нынешние уровни: доля круга медиана {np.median(fc):.2f}, < 0,6 — {int((fc < 0.6).sum())}; ядро: мин {CORE.min():.1f} px')
