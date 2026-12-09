# Дальний вид из ближнего: рисуем всю карту на ближнем уровне (подложка hi_wc*c с фактурой, светотенью и подошвами, спрайты гор, холмов,
# перевалов, рощи, уникальные горы, модель Афона) по тем же terrain_sprites.json, landmarks.json и icons_t*.bin, затем:
#   ../hi_wc{VAR}/X_Y.jpg — плитки 2× дальнего уровня (вместо прежних со значками-треугольниками),
#   ../map_wc{VAR}.jpg    — вся карта 1× (уменьшение тех же плиток),
#   ../relief_wc{VAR}.png — маска нарисованного рельефа для политической карты (горы 255, леса 165, реки 180),
#   ../hi_wc{VAR}p/X_Y.jpg и ../map_pol{VAR}.jpg — W3: подложка политического режима: только светотень, снежные хребты,
#      уникальные горы, реки и модели; без деревьев, рощ, холмов, кочек, бурых гор и перевалов.
# Запуск после mkwater.py (NOICONS=1) и mkterrain_sprites.py: python3 -I mkbake.py ..   (VAR=2 — второй стиль)
import os, sys, json, struct
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
SP = os.path.dirname(os.path.abspath(__file__)) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else SP + '..'
VAR = os.environ.get('VAR', '')
K = 2                                    # масштаб плиток
m = np.load(SP + 'umap/masks.npz'); land = m['land']; H, W = land.shape
TSJ = json.load(open(OUT + '/terrain_sprites.json')); SETS = TSJ['sets']
ATL = Image.open(OUT + '/terrain_atlas.webp').convert('RGBA')
WFA = Image.open(OUT + '/' + json.load(open(OUT + '/terrain_sprites.json')).get('wf', 'waterfalls.webp')).convert('RGBA') if os.path.exists(OUT + '/waterfalls.webp') else ATL   # AE: водопады
TREES = Image.open(OUT + '/trees.png').convert('RGBA'); NT = TREES.width // 10
idx = json.load(open(OUT + f'/hi_wc{VAR}c/index.json')); T = idx['T']
# суша, размытая на ~2,5 px — для обрезки подножий у берега (как в игре)
LANDS = nd.gaussian_filter(land.astype(np.float32), 1.2)
SOFT = Image.open(OUT + '/landsoft.png')   # P3: мягкая маска видимой суши (mklandvis.py)
VIS2 = np.load(SP + 'umap/landvis.npz')['vis']; EDGE2 = VIS2 & ~nd.binary_erosion(VIS2, iterations=2)   # P4: береговая линия видимого контура (2× карты)
RIV = np.zeros(np.load(SP + 'umap/rivers_big.npy').shape, bool)   # J5: чёткий растровый слой рек не нужен — вблизи игра рисует реки линиями (большие — лентой, малые — тонкой линией)
RVG = json.load(open(OUT + '/rivers.json'))['edges']   # K2: реки — граф (mkrivgraph.py); ширина w — px экрана при 4×
RVB = [(min(e['p'][0::2]), min(e['p'][1::2]), max(e['p'][0::2]), max(e['p'][1::2])) for e in RVG]
ODB = np.pad(np.load(SP + 'umap/outerD.npy').astype(np.float32), ((0, 600), (0, 600)), constant_values=200)   # Y7: расстояние от игровой области (mkouter.py)
def small_rivers(img, X0, Y0, X1, Y1, K):   # реки на плитке дальнего вида: берег, тёмная кромка, вода (и стремнина у больших); рисуем в 3× и уменьшаем
    SS = 3; sel = [e for e, b in zip(RVG, RVB) if b[2] >= X0 - 6 and b[0] <= X1 + 6 and b[3] >= Y0 - 6 and b[1] <= Y1 + 6]
    if not sel: return img
    w, h = img.size; lay = Image.new('RGBA', (w * SS, h * SS), (0, 0, 0, 0)); d = ImageDraw.Draw(lay)
    sel.sort(key=lambda e: e['w'])
    def wm(e): return (0.4 * e['w'] + (0.6 if e['b'] else 0.3)) * K * SS   # ширина в px карты: вблизи (≈ 3×) — как линия игры
    passes = [(lambda e: ((150, 132, 92, 140) if e['b'] else (176, 160, 118, 128)), lambda e: wm(e) + (1.4 if e['b'] else 1.0) * K * SS),
              (lambda e: (32, 46, 60, 225), lambda e: wm(e) + (0.7 if e['b'] else 0.45) * K * SS),
              (lambda e: (58, 98, 132, 255) if e['b'] else (64, 104, 136, 255), wm)]
    for col, wd in passes:
        for e in sel:
            pts = [((e['p'][i] - X0) * K * SS, (e['p'][i + 1] - Y0) * K * SS) for i in range(0, len(e['p']), 2)]; c_ = col(e); ww = wd(e)
            d.line(pts, fill=c_, width=max(1, int(round(ww))), joint='curve'); r = ww / 2
            for x, y in (pts[0], pts[-1]): d.ellipse((x - r, y - r, x + r, y + r), fill=c_)
    lay = lay.resize((w, h), Image.LANCZOS)   # Y7: в тумане за краем зоны реки гаснут вместе с картой (как в mkgrad: от 50 до 90 px от зоны)
    od = np.asarray(Image.fromarray(np.ascontiguousarray(ODB[Y0:Y0 + h // K, X0:X0 + w // K])).resize((w, h), Image.BILINEAR)); fl = np.clip((od - 50) / 40, 0, 1); fl = fl * fl * (3 - 2 * fl)
    la = np.asarray(lay).copy(); la[..., 3] = (la[..., 3] * (1 - fl)).astype(np.uint8)
    return Image.alpha_composite(img, Image.fromarray(la, 'RGBA'))
# что рисуем: спрайты (без перевалов, они — тоже спрайты) и уникальные горы; деревья рощ
items = []   # (y, kind, data)
TONES = np.array(TSJ.get('tones', [[0.5, 0.45, 0.35]] * 8), np.float32)
DKS = TSJ.get('dk', '')   # AA3: глубина в массиве (0–2) — темнее на 9 % за ступень
for i_, it in enumerate(TSJ['items']): set_, v, x, y, w, c = it[:6]; items.append((y, 's', (set_, v, x, y, w, c, None if len(it) > 6 and it[6] == 15 else np.array(it[7] if len(it) > 7 else TONES[it[6] if len(it) > 6 else 4], np.float32), int(DKS[i_] if i_ < len(DKS) else 0))))
for l in TSJ['landmarks']:
    if l.get('model'): continue          # модель (Афон) рисуется отдельно
    items.append((l['y'], 's', (l['set'], 0, l['x'], l['y'], l['w'], 0, np.array(l.get('col', TONES[4]), np.float32))))   # 2 — уникальная гора (подножие режется по берегу раньше)
TT = TSJ.get('treeTones', {}).get(VAR, '')
b = open(OUT + f'/icons_t{VAR}.bin', 'rb').read(); nm, nt = struct.unpack('<II', b[:8]); o = 8 + nm * 48
for i in range(nt):
    tx, ty, r, f = struct.unpack('<HHBB', b[o + i * 6:o + i * 6 + 6]); items.append((ty / 8, 't', (tx / 8, ty / 8, r / 100, f & 1, f >> 1, int(TT[i], 16) if i < len(TT) else 4)))
MODELS = TSJ.get('models', [])           # модели, заменяющие кусок карты (часть D: Афон)
items.sort(key=lambda t: t[0])
CELL = 128; grid = {}
for it in items:
    x, y = (it[2][2], it[2][3]) if it[1] == 's' else (it[2][0], it[2][1])
    grid.setdefault((int(y // CELL), int(x // CELL)), []).append(it)
_cache = {}
def sprite(set_, v, w):   # спрайт набора нужной ширины (px плитки)
    key = (set_, v, int(round(w)))
    if key not in _cache:
        r = SETS[set_]['r'][v]; im = (WFA if SETS[set_].get('src') == 'wf' else ATL).crop((r[0], r[1], r[0] + r[2], r[1] + r[3]))   # водопады — свой атлас
        ww = max(2, key[2]); hh = max(2, round(r[3] * ww / r[2])); _cache[key] = im.resize((ww, hh), Image.LANCZOS)
        if len(_cache) > 6000: _cache.clear()
    return _cache[key]
# подкраска под землю с сохранением яркости: у подножия ~60 %, к вершине плавно до ~15 %; белое (снег) не трогаем
def tint(im, col, an=0.78, tb=(0.15, 0.6), sat=1.0, rel=None):
    a = np.asarray(im).astype(np.float32) / 255; rgb = a[..., :3]; h = a.shape[0]
    if rel and col is not None:   # холм-выступ (mkhills.py): цвет земли × светотень
        k = 1 + (rgb[..., 0] - 0.5) * rel; q = (rgb[..., 1] - 0.5) * 2; a[..., :3] = np.clip(np.asarray(col, np.float32)[None, None, :] * k[..., None] * (1 + q[..., None] * np.array([0.22, 0.3, 0.16], np.float32)), 0, 1)   # R — светотень, G — травяная фактура; return Image.fromarray((a * 255).astype(np.uint8), 'RGBA')
    if sat != 1.0: l0 = (rgb @ np.array([0.3, 0.59, 0.11], np.float32))[..., None]; rgb = np.clip(l0 + (rgb - l0) * sat, 0, 1); a[..., :3] = rgb   # V6
    if col is None:   # U8: полоса за краем карты — сепия (обесцвечивание 70 %, тёплый тон)
        l_ = rgb @ np.array([0.3, 0.59, 0.11], np.float32); sep = np.stack([l_ * 1.07 + 0.06, l_ * 0.95 + 0.03, l_ * 0.76], -1)
        a[..., :3] = np.clip(rgb * 0.3 + sep * 0.7, 0, 1); return Image.fromarray((a * 255).astype(np.uint8), 'RGBA')
    lum = rgb @ np.array([0.3, 0.59, 0.11], np.float32); cl = float(col @ np.array([0.3, 0.59, 0.11], np.float32)) + 1e-4
    tgt = np.clip(col[None, None, :] * (lum / cl)[..., None], 0, 1)
    yy = (np.arange(h)[:, None] + 0.5) / h; t = np.clip((yy - 0.15) / max(0.2, an - 0.15), 0, 1); wgt = tb[0] + (tb[1] - tb[0]) * t * t * (3 - 2 * t)
    mx, mn = rgb.max(2), rgb.min(2); white = np.clip((lum - 0.74) / 0.14, 0, 1) * np.clip(1 - (mx - mn) / (mx + 1e-4) / 0.25, 0, 1)
    wgt = (wgt * (1 - white))[..., None]
    a[..., :3] = rgb * (1 - wgt) + tgt * wgt
    return Image.fromarray((a * 255).astype(np.uint8), 'RGBA')
_tc = {}
def tree(con, k, px, tn=4):
    key = (con, k, px, tn)
    if key not in _tc: _tc[key] = tint(TREES.crop((k * NT, con * NT, k * NT + NT, con * NT + NT)).resize((px, px), Image.LANCZOS), None if tn == 15 else TONES[tn], 0.72)
    return _tc[key]
outd = OUT + f'/hi_wc{VAR}'; os.makedirs(outd, exist_ok=True); outp = OUT + f'/hi_wc{VAR}p'; os.makedirs(outp, exist_ok=True)
POLONLY = os.environ.get('POLONLY') == '1'   # Y4/Y5: пересобрать только политическую подложку (hi_wc*p, map_pol*.jpg)
def pol_keep(set_): return set_.startswith(('lm_', 'athos_', 'massif_3', 'massif_4', 'massif_5', 'massif_s')) or set_ == 'lego_summit'   # W3: снежные хребты и уникальные горы
fullp = np.zeros((H, W, 3), np.uint8)
full = np.asarray(Image.open(OUT + f'/map_wc{VAR}.jpg').convert('RGB')).copy()
rel = np.zeros((H, W), np.uint8)
cover_tot = cover_land = 0
for tx_, ty_ in idx['tiles']:
    X0, Y0 = tx_ * T, ty_ * T
    base = Image.open(OUT + f'/hi_wc{VAR}c/{tx_}_{ty_}.jpg').convert('RGBA'); tw, th = base.size
    X1, Y1 = X0 + tw / K, Y0 + th / K
    # под моделью (Афон) суша полуострова и береговая обводка не рисуются: заливаем их соседним морем — и в ближней подложке тоже
    for md in MODELS:
        lx0, ly0, lx1, ly1 = md['land']
        if lx1 + 4 < X0 or lx0 - 4 > X1 or ly1 + 4 < Y0 or ly0 - 4 > Y1: continue
        pm = np.zeros((H, W), bool); pm[ly0 - 2:ly1 + 2, md['isthmus']:lx1 + 2] = land[ly0 - 2:ly1 + 2, md['isthmus']:lx1 + 2]
        pm = nd.binary_dilation(pm, iterations=3); pm[:, :md['isthmus']] = False
        mk = np.asarray(Image.fromarray(pm[Y0:Y0 + th // K, X0:X0 + tw // K].astype(np.uint8) * 255).resize((tw, th), Image.NEAREST)) > 0
        if mk.any():
            a = np.asarray(base).copy(); _, (iy, ix) = nd.distance_transform_edt(mk, return_indices=True); a[mk] = a[iy[mk], ix[mk]]
            a[..., :3] = np.where(mk[..., None], nd.gaussian_filter(a[..., :3].astype(np.float32), (3, 3, 0)), a[..., :3]).astype(np.uint8)
            base = Image.fromarray(a, 'RGBA')
            if os.environ.get('SAVEC') == '1': base.convert('RGB').save(OUT + f'/hi_wc{VAR}c/{tx_}_{ty_}.jpg', quality=84, optimize=True, progressive=True)
    lay = Image.new('RGBA', (tw, th), (0, 0, 0, 0)); layp = Image.new('RGBA', (tw, th), (0, 0, 0, 0)); mtn = Image.new('L', (tw, th), 0); tre = Image.new('L', (tw, th), 0)
    seen = []
    for cy in range(int((Y0 - 60) // CELL), int((Y1 + 200) // CELL) + 1):
        for cx in range(int((X0 - 200) // CELL), int((X1 + 200) // CELL) + 1): seen += grid.get((cy, cx), [])
    seen.sort(key=lambda t: t[0])
    for y_, kind, d in seen:
        if kind == 's':
            set_, v, x, y, w, coast, col, *dk_ = d; an = SETS[set_]['anchor']
            sp = tint(sprite(set_, v, w * K), col, an, SETS[set_].get('tint', (0.15, 0.6)), SETS[set_].get('sat', 1.0), SETS[set_].get('rel'))
            if dk_ and dk_[0]: a_ = np.asarray(sp).astype(np.float32); a_[..., :3] *= 1 - 0.09 * dk_[0]; sp = Image.fromarray(a_.astype(np.uint8), 'RGBA')   # AA3: глубже — темнее
            px0 = int(round((x - X0) * K - sp.width / 2)); py0 = int(round((y - Y0) * K - sp.height * an))
            if px0 > tw or py0 > th or px0 + sp.width < 0 or py0 + sp.height < 0: continue
            if coast:   # подножие (62–80 % высоты и ниже) — только над сушей
                a = np.asarray(sp).astype(np.float32); hh, ww = a.shape[:2]
                yy = (np.arange(hh) + 0.5) / hh; ramp = (np.clip((yy - 0.4) / 0.15, 0, 1) if coast == 2 else np.clip((yy - 0.62) / 0.18, 0, 1))[:, None]
                gx = np.clip(((np.arange(ww) + px0) / K + X0).astype(int), 0, W - 1); gy = np.clip(((np.arange(hh) + py0) / K + Y0).astype(int), 0, H - 1)
                ls = LANDS[gy[:, None], gx[None, :]]
                a[..., 3] *= 1 - ramp * (1 - np.clip((ls - 0.25) / 0.5, 0, 1)); sp = Image.fromarray(a.astype(np.uint8), 'RGBA')
            if pol_keep(set_):   # Y5: политическая — без белого: только затемнение по светотени спрайта (после заливки ≈ ×0,8, как в игре)
                a_ = np.asarray(sp).astype(np.float32) / 255; lum = a_[..., :3] @ np.array([0.299, 0.587, 0.114], np.float32)
                t_ = np.clip((0.5 + 0.4 * lum - 0.46) / 0.54, 0.2, 1); dk = np.zeros(a_.shape, np.uint8); dk[..., 3] = (a_[..., 3] * (1 - t_) * 255).astype(np.uint8)
                dk = Image.fromarray(dk, 'RGBA')
                layp.alpha_composite(dk, (px0, py0)) if px0 >= 0 and py0 >= 0 and px0 + dk.width <= tw and py0 + dk.height <= th else layp.paste(Image.alpha_composite(layp.crop((px0, py0, px0 + dk.width, py0 + dk.height)), dk), (px0, py0))
            for L_ in (lay,):
                L_.alpha_composite(sp, (px0, py0)) if px0 >= 0 and py0 >= 0 and px0 + sp.width <= tw and py0 + sp.height <= th else L_.paste(Image.alpha_composite(L_.crop((px0, py0, px0 + sp.width, py0 + sp.height)), sp), (px0, py0))
            (tre if set_.startswith('tree_') else mtn).paste(255, (px0, py0), sp.getchannel('A').point(lambda q: 255 if q > 128 else 0))   # деревья — в маску леса, не гор
        else:
            x, y, r, con, k, tn = d; px = max(3, int(round(r * 4.2 * K)))
            sp = tree(con, k, px, tn); px0 = int(round((x - X0) * K - px / 2)); py0 = int(round((y - Y0) * K - px * 0.72))
            if px0 > tw or py0 > th or px0 + px < 0 or py0 + px < 0: continue
            lay.paste(Image.alpha_composite(lay.crop((px0, py0, px0 + px, py0 + px)), sp), (px0, py0))
            tre.paste(255, (px0, py0), sp.getchannel('A').point(lambda q: 255 if q > 128 else 0))
    out = small_rivers(base, X0, Y0, X1, Y1, K)   # J5: малые реки — под моделями и спрайтами
    for md in MODELS:   # модели, заменяющие кусок карты (Афон): картинка с прозрачностью в рамке (пиксели карты) — под спрайтами
        mx0, my0, mx1, my1 = md['box']
        if mx1 < X0 or mx0 > X1 or my1 < Y0 or my0 > Y1: continue
        im = Image.open(OUT + '/' + md['file']).convert('RGBA').resize((int(round((mx1 - mx0) * K)), int(round((my1 - my0) * K))), Image.LANCZOS)
        px0, py0 = int(round((mx0 - X0) * K)), int(round((my0 - Y0) * K))
        out = out.copy(); out.paste(Image.alpha_composite(out.crop((px0, py0, px0 + im.width, py0 + im.height)), im), (px0, py0))
        mtn.paste(165, (px0, py0), im.getchannel('A').point(lambda q: 255 if q > 128 else 0))
    sm = np.asarray(SOFT.crop((X0, Y0, X0 + tw // K, Y0 + th // K)).resize((tw, th), Image.BILINEAR)).astype(np.float32) / 255   # P3: всё по контуру суши
    def fin(o, L_, edge=True):
        la_ = np.asarray(L_).copy(); la_[..., 3] = (la_[..., 3] * sm).astype(np.uint8)
        o = Image.alpha_composite(o, Image.fromarray(la_, 'RGBA')).convert('RGB')
        if K == 2 and edge:   # P4: береговая линия поверх объектов — тёмная (#1e282d), 65 %
            e_ = EDGE2[Y0 * 2:Y0 * 2 + th, X0 * 2:X0 * 2 + tw]; o_ = np.asarray(o).astype(np.float32); hh_, ww_ = e_.shape
            od_ = np.asarray(Image.fromarray(np.ascontiguousarray(ODB[Y0:Y0 + th // K, X0:X0 + tw // K])).resize((tw, th), Image.BILINEAR))[:hh_, :ww_]
            fe = np.clip((od_ - 50) / 40, 0, 1); ka = (0.65 * (1 - fe * fe * (3 - 2 * fe)))[e_][:, None]   # Y7: в тумане за краем зоны обводка гаснет вместе с картой
            o_[:hh_, :ww_][e_] = o_[:hh_, :ww_][e_] * (1 - ka) + np.array([30, 40, 45], np.float32) * ka; o = Image.fromarray(o_.astype(np.uint8))
        return o
    outP = fin(out, layp, False); out = fin(out, lay)   # Y4: политическая — без запечённой береговой обводки (её рисует игра, 1 px)
    if not POLONLY: out.save(f'{outd}/{tx_}_{ty_}.jpg', quality=84, optimize=True, progressive=True)
    outP.save(f'{outp}/{tx_}_{ty_}.jpg', quality=84, optimize=True, progressive=True)
    # дальний вид 1× и маска рельефа
    w1, h1 = tw // K, th // K
    full[Y0:Y0 + h1, X0:X0 + w1] = np.asarray(out.resize((w1, h1), Image.LANCZOS)); fullp[Y0:Y0 + h1, X0:X0 + w1] = np.asarray(outP.resize((w1, h1), Image.LANCZOS))
    mm = np.asarray(mtn.resize((w1, h1), Image.BOX)) > 100; tt = np.asarray(tre.resize((w1, h1), Image.BOX)) > 100
    rr = np.zeros((h1, w1), np.uint8); rr[tt] = 165; rr[RIV[Y0:Y0 + h1, X0:X0 + w1]] = 180; rr[mm] = 255
    rel[Y0:Y0 + h1, X0:X0 + w1] = rr
    ln = land[Y0:Y0 + h1, X0:X0 + w1]; cover_tot += int(((mm | tt) & ln).sum()); cover_land += int(ln.sum())
if not POLONLY: json.dump(idx, open(outd + '/index.json', 'w'))
json.dump(idx, open(outp + '/index.json', 'w'))
cov = np.all(fullp == 0, axis=2); fullp[cov] = full[cov]   # вне плиток (открытое море) — как в обычной карте
Image.fromarray(fullp).save(OUT + f'/map_pol{VAR}.jpg', quality=90, optimize=True, progressive=True)
if not POLONLY: Image.fromarray(full).save(OUT + f'/map_wc{VAR}.jpg', quality=90, optimize=True, progressive=True)
if not POLONLY: Image.fromarray(rel).save(OUT + f'/relief_wc{VAR}.png', optimize=True)
print('запечено плиток', len(idx['tiles']), 'рельеф и лес занимают', round(100 * cover_tot / max(1, cover_land), 1), '% суши')
