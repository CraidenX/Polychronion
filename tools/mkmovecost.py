# M3: растр проходимости 1 px карты (подготовка; для движения пока не используется).
# Стоимость шага = 1 / множитель скорости (как MOVE.mult в 3_core.js), в байте — стоимость × 20 (1,0 → 20); 255 — непроходимо.
#   база — класс местности umap/tclass.npy (минимальный множитель среди битов клетки);
#   + след каждого объекта из terrain_sprites.json (M2: класс и эллипс подножия набора): лес и деревья, холмы, скалы, горы-массивы, непроходимые массивы, уникальные горы;
#   + реки (rivers.json): малые — +0,5 дня брода эквивалентно стоимости ×2,5 на русле, большие — непроходимы, кроме мостов (bridges.json);
#   + дороги (roadnet: umap/roadlvl.npy, mkroadnet.py) — по уровню; база без дорог — umap/movecost_base.npz.
# Выход: ../movecost.bin — 'MCST', W, H (u32), затем zlib (deflate) байтов W×H построчно. Отладка в игре: клавиша J — растр поверх карты.
import os, sys, json, re, zlib, struct
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
SP = os.path.dirname(os.path.abspath(__file__)) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else SP + '..'
MULT = {'plain': 1.0, 'hills': 0.75, 'forest': 0.5, 'mountains': 0.4, 'swamp': 0.4, 'desert': 0.7, 'steppe': 1.0, }
m = np.load(SP + 'umap/masks.npz'); land = m['land']; H, W = land.shape
tc = np.load(SP + 'umap/tclass.npy')
mult = np.full((H, W), MULT['plain'], np.float32)
for bit, k in ((64, 'steppe'), (32, 'desert'), (1, 'hills'), (2, 'forest'), (4, 'mountains'), (16, 'swamp')):
    sel = (tc & bit) > 0; mult[sel] = np.minimum(mult[sel], MULT[k])
imp = np.zeros((H, W), bool); imp |= ((tc & 8) > 0) & (tc != 255)
# следы объектов
TSJ = json.load(open(OUT + '/terrain_sprites.json')); S = TSJ['sets']
KM = {'tree': MULT['forest'] * 1.4, 'forest': MULT['forest'], 'hill': MULT['hills'], 'rock': MULT['mountains'] * 1.2, 'mountain': MULT['mountains'], 'pass': MULT['hills']}
layers = {k: Image.new('L', (W, H), 0) for k in list(KM) + ['impass', 'landmark']}
draws = {k: ImageDraw.Draw(v) for k, v in layers.items()}
def ell(d, x, y, rx, ry, ang):
    t = np.radians(ang); c, s_ = np.cos(t), np.sin(t)
    pts = [(x + rx * np.cos(a) * c - ry * np.sin(a) * s_, y + rx * np.cos(a) * s_ + ry * np.sin(a) * c) for a in np.linspace(0, 2 * np.pi, 16, endpoint=False)]
    d.polygon(pts, fill=255)
n_obj = 0
for set_, v, x, y, w, *_ in TSJ['items']:
    st = S.get(set_); k = st and st.get('kind')
    if not k or k not in draws: continue
    rx, ry, ang = st['foot']; ell(draws[k], x, y, rx * w, ry * w, ang); n_obj += 1
for l in TSJ['landmarks']:
    if l.get('model') or l['set'] not in S: continue
    rx, ry, ang = S[l['set']]['foot']; ell(draws['landmark'], l['x'], l['y'], rx * l['w'], ry * l['w'], 0)
for k, km in KM.items():
    a = np.asarray(layers[k]) > 0; mult[a] = np.minimum(mult[a], km)
imp |= np.asarray(layers['impass']) > 0; imp |= np.asarray(layers['landmark']) > 0
cost = np.where(land, 1.0 / mult, 0)
# реки и мосты
rv = Image.new('L', (W, H), 0); dv = ImageDraw.Draw(rv)
for e in json.load(open(OUT + '/rivers.json'))['edges']:
    p = e['p']; dv.line([(p[i], p[i + 1]) for i in range(0, len(p), 2)], fill=2 if e['b'] else 1, width=3 if e['b'] else 1)
rv = np.asarray(rv)
cost[rv == 1] *= 2.5
big = rv == 2
br = Image.new('L', (W, H), 0); db = ImageDraw.Draw(br)
for b in json.load(open(OUT + '/bridges.json'))['bridges']: db.ellipse((b[0] - 4, b[1] - 4, b[0] + 4, b[1] + 4), fill=255)
bridge = np.asarray(br) > 0
byte = np.clip(np.round(cost * 20), 1, 254).astype(np.uint8)
byte[imp | (big & ~bridge)] = 255; byte[bridge & land] = 16; byte[~land] = 0
np.savez_compressed(SP + 'umap/movecost_base.npz', byte=byte, big=big & ~bridge & land & ~imp)   # база без дорог — для mkroadnet.py
# U2: дороги (umap/roadlvl.npy, mkroadnet.py): действующий уровень (упадок — на уровень ниже уже учтён); тропа ×1,0, грунтовая ×1,15, тракт ×1,3, мощёная ×1,5.
#     В лесу, на холмах и равнине — максимум из множителя местности и дороги, на проходимых горах — среднее; непроходимое и реки — как есть.
if os.path.exists(SP + 'umap/roadlvl.npy'):
    RM = np.array([1.0, 1.0, 1.15, 1.3, 1.5], np.float32); rl = np.load(SP + 'umap/roadlvl.npy') & 7
    on = (rl > 0) & (byte > 0) & (byte < 255) & ~bridge
    mtn_ = ((tc & 4) > 0) & (tc != 255); rm = RM[rl]
    mm = np.where(mtn_, (mult + rm) / 2, np.maximum(mult, rm))
    c2 = 1.0 / mm; c2[rv == 1] *= 2.5
    byte[on] = np.clip(np.round(c2[on] * 20), 1, 254).astype(np.uint8)
open(OUT + '/movecost.bin', 'wb').write(b'MCST' + struct.pack('<II', W, H) + zlib.compress(byte.tobytes(), 9))
print('movecost: объектов со следом', n_obj, 'непроходимо, % суши', round(100 * float((byte == 255)[land].mean()), 1), 'КБ', os.path.getsize(OUT + '/movecost.bin') // 1024)
