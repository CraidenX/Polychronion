# Ближний уровень рельефа: классы местности, расстановка нарисованных спрайтов (горы, холмы, перевалы, уникальные горы), атлас.
# Логика — по образцу terrain_kit/render_terrain.py (автор), но на всю карту и в пикселях карты (проба рисовала в 3× — размеры /3).
# Входы: umap/masks.npz, terrain/height.png, terrain/type.png, umap/passes.json, umap/fit.json, terrain_ranges.json (ручной список хребтов),
#        terrain_art/<набор>/peak_N.png (вырезаны terrain_kit/cut.py), ../icons.bin, ../icons2.bin (деревья акварели)
# Выходы: ../terrain_atlas.webp + ../terrain_sprites.json (атлас: место, размер, привязка; спрайты на карте; уникальные горы),
#         ../icons_t.bin, ../icons_t2.bin (деревья без тех, что под уникальными горами и на непроходимых хребтах — для ближнего уровня),
#         umap/tclass.npy — класс местности каждого пикселя (тот же, что на картинке; его читает mkroadcost.py для скорости).
# Запуск: python3 -I mkterrain_sprites.py ..
import os, sys, json, glob, struct
import numpy as np
from PIL import Image
from scipy import ndimage as nd
SP = os.path.dirname(os.path.abspath(__file__)) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else SP + '..'
ART = SP + 'terrain_art'
rng = np.random.default_rng(11)
m = np.load(SP + 'umap/masks.npz')
land = m['land']; H, W = land.shape
def noise(scale, octaves=4, ridged=False, r=rng):
    out = np.zeros((H, W), np.float32); amp = 1.0; tot = 0
    for o in range(octaves):
        s = max(0.8, scale / 2 ** o)
        n = nd.gaussian_filter(r.standard_normal((H, W)).astype(np.float32), s); n /= n.std() + 1e-6
        if ridged: n = 1 - np.abs(n)
        out += amp * n; tot += amp; amp *= 0.5
    return out / tot
FIT = json.load(open(SP + 'umap/fit.json')); KF = W / FIT.get('W', 2000)
L0, SXF, P0, SYF = FIT['p'][0], FIT['p'][1] * KF, FIT['p'][2], FIT['p'][3] * KF
topx = lambda lon, lat: ((lon - L0) * SXF, (P0 - lat) * SYF)
# ---------- высоты: как в пробе (основание и размах одинаковы во всех проверочных кадрах: ≈96 и ≈37) ----------
# высота над местным «полом» (окно ~150 px): плато (Анатолия, Армения) — не горы, как в пробе, где высота считалась от низа кадра
hraw = nd.gaussian_filter(np.asarray(Image.open(SP + 'terrain/height.png')).astype(np.float32), 3)
hl = np.where(land, hraw, 255)
floor_ = nd.gaussian_filter(nd.minimum_filter(nd.grey_erosion(hl, size=(9, 9)), size=151).astype(np.float32), 40)
floor_ = np.maximum(np.minimum(floor_, hraw), 96)            # у моря «пол» не ниже уровня берега
base_h = np.where(land, hraw - floor_, 0).clip(0)
hn = base_h / 37.0
# ---------- классы рельефа ----------
imp0 = nd.gaussian_filter((m['mtn'] | nd.binary_dilation(m['ridge'], iterations=1)).astype(np.float32), 1.6)
imp0 = np.clip(imp0 * 1.7, 0, 1) * land
hi = np.clip((nd.gaussian_filter(hn, 4) - 0.42) / 0.12, 0, 1)
# непроходимы только хребты из ручного списка; остальное понижено до проходимых гор
RANGES = json.load(open(SP + 'terrain_ranges.json'))['ranges']
listed = np.zeros((H, W), np.float32)
yy, xx = np.mgrid[0:H, 0:W]
for r in RANGES:
    (x0, y1), (x1, y0) = topx(r['box'][0], r['box'][1]), topx(r['box'][2], r['box'][3])
    box = (xx >= x0) & (xx <= x1) & (yy >= y0) & (yy <= y1)
    listed[box] = 1.0 if r['class'] == 'impassable' else 0.0
del yy, xx
listed = nd.gaussian_filter(listed, 6)                     # мягкий край рамки
impass = imp0 * hi * listed
impass_ns = impass.copy()   # U5: без выемок у перевалов — для снежных цепей (разрыв у перевала уже, см. ниже)
low_ridge = imp0 * (1 - hi) + imp0 * hi * (1 - listed)
passable = np.clip(np.clip((hn - 0.35) / 0.25, 0, 1) + low_ridge * 1.5, 0, 1) * (1 - impass) * land
# перевалы: радиус ~15 px без обычных гор
def RVK():   # U9: растр рек — только оставленные (mkrivgraph.py), малые короткие притоки убраны
    r = np.load(SP + 'umap/rivers.npy') > 46
    return r & nd.binary_dilation(np.load(SP + 'umap/rivgraph.npy') > 0, iterations=3) if os.path.exists(SP + 'umap/rivgraph.npy') else r
PASSES = json.load(open(SP + 'umap/passes.json'))
saddle = np.zeros((H, W), np.float32)
for p in PASSES:
    x, y = int(p[2]), int(p[3]); r0 = 40
    ys, xs = slice(max(0, y - r0), min(H, y + r0)), slice(max(0, x - r0), min(W, x + r0))
    gy, gx = np.mgrid[ys, xs]
    saddle[ys, xs] = np.maximum(saddle[ys, xs], np.exp(-((gx - x) ** 2 + (gy - y) ** 2) / (2 * 15.0 ** 2)))
impass *= (1 - saddle)
# холмы: средние высоты вне гор + кольцо предгорий
mtn_any = passable + impass
hillv = np.clip((hn - 0.12) / 0.15, 0, 1)
foot = nd.gaussian_filter(mtn_any, 8)
hills_m = ((hillv > 0.5) & (hn < 0.35 + 0.1) | (foot > 0.12)) & (passable < 0.35) & (impass < 0.2) & land
# ---------- уникальные горы ----------
LANDMARKS = [   # набор, широта, долгота, ширина (px экрана пробы, 3× карты), привязка, название, справка
 ('lm_etna', 37.75, 14.99, 380, 0.72, 'Этна', 'Высочайший действующий вулкан Европы. Извергался в 1284–1285, 1321–1328, 1329 и 1333–1334, 1350 гг.'),
 ('lm_vesuvius', 40.82, 14.43, 300, 0.72, 'Везувий', 'Вулкан над Неаполитанским заливом. В XIII–XIV вв. спит: последнее сильное извержение — 1139 г.'),
 ('lm_stromboli', 38.79, 15.21, 95, 0.62, 'Стромболи', '«Маяк Средиземноморья»: вулкан, который не затихает — над кратером всегда дым и отсветы.'),
 ('lm_vulcano', 38.40, 14.96, 105, 0.55, 'Вулкано', 'Остров, давший имя всем вулканам: здесь древние помещали кузницу Гефеста. Курится белым паром.'),
 ('lm_ararat', 39.70, 44.36, 400, 0.75, 'Арарат', 'Двуглавая гора, на которой, по преданию, остановился Ноев ковчег.'),
 ('lm_athos', 40.16, 24.33, 200, 0.78, 'Афон', 'Святая Гора — монашеская республика, сердце православного монашества.'),
 ('lm_sinai', 28.54, 33.98, 300, 0.72, 'Синай', 'Гора Моисея; у подножия — монастырь Святой Екатерины.'),
 ('lm_olympus', 40.09, 22.36, 320, 0.76, 'Олимп', 'Высочайшая гора Эллады, обитель древних богов.'),
 ('lm_olympus_bith', 40.07, 29.22, 330, 0.68, 'Олимп Вифинский', 'Гора над Бурсой; на её склонах — древние монастыри (ныне Улудаг).'),
 ('lm_erciyes', 38.53, 35.45, 300, 0.75, 'Эрджиес (Аргей)', 'Потухший вулкан над Кесарией Каппадокийской, высочайшая гора Анатолии.'),
 ('lm_elbrus', 43.35, 42.44, 350, 0.75, 'Эльбрус', 'Высочайшая вершина Кавказа и Европы.'),
]
ISLANDS = {'lm_stromboli', 'lm_vulcano'}
lab_, n_ = nd.label(land); cy_, cx_ = np.array(nd.center_of_mass(land, lab_, range(1, n_ + 1))).T; sz_ = nd.sum(land, lab_, range(1, n_ + 1))
# ручные точки (landmarks.json): пиксели карты и ширина; правятся по скриншотам. LANDMARKS выше — исходные широта/долгота (справочно)
lms = [dict(l, w=float(l['w'])) for l in json.load(open(SP + 'landmarks.json'))['landmarks']]
# L3: ширина уникальной горы = реальная ширина подножия (км) × 1,3 / км на пиксель карты, не меньше 18 px. Км — оценка по рельефу
# (в landmark_place.py автора своя таблица REAL_KM — при её получении заменить); 1 px карты по горизонтали ≈ 0,63 км
REAL_KM = {'lm_etna': 40, 'lm_vesuvius': 15, 'lm_stromboli': 5, 'lm_vulcano': 5, 'lm_ararat': 45,   # landmark_place.py автора
           'lm_olympus': 25, 'lm_olympus_bith': 35, 'lm_erciyes': 25, 'lm_elbrus': 30, 'lm_sinai': 12}
for l in lms:
    if not l.get('model') and l['set'] in REAL_KM:
        lat_ = P0 - l['y'] / SYF; kmpx = 111.32 * np.cos(np.radians(lat_)) / SXF
        l['w'] = round(max(18.0, REAL_KM[l['set']] * 1.3 / kmpx) * 0.8, 1)   # T4: уникальные горы ×0,8 (≈ Полис)
# ---------- P1: видимый контур (mklandvis.py): vis, safe — 2× карты ----------
_LV = np.load(SP + 'umap/landvis.npz'); VIS2, SAFE2 = _LV['vis'], _LV['safe']; H2, W2 = VIS2.shape
def out_frac(alpha, x0, y0, s2=2):   # доля непрозрачных пикселей силуэта (маска в 2×, левый верх в px карты) вне безопасной зоны
    h_, w_ = alpha.shape; px, py = int(round(x0 * s2)), int(round(y0 * s2))
    ys, xs = slice(max(0, py), min(H2, py + h_)), slice(max(0, px), min(W2, px + w_)); tot = alpha.sum()
    if tot == 0: return 0.0
    if ys.stop <= ys.start or xs.stop <= xs.start: return 1.0
    sub = alpha[ys.start - py:ys.stop - py, xs.start - px:xs.stop - px]
    return float((tot - sub.sum() + (sub & ~SAFE2[ys, xs]).sum()) / tot)
# P5: уникальная гора — силуэт целиком на суше; островные (Стромболи, Вулкано) — по ширине острова; у берега: ×0,8, иначе сдвиг вглубь до 15 px
DLAND = nd.distance_transform_edt(land); gyL, gxL = np.gradient(nd.gaussian_filter(DLAND, 2))
for l in lms:
    if l.get('model'): continue
    src_ = Image.open(f"{ART}/{l['set']}/peak_0.png").convert('RGBA'); an_ = l.get('anchor', 0.72)
    def lm_frac(w_, x_, y_):
        ww = max(4, int(round(w_ * 2))); hh = max(4, int(round(w_ * 2 * src_.height / src_.width)))
        a_ = np.asarray(src_.getchannel('A').resize((ww, hh), Image.BOX)) > 80
        return out_frac(a_, x_ - w_ / 2, y_ - w_ * src_.height / src_.width * an_)
    if l['set'] in ('lm_stromboli', 'lm_vulcano'):
        lb_, _ = nd.label(land); k_ = lb_[int(l['y']), int(l['x'])]
        if k_:
            yy_, xx_ = np.nonzero(lb_ == k_); l['w'] = round(float(xx_.max() - xx_.min() + 1), 1); l['x'] = round(float(xx_.min() + xx_.max() + 1) / 2, 1); l['y'] = round(float(yy_.max()) - 0.5, 1)
        l['fit'] = 'остров'; continue
    f0 = lm_frac(l['w'], l['x'], l['y'])
    if f0 <= 0.004: l['fit'] = 'целиком'; continue
    if lm_frac(l['w'] * 0.8, l['x'], l['y']) <= 0.004: l['w'] = round(l['w'] * 0.8, 1); l['fit'] = '×0,8'; continue
    best = (f0, l['x'], l['y'])
    for d_ in range(1, 16):
        iy, ix = int(np.clip(best[2], 0, H - 1)), int(np.clip(best[1], 0, W - 1)); g_ = np.hypot(gyL[iy, ix], gxL[iy, ix]) + 1e-6
        x_, y_ = l['x'] + gxL[iy, ix] / g_ * d_, l['y'] + gyL[iy, ix] / g_ * d_; f_ = lm_frac(l['w'], x_, y_)
        if f_ < best[0]: best = (f_, x_, y_)
        if f_ <= 0.004: break
    l['x'], l['y'] = round(best[1], 1), round(best[2], 1); l['fit'] = f'сдвиг {np.hypot(best[1] - l["x"], best[2] - l["y"]):.0f}' if best[0] <= 0.004 else 'сдвиг (обрезка)'
print('P5: уникальные горы', [(l['name'], l.get('fit')) for l in lms if not l.get('model')])
# ---------- модели, заменяющие кусок карты: Афон (lm_athos_base) — вписывается по рамке суши полуострова Акти ----------
models = []
lm_block = np.zeros((H, W), bool)
for l in lms:
    if l.get('model') != 'athos': continue
    from PIL import Image as _I
    A_ = np.asarray(_I.open(ART + '/lm_athos_base/sheet.webp').convert('RGB')).astype(np.float32)
    ml = nd.binary_opening(~(np.clip(((A_[..., 0] + A_[..., 2]) / 2 - A_[..., 1] - 60) / 80, 0, 1) > 0.5))
    sy_, sx_ = np.nonzero(ml); sx0, sx1, sy0, sy1 = sx_.min(), sx_.max() + 1, sy_.min(), sy_.max() + 1
    BX = (1683, 1068, 1764, 1129); sub = land[BX[1]:BX[3], BX[0]:BX[2]].copy(); sub[:, :1687 - BX[0]] = False   # отрезано по перешейку x ≈ 1687
    lb, nl_ = nd.label(sub); pen = lb == (np.argmax(nd.sum(sub, lb, range(1, nl_ + 1))) + 1)
    py_, px_ = np.nonzero(pen); mx0, mx1, my0, my1 = BX[0] + px_.min(), BX[0] + px_.max() + 1, BX[1] + py_.min(), BX[1] + py_.max() + 1
    kx, ky = (mx1 - mx0) / (sx1 - sx0), (my1 - my0) / (sy1 - sy0)
    pk = _I.open(ART + '/lm_athos_base/peak_0.png').convert('RGBA'); dx, dy = sx0 - 3, sy0 - 3   # peak_0 — вырезка листа с отступом 3 px
    box = [round(mx0 + (dx - sx0) * kx, 2), round(my0 + (dy - sy0) * ky, 2), round(mx0 + (dx + pk.width - sx0) * kx, 2), round(my0 + (dy + pk.height - sy0) * ky, 2)]
    pk.resize((600, round(pk.height * 600 / pk.width)), _I.LANCZOS).save(OUT + '/athos_model.webp', quality=88, method=6)
    SL = json.load(open(SP + 'terrain_kit/athos_slots.json'))
    slots = {k: [round(mx0 + (x - sx0) * kx, 2), round(my0 + (y - sy0) * ky, 2)] for k, (x, y) in SL['slots'].items()}
    models.append({'id': 'athos', 'file': 'athos_model.webp', 'box': box, 'land': [int(mx0), int(my0), int(mx1), int(my1)], 'isthmus': 1687,
                   'slots': slots, 'w': {'ord': round(72 * kx, 2), 'ruin': round(72 * kx, 2), 'big': round(84 * kx, 2), 'karyes': round(80 * kx, 2)}, 'anchor': SL['anchor']})
    l['box'] = box
    lm_block[int(box[1]):int(box[3]) + 1, int(box[0]):int(box[2]) + 1] = True      # под моделью — ни гор, ни холмов, ни деревьев
for l in lms:
    if l.get('model'): continue
    r0 = int(l['w'] * 0.6) + 2; x, y = int(l['x']), int(l['y'])
    ys, xs = slice(max(0, y - r0), min(H, y + r0)), slice(max(0, x - r0), min(W, x + r0))
    gy, gx = np.mgrid[ys, xs]
    lm_block[ys, xs] |= (gx - x) ** 2 + ((gy - y) * 1.6) ** 2 < (l['w'] * 0.5) ** 2
# ---------- O4: ручные хребты (tools/ranges.json — полилинии lon/lat, тип, полуширина), разрывы — перевалы ----------
from PIL import ImageDraw as _D2
RL_ = json.load(open(SP + 'ranges.json'))['ranges'] if os.path.exists(SP + 'ranges.json') else []
gapm = np.zeros((H, W), bool); yyg, xxg = np.ogrid[0:H, 0:W]
for q in PASSES:
    ys_, xs_ = slice(max(0, q[3] - 6), q[3] + 7), slice(max(0, q[2] - 6), q[2] + 7); gapm[ys_, xs_] |= (yyg[ys_] - q[3]) ** 2 + (xxg[:, xs_] - q[2]) ** 2 <= 25
for r_ in RL_:
    im_ = Image.new('L', (W, H), 0); _D2.Draw(im_).line([topx(lo, la) for lo, la in r_['points']], fill=255, width=int(r_['width'] * 2), joint='curve')
    mk = (np.asarray(im_) > 0) & land & ~gapm
    if r_['kind'] == 'impass': impass[mk] = 1.0; passable[mk] = 0.0
    else: passable[mk & (impass < 0.5)] = np.maximum(passable[mk & (impass < 0.5)], 1.0)
print('O4: ручных хребтов', len(RL_))
# ---------- O2: поселение в эллипсе подножия уникальной горы — на край подножия к ближайшей равнине (в пределах провинции) ----------
ST = json.load(open(SP + 'settlements.json'))['settlements']
_I8 = np.asarray(Image.open(OUT + '/ids.png').convert('RGB')).astype(np.int32); PID = (_I8[..., 0] << 8) | _I8[..., 1]
nmove = []
for st_ in ST:
    for l in lms:
        if l.get('model'): continue
        rx, ry = l['w'] * 0.5, l['w'] * 0.31
        src2 = Image.open(f"{ART}/{l['set']}/peak_0.png"); hgt_ = l['w'] * src2.height / src2.width; an2 = l.get('anchor', 0.72)
        bx0, bx1, by0, by1 = l['x'] - l['w'] * 0.42, l['x'] + l['w'] * 0.42, l['y'] - hgt_ * an2 * 0.87, l['y'] + hgt_ * (1 - an2) * 0.52 + 1   # силуэт горы (как в settle_check.py) с запасом
        inbox = lambda x_, y_: bx0 <= x_ <= bx1 and by0 <= y_ <= by1
        if not inbox(st_['x'], st_['y']): continue
        best = None
        for k_ in (1.08, 1.2, 1.35, 1.6, 1.9):
            for a_ in np.linspace(0, 2 * np.pi, 48, endpoint=False):
                x_, y_ = l['x'] + rx * k_ * np.cos(a_), l['y'] + ry * k_ * np.sin(a_); ix, iy = int(x_), int(y_)
                if not (0 <= iy < H and 0 <= ix < W) or not land[iy, ix] or PID[iy, ix] != st_['prov'] + 1 or inbox(x_, y_): continue
                sc_ = impass[iy, ix] * 10 + passable[iy, ix] * 3 + np.hypot(x_ - st_['x'], y_ - st_['y']) * 0.05
                if best is None or sc_ < best[0]: best = (sc_, x_, y_)
            if best: break
        if best: nmove.append(st_['name']); st_['x'], st_['y'] = round(best[1], 1), round(best[2], 1)
if nmove:
    json.dump({**json.load(open(SP + 'settlements.json')), 'settlements': ST}, open(SP + 'settlements.json', 'w'), ensure_ascii=False, indent=1)
    json.dump({'_': 'Поселения (копия tools/settlements.json)', 'clear': {'город': 12, 'крепость': 9, 'монастырь': 6, 'деревня': 6}, 'settlements': ST}, open(OUT + '/settlements.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('O2: перенесено с подножий уникальных гор', nmove)
# ---------- O1/P6: круги поселений (clear ×1,15, эллипс 1 : 1,3) вычитаются из масок гор, холмов и леса до расстановки ----------
CLR0 = {'город': 12, 'крепость': 9, 'монастырь': 6, 'деревня': 6}; clr1 = np.zeros((H, W), bool)
for st_ in ST:
    r_ = CLR0.get(st_['type'], 6) * 1.15; x_, y_ = st_['x'], st_['y']; ys_, xs_ = slice(max(0, int(y_ - r_)), int(y_ + r_) + 2), slice(max(0, int(x_ - r_)), int(x_ + r_) + 2)
    clr1[ys_, xs_] |= (xxg[:, xs_] - x_) ** 2 + ((yyg[ys_] - y_) * 1.3) ** 2 <= r_ * r_
SZ = np.load(SP + 'umap/settlezones.npy') if os.path.exists(SP + 'umap/settlezones.npy') else np.zeros((H, W), bool)   # T1: зоны застройки (mksettlezones.py)
clr1 |= nd.binary_dilation(SZ, iterations=1)
impass[clr1] = 0; impass_ns[clr1] = 0; passable[clr1] = 0; hills_m &= ~clr1
m = dict(m); m['forest'] = m['forest'] & ~clr1; m['conifer'] = m['conifer'] & ~clr1; m['mtn'] = m['mtn'] & ~clr1
# ---------- направление хребта: тензор структуры ----------
mm = nd.gaussian_filter(passable + impass, 3)
gyy, gxx = np.gradient(mm)
Jxx = nd.gaussian_filter(gxx * gxx, 6); Jyy = nd.gaussian_filter(gyy * gyy, 6); Jxy = nd.gaussian_filter(gxx * gyy, 6)
ang = 0.5 * np.degrees(np.arctan2(2 * Jxy, Jxx - Jyy)) + 90
ang = (ang + 90) % 180 - 90
coh = np.sqrt((Jxx - Jyy) ** 2 + 4 * Jxy ** 2) / (Jxx + Jyy + 1e-9)
def direction(y, x):
    if coh[y, x] < 0.2: return None
    a = ang[y, x]
    if abs(a) < 25: return 'h'
    if 25 <= a < 70: return 'd1'
    if -70 < a <= -25: return 'd2'
    return None
# ---------- расстановка ----------
SIZE = {'peaks_snow': (140, 190), 'ridges_snow_h': (200, 250), 'ridges_snow_d1': (190, 240), 'ridges_snow_d2': (190, 240),
        'mtn_low': (110, 145), 'mtn_low_single': (95, 130), 'ridges_low_h': (150, 190), 'ridges_low_d1': (150, 190),
        'hills': (95, 125), 'hills_d1': (95, 125), 'hills_d2': (95, 125), 'hills_single': (70, 95),
        'pass_1': (235, 235), 'pass_1b': (235, 235), 'pass_2': (235, 235)}
ANCHOR = {'peaks_snow': 0.82, 'hills': 0.7, 'hills_d1': 0.7, 'hills_d2': 0.7, 'hills_single': 0.7, 'pass_1': 0.7, 'pass_1b': 0.7, 'pass_2': 0.7}
NV = {n: len(glob.glob(f'{ART}/{n}/peak_*.png')) for n in os.listdir(ART) if os.path.isdir(f'{ART}/{n}')}
# «конструктор» (terrain_lego, нарезка prepare_lego.sh): хребты parts_ridges_a по направлениям из dirs.txt и одиночные вершины parts_summits
LEGO = SP + 'terrain_lego'
_pk = lambda d: sorted(glob.glob(f'{LEGO}/{d}/peak_*.png'), key=lambda f: int(f.split('_')[-1][:-4]))
_rd = open(f'{LEGO}/parts_ridges_a/dirs.txt').read().split()
LEGO_FILES = {f'lego_ridge_{d}': [f for f, dd in zip(_pk('parts_ridges_a'), _rd) if dd == d] for d in ('h', 'd1', 'd2')}
LEGO_FILES['lego_summit'] = _pk('parts_summits')
LEGO_FILES['sum_low'] = _pk('parts_summits_low2'); LEGO_FILES['sum_dry'] = _pk('parts_summits_dry')   # M5: бесснежные и сухие вершины
LEGO_FILES.update({'lego_hill': _pk('parts_hilltops') + _pk('parts_hilltops_rocky'), 'lego_hill_r': _pk('parts_hilltops_rocky'), 'lego_rock': _pk('parts_rocks')})
# деревья: полог parts_forest_canopy (0–1 дубовый, 2–3 еловый, 4–5 смешанный), купы parts_trees_a…d (0–3 дубы, 4–7 ели в c/d, 8–11 оливы, 12–15 кипарисы),
# одиночные parts_trees_single (0–4 дубы, 5–9 сосны и ели, 10–14 оливы и кипарисы, 15–19 кусты, 20–24 маквис); лишние обрывки нарезки (16-й в trees_d) не берутся
_can, _sg = _pk('parts_forest_canopy'), _pk('parts_trees_single'); _tr = {c: _pk(f'parts_trees_{c}') for c in 'abcd'}
LEGO_FILES.update({'tree_can_oak': _can[0:2], 'tree_can_fir': _can[2:4], 'tree_can_mix': _can[4:6],
    'tree_k_oak': [f for c in 'abcd' for f in _tr[c][0:4]], 'tree_k_fir': _tr['c'][4:8] + _tr['d'][4:8], 'tree_k_olv': [f for c in 'abcd' for f in _tr[c][8:16]],
    'tree_s_oak': _sg[0:5], 'tree_s_pine': _sg[5:10], 'tree_s_olv': _sg[10:15], 'tree_s_bush': _sg[15:20], 'tree_s_maq': _sg[20:25]})   # K7: виды по отдельности — рощица одного вида с примесью другого
TREE_PAD, TREE_PB, TREE_AN = 0.2, 0.32, 0.92   # поля под тень (доля ширины с боков, доля высоты снизу), привязка дерева (низ ствола)
for n, fs in LEGO_FILES.items():
    NV[n] = len(fs)
    if n.startswith('tree_'): SIZE[n] = (0, 0); ANCHOR[n] = TREE_AN / (1 + TREE_PB)
    elif n.startswith('lego_hill'): SIZE[n] = (70, 115); ANCHOR[n] = 0.6
    else: SIZE[n] = (150, 200) if 'ridge' in n else (95, 130); ANCHOR[n] = 0.82 if n in ('sum_low', 'sum_dry', 'lego_summit') else 0.85
spath = lambda n, k: LEGO_FILES[n][k] if n in LEGO_FILES else f'{ART}/{n}/peak_{k}.png'
items = []
TERRAIN_SCALE = 0.5   # T4: масштаб от поселения — деревья и холмы; горы — MOUNTAIN_SCALE
MOUNTAIN_SCALE = 0.6   # L1c: бурые (проходимые) массивы, скалы
SNOW_SCALE = 0.75      # U5: снежные (непроходимые) массивы
# L2 (мельче по просьбе автора: пропорции между объектами — как в lego_render2.py, все размеры — px экрана при 3×): общий множитель размера всех объектов рельефа и деревьев (кроме уникальных гор и перевалов)
def add(y, x, name, scale=1.0, px=3):   # px — пикселей экрана на пиксель карты, в которых задан размер набора (проба 3×, конструктор 4×)
    lo, hi_ = SIZE[name]
    items.append((int(y), name, int(x), int(rng.integers(NV[name])), round(float(rng.uniform(lo, hi_) * scale / px * (1 if name.startswith('pass') else TERRAIN_SCALE)), 1)))
sea = ~land
# 2) проходимые и холмы: разреженно, по убыванию высоты, с минимальным расстоянием (сетка ускоряет проверку)
def sparse(mask, score, mind, kx=0.8):
    ys, xs = np.nonzero(mask)
    order = np.argsort(-score[ys, xs]); taken = []; cell = {}; cs = mind
    for i in order:
        y, x = int(ys[i]), int(xs[i]); cy, cx = y // cs, x // cs; ok = True
        for a in (cy - 1, cy, cy + 1):
            for b in (cx - 2, cx - 1, cx, cx + 1, cx + 2):
                for ty, tx in cell.get((a, b), ()):
                    if (y - ty) ** 2 + ((x - tx) * kx) ** 2 <= mind ** 2: ok = False; break
                if not ok: break
            if not ok: break
        if ok: taken.append((y, x)); cell.setdefault((cy, cx), []).append((y, x))
    return taken
# 2) J4: холмы и проходимые горы — из «конструктора» (образец lego_render.py, размеры — px экрана пробы 3×):
#    холмы — parts_hilltops(+rocky) группами по 2–3 (шаг 34); проходимые горы — бугор parts_hilltops_rocky + 2–3 скалы parts_rocks (шаг 24), ели — ниже, с деревьями
def ladd(y, x, name, lo, hi_, sc=None):
    y, x = int(round(y)), int(round(x))
    if 0 <= y < H and 0 <= x < W and land[y, x]: items.append((y, name, x, int(rng.integers(NV[name])), round(float(rng.uniform(lo, hi_) / 3 * (sc if sc is not None else (MOUNTAIN_SCALE if name in ('lego_rock', 'lego_hill_r') else TERRAIN_SCALE))), 1)))
near_riv = nd.binary_dilation(RVK(), iterations=5)   # бугры не наезжают на русла
mtn_lego = (passable > 0.55) & (impass < 0.3) & (saddle < 0.35) & ~lm_block
hill_lego = hills_m & (saddle < 0.35) & ~lm_block & ~mtn_lego
# K4: поле высот рельефа (условные метры; 1 ед. height.png = 4 у. м): исходная карта высот + купола по классам местности —
#     холмы 30–60, проходимые горы 90–150, непроходимые 200–320. Купола задаются первыми; бугры parts_hilltops ставятся на их вершины.
RELK = 4.0
def domes(pts, lo, hi_, sig):   # сумма гауссовых куполов с вершиной заданной высоты
    imp_ = np.zeros((H, W), np.float32)
    for y, x in pts: imp_[y, x] += rng.uniform(lo, hi_) * 2 * np.pi * sig * sig
    return nd.gaussian_filter(imp_, sig)
LOW_SETS = os.path.isdir(SP + 'terrain_lego/parts_summits_low2')   # бесснежные вершины (пока — make_low_summits.py; потом лист автора)
DRY_SET = os.path.isdir(SP + 'terrain_lego/parts_summits_dry')
hill_c = sparse(hill_lego & ~near_riv, rng.random((H, W)).astype(np.float32), 38, 1.0)   # O5: холмы −20 %
MTN_STEP = 24   # шаг куполов проходимых гор (поле высот K4); спрайты — цепями по гребням (M1)
mtn_c = sparse(mtn_lego & ~near_riv, rng.random((H, W)).astype(np.float32), MTN_STEP, 1.0)
DOME = domes(hill_c, 30, 60, 6.0) + domes(mtn_c, 90, 150, 7.0)
imp_c = sparse((impass > 0.6) & (saddle < 0.35), rng.random((H, W)).astype(np.float32), 13, 1.0)
DOME += domes(imp_c, 200, 320, 7.0)
REL = (nd.gaussian_filter(hraw, 2.0) * RELK + DOME) * land
np.save(SP + 'umap/relief.npy', REL.astype(np.float16))
def top(y, x, r=5):   # вершина купола рядом с центром
    ys_, xs_ = slice(max(0, y - r), y + r + 1), slice(max(0, x - r), x + r + 1); sub_ = DOME[ys_, xs_]; i = int(np.argmax(sub_))
    return ys_.start + i // sub_.shape[1], xs_.start + i % sub_.shape[1]
# M1: проходимые горы — цепями по гребням (lego_render5.py, блок «проходимые»): гребни = местные возвышенности (gauss(h,2) − gauss(h,14) > 1,2)
#     в зоне гор с запасом 2 px, открытие, компоненты ≥ 60 px, скелет; массивы compose() из бесснежных вершин по скелету, шаг 15,
#     ширина вершины 150 px при 4× × MOUNTAIN_SCALE, длина до 4 ширин, 3–9 вершин; бугры-предгорья и ели — только в полосе ~10 px у гребней;
#     долины рек (4 px от реки) — без гор и ёлок. Прежней россыпи «бугор + скалы» по зоне нет.
from skimage.morphology import skeletonize as _sk2
hh_ = np.asarray(Image.open(SP + 'terrain/height.png')).astype(np.float32)
tc_ = np.asarray(Image.open(SP + 'terrain/type.png')); tc_ = np.where(land, np.where(tc_ == 4, 64, np.where(np.isin(tc_, (3, 19)), 32, 0)), 255).astype(np.uint8)   # степь 64, пустыня 32 (как tclass)
rid = nd.binary_dilation(mtn_lego, iterations=2) & ((nd.gaussian_filter(hh_, 2) - nd.gaussian_filter(hh_, 14)) > 1.2) & land & ~lm_block
rid = nd.binary_opening(rid, iterations=2)
lab_r, n_r = nd.label(rid); sz_r = nd.sum(rid, lab_r, range(1, n_r + 1)); rid = np.isin(lab_r, 1 + np.nonzero(sz_r >= 60)[0])
skm = _sk2(rid); smy, smx = np.nonzero(skm)
RIVG = np.load(SP + 'umap/rivgraph.npy') > 0 if os.path.exists(SP + 'umap/rivgraph.npy') else (RVK())
valley = nd.binary_dilation(RIVG, iterations=4)
# M5: сухой набор — где земля подложки степь или пустыня (класс местности в окрестности 12 px, большинство)
DRYF = nd.uniform_filter((((tc_ & 96) > 0) & (tc_ != 255)).astype(np.float32), 25)
DRY = lambda y, x: DRY_SET and DRYF[y, x] > 0.5
MLOW = []
for y, x in sparse(skm & ~valley, rng.random((H, W)).astype(np.float32), 15, 1.0):
    sel = (smx - x) ** 2 + (smy - y) ** 2 < 100; P_ = np.stack([smy[sel], smx[sel]], 1); a_ = 0.0; ext = 3.0
    if len(P_) >= 4: ev, evec = np.linalg.eigh(np.cov(P_[:, 1], P_[:, 0])); v = evec[:, 1]; a_ = float(np.arctan2(v[1], v[0])); ext = max(3.0, 2 * np.sqrt(ev[1]) * 1.9)
    if abs(a_) > np.pi / 2: a_ -= np.sign(a_) * np.pi
    bw = 150 / 4 * MOUNTAIN_SCALE; L_ = min(ext / bw, 4.0); n = int(np.clip(round(L_ * 2.4), 3, 9))
    tb = min((-30, -15, 0, 15, 30), key=lambda q: abs(q - np.degrees(np.clip(a_, -0.5, 0.5))))
    MLOW.append((y, x, f'massif_{"d" if DRY(y, x) else "l"}{n}_{tb}', bw, a_, L_))
# M4: одиночные вершины — наслоение на массив (singles() из lego_render6.py), с вероятностью 0,8 на массив:
#     над осью 25 % (×1,2–1,4, поверх), отрог 35 % (сбоку 0,3–0,6 ширины, ×0,6–0,8), затухающий конец 25 % (2–3 вершины ×0,75), предгорье 15 % (у снежных: 1–2 бесснежные ×0,5–0,6)
NSING = {'над осью': 0, 'отрог': 0, 'конец': 0, 'предгорье': 0}
def singles(y, x, ang, L, bw, base, low, snowy):
    if rng.random() > 0.5: return   # N3: вероятность 0,5, размеры ×0,85
    bw = bw * 0.85
    r = rng.random(); ca, sa = np.cos(ang), np.sin(ang); half = L * bw * 0.45
    def put(name, yy, xx, w, dy=0.0):
        yy, xx = int(round(yy)), int(round(xx))
        if dy: yy = max(yy, int(y))   # над осью — не раньше массива в порядке отрисовки (порядок по y устойчив: вершина после массива)
        if 0 <= yy < H and 0 <= xx < W and land[yy, xx]: items.append((yy, name, xx, int(rng.integers(NV[name])), round(float(w), 2)))
    if r < 0.25:
        t = rng.uniform(-0.3, 0.3) * half; put(base, y + t * sa, x + t * ca, bw * rng.uniform(1.2, 1.4), 0.5); NSING['над осью'] += 1   # +0,5 — рисуется после массива
    elif r < 0.6:
        t = rng.uniform(-0.5, 0.5) * half; off = rng.choice([-1, 1]) * bw * rng.uniform(0.3, 0.6)
        put(base, y + t * sa + off * ca * 0.6, x + t * ca - off * sa, bw * rng.uniform(0.6, 0.8)); NSING['отрог'] += 1   # выше — позади, ниже — впереди (порядок по y)
    elif r < 0.85 or not snowy:
        sgn = rng.choice([-1, 1]); w = bw * 0.75; d = half
        for j in range(int(rng.integers(2, 4))): d += w * 0.35; put(base, y + sgn * d * sa, x + sgn * d * ca, w); w *= 0.75
        NSING['конец'] += 1
    else:
        for j in range(int(rng.integers(1, 3))): t = rng.uniform(-0.5, 0.5) * half; put(low, y + t * sa + bw * 0.35, x + t * ca, bw * rng.uniform(0.5, 0.6))
        NSING['предгорье'] += 1
for y, x, nm, bw, a_, L_ in MLOW:
    items.append((int(y), nm, int(x), int(rng.integers(3)), round(float(bw), 2)))
    sset = 'sum_dry' if nm.startswith('massif_d') else 'sum_low'; singles(y, x, a_, L_, bw, sset, sset, False)
mtz = nd.gaussian_filter(mtn_lego.astype(np.float32), 3)
footm = (mtz > 0.15) & (mtz < 0.55) & land & ~valley & nd.binary_dilation(skm, iterations=10) & ~lm_block
for y, x in sparse(footm, rng.random((H, W)).astype(np.float32), 25, 1.0):   # O5
    ladd(y, x, 'lego_hill', 90, 120)   # предгорья — только у гребней
FIRZ = mtn_lego & ~valley & nd.binary_dilation(skm, iterations=8) & ~lm_block
print('M1: гребней px', int(rid.sum()), 'массивов проходимых гор', len(MLOW))
for y, x in hill_c:
    y, x = top(y, x)
    for j in range(int(rng.integers(2, 4))): ladd(y + (rng.normal(0, 4) if j else 0), x + (rng.normal(0, 8) if j else 0), 'lego_hill', 70 * (1 if j == 0 else 0.75), 110 * (1 if j == 0 else 0.75))
print('купола: холмы', len(hill_c), 'проходимые горы', len(mtn_c), 'непроходимые', len(imp_c), 'высоты у. м: до', int(REL.max()))
# 1) непроходимые — из «конструктора» (образец terrain_lego/lego_render.py): центры вразброс с шагом ~13 px карты;
#    направление — тензор структуры маски непроходимых гор; при когерентности > 0,2 — с вероятностью 75 % хребет этого направления
#    (150–200 px экрана при 4×), иначе одиночная вершина (95–130)
impm = (impass > 0.6) & (saddle < 0.35) & ~lm_block
mi = nd.gaussian_filter(impm.astype(np.float32), 3); gyi, gxi = np.gradient(mi)
Ixx = nd.gaussian_filter(gxi * gxi, 6); Iyy = nd.gaussian_filter(gyi * gyi, 6); Ixy = nd.gaussian_filter(gxi * gyi, 6)
iang = 0.5 * np.degrees(np.arctan2(2 * Ixy, Ixx - Iyy)) + 90; iang = (iang + 90) % 180 - 90
icoh = np.sqrt((Ixx - Iyy) ** 2 + 4 * Ixy ** 2) / (Ixx + Iyy + 1e-9)
del mi, gyi, gxi, Ixx, Iyy, Ixy
# L1: непроходимые горы — массивы из вершин. Скелет маски (после closing), точки на скелете с шагом ~14 px; для каждой — направление и длина
#     по точкам скелета в радиусе ~11 px (главная компонента), наклон оси не круче ±30°. Массив — compose(): 3–9 вершин parts_summits внахлёст по оси,
#     профиль высоты с вершиной в средней части, задний ряд мельче и в дымке, общее растворённое подножие; собирается при сборке карты один раз
#     (библиотека вариантов по числу вершин и наклону — в атласе). Отроги: дальше ~6 px от скелета — малые массивы из 2–3 вершин, шаг ~12 px.
#     Хребты parts_ridges_a и одиночные вершины как самостоятельные объекты не ставятся.
from skimage.morphology import skeletonize as _skel
TILTS = (-30, -15, 0, 15, 30); MV = 3   # наклоны библиотеки (°; + — ось опускается вправо) и вариантов на ячейку
imm = nd.binary_closing(impm, iterations=2) & land; skel_ = _skel(imm)
sky, skx = np.nonzero(skel_); skD = nd.distance_transform_edt(~skel_)
COVK = {}
MAS = []; SNG = []   # (y, x, n, наклон, ширина вершины в px карты, отрог?)
def axis_at(y, x, r=11):
    sel = (np.abs(skx - x) <= r) & (np.abs(sky - y) <= r); px_, py_ = skx[sel] - x, sky[sel] - y; d_ = px_ * px_ + py_ * py_ <= r * r; px_, py_ = px_[d_], py_[d_]
    if len(px_) < 3: return 0.0, 0.0
    cv = np.cov(np.vstack([px_, py_])); w_, v_ = np.linalg.eigh(cv); ax_, ay_ = v_[:, 1]
    if ax_ < 0: ax_, ay_ = -ax_, -ay_
    t = float(np.degrees(np.arctan2(ay_, ax_))); pr = px_ * ax_ + py_ * ay_
    return t, float(pr.max() - pr.min())
HW = nd.distance_transform_edt(imm)   # L1a: полуширина хребта (px карты) в точке скелета
bw_at = lambda y, x: float(np.clip(70 + 22 * HW[y, x], 120, 300)) * SNOW_SCALE / 4   # ширина вершины массива, px карты (формула — px экрана при 4×)
_, (nsy, nsx) = nd.distance_transform_edt(~skel_, return_indices=True)
def seg_info(y, x, r=11):   # как в lego_render2.py: направление (главная компонента точек скелета) и протяжённость
    sel = (skx - x) ** 2 + (sky - y) ** 2 < r * r; P_ = np.stack([sky[sel], skx[sel]], 1)
    if len(P_) < 4: return 0.0, 4.0
    c_ = np.cov(P_[:, 1], P_[:, 0]); ev, evec = np.linalg.eigh(c_); v = evec[:, 1]
    return float(np.arctan2(v[1], v[0])), max(4.0, 2 * np.sqrt(ev[1]) * 1.9)
# U5: снежные цепи — массивы друг за другом вдоль оси (скелета) с перекрытием соседних 15–25 %. Разрывы — только исторические:
#     у перевалов (umap/passes.json, круг ~7 px) и где большая или средняя (порядок ≥ 3) река пересекает ось. Прочие щели маски уплотнены (closing 5).
GAPM = np.zeros((H, W), bool)
for p in PASSES:
    x_, y_ = int(p[2]), int(p[3]); ys_, xs_ = slice(max(0, y_ - 8), y_ + 9), slice(max(0, x_ - 8), x_ + 9); gy_, gx_ = np.mgrid[ys_, xs_]
    GAPM[ys_, xs_] |= (gx_ - x_) ** 2 + (gy_ - y_) ** 2 <= 49
_rim = Image.new('L', (W, H), 0); _rd = _D2.Draw(_rim)
for e in json.load(open(OUT + '/rivers.json'))['edges']:
    if e['b'] or e['o'] >= 3: p = e['p']; _rd.line([(p[i], p[i + 1]) for i in range(0, len(p), 2)], fill=255, width=7)
GAPM |= np.asarray(_rim) > 0
chm = nd.binary_closing((impass_ns > 0.6) & ~lm_block, iterations=5) & land & ~GAPM
chm = nd.binary_opening(chm, iterations=1)
csk = _skel(chm); HW = np.maximum(HW, nd.distance_transform_edt(chm))
def trace(sk):   # скелет → упорядоченные пути (от концов; оставшиеся петли — с любой точки)
    P = set(zip(*np.nonzero(sk))); nb = lambda q: [(q[0] + dy, q[1] + dx) for dy in (-1, 0, 1) for dx in (-1, 0, 1) if (dy or dx) and (q[0] + dy, q[1] + dx) in P]
    ends = sorted(q for q in P if len(nb(q)) == 1); seen = set(); out = []
    for start in ends + sorted(P):
        if start in seen: continue
        path = [start]; seen.add(start); cur = start
        while True:
            nx = [q for q in nb(cur) if q not in seen]
            if not nx: break
            nx.sort(key=lambda q: abs(q[0] - cur[0]) + abs(q[1] - cur[1])); cur = nx[0]; seen.add(cur); path.append(cur)
        if len(path) >= 4: out.append(np.array(path, np.float64))
    return out
NCH = 0
for path in trace(csk):
    d_ = np.r_[0, np.cumsum(np.hypot(*np.diff(path, axis=0).T))]; PL = d_[-1]
    def at(s_):
        i = int(np.clip(np.searchsorted(d_, s_), 0, len(path) - 1)); y_, x_ = path[i]
        j0, j1 = np.searchsorted(d_, s_ - 6), min(len(path) - 1, np.searchsorted(d_, s_ + 6)); dy_, dx_ = path[j1] - path[min(j0, j1 - 1 if j1 else 0)]
        a_ = float(np.arctan2(dy_, dx_)) if (dy_ or dx_) else 0.0
        if abs(a_) > np.pi / 2: a_ -= np.sign(a_) * np.pi
        return int(y_), int(x_), a_
    y0_, x0_, _ = at(PL / 2); bw0 = bw_at(y0_, x0_)
    if PL < 0.6 * bw0: continue   # обрывок скелета
    s_ = 0.0; pos = []
    while True:   # шаг: длина массива × (1 − перекрытие 15–25 %)
        n = int(rng.integers(3, 6)); y_, x_, a_ = at(min(PL, s_)); bw = bw_at(y_, x_); Lm = (1.81 + 0.39 * (n - 3)) * bw   # ширина массива / ширина вершины (замер: 3 → 1,81, 4 → 2,18, 5 → 2,59)
        if not pos: s_ = min(PL / 2, Lm / 2); y_, x_, a_ = at(s_)
        pos.append((y_, x_, n, a_, bw)); s_ += Lm * (1 - rng.uniform(0.15, 0.25))
        if s_ + Lm * 0.35 > PL: break
    for y_, x_, n, a_, bw in pos:
        a_ = float(np.clip(a_, -0.55, 0.55)); MAS.append((y_, x_, n, float(np.degrees(a_)), bw, 0)); SNG.append((y_, x_, a_, n / 2.2, bw)); NCH += 1
print('U5: снежных массивов по цепям', NCH)
spur = imm & (skD > 6) & ~lm_block
for y, x in sparse(spur, rng.random((H, W)).astype(np.float32), 12, 1.0):
    MAS.append((y, x, int(rng.integers(2, 4)), float(np.degrees(rng.uniform(-0.4, 0.4))), 0.76 * bw_at(nsy[y, x], nsx[y, x]), 1))   # отрог — ~¾ ширины вершины ближайшего хребта
for y, x, n, t, bw, sp in MAS:
    tb = min(TILTS, key=lambda q: abs(q - t)); nm = f'massif_{"s" if sp else ""}{n}_{tb}'
    items.append((int(y), nm, int(x), int(rng.integers(MV)), round(float(bw), 2)))   # ширина вершины; в атласе пересчёт на ширину массива
for y, x, a_, L_, bw in SNG: singles(y, x, a_, L_, bw, 'lego_summit', 'sum_dry' if DRY(y, x) else 'sum_low', True)   # M4 у снежных массивов
print('M4: одиночные вершины', NSING)
for y, x in sparse(impm & (rng.random((H, W)) < 0.3), rng.random((H, W)).astype(np.float32), 9, 1.0):   # скалы среди массивов (lego_render2.py)
    ladd(y, x, 'lego_rock', 30, 45, MOUNTAIN_SCALE)
print('L1: массивов', sum(1 for m_ in MAS if not m_[5]), 'отрогов', sum(1 for m_ in MAS if m_[5]), 'точек скелета', int(skel_.sum()))
# 1б) деревья — три слоя (образец lego_render.py): маска леса вне непроходимых гор с просветами по крупному шуму;
#     сердцевина (> 6 px от края, не на проходимых горах) — полог, шаг 14; пояс (1,5–7 px) — купы, шаг 8; опушка (до 3 px снаружи) — одиночные, шаг 5, 35 %;
#     холмы вне леса — редкие кусты и деревья (шаг 14), поля — очень редкие одиночные (шаг 40). Размеры — px экрана при 4×; тени — в атласе (мягкий эллипс на юго-восток)
rt = np.random.default_rng(23)
ASP = {n: [Image.open(f).height / Image.open(f).width for f in LEGO_FILES[n]] for n in LEGO_FILES if n.startswith('tree_')}
GRP = {}   # K7: рощица каждого одиночного дерева (id элемента → номер рощицы): прореживание — рощицами целиком
def tadd(y, x, name, lo, hi_, size=None, grp=None):   # высокие (кипарисы) — по высоте: не выше ~1,5 ширины набора, иначе одиночный кипарис выше холма
    v = int(rt.integers(NV[name])); k = min(1.0, 1.5 / ASP[name][v])
    t = (int(y), name, int(x), v, round(float((size if size is not None else rt.uniform(lo, hi_)) / 3 * k * (1 + 2 * TREE_PAD) * TERRAIN_SCALE), 2))
    items.append(t)
    if grp is not None: GRP[id(t)] = grp
imp_b = impass > 0.5; mtn_b = passable > 0.5
# AA1: лесные массивы — маска леса без гор (+3 px) с отступом 2 px от берега; связные куски крупнее 2000 px карты — массивы, мелкие — рощи (как прежде)
fall_ = (m['forest'] | m['conifer']) & land
fmz = fall_ & ~nd.binary_dilation(imp_b | mtn_b | lm_block, iterations=3) & nd.binary_erosion(land, iterations=2)
lab_, n_ = nd.label(fmz, structure=np.ones((3, 3))); szs_ = np.bincount(lab_.ravel()); bigc = szs_ > 2000; bigc[0] = False
MASS0 = bigc[lab_]; del lab_
# AA2: поляны — двухмасштабный шум (радиусы ~6 и ~18 px), под массив — доля MASS_KEEP маски; вырубка 12 px у поселений и их зоны застройки; просеки 3 px по дорогам
MASS_KEEP = 0.5
ra_ = np.random.default_rng(31)
def nz_(r_):
    a_ = nd.gaussian_filter(ra_.random((H, W)).astype(np.float32), r_); return (a_ - a_.mean()) / a_.std()
comb_ = 0.6 * nz_(6) + 0.8 * nz_(18)
THR_ = float(np.quantile(comb_[MASS0], 1 - MASS_KEEP))
from PIL import ImageDraw as _ID
clr_im = Image.new('L', (W, H), 0); dc_ = _ID.Draw(clr_im)
for st_ in ST: dc_.ellipse((st_['x'] - 12, st_['y'] - 12, st_['x'] + 12, st_['y'] + 12), fill=255)
if os.path.exists(OUT + '/roadnet.json'):
    for sg in json.load(open(OUT + '/roadnet.json'))['seg']:
        e_ = sg[2]; x_, y_ = e_[0] / 10, e_[1] / 10; pts_ = [(x_, y_)]
        for i_ in range(2, len(e_), 2): x_ += e_[i_] / 10; y_ += e_[i_ + 1] / 10; pts_.append((x_, y_))
        dc_.line(pts_, fill=255, width=3)
CLR_F = (np.asarray(clr_im) > 0) | nd.binary_dilation(SZ, iterations=2); del clr_im
MASS = MASS0 & (comb_ > THR_) & ~CLR_F
MASS = nd.binary_opening(MASS, iterations=1); lab_, n_ = nd.label(MASS); szs_ = np.bincount(lab_.ravel()); okc = szs_ >= 60; okc[0] = False; MASS = okc[lab_]; del lab_, comb_
depM = nd.distance_transform_edt(MASS); outM = nd.distance_transform_edt(~MASS)
DKR = np.where(MASS & (depM > 12), 2, np.where(MASS & (depM > 6), 1, 0)).astype(np.uint8)   # AA3: глубже — темнее (1: −9 %, 2: −18 %)
MZ = MASS | (outM <= 9)   # массив с опушкой и подлеском — вне бюджета плотности и прореживания
np.save(SP + 'umap/massif.npy', MASS)   # AA3: тень полога (mkgrad.py), лес для движения — по нарисованным деревьям (mkmovecost.py)
HGT_ = np.asarray(Image.open(SP + 'terrain/height.png')); FIRM = m['conifer'] & (HGT_ >= 114)   # хвойные — по маске conifer и выше ~800 м (height.png: 550 м ≈ 110, 1000 м ≈ 117)
mixz = (nz_(40) > 0.2)   # дуб / смешанный — крупными пятнами
print('AA1: массивов', int(bigc.sum()), 'маска', int(MASS0.sum()), 'px; после полян и вырубок', int(MASS.sum()), f'px ({MASS.sum() / max(1, MASS0.sum()):.0%})')
fz = (m['forest'] | m['conifer']) & land & ~imp_b & ~lm_block & (noise(5, 1, r=rt) > -0.25) & ~nd.binary_dilation(MASS0, iterations=8)   # мелкие куски — рощи, как прежде
fd = nd.distance_transform_edt(fz)
south = np.arange(H)[:, None] > 870                         # южнее ~42° с. ш. — средиземноморская растительность
nearmt = nd.binary_dilation(mtn_b | imp_b, iterations=6)
rs = lambda: rt.random((H, W)).astype(np.float32)
tcount = len(items)
for y, x in sparse(fz & (fd > 6) & ~mtn_b, rs(), 14, 1.0):
    tadd(y, x, 'tree_can_fir' if nearmt[y, x] else ('tree_can_mix' if south[y, 0] else 'tree_can_oak'), 95, 130)
for y, x in sparse(fz & (fd > 1.5) & (fd <= 7), rs(), 8, 1.0):
    tadd(y, x, 'tree_k_fir' if nearmt[y, x] else ('tree_k_olv' if south[y, 0] and rt.random() < 0.6 else 'tree_k_oak'), 40, 56)
# AA3: массив — три яруса. Ядро (> 6 px от края) — полог сплошняком (сетка 11 × 8 px со сдвигом рядов), опушка (0–6 px) — купы с шагом ~6 px, рваный край;
#      до 8 px за опушкой — одиночные деревья и группы по 2–10. Хвойные — FIRM, иначе дуб / смешанный
na0 = len(items)
def jgrid(mask, sx, sy, jit):
    out_ = []
    for gy in np.arange(0, H, sy):
        off = sx / 2 if int(gy / sy) % 2 else 0
        xs_ = np.arange(off, W, sx); ys_ = np.full(len(xs_), gy)
        xs_ = xs_ + rt.uniform(-jit, jit, len(xs_)); ys_ = ys_ + rt.uniform(-jit * 0.8, jit * 0.8, len(xs_))
        xi, yi = np.clip(xs_.astype(int), 0, W - 1), np.clip(ys_.astype(int), 0, H - 1); k_ = mask[yi, xi]
        out_ += list(zip(yi[k_], xi[k_]))
    return out_
for y, x in jgrid(MASS & (depM > 6), 11, 8, 2.5):
    tadd(y, x, 'tree_can_fir' if FIRM[y, x] else ('tree_can_mix' if mixz[y, x] or south[y, 0] else 'tree_can_oak'), 95, 130)
nrag = nz_(3)
for y, x in jgrid(MASS & (depM <= 6), 6, 5, 1.8):
    if depM[y, x] < 2.5 and nrag[y, x] < -0.2: continue   # рваный край
    tadd(y, x, 'tree_k_fir' if FIRM[y, x] else ('tree_k_olv' if south[y, 0] and rt.random() < 0.3 else 'tree_k_oak'), 40, 56)
na1 = len(items)
# J2: одиночные деревья и кусты — только группами по 3–7 (центр + разброс 2–5 px карты): опушки, берега малых рек (полоса ~4 px),
#     холмы, окрестности поселений; в открытом поле — редкие группы (≈ одна на 60×60 px); одиночек в чистом поле нет
okg = land & ~imp_b & ~lm_block & ~nd.binary_dilation(RVK(), iterations=2)   # не на русле (нарисованная река шире маски)
MIX = {'tree_s_oak': 'tree_s_bush', 'tree_s_pine': 'tree_s_oak', 'tree_s_olv': 'tree_s_maq'}   # примесь ~20 %: дубы с кустами, ели с дубами, оливы и кипарисы с маквисом
NGRP = [0]
def group(y, x, name, lo=18, hi_=28, mx=12):   # grove() из lego_render2.py: 2–12 деревьев (геометрическое, чаще 3–5), гуще к центру, крупные в центре, вид в основном один
    n = min(mx, 1 + int(rt.geometric(0.22))); n = max(2, n); sig = 1.2 + 0.5 * np.sqrt(n); NGRP[0] += 1
    pts_ = sorted([(rt.normal(0, sig * 0.6), rt.normal(0, sig)) for _ in range(n)], key=lambda p: p[0] * p[0] + p[1] * p[1])
    for i_, (dy_, dx_) in enumerate(pts_):
        yy, xx = int(round(y + dy_)), int(round(x + dx_))
        if 0 <= yy < H and 0 <= xx < W and okg[yy, xx]: tadd(yy, xx, name if rt.random() < 0.8 else MIX.get(name, name), 0, 0, size=rt.uniform(18, 28) * (1.15 - 0.35 * i_ / max(n - 1, 1)), grp=NGRP[0])
sp_ = lambda y, x: 'tree_s_pine' if nearmt[y, x] else ('tree_s_olv' if south[y, 0] else 'tree_s_oak')
ng = {}
okm = okg & ~MASS & (outM <= 8) & ~CLR_F
for y, x in sparse(okm & (rs() < 0.35), rs(), 9, 1.0):   # AA3: за опушкой — одиночные и группы по 2–10
    if rt.random() < 0.25: tadd(y, x, 'tree_s_pine' if FIRM[y, x] else 'tree_s_oak', 0, 0, size=rt.uniform(18, 28))
    else: group(y, x, 'tree_s_pine' if FIRM[y, x] else 'tree_s_oak', mx=10)
    ng['массивы'] = ng.get('массивы', 0) + 1
print('AA3: полог', sum(1 for t in items[na0:na1] if t[1].startswith('tree_can')), 'купы', sum(1 for t in items[na0:na1] if t[1].startswith('tree_k')))
edge = nd.binary_dilation(fz, iterations=3) & ~(fd > 1.5) & okg
for y, x in sparse(edge & (rs() < 0.15), rs(), 13, 1.0):   # опушки: рощица на ~13 px (15 %), не больше 8
    group(y, x, sp_(y, x), mx=8); ng['опушки'] = ng.get('опушки', 0) + 1
# малые реки: все реки, кроме коридора больших (big_rivers.json, как в mkgrid.py)
from PIL import ImageDraw
BR = json.load(open(SP + 'big_rivers.json')); lines_ = Image.new('L', (W, H), 0); dl_ = ImageDraw.Draw(lines_)
for pts in BR['rivers'].values(): dl_.line([topx(lo, la) for lo, la in pts], fill=255, width=2)
bigz = nd.distance_transform_edt(np.asarray(lines_) == 0) <= BR['corridor']
riv_s = (RVK()) & ~bigz
bank = (nd.distance_transform_edt(~riv_s) <= 5) & ~riv_s & ~fz & okg   # полоса ~4 px за краем русла
for y, x in sparse(bank, rs(), 24, 1.0): group(y, x, sp_(y, x), 18, 28); ng['берега рек'] = ng.get('берега рек', 0) + 1
hb = hills_m & ~fz & okg
for y, x in sparse(hb & (rs() < 0.12), rs(), 30, 1.0): group(y, x, 'tree_s_olv' if south[y, 0] else 'tree_s_oak', 16, 24); ng['холмы'] = ng.get('холмы', 0) + 1
MI = json.load(open(SP + 'mapinfo3.json'))
for pv in MI['provs']:   # окрестности поселений: 1–2 группы в 4–12 px от центра провинции
    for _ in range(int(rt.integers(1, 3))):
        a_ = rt.uniform(0, 2 * np.pi); d_ = rt.uniform(4, 12); y, x = int(pv[2] + d_ * np.sin(a_) * 0.8), int(pv[1] + d_ * np.cos(a_))
        if 0 <= y < H and 0 <= x < W and okg[y, x] and not fz[y, x]: group(y, x, sp_(y, x), 16, 24); ng['поселения'] = ng.get('поселения', 0) + 1
pl = okg & ~fz & ~hills_m & ~mtn_b & ~bank & (nd.distance_transform_edt(~edge) > 6)
for y, x in sparse(pl & (rs() < 0.02), rs(), 45, 1.0): group(y, x, 'tree_s_olv' if south[y, 0] and rt.random() < 0.5 else 'tree_s_oak', 16, 24); ng['поле'] = ng.get('поле', 0) + 1
print('групп одиночных деревьев', ng)
for y, x in sparse(FIRZ & (noise(3, 1, r=rt) > 0.2), rs(), 12, 1.0): tadd(y, x, 'tree_k_fir', 34 * MOUNTAIN_SCALE / TERRAIN_SCALE, 46 * MOUNTAIN_SCALE / TERRAIN_SCALE)   # ели (в масштабе гор) на проходимых горах (34–46 px пробы 3×)
print('деревьев (до отбора по зоне)', len(items) - tcount)
del fd, edge, hb, pl, bank, riv_s, bigz
# 3) перевалы: дорога поперёк хребта
PM = json.load(open(OUT + '/passes.json'))['passes'] if os.path.exists(OUT + '/passes.json') else []
seaD_ = nd.distance_transform_edt(land)
for i_, p in enumerate(PASSES):   # картинка перевала (башня и дорога) — только у горных перевалов вдали от берега; дорога на картинке — по оси прохода
    x, y = int(p[2]), int(p[3]); mt_ = PM[i_] if i_ < len(PM) else {}
    if mt_.get('kind', 'pass') != 'pass' or not (0 <= x < W and 0 <= y < H): continue
    ax_ = mt_.get('ax', [1, 0]); diag = ax_[0] * ax_[1] > 0.15   # ось «\» — pass_2, иначе «/» — pass_1(b)
    add(y, x, 'pass_2' if diag else ('pass_1' if rng.random() < 0.5 else 'pass_1b'), 0.8)
    if seaD_[y, x] < items[-1][4] * 0.45: items.pop()   # у берега картинка заходила бы в море — без неё (значок и тропа остаются)
# только игровая зона; под точкой привязки ≥60% суши в радиусе полуширины; прибрежные (у подножия есть вода) помечаются — игра подрежет подножие
OD = np.load(SP + 'umap/outerD0.npy').astype(np.float32)   # U8: расстояние от игровой области (mkouter.py)
zone = (nd.binary_dilation(m['zone'], iterations=2) | (OD <= 55)) & land   # U8: и полоса 55 px за краем (там всё — в сепии)
landf = land.astype(np.float32); ii = landf.cumsum(0).cumsum(1)
def land_frac(y, x, r):
    y0, y1, x0, x1 = max(0, y - r), min(H - 1, y + r), max(0, x - r), min(W - 1, x + r)
    s_ = ii[y1, x1] - (ii[y0 - 1, x1] if y0 else 0) - (ii[y1, x0 - 1] if x0 else 0) + (ii[y0 - 1, x0 - 1] if y0 and x0 else 0)
    return s_ / ((y1 - y0 + 1) * (x1 - x0 + 1))
items2 = []
for t in items:
    y, name, x, v, w = t
    if not zone[y, x]: continue
    r = max(2, int(w / 2))
    if land_frac(y, x, r) < 0.6: continue
    coast = land_frac(y, x, max(2, int(w * 0.35))) < 0.999 or land_frac(y + 3, x, max(2, int(w * 0.35))) < 0.999
    items2.append((y, name, x, v, w, int(coast)))
items = items2
# K5: поселения — круг без деревьев, скал и бугров (tools/settlements.json, mksettle.py); растительность −28 %, рощи на равнинах реже;
#     в каждом квадрате 200×200 px рельеф и лес занимают не больше трети суши (лишнее — сначала одиночные деревья, потом купы, полог)
ST = json.load(open(SP + 'settlements.json'))['settlements'] if os.path.exists(SP + 'settlements.json') else []
CLR = {'город': 12, 'крепость': 9, 'монастырь': 6, 'деревня': 6}
clr = np.zeros((H, W), bool); yy_, xx_ = np.ogrid[0:H, 0:W]
for st_ in ST:
    r_ = CLR.get(st_['type'], 6); x_, y_ = int(st_['x']), int(st_['y']); ys_, xs_ = slice(max(0, y_ - r_), y_ + r_ + 1), slice(max(0, x_ - r_), x_ + r_ + 1)
    clr[ys_, xs_] |= (yy_[ys_] - y_) ** 2 + (xx_[:, xs_] - x_) ** 2 <= r_ * r_
clr |= nd.binary_dilation(SZ, iterations=2)   # T1: зона застройки и её кромка — свободны
rv5 = np.random.default_rng(55); flat_ = ~hills_m & (passable < 0.5) & (impass < 0.5)
GKEEP = {}
def keep_(t):
    y, name, x = t[0], t[1], t[2]
    if name.startswith(('tree_', 'lego_hill', 'lego_rock')) and clr[y, x]: return False
    if name.startswith('tree_') and MZ[y, x]: return True   # AA: массив — без прореживания
    if id(t) in GRP:   # рощица — целиком: остаётся или убирается вся
        g_ = GRP[id(t)]
        if g_ not in GKEEP: GKEEP[g_] = rv5.random() < 0.75
        return GKEEP[g_]
    if name.startswith('tree_'):
        pk = 0.72 if not flat_[y, x] else (0.62 if name.startswith(('tree_can', 'tree_k')) else 0.72)   # рощи на равнинах — ещё реже
        return rv5.random() < pk
    return True
n0 = len(items); items = [t for t in items if not (t[1].startswith(('tree_', 'lego_hill', 'lego_rock', 'massif_l', 'massif_d', 'sum_')) and clr[t[0], t[2]])]   # N5: в кругах поселений — ничего
OVER = []; area = {}; drop = set()   # правило трети (K5) заменено бюджетом N2 — после атласа
print('K5: квадратов выше трети (горы и холмы)', len(OVER), 'из', len(area), '; поселений', len(ST), 'убрано спрайтов', n0 - len(items), '(из них по правилу трети', len(drop), ')')
items.sort(key=lambda t: t[0])
# ---------- классы местности для движения (те же, что на картинке) ----------
# биты (несколько классов сразу — для скорости берётся минимальный множитель): 1 холмы, 2 лес, 4 проходимые горы, 8 непроходимые,
# 16 болото, 32 пустыня, 64 степь; 0 — равнина; 255 — вода
ter = np.asarray(Image.open(SP + 'terrain/type.png'))
tc = np.zeros((H, W), np.uint8)
tc[ter == 4] |= 64
tc[np.isin(ter, (3, 19))] |= 32
tc[ter == 9] |= 16
tc[hills_m] |= 1
tc[(m['forest'] | m['conifer']) & land] |= 2
tc[(passable > 0.5) & land] |= 4
tc[(impass > 0.5) & land] |= 8
tc[~land] = 255
np.save(SP + 'umap/tclass.npy', tc)
# ---------- атлас: спрайты с цветокоррекцией (GRADE), в 2/3 от исходного (≈4 точки на пиксель карты) ----------
GRADE = {'hills': (0.55, (0.93, 0.95, 0.82)), 'hills_d1': (0.55, (0.93, 0.95, 0.82)), 'hills_d2': (0.7, (0.95, 0.96, 0.86)),
         'hills_single': (0.55, (0.93, 0.95, 0.82)), 'lm_vulcano': (0.7, (0.97, 0.97, 0.92)), 'lm_etna': (0.85, (0.98, 0.98, 0.95)),
         'lm_etna_active': (0.85, (0.98, 0.98, 0.95)), 'lm_etna_erupt': (0.85, (0.98, 0.98, 0.95)),
         'lm_vesuvius': (0.8, (0.96, 0.97, 0.9)), 'lm_ararat': (0.8, (0.97, 0.97, 0.93)), 'mtn_low': (0.8, (0.96, 0.97, 0.9)), 'mtn_low_single': (0.8, (0.96, 0.97, 0.9)),
         'ridges_low_h': (0.8, (0.96, 0.97, 0.9)), 'ridges_low_d1': (0.8, (0.96, 0.97, 0.9))}
def grade(im, name):
    if name not in GRADE: return im
    sat, tint = GRADE[name]
    a = np.asarray(im).astype(np.float32); rgb = a[..., :3]
    lum = rgb @ np.array([0.3, 0.59, 0.11], np.float32)
    rgb = (lum[..., None] + (rgb - lum[..., None]) * sat) * np.array(tint, np.float32)
    return Image.fromarray(np.dstack([np.clip(rgb, 0, 255), a[..., 3]]).astype(np.uint8), 'RGBA')
used = {t[1] for t in items} | {l['set'] for l in lms if not l.get('model')} | {'lm_etna_active', 'lm_etna_erupt', 'athos_monasteries', 'athos_karyes'}
spr = []
# неровное подножие уникальных гор: нижние ~45 % альфы × «рваный край» (расстояние от края минус шум двух масштабов: ~3 % и ~1 % ширины);
# одинаковый для состояний одной горы (Этна: спокойна / активна / извергается) — шум по имени горы, размер у них общий
def ragged_foot(im, name):
    a = np.asarray(im).astype(np.float32); al = a[..., 3] / 255; h, w = al.shape
    base = name.split('_')[1] if name.startswith('lm_etna') else name
    r = np.random.default_rng(sum(map(ord, base)))
    nb = nd.gaussian_filter(r.standard_normal((h, w)).astype(np.float32), w * 0.03); nb = (nb - nb.min()) / (np.ptp(nb) + 1e-9)
    ns = nd.gaussian_filter(r.standard_normal((h, w)).astype(np.float32), w * 0.01); ns = (ns - ns.min()) / (np.ptp(ns) + 1e-9)
    d = nd.distance_transform_edt(al > 0.5)
    edge = d - (nb * 0.03 * w * 1.4 + ns * 0.01 * w * 1.4)
    mask = np.clip(edge / (0.012 * w), 0, 1); mask = mask * mask * (3 - 2 * mask)
    yy = (np.arange(h)[:, None] + 0.5) / h; f = np.clip((yy - 0.5) / 0.1, 0, 1)   # с 55 % высоты вниз — рвём край, вершина чёткая
    a[..., 3] = al * (1 - f * (1 - mask)) * 255
    return Image.fromarray(a.astype(np.uint8), 'RGBA')
def tree_shadow(im):   # поля и мягкая тень-эллипс на юго-восток от низа ствола
    w0, h0 = im.size; px, pb = round(w0 * TREE_PAD), round(h0 * TREE_PB); W2, H2 = w0 + 2 * px, h0 + pb
    yy, xx = np.mgrid[0:H2, 0:W2].astype(np.float32); cx, cy = px + w0 * 0.66, h0 * TREE_AN + w0 * 0.05
    e = ((xx - cx) / (w0 * 0.42)) ** 2 + ((yy - cy) / (w0 * 0.14)) ** 2
    sh = nd.gaussian_filter(np.clip(1.2 - e, 0, 1).astype(np.float32), max(0.6, w0 * 0.05)) * 0.42
    out = Image.new('RGBA', (W2, H2), (0, 0, 0, 0)); out.putalpha(Image.fromarray((np.clip(sh, 0, 1) * 255).astype(np.uint8)))
    base = Image.new('RGBA', (W2, H2), (28, 24, 14, 0)); base.putalpha(out.getchannel('A'))
    base.alpha_composite(im, (px, 0)); return base
def fade_bottom(im, n, k, frac=0.28):   # низ растворяется с шумом (как в lego_render.py)
    a = np.asarray(im).astype(np.float32); h, w = a.shape[:2]; r = np.random.default_rng(sum(map(ord, n)) * 31 + k)
    ex = np.clip(np.minimum(a[..., 0], a[..., 2]) - a[..., 1], 0, None)   # остаток пурпурного фона: красный и синий выше зелёного — к серому
    a[..., 0] -= ex * 0.85; a[..., 2] -= ex * 0.85
    f = np.clip((1 - (np.arange(h) + 0.5) / h) / frac, 0, 1)[:, None]
    nz = nd.gaussian_filter(r.standard_normal((h, w)).astype(np.float32), 2.5 * w / 130); nz = (nz - nz.min()) / (np.ptp(nz) + 1e-9)
    a[..., 3] *= np.clip(f * (0.6 + 0.8 * nz), 0, 1)
    return Image.fromarray(a.astype(np.uint8), 'RGBA')
# ---------- L1: compose() — массив из вершин parts_summits (библиотека вариантов: число вершин × наклон × MV) ----------
SUMB = 200   # ширина вершины в атласе, px (было 110: на ×12–16 массивы «мылились»)
import importlib.util as _ilu
_sp = _ilu.spec_from_file_location('massif', SP + 'terrain_lego/massif.py'); MASSIF = _ilu.module_from_spec(_sp); _sp.loader.exec_module(MASSIF)   # compose() автора
def _despill(im):
    a = np.asarray(im.convert('RGBA')).astype(np.float32); ex = np.clip(np.minimum(a[..., 0], a[..., 2]) - a[..., 1], 0, None); a[..., 0] -= ex * 0.85; a[..., 2] -= ex * 0.85
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA')
def despill6(im, sat=1.0):   # despill() из lego_render6.py: убрать пурпурный отсвет, насыщенность ×sat
    a = np.asarray(im.convert('RGBA')).astype(np.float32); r, g, b = a[..., 0], a[..., 1], a[..., 2]
    b2 = b - 0.7 * np.clip(b - g, 0, None); r2 = r - 0.25 * np.clip(np.minimum(r, b) - g, 0, None)
    rgb = np.stack([r2, g, b2], -1); l = rgb @ np.array([0.3, 0.59, 0.11]); rgb = l[..., None] + (rgb - l[..., None]) * sat
    a[..., :3] = np.clip(rgb, 0, 255); return Image.fromarray(a.astype(np.uint8), 'RGBA')
SAT = {'lego_summit': 1.0, 'sum_low': 0.9, 'sum_dry': 0.7}
SUMS = [_despill(Image.open(f)) for f in LEGO_FILES['lego_summit']]
MASR = {}
LOWS = [despill6(Image.open(f), 0.9) for f in _pk('parts_summits_low2')] if LOW_SETS else []
DRYS = [despill6(Image.open(f), 0.7) for f in _pk('parts_summits_dry')] if DRY_SET else LOWS
def compose(n, tilt, r, spur, src=None, L_=None):
    L_ = L_ if L_ is not None else (0.6 if spur else n / 2.2)
    im, (ax, ay) = MASSIF.compose(src or SUMS, r, n=n, length=L_, angle=float(np.radians(tilt)), base_w=SUMB)
    w, h = im.size; half = int(np.ceil(max(ax, w - ax))); can = Image.new('RGBA', (2 * half, h), (0, 0, 0, 0)); can.paste(im, (int(round(half - ax)), 0))   # точка привязки — по центру
    return can, ay / h, can.width / SUMB
# L3: place() — обрезка уникальной горы по берегу (её место на карте известно): альфа × суша под пикселем; выше ~35 % над линией
#     подножия — альфа × «стоит ли столбец на суше» (суша в точке подножия этого столбца). Подножие рвётся шумом (ragged_foot)
LANDS = np.asarray(Image.open(OUT + '/landsoft.png')).astype(np.float32) / 255   # P3: мягкая маска видимой суши (mklandvis.py)
def place(im, n):   # place() из landmark_place.py: ниже ~35 % над подножием — суша под пикселем, выше — суша под основанием столбца; подножие рвётся шумом
    base = 'lm_etna' if n.startswith('lm_etna') else n; l = next((q for q in lms if q['set'] == base and not q.get('model')), None)
    if l is None: return im
    an = next((q.get('anchor', 0.72) for q in lms if q['set'] == base), 0.72)
    a = np.asarray(im).astype(np.float32); h, w = a.shape[:2]; K_ = w / l['w']; px0, py0 = l['x'] * K_ - w / 2, l['y'] * K_ - h * an
    yy, xx = np.mgrid[0:h, 0:w]; mxp = ((px0 + xx) / K_).astype(int); myp = ((py0 + yy) / K_).astype(int)
    al = a[..., 3] > 40; base_row = np.where(al.any(0), h - 1 - np.argmax(al[::-1], 0), h - 1)
    myb = ((py0 + base_row[None, :]) / K_).astype(int)
    clip = lambda yv, xv: LANDS[np.clip(yv, 0, H - 1), np.clip(xv, 0, W - 1)]
    upper = np.clip((base_row[None, :] - yy) / (h * 0.35), 0, 1)
    keep = np.clip(clip(myp, mxp), 0, 1)   # P5: силуэт целиком в пределах суши (без «нависания» над морем)
    r_ = np.random.default_rng(sum(map(ord, base))); nz = nd.gaussian_filter(r_.standard_normal((h, w)), 4); nz = (nz - nz.min()) / (nz.max() - nz.min())
    rag = np.clip((base_row[None, :] - yy) / (h * 0.18) + nz * 0.6 - 0.2, 0, 1)
    a[..., 3] *= keep * rag
    return Image.fromarray(a.astype(np.uint8), 'RGBA')
MANCH = {}
for n in sorted(used):
    if n.startswith('massif_'):
        s1 = n.split('_')[1]; kd = s1[0] if s1[0] in 'sld' else ''; spur_ = kd == 's'; nn, tb = int(s1.lstrip('sld')), int(n.split('_')[2]); NV[n] = MV; ans = []
        src_ = SUMS if kd in ('', 's') else (LOWS if kd == 'l' else DRYS)
        for k in range(MV):
            im, an, ratio = compose(nn, tb, np.random.default_rng(nn * 1000 + (tb + 90) * 10 + k + {'': 0, 's': 500000, 'l': 600000, 'd': 700000}[kd]), spur_, src_, None if kd not in 'ld' else min(4.0, nn / 2.4)); MASR[(n, k)] = ratio; ans.append(an); spr.append((n, k, im))
        ANCHOR[n] = float(np.mean(ans)); continue
    for k in range(NV[n]):
        im = grade(Image.open(spath(n, k)).convert('RGBA'), n)
        if n in SAT: im = despill6(im, SAT[n])
        mw = 900 if n.startswith(('lm_', 'pass_')) else (256 if n == 'lego_rock' else 400) if n.startswith('lego_') else (256 if '_can_' in n else 128 if '_k_' in n else 64) if n.startswith('tree_') else 270
        if im.width > mw: im = im.resize((mw, max(1, round(im.height * mw / im.width))), Image.LANCZOS)
        if n.startswith('lm_'): im = place(im, n)
        if (n.startswith('lego_') and not n.startswith('lego_hill')) or n in ('sum_low', 'sum_dry'): im = fade_bottom(im, n, k, 0.25 if n == 'lego_rock' else 0.30 if n in SAT else 0.28)
        if n.startswith('tree_'): im = tree_shadow(im)
        spr.append((n, k, im))
AW = 4096; x = y = rowh = 0; rects = {}
spr.sort(key=lambda t: -t[2].height)
for n, k, im in spr:
    if x + im.width + 2 > AW: x = 0; y += rowh + 2; rowh = 0
    rects.setdefault(n, {})[k] = [x, y, im.width, im.height]; x += im.width + 2; rowh = max(rowh, im.height)
atlas = Image.new('RGBA', (AW, y + rowh), (0, 0, 0, 0))
for n, k, im in spr: r = rects[n][k]; atlas.paste(im, (r[0], r[1]))
atlas.save(OUT + '/terrain_atlas.webp', quality=86, method=6)
items = [(t[0], t[1], t[2], t[3], round(t[4] * MASR[(t[1], t[3])], 2), *t[5:]) if t[1].startswith('massif_') else t for t in items]
from collections import defaultdict as _dd; _rr = _dd(list)
for (nm_, k_), r_ in MASR.items(): _rr[nm_.split('_')[1]].append(r_)
print('U5: ширина массива / ширина вершины по видам:', {k: round(float(np.mean(v)), 2) for k, v in sorted(_rr.items())})   # ширина массива = ширина вершины × (ширина картинки / ширина вершины)
# ---------- N1/N2: замер покрытия и бюджет (lego_render7.py) ----------
# Покрытие — маска непрозрачности (α > 80) каждого спрайта в px карты. Порядок постановки — по приоритету; перед постановкой (кроме снежных
# массивов, одиночных вершин и перевалов) доля занятой суши в квадрате ±14 px сравнивается с порогом категории; круги поселений — уже заняты (N5).
FZ_ = fz
def cat_of(t):
    n = t[1]
    if n.startswith('pass_'): return 'pass'
    if n.startswith('massif_l') or n.startswith('massif_d'): return 'massif_l'
    if n.startswith('massif_'): return 'massif_s'
    if n in ('lego_summit', 'sum_low', 'sum_dry'): return 'sum1'
    if n.startswith('tree_can'): return 'tree_c'
    if n == 'tree_k_fir' and not FZ_[t[0], t[2]]: return 'tree_mt'
    if n.startswith('tree_k'): return 'tree_b'
    if n.startswith('tree_s'): return 'tree_g'
    if n.startswith('lego_hill'): return 'hill'
    if n == 'lego_rock': return 'rock'
    return 'other'
PRI = {'pass': -1, 'massif_s': 0, 'sum1': 1, 'massif_l': 2, 'tree_c': 3, 'tree_b': 4, 'hill': 5, 'tree_mt': 6, 'rock': 7, 'tree_g': 8, 'other': 9}
CAPK = {'massif_l': 0.45, 'tree_c': 0.38, 'tree_b': 0.33, 'hill': 0.33, 'tree_mt': 0.33, 'rock': 0.33, 'tree_g': 0.28, 'other': 0.33}
ATA = np.asarray(atlas.getchannel('A')); _mk = {}
def amask(t):
    n, v, w = t[1], t[3], t[4]; r = rects[n][v]; key = (n, v, int(round(w * 2)))
    if key not in _mk:
        ww = max(1, int(round(w))); hh = max(1, int(round(w * r[3] / r[2])))
        a = Image.fromarray(ATA[r[1]:r[1] + r[3], r[0]:r[0] + r[2]]).resize((ww, hh), Image.BOX)
        _mk[key] = np.asarray(a) > 80
    return _mk[key]
cov = clr.copy() & land; landf_ = land.astype(np.float32); II = landf_.cumsum(0).cumsum(1)
def bsum(A, y0, y1, x0, x1):   # сумма по прямоугольнику через интегральное изображение
    return A[y1 - 1, x1 - 1] - (A[y0 - 1, x1 - 1] if y0 else 0) - (A[y1 - 1, x0 - 1] if x0 else 0) + (A[y0 - 1, x0 - 1] if y0 and x0 else 0)
kept, nskip = [], {}
R14 = 14
_mk2 = {}
def amask2(n, v, w):   # силуэт в 2× карты (для проверки контура P2)
    r = rects[n][v]; key = (n, v, int(round(w * 4)))
    if key not in _mk2:
        ww = max(1, int(round(w * 2))); hh = max(1, int(round(w * 2 * r[3] / r[2])))
        _mk2[key] = np.asarray(Image.fromarray(ATA[r[1]:r[1] + r[3], r[0]:r[0] + r[2]]).resize((ww, hh), Image.BOX)) > 80
    return _mk2[key]
NFIT = {'целиком': 0, '×0,8': 0, '×0,65': 0, '×0,5': 0, 'не встал': 0}
def fit_coast(t):   # P2: силуэт вне безопасной зоны не больше 0,4 %: уменьшать ×0,8 / ×0,65 / ×0,5 с сохранением точки подошвы, иначе не ставить
    if t[1].startswith('pass_'): return t
    n, v, w = t[1], t[3], t[4]; r = rects[n][v]; an = ANCHOR.get(n, 0.8)
    for sc, nm_ in ((1.0, 'целиком'), (0.8, '×0,8'), (0.65, '×0,65'), (0.5, '×0,5')):
        w_ = w * sc; a = amask2(n, v, w_)
        if out_frac(a, t[2] - w_ / 2, t[0] - w_ * r[3] / r[2] * an) <= 0.004: NFIT[nm_] += 1; return t if sc == 1 else (t[0], n, t[2], v, round(w_, 2), *t[5:])
    NFIT['не встал'] += 1; return None
SXY = np.array([(st_['x'], st_['y']) for st_ in ST], np.float64); NSET = {'уменьшено': 0, 'убрано': 0}
def on_settle(t, w):   # прямоугольник силуэта (как в settle_check.py) накрывает поселение?
    r = rects[t[1]][t[3]]; h = w * r[3] / r[2]; a = ANCHOR.get(t[1], 0.8)
    m_ = (SXY[:, 0] >= t[2] - w * 0.38) & (SXY[:, 0] <= t[2] + w * 0.38) & (SXY[:, 1] >= t[0] - h * a * 0.85) & (SXY[:, 1] <= t[0] + h * (1 - a) * 0.5)
    return bool(m_.any())
def fit_settle(t):
    if cat_of(t) not in ('massif_s', 'sum1', 'massif_l', 'hill'): return t
    for sc in (1.0, 0.8, 0.65, 0.5):
        if not on_settle(t, t[4] * sc):
            if sc < 1: NSET['уменьшено'] += 1
            return t if sc == 1 else (t[0], t[1], t[2], t[3], round(t[4] * sc, 2), *t[5:])
    NSET['убрано'] += 1; return None
for t in sorted(items, key=lambda t: PRI[cat_of(t)]):
    t = fit_coast(t)
    if t is None: continue
    t = fit_settle(t)
    if t is None: continue
    c = cat_of(t); y, x = int(t[0]), int(t[2])
    if c in CAPK:
        y0, y1, x0, x1 = max(0, y - R14), min(H, y + R14), max(0, x - R14), min(W, x + R14)
        lw = bsum(II, y0, y1, x0, x1)
    a = amask(t); h_, w_ = a.shape; an = ANCHOR.get(t[1], 0.8)
    py, px = int(round(t[0] - h_ * an)), int(round(t[2] - w_ / 2))
    ys, xs = slice(max(0, py), min(H, py + h_)), slice(max(0, px), min(W, px + w_))
    if c in CAPK and lw > 0 and not (c.startswith('tree') and MZ[y, x]):   # доля занятой суши в квадрате ±14 px — с учётом самого объекта (иначе крупный массив «перепрыгивает» порог)
        nc = cov[y0:y1, x0:x1].copy()
        oy0, oy1, ox0, ox1 = max(ys.start, y0), min(ys.stop, y1), max(xs.start, x0), min(xs.stop, x1)
        if oy1 > oy0 and ox1 > ox0 and c != 'tree_c': nc[oy0 - y0:oy1 - y0, ox0 - x0:ox1 - x0] |= a[oy0 - py:oy1 - py, ox0 - px:ox1 - px]   # крупный бурый массив — с учётом себя; лес, холмы, скалы — по занятому до них
        if nc[land[y0:y1, x0:x1]].sum() / lw > CAPK[c]: nskip[c] = nskip.get(c, 0) + 1; continue
    if ys.stop > ys.start and xs.stop > xs.start: cov[ys, xs] |= a[ys.start - py:ys.stop - py, xs.start - px:xs.stop - px]; COVK.setdefault(c, np.zeros((H, W), bool))[ys, xs] |= a[ys.start - py:ys.stop - py, xs.start - px:xs.stop - px]
    kept.append(t)
kept.sort(key=lambda t: t[0]); n_all = len(items); items = kept
LANDZ = land & zone; tot = np.zeros((H, W), bool)
for c, A in COVK.items(): tot |= A
print('P2: проверка контура', NFIT, '| O1: силуэты над поселениями', NSET)
print('N1: покрытие суши (зона):', ' '.join(f"{c}={(A & LANDZ).sum() / LANDZ.sum():.0%}" for c, A in sorted(COVK.items(), key=lambda kv: PRI[kv[0]])), f"| всего={(tot & LANDZ).sum() / LANDZ.sum():.0%} | объектов {len(items)} из {n_all}, отброшено бюджетом {nskip}")
for nm_, (bx0, by0, bx1, by1) in {'Гем': (1700, 700, 2150, 820), 'Родопы': (1650, 880, 1950, 1020), 'Армения': (4250, 1050, 4650, 1300)}.items():
    lz = land[by0:by1, bx0:bx1]; print(f'   {nm_}: всего {(tot[by0:by1, bx0:bx1] & lz).sum() / max(1, lz.sum()):.0%}')
# тепловая карта плотности (окно 30 px): ../coverage.png в половинном разрешении — зелёный < 30 %, жёлтый, красный > 50 %; море прозрачно
loc = nd.uniform_filter(tot.astype(np.float32), 30) / np.maximum(nd.uniform_filter(land.astype(np.float32), 30), 1e-3)
hm = np.zeros((H, W, 4), np.uint8); t_ = np.clip((loc - 0.3) / 0.2, 0, 1)
hm[..., 0] = (60 + 190 * np.clip(t_ * 2, 0, 1)).astype(np.uint8); hm[..., 1] = (190 - 160 * np.clip(t_ * 2 - 1, 0, 1)).astype(np.uint8); hm[..., 2] = 40; hm[..., 3] = np.where(land, 200, 0)
Image.fromarray(hm, 'RGBA').resize((W // 2, H // 2), Image.BOX).save(OUT + '/coverage.png', optimize=True)
TINTS = {'lego_hill': [0.25, 0.80], 'lego_hill_r': [0.25, 0.80], 'lego_rock': [0.25, 0.80]}   # U7/V6: холмы и кочки под землю — у подножия 80 %, к вершине 25 %
sets = {n: {'tint': [0.05, 0.25]} if n.startswith('tree_') else {'tint': TINTS[n]} if n in TINTS else {} for n in rects}
sets = {n: {**sets[n], 'anchor': ANCHOR.get(n, next((l['anchor'] for l in lms if l['set'] == n), 0.78)) if not n.startswith('athos_') else 0.78, 'r': [rects[n][k] for k in range(NV[n])]} for n in rects}
for n in ('lm_etna_active', 'lm_etna_erupt'): sets[n]['anchor'] = sets['lm_etna']['anchor']
for n in sets:
    if n.startswith('massif_l') or n == 'sum_low': sets[n]['tint'] = [0.38, 0.78]   # гористые холмы — под цвет травы и земли (камень остаётся фактурой)
    if n.startswith('massif_d') or n == 'sum_dry': sets[n]['tint'] = [0.3, 0.68]
    if n == 'lego_summit': sets[n]['tint'] = [0.05, 0.35]   # бесснежные массивы — под землю, как скалы
    if n in TINTS: sets[n]['sat'] = 0.6   # V6: холмы и кочки — насыщенность картинки ×0,6 (до подкраски)
# M2: у каждого набора — класс объекта и силуэт подножия (эллипс: полуоси в долях ширины спрайта, угол в градусах; центр — точка привязки)
def foot_of(n):
    tilt = float(n.split('_')[-1]) if n.startswith('massif_') else 0.0
    if n.startswith('massif_l') or n.startswith('massif_d'): return 'mountain', [0.48, 0.12, tilt]
    if n.startswith('massif_') or n == 'lego_summit': return 'impass', [0.48, 0.14, tilt]
    if n in ('sum_low', 'sum_dry'): return 'mountain', [0.4, 0.13, 0]
    if n.startswith('tree_can'): return 'forest', [0.42, 0.2, 0]
    if n.startswith('tree_'): return 'tree', [0.3, 0.12, 0]
    if n.startswith('lego_hill'): return 'hill', [0.45, 0.17, 0]
    if n == 'lego_rock': return 'rock', [0.38, 0.14, 0]
    if n.startswith('pass_'): return 'pass', [0.35, 0.12, 0]
    if n.startswith('lm_'): return 'landmark', [0.5, 0.31, 0]
    return 'other', [0.4, 0.15, 0]
for n in sets: k_, f_ = foot_of(n); sets[n]['kind'] = k_; sets[n]['foot'] = f_
json.dump({'band': [i for i, t in enumerate(items) if OD[t[0], t[2]] > 0], 'items': [[t[1], t[3], t[2], t[0] + (0.01 if t[1] in ('lego_summit', 'sum_low', 'sum_dry') else 0), t[4], t[5]] for t in items], 'dk': ''.join(str(int(DKR[t[0], t[2]])) if t[1].startswith(('tree_can', 'tree_k')) else '0' for t in items), 'sets': sets, 'landmarks': lms, 'models': models,
           'ischia': [round(v, 1) for v in topx(13.90, 40.73)]},
          open(OUT + '/terrain_sprites.json', 'w'), ensure_ascii=False, separators=(',', ':'))
# ---------- деревья для ближнего уровня: без тех, что под уникальными горами и на непроходимых хребтах ----------
block_t = lm_block | (impass > 0.3) | ~zone
# рощи с просветами: примерно вдвое реже, островками (крупный шум), а не ковром
grove = noise(6, 2, r=np.random.default_rng(77)) > 0.0
for var in ('', '2'):
    b = open(OUT + f'/icons{var}.bin', 'rb').read(); nm, nt = struct.unpack('<II', b[:8]); o = 8 + nm * 48
    keep = []
    for i in range(nt):
        rec = b[o + i * 6:o + i * 6 + 6]; tx, ty = struct.unpack('<HH', rec[:4])
        X, Y = min(W - 1, tx // 8), min(H - 1, ty // 8)
        if False and not block_t[Y, X] and grove[Y, X]: keep.append(rec)   # деревья теперь — из конструктора (tree_* в items)
    open(OUT + f'/icons_t{var}.bin', 'wb').write(struct.pack('<II', 0, len(keep)) + b''.join(keep))
from collections import Counter
print('спрайтов', len(items), Counter(t[1] for t in items).most_common(), '\nуникальных гор', [(l['name'], l['x'], l['y']) for l in lms],
      '\nатлас', atlas.size, os.path.getsize(OUT + '/terrain_atlas.webp') // 1024, 'КБ', '\nклассы (биты)', {b: int(((tc & b) > 0)[tc != 255].sum()) for b in (1, 2, 4, 8, 16, 32, 64)})
