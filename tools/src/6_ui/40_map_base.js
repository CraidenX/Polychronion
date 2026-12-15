/* --- подложка высокого разрешения: плитки hi/X_Y.jpg (512×512 карты в 1024×1024), грузятся только видимые --- */
// набор плиток: HI — обычная подложка, HIC — та же без гор и деревьев (вблизи под нарисованным рельефом)
function hiSet(dir, now) {
  const H = { idx: null, img: new Map(), use: 0, dir, has: new Set(), asked: false };
  H.load = () => { if (H.asked || HEADLESS || typeof fetch === 'undefined' || location.protocol === 'file:') return; H.asked = true;
    fetch(dir + '/index.json').then(r => r.ok ? r.json() : null).then(j => { if (j) { H.idx = j; H.has = new Set(j.tiles.map(t => t[0] + '_' + t[1])); scheduleVector(); } }).catch(() => { }); };
  if (now) H.load();
  return H;
}
const HI = hiSet(HIDIR, true), HIC = hiSet(HIDIR + 'c', false), HIP = hiSet(HIDIR + 'p', false);   // HIP — W3: подложка политического режима
function polBgImg() {   // W3: дальняя подложка политического режима (map_pol*.jpg); до загрузки — обычная
  if (!ISWC || HEADLESS) return null;
  if (!PIX.polImg) { const im = new Image(); im.onload = () => { (im.decode ? im.decode() : Promise.resolve()).catch(() => {}).then(() => { PIX.polOk = true; scheduleVector(); }); }; im.src = `map_pol${WCV}.jpg`; PIX.polImg = im; HIP.load(); }
  return PIX.polOk ? PIX.polImg : null;
}
function drawHiTiles(ctx, vx0, vy0, vx1, vy1, toS, H = HI) {
  const T = H.idx.T, tx0 = Math.floor(vx0 / T), ty0 = Math.floor(vy0 / T), tx1 = Math.floor((vx1 - 1) / T), ty1 = Math.floor((vy1 - 1) / T);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingQuality = 'high';
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    const key = tx + '_' + ty; if (!H.has.has(key)) continue;
    let e = H.img.get(key);
    if (!e) { const im = new Image(); e = { im, ok: false }; im.onload = () => { (im.decode ? im.decode() : Promise.resolve()).catch(() => {}).then(() => { e.ok = true; scheduleVector(); }); }; im.src = H.dir + '/' + key + '.jpg'; H.img.set(key, e); }   // распаковка — в фоне, не в кадре
    e.use = ++H.use;
    if (!e.ok) continue;
    const [a, b] = toS(tx * T, ty * T), [c, d] = toS(tx * T + e.im.naturalWidth / 2, ty * T + e.im.naturalHeight / 2);
    ctx.drawImage(e.im, a, b, c - a, d - b);
  }
  ctx.restore();
  if (H.img.size > 160) { const old = [...H.img.entries()].sort((p, q) => p[1].use - q[1].use).slice(0, H.img.size - 160); for (const [k] of old) H.img.delete(k); }   // все плитки обоих уровней держим распакованными: при движении подложка не мутнеет   // держим в памяти до 72 плиток (файлы всех плиток — в кэше браузера после предзагрузки)
}

// резкая фактура земли вблизи (mkdetail.py): «рельеф» текстур в родном разрешении (повтор — 70 px карты, как в плитках) поверх плитки
// режимом «мягкий свет», по маскам классов. Цвет, светотень и подошвы остаются из плитки — добавляется только чёткость
const GD = { st: 0, K: ['grass', 'steppe', 'maquis', 'sand'], img: {}, w: {}, c: null };
// детали всех текстур складываются в один серый слой — заранее, с запасом вокруг экрана (на кадре — один проход «мягкого света»);
// пересборка — когда меняется масштаб или экран выходит за запас, и только когда карта остановилась
function detailBuild(vx0, vy0, vx1, vy1, kz) {
  const M = MAPINFO, mx = (vx1 - vx0) * 0.2, my = (vy1 - vy0) * 0.2, X0 = vx0 - mx, Y0 = vy0 - my, X1 = vx1 + mx, Y1 = vy1 + my;
  const w = Math.ceil((X1 - X0) * kz), h = Math.ceil((Y1 - Y0) * kz);
  const C = (GD.c && GD.c.cv) || document.createElement('canvas'); if (C.width !== w || C.height !== h) { C.width = w; C.height = h; }
  const T = GD.tmp || (GD.tmp = document.createElement('canvas')); if (T.width !== w || T.height !== h) { T.width = w; T.height = h; }
  const c = C.getContext('2d'), t = T.getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.fillStyle = 'rgb(128,128,128)'; c.fillRect(0, 0, w, h);
  for (const k of GD.K) {
    if (!GD.pat) GD.pat = {}; if (!GD.pat[k]) { GD.pat[k] = t.createPattern(GD.img[k], 'repeat'); GD.pat[k].setTransform(new DOMMatrix().scale(70 / 1024)); }
    t.setTransform(1, 0, 0, 1, 0, 0); t.globalCompositeOperation = 'source-over'; t.clearRect(0, 0, w, h);
    t.setTransform(kz, 0, 0, kz, -X0 * kz, -Y0 * kz); t.fillStyle = GD.pat[k]; t.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
    t.globalCompositeOperation = 'destination-in'; t.imageSmoothingEnabled = true; const wi = GD.w[k], s = wi.width / M.W;
    const sx0 = Math.max(0, X0 * s - 1), sy0 = Math.max(0, Y0 * s - 1), sw = Math.min(wi.width - sx0, (X1 - X0) * s + 2), sh = Math.min(wi.height - sy0, (Y1 - Y0) * s + 2);
    if (sw > 0 && sh > 0) t.drawImage(wi, sx0, sy0, sw, sh, sx0 / s, sy0 / s, sw / s, sh / s);
    c.drawImage(T, 0, 0);
  }
  GD.c = { cv: C, X0, Y0, X1, Y1, kz };
}
function gdWorker() {   // K: слой резкой фактуры земли собирается в фоновом потоке (OffscreenCanvas) — без провалов при движении
  if (GD.wst === 2) return true; if (GD.wst) return false;
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined' || typeof DOMMatrix === 'undefined') { GD.wst = -1; return false; }
  GD.wst = 1;
  const src = function () {
    let IM = null, WI = null, K = null; const PAT = {};
    onmessage = e => { const d = e.data;
      if (d.t === 'init') { IM = d.img; WI = d.w; K = d.K; return; }
      const { X0, Y0, X1, Y1, kz, MW } = d, w = Math.ceil((X1 - X0) * kz), h = Math.ceil((Y1 - Y0) * kz);
      const C = new OffscreenCanvas(w, h), c = C.getContext('2d'), T = new OffscreenCanvas(w, h), t = T.getContext('2d');
      c.fillStyle = 'rgb(128,128,128)'; c.fillRect(0, 0, w, h);
      for (const k of K) {
        if (!PAT[k]) { PAT[k] = t.createPattern(IM[k], 'repeat'); PAT[k].setTransform(new DOMMatrix().scale(70 / 1024)); }
        t.setTransform(1, 0, 0, 1, 0, 0); t.globalCompositeOperation = 'source-over'; t.clearRect(0, 0, w, h);
        t.setTransform(kz, 0, 0, kz, -X0 * kz, -Y0 * kz); t.fillStyle = PAT[k]; t.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
        t.globalCompositeOperation = 'destination-in'; t.imageSmoothingEnabled = true; const wi = WI[k], s = wi.width / MW;
        const sx0 = Math.max(0, X0 * s - 1), sy0 = Math.max(0, Y0 * s - 1), sw = Math.min(wi.width - sx0, (X1 - X0) * s + 2), sh = Math.min(wi.height - sy0, (Y1 - Y0) * s + 2);
        if (sw > 0 && sh > 0) t.drawImage(wi, sx0, sy0, sw, sh, sx0 / s, sy0 / s, sw / s, sh / s);
        c.drawImage(T, 0, 0);
      }
      const bm = C.transferToImageBitmap(); postMessage({ bm, X0, Y0, X1, Y1, kz }, [bm]); };
  };
  try {
    const w = new Worker(URL.createObjectURL(new Blob(['(' + src.toString() + ')()'], { type: 'text/javascript' })));
    w.onmessage = e => { const d = e.data; GD.busy = 0; if (GD.old && GD.old.cv.close) GD.old.cv.close(); GD.old = GD.c; GD.ft = performance.now(); GD.c = { cv: d.bm, X0: d.X0, Y0: d.Y0, X1: d.X1, Y1: d.Y1, kz: d.kz }; scheduleVector(); };   // AG2: прежний слой уходит за 200 мс
    w.onerror = () => { GD.wst = -1; GD.busy = 0; };
    Promise.all(GD.K.flatMap(k => [createImageBitmap(GD.img[k]), createImageBitmap(GD.w[k])])).then(bms => {
      const img = {}, wi = {}; GD.K.forEach((k, i) => { img[k] = bms[i * 2]; wi[k] = bms[i * 2 + 1]; });
      w.postMessage({ t: 'init', img, w: wi, K: GD.K }, bms); GD.w2 = w; GD.wst = 2; scheduleVector();
    }).catch(() => { GD.wst = -1; });
  } catch (e) { GD.wst = -1; }
  return false;
}
function groundDetail(ctx, vx0, vy0, vx1, vy1, z, dpr, v) {
  const a = clamp((z * dpr - 4) / 4, 0, 1); if (a <= 0) return;
  if (!GD.st) gdLoad();
  if (GD.st !== 2) return;
  // слой собирается по ступеням масштаба (2^¼, ступень вверх — текстура не мельче экрана), между ступенями — растягивается:
  // пересборка (заливка узорами четырёх текстур) — самое дорогое при приближении, раньше шла на каждом новом масштабе
  const kz = dpr * z, kb = Math.pow(2, Math.ceil(Math.log2(kz) * 4 - 1e-6) / 4), c = GD.c, moving = performance.now() - (UI.lastMove || 0) < 160;
  const fits = c && Math.abs(c.kz - kb) < 1e-6 && vx0 >= c.X0 && vy0 >= c.Y0 && vx1 <= c.X1 && vy1 <= c.Y1;
  if (!fits) {   // в фоновом потоке — и во время движения (по одному заказу), иначе — сразу, если слоя ещё нет совсем
    if (gdWorker()) { if (!GD.busy) { GD.busy = 1; const M = MAPINFO, mx = (vx1 - vx0) * 0.4, my = (vy1 - vy0) * 0.4; GD.w2.postMessage({ t: 'build', X0: vx0 - mx, Y0: vy0 - my, X1: vx1 + mx, Y1: vy1 + my, kz: kb, MW: M.W }); } }
    else if (!moving || !c) detailBuild(vx0, vy0, vx1, vy1, kb); else { clearTimeout(GD.t); GD.t = setTimeout(scheduleVector, 180); } }
  const g = GD.c; if (!g) return;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'soft-light'; ctx.globalAlpha = a; ctx.imageSmoothingEnabled = true;
  const ft = GD.old ? (performance.now() - GD.ft) / 200 : 1, w8 = ft >= 1 ? 1 : ft * ft * (3 - 2 * ft);
  if (ft < 1) { const o = GD.old; ctx.globalAlpha = a * (1 - w8); ctx.drawImage(o.cv, dpr * v.x + o.X0 * kz, dpr * v.y + o.Y0 * kz, (o.X1 - o.X0) * kz, (o.Y1 - o.Y0) * kz); ctx.globalAlpha = a * w8; scheduleVector(); }
  else if (GD.old) { if (GD.old.cv.close) GD.old.cv.close(); GD.old = null; }
  ctx.drawImage(g.cv, dpr * v.x + g.X0 * kz, dpr * v.y + g.Y0 * kz, (g.X1 - g.X0) * kz, (g.Y1 - g.Y0) * kz);   // во время приближения — растянутый прежний слой
  ctx.restore();
}
/* --- векторные границы (borders.js): рисуются на холсте размером с экран, только видимая часть ---
   (раньше это был один огромный SVG — при сильном приближении браузер его не тянул) */
const VEC = { segs: null, key: '', cls: null, raf: 0 };
function vecInit() {
  if (typeof BORDERS === 'undefined' || VEC.segs) return;
  VEC.segs = BORDERS.map(b => {
    const n = (b.length - 2) / 2, pts = new Float32Array(n * 2); let x = 0, y = 0, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < n; i++) { x += b[2 + i * 2]; y += b[3 + i * 2]; const X = x / 2, Y = y / 2; pts[i * 2] = X; pts[i * 2 + 1] = Y; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; }
    return { a: b[0], b: b[1], pts, x0, y0, x1, y1 };
  });
}
function onBigRiver(g) {   // участок границы идёт вдоль большой реки (≥ 60 % точек ближе ~9 px к её линии)
  if (RIVS.st !== 2) return false; if (g.rv != null) return g.rv;
  if (!RIVS.bh) { const h = RIVS.bh = new Set(); for (const r of RIVS.lines) { if (!r.b) continue; const a = r.a; for (let i = 0; i + 3 < a.length; i += 2) { const L = Math.hypot(a[i + 2] - a[i], a[i + 3] - a[i + 1]), n = Math.max(1, Math.ceil(L / 2)); for (let t = 0; t <= n; t++) { const x = a[i] + (a[i + 2] - a[i]) * t / n, y = a[i + 1] + (a[i + 3] - a[i + 1]) * t / n; for (let dy = -9; dy <= 9; dy += 3) for (let dx = -9; dx <= 9; dx += 3) if (dx * dx + dy * dy <= 81) h.add(((y + dy) / 3 | 0) * 4096 + ((x + dx) / 3 | 0)); } } } }
  const q = g.pts, n = q.length / 2; let k = 0; for (let i = 0; i < n; i++) if (RIVS.bh.has((q[i * 2 + 1] / 3 | 0) * 4096 + (q[i * 2] / 3 | 0))) k++;
  return g.rv = n > 0 && k / n >= 0.6;
}
function coastLines() {   // Y7: берег (coast.json) без кусков в тумане за краем зоны
  if (VEC.coast || !VEC.coast0 || !PIX.outer) return VEC.coast || null; const far = zoneFar(), out = [];
  for (const g of VEC.coast0) cutRuns(g.pts, far, pts => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < pts.length; i += 2) { x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]); } out.push(Object.assign({}, g, { pts, x0, y0, x1, y1 })); });
  return VEC.coast = out;
}
// Y4: граница с «незакрашенной сушей» (-2): настоящий край зоны — рядом земля за краем (PIX.outer); иначе это пиксельная линия вдоль берега
function edgeIsZone(g) {
  if (g.ez != null) return g.ez; if (!PIX.outer) return true; const q = g.pts, W = PIX.w, H = PIX.h;
  for (let i = 0; i < q.length; i += 2) for (let dy = -3; dy <= 3; dy += 3) for (let dx = -3; dx <= 3; dx += 3) { const x = clamp(Math.round(q[i] + dx), 0, W - 1), y = clamp(Math.round(q[i + 1] + dy), 0, H - 1); if (PIX.outer[y * W + x]) return g.ez = true; }
  return g.ez = false;
}
function vecClassify() {
  const P = MAPINFO.provs, own = k => (G.prov && G.prov[k]) || (P[k][0] >= 0 ? R(ID_BY_IDX[P[k][0]]).owner : null);
  const key = (G.prov || []).join(',');
  if (key === VEC.key && VEC.cls) return; VEC.key = key;
  const c = [], p = [], r = [], s = [], e = [], sr = [], rr = [];   // sr, rr — по большой реке (политическая карта рисует и их)
  for (const g of VEC.segs) {
    const a = g.a, b = g.b;
    if (a === -1 || b === -1) { if (!(typeof TSP !== 'undefined' && TSP.models && TSP.models.some(md => g.x0 >= md.isthmus && g.x1 <= md.land[2] + 3 && g.y0 >= md.land[1] - 3 && g.y1 <= md.land[3] + 3))) c.push(g); continue; }   // берег под моделью (Афон) не обводим
    if (a < 0 || b < 0) { e.push(g); continue; }
    if (own(a) !== own(b)) { (onBigRiver(g) ? sr : s).push(g); } else if (P[a][0] !== P[b][0]) { (onBigRiver(g) ? rr : r).push(g); } else p.push(g);   // по большой реке границу держав и регионов обозначает сама река (линия по старой ступенчатой воде не рисуется)
  }
  VEC.cls = { c, p, r, s, e, sr, rr };
  VEC.cache = null;   // картинку границ пересоберём при следующей отрисовке
}
// готовая картинка всех границ (вполовину разрешения): ею карта рисуется, пока её двигают, и на отдалении
function vecCache() {
  if (VEC.cache || !VEC.cls) return VEC.cache;
  const M = MAPINFO, s = 0.5, cv = document.createElement('canvas');
  cv.width = Math.ceil(M.W * s); cv.height = Math.ceil(M.H * s);
  const ctx = cv.getContext('2d'); ctx.setTransform(s, 0, 0, s, 0, 0); ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
  const st = (list, color, px) => { ctx.beginPath(); for (const g of list) { const q = g.pts; ctx.moveTo(q[0], q[1]); for (let i = 2; i < q.length; i += 2) ctx.lineTo(q[i], q[i + 1]); } ctx.strokeStyle = color; ctx.lineWidth = px / s; ctx.stroke(); };
  const C = VEC.cls;
  st(coastLines() || C.c, 'rgba(14,22,38,1)', 1.2); if (UI.mapMode === 'pol') st(C.r.concat(C.rr || []), 'rgba(255,250,240,.35)', 0.8); else { st(C.p, 'rgba(255,255,255,.35)', 0.6); st(C.r, 'rgba(40,28,40,.75)', 0.9); }
  st(UI.mapMode === 'pol' ? C.e.filter(edgeIsZone) : C.e, 'rgba(18,12,18,.95)', 1.4); if (SBORDER[UI.sborder] && UI.mapMode !== 'pol') st(C.s, SBORDER[UI.sborder], 1.4);
  return VEC.cache = cv;
}
/* --- значки вблизи: горы и деревья акварельной подложки, нарисованные игрой заново (icons{WCV}.bin + trees.png, готовит mkwater.py) —
   те же места, формы и цвета, но резкие на любом масштабе и непрозрачные. Грузятся (~0,4–0,8 МБ) при первом сильном приближении --- */
const ICO = { st: 0 };
// ближний уровень рельефа (mkterrain_sprites.py): нарисованные горы, холмы, перевалы, уникальные горы — атлас terrain_atlas.webp и
// расстановка terrain_sprites.json; деревья — icons_t*.bin (без деревьев под уникальными горами и на непроходимых хребтах).
// Если файлов нет — прежние значки подложки (icons*.bin: векторные горы и деревья).
const TSP = { st: 0 };
function icoLoad() {
  if (ICO.st || !ISWC || HEADLESS || location.protocol === 'file:') return; ICO.st = 1;
  const img = src => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = src; });
  const bin = f => fetch(f).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); });
  const terrain = Promise.all([fetch('terrain_sprites.json').then(r => { if (!r.ok) throw 0; return r.json(); }), img('terrain_atlas.webp')]).then(([j, at]) => j.wf ? Promise.all([img(j.wf), j.wfm ? img(j.wfm).catch(() => null) : null]).then(([wf, wfm]) => ({ j, at, wf, wfm }), () => { j.landmarks = j.landmarks.filter(l => !l.wf); return { j, at }; }) : { j, at }).catch(() => null);   // AE: водопады — свой атлас
  terrain.then(t => Promise.all([t ? bin(`icons_t${WCV}.bin`).catch(() => bin(`icons${WCV}.bin`)) : bin(`icons${WCV}.bin`), img('trees.png'), t])).then(([buf, im, t]) => {
    const dv = new DataView(buf), nm = dv.getUint32(0, true), nt = dv.getUint32(4, true); let o = 8;
    const rgb = q => `rgb(${dv.getUint8(q)},${dv.getUint8(q + 1)},${dv.getUint8(q + 2)})`, CELL = 64, cw = Math.ceil(MAPINFO.W / CELL) + 1;
    const mg = new Map(), tg = new Map(), sg = new Map(), put = (g, x, y, v) => { const k = Math.floor(y / CELL) * cw + Math.floor(x / CELL); let a = g.get(k); if (!a) g.set(k, a = []); a.push(v); };
    for (let i = 0; i < nm; i++, o += 48) {
      const m = { x: dv.getUint16(o, true) / 8, y: dv.getUint16(o + 2, true) / 8, s: dv.getInt16(o + 4, true) / 100, wk: dv.getInt16(o + 6, true) / 1000, pk: dv.getInt16(o + 8, true) / 1000,
        vx: dv.getInt16(o + 10, true) / 1000, vm: dv.getInt16(o + 12, true) / 1000, vy: dv.getInt16(o + 14, true) / 1000, snow: dv.getUint8(o + 16), lt: rgb(o + 17), dk: rgb(o + 20), prof: [] };
      for (let j = 0; j < 25; j++) m.prof.push(dv.getUint8(o + 23 + j) / 200);
      put(mg, m.x, m.y, m);
    }
    const TTN = (t && t.j.treeTones && t.j.treeTones[WCV]) || '';   // тон земли у каждого дерева (mktone.py)
    for (let i = 0; i < nt; i++, o += 6) { const b = dv.getUint8(o + 5); put(tg, dv.getUint16(o, true) / 8, dv.getUint16(o + 2, true) / 8, { x: dv.getUint16(o, true) / 8, y: dv.getUint16(o + 2, true) / 8, r: dv.getUint8(o + 4) / 100, con: b & 1, idx: b >> 1, tone: TTN[i] != null ? parseInt(TTN[i], 16) : -1 }); }
    if (t) {
      const S = t.j.sets;
      const DK = t.j.dk || ''; t.j.items.forEach(([set, v, x, y, w, c, tone], i) => put(sg, x, y, { set, v, x, y, w, c, tone: (tone == null ? -1 : tone) + (+DK[i] || 0) * 16, r: S[set].r[v], an: S[set].anchor, kd: spriteKind(set) }));   // AA3: глубина в массиве — в старших битах тона (×16)
      for (const l of t.j.landmarks) if (!l.model) put(sg, l.x, l.y, Object.assign(l, { v: 0, r: S[l.set].r[0], an: S[l.set].anchor, lm: true, tone: l.tone == null ? -1 : l.tone }));
      Object.assign(TSP, { st: 2, wf: t.wf || null, wfm: t.wfm || null, atlas: t.at, sets: S, lms: t.j.landmarks, ischia: t.j.ischia, models: t.j.models || [], tones: t.j.tones || null });
      for (const md of TSP.models) { md.img = new Image(); md.img.onload = () => scheduleVector(); md.img.src = md.file; }
    }
    Object.assign(ICO, { st: 2, mg, tg, sg, CELL, cw, atlas: im, N: im.width / 10 });
    if (t) { pretintStart(t.j, true); const all = []; for (const a of sg.values()) for (const o of a) if (!o.lm) all.push(o); tchWorkerStart(t.at, t.j.sets, t.j.tones || null, all); }
    gdLoad();
    PIX.vtKey = ''; scheduleVector(); if (G && typeof renderMarkers === 'function') renderMarkers();
  }).catch(() => { ICO.st = 3; });
}
// нарисовать участок [X0..X1)×[Y0..Y1) на холст c в масштабе S: деревья, нарисованные горы и холмы — в одной очереди от дальних к ближним (по y)
function icoDraw(c, X0, Y0, X1, Y1, S) {
  const M = 150, q = [];
  const get = g => { if (!g) return; for (let cy = Math.floor((Y0 - 30) / ICO.CELL); cy <= Math.floor((Y1 + M) / ICO.CELL); cy++) for (let cx = Math.floor((X0 - M) / ICO.CELL); cx <= Math.floor((X1 + M) / ICO.CELL); cx++) { const a = g.get(cy * ICO.cw + cx); if (a) for (const v of a) q.push(v); } };
  get(ICO.tg); get(ICO.mg); get(ICO.sg);
  q.sort((p, r) => p.y - r.y);
  c.save(); c.setTransform(S, 0, 0, S, -X0 * S, -Y0 * S); c.lineJoin = 'round'; c.lineCap = 'round'; c.imageSmoothingQuality = 'high';
  const N = ICO.N, A = TSP.atlas;
  for (const m of q) {
    if (m.set) {   // нарисованный спрайт: ширина w (px карты), точка привязки — доля высоты от верха
      const r = m.r, w = m.w, h = w * r[3] / r[2];
      if (m.x + w / 2 < X0 || m.x - w / 2 > X1 || m.y - h * m.an > Y1 || m.y + h * (1 - m.an) < Y0) continue;
      c.drawImage(A, r[0], r[1], r[2], r[3], m.x - w / 2, m.y - h * m.an, w, h); continue;
    }
    if (m.r !== undefined && m.idx !== undefined) {   // дерево
      const r = m.r, px = Math.max(3, r * 4.2);
      c.globalAlpha = 0.1; c.fillStyle = '#2a2418'; c.beginPath(); c.ellipse(m.x + r * 0.8, m.y + r * 0.4, r * 1.1, r * 0.5, 0, 0, 2 * Math.PI); c.fill();   // тень вправо-вниз
      c.globalAlpha = 1; c.drawImage(ICO.atlas, m.idx * N, m.con * N, N, N, m.x - px / 2, m.y - px * 0.72, px, px); continue;
    }
    const wd = m.s * m.wk, P = m.prof, pts = []; let ip = 0;   // прежняя векторная гора (если нет атласа рельефа)
    for (let i = 0; i < 25; i++) { pts.push([m.x + (-1 + i / 12) * wd / 2, m.y - m.s * P[i]]); if (P[i] > P[ip]) ip = i; }
    for (let i = 23; i >= 1; i--) { const t = -1 + i / 12; pts.push([m.x + t * wd / 2, m.y + m.s * 0.07 * (1 - t * t)]); }
    const poly = (a, col) => { c.beginPath(); c.moveTo(a[0][0], a[0][1]); for (let i = 1; i < a.length; i++) c.lineTo(a[i][0], a[i][1]); c.closePath(); c.fillStyle = col; c.fill(); };
    poly(pts, m.dk);
    const vx = pts[ip][0] + m.vx * wd, vmid = [(pts[ip][0] + vx) / 2 + m.vm * wd, m.y - m.s * m.vy];
    poly(pts.slice(0, ip + 1).concat([vmid, [vx, m.y]]), m.lt);
    if (m.snow) { const cap = pts.filter(p => p[1] < m.y - m.s * 0.72); if (cap.length >= 2) { c.globalAlpha = 0.85; poly([cap[0]].concat(cap, [cap[cap.length - 1]]), '#f2f0eb'); c.globalAlpha = 1; } }
    c.beginPath(); c.moveTo(pts[1][0], pts[1][1]); for (let i = 2; i < 24; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.strokeStyle = 'rgba(70,48,32,.6)'; c.lineWidth = 0.9; c.stroke();
  }
  c.restore();
}
/* --- «Местность»: один вид на каждый уровень приближения. До GEO_T0 — только нарисованная подложка; с GEO_T1 — только спрайты рельефа и рощи
   на подложке без старых гор и деревьев; между ними — короткий переход: спрайты проявляются и чуть растут (0,9 → 1,0), подложка меняется одновременно --- */
const GEO_T0 = 2.6, GEO_T1 = 3.0;
function geoU(z) { const t = clamp((z - GEO_T0) / (GEO_T1 - GEO_T0), 0, 1); return t * t * (3 - 2 * t); }
const TL = { tmp: null };
// маска моря, размытая на ~2–3 px карты (sea.png — вполовину разрешения): мягкий край обрезки подножий у берега
function seaBlur() {
  if (TL.seab) return TL.seab; const m = WV.mask, c = document.createElement('canvas'); c.width = m.width; c.height = m.height;
  const x = c.getContext('2d'); x.filter = 'blur(1.2px)'; x.drawImage(m, 0, 0); return TL.seab = c;
}
/* --- Афон: модель полуострова Акти с ячейками монастырей (часть D). Состояние ячеек — G.athos (пусто, руины, обычный, крупный);
   Карея — всегда свой спрайт. Смена состояния — setAthosSlot (хук ATHOS.hook для будущих событий; игровой роли пока нет) --- */
const ATHOS = { order: ['chilandar', 'zograf', 'esphigmenou', 'panteleimon', 'karyes', 'vatopedi', 'iviron', 'lavra'],
  names: { chilandar: 'Хиландар', zograf: 'Зограф', esphigmenou: 'Эсфигмен', panteleimon: 'Пантелеймон', karyes: 'Карея', vatopedi: 'Ватопед', iviron: 'Ивирон', lavra: 'Великая Лавра' },
  start: { lavra: 'big', vatopedi: 'big', iviron: 'ord', chilandar: 'ord', zograf: 'ord', panteleimon: 'ord', esphigmenou: 'ord', karyes: 'ord' },
  hook(slot, state, prev) { /* сюда автор подключит последствия: slot — место, state — 'none' | 'ruin' | 'ord' | 'big' */ } };
function athosState() { if (!G) return ATHOS.start; if (!G.athos) G.athos = Object.assign({}, ATHOS.start); return G.athos; }
function setAthosSlot(slot, state) { const st = athosState(), prev = st[slot]; if (!(slot in ATHOS.names) || prev === state) return; st[slot] = state; ATHOS.hook(slot, state, prev); scheduleVector(); }
function modelsDraw(ctx, vx0, vy0, vx1, vy1, withModel = true) {
  if (TSP.st !== 2 || !TSP.models) return;
  for (const md of TSP.models) {
    const b = md.box; if (b[2] < vx0 || b[0] > vx1 || b[3] < vy0 || b[1] > vy1) continue;
    if (withModel && md.img && md.img.complete && md.img.naturalWidth) ctx.drawImage(md.img, b[0], b[1], b[2] - b[0], b[3] - b[1]);
    if (md.id !== 'athos') continue;
    const st = athosState(), S = TSP.sets, A = TSP.atlas, sl = Object.entries(md.slots).sort((p, q) => p[1][1] - q[1][1]);
    for (const [k, [x, y]] of sl) {
      const s = st[k]; if (!s || s === 'none') continue;
      const set = k === 'karyes' ? 'athos_karyes' : 'athos_monasteries'; if (!S[set]) continue;
      const v = k === 'karyes' ? 0 : { ruin: 0, ord: 3, big: 6 }[s] + [...k].reduce((a, c) => a + c.charCodeAt(0), 0) % 3;
      const r = S[set].r[v], w = k === 'karyes' ? md.w.karyes : md.w[s] || md.w.ord, h = w * r[3] / r[2];
      if (s === 'ruin') ctx.filter = 'brightness(0.72) saturate(0.75)';   // руины — темнее: на карте их видно
      ctx.drawImage(A, r[0], r[1], r[2], r[3], x - w / 2, y - h * md.anchor, w, h);
      if (s === 'ruin') ctx.filter = 'none';
    }
  }
}
/* --- политический режим (G6): не заливка, а тонировка — цвет державы с яркостью земли поверх всего (земля, горы, рощи), режимом «цвет»;
   сила k — от расстояния до границы державы: у границы ~0,75, в глубине ~0,3 (переход ~25 px экрана). Поле расстояний считается
   по маске держав в четверть разрешения — только при смене владельцев; слой тонировки — при смене масштаба (после остановки) --- */
function polA() {   // доля политического режима (плавное переключение за 0,3 с)
  return UI.mapMode === 'pol' ? 1 : 0;   // I4: без анимации
  const t = clamp((performance.now() - UI.polT0) / 300, 0, 1); if (t < 1) scheduleVector(); else UI.polT0 = null;
  return UI.polFrom + (to - UI.polFrom) * t * t * (3 - 2 * t);
}
// своя палитра: насыщенные цвета без серых, почти белых и почти чёрных; у соседей — разные тона
let POLCOL = null;
function POLC() {
  if (POLCOL) return POLCOL;
  const hsl = hex => { const n = parseInt(hex.slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    let h = 0; if (d) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l]; };
  const css = (h, s, l) => `hsl(${Math.round(h)},${Math.round(s * 100)}%,${Math.round(l * 100)}%)`;
  // соседство держав — по соседству их регионов на старте
  const nb = {}; for (const id in NEIGH) { const o = R(id) && R(id).owner; if (!o) continue; for (const n of NEIGH[id]) { const p = R(n.to) && R(n.to).owner; if (p && p !== o) { (nb[o] = nb[o] || new Set()).add(p); } } }
  const fs = Object.keys(FACTIONS).sort((a, b) => Object.values(G ? G.regions : {}).filter(r => r.owner === b).length - Object.values(G ? G.regions : {}).filter(r => r.owner === a).length);
  const hue = {}, out = {}, dh = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
  for (const f of ['byz', ...fs.filter(f => f !== 'byz')]) {
    if (f === 'free' || f === 'rebel' && false) continue;
    const [h0, s0, l0] = hsl(FACTIONS[f].color || '#808080'), grey = s0 < 0.3 || l0 < 0.14 || l0 > 0.86;
    const used = [...(nb[f] || [])].filter(o => o in hue).map(o => hue[o]);
    const score = h => used.length ? Math.min(...used.map(u => dh(h, u))) : 180;
    const earth = c => c > 32 && c < 190;   // жёлто-зелёные тона совпадают с травой и степью — тонировка ими не видна
    let h = h0;
    if (grey || earth(h0) || score(h0) < 34) { let best = h0, bs = -1; for (let k = 0; k < 72; k++) { const c = (k * 5 + (grey ? 0 : h0)) % 360; if (earth(c)) continue; const sc = score(c) - (grey ? 0 : dh(c, h0) * 0.15); if (sc > bs) { bs = sc; best = c; } } h = best; }
    hue[f] = h; out[f] = css(h, clamp(Math.max(s0, 0.62), 0.62, 0.85), clamp(l0, 0.4, 0.56));
  }
  out.byz = css(hsl(FACTIONS.byz.color)[0], 0.75, 0.42);
  return POLCOL = out;
}
const darkCol = c => c.replace(/hsl\((\d+),(\d+)%,(\d+)%\)/, (m, h, s, l) => `hsl(${h},${Math.min(95, +s + 10)}%,${Math.round(+l * 0.6)}%)`);   // затемнён на 40 %
function ownerAtMap(x, y) { if (!PIX.ids || !G) return null; const px = Math.floor(x / PIX.s), py = Math.floor(y / PIX.s); if (px < 0 || py < 0 || px >= PIX.w || py >= PIX.h) return null; const v = PIX.ids[py * PIX.w + px]; return v ? G.prov[v - 1] : null; }
const POLT = { sig: '', fidx: null, own: null, dist: null, cv: null, zk: 0 };
function polField() {   // владельцы в четверть разрешения и расстояние до границы державы (в px карты)
  const sig = (G.prov || []).join(','); if (sig === POLT.sig && POLT.own) return;
  POLT.sig = sig; POLT.cv = null;
  const S = 4, W = PIX.w, H = PIX.h, w = Math.ceil(W / S), h = Math.ceil(H / S), own = new Int16Array(w * h).fill(-1), fl = Object.keys(FACTIONS), fi = {}; fl.forEach((f, i) => fi[f] = i);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = PIX.ids[Math.min(H - 1, y * S + 2) * W + Math.min(W - 1, x * S + 2)]; if (v) { const o = G.prov[v - 1]; own[y * w + x] = o && o in fi ? fi[o] : -1; } }
  const INF = 1e9, d = new Float32Array(w * h).fill(INF);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, o = own[i]; if (o < 0) continue;
    if ((x > 0 && own[i - 1] !== o && own[i - 1] >= 0) || (x < w - 1 && own[i + 1] !== o && own[i + 1] >= 0) || (y > 0 && own[i - w] !== o && own[i - w] >= 0) || (y < h - 1 && own[i + w] !== o && own[i + w] >= 0)) d[i] = 0; }
  const D1 = 1, D2 = Math.SQRT2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; let m = d[i]; if (x > 0) m = Math.min(m, d[i - 1] + D1); if (y > 0) { m = Math.min(m, d[i - w] + D1); if (x > 0) m = Math.min(m, d[i - w - 1] + D2); if (x < w - 1) m = Math.min(m, d[i - w + 1] + D2); } d[i] = m; }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; let m = d[i]; if (x < w - 1) m = Math.min(m, d[i + 1] + D1); if (y < h - 1) { m = Math.min(m, d[i + w] + D1); if (x < w - 1) m = Math.min(m, d[i + w + 1] + D2); if (x > 0) m = Math.min(m, d[i + w - 1] + D2); } d[i] = m; }
  Object.assign(POLT, { S, w, h, own, dist: d, fl });
}
function polLayer(zk) {   // RGBA: цвет державы, альфа = сила тонировки (зависит от масштаба)
  const { w, h, own, dist, fl, S } = POLT, c = POLT.cv || document.createElement('canvas'); if (c.width !== w) { c.width = w; c.height = h; }
  const x = c.getContext('2d'), im = x.createImageData(w, h), d = im.data, PC = POLC(), rgb = {};
  const tmp = document.createElement('canvas').getContext('2d');
  const toRgb = f => { if (rgb[f]) return rgb[f]; tmp.fillStyle = PC[f] || '#888'; const m = tmp.fillStyle.match(/[0-9a-f]{2}/gi); return rgb[f] = m ? m.map(q => parseInt(q, 16)) : [128, 128, 128]; };
  for (let i = 0; i < w * h; i++) { const o = own[i]; if (o < 0) continue; const f = fl[o]; if (f === 'free' || !PC[f]) continue;
    const ds = dist[i] * S * zk, k = 0.38 + 0.42 * Math.exp(-ds / 12), c3 = toRgb(f), q = i * 4; d[q] = c3[0]; d[q + 1] = c3[1]; d[q + 2] = c3[2]; d[q + 3] = k * 255; }
  x.putImageData(im, 0, 0); POLT.cv = c; POLT.zk = zk;
}
function polOverlay(ctx, vx0, vy0, vx1, vy1, z, dpr, v) {
  const pa = polA(); if (pa <= 0 || !PIX.ids || !G || !G.prov) return;
  polField();
  const moving = performance.now() - (UI.lastMove || 0) < 160;
  if (!POLT.cv || (Math.abs(Math.log(POLT.zk / z)) > 0.08 && !moving)) polLayer(z);
  else if (Math.abs(Math.log(POLT.zk / z)) > 0.08) { clearTimeout(POLT.t); POLT.t = setTimeout(scheduleVector, 180); }
  const M = MAPINFO, c = POLT.cv, sx = c.width / M.W;
  if (!POLT.riv && PIX.mtn) {   // маска рек: русла не тонируются — вода остаётся водой
    const W = PIX.w, H = PIX.h, rc = document.createElement('canvas'); rc.width = W; rc.height = H; const rx = rc.getContext('2d'), im = rx.createImageData(W, H), d = im.data, mt = PIX.mtn;
    for (let i = 0; i < W * H; i++) if (mt[i] === 2) d[i * 4 + 3] = 255;
    rx.putImageData(im, 0, 0); POLT.riv = rc;
  }
  const X0 = Math.max(0, vx0), Y0 = Math.max(0, vy0), cw = ctx.canvas.width, ch = ctx.canvas.height;
  const sc = POLT.scr || (POLT.scr = document.createElement('canvas')); if (sc.width !== cw || sc.height !== ch) { sc.width = cw; sc.height = ch; }
  const s2 = sc.getContext('2d'); s2.setTransform(1, 0, 0, 1, 0, 0); s2.globalCompositeOperation = 'copy'; s2.imageSmoothingEnabled = true;
  s2.drawImage(c, X0 * sx, Y0 * sx, (vx1 - X0) * sx, (vy1 - Y0) * sx, dpr * (v.x + X0 * z), dpr * (v.y + Y0 * z), (vx1 - X0) * z * dpr, (vy1 - Y0) * z * dpr);
  if (POLT.riv) { const r = POLT.riv, k = r.width / M.W; s2.globalCompositeOperation = 'destination-out'; s2.drawImage(r, X0 * k, Y0 * k, (vx1 - X0) * k, (vy1 - Y0) * k, dpr * (v.x + X0 * z), dpr * (v.y + Y0 * z), (vx1 - X0) * z * dpr, (vy1 - Y0) * z * dpr); }
  s2.globalCompositeOperation = 'source-over';
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'color'; ctx.globalAlpha = pa; ctx.drawImage(sc, 0, 0); ctx.restore();
}
// границы держав в политическом режиме: с каждой стороны — линия в цвете своей державы (затемнённом), ничейные — пунктир
function polBorders(ctx, z, vx0, vy0, vx1, vy1, pa) {   // W3: граница держав — тёмная линия 2,5 px (при 4×) и внутренняя полоса 6 px цвета державы (α 0,4); ничейные — пунктир
  const C = VEC.cls; if (!C || !G || !G.prov) return; const band = new Map(), line = new Path2D(), dash = new Path2D();
  const zs = clamp(Math.sqrt(z / 4), 0.5, 1.25), bw = 6 * zs, lw = 2.5 * zs;   // px экрана: при 4× — 6 и 2,5; при 1× — 3 и 1,25
  const side = g => { if (g.side != null) return g.side; const q = g.pts, n = q.length / 2, i = Math.max(0, Math.floor(n / 2) - 1); const dx = q[i * 2 + 2] - q[i * 2], dy = q[i * 2 + 3] - q[i * 2 + 1], L = Math.hypot(dx, dy) || 1, mx = (q[i * 2] + q[i * 2 + 2]) / 2, my = (q[i * 2 + 1] + q[i * 2 + 3]) / 2, nx = -dy / L * 2.5, ny = dx / L * 2.5;
    const pv = (x, y) => { const px = Math.floor(x / PIX.s), py = Math.floor(y / PIX.s); return PIX.ids[py * PIX.w + px] - 1; }; return g.side = pv(mx + nx, my + ny) === g.a ? 1 : pv(mx - nx, my - ny) === g.a ? -1 : 1; };
  const offLine = (path, q, sg, off) => { const n = q.length / 2; for (let i = 0; i < n; i++) { const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1), dx = q[i1 * 2] - q[i0 * 2], dy = q[i1 * 2 + 1] - q[i0 * 2 + 1], L = Math.hypot(dx, dy) || 1, x = q[i * 2] - dy / L * off * sg, y = q[i * 2 + 1] + dx / L * off * sg; if (i) path.lineTo(x, y); else path.moveTo(x, y); } };
  const get = (m, k) => { let p = m.get(k); if (!p) m.set(k, p = new Path2D()); return p; };
  for (const g of C.s.concat(C.sr || [])) {
    if (g.x1 < vx0 || g.x0 > vx1 || g.y1 < vy0 || g.y0 > vy1) continue;
    const oa = G.prov[g.a], ob = G.prov[g.b], q = g.pts;
    if (oa === 'free' || ob === 'free' || !oa || !ob) { dash.moveTo(q[0], q[1]); for (let i = 2; i < q.length; i += 2) dash.lineTo(q[i], q[i + 1]); }
    else { line.moveTo(q[0], q[1]); for (let i = 2; i < q.length; i += 2) line.lineTo(q[i], q[i + 1]); }
    const sg = side(g);
    for (const [o, s2] of [[oa, sg], [ob, -sg]]) { if (!o || o === 'free' || !FACTIONS[o]) continue; offLine(get(band, o), q, s2, (bw / 2 + lw / 2) / z); }
  }
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
  ctx.globalAlpha = 0.4 * pa; ctx.lineWidth = bw / z; for (const [o, p] of band) { ctx.strokeStyle = FACTIONS[o].color || '#888'; ctx.stroke(p); }
  ctx.globalAlpha = pa; ctx.strokeStyle = 'rgba(30,22,26,0.9)'; ctx.lineWidth = lw / z; ctx.stroke(line);
  ctx.setLineDash([4 / z, 3 / z]); ctx.strokeStyle = 'rgba(40,30,25,.85)'; ctx.lineWidth = Math.max(1.3, lw * 0.6) / z; ctx.stroke(dash); ctx.setLineDash([]);
  ctx.restore(); wfGap(ctx);
}
// AD6: берег и границы — тем же стилем, что и раньше вживую; рисуются только в готовый слой (viewLayer)
function borStrokes(ctx, z, vx0, vy0, vx1, vy1) {
    const M = MAPINFO;
    const far = z * M.W / 4000 < 0.55;
    const stroke = (list, color, px) => {
      ctx.beginPath();
      for (const g of list) {
        if (g.x1 < vx0 || g.x0 > vx1 || g.y1 < vy0 || g.y0 > vy1) continue;
        const q = g.pts; ctx.moveTo(q[0], q[1]); for (let i = 2; i < q.length; i += 2) ctx.lineTo(q[i], q[i + 1]);
      }
      ctx.strokeStyle = color; ctx.lineWidth = px / z; ctx.stroke();
    };
    const C = VEC.cls, pa = polA();
    const CO = coastLines() || C.c;   // берег — по видимому контуру суши (coast.json), до загрузки — по политической карте
    if (pa > 0.5) stroke(CO, 'rgba(18,52,82,0.85)', 1);   // Y4: политическая — берег и озёра 1 px, тёмный тон воды (жирная тёмная — только граница держав)
    else { stroke(CO, 'rgba(150,170,190,.28)', 3.2); stroke(CO, 'rgba(30,40,45,0.65)', 2.0); }   // P4: береговая линия поверх объектов (#1e282d, 65 %, 2 px)
    if (pa > 0.5) { stroke(C.r.concat(C.rr || []), 'rgba(255,250,240,.35)', 1); }   // W3: политическая — границы провинций 1 px, светлые, 35 %; земли — без границ
    else {
      if (!far) { ctx.globalAlpha = 0.3 + 0.7 * clamp((z - 0.8) / 0.5, 0, 1); stroke(C.p, 'rgba(255,255,255,.42)', 0.8); ctx.globalAlpha = 1; }   // Л3: границы земель — в полную силу с уровня провинций
      stroke(C.r, 'rgba(40,28,40,.75)', 1.4);
    }
    stroke(pa > 0.5 ? C.e.filter(edgeIsZone) : C.e, 'rgba(18,12,18,.95)', 2.2);   // Y4: в политической береговые куски -2 не рисуем (берег — тонкой линией)
    if (pa < 1 && SBORDER[UI.sborder]) { ctx.globalAlpha = 1 - pa; stroke(C.s, SBORDER[UI.sborder], 2.6); ctx.globalAlpha = 1; }
   // политическая: граница — линия в цвете каждой державы (затемнённом), без чёрного контура
    // U4: перевал — сторожевая башня у дороги (passTowersDraw), пунктир и щит убраны (сведения — в подсказке)
    wfGap(ctx);
}
// AF2: граница, идущая по реке через водопад, — с разрывом по маске воды (струя ∪ ручей, канал A атласа масок; раскладка — как у атласа водопадов)
function wfGap(x) {
  if (TSP.st !== 2 || !TSP.wfm) return; x.save(); x.globalCompositeOperation = 'destination-out'; x.globalAlpha = 1;
  for (const m of TSP.lms) { if (!m.wf || !m.r) continue; const r = m.r, w = m.w, h = w * r[3] / r[2]; x.drawImage(TSP.wfm, r[0], r[1], r[2], r[3], m.x - w / 2, m.y - h * m.an, w, h); }
  x.restore();
}
// AD5: границы держав — готовый слой на вид с запасом ¼ экрана с каждой стороны. Сотни широких полупрозрачных контуров
// строятся заново только при выходе за запас, смене владельцев или масштаба (во время приближения — растянутый старый слой)
const POLB = {}, BORL = {};
// готовый слой поверх карты: на вид с запасом ¼ экрана с каждой стороны или, если вся карта в этом масштабе не больше 4096 px, — на всю карту.
// Пересборка — при выходе за запас, смене подписи (владельцы, режим) или масштаба; во время приближения — растянутый старый слой, точный — после остановки
function viewLayer(c, sig, ctx, z, dpr, v, vx0, vy0, vx1, vy1, draw) {
  const M = MAPINFO, moving = performance.now() - (UI.lastMove || 0) < 140;
  const inside = c.cv && vx0 >= c.X0 && vy0 >= c.Y0 && vx1 <= c.X1 && vy1 <= c.Y1 && c.sig === sig && c.dpr === dpr;
  const zOk = c.z === z || (moving && z / c.z > 0.7 && z / c.z < 1.4);
  if (!(inside && zOk)) {
    let X0, Y0, X1, Y1;
    if (M.W * z * dpr <= 4096 && M.H * z * dpr <= 4096) { X0 = 0; Y0 = 0; X1 = M.W; Y1 = M.H; }
    else { const mx = (vx1 - vx0) * 0.25, my = (vy1 - vy0) * 0.25; X0 = vx0 - mx; Y0 = vy0 - my; X1 = vx1 + mx; Y1 = vy1 + my; }
    const w = Math.ceil((X1 - X0) * z * dpr), h = Math.ceil((Y1 - Y0) * z * dpr);
    if (c.cv && c.z !== z && c.sig === sig) { const o = c.cv; c.cv = c.spare || document.createElement('canvas'); c.spare = null; c.old = { cv: o, X0: c.X0, Y0: c.Y0, z: c.z }; c.ft = performance.now(); }   // AG2: смена масштаба — новый слой проявляется поверх растянутого старого за 200 мс
    else if (c.old) { c.spare = c.old.cv; c.old = null; }
    const cv = c.cv || (c.cv = document.createElement('canvas')); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const x = cv.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); x.setTransform(dpr * z, 0, 0, dpr * z, -X0 * z * dpr, -Y0 * z * dpr);
    x.lineJoin = 'round'; x.lineCap = 'butt'; x.globalAlpha = 1;
    draw(x, z, X0, Y0, X1, Y1); Object.assign(c, { X0, Y0, X1, Y1, z, sig, dpr }); c.nb = (c.nb || 0) + 1;
  } else if (c.z !== z) clearTimeout(c.t), c.t = setTimeout(scheduleVector, 160);   // после остановки — пересобрать в точном масштабе
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  const k = z * dpr, ft = c.old ? (performance.now() - c.ft) / 200 : 1;
  if (ft < 1) { const w8 = ft * ft * (3 - 2 * ft), o = c.old; ctx.globalAlpha = 1 - w8; ctx.drawImage(o.cv, Math.round(dpr * v.x + o.X0 * k), Math.round(dpr * v.y + o.Y0 * k), o.cv.width * z / o.z, o.cv.height * z / o.z); ctx.globalAlpha = w8; scheduleVector(); }
  else if (c.old) { c.spare = c.old.cv; c.old = null; }
  ctx.drawImage(c.cv, Math.round(dpr * v.x + c.X0 * k), Math.round(dpr * v.y + c.Y0 * k), c.cv.width * z / c.z, c.cv.height * z / c.z);
  ctx.restore();
}
function polBordersC(ctx, z, dpr, v, vx0, vy0, vx1, vy1) { viewLayer(POLB, (POLF.sig || (G.prov || []).join(',')) + (TSP.wfm ? '|w' : ''), ctx, z, dpr, v, vx0, vy0, vx1, vy1, (x, z, X0, Y0, X1, Y1) => polBorders(x, z, X0, Y0, X1, Y1, 1)); }
// Y5: политическая — горы без белого: светотень в тоне заливки (серая копия ×0,8, умножение, 50 %)
function polModels(ctx, vx0, vy0, vx1, vy1, z, dpr, v) {   // Y5: модель Афона в политической — под заливкой (закрашена, как земля), горы — светотенью поверх
  const u = geoU(z); if (u <= 0 || ICO.st !== 2 || TSP.st !== 2) return; const k = dpr * z;
  ctx.save(); ctx.setTransform(k, 0, 0, k, dpr * v.x, dpr * v.y); ctx.globalAlpha = Math.min(1, u * 8); modelsDraw(ctx, vx0, vy0, vx1, vy1); ctx.restore();
}
// AD2: светотень гор в политической — готовые «серые» пиксели вместо фильтра grayscale/brightness и режима multiply при каждом кадре.
// Умножение на серое g с прозрачностью a ≡ обычное наложение чёрного с прозрачностью a·(1 − g): g = яркость × 0,8, a = альфа спрайта × 0,5
function shadePx(d) { for (let o = 0; o < d.length; o += 4) { const a = d[o + 3]; if (!a) continue; const g = (d[o] * 0.2126 + d[o + 1] * 0.7152 + d[o + 2] * 0.0722) / 255 * 0.8; d[o] = d[o + 1] = d[o + 2] = 0; d[o + 3] = a * (1 - g) * 0.5; } }
const SHC = new WeakMap();
function shadedOf(src) { let c = SHC.get(src); if (c) return c; c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const x = c.getContext('2d'); x.drawImage(src, 0, 0); const im = x.getImageData(0, 0, c.width, c.height); shadePx(im.data); x.putImageData(im, 0, 0); SHC.set(src, c); return c; }
const FSH = 0.5;   // AD2: ступень «политическая, светотень» (kd ≤ 0,5 ≡ kd 0), куски — уже серые
const polDark = hex => { const n = parseInt(hex.slice(1), 16); return `rgb(${(n >> 16 & 255) * 0.75 | 0},${(n >> 8 & 255) * 0.75 | 0},${(n & 255) * 0.75 | 0})`; };   // цвет державы ×0,75
// I4: заливка цветом державы (точный цвет из states.md / FACTIONS), альфа 0,35, обычное смешивание поверх итоговой картинки.
// В каждом пикселе — ровно одна держава (цвета соседей не смешиваются): издали — готовая картинка в разрешении карты,
// вблизи — слой в разрешении экрана, граница между державами — по сглаженной (а не ступенчатой) линии; собирается, когда карта остановилась
const POLF = { sig: '', full: null, ow: null, cols: null, c: null };
function polFillPrep() {   // владельцы в половинном разрешении карты держав (текстуры слоя — 4× меньше памяти видеокарты: не «слетают» при движении)
  const sig = G.prov.join(',') + (WV.md ? '|m' : ''); if (sig === POLF.sig && POLF.ow) return;
  POLF.sig = sig; POLF.c = null;
  const W0 = PIX.w, ids = PIX.ids, W = Math.ceil(PIX.w / 2), H = Math.ceil(PIX.h / 2), fl = Object.keys(FACTIONS), fi = {}; fl.forEach((f, i) => fi[f] = i);
  const cols = fl.map(f => { const n = parseInt((FACTIONS[f].color || '#808080').slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; });
  const ow = new Int16Array(W * H).fill(-1), any = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = ids[Math.min(PIX.h - 1, y * 2 + 1) * W0 + Math.min(W0 - 1, x * 2 + 1)]; if (v) { any[y * W + x] = 1; const o = G.prov[v - 1]; if (o && o !== 'free' && o in fi) ow[y * W + x] = fi[o]; } }
  const o2 = ow.slice();   // заливка до кромки берега: соседний владелец заходит на 1 px (≈ 2 px карты) в море и пустые пиксели
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (ow[i] >= 0 || any[i] || !WV.md || WV.md[Math.min(WV.mh - 1, y) * WV.mw + Math.min(WV.mw - 1, x)] >= 254) continue; const n = ow[i - 1] >= 0 ? ow[i - 1] : ow[i + 1] >= 0 ? ow[i + 1] : ow[i - W] >= 0 ? ow[i - W] : ow[i + W]; if (n >= 0) o2[i] = n; }
  Object.assign(POLF, { ow: o2, any, cols, W, H });
}
function polFillBuild(vx0, vy0, vx1, vy1, kb) {
  const mx = (vx1 - vx0) * 0.15, my = (vy1 - vy0) * 0.15, X0 = vx0 - mx, Y0 = vy0 - my, X1 = vx1 + mx, Y1 = vy1 + my;
  const w = Math.ceil((X1 - X0) * kb), h = Math.ceil((Y1 - Y0) * kb), W = PIX.w, H = PIX.h, s = PIX.s, ow = POLF.ow, cols = POLF.cols;
  const cv = (POLF.c && POLF.c.cv) || document.createElement('canvas'); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const x = cv.getContext('2d'), im = x.createImageData(w, h), d = im.data;
  for (let oy = 0; oy < h; oy++) {
    const fy = (Y0 + (oy + 0.5) / kb) / s - 0.5, y0 = Math.max(0, Math.min(H - 2, Math.floor(fy))), ay = Math.max(0, Math.min(1, fy - y0));
    for (let ox = 0; ox < w; ox++) {
      const fx = (X0 + (ox + 0.5) / kb) / s - 0.5, x0 = Math.max(0, Math.min(W - 2, Math.floor(fx))), ax = Math.max(0, Math.min(1, fx - x0)), i = y0 * W + x0;
      const a = ow[i], b = ow[i + 1], c = ow[i + W], e = ow[i + W + 1];
      let o = a;
      if (!(a === b && a === c && a === e)) {   // смешанная клетка 2×2: побеждает держава с наибольшим билинейным весом — граница плавная, без смешения цветов
        const wa = (1 - ax) * (1 - ay), wb = ax * (1 - ay), wc = (1 - ax) * ay, we = ax * ay;
        let best = -1, bw = -1; for (const k of [a, b, c, e]) { const t = (a === k ? wa : 0) + (b === k ? wb : 0) + (c === k ? wc : 0) + (e === k ? we : 0); if (t > bw) { bw = t; best = k; } }
        o = best;
      }
      if (o < 0) continue; const q = (oy * w + ox) * 4, cc = cols[o]; d[q] = cc[0]; d[q + 1] = cc[1]; d[q + 2] = cc[2]; d[q + 3] = 255;
    }
  }
  x.putImageData(im, 0, 0); POLF.c = { cv, X0, Y0, X1, Y1, kb, sig: POLF.sig };
}
// K1: политический слой — три готовые текстуры на всю карту (разрешение карты держав, мягкие края), не пересчитываются при приближении:
// обесцвечивание (режим «насыщенность», 65 %), высветление («экран» серым 0,25 = 0,25 + 0,75 × серое), цвет державы 0,5 + полоса у границ +0,25
function polTex() {
  polFillPrep(); if (POLF.tx && POLF.tx.sig === POLF.sig) return POLF.tx;
  const W = POLF.W, H = POLF.H, ow = POLF.ow, cols = POLF.cols, N = W * H, any = POLF.any;
  const bd = new Float32Array(N).fill(1e9);   // расстояние до границы с другой державой (или ничейной землёй), px карты держав
  const other = (i, j) => ow[j] !== ow[i] && (ow[j] >= 0 || any[j]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (ow[i] < 0) continue;
    if ((x > 0 && other(i, i - 1)) || (x < W - 1 && other(i, i + 1)) || (y > 0 && other(i, i - W)) || (y < H - 1 && other(i, i + W))) bd[i] = 0; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; let m = bd[i]; if (x > 0) m = Math.min(m, bd[i - 1] + 1); if (y > 0) m = Math.min(m, bd[i - W] + 1); bd[i] = m; }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; let m = bd[i]; if (x < W - 1) m = Math.min(m, bd[i + 1] + 1); if (y < H - 1) m = Math.min(m, bd[i + W] + 1); bd[i] = m; }
  const mk = (fill) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), im = x.createImageData(W, H), d = im.data;
    for (let i = 0; i < N; i++) { const o = ow[i]; if (o < 0) continue; fill(d, i * 4, o, i); } x.putImageData(im, 0, 0);
    const s2 = document.createElement('canvas'); s2.width = W; s2.height = H; const y2 = s2.getContext('2d'); if ('filter' in y2) y2.filter = 'blur(0.45px)'; y2.drawImage(c, 0, 0); return s2; };
  const BW = 2 / PIX.s;   // полоса у границ: ≈ 4 px карты (2 px текстуры половинного разрешения)
  const tx = { sig: POLF.sig,
    // AD2: один слой обычного наложения вместо трёх («насыщенность» 0,65 → «экран» 0,19 → цвет 0,46): итог прежней тройки
    // 0,10 + 0,44·земля + 0,46·цвет ≈ 0,4·земля + 0,6·(0,17 + 0,77·цвет). Отличие: земля под заливкой не обесцвечивается (оттенок рельефа чуть виднее)
    // AD2: маска рек вшита при сборке: доля речных пикселей карты провинций в клетке 2×2 убирает заливку (реки остаются видны и под цветом державы)
    col: mk((d, q, o, i) => { const c = cols[o]; d[q] = Math.min(255, 43 + 0.772 * c[0]); d[q + 1] = Math.min(255, 43 + 0.772 * c[1]); d[q + 2] = Math.min(255, 43 + 0.772 * c[2]);
      let rv = 0; const mt = PIX.mtn; if (mt) { const x = i % W, y = (i / W) | 0, W0 = PIX.w, H0 = PIX.h; for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const xx = Math.min(W0 - 1, x * 2 + dx), yy = Math.min(H0 - 1, y * 2 + dy); if (mt[yy * W0 + xx] === 2) rv++; } }
      d[q + 3] = 153 * (1 - rv / 4); }) };
  if (typeof createImageBitmap === 'function') createImageBitmap(tx.col).then(bm => { if (POLF.tx === tx) { tx.col = bm; scheduleVector(); } }).catch(() => {});   // AD6: готовая текстура в видеопамяти
  return POLF.tx = tx;
}
function polFill(ctx, vx0, vy0, vx1, vy1, z, dpr, v) {
  if (!PIX.ids || !G || !G.prov) return; const t = polTex(), M = MAPINFO, kz = dpr * z, s = t.col.width / M.W;
  const X0 = Math.max(0, vx0), Y0 = Math.max(0, vy0), X1 = Math.min(M.W, vx1), Y1 = Math.min(M.H, vy1); if (X1 <= X0 || Y1 <= Y0) return;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'low';   // текстуры и так мягкие: качественная фильтрация тут — главная цена кадра
  const put = (c, op) => { ctx.globalCompositeOperation = op; ctx.drawImage(c, X0 * s, Y0 * s, (X1 - X0) * s, (Y1 - Y0) * s, dpr * v.x + X0 * kz, dpr * v.y + Y0 * kz, (X1 - X0) * kz, (Y1 - Y0) * kz); };
  put(t.col, 'source-over');
  ctx.restore();
}
