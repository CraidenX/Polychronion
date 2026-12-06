# Сборка рельефа из деталей на настоящей земле игры (плитки hi_wc2c)
import sys, glob, json, numpy as np
from PIL import Image
from scipy import ndimage as nd
R='/home/claude/repo/Polychronion/'
X0,Y0,X1,Y1=map(int,sys.argv[1:5]); OUT=sys.argv[5]; K=int(sys.argv[6]) if len(sys.argv)>6 else 3          # пикселей экрана на пиксель карты
rng=np.random.default_rng(4)
# земля
T=512; tiles={}
big=Image.new('RGB',((X1-X0)*2,(Y1-Y0)*2))
for tx in range(X0//T,(X1-1)//T+1):
    for ty in range(Y0//T,(Y1-1)//T+1):
        try: im=Image.open(f'{R}hi_wc2c/{tx}_{ty}.jpg')
        except FileNotFoundError: continue
        big.paste(im,((tx*T-X0)*2,(ty*T-Y0)*2))
G=big.resize(((X1-X0)*K,(Y1-Y0)*K),Image.LANCZOS).convert('RGBA')
G0=G.convert('RGB').copy()
Ga=np.asarray(G.convert('RGB')).astype(np.float32)
M=np.load(R+'tools/umap/masks.npz'); land=M['land']
h=np.asarray(Image.open(R+'tools/terrain/height.png')).astype(np.float32); h=nd.gaussian_filter(h,3)
hn=np.clip((h-np.percentile(h[land],5))/(np.percentile(h[land],99.5)-np.percentile(h[land],5)),0,1)
ridge=nd.binary_dilation(M['ridge'],iterations=1)|M['mtn']
hi=nd.gaussian_filter(hn,12)>0.42
imp=(ridge&hi)[Y0:Y1,X0:X1]
mtn=(((hn>0.33)|ridge)&~(ridge&hi))[Y0:Y1,X0:X1]
hill=((hn>0.14)&(hn<=0.33)&~ridge)[Y0:Y1,X0:X1]
forest=(M['forest']|M['conifer'])[Y0:Y1,X0:X1]&~imp
land=land[Y0:Y1,X0:X1]; imp&=land; mtn&=land; hill&=land; forest&=land
import os, json as _j
FIX=os.environ.get('FIX')=='1'
SET=[s_ for s_ in _j.load(open(R+'settlements.json'))['settlements'] if X0-30<=s_['x']<X1+30 and Y0-30<=s_['y']<Y1+30]
CLR={'город':12,'крепость':9,'монастырь':6,'деревня':6}
from PIL import ImageDraw as _D
if FIX:
    # 1) хребты, которых нет в данных: полилинии (lon,lat) → маска
    _f=_j.load(open(R+'tools/umap/fit.json'));_k=5298/_f['W'];_l0,_sx,_p0,_sy=_f['p'][0],_f['p'][1]*_k,_f['p'][2],_f['p'][3]*_k
    RANGES=[('impass',6,[(36.62,37.25),(36.50,36.95),(36.30,36.62)]),          # Аман: Бахче — Белен (перевал «Сирийские ворота» разрывает)
            ('impass',4,[(36.17,36.42),(36.10,36.30)]),
            ('mountain',5,[(35.92,35.98),(36.03,35.85)]),                       # Джебель-Акра (Кассий)
            ('mountain',6,[(36.08,35.60),(36.18,35.15),(36.25,34.70)]),          # Джебель-Ансария (замки исмаилитов)
            ('mountain',9,[(32.70,34.95),(32.90,34.92),(33.10,34.90)]),          # Троодос
            ('mountain',3,[(32.95,35.33),(33.30,35.30),(33.70,35.32),(34.05,35.42)])]  # Пентадактилос
    for kind,wd,pts in RANGES:
        im_=Image.new('L',(X1-X0,Y1-Y0),0); d_=_D.Draw(im_)
        d_.line([((lo-_l0)*_sx-X0,(_p0-la)*_sy-Y0) for lo,la in pts],fill=255,width=wd*2)
        mk=np.asarray(im_)>0
        if kind=='impass': imp|=mk&land; mtn&=~imp
        else: mtn|=mk&land&~imp
    # 2) поселения вырезают место во всём рельефе
    yy_,xx_=np.mgrid[0:Y1-Y0,0:X1-X0]; clr=np.zeros_like(land)
    for s_ in SET: clr|=(xx_-(s_['x']-X0))**2+((yy_-(s_['y']-Y0))*1.3)**2<=(CLR[s_['type']]*1.15)**2
    imp&=~clr; mtn&=~clr; hill&=~clr; forest&=~clr
    CLRMASK=clr
def load(n): return [Image.open(f) for f in sorted(glob.glob(f'art/{n}/peak_*.png'), key=lambda s:int(s.split('_')[-1][:-4]))]
SUM=load('parts_summits'); RG=load('parts_ridges_a'); RD=open('art/parts_ridges_a/dirs.txt').read().split()
RGD={d:[r for r,dd in zip(RG,RD) if dd==d] for d in ('h','d1','d2')}; ROCK=load('parts_rocks'); HILL=load('parts_hilltops')+load('parts_hilltops_rocky')
TR=[load(f'parts_trees_{c}') for c in 'abcd']
SG=load('parts_trees_single'); CAN=load('parts_forest_canopy')
S_OAK,S_PINE,S_OLV,S_BUSH,S_MAQ=SG[0:5],SG[5:10],SG[10:15],SG[15:20],SG[20:25]
OAK=[t for s in TR for t in s[0:4]]; FIR=TR[2][4:8]+TR[3][4:8]; OLIVE=[t for s in TR for t in s[8:12]]; CYP=[t for s in TR for t in s[12:16]]
def ground_at(x,y,r=12):
    y0,y1,x0,x1=max(0,y-r),y+r,max(0,x-r*2),x+r*2
    p=Ga[y0:y1,x0:x1].reshape(-1,3); return p.mean(0) if len(p) else Ga.reshape(-1,3).mean(0)
def tint(sp,gc,base=0.55,top=0.12,snow=True):
    a=np.asarray(sp).astype(np.float32); rgb=a[...,:3]; h=a.shape[0]
    t=np.linspace(top,base,h)[:,None]
    lum=rgb@np.array([0.3,0.59,0.11]); tgt=gc*(lum/(gc@np.array([0.3,0.59,0.11])+1e-6))[...,None]
    if snow: t=t*(1-np.clip((lum-200)/40,0,1))
    out=rgb*(1-t[...,None])+tgt*t[...,None]
    return Image.fromarray(np.dstack([np.clip(out,0,255),a[...,3]]).astype(np.uint8),'RGBA')
def fade_bottom(sp,frac=0.3):
    a=np.asarray(sp).astype(np.float32); h=a.shape[0]
    f=np.clip((1-np.linspace(0,1,h))/frac,0,1)[:,None]
    n=nd.gaussian_filter(rng.standard_normal(a.shape[:2]),2.5); n=(n-n.min())/(n.max()-n.min())
    a[...,3]*=np.clip(f*(0.6+0.8*n),0,1); return Image.fromarray(a.astype(np.uint8),'RGBA')
def sparse(mask,mind,jit=0.6):
    ys,xs=np.nonzero(mask); o=rng.permutation(len(ys)); taken=[]
    grid={}
    for i in o:
        y,x=ys[i],xs[i]; cy,cx=y//mind,x//mind; ok=True
        for dy in(-1,0,1):
            for dx in(-1,0,1):
                for (ty,tx) in grid.get((cy+dy,cx+dx),[]):
                    if (y-ty)**2+(x-tx)**2<mind**2: ok=False;break
                if not ok:break
            if not ok:break
        if ok: taken.append((y,x)); grid.setdefault((cy,cx),[]).append((y,x))
    return taken
items=[]
def put(lst,y,x,w,kind):
    items.append((y*K,x*K,lst[rng.integers(len(lst))],w,kind))
def despill(lst,sat=1.0):
    out=[]
    for im in lst:
        a=np.asarray(im).astype(np.float32); r,g,b=a[...,0],a[...,1],a[...,2]
        b2=b-0.7*np.clip(b-g,0,None); r2=r-0.25*np.clip(np.minimum(r,b)-g,0,None)
        rgb=np.stack([r2,g,b2],-1); l=rgb@np.array([0.3,0.59,0.11]); rgb=l[...,None]+(rgb-l[...,None])*sat
        a[...,:3]=np.clip(rgb,0,255); out.append(Image.fromarray(a.astype(np.uint8),'RGBA'))
    return out
LOWN=despill(load('parts_summits_low2'),0.9); LOWS=despill(load('parts_summits_dry'),0.7)
SOUTHZ=(np.mgrid[Y0:Y1,X0:X1][0]>1150)&(np.mgrid[Y0:Y1,X0:X1][1]>2300)
def singles(y,x,ang,L,bw,base,low,snowy):
    # M4: наслоение одиночных вершин на массив
    if rng.random()>0.8: return
    r=rng.random(); ca,sa=np.cos(ang),np.sin(ang); half=L*bw*0.45/K
    if r<0.25:                                                     # над осью
        t=rng.uniform(-0.3,0.3)*half; put(base,int(y+t*sa),int(x+t*ca),bw*rng.uniform(1.2,1.4),'sum1')
    elif r<0.6:                                                    # отрог сбоку
        t=rng.uniform(-0.5,0.5)*half; off=rng.choice([-1,1])*bw*rng.uniform(0.3,0.6)/K
        put(base,int(y+t*sa+off*ca*0.6),int(x+t*ca-off*sa),bw*rng.uniform(0.6,0.8),'sum1')
    elif r<0.85 or not snowy:                                      # затухающий конец
        sgn=rng.choice([-1,1]); w=bw*0.75; d=half
        for j in range(int(rng.integers(2,4))):
            d+=w*0.35/K; put(base,int(y+sgn*d*sa),int(x+sgn*d*ca),w,'sum1'); w*=0.75
    else:                                                          # предгорье у снежного массива
        for j in range(int(rng.integers(1,3))):
            t=rng.uniform(-0.5,0.5)*half; put(low,int(y+t*sa+bw*0.35/K),int(x+t*ca),bw*rng.uniform(0.5,0.6),'sum1')
# ---------- непроходимые: составные массивы по оси хребта ----------
from skimage.morphology import skeletonize
from massif import compose
SC=float(sys.argv[7]) if len(sys.argv)>7 else 0.75          # общий масштаб всех объектов
sk=skeletonize(nd.binary_closing(imp,iterations=2)&imp)
sky,skx=np.nonzero(sk); skp=np.stack([sky,skx],1)
dsk=nd.distance_transform_edt(~sk)
dimp=nd.distance_transform_edt(imp)
def seg_info(y,x,r=11):
    d2=((skp-[y,x])**2).sum(1); P=skp[d2<r*r]
    if len(P)<4: return 0.0,4.0
    c=np.cov(P[:,1],P[:,0]); ev,evec=np.linalg.eigh(c); v=evec[:,1]
    return np.arctan2(v[1],v[0]), max(4.0,2*np.sqrt(ev[1])*1.9)
for y,x in sparse(sk,14):
    ang,ext=seg_info(y,x)
    if abs(ang)>np.pi/2: ang-=np.sign(ang)*np.pi
    ang=float(np.clip(ang,-0.55,0.55))                         # круче 30° — сплющиваем (вид под 45°)
    hw=float(np.clip(dimp[y,x],2,14))                        # полуширина хребта в этом месте
    bw=float(np.clip(70+hw*22,120,300))*SC; L=ext*K/bw*1.0
    im,(ax,ay)=compose(SUM,rng,n=int(np.clip(L*2.2,3,9)),length=L,angle=ang,base_w=bw)
    items.append((y*K,x*K,(im,ax,ay),0,'massif_s'))
    singles(y,x,ang,L,bw,SUM,LOWS if SOUTHZ[y,x] else LOWN,True)
spur=imp&(dsk>6)
for y,x in sparse(spur,12):                                    # отроги: малые массивы в стороне от оси
    im,(ax,ay)=compose(SUM,rng,n=int(rng.integers(2,4)),length=0.6,angle=rng.uniform(-0.4,0.4),base_w=110*SC)
    items.append((y*K,x*K,(im,ax,ay),0,'massif_s'))
for y,x in sparse(imp&(rng.random(imp.shape)<0.3),9): put(ROCK,y,x,rng.uniform(30,45)*SC,'rock')
# ---------- проходимые: «нагорье» — земля между вершинами тоже горная ----------
hh=h[Y0:Y1,X0:X1]
mtz=nd.gaussian_filter(mtn.astype(np.float32),3)                     # мягкая зона гор
# 1) подложка зоны: светотень по рельефу сильнее, земля бурее — между вершинами не «равнина»
hs=nd.gaussian_filter(hh,1.5); gyh,gxh=np.gradient(hs)
shade=np.clip((-gxh*0.7-gyh*0.7)*6,-1,1)
shade_s=np.asarray(Image.fromarray(((shade+1)*127.5).astype(np.uint8)).resize(G.size,Image.BILINEAR)).astype(np.float32)/127.5-1
mz=np.asarray(Image.fromarray((mtz*255).astype(np.uint8)).resize(G.size,Image.BILINEAR)).astype(np.float32)/255
Ga2=np.asarray(G).astype(np.float32)
brown=np.array([150,120,78],np.float32)
Ga2[...,:3]=Ga2[...,:3]*(1-0.12*mz[...,None])+brown*0.12*mz[...,None]
G=Image.fromarray(np.clip(Ga2,0,255).astype(np.uint8),'RGBA'); Ga=np.asarray(G.convert('RGB')).astype(np.float32)
# 2) гребни по рельефу внутри зоны гор (не по сетке): местные возвышенности
rid=nd.binary_dilation(mtn,iterations=2)&((nd.gaussian_filter(hh,2)-nd.gaussian_filter(hh,14))>1.2)
rid=nd.binary_opening(rid,iterations=2)
lab_,n_=nd.label(rid); sz_=nd.sum(rid,lab_,range(1,n_+1)); rid=np.isin(lab_,1+np.nonzero(sz_>=60)[0])   # только длинные гребни
skm=skeletonize(rid)
skmp=np.stack(np.nonzero(skm),1)
# 3) долины рек свободны
riv=np.zeros_like(mtn)
try:
    _a=np.asarray(Image.open(R+'map.jpg').convert('RGB')).astype(int)[Y0:Y1,X0:X1]
    riv=(_a[...,2]>_a[...,0]+25)&(_a[...,2]>_a[...,1])&land
except Exception: pass
valley=nd.binary_dilation(riv,iterations=4)
def seg2(y,x,r=10):
    d2=((skmp-[y,x])**2).sum(1); P=skmp[d2<r*r]
    if len(P)<4: return 0.0,3.0
    ev,evec=np.linalg.eigh(np.cov(P[:,1],P[:,0])); v=evec[:,1]; return np.arctan2(v[1],v[0]),max(3.0,2*np.sqrt(ev[1])*1.9)
for y,x in sparse(skm&~valley,15):
    ang,ext=seg2(y,x)
    if abs(ang)>np.pi/2: ang-=np.sign(ang)*np.pi
    ang=float(np.clip(ang,-0.5,0.5)); bw=150*SC; L=min(ext*K/bw,4.0)
    LOW=LOWS if SOUTHZ[y,x] else LOWN
    im,(ax,ay)=compose(LOW,rng,n=int(np.clip(L*2.4,3,9)),length=L,angle=ang,base_w=bw)
    items.append((y*K,x*K,(im,ax,ay),0,'massif_l'))
    singles(y,x,ang,L,bw,LOW,LOW,False)
# 4) склоны: бугры по краю зоны гор — переход к равнине
foot=(mtz>0.15)&(mtz<0.55)&land&~valley
foot=foot&nd.binary_dilation(skm,iterations=10)
for y,x in sparse(foot,22 if not FIX else 25): put(HILL,y,x,rng.uniform(90,120)*SC,'hill')   # предгорья только у гребней
for y,x in sparse(mtn&~valley&nd.binary_dilation(skm,iterations=8)&(nd.gaussian_filter(rng.standard_normal(mtn.shape),3)>0.2),12): put(FIR,y,x,rng.uniform(34,46)*SC,'tree_mt')
for y,x in sparse(hill,34 if not FIX else 38):
    for j in range(rng.integers(2,4)):
        dy,dx=rng.normal(0,4),rng.normal(0,8)
        put(HILL,int(y+dy),int(x+dx),rng.uniform(70,110)*SC*(1 if j==0 else 0.75),'hill')
fz=forest&~imp&(nd.gaussian_filter(rng.standard_normal(forest.shape),5)>-0.25)
fd=nd.distance_transform_edt(fz)
south=np.mgrid[Y0:Y1,X0:X1][0]>870
nearmt=nd.binary_dilation(mtn|imp,iterations=6)
for y,x in sparse(fz&(fd>6)&~mtn,14):                      # сердцевина — плотный полог
    i=rng.integers(len(CAN)); kind=CAN[2:4] if nearmt[y,x] else (CAN[0:2] if not south[y,x] else CAN[4:6])
    put(kind,y,x,rng.uniform(95,130)*SC,'tree_c')
for y,x in sparse(fz&(fd>1.5)&(fd<=7),8):              # пояс — купы
    lst=FIR if nearmt[y,x] else (OLIVE+CYP if south[y,x] and rng.random()<0.6 else OAK)
    put(lst,y,x,rng.uniform(40,56)*SC,'tree_b')
def grove(y,x,lst,mx=12):
    n=min(mx,1+int(rng.geometric(0.22)))                     # 2..12, чаще 3–5
    sig=1.2+0.5*np.sqrt(n)
    pts=sorted([(rng.normal(0,sig*0.6),rng.normal(0,sig)) for _ in range(n)],key=lambda p:p[0]*p[0]+p[1]*p[1])
    main=lst[rng.integers(len(lst))]
    for i,(dy,dx) in enumerate(pts):
        sp=main if rng.random()<0.8 else lst[rng.integers(len(lst))]
        w=rng.uniform(18,28)*SC*(1.15-0.35*i/max(n-1,1))
        items.append(((y+dy)*K,(x+dx)*K,sp,w,'tree_g'))
edge=nd.binary_dilation(fz,iterations=3)&~(fd>1.5)&land&~imp
for y,x in sparse(edge&(rng.random(edge.shape)<0.15),13):
    grove(y,x,S_PINE if nearmt[y,x] else (S_OLV+S_MAQ if south[y,x] else S_OAK+S_BUSH),8)
hb=hill&~fz
for y,x in sparse(hb&(rng.random(hb.shape)<0.12),30):
    grove(y,x,S_MAQ+S_OLV if south[y,x] else S_BUSH+S_OAK)
pl=land&~fz&~hill&~mtn&~imp
for y,x in sparse(pl&(rng.random(pl.shape)<0.02),45):
    grove(y,x,S_OAK+S_BUSH if not south[y,x] else S_OLV+CYP[:0]+S_MAQ)
import os
if os.environ.get('LM'):
    lx,ly,lr=map(float,os.environ['LM'].split(','))
    items=[it for it in items if ((it[1]/K+X0-lx)**2+((it[0]/K+Y0-ly)*1.4)**2)>lr*lr]
CAP=float(os.environ.get('CAP','0'))          # 0 — без бюджета
CATS=['massif_s','sum1','massif_l','hill','rock','tree']
cat=lambda k: 'tree' if k.startswith('tree') else k
gc_cache={}
def prep(y,x,sp,w,kind):
    if kind.startswith('massif'):
        im,ax,ay=sp; im=tint(im,ground_at(int(x),int(y)),0.30,0.04); return im,int(x-ax),int(y-ay)
    sp=sp.resize((int(w),max(1,int(sp.height*w/sp.width))),Image.LANCZOS); gc=ground_at(int(x),int(y))
    if kind=='sum1': sp=fade_bottom(tint(sp,gc,0.35,0.05),0.30); anc=0.82
    elif kind=='rock': sp=fade_bottom(tint(sp,gc,0.45,0.1),0.25); anc=0.85
    elif kind=='hill': sp=tint(sp,gc,0.55,0.25,False); anc=0.6
    else: sp=tint(sp,gc,0.25,0.05,False); anc=0.92
    return sp,int(x-sp.width/2),int(y-sp.height*anc)
Hs,Ws=G.size[1],G.size[0]
PRI={'massif_s':0,'sum1':1,'massif_l':2,'tree_c':3,'tree_b':4,'hill':5,'tree_mt':6,'rock':7,'tree_g':8}
CAPK={'massif_s':9,'sum1':9,'massif_l':CAP+0.12,'tree_c':CAP+0.05,'tree_b':CAP,'hill':CAP,'tree_mt':CAP,'rock':CAP,'tree_g':CAP-0.05}
cov=np.zeros((Hs,Ws),np.float32)
landS=np.asarray(Image.fromarray(land.astype(np.uint8)*255).resize((Ws,Hs))).astype(np.float32)/255
R_=int(14*K)
COAST=os.environ.get('COAST')=='1'
_g=np.asarray(G0).astype(np.float32)
seaV=(_g[...,2]>_g[...,0]+18)&(_g[...,2]>_g[...,1]-5)          # море по цвету подложки = видимый контур
seaV=nd.binary_opening(seaV,iterations=2)
landV=~seaV; landSafe=nd.binary_erosion(landV,iterations=3)
landSoft=np.clip(nd.gaussian_filter(landV.astype(np.float32),1.2)*1.6-0.3,0,1)
def sea_hit(im,px,py):
    a=np.asarray(im)[...,3]>60
    ys,xs=slice(max(0,py),min(Hs,py+a.shape[0])),slice(max(0,px),min(Ws,px+a.shape[1]))
    if ys.stop<=ys.start or xs.stop<=xs.start: return 1.0
    sub=a[ys.start-py:ys.stop-py,xs.start-px:xs.stop-px]
    out=a.sum()-sub.sum()                                         # что за краем кадра — не считаем морем
    return (sub&~landSafe[ys,xs]).sum()/max(a.sum()-out,1)
def fit_coast(it,im,px,py):
    if not COAST or sea_hit(im,px,py)<0.004: return im,px,py
    y,x=it[0],it[1]
    fx,fy=x-px,y-py                                               # точка подошвы внутри картинки
    for sc in (0.8,0.65,0.5):
        im2=im.resize((max(4,int(im.width*sc)),max(4,int(im.height*sc))),Image.LANCZOS)
        px2,py2=int(x-fx*sc),int(y-fy*sc)
        if sea_hit(im2,px2,py2)<0.004: return im2,px2,py2
    return None
kept=[]
for it in sorted(items,key=lambda t:PRI[t[4]]):
    y,x,sp,w,kind=it
    im,px,py=prep(*it)
    r_=fit_coast(it,im,px,py)
    if r_ is None: continue
    im,px,py=r_
    if CAP>0:
        y0,y1,x0,x1=max(0,int(y)-R_),min(Hs,int(y)+R_),max(0,int(x)-R_),min(Ws,int(x)+R_)
        lw=landS[y0:y1,x0:x1].sum()
        if lw>0 and cov[y0:y1,x0:x1].sum()/lw>CAPK[kind]: continue
    a=(np.asarray(im)[...,3]>80)
    ys,xs=slice(max(0,py),min(Hs,py+a.shape[0])),slice(max(0,px),min(Ws,px+a.shape[1]))
    if ys.stop>ys.start and xs.stop>xs.start:
        cov[ys,xs]=np.maximum(cov[ys,xs],a[ys.start-py:ys.stop-py,xs.start-px:xs.stop-px])
    kept.append((y,kind,im,px,py))
covk={c:np.zeros((Hs,Ws),bool) for c in CATS}
for y,kind,im,px,py in sorted(kept,key=lambda t:t[0]):
    if COAST:                                                     # страховка: ничто не заходит за контур
        a_=np.asarray(im).astype(np.float32); h_,w_=a_.shape[:2]
        ys,xs=slice(max(0,py),min(Hs,py+h_)),slice(max(0,px),min(Ws,px+w_))
        m_=np.ones((h_,w_),np.float32); m_[ys.start-py:ys.stop-py,xs.start-px:xs.stop-px]=landSoft[ys,xs]
        a_[...,3]*=m_; im=Image.fromarray(a_.astype(np.uint8),'RGBA')
    G.alpha_composite(im,(px,py))
    a=(np.asarray(im)[...,3]>80); ys,xs=slice(max(0,py),min(Hs,py+a.shape[0])),slice(max(0,px),min(Ws,px+a.shape[1]))
    if ys.stop>ys.start and xs.stop>xs.start:
        covk[cat(kind)][ys,xs]|=a[ys.start-py:ys.stop-py,xs.start-px:xs.stop-px]
L_=landS>0.5; tot=np.zeros_like(L_)
for c in CATS: tot|=covk[c]
print('покрытие суши:',' '.join(f"{c}={(covk[c]&L_).sum()/L_.sum():.0%}" for c in CATS),f"| всего={(tot&L_).sum()/L_.sum():.0%} | объектов {len(kept)} из {len(items)}")
loc=nd.uniform_filter(tot.astype(np.float32),int(30*K))/np.maximum(nd.uniform_filter(L_.astype(np.float32),int(30*K)),1e-3)
np.save(OUT+'.loc.npy',np.where(L_,loc,np.nan))
if COAST:
    edge=landV&~nd.binary_erosion(landV,iterations=2)
    Gc=np.asarray(G).astype(np.float32); Gc[edge,:3]=Gc[edge,:3]*0.35+np.array([30,40,45])*0.65
    G=Image.fromarray(Gc.astype(np.uint8),'RGBA')
dr_=_D.Draw(G)
COL={'город':(200,30,30),'крепость':(60,60,60),'монастырь':(240,200,40),'деревня':(250,250,250)}
for s_ in SET:
    px_,py_=(s_['x']-X0)*K,(s_['y']-Y0)*K; r_=7 if s_['type']=='город' else 5
    dr_.rectangle((px_-r_,py_-r_,px_+r_,py_+r_),fill=COL[s_['type']]+(255,),outline=(0,0,0,255),width=2)
G.convert('RGB').save(OUT,quality=88)

