# Л6: векторные границы (borders.js, mkvec.py) — по маске суши ДО прорезей проливов (mkchannels.py, mkriverland.py):
#     у прорезанных проливов и убранных клочков оставались чёрные контуры в море. Точки границ в воде (дальше 1,5 px от суши) отбрасываются,
#     ломаные делятся на куски; кусок короче 2 точек — убирается. Исходник хранится в umap/borders_orig.js (повторный запуск безопасен).
# Запуск: после mkriverland.py: python3 -I mkborderclip.py ..
import os, sys, shutil, json
import numpy as np
from scipy import ndimage as nd
SP = os.path.dirname(os.path.abspath(__file__)) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else SP + '..'
if not os.path.exists(SP + 'umap/borders_orig.js'): shutil.copy(OUT + '/borders.js', SP + 'umap/borders_orig.js')
src = open(SP + 'umap/borders_orig.js').read(); pre, body = src.split('=', 1); body = body.strip().rstrip(';')
B = json.loads(body)
land = np.load(SP + 'umap/masks.npz')['land']; H, W = land.shape
ok = nd.distance_transform_edt(~land) <= 1.5
out, cut = [], 0
for b in B:
    a, c = b[0], b[1]; x = y = 0; pts = []
    for i in range(2, len(b), 2): x += b[i]; y += b[i + 1]; pts.append((x, y))
    if a == -1 or c == -1: out.append(b); continue   # берег рисуется по coast.json
    run = []
    def flush():
        global cut
        if len(run) >= 2:
            r = [a, c, run[0][0], run[0][1]]
            for j in range(1, len(run)): r += [run[j][0] - run[j - 1][0], run[j][1] - run[j - 1][1]]
            out.append(r)
    for X, Y in pts:
        if ok[min(H - 1, max(0, int(Y / 2))), min(W - 1, max(0, int(X / 2)))]: run.append((X, Y))
        else: cut += 1; flush(); run = []
    flush()
open(OUT + '/borders.js', 'w').write('const BORDERS = ' + json.dumps(out, separators=(',', ':')) + ';\n')
print('границы: точек в воде убрано', cut, 'ломаных', len(B), '→', len(out))
