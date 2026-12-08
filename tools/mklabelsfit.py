# W2: подписи «внутри границ» — держав (по начальным владельцам) и провинций (177 игровых регионов).
#   Алгоритм — fit_label из curvelabels.py (прототип): главная часть фигуры (самый большой связный кусок суши);
#   варианты линии — сглаженная ось фигуры (самый длинный путь по скелету; уклон по всей длине < 40°) и прямые хорды
#   через 5 самых широких мест под углами −35…+35° с шагом 5°. Для каждого варианта — самый крупный шрифт, при котором
#   все буквы целиком внутри фигуры; текст занимает ~85 % длины линии, разрядка ≤ 0,6 высоты буквы (провинции — 0,5).
#   Берётся вариант с самым крупным шрифтом; читается всегда слева направо.
#   Изменения против прототипа: высота — дробная (ширины букв — из шрифта 100 px с масштабом), нижний предел — 3 px карты;
#   державы считаются на сетке 2 px (как в игре при пересчёте), провинции — в полном разрешении;
#   у державы, чьё полное название не влезает, пробуем краткое (FACTIONS.short).
# Пределы высоты (px карты): державы ≤ 30, провинции ≤ 9, меньше 3 — подписи нет.
# X2: форма свободнее — по оси фигуры (волной, уклон до 75°) или по хорде от −90° (вертикально, снизу вверх) до +60°;
#     наклон круче 35° — со штрафом (до 25 % при 90°): крутая надпись выигрывает, только если буквы заметно крупнее (малые державы).
# Выход: umap/labels_fit.json {st: {держава: {t, h, g: [[буква, x, y, угол°], …], sig}}, pv: {индекс региона: {…}}};
#   sig держав — «число земель:сумма (k+1)(k+7)» — игра сверяет с текущими владениями и пересчитывает только изменившиеся.
# Запуск: node dumpowners.js && python3 -I mklabelsfit.py ..   (после mkriverland.py / ids.png; build.py кладёт в MAPINFO.lfit)
import os, sys, json, re
import numpy as np
from PIL import Image, ImageFont
from scipy import ndimage as nd
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import shortest_path
from skimage.morphology import skeletonize
Image.MAX_IMAGE_PIXELS = None
SP = os.path.dirname(os.path.abspath(__file__)) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else SP + '..'
P = json.load(open(SP + 'mapinfo3.json'))['provs']
O = json.load(open(SP + 'umap/owners0.json'))
I = np.asarray(Image.open(OUT + '/ids.png').convert('RGB')).astype(np.int32); PID = ((I[..., 0] << 8) | I[..., 1]) - 1
land = np.load(SP + 'umap/masks.npz')['land']; PID[~land] = -1
FD = '/usr/share/fonts/truetype/dejavu/'
FB, FR = FD + 'DejaVuSerif-Bold.ttf', FD + 'DejaVuSerif.ttf'
_adv = {}
def adv(font, c):   # ширина буквы при высоте 1
    k = (font, c)
    if k not in _adv: _adv[k] = ImageFont.truetype(font, 100).getlength(c) / 100
    return _adv[k]
def axis_path(m):
    m = nd.binary_opening(m, iterations=1) if m.sum() > 200 else m
    lab, n = nd.label(m)
    if n == 0: return None
    m = lab == 1 + np.argmax(nd.sum(m, lab, range(1, n + 1)))
    dt = nd.distance_transform_edt(np.pad(m, 1))[1:-1, 1:-1]
    sk = skeletonize(nd.binary_closing(m, iterations=2) & m)
    ys, xs = np.nonzero(sk)
    if len(ys) < 3: return None
    idx = -np.ones(m.shape, int); idx[ys, xs] = np.arange(len(ys))
    rows, cols, w = [], [], []
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if dy == dx == 0: continue
            y2, x2 = ys + dy, xs + dx; ok = (y2 >= 0) & (x2 >= 0) & (y2 < m.shape[0]) & (x2 < m.shape[1])
            j = np.full(len(ys), -1); j[ok] = idx[y2[ok], x2[ok]]; ok &= j >= 0
            rows += list(np.nonzero(ok)[0]); cols += list(j[ok]); w += [np.hypot(dy, dx)] * int(ok.sum())
    G = coo_matrix((w, (rows, cols)), shape=(len(ys),) * 2).tocsr()
    d0 = shortest_path(G, indices=[int(np.argmax(dt[ys, xs]))])
    a = int(np.nanargmax(np.where(np.isinf(d0[0]), -1, d0[0])))
    da, pr = shortest_path(G, indices=[a], return_predecessors=True)
    b = int(np.nanargmax(np.where(np.isinf(da[0]), -1, da[0])))
    path = [b]
    while path[-1] != a and pr[0][path[-1]] >= 0: path.append(pr[0][path[-1]])
    pts = np.array([[xs[i], ys[i]] for i in path], float)
    d = pts[-1] - pts[0]
    if abs(d[0]) < 0.5 * abs(d[1]): pts = pts if d[1] < 0 else pts[::-1]   # X2: почти вертикальная — снизу вверх
    elif pts[0, 0] > pts[-1, 0]: pts = pts[::-1]                            # иначе — слева направо
    return pts
def smooth(pts, s):
    if len(pts) < 5: return pts
    return np.c_[nd.gaussian_filter1d(pts[:, 0], s, mode='nearest'), nd.gaussian_filter1d(pts[:, 1], s, mode='nearest')]
def inside(mask, px, py):
    return 0 <= int(py) < mask.shape[0] and 0 <= int(px) < mask.shape[1] and mask[int(py), int(px)]
def lay(pts, seg, text, av, h, gap, mask):   # буквы по линии с центровкой; None — если какая-то вылезает из фигуры
    total = av.sum() + gap * (len(text) - 1); s = (seg[-1] - total) / 2; glyphs = []
    if s < 0: return None
    for c, a_ in zip(text, av):
        sc = s + a_ / 2; x = np.interp(sc, seg, pts[:, 0]); y = np.interp(sc, seg, pts[:, 1])
        i = int(np.clip(np.searchsorted(seg, sc), 1, len(seg) - 1)); t = pts[i] - pts[i - 1]; ang = float(np.degrees(np.arctan2(t[1], t[0])))
        ca, sa = np.cos(np.radians(ang)), np.sin(np.radians(ang))
        if c != ' ':
            for u in (-a_ / 2, 0, a_ / 2):
                for v in (-h * 0.42, 0, h * 0.42):
                    if not inside(mask, x + u * ca - v * sa, y + u * sa + v * ca): return None
        glyphs.append((c, x, y, ang)); s += a_ + gap
    return glyphs
def offset(pts, d):   # линия, сдвинутая на d по нормали (d < 0 — «над» текстом)
    t = np.gradient(pts, axis=0); t /= np.maximum(np.hypot(t[:, 0], t[:, 1]), 1e-9)[:, None]
    return pts + d * np.c_[-t[:, 1], t[:, 0]]
def fit_on(pts, mask, text, font, hmax, hmin, fill_frac, sp_max):
    lines = text if isinstance(text, tuple) else (text,)   # Y4: кортеж из двух частей — подпись в две строки
    seg = np.r_[0, np.cumsum(np.hypot(*np.diff(pts, axis=0).T))]; Lp = seg[-1]
    if Lp < 6 or hmax < hmin: return None
    a1 = [np.array([adv(font, c) for c in t]) for t in lines]
    for h in np.geomspace(hmax, hmin, 22):
        av = [a * h for a in a1]; span = Lp * fill_frac
        if max(a.sum() for a in av) > span: continue
        gap = min(min((span - a.sum()) / max(len(t) - 1, 1) for a, t in zip(av, lines)), h * sp_max)   # разрядка — одна на обе строки
        glyphs = []; lead = h * 1.12
        for j, (t, a) in enumerate(zip(lines, av)):
            pp = pts if len(lines) == 1 else offset(pts, (j - 0.5) * lead)
            sg = np.r_[0, np.cumsum(np.hypot(*np.diff(pp, axis=0).T))]
            g = lay(pp, sg, t, a, h, gap, mask)
            if g is None: glyphs = None; break
            glyphs += g
        if glyphs: return dict(h=float(h), glyphs=glyphs, n1=len(lines[0]) if len(lines) > 1 else 0, total=max(a.sum() for a in av) + gap * (max(len(t) for t in lines) - 1))
    return None
def chord(mask, x, y, ang):
    ca, sa = np.cos(ang), np.sin(ang); ts = []
    for sgn in (-1, 1):
        t = 0
        while inside(mask, x + sgn * t * ca, y + sgn * t * sa): t += 1
        ts.append(t)
    a, b = ts
    return np.array([[x - a * ca, y - a * sa], [x + b * ca, y + b * sa]]) if a + b > 4 else None
ANG0, ANG1 = -90, 60   # X2: хорды — от вертикали «снизу вверх» до 60° вниз; круче 35° — со штрафом
def pen(a):   # штраф за наклон: до 35° нет, к 90° — 25 % (крутая надпись берётся, только если буквы заметно крупнее)
    a = abs(a); return 0.0 if a <= 35 else 0.25 * (a - 35) / 55
def fit_label(m, text, font, hmax, hmin, sp_max=0.6, fill_frac=0.85, max_tan=75):
    lab_, n_ = nd.label(m)
    if n_ == 0: return None
    m = lab_ == 1 + np.argmax(nd.sum(m, lab_, range(1, n_ + 1)))   # главная часть (без островов)
    dt = nd.distance_transform_edt(np.pad(m, 1))[1:-1, 1:-1]
    cands = []
    pts = axis_path(m)
    if pts is not None and len(pts) > 4:
        pts = smooth(pts, max(3, len(pts) / 10))
        tg = np.degrees(np.arctan2(*np.diff(pts, axis=0).T[::-1]))
        if np.all(np.abs(tg) < max_tan) and np.all(tg > -90.5) and np.all(tg < 60.5): cands.append((pts, pen(np.percentile(np.abs(tg), 90))))   # волной; штраф — по крутым местам
    seeds = []
    for i in np.argsort(dt.ravel())[::-1][:4000]:
        y, x = divmod(int(i), dt.shape[1])
        if all((y - yy) ** 2 + (x - xx) ** 2 > (dt.max() * 0.8) ** 2 for yy, xx in seeds): seeds.append((y, x))
        if len(seeds) >= 5: break
    for y, x in seeds:
        for ad in range(ANG0, ANG1 + 1, 5):
            c = chord(m, x + 0.5, y + 0.5, np.radians(ad))
            if c is not None: cands.append((np.linspace(c[0], c[1], 40), pen(ad)))
    best = None
    for c, p in cands:
        thick = np.percentile(nd.map_coordinates(dt, [c[:, 1], c[:, 0]], order=1), 20)
        r = fit_on(c, m, text, font, min(hmax, thick * (2.0 if isinstance(text, str) else 1.0)), hmin, fill_frac, sp_max)
        if r: r['sc'] = r['h'] * (1 - p)
        if r and (best is None or r['sc'] > best['sc'] * 1.03 or (r['sc'] >= best['sc'] * 0.97 and r['total'] > best['total'])): best = r
    return best
objs = nd.find_objects(PID + 1)
EXT = {'hungary': 110, 'templars': 34}   # Y3: держава, чья земля в зоне — обрывки: подпись может выходить за её границу на ничьё (за краем зоны или море) не дальше R px
def mask_of(lands, S, R=0):
    sl = [objs[k] for k in lands if k < len(objs) and objs[k] is not None]
    if not sl: return None, None
    y0 = max(0, min(s[0].start for s in sl) - R); y1 = min(PID.shape[0], max(s[0].stop for s in sl) + R)
    x0 = max(0, min(s[1].start for s in sl) - R); x1 = min(PID.shape[1], max(s[1].stop for s in sl) + R)
    y0 -= y0 % S; x0 -= x0 % S
    sub = PID[y0:y1, x0:x1][S // 2::S, S // 2::S]; m = np.isin(sub, lands)
    if R: m |= (sub < 0) & (nd.distance_transform_edt(~m) * S <= R)
    return m, (x0, y0)
def shrink(gl, n1, k):   # Y1: как lblShrink в игре — буквы к центру своей строки в k раз по дуге (у двустрочной — и строки друг к другу)
    L = [gl[:n1], gl[n1:]] if n1 else [gl]; out = []; mids = []
    for ln in L:
        P = np.array([[g[1], g[2]] for g in ln]); A = np.array([g[3] for g in ln]); s = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))] if len(ln) > 1 else np.zeros(1)
        sc = s[-1] / 2; at = lambda q: (np.interp(q, s, P[:, 0]), np.interp(q, s, P[:, 1]), np.interp(q, s, A))
        mids.append(at(sc)); out.append([(g[0],) + at(sc + (si - sc) * k) for g, si in zip(ln, s)])
    if len(L) > 1:
        mx = np.mean([m[0] for m in mids]); my = np.mean([m[1] for m in mids])
        out = [[(c, x + (mx - mids[j][0]) * (1 - k), y + (my - mids[j][1]) * (1 - k), a) for c, x, y, a in ln] for j, ln in enumerate(out)]
    return [g for ln in out for g in ln]
def shrink_ok(r, mask, font, kmin):   # Y1: при потолке экранного размера подпись сжимается к центру — проверяем, что и тогда целиком внутри
    for k in np.linspace(1, kmin, 8)[1:]:
        h = r['h'] * k
        for c, x, y, ang in shrink(r['glyphs'], r.get('n1', 0), k):
            if c == ' ': continue
            a_ = adv(font, c) * h; ca, sa = np.cos(np.radians(ang)), np.sin(np.radians(ang))
            for u in (-a_ / 2, 0, a_ / 2):
                for v in (-h * 0.42, 0, h * 0.42):
                    if not inside(mask, x + u * ca - v * sa, y + u * sa + v * ca): return False
    return True
def pack(r, text, S, o):
    return {'t': text, 'h': round(r['h'] * S, 2), 'g': [[c, round(o[0] + (x) * S, 1), round(o[1] + (y) * S, 1), round(a, 1)] for c, x, y, a in r['glyphs']], **({'n1': r['n1']} if r.get('n1') else {}), **({} if r.get('ok', True) else {'nc': 1})}
def sig(lands): return f'{len(lands)}:{sum((k + 1) * (k + 7) for k in lands)}'
SHORT = {}
for l in open(SP + 'src/2_data.js', encoding='utf8'):
    mm = re.match(r"\s*(\w+):\s*\{ name: '([^']*)', short: '([^']*)'", l)
    if mm: SHORT[mm.group(1)] = mm.group(3)
out = {'st': {}, 'pv': {}}
own = {}
for k, f in enumerate(O['prov']):
    if f and f not in ('free', 'rebel') and P[k] and P[k][0] >= 0: own.setdefault(f, []).append(k)
nbad = 0; S = 2; HST = 30   # X3: державы — до 30 px карты (было 22)
for f, lands in sorted(own.items()):
    m, o = mask_of(lands, S, EXT.get(f, 0))
    if m is None: continue
    best = None; rs = []
    for txt in [O['fn'][f]] + ([SHORT[f]] if f in SHORT and SHORT[f] != O['fn'][f] else []):
        r = fit_label(m, txt.upper(), FB, HST / S, 3 / S, sp_max=0.6, fill_frac=0.9)
        if r: rs.append((r, txt))
    if rs:   # X3: краткое название — если полное не влезло или мельче 11,5 px карты (Y3; было 8; Кипр с 11,9 px остаётся полным), а краткое даёт буквы в 1,5 раза крупнее
        r, txt = rs[0] if len(rs) == 1 or rs[0][0]['h'] * S >= 11.5 or rs[0][0]['h'] * 1.5 >= rs[1][0]['h'] else rs[1]
        r['ok'] = shrink_ok(r, m, FB, min(1, 30 / (r['h'] * S * 1.76))); nbad += not r['ok']
        best = pack(r, txt.upper(), S, o)
    if best: best['sig'] = sig(lands); out['st'][f] = best
    print('держава', f, best and best['t'], best and best['h'])
grp = {}; HPV = 10.5; n2 = 0   # Y4: провинции — до 10,5 px карты (было 9; +17 %)
for k, p in enumerate(P):
    if p and p[0] >= 0: grp.setdefault(p[0], []).append(k)
for g, lands in sorted(grp.items()):
    nm = O['rn'].get(str(g), '')
    if not nm: continue
    m, o = mask_of(lands, 1)
    if m is None: continue
    T = nm.upper(); r = fit_label(m, T, FR, HPV, 3, sp_max=0.25)
    w = T.split(' ')   # Y4: название из 2–3 слов (от 12 букв) — пробуем в две строки; берём, если буквы не мельче (−3 %) или заметно крупнее
    r2 = None
    for i in range(1, len(w)) if len(w) > 1 and len(T) >= 12 else []:
        q = fit_label(m, (' '.join(w[:i]), ' '.join(w[i:])), FR, HPV, 3, sp_max=0.25)
        if q and (r2 is None or q['h'] > r2['h']): r2 = q
    if r2 and (r is None or r2['h'] >= r['h'] * 0.97): r = r2; r['two'] = 1
    if r: r['ok'] = shrink_ok(r, m, FR, min(1, 18 / (r['h'] * 5.5))); nbad += not r['ok']; out['pv'][str(g)] = pack(r, T, 1, o); n2 += bool(r.get('two'))
print('держав', len(out['st']), 'из', len(own), '· провинций', len(out['pv']), 'из', len(grp), '· в две строки', n2, '· не проходят сжатие (без сдвига к центру)', nbad)
json.dump(out, open(SP + 'umap/labels_fit.json', 'w'), ensure_ascii=False, separators=(',', ':'))
