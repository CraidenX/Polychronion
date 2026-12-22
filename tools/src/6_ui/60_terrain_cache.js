// Terrain sprites: bounded, world-aligned raster cache. The baked background
// is the complete fallback; switching to the live layer is atomic, not animated.
const TCH = { vis:new Set(), m:new Map(), use:0, MAX:640, P:256, LV:[3,6,12,24],
  pend:new Set(), q:[], w:null, wst:0, pre:0, preN:0, sub:0, empty:0 };
// W1/W3: что рисуется вблизи. kd 0 — в обоих режимах (снежные хребты, их вершины); 1 — только «Местность» (рощи, деревья, холмы, бурые горы, перевалы);
//   2 — мелкие детали «Местности» с 5× (кусты, кочки). f — 0 политическая, 1 «Местность» до 5×, 2 — с 5×
const spriteKind = set => /^(massif_[345s]|lego_summit|lm_|athos_)/.test(set) ? 0 : (set === 'tree_s_bush' || set === 'lego_rock') ? 2 : 1;
function tchShow(m, f) { return m.kd <= f; }
function spriteDraw(c0, m, k, vx0, vy0, vx1, vy1) {   // один спрайт в координатах карты на холсте c0 (k — px холста на px карты: для подрезки подножия у берега)
  const sea = WV.mask;
      const r = m.r, w = m.w, h = w * r[3] / r[2], x0 = m.x - w / 2, y0 = m.y - h * m.an;
      if (x0 > vx1 || x0 + w < vx0 || y0 > vy1 || y0 + h < vy0) return;
      if ((m.c || m.lm) && sea) {   // берег: нижние 25 % высоты (подножие) — только над сушей, с мягким краем; верх может нависать над водой
        const tw = Math.max(1, Math.ceil(w * k)), th = Math.max(1, Math.ceil(h * k)), t = TL.tmp || (TL.tmp = document.createElement('canvas'));
        if (t.width < tw || t.height < th) { t.width = Math.max(t.width, tw); t.height = Math.max(t.height, th); }
        const c = t.getContext('2d'); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, tw, th); c.imageSmoothingQuality = 'high';
        c.drawImage(tintedSprite(m.set, m.v, m.tone), 0, 0, r[2], r[3], 0, 0, tw, th);
        // маска «море под подножием»: море (размытое на 2–3 px) × плавная полоса от 62 % до 80 % высоты спрайта — без прямоугольной подрезки
        const m2 = TL.m2 || (TL.m2 = document.createElement('canvas')); if (m2.width < tw || m2.height < th) { m2.width = Math.max(m2.width, tw); m2.height = Math.max(m2.height, th); }
        const mc = m2.getContext('2d'); mc.globalCompositeOperation = 'source-over'; mc.clearRect(0, 0, tw, th); mc.imageSmoothingQuality = 'high';
        mc.drawImage(seaBlur(), x0 / 2, y0 / 2, w / 2, h / 2, 0, 0, tw, th);
        const gr = m.lm ? mc.createLinearGradient(0, th * 0.4, 0, th * 0.55) : mc.createLinearGradient(0, th * 0.62, 0, th * 0.8); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,1)');   // у уникальных гор подножие ниже 55 % — режется по берегу раньше 
        mc.globalCompositeOperation = 'destination-in'; mc.fillStyle = gr; mc.fillRect(0, 0, tw, th);
        c.globalCompositeOperation = 'destination-out'; c.drawImage(m2, 0, 0, tw, th, 0, 0, tw, th); c.globalCompositeOperation = 'source-over';
        c0.drawImage(t, 0, 0, tw, th, x0, y0, w, h);
      } else c0.drawImage(tintedSprite(m.set, m.v, m.tone), 0, 0, r[2], r[3], x0, y0, w, h);
}
function tchBuild(L, f, cx, cy) {   // построение куска в основном потоке (запасной путь)
  const P = TCH.P, CS = P / L, X0 = cx * CS, Y0 = cy * CS, X1 = X0 + CS, Y1 = Y0 + CS, Mx = 150, q = [];
  const g = ICO.sg; for (let gy = Math.floor((Y0 - 30) / ICO.CELL); gy <= Math.floor((Y1 + Mx) / ICO.CELL); gy++) for (let gx = Math.floor((X0 - Mx) / ICO.CELL); gx <= Math.floor((X1 + Mx) / ICO.CELL); gx++) { const a = g.get(gy * ICO.cw + gx); if (a) for (const o of a) if (!o.lm && tchShow(o, f)) q.push(o); }
  q.sort((a, b) => a.y - b.y);
  const cv = document.createElement('canvas'); cv.width = cv.height = P + 2; const c = cv.getContext('2d');   // запас 1 px по краям — без швов при масштабировании
  c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.setTransform(L, 0, 0, L, 1 - X0 * L, 1 - Y0 * L);
  const e0 = 1 / L;
  if (ISWC && f===2) mapArt95.paint(c,q,TSP.sets,TSP.atlas,L,X0-e0,Y0-e0,X1+e0,Y1+e0,spriteDraw);
  else for (const m of q) spriteDraw(c, m, L, X0 - e0, Y0 - e0, X1 + e0, Y1 + e0);
  if (f === FSH) { c.setTransform(1, 0, 0, 1, 0, 0); const im = c.getImageData(0, 0, P + 2, P + 2); shadePx(im.data); c.putImageData(im, 0, 0); }   // AD2
  return { cv, use: 0 };
}
// фоновый поток: исходник — функция ниже (самодостаточная), запускается из Blob
function tchWorkerMain() {
  let art=null;
  let LSOFT = null, A = null, AD = null, S = null, TONES = null, G = null, CELL = 64, CW = 0, SEA = null, SEAK = 0.5; const T = new Map();
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  function tint(set, v, tone0) {
    const key = set + ':' + v + ':' + tone0; let c = T.get(key); if (c) return c;
    if (tone0 >= 16) { const b = tint(set, v, tone0 & 15), r0 = S[set].r[v]; c = new OffscreenCanvas(r0[2], r0[3]); const x = c.getContext('2d'); x.drawImage(b, 0, 0); x.globalCompositeOperation = 'source-atop'; x.fillStyle = `rgba(0,0,0,${0.09 * (tone0 >> 4)})`; x.fillRect(0, 0, r0[2], r0[3]); T.set(key, c); return c; }   // AA3: глубже в массиве — темнее
    const tone = tone0;
    const st = S[set], r = st.r[v], sw = r[2], sh = r[3], col = tone === 15 ? 'S' : TONES && tone >= 0 ? TONES[tone] : null, tb = st.tint, T0 = tb ? tb[0] : 0.15, T1 = tb ? tb[1] : 0.6, an = st.anchor;
    c = new OffscreenCanvas(sw, sh); const x = c.getContext('2d'); const rel = st.rel, col2 = rel && !col ? [0.6, 0.56, 0.36] : col;
    if (!col2) { x.drawImage(A, r[0], r[1], sw, sh, 0, 0, sw, sh); T.set(key, c); return c; }
    const im = AD.getImageData(r[0], r[1], sw, sh), d = im.data;
    if (rel && col2 !== 'S') { for (let o = 0; o < d.length; o += 4) { const k = 1 + (d[o] / 255 - 0.5) * rel, q = (d[o + 1] / 255 - 0.5) * 2; d[o] = 255 * Math.min(1, col2[0] * k * (1 + 0.22 * q)); d[o + 1] = 255 * Math.min(1, col2[1] * k * (1 + 0.3 * q)); d[o + 2] = 255 * Math.min(1, col2[2] * k * (1 + 0.16 * q));   /* R — светотень, G — травяная фактура (mkhills.py) */ } x.putImageData(im, 0, 0); T.set(key, c); return c; }   // холм — выступ земли
    const cl = col[0] * 0.3 + col[1] * 0.59 + col[2] * 0.11 + 1e-4;
    if (col === 'S') { for (let o = 0; o < d.length; o += 4) { const l = (d[o] * 0.3 + d[o + 1] * 0.59 + d[o + 2] * 0.11); d[o] = Math.min(255, d[o] * 0.3 + 0.7 * (l * 1.07 + 15)); d[o + 1] = Math.min(255, d[o + 1] * 0.3 + 0.7 * (l * 0.95 + 8)); d[o + 2] = d[o + 2] * 0.3 + 0.7 * l * 0.76; } x.putImageData(im, 0, 0); T.set(key, c); return c; }   // U8: сепия
    for (let yy = 0; yy < sh; yy++) {
      const t = clamp(((yy + 0.5) / sh - 0.15) / Math.max(0.2, an - 0.15), 0, 1), w0 = T0 + (T1 - T0) * t * t * (3 - 2 * t);
      for (let xx = 0; xx < sw; xx++) {
        const o = (yy * sw + xx) * 4; if (!d[o + 3]) continue;
        const R = d[o] / 255, Gg = d[o + 1] / 255, B = d[o + 2] / 255, lum = R * 0.3 + Gg * 0.59 + B * 0.11, mx = Math.max(R, Gg, B), mn = Math.min(R, Gg, B);
        const white = clamp((lum - 0.74) / 0.14, 0, 1) * clamp(1 - (mx - mn) / (mx + 1e-4) / 0.25, 0, 1), w = w0 * (1 - white), k = lum / cl;
        d[o] = 255 * (R * (1 - w) + Math.min(1, col[0] * k) * w); d[o + 1] = 255 * (Gg * (1 - w) + Math.min(1, col[1] * k) * w); d[o + 2] = 255 * (B * (1 - w) + Math.min(1, col[2] * k) * w);
      }
    }
    x.putImageData(im, 0, 0); T.set(key, c); return c;
  }
  let tmp = null, m2 = null;
  function sprite(c0, m, k, vx0, vy0, vx1, vy1) {
    const r = S[m.set].r[m.v], w = m.w, h = w * r[3] / r[2], x0 = m.x - w / 2, y0 = m.y - h * S[m.set].anchor;
    if (x0 > vx1 || x0 + w < vx0 || y0 > vy1 || y0 + h < vy0) return;
    const sp = tint(m.set, m.v, m.tone);
    if (m.c && SEA) {   // берег: подножие (62–80 % высоты и ниже) — только над сушей, мягкий край
      const tw = Math.max(1, Math.ceil(w * k)), th = Math.max(1, Math.ceil(h * k));
      if (!tmp || tmp.width < tw || tmp.height < th) { tmp = new OffscreenCanvas(Math.max(tw, tmp ? tmp.width : 0), Math.max(th, tmp ? tmp.height : 0)); m2 = new OffscreenCanvas(tmp.width, tmp.height); }
      const c = tmp.getContext('2d'); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, tw, th); c.drawImage(sp, 0, 0, sp.width, sp.height, 0, 0, tw, th);
      const mc = m2.getContext('2d'); mc.globalCompositeOperation = 'source-over'; mc.clearRect(0, 0, tw, th); mc.drawImage(SEA, x0 * SEAK, y0 * SEAK, w * SEAK, h * SEAK, 0, 0, tw, th);
      const gr = mc.createLinearGradient(0, th * 0.62, 0, th * 0.8); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,1)');
      mc.globalCompositeOperation = 'destination-in'; mc.fillStyle = gr; mc.fillRect(0, 0, tw, th);
      c.globalCompositeOperation = 'destination-out'; c.drawImage(m2, 0, 0, tw, th, 0, 0, tw, th); c.globalCompositeOperation = 'source-over';
      c0.drawImage(tmp, 0, 0, tw, th, x0, y0, w, h);
    } else c0.drawImage(sp, 0, 0, sp.width, sp.height, x0, y0, w, h);
  }
  function build(L, f, cx, cy, P) {
    const CS = P / L, X0 = cx * CS, Y0 = cy * CS, X1 = X0 + CS, Y1 = Y0 + CS, Mx = 150, q = [];
    for (let gy = Math.floor((Y0 - 30) / CELL); gy <= Math.floor((Y1 + Mx) / CELL); gy++) for (let gx = Math.floor((X0 - Mx) / CELL); gx <= Math.floor((X1 + Mx) / CELL); gx++) { const a = G.get(gy * CW + gx); if (a) for (const o of a) if (o.kd <= f) q.push(o); }
    q.sort((a, b) => a.y - b.y);
    const cv = new OffscreenCanvas(P + 2, P + 2), c = cv.getContext('2d'); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    c.setTransform(L, 0, 0, L, 1 - X0 * L, 1 - Y0 * L); const e0 = 1 / L;
    if(art && f===2) art.paint(c,q,S,A,L,X0-e0,Y0-e0,X1+e0,Y1+e0,sprite);
    else for (const m of q) sprite(c, m, L, X0 - e0, Y0 - e0, X1 + e0, Y1 + e0);
    if (LSOFT) { c.globalCompositeOperation = 'destination-in'; c.drawImage(LSOFT, X0 - e0, Y0 - e0, CS + 2 * e0, CS + 2 * e0, X0 - e0, Y0 - e0, CS + 2 * e0, CS + 2 * e0); c.globalCompositeOperation = 'source-over'; }   // P3: всё — в пределах видимой суши
    if (f === 0.5) { c.setTransform(1, 0, 0, 1, 0, 0); const im = c.getImageData(0, 0, P + 2, P + 2), d = im.data;   // AD2: светотень — серый кусок готовится здесь, один раз
      for (let o = 0; o < d.length; o += 4) { const a = d[o + 3]; if (!a) continue; const g = (d[o] * 0.2126 + d[o + 1] * 0.7152 + d[o + 2] * 0.0722) / 255 * 0.8; d[o] = d[o + 1] = d[o + 2] = 0; d[o + 3] = a * (1 - g) * 0.5; }
      c.putImageData(im, 0, 0); }
    return cv.transferToImageBitmap();
  }
  onmessage = e => {
    const d = e.data;
    if (d.t === 'init') {
      if(d.watercolor)art=terrainArt95((w,h)=>new OffscreenCanvas(w,h));
      A = d.atlas; S = d.sets; TONES = d.tones; CELL = d.cell; CW = d.cw;
      const ac = new OffscreenCanvas(A.width, A.height); AD = ac.getContext('2d', { willReadFrequently: true }); AD.drawImage(A, 0, 0);
      G = new Map(); for (const o of d.items) { const k = Math.floor(o.y / CELL) * CW + Math.floor(o.x / CELL); let a = G.get(k); if (!a) G.set(k, a = []); a.push(o); }
      const keys = [], seen = new Set(); for (const o of d.items) { const k = o.set + ':' + o.v + ':' + o.tone; if (!seen.has(k)) { seen.add(k); keys.push(o); } }
      // Prime the starting region first. Other variants are tinted on first use.
      keys.sort((a,b)=>Math.hypot(a.x-d.start[0],a.y-d.start[1])-Math.hypot(b.x-d.start[0],b.y-d.start[1]));
      keys.length=Math.min(170,keys.length);
      let i = 0; const step = () => { const t0 = performance.now(); while (i < keys.length && performance.now() - t0 < 8) { const o = keys[i++]; tint(o.set, o.v, o.tone); } postMessage({ t: 'pre', i, n: keys.length }); if (i < keys.length) setTimeout(step, 0); };
      step();
    } else if (d.t === 'sea') { SEA = d.sea; SEAK = d.k; }
    else if (d.t === 'lsoft') { LSOFT = d.bm; }
    else if (d.t === 'build') { try { const bm = build(d.L, d.f, d.cx, d.cy, d.P); postMessage({ t: 'done', key: d.key, bm }, [bm]); } catch (err) { postMessage({ t: 'fail', key: d.key, err: String(err) }); } }
  };
}
function tchWorkerStart(atlas, sets, tones, items) {   // запуск фонового потока; при неудаче — построение в основном потоке
  if (TCH.wst || HEADLESS || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') { TCH.wst = TCH.wst || -1; return; }
  TCH.wst = 1;
  try {
    const url = URL.createObjectURL(new Blob([terrainArt95.toString(), '\n(' + tchWorkerMain.toString() + ')()'], { type: 'text/javascript' })), w = new Worker(url);
    w.onmessage = e => { const d = e.data;
      if (d.t === 'done') {
        TCH.pend.delete(d.key);
        const old=TCH.m.get(d.key); if(old&&old.cv.close)old.cv.close();
        TCH.m.set(d.key,{cv:d.bm,use:++TCH.use});
        if(TCH.vis.has(d.key)){
          // Coalesce bursts. Otherwise every worker reply rebuilds the entire frame.
          if(!TCH.repaint)TCH.repaint=setTimeout(()=>{TCH.repaint=0;scheduleVector()},40);
        }
        tchPump();
      }
      else if (d.t === 'fail') { TCH.pend.delete(d.key); TCH.wst = -1; scheduleVector(); }
      else if (d.t === 'pre') { TCH.pre = d.i; TCH.preN = d.n; } };
    w.onerror = () => { TCH.wst = -1; scheduleVector(); };
    createImageBitmap(atlas).then(bm => {
      const it = items.map(o => ({ x: o.x, y: o.y, w: o.w, set: o.set, v: o.v, tone: o.tone, c: o.c ? 1 : 0, kd: o.kd }));
      w.postMessage({ t: 'init', start:MAPINFO.pos[RID('konst')]||[2357,1000], watercolor: ISWC, atlas: bm, sets: Object.fromEntries(Object.entries(sets).map(([k, s]) => [k, { r: s.r, anchor: s.anchor, kind: s.kind, rel: s.rel, tint: s.tint || null }])), tones, items: it, cell: ICO.CELL, cw: ICO.cw }, [bm]);
      TCH.w = w; TCH.wst = 2; scheduleVector();
    }).catch(() => { TCH.wst = -1; scheduleVector(); });
  } catch (e) { TCH.wst = -1; }
}
function tchSea() {   // маска моря (размытая) — в фоновый поток, как только готова; P3: мягкая маска суши (landsoft.png) — тоже
  if (TCH.wst === 2 && !TCH.lsSent) { TCH.lsSent = true; fetch('landsoft.png').then(r => r.blob()).then(b => createImageBitmap(b)).then(bm => { TCH.w.postMessage({ t: 'lsoft', bm }, [bm]); TCH.lsReady = true; for (const e of TCH.m.values()) if(e.cv.close)e.cv.close(); TCH.m.clear(); scheduleVector(); }).catch(() => { TCH.lsReady=true; scheduleVector(); }); }
  if (TCH.wst !== 2 || TCH.seaSent || !WV.mask) return; TCH.seaSent = true;
  createImageBitmap(seaBlur()).then(bm => TCH.w.postMessage({ t: 'sea', sea: bm, k: seaBlur().width / MAPINFO.W }, [bm])).catch(() => {});
}
function tchPump() {   // очередь заказов: не больше 4 новых за кадр, в работе — не больше 12
  if (TCH.wst !== 2 || !TCH.lsReady) return; let n = 0;
  TCH.q.sort((a, b) => a[0] - b[0]);
  while (TCH.q.length && n < 4 && TCH.pend.size < 12) { const [, L, f, cx, cy, key] = TCH.q.shift(); if (TCH.m.has(key) || TCH.pend.has(key)) continue; TCH.pend.add(key); TCH.w.postMessage({ t: 'build', key, L, f, cx, cy, P: TCH.P }); n++; }
}
// AB4: куски деревьев заранее, в простое фонового потока: на титуле — вокруг стартового вида (Константинополь), в игре — от камеры наружу.
// Не больше 60 % кэша, чтобы не вытеснять видимые
// The political layer only needs relief shading. Half resolution keeps
// its permanent coverage to 66 tiles. All normal levels divide both grids.
function coarse167(f){return f===FSH?.5:1}
function warm167(x0,y0,x1,y1,f,priority){
  const level=coarse167(f),span=TCH.P/level;
  const mx=(x0+x1)/2,my=(y0+y1)/2;
  for(let y=Math.floor(y0/span);y<y1/span;y++)for(let x=Math.floor(x0/span);x<x1/span;x++)
    tchQueue(level,f,x,y,priority+Math.hypot((x+.5)*span-mx,(y+.5)*span-my));
}
function tchIdle() {
  setTimeout(tchIdle, 160);
  if (TCH.wst === 2) tchSea();
  if(TCH.lsReady && TCH.seaSent && TCH.wst===2 && !document.hidden && !TCH.prepared){
    // Coarse coverage uses the very same atlas, anchors and grove seeds.
    // Keep this small level resident, even after a long pan.
    const home=MAPINFO.pos[RID('konst')]||[2357,1000];
    const cells=[];
    for(const f of [2,FSH]){
      const S=TCH.P/coarse167(f);
      for(let y=0;y*S<MAPINFO.H;y++)for(let x=0;x*S<MAPINFO.W;x++)
        cells.push([Math.hypot((x+.5)*S-home[0],(y+.5)*S-home[1]),x,y,f]);
    }
    TCH.prepared=cells.sort((a,b)=>a[0]-b[0]);
  }
  if(TCH.prepared&&TCH.prepared.length&&TCH.wst===2&&!document.hidden&&TCH.q.length===0&&TCH.pend.size<4){
    for(let i=0;i<5&&TCH.prepared.length;i++){
      const [d,x,y,f]=TCH.prepared.shift();tchQueue(coarse167(f),f,x,y,d);
    }
    tchPump();
  }
  if (TCH.wst === 2 && TCH.q.length && !document.hidden) { tchPump(); return; }   // очередь вида (видимые, запас за краем, цель колеса) — отправлять и в покое: кадров нет, а очередь стояла бы
  if (TCH.wst !== 2 || !TCH.lsReady || !TCH.seaSent || ICO.st !== 2 || TSP.st !== 2 || TCH.q.length || TCH.pend.size > 2 || TCH.m.size >= TCH.MAX * 0.79 || document.hidden) return;
  const inGame = G && !$('app').classList.contains('hidden'), v = UI.view, w = $('mapwrap');
  let cx, cy, L = 3, f = 2;
  if (inGame && w && w.clientWidth) { cx = (w.clientWidth / 2 - v.x) / v.z; cy = (w.clientHeight / 2 - v.y) / v.z; const k = Math.min(2, devicePixelRatio || 1) * v.z; if (geoU(v.z) > 0) L = tchLv(k); f = UI.mapMode === 'pol' ? FSH : 2; }
  else { const p = MAPINFO.pos && MAPINFO.pos.konst, tl = document.getElementById('tload'); if (!p || !tl || !tl.classList.contains('done')) return;   // титул: только когда он готов (не мешать запуску)
    // AG3: стартовый вид (Город) — все три ступени и оба режима: экран вокруг Города в масштабе каждой ступени
    const dp = Math.min(2, devicePixelRatio || 1), Wd = innerWidth, Hd = innerHeight; let n = 0;
    for (const f2 of [2, FSH]) for (const L2 of TCH.LV) { if (!tchLvOk(L2, dp)) continue; const zz = L2 / dp, CS2 = TCH.P / L2, hw = Wd / 2 / zz * 1.2, hh = Hd / 2 / zz * 1.2;
      for (let Y = Math.floor((p[1] - hh) / CS2); Y <= Math.floor((p[1] + hh) / CS2); Y++) for (let X = Math.floor((p[0] - hw) / CS2); X <= Math.floor((p[0] + hw) / CS2); X++) {
        const key = L2 + ':' + f2 + ':' + X + ':' + Y; if (TCH.m.has(key) || TCH.pend.has(key)) continue; if (n >= 3 || TCH.m.size >= TCH.MAX * 0.79) return;
        TCH.pend.add(key); TCH.w.postMessage({ t: 'build', key, L: L2, f: f2, cx: X, cy: Y, P: TCH.P }); TCH.idleN = (TCH.idleN || 0) + 1; n++; } }
    return; }
  // AG3: в игре — сначала экран вокруг камеры на всех трёх ступенях (ближайшая к текущей — первой): приближение к центру застаёт куски готовыми
  if (inGame) { const dp = Math.min(2, devicePixelRatio || 1), Wd = w.clientWidth, Hd = w.clientHeight; let n = 0;
    for (const L2 of [...TCH.LV].sort((a, b) => Math.abs(Math.log(a / L)) - Math.abs(Math.log(b / L)))) { if (!tchLvOk(L2, dp)) continue; const zz = Math.max(v.z, L2 / dp / 1.41), CS2 = TCH.P / L2, hw = Wd / 2 / zz * 1.8, hh = Hd / 2 / zz * 1.8;   // с запасом 40 % за краем
      for (const f2 of [f])   // one complete terrain layer, no duplicate detail pass
      for (let Y = Math.floor((cy - hh) / CS2); Y <= Math.floor((cy + hh) / CS2); Y++) for (let X = Math.floor((cx - hw) / CS2); X <= Math.floor((cx + hw) / CS2); X++) {
        const key = L2 + ':' + f2 + ':' + X + ':' + Y; if (TCH.m.has(key) || TCH.pend.has(key)) continue; if (n >= 6) return;
        TCH.pend.add(key); TCH.w.postMessage({ t: 'build', key, L: L2, f: f2, cx: X, cy: Y, P: TCH.P }); TCH.idleN = (TCH.idleN || 0) + 1; n++; } }
    if (n) return; }
  const CS = TCH.P / L, c0 = Math.floor(cx / CS), r0 = Math.floor(cy / CS), CW = Math.ceil(MAPINFO.W / CS), CH = Math.ceil(MAPINFO.H / CS); let n = 0;
  for (let R = 0; R < 40 && n < 3; R++) for (let dy = -R; dy <= R && n < 3; dy++) for (let dx = -R; dx <= R && n < 3; dx++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== R) continue;
    const X = c0 + dx, Y = r0 + dy; if (X < 0 || Y < 0 || X >= CW || Y >= CH) continue; const key = L + ':' + f + ':' + X + ':' + Y;
    if (TCH.m.has(key) || TCH.pend.has(key)) continue; TCH.pend.add(key); TCH.w.postMessage({ t: 'build', key, L, f, cx: X, cy: Y, P: TCH.P }); TCH.idleN = (TCH.idleN || 0) + 1; n++; }
}
if (!HEADLESS) setTimeout(tchIdle, 1500);   // каждые 200 мс
// Select a complete substitute at one level; partial coverage is never
// accepted. All coordinates are world-aligned, independent of the camera.
const tchLv = k => k <= 3 * 1.41 ? 3 : k <= 6 * 1.41 ? 6 : k <= 12 * 1.41 ? 12 : 24;
const tchLvOk = (L, dp) => L / 1.41 <= dp * MAXZ;
function tchTileSources(cache,P,levels,L,f,cx,cy) {
  const CS=P/L;
  for(const q of [L,...levels.filter(n=>n!==L).sort((a,b)=>Math.abs(Math.log(a/L))-Math.abs(Math.log(b/L)))]) {
    const S=P/q, tiles=[];
    const x0=Math.floor(cx*CS/S+1e-8),x1=Math.floor((cx+1)*CS/S-1e-8);
    const y0=Math.floor(cy*CS/S+1e-8),y1=Math.floor((cy+1)*CS/S-1e-8);
    let complete=true;
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const key=q+':'+f+':'+x+':'+y, e=cache.get(key);
      if(!e)complete=false;else tiles.push({L:q,x,y,e});
    }
    if(complete&&tiles.length)return {tiles,exact:q===L};
  }
  return null;
}
function tchQueue(L,f,x,y,priority,visible=false) {
  const CS=TCH.P/L;
  if(x<0||y<0||x*CS>=MAPINFO.W||y*CS>=MAPINFO.H)return;
  const key=L+':'+f+':'+x+':'+y;
  if(visible)TCH.vis.add(key);
  if(!TCH.m.has(key)&&!TCH.pend.has(key)){
    const old=TCH.q.find(q=>q[5]===key);
    if(old)old[0]=Math.min(old[0],priority);
    else TCH.q.push([priority,L,f,x,y,key]);
  }
}
function tchPrefetchTarget(z,dpr,f) {
  if(TCH.wst!==2||!ZA.raf||Math.abs(Math.log(ZA.zt/z))<.01||ZA.zt<=GEO_T0)return;
  const zz=ZA.zt,L=tchLv(zz*dpr),S=TCH.P/L;
  const w=$('mapwrap').clientWidth,h=$('mapwrap').clientHeight;
  const X0=ZA.mx-ZA.cx/zz,Y0=ZA.my-ZA.cy/zz,X1=X0+w/zz,Y1=Y0+h/zz;
  for(let y=Math.floor(Y0/S);y<=Math.floor(Y1/S);y++)for(let x=Math.floor(X0/S);x<=Math.floor(X1/S);x++)
    tchQueue(L,f,x,y,-5000+Math.hypot((x+.5)*S-(X0+X1)/2,(y+.5)*S-(Y0+Y1)/2));
}
function tchTrim() {
  if(TCH.m.size<=TCH.MAX)return;
  const old=[...TCH.m.entries()].filter(([key])=>!key.startsWith("1:2:")&&!key.startsWith("0.5:0.5:")).sort((a,b)=>a[1].use-b[1].use).slice(0,TCH.m.size-TCH.MAX);
  for(const [key,e] of old){if(e.cv.close)e.cv.close();TCH.m.delete(key);}
}
// Only retain keys for the last visible grid. Recheck the LRU before
// sampling a parent, since a bitmap may have been closed since that frame.
function terrainFocus168(plan,f,now){
  const prev=TCH.focus,next=new Map(),L=plan[0]?.L;
  TCH.focus={L,f,cells:next};
  if(!L||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  for(const p of plan){
    const key=p.cx+':'+p.cy,level=p.tiles[0].L;
    const old=prev?.f===f&&prev.L<=L&&prev.cells.get(Math.floor(p.cx*prev.L/L)+':'+Math.floor(p.cy*prev.L/L));
    const state={level};
    next.set(key,state);
    if(!old||level>L)continue;
    const from=old.from??old.level;
    if(from>=level)continue;
    const x=Math.floor(p.cx*from/L),y=Math.floor(p.cy*from/L);
    const e=TCH.m.get(from+':'+f+':'+x+':'+y);
    if(!e)continue;
    const start=old.start??now,t=(now-start)/180;
    if(t>=1)continue;
    e.use=++TCH.use;
    state.start=start;state.from=from;
    p.mix={from,x,y,e,t:t*t*(3-2*t)};
    scheduleVector();
  }
}
// Interpolate premultiplied pixels in one reusable tile. Blending the two
// images directly over the map would expose the ground between them.
function terrainMix168(p,P){
  const tile=p.tiles[0],{from,x,y,e,t}=p.mix;
  const cv=TCH.mixCanvas??=document.createElement('canvas');
  if(cv.width!==P+2||cv.height!==P+2)cv.width=cv.height=P+2;
  const c=cv.getContext('2d');
  c.save();c.clearRect(0,0,P+2,P+2);
  for(const [src,L,i,j,a] of [[e,from,x,y,1-t],[tile.e,tile.L,tile.x,tile.y,t]]){
    const scale=p.L/L,pad=(src.cv.width-P)/2;
    c.globalAlpha=a;
    c.drawImage(src.cv,1+(i*scale-p.cx)*P-pad*scale,1+(j*scale-p.cy)*P-pad*scale,src.cv.width*scale,src.cv.height*scale);
    c.globalCompositeOperation='lighter';
  }
  c.restore();
  return {x:p.cx,y:p.cy,L:p.L,e:{cv}};
}
function terrainPrepare(vx0,vy0,vx1,vy1,z,dpr) {
  TCH.vis.clear();TCH.q.length=0;TCH.sub=0;TCH.empty=0;
  if(PERF.on)PERF.trees=0;
  if(ICO.st!==2||TSP.st!==2)return null;
  tchSea();
  const f=UI.mapMode==='pol'?FSH:2;
  if(z<=GEO_T0){
    TCH.focus=null;
    if(TCH.wst===2&&z>=.85){
      warm167(vx0,vy0,vx1,vy1,f,0);
      warm167(vx0,vy0,vx1,vy1,f===2?FSH:2,5000);
    }
    tchPrefetchTarget(z,dpr,f);tchPump();return null;
  }
  HIC.load();
  // Ask for clean ground tiles without painting them. The background keeps
  // all its baked terrain until BOTH the ground and the sprite plan are ready.
  const ground=HIC.idx&&drawHiTiles(null,vx0,vy0,vx1,vy1,null,HIC);
  const L=tchLv(dpr*z),P=TCH.P,CS=P/L, mx=(vx0+vx1)/2,my=(vy0+vy1)/2;
  const list=[];
  for(let cy=Math.floor(vy0/CS);cy<=Math.floor((vy1-1e-6)/CS);cy++)
    for(let cx=Math.floor(vx0/CS);cx<=Math.floor((vx1-1e-6)/CS);cx++)
      list.push([Math.hypot((cx+.5)*CS-mx,(cy+.5)*CS-my),cx,cy]);
  list.sort((a,b)=>a[0]-b[0]);
  const start=performance.now(), plan=[], worker=TCH.wst===2;
  for(const [d,cx,cy] of list) {
    const key=L+':'+f+':'+cx+':'+cy;
    if(worker)tchQueue(L,f,cx,cy,d,true);
    else if(TCH.wst!==1&&!TCH.m.has(key)&&performance.now()-start<12)
      TCH.m.set(key,{...tchBuild(L,f,cx,cy),use:++TCH.use});
    let src=tchTileSources(TCH.m,P,TCH.LV,L,f,cx,cy);
    if(!src){
      const base=coarse167(f),x=Math.floor(cx*base/L),y=Math.floor(cy*base/L);
      const e=TCH.m.get(base+':'+f+':'+x+':'+y);
      if(e)src={exact:false,tiles:[{L:base,x,y,e}]};
      else if(worker)tchQueue(base,f,x,y,-2e4+d,true);
    }
    if(!src){
      TCH.empty++;
      if(worker&&L!==3) {
        const S=P/3,x=Math.floor(cx*CS/S+1e-8),y=Math.floor(cy*CS/S+1e-8);
        tchQueue(3,f,x,y,-1e4+d,true); // visible coarse fallback first
      }
      continue;
    }
    if(!src.exact){
      TCH.sub++;
      if(worker&&src.tiles[0].L<=1&&L>=6)tchQueue(3,f,Math.floor(cx*3/L),Math.floor(cy*3/L),-1e4+d,true);
    }
    for(const tile of src.tiles)tile.e.use=++TCH.use;
    plan.push({cx,cy,L,tiles:src.tiles});
  }
  if(worker){
    tchPrefetchTarget(z,dpr,f);
    warm167(vx0,vy0,vx1,vy1,f===2?FSH:2,3000);
    const margin=Math.max(CS,(vx1-vx0)*.35);
    {
      const span=P/3;
      for(let y=Math.floor((vy0-margin)/span);y<(vy1+margin)/span;y++)
       for(let x=Math.floor((vx0-margin)/span);x<(vx1+margin)/span;x++)
        tchQueue(3,f,x,y,7e4+Math.hypot((x+.5)*span-mx,(y+.5)*span-my));
    }
    for(let cy=Math.floor((vy0-margin)/CS);cy<=Math.floor((vy1+margin)/CS);cy++)
      for(let cx=Math.floor((vx0-margin)/CS);cx<=Math.floor((vx1+margin)/CS);cx++)
        tchQueue(L,f,cx,cy,1e5+Math.hypot((cx+.5)*CS-mx,(cy+.5)*CS-my));
    if(TCH.lsReady)tchPump();
  } else if(TCH.wst!==1&&TCH.empty)scheduleVector();
  if(ground&&!TCH.empty)terrainFocus168(plan,f,performance.now());
  else TCH.focus=null;
  // Trim only after marking the visible sources recently used.
  tchTrim();
  return ground&&TCH.empty===0?{f,plan}:null;
}
function terrainLive(ctx, vx0, vy0, vx1, vy1, z, dpr, v, terrain) {
  if(!terrain)return;
  const k=dpr*z,P=TCH.P;
  ctx.save();
  ctx.globalAlpha=1;
  if(terrain.f!==FSH){
    ctx.setTransform(k,0,0,k,dpr*v.x,dpr*v.y);
    modelsDraw(ctx,vx0,vy0,vx1,vy1);
  }
  ctx.setTransform(1,0,0,1,0,0);
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  for(const part of terrain.plan){
    const S=P/part.L, x0=Math.round(dpr*v.x+part.cx*S*k),y0=Math.round(dpr*v.y+part.cy*S*k);
    const x1=Math.round(dpr*v.x+(part.cx+1)*S*k),y1=Math.round(dpr*v.y+(part.cy+1)*S*k);
    ctx.save();ctx.beginPath();ctx.rect(x0,y0,x1-x0,y1-y0);ctx.clip();
    for(const tile of part.mix?[terrainMix168(part,P)]:part.tiles){
      // Only ownership of edge pixels is rounded. The original raster
      // (including the overscan texel) uses the precise world transform.
      const U=P/tile.L,scale=k/tile.L;
      const a=dpr*v.x+tile.x*U*k,b=dpr*v.y+tile.y*U*k;
      const bw=tile.e.cv.width,bh=tile.e.cv.height;
      const pad=(bw-P)*.5;
      if(tile.L>part.L){
        const l=Math.round(a),t=Math.round(b);
        ctx.save();ctx.beginPath();ctx.rect(l,t,Math.round(a+U*k)-l,Math.round(b+U*k)-t);ctx.clip();
      }
      ctx.drawImage(tile.e.cv,a-pad*scale,b-pad*scale,bw*scale,bh*scale);
      if(tile.L>part.L)ctx.restore();
    }
    ctx.restore();
  }
  ctx.restore();
  if(PERF.on&&ICO.sg){
    let n=0;
    for(let gy=Math.floor(vy0/ICO.CELL);gy<=Math.floor(vy1/ICO.CELL);gy++)
      for(let gx=Math.floor(vx0/ICO.CELL);gx<=Math.floor(vx1/ICO.CELL);gx++){
        const a=ICO.sg.get(gy*ICO.cw+gx);
        if(a)for(const o of a)if(o.set.startsWith('tree_')&&o.x>=vx0&&o.x<=vx1&&o.y>=vy0&&o.y<=vy1&&o.kd<=terrain.f)n++;
      }
    PERF.trees=n;
  }
}
function drawVector() { vecInit(); if (VEC.segs && G) vecClassify(); paintVector(); }
const perfMark = () => { let t = performance.now(); return n => { const q = performance.now(); perfLay(n, q - t); t = q; }; };
function paintVector() {
  const PM = perfMark(); VEC.frameN = (VEC.frameN || 0) + 1;
  const cv = $('veccv'), wrap = $('mapwrap'), dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = wrap.clientWidth, H = wrap.clientHeight;
  if (!W || !H) return;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
  const ctx = cv.getContext('2d'), v = UI.view, z = v.z, M = MAPINFO;
  $('mapover').style.transform = `translate(${v.x}px,${v.y}px) scale(${z})`;   // подписи — в том же кадре, что и карта
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#011f49'; ctx.fillRect(0, 0, cv.width, cv.height);
  // видимая область в координатах карты
  const vx0 = Math.max(0, -v.x / z), vy0 = Math.max(0, -v.y / z), vx1 = Math.min(M.W, (W - v.x) / z), vy1 = Math.min(M.H, (H - v.y) / z);
  if (vx1 <= vx0 || vy1 <= vy0) return;
  const toS = (x, y) => [(v.x + x * z) * dpr, (v.y + y * z) * dpr];
  const [dx0, dy0] = toS(vx0, vy0), [dx1, dy1] = toS(vx1, vy1);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = z < 1 ? 'high' : 'low';   // при увеличении качество фильтра не видно, а время стоит
  if(z*dpr>=1.5)icoLoad();
  const terrain=terrainPrepare(vx0,vy0,vx1,vy1,z,dpr);
  // фон: только видимый кусок картинки
  const polBg = UI.mapMode === 'pol' ? polBgImg() : null, HS = polBg && HIP.idx ? HIP : HI;   // W3: политическая — своя подложка (без рощ, холмов и бурых гор)
  let img = polBg || $('mapimg');
  if (img && img.complete && img.naturalWidth && !PIX.noImg) {
    if (z < 0.55) {   // на отдалении — уменьшенная копия фона (в 4 раза меньше работы)
      const hk = polBg ? 'bgHalfP' : 'bgHalf';
      if (!PIX[hk]) { const h2 = document.createElement('canvas'); h2.width = Math.ceil(img.naturalWidth / 2); h2.height = Math.ceil(img.naturalHeight / 2); h2.getContext('2d').drawImage(img, 0, 0, h2.width, h2.height); PIX[hk] = h2; }
      img = PIX[hk];
    }
    const k = (img.naturalWidth || img.width) / M.W;
    ctx.drawImage(img, vx0 * k, vy0 * k, (vx1 - vx0) * k, (vy1 - vy0) * k, dx0, dy0, dx1 - dx0, dy1 - dy0);
    if(terrain)drawHiTiles(ctx,vx0,vy0,vx1,vy1,toS,HIC);
    else if(z*dpr>=1.15&&HS.idx)drawHiTiles(ctx,vx0,vy0,vx1,vy1,toS,HS);
    seaPaint95(ctx,vx0,vy0,vx1,vy1,z,dpr,v);
    if(terrain)groundDetail(ctx,vx0,vy0,vx1,vy1,z,dpr,v);
  } else { ctx.fillStyle = '#808080'; ctx.fillRect(dx0, dy0, dx1 - dx0, dy1 - dy0); }
  PM('подложка, плитки');
  const polNow = polA() > 0 && G && G.prov && PIX.ids;
  if (polNow) { PM('подложка, плитки'); if(terrain&&terrain.f===FSH)polModels(ctx, vx0, vy0, vx1, vy1, z, dpr, v); polFill(ctx, vx0, vy0, vx1, vy1, z, dpr, v); PM('карта: заливка'); terrainLive(ctx, vx0, vy0, vx1, vy1, z, dpr, v, terrain); PM('горы-светотень'); }   // Y5: горы — светотенью поверх заливки (в её тоне)   // W3: заливка держав — над подложкой и снежными хребтами, под реками, дорогами и поселениями
  if (!polNow) { PM('карта: реки'); terrainLive(ctx, vx0, vy0, vx1, vy1, z, dpr, v, terrain); PM('деревья, рельеф'); }
  // Draw the channel continuously across terrain tile changes, below roads and settlement icons.
  if(terrain||!ISWC||(UI.mapMode!=='pol'&&z>GEO_T0))riversSmall(ctx, vx0, vy0, vx1, vy1, z, dpr, v);   // J5: малые реки — линией (в ближних плитках их нет)
  if (UI.roadsOn) roadsDraw(ctx, vx0, vy0, vx1, vy1, z, dpr, v); PM('карта: дороги');   // AD7: опыт — дороги выключены (UI.roadsOn = true — вернуть)   // X5: дороги — поверх рельефа (спрайты деревьев, холмов, кустов и кочек вблизи перекрывали полотно — дорога рвалась)
  if(terrain)landmarksLive(ctx, vx0, vy0, vx1, vy1, z, dpr, v, true);   // AE: водопады — под значками поселений
  settleDraw(ctx, vx0, vy0, vx1, vy1, z, dpr, v); PM('карта: поселения');   // K5: временные значки поселений
  // (тонировка G6 заменена заливкой I4 — polFill поверх итоговой картинки)   // политическая карта: тонировка цветом державы (плавно при переключении)   // «Местность»: рельеф и рощи — каждый кадр, с коротким переходом
  if (TSP.st === 2 && z * dpr >= 1.2 && !terrain) { ctx.save(); ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * v.x, dpr * v.y); modelsDraw(ctx, vx0, vy0, vx1, vy1, false); ctx.restore(); }   // монастыри Афона — и издали, и на политической карте (модель уже запечена в плитки)
  ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * v.x, dpr * v.y);
  ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
  if (VEC.cls) viewLayer(BORL, VEC.key + '|' + UI.mapMode + '|' + UI.sborder + '|' + (VEC.coast ? 1 : 0) + '|' + (PIX.outer ? 1 : 0) + (TSP.wfm ? '|w' : ''), ctx, z, dpr, v, vx0, vy0, vx1, vy1, borStrokes);   // AD6: берег и границы — один готовый слой в точном стиле (не подменяется при движении)
  PM('карта: берег, границы');
  passTowersDraw(ctx, vx0, vy0, vx1, vy1, z, dpr, v);
  if(terrain)landmarksLive(ctx, vx0, vy0, vx1, vy1, z, dpr, v);   // уникальные горы вблизи — поверх границ (границы под ними)
  if (G && G.prov && PIX.ids && !POLF.pre) { POLF.pre = 1; setTimeout(() => { try { polTex(); } catch (e) {} }, 300); setTimeout(() => { try { polBgImg(); } catch (e) {} }, 4000); }   // слой держав — заранее, до первого переключения
  if (polNow) polBordersC(ctx, z, dpr, v, vx0, vy0, vx1, vy1);   // W3: полоса и линия границы — поверх всего (AD5: из готового слоя)
  PM('карта: границы держав');
  if (COVD.on && COVD.im && COVD.im.complete && COVD.im.naturalWidth) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 0.6; const c = COVD.im, k = c.naturalWidth / MAPINFO.W; ctx.drawImage(c, vx0 * k, vy0 * k, (vx1 - vx0) * k, (vy1 - vy0) * k, dpr * (v.x + vx0 * z), dpr * (v.y + vy0 * z), (vx1 - vx0) * z * dpr, (vy1 - vy0) * z * dpr); ctx.restore(); }
  if (MCD.on && MCD.cv) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 0.6; ctx.imageSmoothingEnabled = z < 2; const c = MCD.cv, k = c.width / MAPINFO.W; ctx.drawImage(c, vx0 * k, vy0 * k, (vx1 - vx0) * k, (vy1 - vy0) * k, dpr * (v.x + vx0 * z), dpr * (v.y + vy0 * z), (vx1 - vx0) * z * dpr, (vy1 - vy0) * z * dpr); ctx.restore(); }
  if (G && !(GRID.ok && NAV.ok)) paintSelection(ctx, z);   // AD1: с NAV выделение — отдельный слой (selFrame)
  PM('карта: прочее');
  labelsDraw(ctx, vx0, vy0, vx1, vy1, z, dpr, v);   // Л1–Л3: державы, регионы, провинции — по уровню приближения, поверх границ
  if (RIVS.platesFn) { const f = RIVS.platesFn; RIVS.platesFn = null; f(); }   // U6: таблички поселений — поверх всего
  PM('карта: подписи');
}
// M3: отладка — растр проходимости (movecost.bin, mkmovecost.py) поверх карты, клавиша J; для движения пока не используется
const MCD = { on: false, st: 0, cv: null };
const COVD = { on: false, im: null };   // N1: тепловая карта плотности объектов (coverage.png, mkterrain_sprites.py), клавиша K
function mcLoad() {
  if (NAV.ok && MCD.st !== 2) {   // Z7: растр nav.bin (картинку строит фоновый поток) — непроходимое красным, перевалы жёлтым, броды синим, мосты белым, переправы голубым
    if (MCD.st === 4) return;
    if (NAV.async && NAVW.w) { MCD.st = 4; NAVW.cb.set('ov', m => { const c = document.createElement('canvas'); c.width = m.W; c.height = m.H; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(m.px), m.W, m.H), 0, 0); MCD.cv = c; MCD.st = 2; scheduleVector(); }); NAVW.w.postMessage({ t: 'ov' }); return; }
  }
  if (MCD.st || typeof DecompressionStream === 'undefined') return; MCD.st = 1;
  fetch('movecost.bin').then(r => r.arrayBuffer()).then(async buf => {
    const h = new DataView(buf), W = h.getUint32(4, true), H = h.getUint32(8, true);
    const st = new Blob([buf.slice(12)]).stream().pipeThrough(new DecompressionStream('deflate')), a = new Uint8Array(await new Response(st).arrayBuffer());
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), im = x.createImageData(W, H), d = im.data;
    for (let i = 0; i < W * H; i++) { const v = a[i], o = i * 4; if (!v) continue;
      if (v === 255) { d[o] = 210; d[o + 1] = 30; d[o + 2] = 30; d[o + 3] = 230; continue; }
      const t = Math.min(1, Math.max(0, (v - 16) / 40));   // 16 (дорога) → 56 (горы)
      d[o] = 40 + 160 * t; d[o + 1] = 190 - 120 * t; d[o + 2] = 60 - 30 * t; d[o + 3] = 200; }
    x.putImageData(im, 0, 0); MCD.cv = c; MCD.st = 2; scheduleVector();
  }).catch(() => { MCD.st = 3; });
}
// выделение региона и провинции, морские пути, маршруты войск — тоже на камере
const SELP = { key: '', reg: null, prov: null };
function paintSelection(ctx, z) {
  const M = MAPINFO;
  const ri = UI.sel ? ID_BY_IDX.indexOf(R(UI.sel) ? R(UI.sel).id : UI.sel) : -1;
  const key = ri + '|' + UI.selProv;
  if (key !== SELP.key && PIX.bb) {
    SELP.key = key;
    SELP.reg = ri >= 0 ? new Path2D(regionOutline(ri) || 'M0 0') : null;
    SELP.prov = UI.selProv != null && M.provs[UI.selProv] ? new Path2D(provOutline(UI.selProv) || 'M0 0') : null;
  }
  const w = px => px / z;
  if (SELP.reg && ri >= 0) {
    ctx.fillStyle = 'rgba(255,225,140,.10)'; ctx.fill(SELP.reg);
    ctx.setLineDash([w(6), w(4)]); ctx.strokeStyle = 'rgba(255,216,74,.9)'; ctx.lineWidth = w(1.6); ctx.stroke(SELP.reg); ctx.setLineDash([]);
  }
  if (SELP.prov && UI.selProv != null) {
    ctx.fillStyle = 'rgba(255,235,160,.16)'; ctx.fill(SELP.prov);
    ctx.strokeStyle = 'rgba(255,215,90,.35)'; ctx.lineWidth = w(9); ctx.stroke(SELP.prov);
    ctx.strokeStyle = '#ffe37a'; ctx.lineWidth = w(2.2); ctx.stroke(SELP.prov);
  }
  const focusR = UI.selArmy ? (G.armies.find(x => x.id === UI.selArmy) || {}).region : (UI.sel && R(UI.sel) ? R(UI.sel).id : null);
  ctx.setLineDash([w(7), w(6)]); ctx.lineWidth = w(1.6);
  LINKS.forEach(([a, b, t]) => { if (t === 'land' || (a !== focusR && b !== focusR)) return; const pa = M.pos[a], pb = M.pos[b];
    ctx.strokeStyle = t === 'sea' ? 'rgba(200,225,255,.75)' : 'rgba(255,214,130,.9)'; ctx.beginPath(); ctx.moveTo(pa[0], pa[1]); ctx.lineTo(pb[0], pb[1]); ctx.stroke(); });
  ctx.setLineDash([]);
  const a = UI.selArmy && G.armies.find(x => x.id === UI.selArmy);
  // приказ: щелчок по любой провинции — войско идёт туда по провинциям (через хребты — только по перевалам)
  if (GRID.ok && UI.gridDbg) drawGridDebug(ctx, z);
  myArmies().forEach(x => {
    if (GRID.ok && NAV.ok) return;   // AB1: маршруты — на слое всадников, каждый кадр (routesDraw)
    if (GRID.ok) {   // сетка: сплошная линия по сглаженному пути; засечки по дням — по настройке (их частота показывает скорость)
      if (!x.path.length) return; if (!x.route || !x.route.t) pathDays(x); const r = x.route; if (!r || !r.t) return;
      const col = x === a ? 'rgba(190,30,30,.9)' : 'rgba(140,60,165,.75)', t0 = (x.rt || 0) + dayFrac(x), [px, py, i0] = routeAt(r, t0);
      ctx.strokeStyle = col; ctx.lineWidth = w(x === a ? 2.4 : 1.8); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(px, py); for (let i = i0 + 1; i < r.x.length; i++) ctx.lineTo(r.x[i], r.y[i]); ctx.stroke(); ctx.lineCap = 'butt';
      if (x === a && UI.dayTicks) {
        for (let d = Math.floor(t0) + 1; d < r.t[r.t.length - 1]; d++) {
          const [qx, qy, j] = routeAt(r, d), h = routeHeading(r, j + 1), nx = -Math.sin(h) * w(5), ny = Math.cos(h) * w(5);
          for (const [c, lw] of [['rgba(255,244,225,.85)', 3.6], [col, 1.8]]) { ctx.strokeStyle = c; ctx.lineWidth = w(lw); ctx.beginPath(); ctx.moveTo(qx - nx, qy - ny); ctx.lineTo(qx + nx, qy + ny); ctx.stroke(); }
        }
      }
      const n = r.x.length - 1; ctx.beginPath(); ctx.arc(r.x[n], r.y[n], w(4), 0, 7); ctx.fillStyle = col; ctx.fill();
      if (x === a && UI.navDbg && NAV.ok && r.fine) {   // Z7 (K): коридор поиска, точный путь, узлы после выпрямления
        const W = NAV.W, SQ = NAV.SQ; ctx.lineWidth = w(1); ctx.strokeStyle = 'rgba(0,90,255,.5)';
        for (const q of r.sqs) { const sx = q % NAV.SW, sy = (q - sx) / NAV.SW; ctx.strokeRect(sx * SQ, sy * SQ, SQ, SQ); }
        ctx.strokeStyle = 'rgba(0,0,0,.9)'; ctx.lineWidth = w(1.1); ctx.beginPath(); r.fine.forEach((i, k) => { const px = i % W + 0.5, py = (i - i % W) / W + 0.5; if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py); }); ctx.stroke();
        ctx.fillStyle = '#ffe000'; for (const i of r.keep) { ctx.beginPath(); ctx.arc(i % W + 0.5, (i - i % W) / W + 0.5, w(2.6), 0, 7); ctx.fill(); }
      }
      return;
    }
    if (!x.path.length && !x.leg) return; const col = x === a ? 'rgba(200,30,30,.95)' : 'rgba(150,60,170,.85)';
    ctx.setLineDash(x === a ? [] : [w(10), w(6)]); ctx.strokeStyle = col; ctx.lineWidth = w(x === a ? 3.5 : 2.5);
    // маршрут по дорогам: остаток текущего перехода, затем переходы по пути
    ctx.beginPath(); let p = armyXY(x); p = [p[0], p[1] + 4]; ctx.moveTo(p[0], p[1]);
    let cur = armyProv(x);
    if (x.leg && typeof x.leg.from === 'number') {
      const rp = roadPts(x.leg.from, x.leg.to), f = legPos(x), cut = Math.floor(f * (rp.length - 1));
      for (let j = cut + 1; j < rp.length; j++) ctx.lineTo(rp[j][0], rp[j][1]);
      p = rp[rp.length - 1]; cur = x.leg.to;
    }
    const legs = [];   // для выбранного войска: [ломаная, дней] — по точке на каждый день пути
    if (x === a && x.leg && typeof x.leg.from === 'number') { const rp = roadPts(x.leg.from, x.leg.to), f = legPos(x), cut = Math.floor(f * (rp.length - 1)); legs.push([[armyXY(x)].concat(rp.slice(cut + 1)), Math.max(0, x.leg.dur - x.leg.t)]); }
    for (const k of x.path) { if (typeof k !== 'number' || k === cur) continue; const rp = roadPts(cur, k); for (const q of rp.slice(1)) ctx.lineTo(q[0], q[1]); if (x === a) { const e = provGraph().adj[cur].find(q => q.to === k); legs.push([rp, e ? e.d : 1]); } p = [MAPINFO.provs[k][1], MAPINFO.provs[k][2]]; cur = k; }
    if (x === a) { ctx.globalAlpha = 0.35; ctx.lineWidth = w(1.6); }
    ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    if (x === a) {   // одна точка — один день марша (горы, леса, броды и перевалы — точки чаще)
      ctx.fillStyle = col; ctx.strokeStyle = 'rgba(255,240,220,.9)'; ctx.lineWidth = w(1);
      for (const [rp, days] of legs) {
        const n = Math.max(1, Math.round(days)), L = []; let tot = 0;
        for (let j = 1; j < rp.length; j++) { const d = Math.hypot(rp[j][0] - rp[j - 1][0], rp[j][1] - rp[j - 1][1]); L.push(d); tot += d; }
        for (let i = 1; i <= n; i++) {
          let s2 = tot * i / n, j = 0; while (j < L.length - 1 && s2 > L[j]) { s2 -= L[j]; j++; }
          const u = L[j] ? s2 / L[j] : 0, px = rp[j][0] + (rp[j + 1] ? (rp[j + 1][0] - rp[j][0]) * u : 0), py = rp[j][1] + (rp[j + 1] ? (rp[j + 1][1] - rp[j][1]) * u : 0);
          ctx.beginPath(); ctx.arc(px, py, w(2.6), 0, 7); ctx.fill(); ctx.stroke();
        }
      }
    }
    ctx.beginPath(); ctx.arc(p[0], p[1], 7, 0, 7); ctx.fillStyle = col; ctx.fill();
  });
}
// отладка сетки (клавиша G): цвет клетки — множитель скорости, красные — непроходимые, синие — море; броды и мосты — значки на рёбрах
function drawGridDebug(ctx, z) {
  const v = UI.view, wrap = $('mapwrap'), C = GRID.C, W = GRID.GW;
  const x0 = Math.max(0, Math.floor(-v.x / z / C)), y0 = Math.max(0, Math.floor(-v.y / z / C)), x1 = Math.min(W - 1, Math.ceil((wrap.clientWidth - v.x) / z / C)), y1 = Math.min(GRID.GH - 1, Math.ceil((wrap.clientHeight - v.y) / z / C));
  if ((x1 - x0) * (y1 - y0) > 60000) { toastOnce('Сетка видна при приближении (от ~1,5×).'); return; }
  ctx.save(); ctx.globalAlpha = 0.42;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * W + x, f = GRID.flags[i], m = GRID.mult[i];
    if (!(f & 1)) { if (f & 32) { ctx.fillStyle = '#2a6fb0'; ctx.fillRect(x * C, y * C, C, C); } continue; }
    if (!m) ctx.fillStyle = (f & 2) ? '#c0101c' : '#555';   // непроходимые горы — красные, вне зоны — серые
    else { const t = clamp((m - 0.4) / 0.85, 0, 1); ctx.fillStyle = `hsl(${Math.round(35 + t * 95)},70%,${Math.round(38 + t * 8)}%)`; }   // медленно — охра, быстро — зелень
    ctx.fillRect(x * C + 0.3, y * C + 0.3, C - 0.6, C - 0.6);
  }
  ctx.globalAlpha = 1;
  if (z >= 2.5) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * W + x, e = GRID.edge[i]; if (!e) continue;
    for (let k = 0; k < 4; k++) { const c = (e >> (2 * k)) & 3; if (!c) continue; const [dx, dy] = [[1, 0], [0, 1], [1, 1], [-1, 1]][k];
      const px = x * C + C / 2 + dx * C / 2, py = y * C + C / 2 + dy * C / 2; ctx.fillStyle = c === 1 ? '#9fe3ff' : c === 2 ? '#1b3cff' : '#ffffff';
      ctx.beginPath(); ctx.arc(px, py, c === 2 ? 1.3 : 0.9, 0, 7); ctx.fill(); }
  }
  ctx.restore();
}
function toastOnce(t) { if (UI._lastToast === t) return; UI._lastToast = t; toast(t); }
function scheduleVector() { if (VEC.raf) return; VEC.raf = requestAnimationFrame(() => { VEC.raf = 0; paintVector(); }); }
function drawSelection() { SELP.key = ''; scheduleVector(); }
function scouted(f) { return courtHeroes().some(h => h.role === 'spy' && h.mission && h.mission.type === 'scout' && h.mission.target === f); }
function armyLabel(a) { const n = armyMen(a); if (a.owner === 'byz' || scouted(a.owner)) return fmt(n); return '~' + fmt(Math.round(n / 500) * 500 || 500); }
// подпись области не ставится на уникальную гору: сдвиг к ближайшему свободному месту рядом с горой
function labelPos(id) {
  const p = MAPINFO.pos[id]; if (!p || TSP.st !== 2) return p;
  for (const l of TSP.lms) {
    if (!l.r || l.model) continue; const h = l.w * l.r[3] / l.r[2], x0 = l.x - l.w * 0.45, x1 = l.x + l.w * 0.45, y0 = l.y - h * l.an * 0.95, y1 = l.y + h * (1 - l.an);
    if (p[0] < x0 || p[0] > x1 || p[1] < y0 || p[1] > y1) continue;
    const c = [[p[0], y1 + 9], [x0 - 22, p[1]], [x1 + 22, p[1]], [p[0], y0 - 8]];
    return c.sort((a, b) => Math.hypot(a[0] - p[0], a[1] - p[1]) - Math.hypot(b[0] - p[0], b[1] - p[1]))[0];
  }
  return p;
}
function renderMarkers() {
  const M = MAPINFO; let h = '';
  for (const d of (UI.oldLabels ? REGION_DEFS : [])) {   // U6: подписи регионов и провинций — на холсте (таблички, regionNames)
    const id = d[0], r = R(id), p = labelPos(id);
    const besieged = G.armies.some(a => a.region === id && atWar(a.owner, r.owner));
    h += `<div class="rm ${id === 'konst' ? 'cap' : ''} ${UI.sel === id ? 'selr' : ''} ${besieged ? 'siege' : ''}" data-reg="${id}" style="left:${p[0]}px;top:${p[1]}px">
      <span class="dot" style="background:${FACTIONS[r.owner].color}"></span> <span class="nm">${esc(RNAME[id])}</span><br><span class="fx">${'▮'.repeat(Math.min(6, r.fort))}${r.owner === 'byz' ? ' ' + Math.round(r.mood) + '☺' : ''}</span></div>`;
  }
  if (M.provs && UI.oldLabels) M.provs.forEach((p, k) => { if (p[0] < 0 || (p[4].includes(', земля ') && UI.selProv !== k)) return; h += `<div class="pm ${UI.selProv === k ? 'selp' : ''}" style="left:${p[1]}px;top:${p[2]}px">${esc(p[4])}</div>`; });
  $('markers').innerHTML = h + '<div id="armymk"></div>';
  renderArmies();
}

// флажки войск (обновляются каждый игровой день, отдельно от остальных подписей)
function armyXY(a) {
  const P = MAPINFO.provs;
  if (GRID.ok) {   // сетка: в пути — точка на сглаженном маршруте в текущий момент (каждый кадр); стоит — своя точка
    const r = a.route;
    if (NAV.ok) { if (a._dp) return [a._dp[0], a._dp[1]]; const [x, y] = armyGround(a); return [x + (a._ox || 0), y + (a._oy || 0)]; }   // AB1: та же точка, что у фигуры   // Z4: точка на земле + мягкое расталкивание (без сдвига по клеткам)
    if (r && r.t) { const [x, y, i] = routeAt(r, (a.rt || 0) + dayFrac(a)); a.head = routeHeading(r, i + 1); return [x, y - 4]; }
    const c = armyCell(a), q = a.pos && cellAt(a.pos[0], a.pos[1]) === c ? a.pos : cellXY(c), i = Math.max(0, G.armies.filter(x => !x.route && x.cell === c).indexOf(a));
    return [q[0] + i * 6, q[1] - 4 - i * 24];
  }
  const k = armyProv(a), i = Math.max(0, G.armies.filter(x => !x.leg && x.prov === k).indexOf(a));
  return [P[k][1] + i * 6, P[k][2] - 4 - i * 24];
}
// Z4: точка войска на земле в этот кадр (дробный день — по часам интерфейса)
function armyGround(a) {
  const r = a.route;
  if (r && r.t) { const [x, y, i] = routeAt(r, (a.rt || 0) + dayFrac(a)); a.head = routeHeading(r, i + 1); return [x, y]; }
  if (a.pos) return a.pos; return cellXY(armyCell(a));
}
function moveMarkers() {
  const box = $('armymk'); if (!box) return;
  if (NAV.ok) return;   // AB1: метки и линии — в armyFrame
  for (const el of box.children) { const a = G.armies.find(x => x.id === +el.dataset.army); if (!a || !a.route) continue; const [x, y] = armyXY(a); el.style.left = x + 'px'; el.style.top = y + 'px'; const d = el.querySelector('.dir'); if (d) d.style.transform = `rotate(${(a.head || 0).toFixed(3)}rad)`; }
  if (myArmies().some(x => x.route && x.id === UI.selArmy) || G.armies.some(x => x.route && x.owner === 'byz')) scheduleVector();   // линия маршрута — от текущей точки
}
function renderArmies() {
  const box = $('armymk'); if (!box || !G) return;
  box.innerHTML = G.armies.map(a => {
    const g = genOf(a), [x, y] = armyXY(a);
    const ic = !a.route && !a.leg && GRID.ok && armyCell(a) === cityCell(a.region);
    const num = (a.name.match(/\d+/) || [''])[0];
    return `<div class="ar ${ic ? 'incity' : ''} ${a.owner === 'byz' ? 'mine' : ''} ${UI.selArmy === a.id ? 'sela' : ''} ${a.route || a.leg ? 'moving' : ''}" data-army="${a.id}" title="${esc(a.name)}${g ? ' — ' + esc(g.name) : ''} · ${armyLabel(a)}" style="left:${x}px;top:${y}px"><div class="hit"></div><div class="num" style="background:${FACTIONS[a.owner].color}">${num ? num + ' · ' : ''}${armyLabel(a)}${a.siege ? ' ⚔' + a.siege : ''}</div></div>`;   // Z6: фигура — всадник на холсте armycv; здесь — область щелчка и табличка у ног
  }).join('');
}

// режимы карты: «Политическая» (цвета держав поверх местности) и «Местность» (горы, реки, моря без заливки)
function setMapMode(m) { if (m !== UI.mapMode) { UI.polFrom = polA(); UI.polT0 = performance.now(); } UI.mapMode = m; const b = $('zmode'); if (b) { b.classList.toggle('on', m === 'geo'); b.title = m === 'geo' ? 'Режим карты: местность (M — политическая)' : 'Режим карты: политическая (M — местность)'; } $('markers').classList.toggle('geo', m === 'geo'); PIX.vtKey = ''; VEC.cache = null; scheduleVector(); }

