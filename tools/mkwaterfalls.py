# AE: водопады — уникальные куски рельефа у рек (после mkterrain_sprites.py; повторный запуск безопасен).
# Правило (AE2): в радиусе ~15 px карты от точки найти место, где нарисованная река (../rivers.json) касается горы (спрайты massif_/sum_/
#   lego_summit); водопад заменяет эту гору, его сток — на реке. Реки рядом нет или касания нет — не ставить (запись в отчёт).
#   Река уходит вверх по экрану — не ставить. Сток куска уходит не в ту сторону, что река, — зеркально.
# Вид (AE3): ширина 20 px (Крка 28, Эдесса 26); подкраска под тон земли — как у уникальных гор (tintCanvas в игре); белое в воде ×0,87.
# Особые места: Эдесса — по городу (терраса под значком, струи на 10–15 px южнее), Крка — на реке среди равнины, рядом 3 холма.
# Входы: ../terrain_sprites.json, ../rivers.json, umap/tclass.npy, куски водопадов (каталог в аргументе, по умолчанию terrain_art/waterfalls)
# Маски воды (AH1): <каталог>/masks/<кусок>_wmask.png — того же размера, что кусок (R струя, G чаша/ручей, B пена)
# Выходы: ../waterfalls.webp (атлас кусков, 8 точек на px карты), ../waterfalls_mask.webp (маски той же раскладкой; A — разрыв границы), ../terrain_sprites.json (sets wf_*, landmarks с wf: 1, убранные горы — wfRemoved)
# Запуск: python3 -I mkwaterfalls.py [каталог с wf_*.png]
import os, sys, json
import numpy as np
from PIL import Image
SP = os.path.dirname(os.path.abspath(__file__)) + '/'
OUT = SP + '..'
SRC = sys.argv[1] if len(sys.argv) > 1 else SP + 'terrain_art/waterfalls'
K = 8   # точек атласа на px карты
# AF/19: проходимость (mknav.py берёт «подошву» набора): Эдесса, Афка, Баниас — кусок вместо горы, подошва как у горы (непроходимо, обход);
#   Крка и Манавгат — непроходим только уступ (узкая полоса по низу каскада): сверху, по террасам, зайти можно, снизу на уступ — нет
FOOT = {'edessa': [0.34, 0.1, 0], 'krka': [0.32, 0.05, 0], 'afka': [0.4, 0.13, 0], 'banias': [0.4, 0.13, 0], 'tortum': [0.4, 0.13, 0], 'manavgat': [0.32, 0.05, 0], 'jajce': [0.32, 0.05, 0], 'plitvice': [0.32, 0.05, 0], 'kursunlu': [0.32, 0.05, 0], 'hierapolis': [0.32, 0.05, 0], 'daphne': [0.4, 0.13, 0], 'gorgopotamos': [0.4, 0.13, 0], 'martvili': [0.4, 0.13, 0]}
PLACES = [   # ключ, имя, точка, кусок, ширина, куда течёт сток в куске (−1 влево, +1 вправо), справка
    ('edessa', 'Водопады Эдессы', (1432, 1029), 'wf_edessa_plateau', 26, -1, 'Город на уступе плато: вода реки Эдессы срывается вниз несколькими струями.'),
    ('krka', 'Водопады Крки', (610, 623), 'wf_krka', 28, -1, 'Травертиновые ступени реки Крки у Скрадина.'),
    ('afka', 'Афка', (3306, 1939), 'wf_afka', 20, 1, 'Грот в горах Ливана, где начинается река Адонис (Нахр-Ибрахим).'),
    ('banias', 'Баниас', (3279, 2050), 'wf_dry_1', 20, -1, 'Исток Иордана у подножия Ермона; древний Панеас.'),
    ('tortum', 'Тортумский водопад', (4087, 1047), 'wf_green_2', 20, -1, 'Водопад на реке Тортум в горах Тао.'),
    ('manavgat', 'Манавгат', (2704, 1569), 'wf_dry_3', 20, -1, 'Каскады реки Манавгат на юге Анатолии.'),
    ('hierapolis', 'Травертины Иераполя', (2370, 1408), 'wf_krka', 22, -1, 'Белые известковые уступы у Иераполя (Памуккале), где горячие источники стекают к Ликосу.'),
    ('daphne', 'Дафна', (3333, 1660), 'wf_afka', 20, 1, 'Источники и каскады пригорода Антиохии — священная роща Аполлона.'),
    ('gorgopotamos', 'Горгопотам', (1454, 1305), 'wf_dry_1', 20, -1, 'Горная река с порогами на склоне Эты, близ Неопатр.'),
    ('jajce', 'Водопад Плевы', (787, 551), 'wf_krka', 22, -1, 'Плева падает в Врбас под стенами Яйце — крепости боснийских королей.'),
    ('plitvice', 'Плитвицкие озёра', (561, 478), 'wf_krka', 22, -1, 'Ступени озёр и каскадов в горах Лики, исток Кораны.'),
    ('kursunlu', 'Куршунлу', (2623, 1546), 'wf_dry_1', 20, -1, 'Каскад на притоке Аксу близ Атталии.'),
    ('martvili', 'Мартвили', (4195, 805), 'wf_afka', 20, 1, 'Каньон Абаши у монастыря Чкондиди в Мегрелии.'),
]
R_SEARCH, R_MAX = 15, 25
# Притоки, дорисованные под водопад (реки на карте нет или она течёт вверх по экрану): начало ручья → ближайшая точка реки у цели;
#   водопад — у начала ('a', каскад под горой) или у впадения ('b', падение в большую реку). Куршунлу — на реке среди равнины, как Крка (без холмов).
FEED = {'jajce': ((762, 546), (795, 553), 'b', 'Плева'), 'plitvice': ((563, 483), (606, 490), 'a', 'Корана')}
PLAIN = ('krka', 'kursunlu')
MTN = ('massif_', 'sum_', 'lego_summit')
J = json.load(open(OUT + '/terrain_sprites.json'))
# повторный запуск: вернуть убранное прежде, снять прежние водопады
items, dk = J['items'], J.get('dk', '')
bf = [False] * len(items)   # «band» (номера спрайтов в полосе за краем) — флагом на спрайт, сдвигается вместе с items и dk
for i in J.get('band', []):
    if i < len(bf): bf[i] = True
for i, it, c, *b_ in sorted(J.get('wfRemoved', []), key=lambda t: t[0]):
    items.insert(i, it); dk = dk[:i] + c + dk[i:]; bf.insert(i, bool(b_ and b_[0]))
for it in J.get('wfAdded', []):
    if it in items: i = items.index(it); items.pop(i); dk = dk[:i] + dk[i + 1:]; bf.pop(i)
J['landmarks'] = [l for l in J['landmarks'] if not l.get('wf')]
J['sets'] = {k: v for k, v in J['sets'].items() if not k.startswith('wf_')}
RJ = json.load(open(OUT + '/rivers.json')); RJ['edges'] = [e for e in RJ['edges'] if not e.get('wf')]; E = RJ['edges']   # повторный запуск: снять прежний ручей
ENDS = {(round(e['p'][-2], 1), round(e['p'][-1], 1)) for e in E}
TC = np.load(SP + 'umap/tclass.npy')
from scipy import ndimage as nd
_B = np.asarray(Image.open(OUT + '/ids.png').convert('RGB'))[..., 2]; MASK = nd.binary_dilation(_B > 200, iterations=2)   # горы/хребты карты (синий > 200), +2 px

def river_pts():   # точки рек через ~1 px: (x, y, ребро, параметр по ребру)
    out = []
    for ei, e in enumerate(E):
        p = np.array(e['p'], float).reshape(-1, 2)
        for i in range(len(p) - 1):
            n = max(1, int(np.ceil(np.hypot(*(p[i + 1] - p[i])))))
            for t in range(n): q = p[i] + (p[i + 1] - p[i]) * t / n; out.append((q[0], q[1], ei, i + t / n))
    return np.array(out)
RP = river_pts()
def downstream(ei, s, L=12.0):   # направление реки вниз по течению от точки (ребро ei, параметр s) на L px
    p = np.array(E[ei]['p'], float).reshape(-1, 2); i = int(s); q0 = p[i] + (p[min(i + 1, len(p) - 1)] - p[i]) * (s - i)
    pts = [q0] + [p[j] for j in range(i + 1, len(p))]
    if len(pts) < 3:   # продолжение — следующее ребро из конца этого
        end = (round(p[-1][0], 1), round(p[-1][1], 1)); nx = next((f for f in E if (round(f['p'][0], 1), round(f['p'][1], 1)) == end), None)
        if nx: pts += [np.array(nx['p'][k:k + 2], float) for k in range(2, len(nx['p']), 2)]
    acc, last = 0.0, q0
    for q in pts[1:]:
        acc += np.hypot(*(q - last)); last = q
        if acc >= L: break
    v = last - q0; return v / (np.hypot(*v) + 1e-9)

def sprite(name, w, flip):   # кусок: зеркало, приглушить белое в воде, масштаб; сток (доля ширины и высоты)
    im = Image.open(f'{SRC}/{name}.png').convert('RGBA')
    mp = f'{SRC}/masks/{name}_wmask.png'; mk = Image.open(mp).convert('RGB') if os.path.exists(mp) else None   # AH1: маска воды R струя, G чаша/ручей, B пена
    if mk is not None and mk.size != im.size: mk = mk.resize(im.size, Image.NEAREST)
    if flip: im = im.transpose(Image.FLIP_LEFT_RIGHT); mk = mk.transpose(Image.FLIP_LEFT_RIGHT) if mk is not None else None
    bb = im.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox(); im = im.crop(bb); mk = mk.crop(bb) if mk is not None else None
    a = np.asarray(im).astype(np.float32); rgb = a[..., :3] / 255; al = a[..., 3] / 255
    lum = rgb @ np.array([0.3, 0.59, 0.11]); mx, mn = rgb.max(-1), rgb.min(-1); sat = (mx - mn) / (mx + 1e-4)
    water = (lum > 0.6) & (sat < 0.28) & (rgb[..., 2] >= rgb[..., 0] - 0.03) & (al > 0.5)
    wk = np.clip((lum - 0.6) / 0.2, 0, 1) * water
    a[..., :3] *= (1 - 0.13 * wk)[..., None]   # белое в воде — на 13 % темнее
    ys, xs = np.nonzero(water); h_ = a.shape[0]
    if len(ys):
        lo = ys >= np.percentile(ys, 90); ex, ey = xs[lo].mean() / a.shape[1], np.percentile(ys[lo], 70) / h_
    else: ex, ey = 0.5, 0.9
    out = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA')
    W_ = int(round(w * K)); sz = (W_, int(round(out.height * W_ / out.width))); out = out.resize(sz, Image.LANCZOS)
    if mk is not None:   # маска тем же кадром и масштабом; A — разрыв границы по воде (струя, ручей, пена; +~1 px карты, мягкий край)
        m = np.asarray(mk.resize(sz, Image.BILINEAR)).astype(np.float32)
        g = nd.grey_dilation(m.max(-1), size=(17, 17)); g = nd.gaussian_filter(g, 2.5)   # вода (струя, ручей, пена) +~1 px карты
        mk = Image.fromarray(np.dstack([m, g]).clip(0, 255).astype(np.uint8), 'RGBA')
    else: mk = Image.new('RGBA', sz, (0, 0, 0, 0))
    return out, mk, float(ex), float(ey)

def tone_near(x, y, pref=MTN):
    c = [(np.hypot(it[2] - x, it[3] - y), it) for it in items if it[0].startswith(pref)] or [(np.hypot(it[2] - x, it[3] - y), it) for it in items]
    it = min(c, key=lambda t: t[0])[1]; return (it[6] if len(it) > 6 and it[6] is not None else -1) & 15

rep, sheet, removed, added = [], [], [], []
for key, nm, (px, py), spr, w, sdir, info in PLACES:
    near = RP[np.hypot(RP[:, 0] - px, RP[:, 1] - py) <= R_MAX]
    mt = [(i, it) for i, it in enumerate(items) if it[0].startswith(MTN) and np.hypot(it[2] - px, it[3] - py) <= R_MAX + 25]
    foot, rem, how, vdir = None, None, '', None
    if key == 'edessa':   # по городу: терраса под значком, струи южнее; сток — к реке на востоке
        RE = RP[RP[:, 0] > px]; rd = RE[np.argmin(np.hypot(RE[:, 0] - px, RE[:, 1] - py))]; v = np.array([rd[0] - px, max(0.0, rd[1] - py)]); vdir = v / np.hypot(*v)   # ТЗ: вода — к реке на востоке
        foot = (px, py + 13); STREAM = (rd[0], rd[1]); how = f'по городу (+13 px к югу); ближайшая нарисованная река — {np.hypot(rd[0]-px, rd[1]-py):.0f} px к {"востоку" if v[0] > 0 else "западу"}'
        m2 = [(np.hypot(it[2] - foot[0], it[3] - foot[1]), i) for i, it in mt]; rem = min(m2)[1] if m2 and min(m2)[0] < 14 else None
    elif key in FEED:   # дорисованный приток
        (ax, ay), (tx, ty), at, rn = FEED[key]; RJ_ = RP[np.argmin(np.hypot(RP[:, 0] - tx, RP[:, 1] - ty))]; a_ = np.array([ax, ay], float); b_ = RJ_[:2].astype(float)
        L_ = np.hypot(*(b_ - a_)); t_ = (b_ - a_) / L_; nr = np.array([-t_[1], t_[0]]); nr = nr if nr[1] > 0 else -nr; pts = []; n_ = max(4, int(L_ / 1.5))
        for i_ in range(n_ + 1):
            u = i_ / n_; q_ = a_ + (b_ - a_) * u + nr * np.sin(np.pi * u) * (L_ * 0.07 + 1.0 * np.sin(u * np.pi * 3 + ax))
            pts += [round(float(q_[0]), 1), round(float(q_[1]), 1)]
        RJ['edges'].append({'o': 1, 'b': 0, 'w': 0.85, 'wf': 1, 'p': pts}); vdir = t_
        foot = (float(b_[0] - t_[0] * 4), float(b_[1] - t_[1] * 4)) if at == 'b' else (float(a_[0] + t_[0] * 6), float(a_[1] + t_[1] * 6))
        how = f'дорисован приток «{rn}» ({L_:.0f} px) к реке, водопад {"у впадения" if at == "b" else "у истока"}'
        m2 = [(np.hypot(it[2] - foot[0], it[3] - foot[1]), i) for i, it in mt]; rem = min(m2)[1] if m2 and min(m2)[0] < 10 else None
    elif key in PLAIN:   # равнина: на реке, ближайшая к точке
        if len(near):
            j_ = np.argmin(np.hypot(near[:, 0] - px, near[:, 1] - py)); r_ = near[j_]; foot = (r_[0], r_[1]); vdir = downstream(int(r_[2]), r_[3]); how = 'на реке (равнина' + (', + 3 холма)' if key == 'krka' else ')')
    else:
        best = None
        for R_ in (R_SEARCH, R_MAX):
            cand = near[np.hypot(near[:, 0] - px, near[:, 1] - py) <= R_]
            for r_ in cand:   # касание: точка реки у подножия спрайта горы (|dx| ≤ 0,45 w, от 0,3 w выше подошвы до 4 px ниже) или у горы карты
                inm = bool(MASK[int(r_[1]), int(r_[0])])
                for i, it in mt:
                    dx, dy = r_[0] - it[2], r_[1] - it[3]; d = np.hypot(dx, dy)
                    if (abs(dx) <= 0.45 * it[4] and -0.3 * it[4] <= dy <= 4) or (inm and d <= 0.6 * it[4] + 6):
                        sc = np.hypot(r_[0] - px, r_[1] - py) + d * 0.3
                        if best is None or sc < best[0]: best = (sc, r_, i, d)
            if best: break
        if best:
            _, r_, rem, d = best; foot = (r_[0], r_[1]); vdir = downstream(int(r_[2]), r_[3])
            how = f'река касается горы {items[rem][0]} ({d:.1f} px от её подошвы), {np.hypot(r_[0]-px, r_[1]-py):.1f} px от точки' + (' — дальше 15 px' if np.hypot(r_[0]-px, r_[1]-py) > R_SEARCH else '')
    if foot is None:
        rep.append((nm, 'не поставлен', f'нет касания реки и горы в {R_MAX} px (рек рядом: {len(near)} точек, гор: {len(mt)})')); continue
    if vdir[1] < 0 and abs(vdir[1]) > abs(vdir[0]):
        rep.append((nm, 'не поставлен', f'река уходит вверх по экрану (направление {vdir[0]:+.2f}, {vdir[1]:+.2f}); {how}')); continue
    flip = (np.sign(vdir[0]) or sdir) != sdir
    im, mk, ex, ey = sprite(spr, w, flip)
    h = im.height / K; x0 = foot[0] - ex * w; mx_, my_ = x0 + w / 2, foot[1]
    tone = items[rem][6] & 15 if rem is not None and len(items[rem]) > 6 and items[rem][6] is not None else tone_near(*foot)
    if rem is not None: removed.append(rem)
    # деревья и мелочь под куском — убрать (кусок рисуется поверх, но верхушки торчали бы)
    for i, it in enumerate(items):
        if i in removed: continue
        if it[0].startswith(('tree_', 'lego_rock')) and x0 + w * 0.1 < it[2] < x0 + w * 0.9 and foot[1] - h * ey * 0.9 < it[3] < foot[1] + h * (1 - ey) * 0.6: removed.append(i)
    sheet.append((key, im, ey, flip, mk))
    tcl = TC[int(foot[1]) - 6:int(foot[1]) + 1, int(x0):int(x0 + w)]; imp = float(((tcl & 12) > 0).mean())
    J['landmarks'].append({'set': 'wf_' + key, 'name': nm, 'x': round(float(mx_), 1), 'y': round(float(my_), 1), 'w': float(w), 'anchor': round(ey, 3), 'info': info, 'obj': None, 'tone': int(tone), 'wf': 1, 'flip': int(flip)})
    if key == 'krka':   # 3 холма вокруг: подножие справа и слева, третий позади
        hl = next(it for it in items if it[0] == 'lego_hill')   # (только Крка)
        for hx, hy, s in ((foot[0] - 0.6 * w, foot[1] - 3, 1.0), (foot[0] + 0.6 * w, foot[1] - 2, 1.1), (foot[0] + 0.15 * w, foot[1] - h * ey * 0.85, 0.9)):
            added.append(['lego_hill', hl[1], round(float(hx), 1), round(float(hy), 1), round(14.0 * s, 1), hl[5], int(tone)])
    rep.append((nm, 'поставлен', f'{how}; сток {"зеркально" if flip else "как в куске"} (река {vdir[0]:+.2f}, {vdir[1]:+.2f}); ширина {w} px; тон {tone}; заменено гор: {1 if rem is not None and items[rem][0].startswith(MTN) else 0}; под стоком непроходимо/горы: {imp:.0%}'))
# ручей Эдессы (ответ автора: «как лучше для ручья»): от чаши под водопадом — к реке на востоке, плавной дугой с лёгкими изгибами (только рисунок;
#   на проходимость не влияет — mknav берёт реки из графа umap/rivgraph.npy)
ed = next((l for l in J['landmarks'] if l['set'] == 'wf_edessa'), None)
if ed is not None and 'STREAM' in globals():
    a = np.array([ed['x'] + 2.0, ed['y'] + 1.5]); b = np.array(STREAM, float); L = np.hypot(*(b - a)); t_ = (b - a) / L; nrm = np.array([-t_[1], t_[0]])
    if nrm[1] < 0: nrm = -nrm   # дуга провисает к югу (вниз по склону)
    pts = []
    for i in range(int(L / 2) + 1):
        u = i / int(L / 2); q = a + (b - a) * u + nrm * (np.sin(np.pi * u) * L * 0.12 + np.sin(u * np.pi * 5) * 1.2 * np.sin(np.pi * u))
        pts += [round(float(q[0]), 1), round(float(q[1]), 1)]
    RJ['edges'].append({'o': 1, 'b': 0, 'w': 0.75, 'wf': 1, 'p': pts}); rep.append(('Ручей Эдессы', 'проведён', f'{L:.0f} px к реке на востоке, {len(pts) // 2} точек'))
# горные ручьи (просьба автора «пару горных ручьёв»): к истоку реки — от ближайшей горы выше по течению (18–36 px; начало — под горой), извилисто, тоньше рек
BROOKS = [(1528, 674, 'Родопы'), (1408, 1422, 'Пелопоннес'), (2464, 1344, 'Анатолия')]
MT_ = [it for it in items if it[0].startswith(('massif_', 'sum_'))]; MXY = np.array([[it[2], it[3]] for it in MT_])
for bx, by, nm in BROOKS:
    e = min((e for e in E if not e.get('wf')), key=lambda e: np.hypot(e['p'][0] - bx, e['p'][1] - by)); h0 = np.array(e['p'][:2], float)
    up = h0 - np.array(e['p'][2:4], float); up /= np.hypot(*up) + 1e-9
    d = np.hypot(*(MXY - h0).T); cs = ((MXY - h0) @ up) / np.maximum(d, 1); ok = (d > 18) & (d < 36) & (cs > 0.5)
    if not ok.any(): rep.append((f'Ручей ({nm})', 'не проведён', 'нет горы выше истока')); continue
    j = int(np.argmin(np.where(ok, d, 1e9))); a = MXY[j] + (h0 - MXY[j]) / d[j] * 2.0; b = h0; L = np.hypot(*(b - a)); t_ = (b - a) / L; nr = np.array([-t_[1], t_[0]])
    pts = []; n = max(4, int(L / 1.5))
    for i in range(n + 1):
        u = i / n; q = a + (b - a) * u + nr * np.sin(np.pi * u) * (L * 0.08 + 1.3 * np.sin(u * np.pi * 4 + bx))
        pts += [round(float(q[0]), 1), round(float(q[1]), 1)]
    RJ['edges'].append({'o': 1, 'b': 0, 'w': 0.75, 'wf': 1, 'p': pts}); rep.append((f'Ручей ({nm})', 'проведён', f'{L:.0f} px от горы {MT_[j][0]} к истоку ({h0[0]:.0f}, {h0[1]:.0f})'))
if True:
    json.dump(RJ, open(OUT + '/rivers.json', 'w'), ensure_ascii=False, separators=(',', ':'))
# атлас
Wa = max(t[1].width for t in sheet) if sheet else 1; Ha = sum(t[1].height + 2 for t in sheet) if sheet else 1
AT = Image.new('RGBA', (Wa, Ha), (0, 0, 0, 0)); AM = Image.new('RGBA', (Wa, Ha), (0, 0, 0, 0)); y = 0
for key, im, ey, flip, mk in sheet:
    AT.paste(im, (0, y)); AM.paste(mk, (0, y)); J['sets']['wf_' + key] = {'anchor': round(ey, 3), 'r': [[0, y, im.width, im.height]], 'kind': 'landmark', 'src': 'wf', 'tint': [0.15, 0.6], 'foot': FOOT[key]}; y += im.height + 2
AT.save(OUT + '/waterfalls.webp', lossless=True, quality=100, method=6); J['wf'] = 'waterfalls.webp'
AM.save(OUT + '/waterfalls_mask.webp', lossless=True, quality=100, method=6); J['wfm'] = 'waterfalls_mask.webp'   # та же раскладка, что у атласа
# убрать горы и деревья (с dk); добавить холмы
removed = sorted(set(removed)); J['wfRemoved'] = [[i, items[i], dk[i] if i < len(dk) else '0', int(bf[i])] for i in removed]
for i in reversed(removed): items.pop(i); dk = dk[:i] + dk[i + 1:]; bf.pop(i)
for n_ in added:
    i = len(items); items.append(n_); dk = dk[:i] + '0' + dk[i:]; bf.append(False)
J['wfAdded'] = added; J['items'], J['dk'] = items, dk; J['band'] = [i for i, b in enumerate(bf) if b]
json.dump(J, open(OUT + '/terrain_sprites.json', 'w'), ensure_ascii=False, separators=(',', ':'))
for r in rep: print(' | '.join(r))
print('атлас', AT.size, os.path.getsize(OUT + '/waterfalls.webp'), 'байт; убрано спрайтов', len(removed), '; холмов', len(added))
