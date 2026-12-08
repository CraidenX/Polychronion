# V1: подписи провинций (игровые «регионы», 177 шт.) и именованных земель — якорь, угол, площадь, длина фигуры (по mklabels.py-прототипу).
#   Якорь — «полюс недоступности» (максимум карты расстояний внутри фигуры на суше); угол — главная ось, ±30°, только если фигура
#   вытянута (отношение осей > 1,4); длина — 4·√(большое собственное число ковариации).
#   Земли: только с собственным именем (не «…, земля N»); в игре подписываются, только если на земле нет построенного поселения (V2).
#   Державы меняют границы по ходу игры — их якоря считает игра той же формулой (stateLabels в 6_ui.js).
# Выход: umap/labels.json {prov: {индекс региона: [x, y, угол, площадь, длина]}, land: {индекс земли: [...]}} — build.py кладёт в MAPINFO.labels.
# Запуск после mkriverland.py (ids.png): python3 -I mklabels.py ..
import os, sys, json, re
import numpy as np
from PIL import Image
from scipy import ndimage as nd
SP = os.path.dirname(os.path.abspath(__file__)) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else SP + '..'
P = json.load(open(SP + 'mapinfo3.json'))['provs']
I = np.asarray(Image.open(OUT + '/ids.png').convert('RGB')).astype(np.int32); PID = ((I[..., 0] << 8) | I[..., 1]) - 1
land = np.load(SP + 'umap/masks.npz')['land']; PID[~land] = -1
def shape_label(m):
    if m.sum() < 8: return None
    ys, xs = np.nonzero(m); y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    dt = nd.distance_transform_edt(np.pad(m[y0:y1, x0:x1], 1))[1:-1, 1:-1]
    iy, ix = np.unravel_index(np.argmax(dt), dt.shape)
    ev, evec = np.linalg.eigh(np.cov(xs, ys)); v = evec[:, 1]
    ang = float(np.degrees(np.arctan2(v[1], v[0])))
    if ang > 90: ang -= 180
    if ang < -90: ang += 180
    ang = float(np.clip(ang, -30, 30)) if np.sqrt(ev[1] / max(ev[0], 1e-6)) > 1.4 else 0.0
    return [int(x0 + ix), int(y0 + iy), round(ang, 1), int(m.sum()), round(float(4 * np.sqrt(max(ev[1], 0))), 1)]
objs = nd.find_objects(PID + 1)   # по индексу земли + 1
def mask_of(lands):
    sl = [objs[k] for k in lands if k < len(objs) and objs[k] is not None]
    if not sl: return None, None
    y0 = min(s[0].start for s in sl); y1 = max(s[0].stop for s in sl); x0 = min(s[1].start for s in sl); x1 = max(s[1].stop for s in sl)
    return np.isin(PID[y0:y1, x0:x1], lands), (x0, y0)
def at(lands):
    m, o = mask_of(lands)
    if m is None: return None
    r = shape_label(m)
    if r: r[0] += o[0]; r[1] += o[1]
    return r
grp = {}
for k, p in enumerate(P):
    if p[0] >= 0: grp.setdefault(p[0], []).append(k)
out = {'prov': {}, 'land': {}}
for g, lands in grp.items():
    r = at(lands)
    if r: out['prov'][str(g)] = r
for k, p in enumerate(P):
    if p[0] < 0 or re.search(r',\s*земля\s*\d+$', p[4]): continue
    r = at([k])
    if r: out['land'][str(k)] = r
json.dump(out, open(SP + 'umap/labels.json', 'w'), separators=(',', ':'))
print('V1: подписи — провинций', len(out['prov']), 'именованных земель', len(out['land']))
