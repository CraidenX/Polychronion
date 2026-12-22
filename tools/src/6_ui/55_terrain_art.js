// Terrain 2D 0.9.5. Self-contained so the atlas worker and Canvas fallback
// execute the same code. No DOM access at module load (headless simulation).
function terrainArt95(make) {
 const X=c=>c.getContext('2d'),clamp=(v,a=0,b=255)=>Math.max(a,Math.min(b,v));
 const smooth71=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
function rng(seed){return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}
function blot(x,px,py,rx,ry,col,alpha){x.save();x.translate(px,py);x.scale(rx,ry);let g=x.createRadialGradient(0,0,0,0,0,1);g.addColorStop(0,'rgba('+col+','+alpha+')');g.addColorStop(.4,'rgba('+col+','+(alpha*.55)+')');g.addColorStop(1,'rgba('+col+',0)');x.fillStyle=g;x.fillRect(-1,-1,2,2);x.restore()}
function periodic(seed,gs){
 const rand=rng(seed),a=Float32Array.from({length:gs*gs},()=>rand()*2-1);
 return (u,v)=>{const xx=u*gs,yy=v*gs,i=Math.floor(xx),j=Math.floor(yy),s=xx-i,t=yy-j,fx=s*s*(3-2*s),fy=t*t*(3-2*t);
 const at=(x,y)=>a[((y%gs+gs)%gs)*gs+((x%gs+gs)%gs)];
 return (at(i,j)*(1-fx)+at(i+1,j)*fx)*(1-fy)+(at(i,j+1)*(1-fx)+at(i+1,j+1)*fx)*fy};
}
function transition95(){
 const n=512,c=make(n,n),x=X(c),im=x.createImageData(n,n),d=im.data;
 const broad=periodic(853,7),dust=periodic(177,43),fine=periodic(317,147),rand=rng(973);
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  const u=i/n,v=j/n,k=(j*n+i)*4,a=broad(u,v),b=dust(u,v),t=fine(u,v);
  const chalk=smooth71(.52+a*.9+b*.44+t*.21),p=b*25+t*22+rand()*12;
  d[k]=110+chalk*58+p;d[k+1]=119+chalk*31+p;d[k+2]=62+chalk*43+p;
  d[k+3]=clamp(170+105*b+91*t+33*a);
 }
 x.putImageData(im,0,0);
 for(let i=0;i<1250;i++){
  const u=rand()*n,v=rand()*n,chip=broad(u/n,v/n)+rand()>.58;
  const r=1+rand()**2*4,lean=(rand()-.5)*r;
  for(const dx of [0,u<10?n:-n])for(const dy of [0,v<10?n:-n]){
   const a=u+dx,b=v+dy;if(a< -10||a>n+10||b< -10||b>n+10)continue;
   if(chip){
    x.fillStyle='rgba(92,74,45,.61)';x.beginPath();x.moveTo(a-r,b);x.lineTo(a+lean,b-r*.77);x.lineTo(a+r,b+.3*r);x.lineTo(a,b+r*.6);x.fill();
    x.fillStyle='rgba(238,221,172,.83)';x.beginPath();x.moveTo(a-r,b);x.lineTo(a+lean,b-r*.77);x.lineTo(a+.5*r,b);x.fill();
   }else{
    x.strokeStyle=i%3?'rgba(61,82,35,.67)':'rgba(217,207,122,.8)';x.lineWidth=1.35;
    x.beginPath();x.moveTo(a-r*.45,b-r);x.lineTo(a,b);x.lineTo(a+lean+.4*r,b-r*1.6);x.stroke();
   }
  }
 }
 return c;
}
// Cut short corners on tributaries only. Keep both network nodes fixed.
function brook168(p){
 const out=[p[0],p[1]];
 for(let i=2;i<p.length-2;i+=2){
  for(const d of [-2,2]){
   const dx=p[i+d]-p[i],dy=p[i+d+1]-p[i+1];
   const t=Math.min(.22,.62/(Math.hypot(dx,dy)||1));
   out.push(p[i]+t*dx,p[i+1]+t*dy);
  }
 }
 out.push(p.at(-2),p.at(-1));
 return out;
}
function banks95(reach){
 const {p,w,b,joined}=reach;
 const samples=[],rand=rng(Math.round(p[0]*8192+p[1]*71)),phase=rand()*6.28;
 let distance=0;
 for(let i=2;i<p.length;i+=2){
  const prev=Math.max(0,i-4),next=Math.min(p.length-2,i+2);
  const n=Math.max(2,Math.ceil(Math.hypot(p[i]-p[i-2],p[i+1]-p[i-1])/.38));
  for(let j=i===2?0:1;j<=n;j++){
   const t=j/n,u=1-t;
   const at=k=>p[i-2+k]*u*u*(1+2*t)+p[i+k]*t*t*(1+2*u)+.5*u*t*(u*(p[i+k]-p[prev+k])-t*(p[next+k]-p[i-2+k]));
   const x=at(0),y=at(1),last=samples.at(-1);
   if(last)distance+=Math.hypot(x-last.x,y-last.y);
   samples.push({x,y,d:distance});
  }
 }
 if(!b){
  // Lateral flow varies continuously in world space, dying out at junctions.
  const path=new Path2D();
  let prev=samples[0];
  for(let i=0;i<samples.length;i++){
   const a=samples[i],next=samples[i+1]||a;
   const dx=next.x-prev.x,dy=next.y-prev.y;
   const sway=(.105*Math.sin(a.d*1.35+phase)+.036*Math.sin(a.d*3.1))*smooth71(Math.min(a.d,distance-a.d)/1.3);
   const shift=sway/(Math.hypot(dx,dy)||1);
   prev={x:a.x,y:a.y};a.x-=dy*shift;a.y+=dx*shift;
   path[i?'lineTo':'moveTo'](a.x,a.y);
  }
  reach.path=path;
 }
 const shapes=Array.from({length:5},()=>new Path2D()),glints=new Path2D(),far=shapes.map(()=>[]);

 for(let i=0;i<samples.length;i++){
  const {x,y,d}=samples[i],a=samples[Math.max(0,i-1)],c=samples[Math.min(samples.length-1,i+1)];
  const len=Math.hypot(c.x-a.x,c.y-a.y)||1,nx=(a.y-c.y)/len,ny=(c.x-a.x)/len;
  const bend=clamp(((x-a.x)*(c.y-y)-(y-a.y)*(c.x-x))*15,-1,1);
  const r=w*(b?.092:.103)*(1+.17*Math.sin(d*.79+phase)+.095*Math.sin(d*2.6+phase)+.065*(rand()-.5));
  const shoal=.15+.12*Math.sin(d*1.6+phase),drift=.22*Math.sin(d*.94+phase)-.28*bend;
  const bank=(.12+.105*Math.sin(d*1.31+phase)+.08*rand())*(b?1:.58);
  const end=Math.min(joined?.[0]?Infinity:d,joined?.[1]?Infinity:distance-d);
  const taper=.28+.72*smooth71(end/(r+(b?.55:1.55)));
  const widths=[r+bank+(b?.16:.23),r+bank*(b?.65:.42),r,r*(.75-shoal*.65),r*(.36+.14*Math.cos(d*1.35))].map(q=>q*taper);
  for(let j=0;j<5;j++){
   const offset=taper*(j<2?(rand()-.5)*.11+(!b?.085*Math.sin(d*2+phase):0):j===2?0:r*drift*(j===3?.67:1));
   const l=offset+widths[j],h=offset-widths[j];
   shapes[j][i?'lineTo':'moveTo'](x+nx*l,y+ny*l);far[j].push(x+nx*h,y+ny*h);
  }
  if(rand()<(b?.105:.16)&&taper>.9){
   for(let h=0;h<3;h++){
    const g=r*(rand()*1.25-.64),along=(rand()-.5)*.54;
    const px=x+nx*g+ny*along,py=y+ny*g-nx*along;
    const len=(.04+.22*rand())*(b?1:.6);
    glints.moveTo(px-ny*len,py+nx*len);
    glints.lineTo(px+nx*.036,py+ny*.036);glints.lineTo(px+ny*len,py-nx*len);glints.closePath();
   }
  }
 }
 shapes.forEach((path,j)=>{const a=far[j];for(let i=a.length-2;i>=0;i-=2)path.lineTo(a[i],a[i+1]);path.closePath()});
 return {shapes,glints};
}
// A small seamless wash shared by all reaches. Color and transparency
// vary in map space, so the grain does not slide across the banks.
let washes95;
function riverPigments95(x){
 const cloud=periodic(1705,6),ripples=periodic(431,34),flecks=periodic(873,104);
 return [[95,114,52,48],[185,165,104,102],[103,158,142,255],[62,131,144,177],[38,86,113,139]].map(([r,g,b,a],j)=>{
  const tile=make(256,256),c=X(tile),im=c.createImageData(256,256);
  for(let i=0;i<65536;i++){
   const u=(i%256)/256,v=(i>>8)/256,n=cloud(u,v),m=ripples(u,v),f=flecks(u,v);
   const p=n*25+m*18+f*10;
   im.data[i*4]=r+p;im.data[i*4+1]=g+p;im.data[i*4+2]=b+p;
   im.data[i*4+3]=j===2?255:a*(.86+.68*n+.48*m+.23*f);
  }
  c.putImageData(im,0,0);
  const pattern=x.createPattern(tile,'repeat');pattern.setTransform(new DOMMatrix().scale((9+j*.63)/256));
  return pattern;
 });
}
function watercolor95(x,visible,z,k){
 const fade=smooth71((z-1)/4);
 for(const r of visible)r.paint??=banks95(r);
 if(!visible.length)return;
 const colors=washes95??=riverPigments95(x);
 for(let j=0;j<5;j++){
  x.fillStyle=colors[j];x.globalAlpha=[.92,.84,.99,.87,.7][j];
  for(const r of visible)x.fill(r.paint.shapes[j]);
  if(j===2){
   // Continuous thalweg across joins, including subpixel tributaries.
   x.globalAlpha=1;x.strokeStyle=colors[2];
   for(const r of visible){x.lineWidth=Math.max(1.35/k,r.w*(r.b?.092:.056));x.stroke(r.path)}
  }
  if(j===3){
   x.strokeStyle=colors[3];
   for(const r of visible){if(!r.b)continue;x.lineWidth=r.w*.074;x.stroke(r.path)}
  }
 }
 x.fillStyle='rgba(225,239,209,.76)';x.globalAlpha=fade;
 for(const r of visible)x.fill(r.paint.glints);
 x.globalAlpha=1;
}
 // Widths in the lab were expressed at two backing pixels per CSS pixel.
 // Geometry here stays in world units. Cache the original paths by polyline.
 const reaches=new WeakMap();
 function rivers(ctx,lines,x0,y0,x1,y1,z,dpr,v,curve){
  const visible=[];
  for(const line of lines){
   const b=line.bb;
   if(b[2]<x0-6||b[0]>x1+6||b[3]<y0-6||b[1]>y1+6||line.a.length<4)continue;
   let r=reaches.get(line.a);
   if(!r){
    const path=new Path2D();if(line.b)curve(path,line.a,0,0,1);
    r={p:line.b?line.a:brook168(line.a),b:line.b,w:line.w,path,joined:line.joined};reaches.set(line.a,r);
   }
   visible.push(r);
  }
  ctx.save();
  ctx.setTransform(z*dpr,0,0,z*dpr,v.x*dpr,v.y*dpr);
  ctx.lineCap=ctx.lineJoin='round';
  watercolor95(ctx,visible.sort((a,b)=>a.w-b.w),z,z*dpr);
  ctx.restore();
 }

 // Per-variant silhouettes, not a full-resolution height map of the world.
 const profiles=new Map(),shadows=new Map();
 let texture,sample;
 function profile(m,sets,atlas){
  const key=m.set+':'+m.v;
  if(profiles.has(key))return profiles.get(key);
  sample??=make(96,96);
  const c=sample.getContext('2d',{willReadFrequently:true});
  c.clearRect(0,0,96,96);c.drawImage(atlas,...sets[m.set].r[m.v].slice(0,4),0,0,96,96);
  const data=c.getImageData(0,0,96,96).data;
  const foot=make(96,112),ctx=X(foot),im=ctx.createImageData(96,112),z=new Uint8Array(96*96);
  const hill=['hill','pass'].includes(sets[m.set].kind),bases=new Uint8Array(96);
  for(let i=0;i<96;i++){
   let base=95,top=0;
   while(base>=0&&data[(base*96+i)*4+3]<38)base--;
   while(top<=base&&data[(top*96+i)*4+3]<45)top++;
   if(base<=top)continue;
   bases[i]=base;
   const span=base-top+1;
   for(let j=top;j<=base;j++){
    const a=data[(j*96+i)*4+3]/255,t=(base-j)/span;
    z[j*96+i]=255*a*Math.min(1,span/60)*(hill?.24*Math.sin(t*Math.PI):t);
   }
   // Follow both shoulders of a pass. Keep the tower and trail clear.
   if(sets[m.set].kind==='pass'){
    const flank=smooth71((Math.abs(i-48)-10)/24);
    for(let j=top;j<=base;j++){
     const a=data[4*(96*j+i)+3]/255;
     const slope=smooth71((j-top)/span*1.5);
     im.data[4*(96*j+i)+3]=flank*a*(62+105*slope);
    }
   }
   const radius=Math.min(15,span*.36);
   for(let j=Math.max(top,Math.floor(base-radius));j<base+radius;j++){
    const t=(j-base)/radius;
    const center=sets[m.set].kind==='pass'?smooth71(Math.abs(i-48)/25):1;
    const k=4*(96*j+i)+3;
    im.data[k]=Math.max(im.data[k],188*(1-smooth71(Math.abs(t)))*Math.min(1,span/20)*center);
   }
  }
  ctx.putImageData(im,0,0);
  const result={foot,z,bases};profiles.set(key,result);return result;
 }
 function shade(ctx,m,atlas,r,x,y,w,h,an){
  const key=m.set+':'+m.v;
  let tile=shadows.get(key);
  if(!tile){
   const single=m.set.startsWith('tree_s_');
   let u=60,v=(an+.12)*48+10;
   if(single){
    sample??=make(96,96);
    const c=sample.getContext('2d',{willReadFrequently:true});
    c.clearRect(0,0,48,48);c.drawImage(atlas,...r.slice(0,4),0,0,48,48);
    const d=c.getImageData(0,0,48,48).data;
    for(let j=47;j>=26;j--){
     let n=0,sum=0;
     for(let i=14;i<34;i++)if(d[(j*48+i)*4+3]>165){sum+=i+.5;n++}
     if(n){u=12+2*sum/n;v=j+10.5;break}
    }
   }
   tile=make(144,80);
   const c=X(tile);
   c.save();c.translate(u,v);c.transform(1,0,-.32,-.21,0,0);
   c.globalAlpha=.34;c.drawImage(atlas,...r.slice(0,4),12-u,20-2*v,96,96);
   c.restore();c.globalCompositeOperation='source-in';c.fillStyle='#242c22';c.fillRect(0,0,144,80);
   c.globalCompositeOperation='source-over';
   blot(c,u+6,v+1,single?35:49,single?8:12,'35,40,26',.36);
   blot(c,u,v,single?19:36,single?4:7,'30,30,18',single?.62:.35);
   shadows.set(key,tile);
  }
  ctx.drawImage(tile,x-w/8,y-h*10/48,w*1.5,h*80/48);
 }
 // Tiny fragments stay within the painted slope. Sample from the same
 // sprite seed on both sides of tile boundaries, independent of resolution.
 const chips=new Map();
 function scree(c,p,sets,atlas,L){
  const bank=sets.lego_rock?.r;
  if(!bank||!bank.length||p.m.c||['hill','pass'].includes(sets[p.m.set].kind)||L<6)return;
  const {bases}=profile(p.m,sets,atlas);
  const roll=rng(Math.imul(Math.round(p.x*16),73531)^Math.round(p.m.y*32));
  c.save();c.globalAlpha=L===6?.26:.48;
  for(let i=0;i<Math.ceil(p.w*.12);i++){
   const j=8+Math.floor(roll()*80),width=.82+roll()*.51;
   const r=bank[Math.floor(roll()*bank.length)],height=width*r[3]/r[2];
   if(bases[j]<25)continue;
   const x=p.x0+p.w*j/96,y=p.y0+p.h*bases[j]/96;
   if(!chips.has(r)){
    const chip=make(40,Math.max(1,Math.round(40*r[3]/r[2])));
    X(chip).drawImage(atlas,...r.slice(0,4),0,0,chip.width,chip.height);
    chips.set(r,chip);
   }
   c.drawImage(chips.get(r),x-width/2,y-height,width,height);
  }
  c.restore();
 }
 const groups=new WeakMap();
 function grove(s,peaks,sets,atlas){
  if(groups.has(s))return groups.get(s);
  const sr=sets[s.set].r[s.v],height=s.w*sr[3]/sr[2];
  const near=peaks.filter(p=>Math.abs(p.x-s.x)<(p.w+s.w)*.5&&s.y>p.y0-height&&s.y<p.y0+p.h+height);
  function slope(x,y){
   let level=0;
   for(const p of near){
    const i=Math.floor((x-p.x0)*96/p.w),j=Math.floor((y-p.y0)*96/p.h);
    if(i>=0&&i<96&&j>=0&&j<96)level=Math.max(level,profile(p.m,sets,atlas).z[j*96+i]);
   }
   return level;
  }
  const grade=Math.max(slope(s.x,s.y),slope(s.x-s.w*.38,s.y),slope(s.x+s.w*.38,s.y));
  const canopy=sets[s.set].kind==='forest';
  if(grade<(canopy?30:14)||s.c||s.set.startsWith('tree_s_')){
   const result=grade>145&&!s.c?[]:[s];groups.set(s,result);return result;
  }
  const set='tree_s_'+(s.set.endsWith('fir')?'pine':s.set.endsWith('olv')?'olv':'oak');
   const roll=rng(Math.imul(Math.round(s.x*16),73856093)^Math.imul(Math.round(s.y*16),19349663)^s.v);
   const nearby=[],count=canopy?8+Math.floor(roll()*6):3+Math.floor(roll()*2);
   const angle=roll()*Math.PI,dx=.2*Math.cos(angle),dy=.14*Math.sin(angle);
   for(let tries=0;tries<count*6&&nearby.length<count;tries++){
    const side=roll()<.6?1:-1,theta=roll()*Math.PI*2,r=Math.sqrt(roll());
    const u=side*dx+Math.cos(theta)*r*(canopy?.32:.41);
    const v=side*dy+Math.sin(theta)*r*.26;
    const width=s.w*(canopy?.114+.052*roll():.25+.1*roll());
    if(Math.abs(u)+width/(2*s.w)>.5||Math.abs(v)>.27)continue;
    const kind=s.set==='tree_can_mix'&&roll()<.35?'tree_s_pine':set;
    const n=sets[kind]?.r.length;
    if(!n)continue;
    const x=s.x+u*s.w,y=s.y+v*height;
    if(nearby.some(p=>Math.hypot(p.x-x,(p.y-y)*1.32)<.35*(p.w+width)))continue;
    if(Math.max(slope(x,y),slope(x-width*.4,y),slope(x+width*.4,y))>68)continue;
    const variant=Math.floor(roll()*n);
    nearby.push({...s,set:kind,v:variant,r:sets[kind].r[variant],an:sets[kind].anchor,x,y,w:width});
   }
   groups.set(s,nearby);return nearby;
 }
 let apron;
 function paint(c,q,sets,atlas,L,x0,y0,x1,y1,draw){
  const peaks=[],trees=[],passes=[];
  for(const m of q){
   const st=sets[m.set],r=st.r[m.v],h=m.w*r[3]/r[2],x=m.x-m.w/2,y=m.y-h*st.anchor;
   if(['mountain','impass','hill','pass'].includes(st.kind)){
    peaks.push({m,x:m.x,w:m.w,h,x0:x,y0:y});
   }
   if(x>x1+4||x+m.w*1.45<x0||y>y1+4||y+h*1.5<y0)continue;
   if(m.set.startsWith('tree_'))trees.push(m);
   else if(st.kind==='pass')passes.push(m);
   else draw(c,m,L,x0,y0,x1,y1);
  }
  // The saddle and tower must stay legible in front of adjoining ridges.
  for(const m of passes)draw(c,m,L,x0,y0,x1,y1);
  const visible=peaks.filter(p=>p.x0<x1&&p.x0+p.w>x0&&p.y0<y1&&p.y0+p.h*1.17>y0);
  if(visible.length){
   texture??=transition95();
   apron??=make(c.canvas.width,c.canvas.height);
   const a=X(apron);
   a.setTransform(1,0,0,1,0,0);a.clearRect(0,0,apron.width,apron.height);
   a.setTransform(c.getTransform());
   for(const p of visible){
    const {foot}=profile(p.m,sets,atlas);
    a.drawImage(foot,p.x0,p.y0,p.w,p.h*112/96);
   }
   // Let the underlying soil show through the lower edge before adding grain.
   c.save();c.setTransform(1,0,0,1,0,0);
   c.globalCompositeOperation='destination-out';c.globalAlpha=.38;
   c.drawImage(apron,0,0);c.restore();
   a.globalCompositeOperation='source-in';
   const pat=a.createPattern(texture,'repeat');
   pat.setTransform(new DOMMatrix().scale(21/512));
   a.fillStyle=pat;a.fillRect(x0-1,y0-1,x1-x0+2,y1-y0+2);
   a.globalCompositeOperation='source-over';
   c.save();c.setTransform(1,0,0,1,0,0);c.globalAlpha=.83;c.drawImage(apron,0,0);c.restore();
   for(const p of visible)scree(c,p,sets,atlas,L);
  }
  const list=[];
  for(const tree of trees)list.push(...grove(tree,peaks,sets,atlas));
  for(const m of list.sort((a,b)=>a.y-b.y)){
   if(passes.some(p=>Math.abs(p.x-m.x)<3&&Math.abs(p.y-m.y)<3))continue;
   const st=sets[m.set],r=st.r[m.v],h=m.w*r[3]/r[2];
   shade(c,m,atlas,r,m.x-m.w/2,m.y-h*st.anchor,m.w,h,st.anchor);
   draw(c,m,L,x0,y0,x1,y1);
  }
 }
 return {rivers,paint,soil:()=>texture??=transition95()};
}
const mapArt95=terrainArt95((w,h)=>{
 const c=document.createElement('canvas');c.width=w;c.height=h;return c;
});
