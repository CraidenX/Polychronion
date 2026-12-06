import json, numpy as np, sys
from collections import Counter, defaultdict
R=sys.argv[1] if len(sys.argv)>1 else '.'
t=json.load(open(R+'/terrain_sprites.json')); S=json.load(open(R+'/settlements.json'))['settlements']; sets=t['sets']
K={'impass':'snow','mountain':'low','hill':'hill'}
boxes=[]
for it in t['items']:
    st=sets[it[0]]; c=K.get(st.get('kind'))
    if not c: continue
    r=st['r'][min(it[1],len(st['r'])-1)]; w=it[4]; h=w*r[3]/r[2]; a=st['anchor']
    boxes.append((c,it[2]-w*0.38,it[2]+w*0.38,it[3]-h*a*0.85,it[3]+h*(1-a)*0.5))
for L in t['landmarks']:
    if L['set'] not in sets: continue
    r=sets[L['set']]['r'][0]; w=L['w']; h=w*r[3]/r[2]; a=L['anchor']
    boxes.append(('landmark',L['x']-w*0.4,L['x']+w*0.4,L['y']-h*a*0.85,L['y']+h*(1-a)*0.5))
B=np.array([b[1:] for b in boxes]); C=np.array([b[0] for b in boxes])
f=json.load(open(R+'/tools/umap/fit.json'));kk=5298/f['W'];l0,sx,p0,sy=f['p'][0],f['p'][1]*kk,f['p'][2],f['p'][3]*kk
def reg(s):
    lo=l0+s['x']/sx; la=p0-s['y']/sy
    if 14.5<=lo<=15.5 and 37.4<=la<=38.1: return 'Этна'
    if 15.5<=lo<=19.8 and 42.3<=la<=45.3: return 'Босния'
    if 39.5<=lo<=49 and 41<=la<=44.5: return 'Кавказ'
    if 40<=lo<=47 and 38<=la<41: return 'Армения'
    if 19<=lo<=23 and 39<=la<42.3: return 'Эпир/Македония'
    if 29<=lo<=40 and 36<la<41.5: return 'Анатолия'
    return 'прочее'
hits=defaultdict(list)
for s in S:
    x,y=s['x'],s['y']; m=(B[:,0]<=x)&(x<=B[:,1])&(B[:,2]<=y)&(y<=B[:,3])
    if m.any():
        cc=set(C[m]); k=next(q for q in ['landmark','snow','low','hill'] if q in cc); hits[k].append(s)
print({k:len(v) for k,v in hits.items()}, 'из', len(S))
for k in ['landmark','snow','low','hill']: print(k, dict(Counter(reg(s) for s in hits[k])))
print('на уникальных горах:',[s['name'] for s in hits['landmark']])
