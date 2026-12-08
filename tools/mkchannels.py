# П5: проливы между островами и устья заливов: на нарисованной карте узкая вода (1–3 px) пропадает под береговой каймой,
#     и острова «слипаются» с материком или друг с другом (Самос, Тасос, Корфу, Андрос–Тинос, Парос–Антипарос, Милос, Родос–Халки,
#     острова Далмации), а заливы становятся озёрами (Коринфский — у Риона, Амбракийский, Никомедийский, заливы Лесбоса).
# Эталон — береговая линия Natural Earth 1:10 млн (ne_10m_land.geojson; сама в репозиторий не кладётся). Сдвиг проекции к карте ≈ 1–2 px.
#   1) Пары «кусок суши — соседняя суша» с зазором ≤ G px: полоса шириной 2·HW px вокруг срединной линии зазора — вода.
#   2) Заливы, отрезанные на видимой карте (umap/landvis.npz) или в маске данных, — кратчайший путь по воде эталона до открытого моря,
#      полосой той же ширины.
#   3) Ручные устья (Лесбос: Каллони, Гера — в эталоне тоже замкнуты).
# Выход: umap/channels.npz (координаты px, которые должны быть водой). Применяет mkriverland.py (как расширенные проливы).
# Запуск разовый: python3 -I mkchannels.py путь/к/ne_10m_land.geojson — по маске ДО прорезей (без umap/channels.npz в mkriverland);
#   хранимый umap/channels.npz — объединение двух запусков (и X1: без прорезей у Афона) (второй добавил проход 2 к уже прорезанной маске).
import os, sys, json
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
SP = os.path.dirname(os.path.abspath(__file__)) + '/'
L = np.load(SP + 'umap/masks.npz')['land']; H, W = L.shape   # после mkriverland (там узкая вода могла стать сушей)
fit = json.load(open(SP + 'umap/fit.json'))['p']; K = W / 2000
def P(lo, la): return ((lo - fit[0]) * fit[1] * K, (fit[2] - la) * fit[3] * K)
def lon(x): return fit[0] + x / (fit[1] * K)
def lat(y): return fit[2] - y / (fit[3] * K)
m = Image.new('L', (W, H), 0); D = ImageDraw.Draw(m)
for f in json.load(open(sys.argv[1]))['features']:
    g = f['geometry']; cs = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
    for p in cs:
        if not any(5 < x < 60 and 25 < y < 55 for x, y in p[0]): continue
        D.polygon([P(x, y) for x, y in p[0]], fill=1)
        for h in p[1:]: D.polygon([P(x, y) for x, y in h], fill=0)
N = np.asarray(m) > 0
G, HW = 10, 3.0                                   # зазор, при котором пролив ещё «слипается»; полуширина прорези (≈ 6 px ≈ 5 км)
def zone(x, y):   # где правим: Средиземье и Чёрное море; лагуны (Венеция, Нил, Синай) и дельты не трогаем
    lo, la = lon(x), lat(y)
    if not (12.6 < lo < 42 and 34 < la < 47): return False
    if lo > 31.5 and la < 31.6: return False
    return True
cut = np.zeros((H, W), bool)
lab, n = nd.label(N); sz = np.bincount(lab.ravel()); objs = nd.find_objects(lab); pairs = 0
for i, o in enumerate(objs):
    if sz[i + 1] < 20 or sz[i + 1] == sz[1:].max(): continue
    y0, y1, x0, x1 = max(0, o[0].start - 25), min(H, o[0].stop + 25), max(0, o[1].start - 25), min(W, o[1].stop + 25)
    if not zone((x0 + x1) // 2, (y0 + y1) // 2): continue
    lw = lab[y0:y1, x0:x1]; A = lw == i + 1; B = (lw > 0) & ~A & (sz[lw] >= 20)
    if not B.any(): continue
    dA = nd.distance_transform_edt(~A); dB = nd.distance_transform_edt(~B)
    band = (np.abs(dA - dB) <= HW) & (dA + dB <= G + 2 * HW)
    band &= (dA <= G / 2 + HW) & (dB <= G / 2 + HW)
    if (band & L[y0:y1, x0:x1]).sum() == 0: continue
    cut[y0:y1, x0:x1] |= band; pairs += 1
print('пары: проливов', pairs, 'px', int(cut.sum()))
# заливы: вода эталона, связная с морем; в видимой маске / маске данных — отрезанная
V = np.load(SP + 'umap/landvis.npz')['vis'][::2, ::2]
wl, _ = nd.label(~N); NS = wl == np.bincount(wl[wl > 0]).argmax()
gulfs = 0
for M in (V, L & ~cut):
    w, _ = nd.label(~M); c = np.bincount(w.ravel()); c[0] = 0; main = c.argmax()
    for i, o in enumerate(nd.find_objects(w)):
        if i + 1 == main or c[i + 1] < 15: continue
        y0, y1, x0, x1 = max(0, o[0].start - 40), min(H, o[0].stop + 40), max(0, o[1].start - 40), min(W, o[1].stop + 40)
        if not zone((x0 + x1) // 2, (y0 + y1) // 2): continue
        gw = w[y0:y1, x0:x1] == i + 1
        if NS[y0:y1, x0:x1][gw].mean() < 0.6: continue
        # путь по воде эталона (и нашей воде) от залива к открытому морю: геодезическое расстояние от моря, спуск от залива
        ok = NS[y0:y1, x0:x1] | ~M[y0:y1, x0:x1]; seaw = (w[y0:y1, x0:x1] == main)
        dist = np.full(ok.shape, np.inf); dist[seaw] = 0; fr = seaw.copy(); k = 0
        while fr.any() and k < 400:
            k += 1; nf = nd.binary_dilation(fr, structure=np.ones((3, 3))) & ok & np.isinf(dist); dist[nf] = k; fr = nf
        dg = np.where(gw, dist, np.inf)
        if not np.isfinite(dg).any(): continue
        y, x = np.unravel_index(np.argmin(dg), dg.shape); path = np.zeros_like(ok)
        while dist[y, x] > 0:
            path[y, x] = True; best = None
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    yy, xx = y + dy, x + dx
                    if 0 <= yy < ok.shape[0] and 0 <= xx < ok.shape[1] and (best is None or dist[yy, xx] < dist[best]): best = (yy, xx)
            y, x = best
        path[y, x] = True
        cut[y0:y1, x0:x1] |= nd.distance_transform_edt(~path) <= HW; gulfs += 1
        print(f'залив {lon(x0 + x):.2f}° {lat(y0 + y):.2f}°  px {c[i + 1]}  путь {int(path.sum())}')
# ручные устья: Лесбос (залив Каллони — на юго-запад, залив Гера — на юго-восток)
MAN = [((1988, 1258), (1985, 1271)), ((2035, 1262), (2045, 1273))]
im = Image.new('L', (W, H), 0); dr = ImageDraw.Draw(im)
for a, b in MAN: dr.line([a, b], fill=1, width=int(2 * HW))
cut |= np.asarray(im) > 0
cut &= ~N | (nd.distance_transform_edt(N) <= 2)   # вглубь суши эталона не режем: наш берег сдвинут к нему на 1–2 px
# проход 2 — по нашей маске после прорезей: эталон местами сдвинут, и зазор остаётся 2–3 px (Корфу, Гидра, Порос, Далмация) —
#   на нарисованной карте он пропадает. Между любыми двумя кусками суши (≥ 12 px) в зоне зазор — не меньше ~6 px (3 px на карте пропадает)
L2 = L & ~cut; lab2, _ = nd.label(L2); sz2 = np.bincount(lab2.ravel()); big2 = sz2[1:].argmax() + 1; p2 = 0
for i, o in enumerate(nd.find_objects(lab2)):
    if i + 1 == big2 or sz2[i + 1] < 12: continue
    y0, y1, x0, x1 = max(0, o[0].start - 12), min(H, o[0].stop + 12), max(0, o[1].start - 12), min(W, o[1].stop + 12)
    if not zone((x0 + x1) // 2, (y0 + y1) // 2): continue
    lw = lab2[y0:y1, x0:x1]; A = lw == i + 1; B = (lw > 0) & ~A
    if not B.any(): continue
    dA = nd.distance_transform_edt(~A); dB = nd.distance_transform_edt(~B)
    mid = (np.abs(dA - dB) <= 1) & (dA + dB <= 7)   # срединная линия зазоров ≤ 6 px
    band = nd.distance_transform_edt(~mid) <= 3 if mid.any() else mid   # полоса 6 px вокруг неё
    if (band & L2[y0:y1, x0:x1]).any(): cut[y0:y1, x0:x1] |= band; p2 += 1
print('проход 2: сужений', p2)
# обрезки: клочки суши (< 15 px), отрезанные прорезью от берега, — тоже вода (иначе на карте — «пятна» в проливе)
nl, _ = nd.label(L & ~cut); ns = np.bincount(nl.ravel()); ol, _ = nd.label(L); os_ = np.bincount(ol.ravel())
small = (nl > 0) & (ns[nl] < 15) & (os_[ol] >= 15)
cut |= small
print('клочков у прорезей', int(nd.label(small)[1]))
# клочки после всех прорезей (< 60 px у прорези): не островок эталона (< 60 % на суше эталона) или < 20 px — вода (иначе на карте — чёрные точки обводки)
nl, _ = nd.label(L & ~cut); ns = np.bincount(nl.ravel()); Nd = nd.binary_dilation(N)
for i in np.unique(nl[(nl > 0) & (ns[nl] < 60) & nd.binary_dilation(cut, iterations=2)]):
    if i and (ns[i] < 20 or Nd[nl == i].mean() < 0.6): cut |= nl == i
# X1: исключения — перешеек Афона (в эталоне прорезан Ксерксов канал: полуостров становился островом) и западный берег Ситонии
for x0_, x1_, y0_, y1_ in ((1668, 1712, 1080, 1112), (1656, 1676, 1120, 1140)): cut[y0_:y1_ + 1, x0_:x1_ + 1] = False
yx = np.argwhere(cut).astype(np.int16)   # mkriverland берёт из них только сушу
np.savez_compressed(SP + 'umap/channels.npz', yx=yx)
print('заливов', gulfs, 'итого px полос', len(yx), 'из них суша сейчас', int((cut & L).sum()))
