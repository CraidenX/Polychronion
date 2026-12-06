# Временные бесснежные вершины из снежных (пока нет своего листа): снег → бурая скала и сухая трава, высота ×0.72.
import glob, os, numpy as np
from PIL import Image
from scipy import ndimage as nd
rng=np.random.default_rng(2); os.makedirs('art/parts_summits_low',exist_ok=True)
for i,f in enumerate(sorted(glob.glob('art/parts_summits/peak_*.png'),key=lambda s:int(s.split('_')[-1][:-4]))):
    a=np.asarray(Image.open(f).convert('RGBA')).astype(np.float32); rgb=a[...,:3]/255
    mx=rgb.max(2); mn=rgb.min(2); sat=(mx-mn)/(mx+1e-6); lum=rgb@np.array([0.3,0.59,0.11])
    snow=np.clip((lum-0.62)/0.2,0,1)*np.clip((0.25-sat)/0.15,0,1)
    n=nd.gaussian_filter(rng.standard_normal(lum.shape),2); n=(n-n.min())/(n.max()-n.min())
    rep=(np.array([0.62,0.58,0.30])*(n[...,None]>0.5)+np.array([0.66,0.58,0.46])*(n[...,None]<=0.5))*(0.55+0.55*lum[...,None])
    a[...,:3]=np.clip((rgb*(1-snow[...,None])+rep*snow[...,None])*np.array([1.03,1.0,0.9]),0,1)*255
    im=Image.fromarray(a.astype(np.uint8),'RGBA'); im.resize((im.width,int(im.height*0.72)),Image.LANCZOS).save(f'art/parts_summits_low/peak_{i}.png')
