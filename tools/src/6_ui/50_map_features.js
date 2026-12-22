/* --- подкраска спрайтов под землю (G1): вариант спрайта с цветом тона земли у подножия (mktone.py, 8 тонов), с сохранением яркости:
   у подножия ~60 %, к вершине ~15 %, снег не трогаем. Варианты делаются один раз по требованию и хранятся (не больше ~400) --- */
const TINT = { c: new Map() };
// U8: сепия (обесцвечивание 70 %, тёплый тон) — спрайты полосы за краем карты
function sepiaPx(d) { for (let o = 0; o < d.length; o += 4) { const l = d[o] * 0.3 + d[o + 1] * 0.59 + d[o + 2] * 0.11; d[o] = Math.min(255, d[o] * 0.3 + 0.7 * (l * 1.07 + 15)); d[o + 1] = Math.min(255, d[o + 1] * 0.3 + 0.7 * (l * 0.95 + 8)); d[o + 2] = d[o + 2] * 0.3 + 0.7 * l * 0.76; } }
function tintCanvas(src, sx, sy, sw, sh, col, an, tb, sat, rel) {
  const T0 = tb ? tb[0] : 0.15, T1 = tb ? tb[1] : 0.6;   // сила подкраски: вершина и подножие (у деревьев слабее)
  const c = document.createElement('canvas'); c.width = sw; c.height = sh; const x = c.getContext('2d');
  const cpu = src === TSP.atlas && TSP.pxc;   // копия атласа в обычной памяти: чтение пикселей без медленной выгрузки из видеопамяти
  if (rel && !col) col = [0.6, 0.56, 0.36];   // холм-выступ без тона — средний цвет земли
  if (!col || !cpu) { x.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh); if (!col) return c; }
  const im = cpu ? TSP.pxc.getImageData(sx, sy, sw, sh) : x.getImageData(0, 0, sw, sh), d = im.data, cl = col[0] * 0.3 + col[1] * 0.59 + col[2] * 0.11 + 1e-4;
  if (rel && col !== 'S') { for (let o = 0; o < d.length; o += 4) { const k = 1 + (d[o] / 255 - 0.5) * rel, q = (d[o + 1] / 255 - 0.5) * 2; d[o] = 255 * Math.min(1, col[0] * k * (1 + 0.22 * q)); d[o + 1] = 255 * Math.min(1, col[1] * k * (1 + 0.3 * q)); d[o + 2] = 255 * Math.min(1, col[2] * k * (1 + 0.16 * q));   /* R — светотень, G — травяная фактура (mkhills.py) */ } x.putImageData(im, 0, 0); return c; }   // холм — выступ земли: её цвет × светотень
  if (col === 'S') { sepiaPx(d); x.putImageData(im, 0, 0); return c; }   // U8: полоса за краем карты
  if (sat != null && sat !== 1) for (let o = 0; o < d.length; o += 4) { const l = d[o] * 0.3 + d[o + 1] * 0.59 + d[o + 2] * 0.11; d[o] = l + (d[o] - l) * sat; d[o + 1] = l + (d[o + 1] - l) * sat; d[o + 2] = l + (d[o + 2] - l) * sat; }   // V6: холмы и кочки бледнее
  for (let yy = 0; yy < sh; yy++) {
    const t = clamp(((yy + 0.5) / sh - 0.15) / Math.max(0.2, an - 0.15), 0, 1), w0 = T0 + (T1 - T0) * t * t * (3 - 2 * t);
    for (let xx = 0; xx < sw; xx++) {
      const o = (yy * sw + xx) * 4; if (!d[o + 3]) continue;
      const r = d[o] / 255, g = d[o + 1] / 255, b = d[o + 2] / 255, lum = r * 0.3 + g * 0.59 + b * 0.11, mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const white = clamp((lum - 0.74) / 0.14, 0, 1) * clamp(1 - (mx - mn) / (mx + 1e-4) / 0.25, 0, 1), w = w0 * (1 - white), k = lum / cl;
      d[o] = 255 * (r * (1 - w) + Math.min(1, col[0] * k) * w); d[o + 1] = 255 * (g * (1 - w) + Math.min(1, col[1] * k) * w); d[o + 2] = 255 * (b * (1 - w) + Math.min(1, col[2] * k) * w);
    }
  }
  x.putImageData(im, 0, 0); return c;
}
// предзагрузка: копия атласа в обычной памяти и все подкрашенные варианты спрайтов — в фоне, кусками по ~10 мс
// (пока игрок на титуле и во вступлении), начиная с ближайших к столице; к приближению всё уже готово
function pretintStart(j, lite) {   // lite: куски строит фоновый поток (своя подкраска) — здесь только уникальные горы
  if (TSP.pre) return;
  if (lite && (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined')) lite = false;
  // Avoid a second full atlas readback when the worker handles normal sprites.
  if(!lite){
    const at=TSP.atlas,pc=document.createElement('canvas');pc.width=at.width;pc.height=at.height;
    const px=pc.getContext('2d',{willReadFrequently:true});px.drawImage(at,0,0);TSP.pxc=px;
  }
  const seen = new Set(), q = [], cd = typeof REGION_DEFS !== 'undefined' && typeof RNAME !== 'undefined' && REGION_DEFS.find(d => RNAME[d[0]] === 'Константинополь'), cap = (cd && MAPINFO.pos[cd[0]]) || [2330, 1010];
  if (!lite) for (const it of j.items) { const k = it[0] + ':' + it[1] + ':' + (it[6] == null ? -1 : it[6]); if (!seen.has(k)) { seen.add(k); q.push([Math.hypot(it[2] - cap[0], it[3] - cap[1]), it[0], it[1], it[6] == null ? -1 : it[6]]); } }
  for (const l of j.landmarks) if (!l.model) q.push([0, l.set, 0, l.tone == null ? -1 : l.tone]);
  q.sort((a, b) => a[0] - b[0]); TSP.pre = { q, i: 0, n: q.length };
  const step = () => { const t0 = performance.now(), P = TSP.pre; while (P.i < P.n && performance.now() - t0 < 10) { const [, set, v, tone] = P.q[P.i++]; tintedSprite(set, v, tone); } if (P.i < P.n) setTimeout(step, 0); else P.done = true; };
  setTimeout(step, 0);
}
// предзагрузка всего, что раньше догружалось при приближении: плитки подложки обоих уровней (в кэш браузера), атлас и подкраска спрайтов,
// текстуры детализации; внизу экрана — полоска «Подготовка карты… N %», пропадает, когда всё готово (играть можно и раньше)
const PRL = { tiles: 0, tilesN: 0, started: false };
function preloadAll() {
  if (PRL.started || HEADLESS || typeof fetch === 'undefined' || location.protocol === 'file:') return; PRL.started = true;
  HI.load(); HIC.load(); rivLoad();
  const bar = document.createElement('div'); bar.id = 'preBar';
  bar.style.cssText = 'position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:9999;width:min(360px,80vw);padding:6px 10px 8px;border-radius:8px;background:rgba(24,18,30,.82);color:#e9dcc0;font:12px/1.3 Georgia,serif;text-align:center;pointer-events:none;transition:opacity .6s';
  bar.innerHTML = '<div id="preTxt">Подготовка карты…</div><div style="margin-top:5px;height:5px;border-radius:3px;background:rgba(255,255,255,.15);overflow:hidden"><div id="preFill" style="height:100%;width:0;background:#c9a24a;transition:width .2s"></div></div>';
  document.body.appendChild(bar);
  const wait = () => { if (!HI.idx || !HIC.idx) return setTimeout(wait, 150);
    const urls = [...HI.idx.tiles.map(t => HI.dir + '/' + t[0] + '_' + t[1] + '.jpg'), ...HIC.idx.tiles.map(t => HIC.dir + '/' + t[0] + '_' + t[1] + '.jpg')];
    PRL.tilesN = urls.length; let i = 0;
    const keys = [...HI.idx.tiles.map(t => [HI, t[0] + '_' + t[1]]), ...HIC.idx.tiles.map(t => [HIC, t[0] + '_' + t[1]])];
    const start=MAPINFO.pos[RID('konst')]||[2357,1000];
    const distance=([h,key])=>{
      const [x,y]=key.split('_').map(Number);
      return Math.hypot((x+.5)*h.idx.T-start[0],(y+.5)*h.idx.T-start[1])+(h===HIC?0:160);
    };
    keys.sort((a,b)=>distance(a)-distance(b));
    const next = () => { if (i >= keys.length) return; const [Hs, key] = keys[i++]; let e = Hs.img.get(key);   // сразу распакованная картинка в наборе плиток
      if (e) { PRL.tiles++; next(); return; }
      const im = new Image(); e = { im, ok: false, use: 0 }; Hs.img.set(key, e);
      im.onload = () => { (im.decode ? im.decode() : Promise.resolve()).catch(() => {}).then(() => { e.ok = true; PRL.tiles++; next(); }); }; im.onerror = () => { PRL.tiles++; next(); }; im.src = Hs.dir + '/' + key + '.jpg'; };
    for (let k = 0; k < 6; k++) next(); };
  wait();
  const tick = () => {
    const f = prlFrac(), title = document.getElementById('tload'), onTitle = title && title.offsetParent !== null;
    bar.style.display = onTitle || f >= 1 ? 'none' : '';
    const el = document.getElementById('preFill'), tx = document.getElementById('preTxt');
    if (el) el.style.width = (f * 100).toFixed(0) + '%'; if (tx) tx.textContent = `Подготовка карты… ${Math.floor(f * 100)} %`;
    loadProgress();
    if (f >= 1 || ICO.st === 3) { bar.remove(); return; }
    setTimeout(tick, 200);
  };
  tick();
}
function prlFrac() {   // доля готовности тяжёлой части: плитки 60 %, подкраска спрайтов 30 %, атлас и детализация 10 %
  if (HEADLESS || location.protocol === 'file:') return 1;
  const t = PRL.tilesN ? PRL.tiles / PRL.tilesN : 0, p = TCH.wst === 2 ? (TCH.preN ? TCH.pre / TCH.preN : 0) * (TSP.pre && TSP.pre.done ? 1 : 0.99) : TCH.wst < 0 || !TSP.pre ? (TSP.pre ? TSP.pre.i / Math.max(1, TSP.pre.n) : 0) : 0, o = (ICO.st >= 2 ? 0.5 : 0) + (GD.st === 2 ? 0.5 : 0);
  const f = t * 0.6 + p * 0.3 + o * 0.1; return f > 0.999 ? 1 : f;   // 0,6 + 0,3 + 0,1 в плавающей точке — не ровно 1
}
// K2: реки — граф (rivers.json, mkrivgraph.py) и мосты (bridges.json)
const RIVS = { st: 0, lines: [], br: [], st5: [], pm: [] };
let roadRequest167;
function roadData167(){
  return roadRequest167??=fetch('roadnet.json').then(r=>r.json());
}
function snapPass167(x,y,passes){
  let nearest=null,d=8;
  for(const p of passes){
    const dist=Math.hypot(x-p[0],y-p[1]);
    if(dist<d){nearest=p;d=dist}
  }
  return nearest;
}
function rivLoad() {
  if (RIVS.st || HEADLESS || typeof fetch === 'undefined' || location.protocol === 'file:') return; RIVS.st = 1;
  Promise.all([fetch('rivers.json').then(r => r.json()), fetch('bridges.json').then(r => r.json()).catch(() => ({ bridges: [] })), fetch('settlements.json').then(r => r.json()).catch(() => ({ settlements: [] })), fetch('passes.json').then(r => r.json()).catch(() => ({ passes: [] }))]).then(([j, b, se, pm]) => {
    RIVS.pm = pm.passes || [];
    RIVS.st5 = se.settlements || [];
    roadData167().then(rn => {   // U2/U3: дорожная сеть (mkroadnet.py)
      const segs = rn.seg.map(([l, d, e, kl]) => { let x = e[0] / 10, y = e[1] / 10; const P = new Path2D(); P.moveTo(x, y); let x0 = x, y0 = y, x1 = x, y1 = y;
        for (let i = 2; i < e.length; i += 2) { x += e[i] / 10; y += e[i + 1] / 10; P.lineTo(x, y); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        return { l, d, P, bb: [x0, y0, x1, y1], k: kl && kl.length ? kl : null }; });
      RIVS.rn = { segs, passes: rn.passes || [], links: rn.links || [], mult: rn.mult, ferries: rn.ferries || [] }; if (typeof roadNetSet === 'function' && GRID.ok) roadNetSet(rn.links || []); else setTimeout(function w() { if (GRID.ok) roadNetSet(rn.links || []); else setTimeout(w, 500); }, 500); scheduleVector(); }).catch(() => {});
    fetch('coast.json').then(r => r.json()).then(cj => {   // береговая линия по видимому берегу (mkcoast.py): куски по ≤ 40 точек — для отсечения по экрану
      const out = []; for (const e of cj.lines) { let x = e[0] / 10, y = e[1] / 10; const all = [x, y]; for (let i = 2; i < e.length; i += 2) { x += e[i] / 10; y += e[i + 1] / 10; all.push(x, y); }
        for (let s = 0; s < all.length - 2; s += 78) { const pts = all.slice(s, s + 80); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < pts.length; i += 2) { x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]); } out.push({ pts, x0, y0, x1, y1 }); } }
      VEC.coast0 = out; VEC.coast = null; VEC.cache = null; scheduleVector(); }).catch(() => {});
    fetch('holdzones.json').then(r => r.json()).then(z => { holdInit(z); HZ.P = HZ.poly.map(L => { const p = new Path2D(); for (const a of L) { p.moveTo(a[0], a[1]); for (let i = 2; i < a.length; i += 2) p.lineTo(a[i], a[i + 1]); p.closePath(); } return p; }); }).catch(() => {});   // AC: зоны охвата владений
    fetch('settlezones.json').then(r => r.json()).then(z => { RIVS.sz = z.zones; RIVS.lv = z.levels; for (const q of z.zones) if (q) q.P = q.poly.map(a => { const p = new Path2D(); p.moveTo(a[0], a[1]); for (let i = 2; i < a.length; i += 2) p.lineTo(a[i], a[i + 1]); p.closePath(); return p; }); scheduleVector(); }).catch(() => {});
    for (const e of j.edges) { const a = Float32Array.from(e.p); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < a.length; i += 2) { x0 = Math.min(x0, a[i]); x1 = Math.max(x1, a[i]); y0 = Math.min(y0, a[i + 1]); y1 = Math.max(y1, a[i + 1]); } RIVS.lines.push({ a, w: e.w, b: e.b, o: e.o, bb: [x0, y0, x1, y1] }); }
    const nodes=new Set(),junctions=new Set();
    const ends=r=>[r.a[0]+','+r.a[1],r.a.at(-2)+','+r.a.at(-1)];
    for(const r of RIVS.lines)for(const k of ends(r)){
      if(nodes.has(k))junctions.add(k);
      nodes.add(k);
    }
    for(const r of RIVS.lines)if(!r.b)r.joined=ends(r).map(k=>junctions.has(k));
    RIVS.br = b.bridges || []; RIVS.st = 2; VEC.key = ''; RIVS.bh = null; scheduleVector();
  }).catch(() => { RIVS.st = 3; });
}
// K2: реки вблизи — граф (mkrivgraph.py): сглаженные кривые (Катмулл — Ром), ширина по порядку Штралера (малые 1,5–3 px при 4×, большие 5–9),
// на экране почти не растёт с приближением; тонкая тёмная кромка, у малых — светлая полоса берега. Все реки — в три прохода (берег, кромка, вода): слияния плавные
function catmull(P, a, ox, oy, k) {
  const N = a.length / 2, X = i => ox + a[Math.max(0, Math.min(N - 1, i)) * 2] * k, Y = i => oy + a[Math.max(0, Math.min(N - 1, i)) * 2 + 1] * k;
  P.moveTo(X(0), Y(0)); if (N === 2) { P.lineTo(X(1), Y(1)); return; }
  for (let i = 0; i < N - 1; i++) P.bezierCurveTo(X(i) + (X(i + 1) - X(i - 1)) / 6, Y(i) + (Y(i + 1) - Y(i - 1)) / 6, X(i + 1) - (X(i + 2) - X(i)) / 6, Y(i + 1) - (Y(i + 2) - Y(i)) / 6, X(i + 1), Y(i + 1));
}
// Y7: реки в тумане за краем игровой зоны не рисуем: русло режется дальше 50 px от зоны (там начинается туман; так же гаснут реки в плитках — mkbake.py)
function zoneFar() {   // Y7: «точка в тумане» — дальше 50 px от игровой зоны (суша зоны или море); сетка 8 px, фаска
  if (PIX.zfar) return PIX.zfar;
  const W = PIX.w, H = PIX.h, ou = PIX.outer, C = 8, cw = Math.ceil(W / C), ch = Math.ceil(H / C), d = new Float32Array(cw * ch).fill(1e9);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (!ou[Math.min(H - 1, y * C + 4) * W + Math.min(W - 1, x * C + 4)]) d[y * cw + x] = 0;
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const i = y * cw + x; let v = d[i]; if (x) v = Math.min(v, d[i - 1] + 1); if (y) { v = Math.min(v, d[i - cw] + 1); if (x) v = Math.min(v, d[i - cw - 1] + 1.414); if (x < cw - 1) v = Math.min(v, d[i - cw + 1] + 1.414); } d[i] = v; }
  for (let y = ch - 1; y >= 0; y--) for (let x = cw - 1; x >= 0; x--) { const i = y * cw + x; let v = d[i]; if (x < cw - 1) v = Math.min(v, d[i + 1] + 1); if (y < ch - 1) { v = Math.min(v, d[i + cw] + 1); if (x < cw - 1) v = Math.min(v, d[i + cw + 1] + 1.414); if (x) v = Math.min(v, d[i + cw - 1] + 1.414); } d[i] = v; }
  return PIX.zfar = (x, y) => d[clamp(Math.floor(y / C), 0, ch - 1) * cw + clamp(Math.floor(x / C), 0, cw - 1)] * C > 50;
}
function cutRuns(a, far, keep) {   // ломаная [x,y,…] → куски вне тумана (не короче 2 точек)
  let run = []; const flush = () => { if (run.length >= 4) keep(run); run = []; };
  for (let i = 0; i < a.length; i += 2) { if (far(a[i], a[i + 1])) flush(); else run.push(a[i], a[i + 1]); } flush();
}
function rivCut() {
  const far = zoneFar(), out = [];
  for (const r of RIVS.lines) cutRuns(r.a, far, run => { const b = Float32Array.from(run); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < b.length; i += 2) { x0 = Math.min(x0, b[i]); x1 = Math.max(x1, b[i]); y0 = Math.min(y0, b[i + 1]); y1 = Math.max(y1, b[i + 1]); } out.push(Object.assign({}, r, { a: b, bb: [x0, y0, x1, y1] })); });
  RIVS.lines = out; RIVS.cut = 1;
}
function riversSmall(ctx, vx0, vy0, vx1, vy1, z, dpr, v) {
  const u = geoU(z); if (u <= 0) return; if (RIVS.st !== 2) { rivLoad(); return; }
  if (!RIVS.cut && PIX.outer) rivCut();
  if(ISWC && UI.mapMode!=='pol')return mapArt95.rivers(ctx,RIVS.lines,vx0,vy0,vx1,vy1,z,dpr,v,catmull);
  const k = dpr * z, ox = dpr * v.x, oy = dpr * v.y, zs = Math.pow(z / 4, 0.15) * dpr, groups = new Map();
  for (const r of RIVS.lines) {
    const b = r.bb; if (b[2] < vx0 - 4 || b[0] > vx1 + 4 || b[3] < vy0 - 4 || b[1] > vy1 + 4) continue;
    const key = (r.b ? 'b' : 's') + Math.round(r.w * 4) / 4; let g = groups.get(key); if (!g) groups.set(key, g = { w: r.w, b: r.b, P: new Path2D() });
    catmull(g.P, r.a, ox, oy, k);
  }
  const G2 = [...groups.values()].sort((a, b) => a.w - b.w);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.globalAlpha = Math.min(1, u * 8);
  for (const g of G2) { const w = g.w * zs; ctx.strokeStyle = g.b ? 'rgba(150,132,92,0.55)' : 'rgba(176,160,118,0.5)'; ctx.lineWidth = w + (g.b ? 3.5 : g.w < 1 ? 1.6 : 2.6) * dpr; ctx.stroke(g.P); }   // берег (ручьи — уже)
  for (const g of G2) { const w = g.w * zs; ctx.strokeStyle = 'rgba(32,46,60,0.88)'; ctx.lineWidth = w + (g.b ? 1.8 : g.w < 1 ? 0.7 : 1.1) * dpr; ctx.stroke(g.P); }                                     // кромка
  for (const g of G2) { const w = g.w * zs; ctx.strokeStyle = g.b ? 'rgb(58,98,132)' : 'rgb(64,104,136)'; ctx.lineWidth = w; ctx.stroke(g.P); }                                            // вода
  for (const g of G2) if (g.b) { const w = g.w * zs; ctx.strokeStyle = 'rgba(120,160,190,0.35)'; ctx.lineWidth = Math.max(1, w * 0.35); ctx.stroke(g.P); }                                // стремнина
  ctx.restore();
}
// U3: дороги — поверх земли, под спрайтами (сглаживание Чайкина — при сборке). Ширина задана в px экрана при 4× и почти не растёт с приближением.
//   тропа — пунктир 1 px с 6×; грунтовая — 2 px, утоптанная земля, с 2×; тракт — 2,5 px светлее, тёмная кромка 1 px; мощёная — 3 px, светлая, фактура камня, чёткая кромка.
//   в упадке — с разрывами и бледнее на ~30 %.
const ROADST = { 1: { w: 1, z: 6 }, 2: { w: 2, z: 2, c: 'rgba(204,173,122,0.75)', e: 'rgba(110,84,52,0.18)', ew: 0.8 }, 3: { w: 2.5, z: 2, c: 'rgba(227,204,150,0.85)', e: 'rgba(89,61,38,0.26)', ew: 1 }, 4: { w: 3, z: 2, c: 'rgba(235,224,199,0.92)', e: 'rgba(70,54,36,0.34)', ew: 1.1 } };   // V5: сплошная мягкая полоса, кромка — полупрозрачная
function segDrop(s) {   // насколько исторический отрезок опустился: по связям, идущим по нему (если в упадке все — на наименьшее падение)
  if (!s.k || !G || !G.roadLv || !RN.links) return 0; let m = 9;
  for (const li of s.k) { const L = RN.links[li]; if (!L) return 0; const key = roadKey(L[0], L[1]), lv = G.roadLv[key]; if (lv == null || RN.init[key] == null) return 0; m = Math.min(m, Math.max(0, RN.init[key] - lv)); if (!m) return 0; }
  return m === 9 ? 0 : m;
}
function roadsDraw(ctx, vx0, vy0, vx1, vy1, z, dpr, v) {
  if (z < 2) return; if (RIVS.st !== 2) { rivLoad(); return; } if (!RIVS.rn) return;
  const k = dpr * z, zs = Math.pow(z / 4, 0.4) * dpr, by = {};
  for (const s of RIVS.rn.segs) {
    const b = s.bb; if (b[2] < vx0 - 3 || b[0] > vx1 + 3 || b[3] < vy0 - 3 || b[1] > vy1 + 3) continue;
    const dr = segDrop(s), l = Math.max(1, s.l - dr), d = s.d || dr > 0 ? 1 : 0; if (z < ROADST[l].z) continue; (by[l * 2 + d] = by[l * 2 + d] || []).push(s.P);
  }
  if (G && G.roadLv && RN.byKey) for (const key in G.roadLv) {   // U10: улучшенные связи — поверх исходной сети (упадок исторических — в segDrop)
    const lv = G.roadLv[key], L = RN.byKey[key]; if (!L || !(lv > RN.init[key]) || z < ROADST[lv].z) continue;
    if (!L.P) { const p = L[3]; L.P = new Path2D(); L.P.moveTo(p[0], p[1]); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let j = 0; j < p.length; j += 2) { if (j) L.P.lineTo(p[j], p[j + 1]); x0 = Math.min(x0, p[j]); x1 = Math.max(x1, p[j]); y0 = Math.min(y0, p[j + 1]); y1 = Math.max(y1, p[j + 1]); } L.bb = [x0, y0, x1, y1]; }
    const b = L.bb; if (b[2] < vx0 - 3 || b[0] > vx1 + 3 || b[3] < vy0 - 3 || b[1] > vy1 + 3) continue;
    const kk = lv * 2; (by[kk] = by[kk] || []).push(L.P);
  }
  ctx.save(); ctx.setTransform(k, 0, 0, k, dpr * v.x, dpr * v.y); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const dash = (on, off) => ctx.setLineDash([on * dpr / k, off * dpr / k]);
  for (const key of Object.keys(by).map(Number).sort((a, b) => a - b)) {
    const l = key >> 1, dec = key & 1, st = ROADST[l], L = by[key], w = st.w * zs / k, al = dec ? 0.7 : 1;
    ctx.globalAlpha = al;
    if (l === 1) { ctx.strokeStyle = 'rgba(96,74,48,0.75)'; ctx.lineWidth = Math.max(1 * dpr, w) / 1; ctx.lineWidth = 1 * dpr / k; dash(3, 3); for (const P of L) ctx.stroke(P); ctx.setLineDash([]); continue; }
    if (dec) dash(9, 4); else ctx.setLineDash([]);
    if (st.e) { ctx.strokeStyle = st.e; ctx.lineWidth = w + 2 * st.ew * zs / k; for (const P of L) ctx.stroke(P); }
    ctx.strokeStyle = st.c; ctx.lineWidth = w; for (const P of L) ctx.stroke(P);
  }
  ctx.restore();
}
// U4: сторожевая башня перевала — сбоку от дороги (roadnet.passes: место у дороги и её направление), флажок цвета владельца
function passTower(i) {
  const pp = RIVS.rn && RIVS.rn.passes[i]; if (!pp) { const q = MAPINFO.passes[i]; return [(q[2] + q[4]) / 2, (q[3] + q[5]) / 2]; }
  const a = pp[2] + Math.PI / 2; return [pp[0] + Math.cos(a) * 3.2, pp[1] + Math.sin(a) * 3.2];
}
function passTowersDraw(ctx, vx0, vy0, vx1, vy1, z, dpr, v) {   // V7: башня перевала — одна, спрайт у дороги (в плитках); здесь — только снежинка зимой у закрытых перевалов
  if (z < 2 || !MAPINFO.passes || !G || !G.passes || G.season !== 3) return;
  const k = dpr * z, s = 1.5 * Math.max(0.8, Math.pow(z / 4, 0.35)) * dpr;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `${Math.round(11 * s)}px sans-serif`;
  MAPINFO.passes.forEach((q, i) => {
    const ps = G.passes[i]; if (!ps || !ps.winterClosed) return; const [x, y] = passTower(i); if (x < vx0 - 10 || x > vx1 + 10 || y < vy0 - 10 || y > vy1 + 10) return;
    const X = dpr * v.x + x * k + 9 * s, Y = dpr * v.y + y * k - 12 * s;
    ctx.lineWidth = 2.5 * dpr; ctx.strokeStyle = 'rgba(30,40,60,0.7)'; ctx.strokeText('❄', X, Y); ctx.fillStyle = '#eef6ff'; ctx.fillText('❄', X, Y);
  });
  ctx.restore();
}
// K5: временные значки поселений (tools/settlements.json): город — стены с башнями, крепость — башня, монастырь — крест, деревня — домик; вблизи (≥ 2,6×)
// T1–T6: поселения. < 2× — значки крупных; 2–4× — значки всех; ≥ 4× — зона застройки, стена или мягкая обводка, модель (цитадель/монастырь);
// > 6× — домики. Табличка: ≥ 2× — название, значок уровня, флаг владельца, гарнизон (у главного поселения региона); < 2× — только название (Коммуна и выше).
const SICON = { 'город': '🏛', 'крепость': '🏰', 'монастырь': '⛪' };
function settleSeat() {   // главное поселение региона — самое крупное
  if (RIVS.seat) return RIVS.seat; const best = {};
  RIVS.sz.forEach((q, i) => { if (!q || q.built === false) return; const rg = MAPINFO.provs[q.prov] && MAPINFO.provs[q.prov][0]; if (rg == null || rg < 0) return; const sc = q.area + (q.kind === 'город' ? 1 : 0); if (!best[rg] || sc > best[rg][0]) best[rg] = [sc, i]; });
  return RIVS.seat = new Set(Object.values(best).map(b => b[1]));
}
function settleDraw(ctx, vx0, vy0, vx1, vy1, z, dpr, v) {   // AD6: контуры застройки, модели и значки — готовый слой (меняются только с ходом игры); таблички — живьём
  if (RIVS.st !== 2 || !RIVS.sz || TSP.st !== 2) return;
  let h = RIVS.sz.length; for (const q of RIVS.sz) if (q) h = (h * 31 + (q.level | 0) * 8 + (q.walls ? 4 : 0) + (q.built === false ? 2 : 0) + (q.area | 0)) | 0;
  viewLayer(SETL, h + '|' + dpr, ctx, z, dpr, v, vx0, vy0, vx1, vy1, (x, zz, X0, Y0, X1, Y1) => settleDraw0(x, X0, Y0, X1, Y1, zz, dpr, { x: -X0 * zz, y: -Y0 * zz }, 1));
  settleDraw0(ctx, vx0, vy0, vx1, vy1, z, dpr, v, 2);
}
const SETL = {};
// AF1: места таблички у контура зоны (px экрана): точки контура через ~5 px от верхней (над значком) в обе стороны; табличка ставится снаружи
// по нормали так, что точка лежит на её краю (касание ≤ 2 px). Контур — самое длинное кольцо зоны.
function plateSlots(L, k, ox, oy, w, h) {
  let a = L[0], best = 0; for (const r of L) { let l = 0; for (let i = 2; i < r.length; i += 2) l += Math.hypot(r[i] - r[i - 2], r[i + 1] - r[i - 1]); if (l > best) { best = l; a = r; } }
  const P = []; let cx = 0, cy = 0; const n = a.length / 2;
  for (let i = 0; i < n; i++) { const x0 = ox + a[i * 2] * k, y0 = oy + a[i * 2 + 1] * k, j = (i + 1) % n, x1 = ox + a[j * 2] * k, y1 = oy + a[j * 2 + 1] * k, s = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 5));
    for (let t = 0; t < s; t++) P.push([x0 + (x1 - x0) * t / s, y0 + (y1 - y0) * t / s]); cx += x0; cy += y0; }
  cx /= n; cy /= n; let top = 0; for (let i = 1; i < P.length; i++) if (P[i][1] < P[top][1] - 0.5 || (Math.abs(P[i][1] - P[top][1]) <= 0.5 && Math.abs(P[i][0] - cx) < Math.abs(P[top][0] - cx))) top = i;
  const out = [], m = P.length, at = ([px, py]) => {
    let nx = px - cx, ny = py - cy; const L_ = Math.hypot(nx, ny) || 1; nx /= L_; ny /= L_;
    const sd = Math.min(Math.abs(nx) > 1e-3 ? w / 2 / Math.abs(nx) : 1e9, Math.abs(ny) > 1e-3 ? h / 2 / Math.abs(ny) : 1e9);   // центр — снаружи по нормали; точка — на краю таблички
    return [px + nx * sd - w / 2, py + ny * sd - h / 2];
  };
  out.push((() => { const [px, py] = P[top]; return [px - w / 2, py - h]; })());   // по умолчанию — над значком, нижний край на контуре
  for (let d = 1; d <= m / 2; d++) { out.push(at(P[(top + d) % m])); out.push(at(P[(top - d + m) % m])); }
  return out;
}
function settleDraw0(ctx, vx0, vy0, vx1, vy1, z, dpr, v, pass) {   // pass 1 — только рисунок (в слой), 2 — только таблички
  const k = dpr * z, ox = dpr * v.x, oy = dpr * v.y, A = TSP.atlas, Sm = TSP.sets.athos_monasteries, Sk = TSP.sets.athos_karyes, seat = settleSeat();
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const big = z >= 4, plates = [];
  RIVS.sz.forEach((q, i) => {
    if (!q) return;
    if (q.built === false) {   // место под поселение: едва заметный пунктирный контур зоны (с 4×)
      if (pass === 2 || !big || q.c[0] < vx0 - 30 || q.c[0] > vx1 + 30 || q.c[1] < vy0 - 30 || q.c[1] > vy1 + 30) return;
      ctx.setTransform(k, 0, 0, k, ox, oy); ctx.setLineDash([3 * dpr / k, 3 * dpr / k]); ctx.strokeStyle = 'rgba(70,52,32,0.38)'; ctx.lineWidth = 1 * dpr / k; for (const P of q.P) ctx.stroke(P); ctx.setLineDash([]); ctx.setTransform(1, 0, 0, 1, 0, 0); return;
    }
    const st = RIVS.st5[i]; if (!st) return; const [cx, cy] = q.c;
    if (cx < vx0 - 30 || cx > vx1 + 30 || cy < vy0 - 30 || cy > vy1 + 30) return;
    const major = q.kind === 'город' ? q.level >= 1 : q.level >= 2;
    if (pass === 2) {}
    else if (big) {
      ctx.setTransform(k, 0, 0, k, ox, oy);
      ctx.fillStyle = 'rgba(176,152,108,0.55)'; for (const P of q.P) ctx.fill(P);   // земля застройки
      if (q.walls) { ctx.strokeStyle = 'rgba(58,44,30,0.95)'; ctx.lineWidth = Math.max(2.2, 0.5 * k) / k; for (const P of q.P) ctx.stroke(P);
        ctx.strokeStyle = 'rgba(214,198,162,0.95)'; ctx.lineWidth = Math.max(1, 0.24 * k) / k; for (const P of q.P) ctx.stroke(P); }
      else { ctx.strokeStyle = 'rgba(90,74,50,0.55)'; ctx.lineWidth = 1.25 * dpr / k; for (const P of q.P) ctx.stroke(P); }   // мягкая обводка без стен
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const spr = (S, n, x, y, w) => { const r = S.r[n % S.r.length], h = w * r[3] / r[2]; ctx.drawImage(A, r[0], r[1], r[2], r[3], ox + (x - w / 2) * k, oy + (y - h * S.anchor) * k, w * k, h * k); };
      const aH = fadeIn(z, LADDER.detail), hs = aH > 0.01 ? q.houses : [], mw = Math.sqrt(q.area) * (q.kind === 'монастырь' ? 0.9 : 0.75);   // модель выступает над зоной на ~30–50 % её высоты
      let n = 0; ctx.globalAlpha = aH; for (const [x, y] of hs) if (y < cy) spr(Sm, n++ + i, x, y, 2.2); ctx.globalAlpha = 1;
      spr(q.kind === 'монастырь' ? Sm : Sk, i, cx, cy + Math.sqrt(q.area) * 0.18, mw);
      ctx.globalAlpha = aH; for (const [x, y] of hs) if (y >= cy) spr(Sm, n++ + i, x, y, 2.2); ctx.globalAlpha = 1;
    } else if (z >= 2 || major) {   // значок
      const X = ox + cx * k, Y = oy + cy * k, sz = (major ? 7 : 5) * dpr;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = q.walls ? '#e8dcbf' : '#d8ccb0'; ctx.strokeStyle = '#3a2a18'; ctx.lineWidth = 1.2 * dpr;
      ctx.beginPath(); if (q.kind === 'крепость') ctx.rect(X - sz * 0.6, Y - sz, sz * 1.2, sz); else if (q.kind === 'монастырь') { ctx.moveTo(X - sz * 0.6, Y); ctx.lineTo(X, Y - sz * 1.1); ctx.lineTo(X + sz * 0.6, Y); ctx.closePath(); } else { ctx.moveTo(X - sz * 0.6, Y); ctx.lineTo(X - sz * 0.6, Y - sz * 0.55); ctx.lineTo(X, Y - sz); ctx.lineTo(X + sz * 0.6, Y - sz * 0.55); ctx.lineTo(X + sz * 0.6, Y); ctx.closePath(); }
      ctx.fill(); ctx.stroke();
    }
    if (pass !== 1 && z >= LADDER.plate * 0.9 && (z >= 4 || major || seat.has(i))) plates.push([i, q, st]);   // W1: с 3× (переход 2,7–3,3×) — таблички крупных и главных поселений регионов, ≥ 4× — всех
  });
  // U6: таблички — одна на поселение: название, уровень, флаг владельца; у главного поселения региона — гарнизон и войска в городе (внутри таблички).
  ctx.restore(); if (pass === 1) return; RIVS.hits = []; RIVS.hitsV = { x: v.x, y: v.y, z, n: (RIVS.hitsV ? RIVS.hitsV.n : 0) + 1 };
  if (z < LADDER.plate * 0.9) return;   // W1: таблички — с 3×
  RIVS.platesFn = () => {   // таблички — последним слоем (после границ, берега и башен), иначе линии перечёркивают текст
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.globalAlpha = fadeIn(z, LADDER.plate);
  const inCity = settleArmies(), PL = [];
  for (const [i, q, st] of plates) {
    const [cx, cy] = q.c, X = ox + cx * k, Y = oy + (cy - Math.sqrt(q.area) * (big ? 0.95 : 0.2)) * k - (big ? 17 : 19) * dpr;
    const nm = st.name.replace(/,\s*земля\s*\d+$/, ''), rid = MAPINFO.provs[q.prov] && MAPINFO.provs[q.prov][0] >= 0 ? ID_BY_IDX[MAPINFO.provs[q.prov][0]] : null, r = rid ? R(rid) : null;
    const isSeat = seat.has(i) && r, own = isSeat ? r.owner : (G && G.prov ? G.prov[q.prov] : null), col = own && FACTIONS[own] ? FACTIONS[own].color : '#888';
    const arm = isSeat ? inCity[rid] || [] : [], men = arm.reduce((t, a) => t + armyMen(a), 0), fs = (big ? 12 : 10.5) * dpr, fs2 = (big ? 9.5 : 8.5) * dpr;
    // Л4: две строки — 1) название; 2) ступень и показатели: население провинции (доля региона по площади), доход (свои), гарнизон и войска (главное поселение)
    const sh = r ? provShare(q.prov) : 0, rr = r, mine = own === 'byz';
    const t1 = `${SICON[q.kind] || ''} ${nm}`, t2 = q.lname + (rr && sh ? ` · ${fmtK(rr.pop * sh)} тыс.` : '') + (rr && mine && rr.owner === 'byz' ? ` · доход ${(regionIncome(rr) * sh).toFixed(1).replace('.', ',')}` : ''), t3 = isSeat ? ` · ⚔${Math.round(r.garrison)}` : '', t4 = men ? ` ⚑${men.toLocaleString('ru')}` : '';
    ctx.font = `${q.level >= 2 || q.kind !== 'город' || isSeat ? 600 : 400} ${Math.round(fs)}px Georgia,serif`; const w1 = ctx.measureText(t1).width;
    ctx.font = `italic ${Math.round(fs2)}px Georgia,serif`; const w2 = ctx.measureText(t2).width;
    ctx.font = `${Math.round(fs2)}px Georgia,serif`; const w3 = ctx.measureText(t3).width, w4 = ctx.measureText(t4).width;
    const two = big || RIVS.hov === i;   // V3: ниже 4× — значок и название (и войска в городе); вторая строка — с 4× или при наведении
    const pad = 6 * dpr, fw = 4 * dpr, w = pad + fw + 5 * dpr + (two ? Math.max(w1, w2 + w3 + w4) : w1 + w4) + pad, h = (two ? (big ? 30 : 27) : (big ? 18 : 16)) * dpr;
    const sel = false, sieg = isSeat && G.armies.some(a => a.region === rid && atWar(a.owner, r.owner));
    const Yb = oy + (cy + Math.sqrt(q.area) * (big ? 0.55 : 0.15)) * k + (big ? 17 : 19) * dpr;   // под поселением
    PL.push({ two, i, q, st, X, Y, Yb, nm, rid, r, isSeat, col, arm, men, fs, fs2, t1, t2, t3, t4, w1, w2, w3, w4, pad, fw, w, h, sel, sieg,
      must: sel || sieg || men > 0, pri: (isSeat ? 1000 : 0) + (men ? 500 : 0) + (sel ? 3000 : 0) + q.level * 10 + (q.kind === 'город' ? 5 : 0) + Math.min(4, q.area / 400) });
  }
  // раскладка без наложений: по старшинству; места — над поселением, под ним, сдвиг влево/вправо; не нашлось — табличка скрыта (видна при большем приближении)
  PL.sort((a, b) => b.pri - a.pri); const put = [], gx = 3 * dpr, gy = 1.5 * dpr;
  const free = (x0, y0, p) => !put.some(o => x0 < o[2] + gx && x0 + p.w > o[0] - gx && y0 < o[3] + gy && y0 + p.h > o[1] - gy);
  for (const p of PL) {
    const C = HZ.poly && HZ.poly[p.i] ? plateSlots(holdPoly(p.i), k, ox, oy, p.w, p.h) : null;   // AF1: табличка касается контура своей зоны: по умолчанию — над значком, при наложении — скользит вдоль контура
    if (C) { for (const [x0, y0] of C) if (free(x0, y0, p)) { p.x0 = x0; p.y0 = y0; break; } if (p.x0 == null && p.must) [p.x0, p.y0] = C[0]; }
    else {
      const cand = [[0, p.Y], [0, p.Yb], [-p.w * 0.55, p.Y], [p.w * 0.55, p.Y], [-p.w * 0.55, p.Yb], [p.w * 0.55, p.Yb]];
      for (const [dx, Yc] of cand) { const x0 = p.X + dx - p.w / 2, y0 = Yc - p.h / 2; if (free(x0, y0, p)) { p.x0 = x0; p.y0 = y0; break; } }
      if (p.x0 == null && p.must) { p.x0 = p.X - p.w / 2; p.y0 = p.Y - p.h / 2; }
    }
    if (p.x0 != null) put.push([p.x0, p.y0, p.x0 + p.w, p.y0 + p.h]);   // места нет — табличка меньшего владения скрыта (видна при большем приближении)
  }
  for (const p of PL.reverse()) {
    if (p.x0 == null) continue;
    const { i, rid, r, isSeat, col, arm, men, fs, fs2, t1, t2, t3, t4, w1, w2, w3, w4, pad, fw, w, h, sel, sieg, x0, y0, q } = p;
    ctx.fillStyle = 'rgba(28,20,24,0.8)'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x0, y0, w, h, 4 * dpr) : ctx.rect(x0, y0, w, h); ctx.fill();
    if (sel || sieg || rid === 'konst' && isSeat) { ctx.strokeStyle = sieg ? '#e0533a' : sel ? '#ffe68a' : 'rgba(255,230,138,0.55)'; ctx.lineWidth = (sel || sieg ? 1.6 : 1) * dpr; ctx.stroke(); }
    ctx.fillStyle = col; ctx.fillRect(x0 + pad, y0 + 3 * dpr, fw, h - 6 * dpr);   // флаг владельца
    const two = p.two, tx0 = x0 + pad + fw + 5 * dpr, Y1 = two ? y0 + h * 0.33 : y0 + h / 2, Y2 = two ? y0 + h * 0.72 : Y1; let tx = tx0;
    ctx.font = `${q.level >= 2 || q.kind !== 'город' || isSeat ? 600 : 400} ${Math.round(fs)}px Georgia,serif`; ctx.fillStyle = '#f4ead2'; ctx.fillText(t1, tx, Y1 + 0.5 * dpr);
    if (two) { ctx.font = `italic ${Math.round(fs2)}px Georgia,serif`; ctx.fillStyle = '#c9b993'; ctx.fillText(t2, tx, Y2 + 0.5 * dpr); tx += w2;
      ctx.font = `${Math.round(fs2)}px Georgia,serif`; ctx.fillStyle = '#e6d8b4'; if (t3) ctx.fillText(t3, tx, Y2 + 0.5 * dpr); tx += w3; }
    else { tx += w1; ctx.font = `${Math.round(fs2)}px Georgia,serif`; }
    if (t4) { const ac = FACTIONS[arm[0].owner] ? FACTIONS[arm[0].owner].color : '#ddd', fl = ' ⚑', wf = ctx.measureText(fl).width; ctx.lineWidth = 2 * dpr; ctx.strokeStyle = 'rgba(244,234,210,0.9)'; ctx.strokeText(fl, tx, Y2 + 0.5 * dpr); ctx.fillStyle = ac; ctx.fillText(fl, tx, Y2 + 0.5 * dpr); ctx.fillStyle = arm.some(a => a.owner === 'byz') ? '#ffd76a' : '#f4ead2'; ctx.fillText(t4.slice(2), tx + wf, Y2 + 0.5 * dpr); }
    RIVS.hits.push({ x0: x0 / dpr, y0: y0 / dpr, x1: (x0 + w) / dpr, y1: (y0 + h) / dpr, ax: t4 ? tx / dpr : null, i, rid: isSeat ? rid : null, arm: arm.map(a => a.id) });
  }
  ctx.restore(); };
}
// U6: войска, стоящие в городе своего региона (не в пути, в клетке города) — показываются внутри таблички, отдельный флажок скрыт
function settleArmies() {
  const out = {}; if (!G || !GRID.ok) return out;
  for (const a of G.armies) { if (a.route || a.leg) continue; if (armyCell(a) === cityCell(a.region)) (out[a.region] = out[a.region] || []).push(a); }
  return out;
}
// W1: лестница приближений — один вид сменяет другой, переход ±10 % масштаба вокруг границы:
//   до 1,6× — державы (уровень регионов 0,9–1,6× появится позже); 1,6–5× — провинции; с 3× — таблички поселений; с 5× — мелкие детали.
//   Подписей земель нет нигде.
// W2: подписи внутри границ — по буквам (mklabelsfit.py → MAPINFO.lfit): у каждой буквы позиция, угол и высота в px карты, игра масштабирует.
//   Держава сверяется с текущими владениями (sig) и названием; изменившиеся пересчитываются здесь тем же способом (lfitCalc).
const LADDER = { st: [0, 1.6], pv: [1.6, 5], plate: 3, detail: 5 };
const smooth01 = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const fadeIn = (z, b) => b <= 0 ? 1 : smooth01((z - b * 0.9) / (b * 0.2)), fadeOut = (z, b) => 1 - fadeIn(z, b);
const LBLR = { st: { font: '700', mn: 3, mx: 30, cap: 26 }, pv: { font: '400', mn: 3, mx: 10.5, bold: 0.045, cap: 18 } };   // Y1: cap — потолок высоты буквы на экране (px)   // X3: державы — до 30 px карты; Y4: провинции — до 10,5 px (+17 %), чуть толще (обводка цветом букв 4,5 % кегля)
const LBL_EXT = { hungary: 110, templars: 34 };   // Y3: как EXT в mklabelsfit.py — подпись может выходить на ничьё (за край зоны, море) не дальше R px карты
const LBL_MIN_SCR = 7;   // буквы мельче 7 px экрана не рисуем (нечитаемо); держава при отдалении появится, когда буквы подрастут
function provShare(k) {   // доля земли в регионе по площади
  const P = MAPINFO.provs; if (!PIX.rArea) { PIX.rArea = {}; P.forEach(p => { if (p && p[0] >= 0) PIX.rArea[p[0]] = (PIX.rArea[p[0]] || 0) + p[3]; }); }
  const p = P[k]; return p && p[0] >= 0 ? p[3] / (PIX.rArea[p[0]] || 1) : 0;
}
const fmtK = n => n < 10 ? n.toFixed(1).replace('.', ',') : String(Math.round(n));
// --- расчёт подписи (порт fit_label): главная часть фигуры; ось (самый длинный путь по середине фигуры) и хорды через 5 самых широких мест ---
function lfitCalc(m, W, H, text, font, hmax, hmin, spMax, fillF = 0.85) {   // m — маска W×H (1 — внутри); единицы — клетки маски
  const N = W * H, lab = new Int32Array(N).fill(-1); let best = -1, bestN = 0, nl = 0; const st = [];
  for (let i = 0; i < N; i++) { if (!m[i] || lab[i] >= 0) continue; let n = 0; st.push(i); lab[i] = nl;
    while (st.length) { const j = st.pop(), x = j % W; n++; for (const q of [x > 0 ? j - 1 : -1, x < W - 1 ? j + 1 : -1, j - W, j + W]) if (q >= 0 && q < N && m[q] && lab[q] < 0) { lab[q] = nl; st.push(q); } }
    if (n > bestN) { bestN = n; best = nl; } nl++; }
  if (best < 0) return null;
  const M = new Uint8Array(N); for (let i = 0; i < N; i++) M[i] = lab[i] === best ? 1 : 0;
  const ins = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y); return xi >= 0 && yi >= 0 && xi < W && yi < H && M[yi * W + xi] === 1; };
  const D = new Float32Array(N);   // расстояние до края (шамфер 1–√2), в клетках
  for (let i = 0; i < N; i++) D[i] = M[i] ? 1e9 : 0;
  const R2 = Math.SQRT2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!M[i]) continue; let v = D[i];
    v = Math.min(v, x > 0 ? D[i - 1] + 1 : 1, y > 0 ? D[i - W] + 1 : 1, x > 0 && y > 0 ? D[i - W - 1] + R2 : R2, x < W - 1 && y > 0 ? D[i - W + 1] + R2 : R2); D[i] = v; }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; if (!M[i]) continue; let v = D[i];
    v = Math.min(v, x < W - 1 ? D[i + 1] + 1 : 1, y < H - 1 ? D[i + W] + 1 : 1, x < W - 1 && y < H - 1 ? D[i + W + 1] + R2 : R2, x > 0 && y < H - 1 ? D[i + W - 1] + R2 : R2); D[i] = v; }
  let dmax = 0, imax = 0; for (let i = 0; i < N; i++) if (D[i] > dmax) { dmax = D[i]; imax = i; }
  const dAt = (x, y) => { x -= 0.5; y -= 0.5; const x0 = clamp(Math.floor(x), 0, W - 2), y0 = clamp(Math.floor(y), 0, H - 2), ax = clamp(x - x0, 0, 1), ay = clamp(y - y0, 0, 1), i = y0 * W + x0;
    return D[i] * (1 - ax) * (1 - ay) + D[i + 1] * ax * (1 - ay) + D[i + W] * (1 - ax) * ay + D[i + W + 1] * ax * ay; };
  const cands = [];
  {   // ось: две самые дальние (по фигуре) точки, путь между ними — по середине (шаг дороже у края)
    const far = (src, w) => { const d = new Float64Array(N).fill(Infinity), pr = new Int32Array(N).fill(-1), h = [[0, src]]; d[src] = 0;
      const push = e => { h.push(e); let k = h.length - 1; while (k) { const p = (k - 1) >> 1; if (h[p][0] <= h[k][0]) break; [h[p], h[k]] = [h[k], h[p]]; k = p; } };
      const pop = () => { const t = h[0], e = h.pop(); if (h.length) { h[0] = e; let k = 0; for (;;) { const a = 2 * k + 1, b = a + 1; let s = k; if (a < h.length && h[a][0] < h[s][0]) s = a; if (b < h.length && h[b][0] < h[s][0]) s = b; if (s === k) break; [h[s], h[k]] = [h[k], h[s]]; k = s; } } return t; };
      let last = src;
      while (h.length) { const [dv, i] = pop(); if (dv > d[i]) continue; last = i; const x = i % W;
        for (const [q, c] of [[x > 0 ? i - 1 : -1, 1], [x < W - 1 ? i + 1 : -1, 1], [i - W, 1], [i + W, 1], [x > 0 ? i - W - 1 : -1, R2], [x < W - 1 ? i - W + 1 : -1, R2], [x > 0 ? i + W - 1 : -1, R2], [x < W - 1 ? i + W + 1 : -1, R2]]) {
          if (q < 0 || q >= N || !M[q]) continue; const nd = dv + c * (w ? 1 + w / (D[q] * D[q]) : 1); if (nd < d[q]) { d[q] = nd; pr[q] = i; push([nd, q]); } } }
      let fi = src, fd = -1; for (let i = 0; i < N; i++) if (M[i] && isFinite(d[i]) && d[i] > fd) { fd = d[i]; fi = i; }
      return { fi, pr }; };
    const a = far(imax, 0).fi, r = far(a, Math.max(1, dmax * dmax * 0.5)), b = r.fi;
    let path = [], i = b; while (i >= 0 && path.length < N) { path.push([i % W + 0.5, Math.floor(i / W) + 0.5]); if (i === a) break; i = r.pr[i]; }
    if (path.length > 4) {
      const ddx = path[path.length - 1][0] - path[0][0], ddy = path[path.length - 1][1] - path[0][1];
      if (Math.abs(ddx) < 0.5 * Math.abs(ddy) ? ddy > 0 : ddx < 0) path.reverse();   // X2: слева направо; почти вертикальная — снизу вверх
      const s = Math.max(3, path.length / 10), r3 = Math.ceil(s * 3), sm = path.map((_, k) => { let sx = 0, sy = 0, sw = 0; for (let j = -r3; j <= r3; j++) { const q = path[clamp(k + j, 0, path.length - 1)], w = Math.exp(-j * j / (2 * s * s)); sx += q[0] * w; sy += q[1] * w; sw += w; } return [sx / sw, sy / sw]; });
      let ok = true; const ta = []; for (let k = 1; k < sm.length; k++) { const ang = Math.atan2(sm[k][1] - sm[k - 1][1], sm[k][0] - sm[k - 1][0]) * 180 / Math.PI; if (Math.abs(ang) >= 75 || ang > 60.5) { ok = false; break; } ta.push(Math.abs(ang)); }
      if (ok) { ta.sort((p, q) => p - q); cands.push([sm, lfitPen(ta[Math.floor(ta.length * 0.9)] || 0)]); }   // волной; штраф — по крутым местам
    }
  }
  const seeds = [], ord = []; for (let i = 0; i < N; i++) if (D[i] > dmax * 0.3) ord.push(i); ord.sort((p, q) => D[q] - D[p]);
  for (const i of ord.slice(0, 4000)) { const x = i % W, y = Math.floor(i / W); if (seeds.every(([sx, sy]) => (x - sx) ** 2 + (y - sy) ** 2 > (dmax * 0.8) ** 2)) seeds.push([x, y]); if (seeds.length >= 5) break; }
  for (const [sx, sy] of seeds) for (let a = -90; a <= 60; a += 5) {   // X2: от вертикали «снизу вверх» до 60° вниз
    const r = a * Math.PI / 180, ca = Math.cos(r), sa = Math.sin(r), x = sx + 0.5, y = sy + 0.5, t = [0, 0];
    for (const [k, sg] of [[0, -1], [1, 1]]) { let u = 0; while (ins(x + sg * u * ca, y + sg * u * sa)) u++; t[k] = u; }
    if (t[0] + t[1] <= 4) continue; const p0 = [x - t[0] * ca, y - t[0] * sa], p1 = [x + t[1] * ca, y + t[1] * sa], pts = [];
    for (let k = 0; k < 40; k++) pts.push([p0[0] + (p1[0] - p0[0]) * k / 39, p0[1] + (p1[1] - p0[1]) * k / 39]); cands.push([pts, lfitPen(a)]);
  }
  const cv = PIX.lcv || (PIX.lcv = document.createElement('canvas')), cx = cv.getContext('2d'); cx.font = `${font} 100px Georgia,serif`;
  const a1 = [...text].map(c => cx.measureText(c).width / 100);
  let bestR = null;
  for (const [pts, pn] of cands) {
    const seg = [0]; for (let k = 1; k < pts.length; k++) seg.push(seg[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    const Lp = seg[seg.length - 1]; if (Lp < 6) continue;
    const th = pts.map(p => dAt(p[0], p[1])).sort((p, q) => p - q)[Math.floor(pts.length * 0.2)], hm = Math.min(hmax, th * 2.0); if (hm < hmin) continue;
    const at = sc => { let k = 1; while (k < seg.length - 1 && seg[k] < sc) k++; const t = clamp((sc - seg[k - 1]) / ((seg[k] - seg[k - 1]) || 1), 0, 1);
      return [pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * t, pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * t, Math.atan2(pts[k][1] - pts[k - 1][1], pts[k][0] - pts[k - 1][0]) * 180 / Math.PI]; };
    for (let s = 0; s < 22; s++) {
      const h = hm * Math.pow(hmin / hm, s / 21), av = a1.map(a => a * h), nat = av.reduce((p, q) => p + q, 0), span = Lp * fillF; if (nat > span) continue;
      const n = av.length, gap = Math.min((span - nat) / Math.max(n - 1, 1), h * spMax), total = nat + gap * (n - 1); let p = (Lp - total) / 2, ok = true; const g = [];
      for (let k = 0; k < n && ok; k++) { const [x, y, ang] = at(p + av[k] / 2), ca = Math.cos(ang * Math.PI / 180), sa = Math.sin(ang * Math.PI / 180);
        if (text[k] !== ' ') for (const u of [-av[k] / 2, 0, av[k] / 2]) for (const v of [-h * 0.42, 0, h * 0.42]) if (!ins(x + u * ca - v * sa, y + u * sa + v * ca)) ok = false;
        g.push([text[k], x, y, ang]); p += av[k] + gap; }
      if (ok) { const sc = h * (1 - pn); if (!bestR || sc > bestR.sc * 1.03 || (sc >= bestR.sc * 0.97 && total > bestR.total)) bestR = { h, g, total, sc }; break; }
    }
  }
  return bestR;
}
function lfitPen(a) { a = Math.abs(a); return a <= 35 ? 0 : 0.25 * (a - 35) / 55; }   // X2: наклон круче 35° — со штрафом (25 % при 90°)
function lfitSig(lands) { let s = 0; for (const k of lands) s += (k + 1) * (k + 7); return lands.length + ':' + s; }
function lfitState(f, lands, text) {   // держава по текущим землям: сетка 2 px карты (как в mklabelsfit.py), у крупных — 3–4 px
  const bb = PIX.bb; let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; const set = new Set(lands), R = LBL_EXT[f] || 0;
  for (const k of lands) { const o = (k + 1) * 4; if (bb[o + 2] < 0) continue; x0 = Math.min(x0, bb[o]); y0 = Math.min(y0, bb[o + 1]); x1 = Math.max(x1, bb[o + 2]); y1 = Math.max(y1, bb[o + 3]); }
  if (x1 < 0) return null;
  x0 = Math.max(0, x0 - R); y0 = Math.max(0, y0 - R); x1 = Math.min(PIX.w - 2, x1 + R); y1 = Math.min(PIX.h - 2, y1 + R);
  let S = 2; while ((x1 - x0) * (y1 - y0) / (S * S) > 90000) S++;   // крупная держава — сетка грубее (пересчёт ≲ 0,3 с)
  x0 -= x0 % S; y0 -= y0 % S;
  const W = Math.floor((x1 - x0) / S) + 1, H = Math.floor((y1 - y0) / S) + 1, m = new Uint8Array(W * H);
  if (W < 2 || H < 2) return null; // tiny holdings use the atlas fallback anchors
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const gx = x0 + x * S + 1, gy = y0 + y * S + 1; if (gx >= PIX.w || gy >= PIX.h) continue; const v = PIX.ids[gy * PIX.w + gx]; if (v && set.has(v - 1)) m[y * W + x] = 1; }
  if (R) {   // Y3: можно выйти на ничьё (за край зоны, море) не дальше R px карты — двухпроходная фаска (≈ евклидово)
    const d = new Float32Array(W * H).fill(1e9), r = R / S;
    for (let i = 0; i < W * H; i++) if (m[i]) d[i] = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; let v = d[i];
      if (x) v = Math.min(v, d[i - 1] + 1); if (y) { v = Math.min(v, d[i - W] + 1); if (x) v = Math.min(v, d[i - W - 1] + 1.414); if (x < W - 1) v = Math.min(v, d[i - W + 1] + 1.414); } d[i] = v; }
    for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; let v = d[i];
      if (x < W - 1) v = Math.min(v, d[i + 1] + 1); if (y < H - 1) { v = Math.min(v, d[i + W] + 1); if (x < W - 1) v = Math.min(v, d[i + W + 1] + 1.414); if (x) v = Math.min(v, d[i + W - 1] + 1.414); } d[i] = v; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!m[i] && d[i] <= r && !PIX.ids[(y0 + y * S + 1) * PIX.w + x0 + x * S + 1]) m[i] = 1; }
  }
  const rs = []; for (const t of text) { const r = lfitCalc(m, W, H, t.toUpperCase(), LBLR.st.font, LBLR.st.mx / S, LBLR.st.mn / S, 0.6, 0.9); if (r) rs.push([r, t]); }
  if (!rs.length) return null;   // X3, Y3: краткое — если полное не влезло или мельче 11,5 px, а краткое в 1,5 раза крупнее
  const [r, t] = rs.length === 1 || rs[0][0].h * S >= 11.5 || rs[0][0].h * 1.5 >= rs[1][0].h ? rs[0] : rs[1];
  return { t: t.toUpperCase(), h: r.h * S, g: r.g.map(([c, x, y, a]) => [c, x0 + x * S, y0 + y * S, a]) };
}
function stateLabels() {   // подписи держав по текущим владениям: из сборки, если земли и название те же; иначе — пересчёт (только изменившиеся)
  const sig0 = JSON.stringify([G.prov, Object.keys(FACTIONS).map(f => [fname(f), fshort(f)])]); if (PIX.stl && PIX.stl.sig === sig0) return PIX.stl.list;
  const P = MAPINFO.provs, own = {}, LF = (MAPINFO.lfit && MAPINFO.lfit.st) || {}, C = PIX.lfc || (PIX.lfc = {}), list = [];
  G.prov.forEach((f, k) => { if (f && f !== 'free' && f !== 'rebel' && FACTIONS[f] && P[k] && P[k][0] >= 0) (own[f] = own[f] || []).push(k); });
  // A checksum alone can collide when provinces are exchanged. Reuse the
  // offline fit only for the exact starting lands; cache dynamic fits by exact ownership.
  if (!PIX.lfitInitial) {
    PIX.lfitInitial = {};
    P.forEach((p,k) => {
      if (!p || p[0] < 0) return;
      const f = p[6] || REGION_DEFS[p[0]][2];
      if (f) (PIX.lfitInitial[f] ||= []).push(k);
    });
  }
  for (const f in own) {
    const sg = lfitSig(own[f]), lands = own[f].join(',');
    const area=own[f].reduce((sum,k)=>sum+(P[k][3]||0),0);
    const nm=stateLabelName({area,name:fname(f).toUpperCase(),short:stateLabelShort(f,fshort(f)||fname(f),G.fshort&&G.fshort[f])});
    const key = JSON.stringify([lands,nm]); let L = null;
    const initial = PIX.lfitInitial[f];
    if (LF[f] && initial && initial.join(',') === lands && LF[f].sig === sg &&
        LF[f].t === nm) L = LF[f];
    else if (C[f] && C[f].key === key) L = C[f].L;
    else { L = lfitState(f, own[f], [nm]); C[f] = { key, L }; }
    if (L) list.push(Object.assign({ lv: 'st', f }, L));
  }
  for (const t of list) lblBox(t);
  PIX.stl = { sig: sig0, list }; return list;
}
// X7: цвет подписи державы — её цвет ×0,7, но не светлее яркости 0,26 (тот же тон): светлые державы (Западный Рум, Болгария) иначе сливаются
//     с землёй и со своей заливкой; ореол светлее и шире
function stLabelCol(f) {
  const C = PIX.stc || (PIX.stc = {}); if (C[f]) return C[f];
  const n = parseInt((FACTIONS[f].color || '#444').slice(1), 16); let r = ((n >> 16) & 255) * 0.7, g = ((n >> 8) & 255) * 0.7, b = (n & 255) * 0.7;
  const L = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; if (L > 0.26) { const k = 0.26 / L; r *= k; g *= k; b *= k; }
  return C[f] = `rgb(${r | 0},${g | 0},${b | 0})`;
}
// Y1: строки подписи (у двустрочной — n1 букв в первой) с длиной дуги по центрам букв — для сжатия к центру вдоль той же линии
function lblLines(t) {
  if (t.ln) return t.ln; const n = t.g.length, cut = t.n1 ? [[0, t.n1], [t.n1, n]] : [[0, n]];
  return t.ln = cut.map(([a, b]) => { const s = [0]; for (let i = a + 1; i < b; i++) s.push(s[s.length - 1] + Math.hypot(t.g[i][1] - t.g[i - 1][1], t.g[i][2] - t.g[i - 1][2])); return { a, b, s }; });
}
// Y1: буквы, сдвинутые к центру своей строки в k раз (по дуге); у двустрочной — и строки друг к другу. Так же — в mklabelsfit.py (проверка «внутри»)
function lblShrink(t, k) {
  if (k >= 0.999) return t.g; const L = lblLines(t), out = [], mids = [];
  const at = (ln, q) => { const s = ln.s, g = t.g; let j = 0; while (j < s.length - 2 && s[j + 1] < q) j++;
    if (s.length === 1) return [g[ln.a][1], g[ln.a][2], g[ln.a][3]]; const u = s[j + 1] > s[j] ? clamp((q - s[j]) / (s[j + 1] - s[j]), 0, 1) : 0, A = g[ln.a + j], B = g[ln.a + j + 1];
    return [A[1] + (B[1] - A[1]) * u, A[2] + (B[2] - A[2]) * u, A[3] + (B[3] - A[3]) * u]; };
  for (const ln of L) { const sc = ln.s[ln.s.length - 1] / 2; mids.push(at(ln, sc)); for (let i = ln.a; i < ln.b; i++) { const p = at(ln, sc + (ln.s[i - ln.a] - sc) * k); out.push([t.g[i][0], p[0], p[1], p[2]]); } }
  if (L.length > 1) { const mx = mids.reduce((a, m) => a + m[0], 0) / mids.length, my = mids.reduce((a, m) => a + m[1], 0) / mids.length;
    L.forEach((ln, j) => { const dx = (mx - mids[j][0]) * (1 - k), dy = (my - mids[j][1]) * (1 - k); for (let i = ln.a; i < ln.b; i++) { out[i][1] += dx; out[i][2] += dy; } }); }
  return out;
}
function lblBox(t) { if (t.bx) return t; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const g of t.g) { x0 = Math.min(x0, g[1]); y0 = Math.min(y0, g[2]); x1 = Math.max(x1, g[1]); y1 = Math.max(y1, g[2]); } t.bx = [x0 - t.h, y0 - t.h, x1 + t.h, y1 + t.h]; return t; }
// AD7: подпись региона — прямой горизонтальной строкой в середине, если так она целиком (≥ 96 %) внутри своего региона; иначе — чуть мельче;
// не влезает и так — остаётся дугой из сборки (изгиб — только у маленьких и вытянутых регионов). Межбуквенный шаг — как в сборке
function lblStraight(t, g) {
  if (!PIX.ids || !t.g || !t.g.length) return t;
  const P = MAPINFO.provs, W = PIX.w, H = PIX.h, sc = PIX.s, ids = PIX.ids, L = lblLines(t);
  const inReg = (x, y) => { const px = Math.floor(x / sc), py = Math.floor(y / sc); if (px < 0 || py < 0 || px >= W || py >= H) return false; const v = ids[py * W + px]; return !!v && !!P[v - 1] && P[v - 1][0] === g; };
  let mx = 0, my = 0; for (const q of t.g) { mx += q[1]; my += q[2]; } mx /= t.g.length; my /= t.g.length;
  for (const k of [1, 0.85, 0.72]) {
    const h = t.h * k, gap = h * 1.25, out = []; let tot = 0, ins = 0;
    L.forEach((ln, j) => { const len = ln.s[ln.s.length - 1] * k, y = my + (j - (L.length - 1) / 2) * gap, x0 = mx - len / 2;
      for (let i = ln.a; i < ln.b; i++) out.push([t.g[i][0], x0 + ln.s[i - ln.a] * k, y, 0]);
      for (let yy = y - h * 0.4; yy <= y + h * 0.4; yy += 1.5) for (let xx = x0 - h * 0.4; xx <= x0 + len + h * 0.4; xx += 1.5) { tot++; if (inReg(xx, yy)) ins++; } });
    if (tot && ins >= tot * 0.96) return Object.assign({}, t, { g: out, h, ln: undefined, bx: undefined, nc: false, straight: true });
  }
  return t;
}
function provLabels() {
  if (PIX.pvl) return PIX.pvl; const LF = (MAPINFO.lfit && MAPINFO.lfit.pv) || {}, out = [];
  for (const g in LF) { const id = ID_BY_IDX[+g]; if (id) out.push(lblBox(lblStraight(Object.assign({ lv: 'pv', id }, LF[g]), +g))); }
  return PIX.pvl = out;
}
// Режим подписей (кнопка «Аа» у масштаба, localStorage poly_lbl): std — как было (державы до 1,6×, регионы 1,6–5×);
//   st — державы видны на любом приближении; pv — регионы на любом приближении. Таблички владений — всегда с 3×.
const LBLMODES = { std: 'Обычные подписи', st: 'Государства', pv: 'Регионы и провинции' };
UI.lblMode = (() => { try { const m = localStorage.getItem('poly_lbl'); return m in LBLMODES ? m : 'std'; } catch (e) { return 'std'; } })();
function setLblMode(m) { UI.lblMode = m in LBLMODES ? m : 'std'; try { localStorage.setItem('poly_lbl', UI.lblMode); } catch (e) {} const b = $('zlbl'); if (b) { b.classList.toggle('on', UI.lblMode !== 'std'); b.title = 'Подписи: ' + LBLMODES[UI.lblMode]; } document.querySelectorAll('#lblmenu button').forEach(q => q.classList.toggle('on', q.dataset.m === UI.lblMode)); scheduleVector(); }
const ovRects = (rs, list) => {   // доля букв подписи (прямоугольники на экране), закрытых уже нарисованными (с их непрозрачностью)
  if (!rs.length) return 0; let sum = 0;
  for (const r of rs) { const ar = Math.max(1, (r[2] - r[0]) * (r[3] - r[1])); let o = 0; for (const [qs, w] of list) for (const q of qs) { const ix = Math.min(r[2], q[2]) - Math.max(r[0], q[0]), iy = Math.min(r[3], q[3]) - Math.max(r[1], q[1]); if (ix > 0 && iy > 0) o += ix * iy / ar * w; } sum += Math.min(1, o); }
  return sum / rs.length;
};
// Подпись по видимой части (режимы подписей, сильное приближение): центр тяжести видимых земель державы/региона — точки на сетке,
//   привязанной к карте (при сдвиге камеры не дрожит), у краёв экрана вес плавно падает — подпись едет плавно, а не прыгает.
function viewNames(ctx, vx0, vy0, vx1, vy1, z, dpr, v, keyOf, textOf, sty, a0, drawn) {
  if (a0 <= 0.01 || !PIX.ids) return; const Wv = vx1 - vx0, Hv = vy1 - vy0, st = Math.pow(2, Math.round(Math.log2(Math.max(Wv, Hv) / 36))), acc = new Map(); let tot = 0;
  for (let gy = Math.floor(vy0 / st); gy * st <= vy1; gy++) for (let gx = Math.floor(vx0 / st); gx * st <= vx1; gx++) {
    const x = gx * st + st / 2, y = gy * st + st / 2; if (x < vx0 || x > vx1 || y < vy0 || y > vy1) continue;
    const w = smooth01(Math.min(x - vx0, vx1 - x) / (Wv * 0.12)) * smooth01(Math.min(y - vy0, vy1 - y) / (Hv * 0.12)); tot += 1;
    const px = Math.floor(x / PIX.s), py = Math.floor(y / PIX.s); if (px < 0 || py < 0 || px >= PIX.w || py >= PIX.h) continue;
    const id = PIX.ids[py * PIX.w + px]; if (!id || w <= 0) continue; const k = keyOf(id - 1); if (k == null) continue;
    let q = acc.get(k); if (!q) acc.set(k, q = [0, 0, 0]); q[0] += w; q[1] += x * w; q[2] += y * w;
  }
  const L = [...acc].filter(([, q]) => q[0] >= tot * 0.04).sort((a, b) => b[1][0] - a[1][0]);
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; if ('letterSpacing' in ctx) ctx.letterSpacing = (sty.ls * dpr) + 'px';
  const fs = sty.fs * dpr; ctx.font = `${sty.font} ${fs.toFixed(1)}px Georgia,serif`; ctx.lineJoin = 'round';
  for (const [k, q] of L) {
    const t = textOf(k); if (!t) continue; const wq = smooth01((q[0] / tot - 0.04) / 0.08);
    const w = ctx.measureText(t).width, X = clamp(dpr * (v.x + q[1] / q[0] * z), w / 2 + 8 * dpr, dpr * (v.x + vx1 * z) - w / 2 - 8 * dpr), Y = dpr * (v.y + q[2] / q[0] * z);
    const r = [X - w / 2 - 3 * dpr, Y - fs * 0.7, X + w / 2 + 3 * dpr, Y + fs * 0.7], a = a0 * wq * clamp(1 - ovRects([r], drawn) * 2.2, 0, 1); if (a < 0.02) continue; drawn.push([[r], a / a0]);
    ctx.globalAlpha = a; ctx.lineWidth = sty.lw * dpr; ctx.strokeStyle = sty.halo; ctx.strokeText(t, X, Y); ctx.fillStyle = sty.fill(k); ctx.fillText(t, X, Y);
  }
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
}
// Adaptive faction labels: layout in CSS pixels, independent of device pixel ratio.
const STATE_LABEL = { min: 7.5, max: 34, gap: 0.65, minArea: 52, majorArea: 120000, fullNameArea: 100000 };
// Map names differ from diplomatic short names (which may be demonyms).
// The area threshold is in world-map square units, never screen pixels.
const STATE_MAP_SHORT = {byz:'Романия', bulgaria:'Болгария', serbia:'Сербия',
  seljuk:'Западный Рум', rum_east:'Восточный Рум', ilkhan:'Ильханат',
  osman:'Осман', makri:'Ликия'};
function stateLabelShort(f, fallback, customShort) {
  return (customShort || STATE_MAP_SHORT[f] || fallback).toUpperCase();
}
function stateLabelName(e) {
  return e.area >= STATE_LABEL.fullNameArea ? e.name : (e.short || e.name);
}
function stateLabelIntersects(a, b) {
  return a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
}
function stateLabelBounds(rects) {
  return rects.reduce((b, r) => [Math.min(b[0], r[0]), Math.min(b[1], r[1]),
    Math.max(b[2], r[2]), Math.max(b[3], r[3])], [Infinity, Infinity, -Infinity, -Infinity]);
}
function stateLabelConflicts(candidate, placed) {
  return placed.some(p => stateLabelIntersects(candidate.box, p.box) &&
    candidate.rects.some(r => p.rects.some(q => stateLabelIntersects(r, q))));
}
// A convex envelope covers the entire name, not just individual letters.
// Since all projected envelopes shrink in world coordinates as zoom increases,
// names which fit at their activation zoom cannot collide at any greater zoom.
function stateLabelHull(p) {
  if (p.hull) return p.hull;
  const pts=[];
  for(const [x0,y0,x1,y1] of p.rects) pts.push([x0,y0],[x1,y0],[x1,y1],[x0,y1]);
  pts.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const half=points=>{const out=[];for(const q of points){while(out.length>=2&&cross(out[out.length-2],out[out.length-1],q)<=0)out.pop();out.push(q);}return out;};
  const lo=half(pts), hi=half(pts.slice().reverse());
  return p.hull=lo.slice(0,-1).concat(hi.slice(0,-1));
}
function stateLabelEnvelopesOverlap(a,b) {
  if(!stateLabelIntersects(a.box,b.box))return false;
  const A=stateLabelHull(a), B=stateLabelHull(b);
  for(const poly of [A,B]) for(let i=0;i<poly.length;i++) {
    const p=poly[i], q=poly[(i+1)%poly.length], nx=p[1]-q[1], ny=q[0]-p[0];
    let amin=Infinity,amax=-Infinity,bmin=Infinity,bmax=-Infinity;
    for(const v of A){const d=v[0]*nx+v[1]*ny;amin=Math.min(amin,d);amax=Math.max(amax,d);}
    for(const v of B){const d=v[0]*nx+v[1]*ny;bmin=Math.min(bmin,d);bmax=Math.max(bmax,d);}
    if(amax<=bmin||bmax<=amin)return false;
  }
  return true;
}
function stateLabelEnvelopeConflicts(candidate,placed) {
  return placed.some(p=>stateLabelEnvelopesOverlap(candidate,p));
}

function stateLabelEntries() {
  const fitted = stateLabels();
  if (PIX.stateEntries && PIX.stateEntries.fitted === fitted) return PIX.stateEntries.entries;
  const by = new Map(fitted.map(t => [t.f, { f: t.f, curve: t, area: 0, anchors: [] }]));
  MAPINFO.provs.forEach((p, k) => {
    const f = G.prov[k];
    if (!p || p[0] < 0 || !f || f === 'free' || f === 'rebel' || !FACTIONS[f]) return;
    if (!by.has(f)) by.set(f, { f, curve: null, area: 0, anchors: [] });
    const e = by.get(f);
    e.area += p[3] || 0;
    e.anchors.push([p[1], p[2], p[3] || 0]);
  });
  const entries = [...by.values()].map(e => {
    e.anchors.sort((a, b) => b[2] - a[2]);
    e.anchors = e.anchors.slice(0, 8);
    e.name = fname(e.f).toUpperCase();
    e.short = stateLabelShort(e.f,fshort(e.f)||e.name,G.fshort&&G.fshort[e.f]);
    return e;
  });
  PIX.stateEntries = { fitted, entries };
  return entries;
}
function stateLabelSamples(bounds, z, v, ownerAt) {
  // World-aligned sampling keeps anchors stable while panning.
  const step = Math.pow(2, Math.round(Math.log2(24 / z)));
  const out = new Map();
  for (let y = Math.floor((bounds[1] - v.y) / z / step) * step + step / 2;
       v.y + y * z < bounds[3]; y += step) {
    for (let x = Math.floor((bounds[0] - v.x) / z / step) * step + step / 2;
         v.x + x * z < bounds[2]; x += step) {
      const X = v.x + x * z, Y = v.y + y * z;
      if (X < bounds[0] || Y < bounds[1]) continue;
      const f = ownerAt(x, y); if (!f) continue;
      let s = out.get(f);
      if (!s) out.set(f, s = { points: [], x: 0, y: 0, area: 0 });
      s.points.push([X, Y]); s.x += X; s.y += Y; s.area += (step * z) ** 2;
    }
  }
  for (const s of out.values()) { s.x /= s.points.length; s.y /= s.points.length; }
  return out;
}
// Optional preference, not a prescribed position. Every candidate must pass the
// same territorial and global collision checks, even after a conquest.
const STATE_LABEL_STYLE = {trebizond:'arc', rum_east:'tilted', armenia:'arc'};
function stateLabelSeaAt(x,y) {
  return typeof WV !== 'undefined' && !!WV.md && seaAt(x,y)>=128;
}
function stateLabelLayout(ctx, entries, bounds, z, v, ownerAt, reserved = [], waterAt = ()=>false) {
  if (!(z > 0) || bounds[2] <= bounds[0] || bounds[3] <= bounds[1]) return [];
  const samples = stateLabelSamples(bounds, z, v, ownerAt), placed = reserved.slice(), metrics = new Map();
  const point = (x, y) => [v.x + x * z, v.y + y * z];
  const owner = (x, y) => ownerAt((x - v.x) / z, (y - v.y) / z);
  const water = (x,y) => waterAt((x-v.x)/z,(y-v.y)/z);
  const measure = (c, fs) => {
    const key = fs + '|' + c;
    if (metrics.has(key)) return metrics.get(key);
    ctx.font = '700 ' + fs + 'px Georgia,serif';
    const m = ctx.measureText(c), w = m.width;
    const hx = Math.max(w / 2, Math.abs(m.actualBoundingBoxLeft || 0), Math.abs(m.actualBoundingBoxRight || 0));
    const hy = Math.max(fs * 0.53, Math.abs(m.actualBoundingBoxAscent || 0), Math.abs(m.actualBoundingBoxDescent || 0));
    const result = { w, hx, hy };
    metrics.set(key, result); return result;
  };
  const make = (e, gl, fs, kind) => {
    const rects = []; let own = 0, n = 0, inkOwn = 0, inkSea = 0, inkForeign = 0, inkN = 0, cx = 0, cy = 0;
    const major = e.area >= STATE_LABEL.majorArea, inkPoints = [];
    // The measured, rotated glyph box includes the halo plus a small visual gap.
    const pad = Math.max(0.75, fs / 10) + STATE_LABEL.gap;
    for (const [c, x, y, angle] of gl) {
      if (c === ' ') continue;
      const m = measure(c, fs), ca = Math.abs(Math.cos(angle)), sa = Math.abs(Math.sin(angle));
      const hx = m.hx * ca + m.hy * sa + pad, hy = m.hx * sa + m.hy * ca + pad;
      rects.push([x - hx, y - hy, x + hx, y + hy]);
      n++; cx += x; cy += y; if (owner(x, y) === e.f) own++;
      {
        // Sample the rotated ink footprint, excluding the decorative halo.
        // A center-only check allowed most of a large name to spill over a border.
        const co=Math.cos(angle), si=Math.sin(angle);
        for (const u of [-0.75,0,0.75]) for (const w of [-0.75,0,0.75]) {
          const X=x+u*m.hx*co-w*m.hy*si, Y=y+u*m.hx*si+w*m.hy*co;
          inkN++; if(major)inkPoints.push([X,Y]); const o=owner(X,Y);
          if(o===e.f)inkOwn++;else if(!o&&water(X,Y))inkSea++;else inkForeign++;
        }
      }
    }
    if (!n || own / n < (kind === 'curve' ? 0.42 : 0.48)) return null;
    if (major) {
      cx/=n; cy/=n;
      if (owner(cx,cy)!==e.f || own/n<0.72 || inkOwn/inkN<0.66) return null;
      // The footprint contracts towards this anchor as zoom increases. In
      // concave or newly split states, the path can cross a foreign enclave.
      // Prefer an arrangement that stays on the state throughout contraction.
      for (const k of [0.9,0.8,0.7,0.6,0.5,0.4,0.3,0.2,0.1]) {
        let inside=0;
        for (const [x,y] of inkPoints) if (owner(cx+(x-cx)*k,cy+(y-cy)*k)===e.f) inside++;
        if (inside/inkN<0.64) return null;
      }
    }
    const box = stateLabelBounds(rects);
    if (box[0] < bounds[0] + 2 || box[1] < bounds[1] + 2 ||
        box[2] > bounds[2] - 2 || box[3] > bounds[3] - 2) return null;
    return { f:e.f,gl,fs,rects,box,kind,area:e.area,identity:stateLabelIdentity(e), coverage:inkOwn/inkN, sea:inkSea/inkN, foreign:inkForeign/inkN };
  };
  const straight = (text, fs, x, y, angle, two) => {
    let rows = [text];
    if (two) {
      const words = text.split(/\s+/); if (words.length < 2) return null;
      let best = Infinity;
      for (let i = 1; i < words.length; i++) {
        const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
        const diff = Math.abs(a.length - b.length);
        if (diff < best) { best = diff; rows = [a, b]; }
      }
    }
    const ca = Math.cos(angle), sa = Math.sin(angle), gap = fs * (fs >= 13 ? 0.24 : 0.10), gl = [];
    rows.forEach((row, j) => {
      const chars = [...row], widths = chars.map(c => measure(c, fs).w);
      const total = widths.reduce((a, b) => a + b, 0) + gap * Math.max(0, chars.length - 1);
      let offset = -total / 2; const dy = (j - (rows.length - 1) / 2) * fs * 1.18;
      chars.forEach((c, i) => { const dx = offset + widths[i] / 2;
        gl.push([c, x + dx * ca - dy * sa, y + dx * sa + dy * ca, angle]); offset += widths[i] + gap; });
    });
    return gl;
  };
  // Circular arc with uniformly spaced letter centers along the baseline.
  // bend is the signed tangent at the end of the line (at most 26 degrees).
  const arc=(text,fs,x,y,angle,bend)=>{
    const chars=[...text], widths=chars.map(c=>measure(c,fs).w), gap=fs*(fs>=13?.24:.10);
    const total=widths.reduce((a,b)=>a+b,0)+gap*Math.max(0,chars.length-1);
    if(!total||chars.length<4)return null;
    const R=total/(2*bend), co=Math.cos(angle),si=Math.sin(angle);
    let offset=-total/2;
    return chars.map((c,i)=>{
      const u=(offset+widths[i]/2)/R, dx=R*Math.sin(u),dy=R*(1-Math.cos(u));
      offset+=widths[i]+gap;
      return [c,x+dx*co-dy*si,y+dx*si+dy*co,angle+u];
    });
  };
  const sorted = entries.map(e => {
    const s = samples.get(e.f), projected = e.area * z * z;
    const area = Math.min(projected, (bounds[2]-bounds[0])*(bounds[3]-bounds[1])*0.45);
    return { e, s, area, priority: e.f === 'byz' ? 1 : 0 };
  }).filter(o => o.e.area * z * z >= STATE_LABEL.minArea)
    .sort((a, b) => b.priority - a.priority || b.e.area - a.e.area || a.e.f.localeCompare(b.e.f));
  for (const { e, s, area } of sorted) {
    const t = e.curve, anchors = [], addAnchor = (x, y) => {
      if (x < bounds[0] || x > bounds[2] || y < bounds[1] || y > bounds[3] ||
          owner(x, y) !== e.f || anchors.some(p => Math.hypot(p[0] - x, p[1] - y) < 5)) return;
      anchors.push([x, y]);
    };
    let mx = 0, my = 0, angle = 0;
    if (t && t.g.length) {
      for (const q of t.g) { mx += q[1]; my += q[2]; }
      mx /= t.g.length; my /= t.g.length;
      addAnchor(...point(mx, my));
      const first = t.g[0], last = t.g[t.g.length - 1];
      angle = clamp(Math.atan2(last[2] - first[2], last[1] - first[1]), -Math.PI / 4, Math.PI / 4);
    }
    if (s) {
      addAnchor(s.x, s.y);
      // Try the closest owned sample to the visible centroid, then alternative interior points.
      const near = s.points.slice().sort((a, b) => (a[0] - s.x) ** 2 + (a[1] - s.y) ** 2 -
        ((b[0] - s.x) ** 2 + (b[1] - s.y) ** 2));
      for (const p of near.slice(0, 5)) addAnchor(...p);
    }
    for (const p of e.anchors) addAnchor(...point(p[0], p[1]));
    if (!anchors.length && !t) continue;
    // Stronger typographic hierarchy. Test larger letters before resorting to
    // a tiny full name; the short form may be more legible on a narrow state.
    const desired = Math.min(STATE_LABEL.max, Math.max(STATE_LABEL.min, 6 + Math.sqrt(area) * 0.115));
    const accept = candidate => {
      if (!candidate || stateLabelEnvelopeConflicts(candidate, placed)) return false;
      placed.push(candidate); return true;
    };
    let done = false;
    const hint=STATE_LABEL_STYLE[e.f];
    const names = [stateLabelName(e)];
    for (const factor of [1, 0.85, 0.72, 0.60, 0.48, 0]) {
      const fs = factor ? Math.floor(desired * factor * 2) / 2 : STATE_LABEL.min;
      if (fs < STATE_LABEL.min) continue;
      // Preserve the established arrangement when it is already good. The
      // hinted states and difficult placements get a wider set of forms.
      const options=[];
      const offer=c=>{
        if(c&&!stateLabelEnvelopeConflicts(c,placed))options.push(c);
      };
      if (t && t.t === names[0] && t.g.length && t.h > 0) {
        const natural = t.h * z, k = fs / natural, center = point(mx,my);
        if (k <= 3.5) {
          const gl = t.g.map(([c,x,y,a]) => [c,center[0]+(x-mx)*z*k,center[1]+(y-my)*z*k,a*Math.PI/180]);
          offer(make(e,gl,fs,'curve'));
        }
      }
      for (const name of names) {
        for (const [x,y] of anchors.slice(0,10)) {
          for (const [a,two] of [[angle,false],[0,false],[0,true]]) {
            const gl=straight(name,fs,x,y,a,two);
            if(gl)offer(make(e,gl,fs,two?'two-line':Math.abs(a)>.05?'tilted':'straight'));
            if(!hint&&options.length&&options[0].foreign<=.25)break;
          }
          if(!hint&&options.length&&options[0].foreign<=.25)break;
        }
        if(!hint&&options.length&&options[0].foreign<=.25)break;
      }
      if(!hint&&options.length&&options[0].foreign<=.25) {
        placed.push(options[0]);done=true;break;
      }
      // Search both concavities and a small range of readable tilts. Prefer
      // real land, allow water, and strongly penalize foreign/unowned land.
      const angles=[...new Set([angle,angle-.18,angle+.18,-.22,.22,0].map(a=>clamp(a,-.52,.52)))];
      for(const name of names)for(const [x,y] of anchors.slice(0,hint?8:4))for(const a of angles) {
        if(Math.abs(a)>.07)offer(make(e,straight(name,fs,x,y,a,false),fs,'tilted'));
        for(const bend of [-.42,-.22,.22,.42]) {
          const gl=arc(name,fs,x,y,a,bend);
          if(gl&&gl.every(g=>Math.abs(g[3])<=.90))offer(make(e,gl,fs,'arc'));
        }
      }
      const score=c=>c.coverage+.28*c.sea-2.0*c.foreign+
        (hint&&c.kind===hint?.22:0);
      // Never use a new expressive form if a substantial part lies on
      // foreign land. Existing straight/fit options remain a last resort
      // for tiny, densely packed states, where readability needs compromise.
      const good=options.filter(c=>c.foreign<=.25);
      good.sort((a,b)=>score(b)-score(a));
      if(good.length){placed.push(good[0]);done=true;break;}
      if(options.length&&factor===0){
        const legacy=options.filter(c=>c.kind!=='arc').sort((a,b)=>score(b)-score(a));
        if(legacy.length){placed.push(legacy[0]);done=true;break;}
      }
      if (done) break;
    }
  }
  return placed.slice(reserved.length);
}
// Camera-independent atlas. The map is laid out at a few reference scales,
// and each state keeps the first successful world anchor. Zoom only changes
// projection and visibility; there is no delayed reflow or replacement timer.
const STATE_LABEL_LEVELS = [0.20, 0.29, 0.46, 0.75, 1.25, 2.1, 3.5];
function stateLabelIdentity(e) { return e.name + '|' + e.short + '|' + e.area; }
function stateLabelRef(p,z,v,tier=0) {
  // The average of glyph-box centers is inside the convex envelope, ensuring
  // homothetic scaling is nested in world coordinates.
  let cx=0,cy=0;
  for(const q of p.rects){cx+=(q[0]+q[2])/2;cy+=(q[1]+q[3])/2;}
  return {p,z,x:v.x,y:v.y,tier,cx:cx/p.rects.length,cy:cy/p.rects.length};
}
function stateLabelProject(ref,z,v) {
  const p=ref.p, cx=ref.cx, cy=ref.cy;
  const x=v.x+(cx-ref.x)*z/ref.z, y=v.y+(cy-ref.y)*z/ref.z;
  const fs=clamp(p.fs*Math.pow(z/ref.z,0.86),STATE_LABEL.min,STATE_LABEL.max), k=fs/p.fs;
  const gl=p.gl.map(([c,gx,gy,a])=>[c,x+(gx-cx)*k,y+(gy-cy)*k,a]);
  const pad=Math.max(0,(1-k)*(STATE_LABEL.gap+0.75));
  const rects=p.rects.map(q=>[x+(q[0]-cx)*k-pad,y+(q[1]-cy)*k-pad,
    x+(q[2]-cx)*k+pad,y+(q[3]-cy)*k+pad]);
  return {...p,gl,fs,rects,box:stateLabelBounds(rects),hull:undefined,ref};
}
// Find a permanent collision-free activation threshold against earlier names.
// Binary search is valid because the world-space envelopes only contract.
function stateLabelActivation(ref,previous) {
  const v={x:0,y:0};
  const fits=z=>{
    const p=stateLabelProject(ref,z,v);
    return !previous.some(other=>stateLabelEnvelopesOverlap(p,stateLabelProject(other,z,v)));
  };
  let lo=ref.z*0.70, hi=ref.z;
  if(fits(lo))hi=lo;
  else for(let i=0;i<12;i++){
    const m=(lo+hi)/2;
    if(fits(m))hi=m;else lo=m;
  }
  ref.start=Math.max(hi,ref.tier===0?ref.z*0.70:ref.z*0.82);
  ref.full=Math.max(ref.z,ref.start+ref.z*0.04);
}
function stateLabelAtlas(ctx,entries,world,ownerAt,waterAt) {
  const refs=new Map(), v={x:0,y:0};
  for(let tier=0;tier<STATE_LABEL_LEVELS.length;tier++) {
    const z=STATE_LABEL_LEVELS[tier], pending=entries.filter(e=>!refs.has(e.f));
    if(!pending.length)break;
    const reserved=[...refs.values()].map(ref=>stateLabelProject(ref,z,v));
    const layout=stateLabelLayout(ctx,pending,[0,0,world.W*z,world.H*z],z,v,ownerAt,reserved,waterAt);
    for(const p of layout) {
      const ref=stateLabelRef(p,z,v,tier);
      stateLabelActivation(ref,[...refs.values()]);
      refs.set(p.f,ref);
    }
  }
  return refs;
}
function stateLabelFrame(ctx,state,entries,bounds,z,v,ownerAt,world,waterAt=()=>false,waterToken=null) {
  if(!state.targets || state.entries!==entries || state.world!==world || state.waterToken!==waterToken) {
    state.targets=stateLabelAtlas(ctx,entries,world,ownerAt,waterAt); state.waterToken=waterToken;
    state.entries=entries; state.world=world; state.layoutCount=(state.layoutCount||0)+1;
  }
  // Fixed activation thresholds; opacity can only increase with zoom.
  // Panning and camera pauses never change the placement or visibility level.
  const visible=[];
  for(const ref of state.targets.values()) {
    if(z<=ref.start)continue;
    const p=stateLabelProject(ref,z,v);
    const areaAlpha=smooth01((p.area*z*z-STATE_LABEL.minArea*0.55)/(STATE_LABEL.minArea*0.45));
    const zoomAlpha=smooth01((z-ref.start)/(ref.full-ref.start));
    const opacity=areaAlpha*zoomAlpha;
    if(opacity>0.01&&stateLabelIntersects(p.box,bounds))visible.push({...p,opacity});
  }
  return {visible};
}
function drawAdaptiveStateLabels(ctx, bounds, z, dpr, v, alpha) {
  const entries = stateLabelEntries();
  const state = PIX.labelMotion || (PIX.labelMotion = {});
  const frame = stateLabelFrame(ctx,state,entries,bounds,z,v,ownerAtMap,MAPINFO,stateLabelSeaAt,typeof WV!=='undefined'?WV.md:null);
  const placed = frame.visible;
  for (const p of placed) {
    ctx.globalAlpha = alpha * p.opacity;
    const fs = p.fs * dpr;
    ctx.font = '700 ' + fs + 'px Georgia,serif';
    ctx.lineWidth = Math.max(1.5 * dpr, fs / 5);
    ctx.strokeStyle = 'rgba(248,240,220,0.88)'; ctx.fillStyle = stLabelCol(p.f);
    for (const [c, x, y, a] of p.gl) {
      if (c === ' ') continue;
      ctx.setTransform(1, 0, 0, 1, x * dpr, y * dpr); ctx.rotate(a);
      ctx.strokeText(c, 0, 0); ctx.fillText(c, 0, 0);
    }
  }
  return placed;
}

function labelsDraw(ctx, vx0, vy0, vx1, vy1, z, dpr, v) {
  if (!MAPINFO.provs || !G || !G.prov || !PIX.ids) return;
  const md = UI.lblMode || 'std';
  const dP = md === 'pv' ? fadeIn(z, LADDER.pv[1]) : 0;   // режимы: с 2,2× (державы) и 5× (регионы) — подпись по видимой части
  const aS = md === 'st' ? 1 : md === 'pv' ? 0 : fadeOut(z, LADDER.st[1]), aP = md === 'st' ? 0 : fadeIn(z, LADDER.pv[0]) * (md === 'pv' ? 1 - dP : fadeOut(z, LADDER.pv[1]));
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const drawn = [];   // прямоугольники уже нарисованных подписей держав (экран) и их непрозрачность: перекрытие — плавное гашение, без скачков
  const glyphs = (t, gl, fs, a) => {
    let fill, halo;
    if (t.lv === 'st') { fill = stLabelCol(t.f); halo = 'rgba(248,240,220,0.88)'; }
    else { fill = '#3a2a1a'; halo = 'rgba(245,235,210,0.8)'; }   // Y3: тёмно-коричневый, кремовый ореол 2–3 px
    ctx.globalAlpha = a; ctx.font = `${LBLR[t.lv].font} ${fs.toFixed(1)}px Georgia,serif`; const lw = t.lv === 'st' ? Math.max(1.5 * dpr, fs / 5) : 2 * clamp(fs / dpr * 0.17, 2, 3) * dpr, bw = (LBLR[t.lv].bold || 0) * fs; ctx.lineWidth = lw;
    for (const [c, x, y, ang] of gl) {
      if (c === ' ') continue;
      ctx.setTransform(1, 0, 0, 1, dpr * (v.x + x * z), dpr * (v.y + y * z)); ctx.rotate(ang * Math.PI / 180);
      ctx.strokeStyle = halo; ctx.strokeText(c, 0, 0); ctx.fillStyle = fill; ctx.fillText(c, 0, 0);
      if (bw) { ctx.lineWidth = bw; ctx.strokeStyle = fill; ctx.strokeText(c, 0, 0); ctx.lineWidth = lw; }
    }
  };
  // One global layout for states at every zoom; no overlapping translucent names.
  if (aS > 0.01) {
    const bounds = [v.x + vx0 * z, v.y + vy0 * z, v.x + vx1 * z, v.y + vy1 * z];
    const placed = drawAdaptiveStateLabels(ctx, bounds, z, dpr, v, aS);
    for (const p of placed) drawn.push([p.rects.map(r => r.map(x => x * dpr)), 1]);
  }
  if (aP > 0.01) for (const t of provLabels()) {   // регионы
    const b = t.bx; if (b[2] < vx0 || b[0] > vx1 || b[3] < vy0 || b[1] > vy1) continue;
    const fsC = t.h * z; if (fsC < LBL_MIN_SCR + 1) continue;
    const cap = LBLR.pv.cap, kq = fsC > cap ? cap / fsC : 1, gl = t.nc ? t.g : lblShrink(t, kq);
    const fs = Math.min(fsC, cap) * dpr;
    const rs = gl.filter(g => g[0] !== ' ').map(g => {
      const x = dpr * (v.x + g[1] * z), y = dpr * (v.y + g[2] * z), r = fs * 0.85 + 2 * dpr;
      return [x-r, y-r, x+r, y+r];
    });
    if (drawn.some(([qs]) => rs.some(r => qs.some(q => stateLabelIntersects(r, q))))) continue;
    glyphs(t, gl, fs, aP);
  }

  if (dP > 0.01) { const T = {}; for (const t of provLabels()) T[t.id] = t.t; viewNames(ctx, vx0, vy0, vx1, vy1, z, dpr, v, k => { const p = MAPINFO.provs[k]; return p && p[0] >= 0 ? ID_BY_IDX[p[0]] : null; }, id => T[id] || (RNAME[id] || '').toUpperCase(), { font: '400', fs: 14, ls: 2.5, lw: 3, halo: 'rgba(245,235,210,0.85)', fill: () => '#3a2a1a' }, dP * 0.9, drawn); }
  ctx.restore();
}
// W4: политическая мини-карта — по текущим владельцам (как make_minimap.py): суша обесцвечена, заливка цветом державы, тёмные границы держав.
//   Перерисовывается при смене владельца любой земли, не чаще раза в игровой месяц (minimap.js берёт холст отсюда).
function polMini(geoImg) {
  if (!G || !G.prov || !PIX.ids || !geoImg || !geoImg.complete || !geoImg.naturalWidth) return null;
  const mk = G.year + ':' + dayDate().replace(/^\d+\s+/, ''), C = PIX.pmini;
  if (C && C.mk === mk) return C.cv;
  const sig = G.prov.join(','); if (C && C.sig === sig) { C.mk = mk; return C.cv; }
  const W = 640, H = 350, cv = (C && C.cv) || document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d'); x.drawImage(geoImg, 0, 0, W, H); const im = x.getImageData(0, 0, W, H), d = im.data, P = MAPINFO.provs;
  const fl = Object.keys(FACTIONS), fi = {}; fl.forEach((f, i) => fi[f] = i); const cols = fl.map(f => { const n = parseInt((FACTIONS[f].color || '#808080').slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; });
  const own = new Int16Array(W * H).fill(-2);
  for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) { const v = PIX.ids[Math.floor((y + 0.5) * PIX.h / H) * PIX.w + Math.floor((xx + 0.5) * PIX.w / W)]; if (!v) continue; const k = v - 1, f = G.prov[k]; own[y * W + xx] = f && f !== 'free' && f !== 'rebel' && f in fi && P[k] && P[k][0] >= 0 ? fi[f] : -1; }
  for (let i = 0; i < W * H; i++) { const o = own[i]; if (o === -2) continue; const q = i * 4, l = d[q] * 0.3 + d[q + 1] * 0.59 + d[q + 2] * 0.11;
    for (let c = 0; c < 3; c++) { let v = 64 + (d[q + c] * 0.35 + l * 0.65) * 0.75; if (o >= 0) v = v * 0.45 + cols[o][c] * 0.55; d[q + c] = v; }
    const xx = i % W, r = xx < W - 1 ? own[i + 1] : -2, b = i + W < W * H ? own[i + W] : -2;
    if ((r !== -2 && r !== o) || (b !== -2 && b !== o)) { d[q] = 34; d[q + 1] = 24; d[q + 2] = 28; } }
  x.putImageData(im, 0, 0); cv.ver = ((C && C.cv.ver) || 0) + 1; PIX.pmini = { cv, mk, sig }; return cv;
}
// T5: окно поселения — по щелчку по провинции
function settleCard(prov, cx, cy) {
  let el = document.getElementById('scard'); if (el) el.remove();
  if (!RIVS.sz || prov == null || prov < 0) return; const i = RIVS.sz.findIndex(q => q && q.prov === prov); if (i < 0) return;
  const q = RIVS.sz[i], st = RIVS.st5[i], own = G && G.prov ? G.prov[prov] : null, P = MAPINFO.provs[prov], r = P && P[0] >= 0 ? R(ID_BY_IDX[P[0]]) : null;
  el = document.createElement('div'); el.id = 'scard';
  el.style.cssText = `position:fixed;left:${Math.min(innerWidth - 330, cx + 16)}px;top:${Math.max(8, Math.min(innerHeight - 420, cy + 10))}px;z-index:60;width:300px;max-height:70vh;overflow:auto;padding:10px 12px;border-radius:8px;background:rgba(26,19,24,.94);color:#f1e6c8;font:13px/1.45 Georgia,serif;box-shadow:0 4px 18px rgba(0,0,0,.6);border:1px solid #6b5636`;
  const lv = RIVS.lv[q.kind].map(a => a[0]);
  if (q.built === false) { el.innerHTML = `<div style="font-size:15px;font-weight:700">${esc(P[4])}</div>
    <div>Владелец: <span style="color:${own && FACTIONS[own] ? FACTIONS[own].color : '#ccc'}">■</span> ${own ? esc(fshort(own)) : '—'}</div>
    <div class="muted">Поселений нет. Место под ${q.kind === 'город' ? 'поселение' : q.kind === 'крепость' ? 'крепость' : 'монастырь'} отведено — строится с нуля (первая ступень: ${esc(lv[0])}).</div>`;
    el.innerHTML += roadsHtml(prov); document.body.appendChild(el); roadsBind(el, prov, cx, cy); setTimeout(() => document.addEventListener('pointerdown', function h(e) { if (!el.contains(e.target)) { el.remove(); document.removeEventListener('pointerdown', h, true); } }, true), 0); return; }
  el.innerHTML = `<div style="font-size:15px;font-weight:700">${SICON[q.kind] || ''} ${esc(st.name.replace(/,\s*земля\s*\d+$/, ''))}</div>
    <div class="muted">${esc(q.lname)} · ${q.kind} · уровень ${q.level + 1} из ${lv.length}</div>
    <div>Владелец: <span style="color:${own && FACTIONS[own] ? FACTIONS[own].color : '#ccc'}">■</span> ${own ? esc(fshort(own)) : '—'}</div>
    <div>Провинция: ${esc(P[4])}${r ? ' · ' + esc(RNAME[r.id]) : ''}</div>
    <div>Застройка: ${q.area} px карты (предел ${q.zone}) · ${q.walls ? 'стены' : 'без стен'}</div>
    ${settleSeat().has(i) && r ? `<div>Гарнизон региона: ${Math.round(r.garrison)} · укрепления ${r.fort}</div>` : ''}
    <div class="muted" style="margin-top:4px;font-size:11px">Лестница: ${lv.map((n, j) => j === q.level ? '<b>' + n + '</b>' : n).join(' → ')}</div>`;
  el.innerHTML += roadsHtml(prov);
  document.body.appendChild(el); roadsBind(el, prov, cx, cy);
  setTimeout(() => document.addEventListener('pointerdown', function h(e) { if (!el.contains(e.target)) { el.remove(); document.removeEventListener('pointerdown', h, true); } }, true), 0);
}
// U10: дороги к соседним поселениям — уровень, улучшение (цена, сроки), содержание
const RLN = ['без дорог', 'тропа', 'грунтовая', 'тракт', 'мощёная'];
function roadsHtml(prov) {
  if (!RN.links || !G || !GRID.ok) return ''; roadsApply();
  const mine = G.prov && G.prov[prov] === 'byz', rows = [];
  for (const L of RN.links) {
    if (L[0] !== prov && L[1] !== prov) continue; const key = roadKey(L[0], L[1]), to = L[0] === prov ? L[1] : L[0], I = linkInfo(key), w = G.roadWorks.find(x => x.key === key);
    let act = '';
    if (w) act = `<span class="muted">строится: ${RLN[w.to]}, ещё ${w.left} сез.</span>`;
    else if (mine && I.lv < 4) { const pr = roadPrice(key, I.lv + 1); act = `<button class="rdup" data-key="${key}" ${G.treasury < pr.gold ? 'disabled' : ''} style="font:11px Georgia;padding:1px 6px">${pr.repair ? 'ремонт' : '→'} ${RLN[I.lv + 1]}: ${pr.gold} · ${pr.seasons} сез.</button>`; }
    rows.push(`<div style="display:flex;justify-content:space-between;gap:6px;margin-top:2px"><span>${esc(MAPINFO.provs[to][4].replace(/,\s*земля\s*\d+$/, ''))} — <i>${RLN[I.lv]}</i> <span class="muted">${Math.round(I.km)} км</span></span>${act}</div>`);
  }
  if (!rows.length) return '';
  return `<div style="margin-top:6px;border-top:1px solid #5a4630;padding-top:4px"><b>Дороги</b>${rows.join('')}<div class="muted" style="font-size:11px;margin-top:3px">Содержание в год на 40 км: грунтовая ${ROADB.upkeep[2]}, тракт ${ROADB.upkeep[3]}, мощёная ${ROADB.upkeep[4]}. Без содержания — упадок на уровень за 3 года (старые римские и имперские дороги — за 6 лет, но их ремонт вдвое дороже).</div></div>`;
}
function roadsBind(el, prov, cx, cy) {
  el.querySelectorAll('.rdup').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); if (roadUpgrade(b.dataset.key, 'byz')) { log('Начато улучшение дороги.'); if (typeof renderAll === 'function') renderAll(); settleCard(prov, cx, cy); } }));
}
// K3: мосты — каменный арочный мост поперёк реки (в духе значка перевала), размер на экране постоянный; виден с 2×
// переправы через узкие проливы (straits.json, tools/straits.py): войска ходят только здесь; пунктир от берега до берега
const STR = { st: 0, list: [] };
function straitsDraw(ctx, vx0, vy0, vx1, vy1, z, dpr, v) {
  if (!STR.st) { if (HEADLESS || typeof fetch === 'undefined' || location.protocol === 'file:') return; STR.st = 1; fetch('straits.json').then(r => r.json()).then(j => { STR.list = (j.straits || []).filter(s => s.a); STR.st = 2; scheduleVector(); }).catch(() => {}); return; }
  if (STR.st !== 2 || z < 0.7) return;
  const k = dpr * z, a = Math.min(1, (z - 0.7) * 2);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = a; ctx.lineCap = 'round';
  for (const s of STR.list) {
    const [ax, ay] = s.a, [bx, by] = s.b; if (Math.max(ax, bx) < vx0 - 5 || Math.min(ax, bx) > vx1 + 5 || Math.max(ay, by) < vy0 - 5 || Math.min(ay, by) > vy1 + 5) continue;
    const d = Math.hypot(bx - ax, by - ay) || 1, ex = (bx - ax) / d * 1.5, ey = (by - ay) / d * 1.5;   // на 1,5 px заходит на берег
    const X0 = dpr * v.x + (ax - ex) * k, Y0 = dpr * v.y + (ay - ey) * k, X1 = dpr * v.x + (bx + ex) * k, Y1 = dpr * v.y + (by + ey) * k, w = Math.max(2 * dpr, Math.min(5 * dpr, 0.55 * k));
    const dash = Math.max(4 * dpr, Math.min(14 * dpr, 1.6 * k));
    ctx.setLineDash([]); ctx.strokeStyle = 'rgba(245,232,200,0.7)'; ctx.lineWidth = w + 2.6 * dpr; ctx.beginPath(); ctx.moveTo(X0, Y0); ctx.lineTo(X1, Y1); ctx.stroke();   // светлая подложка — пунктир виден и на тёмной воде
    ctx.setLineDash([dash, dash * 0.8]); ctx.strokeStyle = '#3a2a16'; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(X0, Y0); ctx.lineTo(X1, Y1); ctx.stroke();
  }
  ctx.setLineDash([]); ctx.restore();
}
function bridgesDraw(ctx, vx0, vy0, vx1, vy1, z, dpr, v) {
  if (z < 2) return; if (RIVS.st !== 2) { rivLoad(); return; }
  const k = dpr * z, L = Math.max(22 * dpr, Math.min(14 * k, 40 * dpr)), Wd = L * 0.32, a = Math.min(1, (z - 2) * 3);
  ctx.save(); ctx.globalAlpha = a;
  for (const b of RIVS.br) {
    const x = b[0], y = b[1]; if (x < vx0 - 5 || x > vx1 + 5 || y < vy0 - 5 || y > vy1 + 5) continue;
    let an = b[2]; while (an > Math.PI / 2) an -= Math.PI; while (an < -Math.PI / 2) an += Math.PI;   // настил — не вверх ногами
    ctx.setTransform(1, 0, 0, 1, dpr * v.x + x * k, dpr * v.y + y * k); ctx.rotate(an);
    ctx.fillStyle = 'rgba(25,18,10,0.35)'; ctx.beginPath(); ctx.ellipse(1.5 * dpr, Wd * 0.75, L * 0.52, Wd * 0.45, 0, 0, Math.PI * 2); ctx.fill();   // тень
    ctx.beginPath(); ctx.moveTo(-L / 2, Wd / 2);   // каменное тело с тремя арками снизу
    ctx.lineTo(-L / 2, -Wd / 2); ctx.quadraticCurveTo(0, -Wd * 0.95, L / 2, -Wd / 2); ctx.lineTo(L / 2, Wd / 2);
    for (let i = 2; i >= 0; i--) { const c = -L / 2 + L * (i + 0.5) / 3, r = L / 7.5; ctx.lineTo(c + r, Wd / 2); ctx.arc(c, Wd / 2, r, 0, Math.PI, true); }
    ctx.closePath();
    const g = ctx.createLinearGradient(0, -Wd, 0, Wd); g.addColorStop(0, '#d8c9a4'); g.addColorStop(1, '#9c8a66'); ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = '#3d3020'; ctx.lineWidth = 1.2 * dpr; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-L / 2, -Wd / 2 + 2 * dpr); ctx.quadraticCurveTo(0, -Wd * 0.95 + 2 * dpr, L / 2, -Wd / 2 + 2 * dpr); ctx.strokeStyle = 'rgba(61,48,32,0.6)'; ctx.lineWidth = 0.8 * dpr; ctx.stroke();   // парапет
  }
  ctx.restore();
}
function gdLoad() {   // текстуры детализации земли: загрузить, распаковать и один раз нарисовать заранее, чтобы первое приближение к 4× не стояло
  if (GD.st) return; GD.st = 1; let n = 0; const all = [];
  for (const k of GD.K) for (const [d, f] of [[GD.img, `detail_${k}.jpg`], [GD.w, `detail_w_${k}.png`]]) {
    const im = new Image(); d[k] = im; all.push(im);
    im.onload = () => { (im.decode ? im.decode() : Promise.resolve()).catch(() => {}).then(() => { if (++n === GD.K.length * 2) { const c = document.createElement('canvas'); c.width = c.height = 2; const x = c.getContext('2d'); for (const a of all) x.drawImage(a, 0, 0, 2, 2); GD.st = 2; scheduleVector(); } }); };
    im.src = f;
  }
}
function tintGet(key, make) {
  let c = TINT.c.get(key); if (c) { TINT.c.delete(key); TINT.c.set(key, c); return c; }
  c = make(); TINT.c.set(key, c); if (TINT.c.size > 2500) TINT.c.delete(TINT.c.keys().next().value); return c;
}
function tintedSprite(set, v, tone) {
  if (tone >= 16) return tintGet(set + ':' + v + ':' + tone, () => { const b = tintedSprite(set, v, tone & 15), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; const x = c.getContext('2d'); x.drawImage(b, 0, 0); x.globalCompositeOperation = 'source-atop'; x.fillStyle = `rgba(0,0,0,${0.09 * (tone >> 4)})`; x.fillRect(0, 0, c.width, c.height); return c; });   // AA3
  const S = TSP.sets[set], r = S.r[v], col = tone === 15 ? 'S' : TSP.tones && tone >= 0 ? TSP.tones[tone] : null;
  return tintGet(set + ':' + v + ':' + tone, () => tintCanvas(S.src === 'wf' && TSP.wf ? TSP.wf : TSP.atlas, r[0], r[1], r[2], r[3], col, S.anchor, S.tint, S.sat, S.rel));
}
function tintedTree(con, idx, tone) {
  const N = ICO.N, col = tone === 15 ? 'S' : TSP.tones && tone >= 0 ? TSP.tones[tone] : null;
  return tintGet('t' + con + ':' + idx + ':' + tone, () => tintCanvas(ICO.atlas, idx * N, con * N, N, N, col, 0.72));
}
// уникальные горы вблизи — поверх границ (G4); в политическом режиме — с тем же оттенком державы
// Soften the actual contour in atlas space. Preserve the waterfall, pools
// and foam, including their alignment with the animated mask.
function falls167(m){
  if(m.bank167)return m.bank167;
  const r=m.r,w=r[2],h=r[3],cv=document.createElement('canvas');
  cv.width=w;cv.height=h;
  const x=cv.getContext('2d',{willReadFrequently:true});
  if(TSP.wfm)x.drawImage(TSP.wfm,r[0],r[1],w,h,0,0,w,h);
  const mask=x.getImageData(0,0,w,h).data;
  x.clearRect(0,0,w,h);x.drawImage(tintedSprite(m.set,0,m.tone),0,0);
  const im=x.getImageData(0,0,w,h),a=im.data,d=new Float32Array(w*h);
  // Use the same soil grain as the foothills, sampled once per landmark.
  const soil=mapArt95.soil(),n=soil.width;
  const grainMap=soil.getContext('2d').getImageData(0,0,n,n).data;
  let outlet=null,best=0;
  for(let i=0;i<d.length;i++){
    const j=i*4,u=i%w,v=Math.floor(i/w);
    d[i]=a[j+3]<60?0:Math.min(u+1,v+1,w-u,h-v);
    if(u)d[i]=Math.min(d[i],d[i-1]+1);
    if(v)d[i]=Math.min(d[i],d[i-w]+1);
    const score=mask[j+1]/255*(v/h)**3;
    if(a[j+3]>100&&score>best){best=score;outlet=[(u+.5)/w,(v+.5)/h]}
  }
  for(let i=d.length-1;i>=0;i--){
    const j=i*4,u=i%w,v=Math.floor(i/w);
    if(u+1<w)d[i]=Math.min(d[i],d[i+1]+1);
    if(v+1<h)d[i]=Math.min(d[i],d[i+w]+1);
    const water=Math.max(mask[j],mask[j+1],mask[j+2])/255;
    const tx=Math.floor((m.x+u*m.w/w)*n/21)%n,ty=Math.floor((m.y+v*m.w/w)*n/21)%n;
    const k=4*(ty*n+tx),grain=grainMap[k+3]/255;
    const edge=clamp(1-d[i]/(w*(.045+.063*v/h)),0,1);
    const bank=edge*edge*(3-2*edge)*(1-water);
    const amount=bank*(.28+grain*.58);
    a[j+3]*=1-bank*(.98-.26*grain);
    for(let q=0;q<3;q++)a[j+q]+=(grainMap[k+q]-a[j+q])*amount;
  }
  x.putImageData(im,0,0);
  const shadow=document.createElement('canvas');
  shadow.width=w;shadow.height=h;
  const sh=shadow.getContext('2d');
  sh.filter='blur('+Math.max(1,w*.012)+'px)';
  sh.drawImage(cv,0,0);sh.filter='none';
  sh.globalCompositeOperation='source-in';sh.fillStyle='#283c22';sh.fillRect(0,0,w,h);
  return m.bank167={cv,shadow,outlet:best>.04?outlet:null};
}
function waterfallBank167(ctx,m,x0,y0,w,h,k,v,dpr,alpha){
  const b=falls167(m);
  ctx.save();ctx.setTransform(k,0,0,k,v.x*dpr,v.y*dpr);ctx.globalAlpha=alpha;
  // Contact follows the cutout, including the two banks of the plunge pool.
  ctx.save();ctx.globalAlpha=alpha*.27;
  ctx.drawImage(b.shadow,x0+.10,y0+.19,w,h);ctx.restore();
  if(b.outlet&&RIVS.st===2&&b.lines!==RIVS.lines){
    b.lines=RIVS.lines;b.link=null;b.stream=null;
    const x=x0+b.outlet[0]*w,y=y0+b.outlet[1]*h;
    let dist=Math.min(w*.32,7);
    for(const r of RIVS.lines){
      const [l,t,right,bt]=r.bb;
      if(x<l-dist||x>right+dist||y<t-dist||y>bt+dist)continue;
      for(let i=2;i<r.a.length;i+=2){
        const ax=r.a[i-2],ay=r.a[i-1],dx=r.a[i]-ax,dy=r.a[i+1]-ay;
        const u=clamp(((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1),0,1);
        const px=ax+dx*u,py=ay+dy*u,len=Math.hypot(px-x,py-y);
        if(len<dist&&py>=y-.9){dist=len;b.link=[x,y,px,py,r.w]}
      }
    }
  }
  if(b.link){
    const [x,y,px,py,rw]=b.link;
    // Cache the outlet path with its parent reach and use the river renderer.
    b.stream??=[{a:[x,y,x*.6+px*.4,y*.6+py*.4+.19,px,py],w:rw,b:false,joined:[true,true],
      bb:[Math.min(x,px),Math.min(y,py),Math.max(x,px),Math.max(y,py)]}];
    mapArt95.rivers(ctx,b.stream,x0-8,y0-8,x0+w+8,y0+h+8,k/dpr,dpr,v,catmull);
  }
  ctx.drawImage(b.cv,x0,y0,w,h);ctx.restore();
}
function landmarksLive(ctx, vx0, vy0, vx1, vy1, z, dpr, v, wf) {   // wf: только водопады (до значков поселений: город Эдесса — на террасе)
  const u = geoU(z); if (u <= 0 || TSP.st !== 2) return;
  const k = dpr * z, a = 1, pa = polA();
  for (const m of TSP.lms) {
    if (m.model || !m.r || !!m.wf !== !!wf) continue;
    const r = m.r, w = m.w, h = w * r[3] / r[2], x0 = m.x - w / 2, y0 = m.y - h * m.an;
    if (x0 > vx1 || x0 + w < vx0 || y0 > vy1 || y0 + h < vy0) continue;
    if(wf&&ISWC&&pa===0){waterfallBank167(ctx,m,x0,y0,w,h,k,v,dpr,a);continue}
    const tw = Math.max(1, Math.ceil(w * k)), th = Math.max(1, Math.ceil(h * k)), t = TL.lmc || (TL.lmc = document.createElement('canvas'));
    if (t.width < tw || t.height < th) { t.width = Math.max(t.width, tw); t.height = Math.max(t.height, th); }
    const c = t.getContext('2d'); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.clearRect(0, 0, tw, th); c.imageSmoothingQuality = 'high';
    c.drawImage(tintedSprite(m.set, 0, m.tone), 0, 0, r[2], r[3], 0, 0, tw, th);
    if (false) {   // L3: обрезка по берегу — уже в атласе (place() в mkterrain_sprites.py)
      const m2 = TL.m2 || (TL.m2 = document.createElement('canvas')); if (m2.width < tw || m2.height < th) { m2.width = Math.max(m2.width, tw); m2.height = Math.max(m2.height, th); }
      const mc = m2.getContext('2d'); mc.globalCompositeOperation = 'source-over'; mc.clearRect(0, 0, tw, th); mc.drawImage(seaBlur(), x0 / 2, y0 / 2, w / 2, h / 2, 0, 0, tw, th);
      const gr = mc.createLinearGradient(0, th * 0.4, 0, th * 0.55); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,1)');
      mc.globalCompositeOperation = 'destination-in'; mc.fillStyle = gr; mc.fillRect(0, 0, tw, th);
      c.globalCompositeOperation = 'destination-out'; c.drawImage(m2, 0, 0, tw, th, 0, 0, tw, th);
    }
    if (false && pa > 0) { const o = ownerAtMap(m.x, m.y); if (o && POLC()[o]) { c.globalCompositeOperation = 'source-atop'; c.globalAlpha = 1; c.fillStyle = POLC()[o]; c.globalCompositeOperation = 'color'; c.globalAlpha = 0.3 * pa; c.fillRect(0, 0, tw, th); c.globalAlpha = 1; c.globalCompositeOperation = 'destination-in'; c.drawImage(tintedSprite(m.set, 0, m.tone), 0, 0, r[2], r[3], 0, 0, tw, th); } }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (pa < 1) { ctx.globalAlpha = a * (1 - pa); ctx.drawImage(t, 0, 0, tw, th, dpr * v.x + x0 * k, dpr * v.y + y0 * k, tw, th); }
    if (pa > 0) { ctx.globalAlpha = a * pa; ctx.drawImage(shadedOf(tintedSprite(m.set, 0, m.tone)), 0, 0, r[2], r[3], dpr * v.x + x0 * k, dpr * v.y + y0 * k, tw, th); }   // Y5/AD2: уникальные горы — готовая серая копия
    ctx.restore();
  }
}
