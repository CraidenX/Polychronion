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
const layout = vm.runInNewContext(source.slice(start, end) + '\n({stateLabelLayout,stateLabelConflicts,stateLabelFrame,stateLabelProject})', {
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
const entries = Object.entries(map.lfit.st).map(([f,t]) => {
  const pp = map.provs.filter(p => p[0] >= 0 && p[6] === f).sort((a,b)=>b[3]-a[3]);
  return { f, curve:t, name:t.t, short:t.t.split(' ')[0],
    area:pp.reduce((s,p)=>s+p[3],0), anchors:pp.slice(0,8).map(p=>[p[1],p[2],p[3]]) };
});
function verify(bounds,z,v,minimum) {
  const labels = layout.stateLabelLayout(ctx,entries,bounds,z,v,owner);
  assert.ok(labels.length>=minimum, 'too few labels at zoom '+z+': '+labels.length);
  assert.equal(new Set(labels.map(p=>p.f)).size,labels.length);
  for (let i=0;i<labels.length;i++) {
    const p=labels[i];
    assert.ok(p.fs>=8.5 && p.fs<=30);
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


// Actual map: a pan/zoom sequence must not reflow on every camera frame.
const temporal = {}, bounds = [0,0,1000,540], v0 = {x:-30,y:-20};
const frame = (t,z,v) => {
  const out=layout.stateLabelFrame(ctx,temporal,entries,bounds,z,v,owner,t);
  for(let i=0;i<out.visible.length;i++) {
    assert.equal(layout.stateLabelConflicts(out.visible[i],out.visible.slice(0,i)),false);
    assert.ok(out.visible[i].opacity>0&&out.visible[i].opacity<=1);
  }
  return out;
};
frame(0,0.22,v0);
const before=temporal.targets.get('byz');
assert.ok(before,'initial player placement');
for(let i=1;i<=12;i++) frame(i*16,0.22+i*0.0002,{x:v0.x+i,y:v0.y});
assert.equal(temporal.layoutCount,1,'tiny camera movements must not reflow');
const v1={x:v0.x+12,y:v0.y};
frame(400,0.2224,v1);
assert.equal(temporal.layoutCount,2,'settled camera should reflow once');
assert.equal(temporal.targets.get('byz'),before,'stable player label should keep its world anchor');
const projected=layout.stateLabelProject(before,0.22,{x:v0.x+10,y:v0.y+5});
assert.ok(Math.abs(projected.gl[0][1]-before.p.gl[0][1]-10)<1e-8);
assert.ok(Math.abs(projected.gl[0][2]-before.p.gl[0][2]-5)<1e-8);
assert.equal(projected.fs,before.p.fs,'panning must not resize labels');
// Synthetic map: newly visible names fade in; replaced names fade out first.
const synthetic={}, world=[{f:'byz',name:'A',short:'A',area:100000,anchors:[[200,150,100000]]}];
const all=()=> 'byz', box=[0,0,600,400], view={x:0,y:0};
layout.stateLabelFrame(ctx,synthetic,world,box,1,view,all,0);
const moved=[{...world[0],name:'B',short:'B'}];
layout.stateLabelFrame(ctx,synthetic,moved,box,1,view,all,16);
assert.equal(synthetic.active.get('byz').ref.p.gl[0][0],'A');
assert.ok(synthetic.active.get('byz').alpha<1&&synthetic.active.get('byz').alpha>0);
for(let t=32;t<=240;t+=16)layout.stateLabelFrame(ctx,synthetic,moved,box,1,view,all,t);
assert.equal(synthetic.active.get('byz').ref.p.gl[0][0],'B');
assert.ok(synthetic.active.get('byz').alpha<1,'new name should fade in');
for(let t=256;t<=500;t+=16)layout.stateLabelFrame(ctx,synthetic,moved,box,1,view,all,t);
assert.equal(synthetic.active.get('byz').alpha,1);
console.log('OK: temporal labels, camera hysteresis, world anchoring, fade-out/fade-in, no transition collisions');
