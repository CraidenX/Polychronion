// Test the actual label layout functions without a DOM or external dependencies.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'tools/src/6_ui/50_map_features.js'), 'utf8');
const start = source.indexOf('const STATE_LABEL =');
const end = source.indexOf('function labelsDraw(', start);
assert.ok(start >= 0 && end > start);
const layout = vm.runInNewContext(source.slice(start, end) + '\n({stateLabelLayout,stateLabelConflicts,stateLabelFrame,stateLabelProject,stateLabelEnvelopeConflicts,stateLabelName,stateLabelShort})', {
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  smooth01: v => { v=Math.max(0,Math.min(1,v)); return v*v*(3-2*v); }
});
const ctx = {font: '', measureText(c) {
  const fs = Number(this.font.match(/([\d.]+)px/)[1]);
  return {width: fs * (c === ' ' ? 0.33 : 0.68), actualBoundingBoxAscent: fs * 0.5,
    actualBoundingBoxDescent: fs * 0.35};
}};
const map = JSON.parse(fs.readFileSync(path.join(root, 'tools/build_inputs/map-data.json')));
const zlib = require('node:zlib');
// Decode the real RGB province raster (PNG filters 0–4).
function decodeIds() {
  const png = fs.readFileSync(path.join(root, 'ids.png'));
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20);
  assert.equal(png[24], 8); assert.equal(png[25], 2); assert.equal(png[28], 0);
  const chunks = [];
  for (let p = 8; p < png.length;) {
    const n = png.readUInt32BE(p), type = png.toString('ascii', p + 4, p + 8);
    if (type === 'IDAT') chunks.push(png.subarray(p + 8, p + 8 + n));
    p += n + 12;
  }
  const raw = zlib.inflateSync(Buffer.concat(chunks)), stride = w * 3, ids = new Uint16Array(w * h);
  let prev = Buffer.alloc(stride), row = Buffer.alloc(stride), off = 0;
  const paeth = (a,b,c) => { const p = a+b-c, A=Math.abs(p-a), B=Math.abs(p-b), C=Math.abs(p-c); return A<=B&&A<=C?a:B<=C?b:c; };
  for (let y = 0; y < h; y++) {
    const filter = raw[off++];
    assert.ok(filter <= 4);
    for (let x = 0; x < stride; x++) {
      const a = x >= 3 ? row[x-3] : 0, b = prev[x], c = x >= 3 ? prev[x-3] : 0;
      row[x] = raw[off++] + (filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a+b)>>1 : filter === 4 ? paeth(a,b,c) : 0);
    }
    for (let x = 0; x < w; x++) ids[y*w+x] = row[x*3]*256 + row[x*3+1];
    [prev,row] = [row,prev];
  }
  return {w,h,ids};
}
const {w,h,ids} = decodeIds();
const owner = (x,y) => {
  const X = Math.floor(x / map.idsScale), Y = Math.floor(y / map.idsScale);
  if (X<0||Y<0||X>=w||Y>=h) return null;
  return map.provs[ids[Y*w+X]-1]?.[6] || null;
};
const data=fs.readFileSync(path.join(root,'tools/src/2_data.js'),'utf8');
const factions=vm.runInNewContext(data.slice(data.indexOf('const FACTIONS ='),data.indexOf('\n};',data.indexOf('const FACTIONS ='))+3)+'\nFACTIONS');
const entries = Object.entries(map.lfit.st).map(([f,t]) => {
  const pp = map.provs.filter(p => p[0] >= 0 && p[6] === f).sort((a,b)=>b[3]-a[3]);
  return { f, curve:t, name:factions[f].name.toUpperCase(), short:layout.stateLabelShort(f,factions[f].short),
    area:pp.reduce((s,p)=>s+p[3],0), anchors:pp.slice(0,8).map(p=>[p[1],p[2],p[3]]) };
});
function verify(bounds,z,v,minimum) {
  const labels = layout.stateLabelLayout(ctx,entries,bounds,z,v,owner);
  assert.ok(labels.length>=minimum, 'too few labels at zoom '+z+': '+labels.length);
  assert.equal(new Set(labels.map(p=>p.f)).size,labels.length);
  for (let i=0;i<labels.length;i++) {
    const p=labels[i];
    assert.ok(p.fs>=7.5 && p.fs<=34);
    assert.ok(p.box[0]>=bounds[0] && p.box[1]>=bounds[1] && p.box[2]<=bounds[2] && p.box[3]<=bounds[3]);
    assert.equal(layout.stateLabelConflicts(p,labels.slice(0,i)),false,'overlapping state labels');
  }
  assert.deepEqual(labels,layout.stateLabelLayout(ctx,entries,bounds,z,v,owner),'unstable layout');
  console.log('zoom '+z+': '+labels.length+' non-overlapping labels');
  return labels;
}
const overview = verify([0,0,1059.6,579.8],0.2,{x:0,y:0},8);
assert.ok(overview.some(p=>p.f==='byz'),'player label missing');
verify([0,0,1200,750],0.55,{x:-500,y:-100},3);
verify([0,0,1200,750],1.2,{x:-2200,y:-800},1);
verify([0,0,1200,750],4,{x:-7900,y:-3600},0);
console.log('OK: real map, adaptive fonts, unique placements, collision rejection, deterministic output');


// Atlas regression: camera motion, stopping and reversing zoom never rebuild it.
const state={}, v0={x:0,y:0}, bounds=[0,0,map.W*0.2,map.H*0.2];
const frame=(z,v,b=bounds)=>{
  const out=layout.stateLabelFrame(ctx,state,entries,b,z,v,owner,map);
  for(let i=0;i<out.visible.length;i++) {
    assert.equal(layout.stateLabelConflicts(out.visible[i],out.visible.slice(0,i)),false);
    assert.ok(out.visible[i].opacity>0&&out.visible[i].opacity<=1);
  }
  return out.visible;
};
const base=frame(0.2,v0);
const sizes=Object.fromEntries(base.map(p=>[p.f,p.fs]));
console.log('atlas overview: '+base.length+' labels; largest: '+JSON.stringify(Object.entries(sizes).sort((a,b)=>b[1]-a[1]).slice(0,8)));
assert.ok(base.length>=31,'overview lost too many names: '+base.length);
assert.ok(sizes.byz>=12,'Byzantine name too small: '+sizes.byz);
assert.ok(Math.max(...Object.values(sizes))>=15,'missing large labels');
const ref=state.targets.get('byz');
assert.ok(ref);
for(let i=1;i<=12;i++) frame(0.2+i*0.0002,{x:i,y:0});
assert.equal(state.layoutCount,1,'camera must never trigger layout');
assert.equal(state.targets.get('byz'),ref);
const back=frame(0.2,v0);
assert.deepEqual(back,base,'returning to same camera must restore identical labels immediately');
for(const z of [0.18,0.21,0.23,0.20,0.19,0.20]) {
  const first=frame(z,v0), second=frame(z,v0);
  assert.deepEqual(first,second,'stationary camera must not animate');
}
const pan=layout.stateLabelProject(ref,0.2,{x:10,y:5});
assert.ok(Math.abs(pan.gl[0][1]-ref.p.gl[0][1]-10)<1e-8);
assert.ok(Math.abs(pan.gl[0][2]-ref.p.gl[0][2]-5)<1e-8);
assert.equal(pan.fs,ref.p.fs);
assert.equal(state.layoutCount,1);
console.log('OK: fixed atlas, larger typography, pan invariance, reversible zoom, no delayed changes');


// Exhaustive increasing zoom on the entire map, so viewport clipping cannot
// disguise a disappearing name. A visible label must never vanish again.
const sweepState={}, seen=new Map(), samples=240;
let ciliciaAt=null;
for(let i=0;i<=samples;i++){
  const z=0.15*Math.pow(1.6/0.15,i/samples), box=[0,0,map.W*z,map.H*z];
  const labels=layout.stateLabelFrame(ctx,sweepState,entries,box,z,v0,owner,map).visible;
  const now=new Map(labels.map(p=>[p.f,p]));
  for(const [f,alpha] of seen) {
    assert.ok(now.has(f),'label disappeared while zooming in: '+f+' at '+z);
    assert.ok(now.get(f).opacity+1e-8>=alpha,'opacity decreased: '+f+' at '+z);
  }
  for(let n=0;n<labels.length;n++) {
    assert.equal(layout.stateLabelConflicts(labels[n],labels.slice(0,n)),false,'collision at '+z);
    assert.equal(layout.stateLabelEnvelopeConflicts(labels[n],labels.slice(0,n)),false,'envelope collision at '+z);
    seen.set(labels[n].f,labels[n].opacity);
  }
  if(now.has('armenia')&&ciliciaAt===null)ciliciaAt=z;
}
assert.ok(ciliciaAt!==null,'Cilicia never appeared');
assert.ok(seen.size>=40,'too few states over zoom sweep: '+seen.size);
console.log('OK: '+(samples+1)+' increasing zoom samples; '+seen.size+' states; Cilicia visible from '+ciliciaAt.toFixed(3)+'; no disappearance, opacity reversal or overlap');

assert.equal(layout.stateLabelName({area:99999,name:'FULL',short:'SHORT'}),'SHORT');
assert.equal(layout.stateLabelName({area:100000,name:'FULL',short:'SHORT'}),'FULL');
assert.equal(layout.stateLabelShort('byz','Ромеи'),'РОМАНИЯ');
assert.equal(layout.stateLabelShort('byz','Ромеи','Новая Романия'),'НОВАЯ РОМАНИЯ');
const normalize=s=>s.replace(/\s/g,'');
for(const [f,ref] of sweepState.targets) {
  const e=entries.find(e=>e.f===f);
  assert.equal(normalize(ref.p.gl.map(g=>g[0]).join('')),normalize(layout.stateLabelName(e)),f+' inconsistent map name');
}
console.log('OK: single area-based name per state, independent of scale');
