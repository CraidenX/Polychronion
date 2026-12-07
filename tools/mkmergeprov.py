# Слияние провинций: провинция SRC целиком переходит в DST, номер SRC удаляется, номера после него сдвигаются на −1.
# Правит всё, где есть номера провинций: ../ids.png и umap/ids_orig.png (значение пикселя = номер + 1), mapinfo3.json (provs, padj, rcost, coast, passes),
# ../roads.js (по связям padj), umap/padj.json, umap/passes.json, ../borders.js, tools/settlements.json и ../settlements.json.
# Затем: python3 -I mkgrid.py .. && python3 -I build.py ../index.html mapinfo3.json gen.json
# Запуск: python3 -I mkmergeprov.py .. "Малая Скифия, земля 8" "Малая Скифия, земля 7"
import os, sys, json, re
import numpy as np
from PIL import Image
SP = os.path.dirname(os.path.abspath(__file__)) + '/'
OUT = sys.argv[1]; SRCN, DSTN = sys.argv[2], sys.argv[3]
MI = json.load(open(SP + 'mapinfo3.json')); P = MI['provs']
S = next(i for i, p in enumerate(P) if p[4] == SRCN); D = next(i for i, p in enumerate(P) if p[4] == DSTN)
assert P[S][0] == P[D][0], 'провинции из разных регионов'
nm = lambda k: k if k < S else (D if k == S else k - 1) if k >= 0 else k   # новый номер (отрицательные — особые: море и т. п.)
D2 = nm(D)
# пиксели
for f in (OUT + '/ids.png', SP + 'umap/ids_orig.png'):
    if not os.path.exists(f): continue
    a = np.asarray(Image.open(f).convert('RGB')).copy(); v = (a[..., 0].astype(np.int32) << 8) | a[..., 1]
    k = v - 1; nk = np.where(v == 0, -1, np.where(k == S, D, np.where(k > S, k - 1, k))); nv = nk + 1
    a[..., 0] = (nv >> 8).astype(np.uint8); a[..., 1] = (nv & 255).astype(np.uint8); Image.fromarray(a).save(f, optimize=True)
# провинции: площадь и центр — общие
ps, pd = P[S], P[D]; ar = ps[3] + pd[3]
pd[1] = round((pd[1] * pd[3] + ps[1] * ps[3]) / ar); pd[2] = round((pd[2] * pd[3] + ps[2] * ps[3]) / ar); pd[3] = ar
del P[S]
# связи: перенумерация, внутренние — убрать, повторы — оставить первую (с её дорогой и стоимостью)
roads_js = open(OUT + '/roads.js').read(); ROADS = json.loads(re.search(r'=\s*(\[.*\])\s*;', roads_js, re.S).group(1))
assert len(ROADS) == len(MI['padj']) == len(MI['rcost'])
ne, nr, nc, seen = [], [], [], set()
for e, r, c in zip(MI['padj'], ROADS, MI['rcost']):
    a, b = nm(e[0]), nm(e[1])
    if a == b: continue
    key = (min(a, b), max(a, b))
    if key in seen: continue
    seen.add(key); ne.append([a, b, *e[2:]]); nr.append(r); nc.append(c)
print('связей было', len(MI['padj']), 'стало', len(ne))
MI['padj'], MI['rcost'] = ne, nc
open(OUT + '/roads.js', 'w').write(roads_js[:roads_js.index('[')] + json.dumps(nr, separators=(',', ':')) + ';\n')
MI['coast'] = sorted({nm(k) for k in MI['coast']})
MI['passes'] = [[nm(q[0]), nm(q[1]), *q[2:]] for q in MI['passes']]
json.dump(MI, open(SP + 'mapinfo3.json', 'w'), ensure_ascii=False)
if os.path.exists(SP + 'umap/padj.json'):
    pj = json.load(open(SP + 'umap/padj.json')); pj['edges'] = ne; pj['coast'] = MI['coast']; json.dump(pj, open(SP + 'umap/padj.json', 'w'))
for f in ('umap/passes.json', 'umap/passes_orig.json'):
    if os.path.exists(SP + f): json.dump([[nm(q[0]), nm(q[1]), *q[2:]] for q in json.load(open(SP + f))], open(SP + f, 'w'))
# границы: [пров. А, пров. Б, …]; граница между слитыми — убрать
bj = open(OUT + '/borders.js').read(); B = json.loads(re.search(r'=\s*(\[.*\])\s*;', bj, re.S).group(1)); nb = []
for g in B:
    a, b = nm(g[0]), nm(g[1])
    if a == b and a >= 0: continue
    nb.append([a, b, *g[2:]])
print('границ было', len(B), 'стало', len(nb))
open(OUT + '/borders.js', 'w').write(bj[:bj.index('[')] + json.dumps(nb, separators=(',', ':')) + ';\n')
# поселения: точка удалённой провинции — убрать
for f in (SP + 'settlements.json', OUT + '/settlements.json'):
    j = json.load(open(f)); L = [dict(s_, prov=nm(s_['prov'])) for s_ in j['settlements'] if s_['prov'] != S]; j['settlements'] = L
    json.dump(j, open(f, 'w'), ensure_ascii=False, **({'indent': 1} if f.startswith(SP) else {'separators': (',', ':')}))
print('слито:', SRCN, '→', DSTN, '(номер', S, '→', D2, ')')
