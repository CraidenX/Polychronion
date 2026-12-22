/* --- облака: отдельный холст поверх карты, медленно плывут по ветру (карта при этом не перерисовывается) --- */
const CL = { on: true, sprites: [], list: [], last: 0 };
try { CL.on = localStorage.getItem('poly_clouds') !== 'off'; } catch (e) { }
// атлас готовых облаков (mkclouds.py): облако на карте = 2–4 заготовки атласа разного размера («конструктор»)
const CA = { img: null, sh: null, meta: null };
if (!HEADLESS && typeof fetch !== 'undefined' && location.protocol !== 'file:') fetch('clouds.json').then(r => r.ok ? r.json() : null).then(m => {
  if (!m) return; const im = new Image(); im.onload = () => {
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d');   // тень: тот же атлас, тёмный и размытый
    x.filter = 'blur(6px)'; x.drawImage(im, 0, 0); x.filter = 'none'; x.globalCompositeOperation = 'source-in'; x.fillStyle = 'rgb(18,22,38)'; x.fillRect(0, 0, c.width, c.height);
    CA.img = im; CA.sh = c; CA.meta = m;
  }; im.src = 'clouds.png';
}).catch(() => { });
// облака идут вокруг того места, куда смотрит игрок: «область облаков» = видимая часть карты с запасом;
// облако, ушедшее за неё по ветру, снова рождается с наветренной (западной) стороны и плавно проявляется
const WIND = [12, 1.2];   // px карты в секунду
let CSEED = 7; const crnd = () => (CSEED = (CSEED * 16807) % 2147483647) / 2147483647;
// небо одно на всю карту: у каждого облака своя дорожка (через 50 px высоты), скорость и фаза;
// положение зависит только от «часов неба» — экран лишь показывает свой кусок, ничего не пересоздаётся
const LANE = 50, SKY = { list: null, t: 0 };
function skyInit() {
  if (SKY.list || !CA.meta || !MAPINFO) return;
  let s = 1261; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const M = MAPINFO, n = CA.meta.n, lanes = Math.ceil(M.H / LANE), count = Math.round(M.W * M.H / (430 * 430));
  SKY.period = M.W + 1400; SKY.list = [];
  for (let i = 0; i < count; i++) {
    const parts = [], k = 2 + Math.floor(r() * 3), sz = 150 + r() * 130;
    for (let j = 0; j < k; j++) parts.push({ s: Math.floor(r() * n), dx: j ? (r() - 0.5) * sz * 1.2 : 0, dy: j ? (r() - 0.5) * sz * 0.45 : 0, w: sz * (j ? 0.45 + r() * 0.5 : 1), fl: r() < 0.5, fv: r() < 0.3 });
    parts.sort((p, q) => p.dy - q.dy);
    SKY.list.push({ parts, w: sz * 1.9, v: 0.6 + r() * 0.7, lane: (Math.floor(r() * lanes) + 0.5) * LANE + (r() - 0.5) * 20, ph: r() * SKY.period, wob: r() * 6.28 });
  }
}
// AD3: слой, нарисованный при виде dv, сдвигается и масштабируется вслед за картой (CSS) до следующей перерисовки
function layerShift(cv, dv) { if (!cv || !dv) return; const v = UI.view, k = v.z / dv.z; cv.style.transformOrigin = '0 0'; cv.style.transform = `translate(${v.x - dv.x * k}px,${v.y - dv.y * k}px) scale(${k})`; }
function layerReset(cv) { if (cv && cv.style.transform) cv.style.transform = ''; }
function cloudFrame(now) {
  requestAnimationFrame(cloudFrame);
  const t0_ = performance.now(); try { cloudFrame0(now); } finally { const d_ = performance.now() - t0_; if (d_ > 0.05) perfLay('облака', d_); }
}
function cloudFrame0(now) {
  const cv = $('cloudcv'); if (!cv) return;
  const show = CL.on && G && UI.tab === 'map' && !$('app').classList.contains('hidden') && !document.hidden;
  if (!show) { if (cv.width) { cv.width = 0; } CL.last = now; return; }
  if (!CA.img) return;
  if (now - CL.last < 33) { const vk = UI.view.x + ',' + UI.view.y + ',' + UI.view.z; if (vk !== CL.vk) { CL.vk = vk; layerShift(cv, CL.dv); } return; }   // AD3: 30 раз/с; между ними — сдвиг вместе с картой
  CL.vk = UI.view.x + ',' + UI.view.y + ',' + UI.view.z; CL.dv = { x: UI.view.x, y: UI.view.y, z: UI.view.z }; layerReset(cv);
  const dt = Math.min(0.2, (now - CL.last) / 1000); CL.last = now;
  skyInit(); SKY.t += dt;
  const wrap = $('mapwrap'), dpr = Math.min(2, window.devicePixelRatio || 1), Wd = wrap.clientWidth, Hd = wrap.clientHeight;
  if (cv.width !== Math.round(Wd * dpr) || cv.height !== Math.round(Hd * dpr)) { cv.width = Math.round(Wd * dpr); cv.height = Math.round(Hd * dpr); cv.style.width = Wd + 'px'; cv.style.height = Hd + 'px'; }
  const x = cv.getContext('2d'), v = UI.view, z = v.z, M = MAPINFO;
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cv.width, cv.height);
  const zs = z * M.W / 5298, fade = clamp(1.12 - zs * 0.42, 0.08, 1), shf = clamp(1.1 - zs * 0.3, 0.25, 1);
  const vx0 = -v.x / z, vy0 = -v.y / z, vx1 = vx0 + Wd / z, vy1 = vy0 + Hd / z;
  for (const c of SKY.list) { c.x = (c.ph + WIND[0] * c.v * SKY.t) % SKY.period - 700; c.y = c.lane + Math.sin(SKY.t * 0.02 * c.v + c.wob) * 30; }
  CL.list = SKY.list;
  const m = CA.meta, sw = m.w, shh = m.h;
  // параллакс: облака выше земли — при сдвиге карты смещаются чуть сильнее своих теней
  const cxs = Wd / 2, cys = Hd / 2, PAR = 1.1;
  for (const c of CL.list) {
    const born = 1;
    if (c.x + c.w + 120 < vx0 - 200 || c.x - c.w - 120 > vx1 + 200 || c.y + c.w + 160 < vy0 - 200 || c.y - c.w > vy1 + 200) continue;
    for (const pass of [0, 1]) {
      if (pass) x.setTransform(dpr * z * PAR, 0, 0, dpr * z * PAR, dpr * (cxs + (v.x - cxs) * PAR), dpr * (cys + (v.y - cys) * PAR));
      else x.setTransform(dpr * z, 0, 0, dpr * z, dpr * v.x, dpr * v.y);
      for (const p of c.parts) {
        const w = p.w, h = w * shh / sw, sx = (p.s % m.cols) * sw, sy = Math.floor(p.s / m.cols) * shh;
        x.save(); x.translate(c.x + p.dx + (pass ? 0 : 70), c.y + p.dy + (pass ? 0 : 90)); x.scale(p.fl ? -1 : 1, p.fv ? -1 : 1);
        x.globalAlpha = (pass ? 0.95 * fade : 0.17 * shf) * born; x.drawImage(pass ? CA.img : CA.sh, sx, sy, sw, shh, -w / 2, -h / 2, w, h);
        x.restore();
      }
    }
  }
  x.globalAlpha = 1;
}
if (!HEADLESS) requestAnimationFrame(cloudFrame);

/* --- Z6: войско — всадник со знаменем (units/rider_sheet_160.webp: 4 кадра шага 112×160, ступни в (57, 159); units/rider_banner_160.png — маска знамени).
   Знамя — цвет державы × яркость ткани исходника. Высота на экране — 12 px карты × масштаб, в пределах 32–64 px (48 на 4×). Смотрит вправо;
   идёт влево — отражается с задержкой ~0,3 с. Шаг — с частотой по скорости (в лесу и в гору медленнее); стоит — кадр 0. Тень — в точке на земле,
   фигура поднята на «видимую высоту» холма (Z5). Выбранное войско — кольцо под копытами. Порядок рисования — по y. Рядом стоящие — мягко расталкиваются (~8 px). --- */
const RIDER = { img: null, mask: null, fw: 112, fh: 160, fx: 57, fy: 159, tint: new Map(), last: 0 };
if (!HEADLESS && typeof Image !== 'undefined' && typeof location !== 'undefined' && location.protocol !== 'file:') {
  const a = new Image(), b = new Image(); let n = 0; const ok = () => { if (++n === 2) { RIDER.img = a; RIDER.mask = b; } };
  a.onload = ok; b.onload = ok; a.src = 'units/rider_sheet_160.webp'; b.src = 'units/rider_banner_160.png';
}
function riderSheet(col) {
  let c = RIDER.tint.get(col); if (c) return c;
  const W = RIDER.img.width, H = RIDER.img.height; c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(RIDER.img, 0, 0); const im = x.getImageData(0, 0, W, H), d = im.data;
  const m = document.createElement('canvas'); m.width = W; m.height = H; const mx = m.getContext('2d', { willReadFrequently: true }); mx.drawImage(RIDER.mask, 0, 0); const md = mx.getImageData(0, 0, W, H).data;
  mx.clearRect(0, 0, W, H); mx.fillStyle = col; mx.fillRect(0, 0, 1, 1); const rgb = mx.getImageData(0, 0, 1, 1).data;
  for (let i = 0; i < W * H; i++) { const o = i * 4, k = md[o] / 255; if (!k || !d[o + 3]) continue;
    const L = Math.min(1.12, (0.3 * d[o] + 0.59 * d[o + 1] + 0.11 * d[o + 2]) / 232);
    for (let j = 0; j < 3; j++) d[o + j] = d[o + j] * (1 - k) + Math.min(255, rgb[j] * L) * k; }
  x.putImageData(im, 0, 0); RIDER.tint.set(col, c); return c;
}
// AB1/AB2: линии маршрутов своих войск, точки дней, точки маршрута (Shift + правая), предпросмотр под курсором — каждый кадр на слое всадников
function routesDraw(x, v, z, dpr) {
  const a = UI.selArmy && G.armies.find(q => q.id === UI.selArmy), w = p => p / z;
  x.save(); x.setTransform(z * dpr, 0, 0, z * dpr, v.x * dpr, v.y * dpr); x.lineJoin = 'round'; x.lineCap = 'round';
  for (const q of myArmies()) {
    const r = q.route, me = q === a; if (!q.path.length || !r || !r.t) continue;
    const col = me ? 'rgba(190,30,30,.9)' : 'rgba(140,60,165,.75)', t0 = (q.rt || 0) + dayFrac(q), st = q._dp ? [q._dp[0] - (q._ox || 0), q._dp[1] - (q._oy || 0)] : null;
    let [px, py, i0] = routeAt(r, t0); if (st) { px = st[0]; py = st[1]; }
    let end;
    if (r.hold && q.goalXY) {   // путь ещё считается — пунктир к цели
      x.setLineDash([w(5), w(5)]); x.strokeStyle = col; x.lineWidth = w(1.6); x.beginPath(); x.moveTo(px, py); x.lineTo(q.goalXY[0], q.goalXY[1]); x.stroke(); x.setLineDash([]); end = q.goalXY;
    } else {
      x.strokeStyle = col; x.lineWidth = w(me ? 2.4 : 1.8); x.beginPath(); x.moveTo(px, py); for (let i = i0 + 1; i < r.x.length; i++) x.lineTo(r.x[i], r.y[i]); x.stroke();
      const n = r.x.length - 1; end = [r.x[n], r.y[n]];
      if (me) for (let d = Math.floor(t0) + 1; d < r.t[n]; d++) { const [qx, qy] = routeAt(r, d); x.beginPath(); x.arc(qx, qy, w(2.6), 0, 7); x.fillStyle = 'rgba(255,244,225,.95)'; x.fill(); x.beginPath(); x.arc(qx, qy, w(1.6), 0, 7); x.fillStyle = col; x.fill(); }   // точка на каждый день
      if (me && UI.navDbg && r.fine && NAV.SW) { const W = NAV.W, SQ = NAV.SQ; x.lineWidth = w(1); x.strokeStyle = 'rgba(0,90,255,.5)';
        for (const s of r.sqs) { const sx = s % NAV.SW, sy = (s - sx) / NAV.SW; x.strokeRect(sx * SQ, sy * SQ, SQ, SQ); }
        x.strokeStyle = 'rgba(0,0,0,.9)'; x.lineWidth = w(1.1); x.beginPath(); r.fine.forEach((i, k) => { const X = i % W + 0.5, Y = (i - i % W) / W + 0.5; if (k) x.lineTo(X, Y); else x.moveTo(X, Y); }); x.stroke();
        x.fillStyle = '#ffe000'; for (const i of r.keep) { x.beginPath(); x.arc(i % W + 0.5, (i - i % W) / W + 0.5, w(2.6), 0, 7); x.fill(); } }
    }
    if (q.wps && q.wps.length) {   // точки маршрута: пунктир между ними
      x.setLineDash([w(4), w(4)]); x.strokeStyle = col; x.lineWidth = w(1.6); x.beginPath(); x.moveTo(end[0], end[1]); for (const p of q.wps) x.lineTo(p[0], p[1]); x.stroke(); x.setLineDash([]);
      q.wps.forEach((p, i) => { x.beginPath(); x.arc(p[0], p[1], w(4), 0, 7); x.fillStyle = col; x.fill(); x.fillStyle = '#fff'; x.font = `bold ${w(6)}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(i + 2, p[0], p[1] + w(0.5)); });
    }
    x.beginPath(); x.arc(end[0], end[1], w(4), 0, 7); x.fillStyle = col; x.fill();
  }
  const P = PV.r && a && PV.aid === a.id && PV.show ? PV.r : null;   // предпросмотр
  if (P) { x.globalAlpha = 0.75; x.setLineDash([w(3), w(3)]); x.strokeStyle = '#fff6d0'; x.lineWidth = w(2.6); x.beginPath(); P.x.forEach((X, i) => i ? x.lineTo(X, P.y[i]) : x.moveTo(X, P.y[i])); x.stroke();
    x.strokeStyle = 'rgba(120,20,20,.95)'; x.lineWidth = w(1.3); x.stroke(); x.setLineDash([]); x.globalAlpha = 1; }
  x.restore();
}
// AD1: слой выделения — контур региона и провинции, морские/сухопутные связи, рамка таблички выбранного города.
// Перерисовывается только при смене выделения, вида или табличек
const SELL = { key: '' };
function selFrame(now) {
  requestAnimationFrame(selFrame);
  let cv = $('selcv'); if (!cv) { const vc = $('veccv'); if (!vc) return; cv = document.createElement('canvas'); cv.id = 'selcv'; cv.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:1'; vc.after(cv); }
  const show = G && GRID.ok && NAV.ok && UI.tab === 'map' && !$('app').classList.contains('hidden') && !document.hidden;
  if (!show) { if (cv.width) { cv.width = 0; SELL.key = ''; } return; }
  const wrap = $('mapwrap'), dpr = Math.min(2, window.devicePixelRatio || 1), Wd = wrap.clientWidth, Hd = wrap.clientHeight, v = UI.view;
  const hs = HZ.P && UI.selHold != null ? UI.selHold : null, hh_ = HZ.P && UI.hovHold != null && UI.hovHold !== hs ? UI.hovHold : null;
  const key = [v.x, v.y, v.z, UI.sel, UI.selProv, UI.selArmy, RIVS.hitsV ? RIVS.hitsV.n : 0, Wd, Hd, PIX.bb ? 1 : 0, hs, hh_, hs != null && G.prov ? holdOwner(hs) + holdRad(hs) : ''].join('|'); if (key === SELL.key) return; SELL.key = key;
  const t0 = performance.now();
  if (cv.width !== Math.round(Wd * dpr) || cv.height !== Math.round(Hd * dpr)) { cv.width = Math.round(Wd * dpr); cv.height = Math.round(Hd * dpr); cv.style.width = Wd + 'px'; cv.style.height = Hd + 'px'; }
  const x = cv.getContext('2d'), z = v.z; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cv.width, cv.height);
  if (UI.sel || UI.selProv != null || UI.selArmy || hs != null || hh_ != null) {
    x.setTransform(dpr * z, 0, 0, dpr * z, dpr * v.x, dpr * v.y); x.lineJoin = 'round'; if (UI.sel || UI.selProv != null || UI.selArmy) paintSelection(x, z);
    if (hs != null) { const o = holdOwner(hs), F = o && FACTIONS[o]; x.globalAlpha = 0.2; x.fillStyle = F ? F.color : '#ccc'; x.fill(holdPath(hs)); x.globalAlpha = 1;   // AC2: зона выбранного владения — цвет хозяина 0,2 и светлый контур 4 px
      x.strokeStyle = 'rgba(255,246,214,0.95)'; x.lineWidth = 4 / z; x.stroke(holdPath(hs)); }
    if (hh_ != null) { x.strokeStyle = 'rgba(255,246,214,0.75)'; x.lineWidth = 3 / z; x.stroke(holdPath(hh_)); }   // наведение — 3 px
    const h = (hs != null && (RIVS.hits || []).find(b => b.i === hs)) || UI.sel && (RIVS.hits || []).find(b => b.rid === UI.sel), hv = RIVS.hitsV;   // AF1: выбранное владение — рамка его таблички   // рамка таблички выбранного города (табличка — в слое карты)
    if (hv && RIVS.hits) { x.setTransform(dpr, 0, 0, dpr, 0, 0); const k = z / hv.z;   // таблички поселений (они в слое карты) — поверх выделения: их места вырезаются
      for (const b of RIVS.hits) { const cx = v.x + ((b.x0 + b.x1) / 2 - hv.x) * k, cy = v.y + ((b.y0 + b.y1) / 2 - hv.y) * k, w = b.x1 - b.x0, hh = b.y1 - b.y0; x.clearRect(cx - w / 2, cy - hh / 2, w, hh); } }
    if (h && hv) { const k = z / hv.z, cx = (h.x0 + h.x1) / 2, cy = (h.y0 + h.y1) / 2, nx = v.x + (cx - hv.x) * k, ny = v.y + (cy - hv.y) * k, w = h.x1 - h.x0, hh = h.y1 - h.y0;
      x.setTransform(dpr, 0, 0, dpr, 0, 0); x.strokeStyle = '#ffe68a'; x.lineWidth = 1.6; x.beginPath(); x.roundRect ? x.roundRect(nx - w / 2, ny - hh / 2, w, hh, 4) : x.rect(nx - w / 2, ny - hh / 2, w, hh); x.stroke(); }
  }
  perfLay('выделение', performance.now() - t0);
}
if (!HEADLESS) requestAnimationFrame(selFrame);
function armyFrame(now) {
  requestAnimationFrame(armyFrame);
  const t0_ = performance.now(); try { armyFrame0(now); } finally { const d_ = performance.now() - t0_; if (d_ > 0.05) perfLay('войска', d_); }
}
function armyFrame0(now) {
  let cv = $('armycv');
  if (!cv) { const w = $('mapwrap'); if (!w || !$('mapover')) return; cv = document.createElement('canvas'); cv.id = 'armycv'; cv.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:1'; w.insertBefore(cv, $('cloudcv')); }
  const show = RIDER.img && G && UI.tab === 'map' && !$('app').classList.contains('hidden') && !document.hidden;
  if (!show) { if (cv.width) cv.width = 0; RIDER.last = now; return; }
  const dt = Math.min(0.2, Math.max(0, (now - RIDER.last) / 1000)); RIDER.last = now;   // AB1: каждый кадр
  const wrap = $('mapwrap'), dpr = Math.min(2, window.devicePixelRatio || 1), Wd = wrap.clientWidth, Hd = wrap.clientHeight;
  if (cv.width !== Math.round(Wd * dpr) || cv.height !== Math.round(Hd * dpr)) { cv.width = Math.round(Wd * dpr); cv.height = Math.round(Hd * dpr); cv.style.width = Wd + 'px'; cv.style.height = Hd + 'px'; }
  const x = cv.getContext('2d'), v = UI.view, z = v.z;
  // AD3: покой — без перерисовки: вид, выделение, предпросмотр, маршруты и состав войск те же, никто в кадре не идёт, пружины и слежение стоят
  const vx0 = -v.x / z, vy0 = -v.y / z, vx1 = vx0 + Wd / z, vy1 = vy0 + Hd / z;
  let sig = [v.x, v.y, z, Wd, Hd, UI.sel, UI.selArmy, UI.navDbg ? 1 : 0, PV.show && PV.r ? PV.r.x.length + PV.r.x[PV.r.x.length - 1] : 0, RIVS.st, LADDER.plate].join('|'), anim = !!UI.follow;
  for (const a of G.armies) { const r = a.route; sig += '|' + a.id + ':' + a.units.length + ':' + (r ? r.x.length + ':' + (a.rt || 0) + ':' + r.t[r.t.length - 1] : '') + ':' + (a.wps ? a.wps.length : 0) + ':' + a.path.length;
    if (!anim && a._dp && a._dp[0] > vx0 - 40 && a._dp[0] < vx1 + 40 && a._dp[1] > vy0 - 40 && a._dp[1] < vy1 + 80 && ((UI.speed && r && r.t && !r.hold && routeDaysLeft(a) > 0) || (a._de && (a._de[0] || a._de[1])))) anim = true; }
  if (!anim && sig === RIDER.sig && now - (RIDER.full || 0) < 1000) return;
  RIDER.sig = sig; RIDER.full = now;
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cv.width, cv.height);
  straitsDraw(x, vx0, vy0, vx1, vy1, z, dpr, v);   // переправы через узкие проливы — пунктир (поверх моря)
  if (UI.roadsOn) bridgesDraw(x, vx0, vy0, vx1, vy1, z, dpr, v);   // AD3: мосты — здесь (поверх моря), а не в слое волн половинного разрешения
  const L = G.armies.filter(a => a.units.length).map(a => { const g = NAV.ok ? armyGround(a) : armyXY(a); return { a, x: g[0], y: g[1] }; });
  // мягкое расталкивание: цель — разнести центры до 8 px, сдвиг догоняет цель плавно
  for (const p of L) { let tx = 0, ty = 0;
    for (const q of L) { if (q === p) continue; let dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy); if (d >= 8) continue;
      if (d < 0.01) { const an = (p.a.id * 2.399) % 6.283; dx = Math.cos(an); dy = Math.sin(an) * 0.6; d = 1; } const f = (8 - d) / 2 / d; tx += dx * f; ty += dy * f * 0.6; }
    const a = p.a, k = UI.speed ? Math.min(1, dt * 5) : 0; a._ox = (a._ox || 0) + (tx - (a._ox || 0)) * k; a._oy = (a._oy || 0) + (ty - (a._oy || 0)) * k; }
  // AB1: сглаживание показа. Обычный ход — точка маршрута без запаздывания (пауза — ни на пиксель). Разрыв при смене маршрута
  // (новый приказ, стыковка точного пути) гасится пружиной ~80 мс; разрыв больше 20 px (бой, отступление) — сразу
  const kd = Math.exp(-dt / 0.08);
  for (const p of L) { const a = p.a, tx = p.x + (NAV.ok ? a._ox || 0 : 0), ty = p.y + (NAV.ok ? a._oy || 0 : 0);
    if (!a._dp || !a._de) { a._dp = [tx, ty]; a._de = [0, 0]; a._rref = a.route; }
    if (a.route !== a._rref) { a._de = [a._dp[0] - tx, a._dp[1] - ty]; a._rref = a.route; }   // разрыв — в смещение
    if (Math.hypot(a._de[0], a._de[1]) > 20 || UI.springOff) a._de = [0, 0];
    a._de[0] *= kd; a._de[1] *= kd; if (Math.abs(a._de[0]) + Math.abs(a._de[1]) < 0.01) a._de[0] = a._de[1] = 0;
    a._dp = [tx + a._de[0], ty + a._de[1]];
    if (RIDER.rec) RIDER.rec.push([a.id, now, a._dp[0], a._dp[1], p.x, p.y, UI.speed, a._ox || 0, a._oy || 0]); }
  if (UI.follow) { const fa = G.armies.find(q => q.id === UI.selArmy); if (!fa || !fa._dp) UI.follow = false; else { const tx = Wd / 2 - fa._dp[0] * z, ty = Hd / 2 - fa._dp[1] * z; if (Math.abs(tx - v.x) + Math.abs(ty - v.y) > 1.5) { v.x = tx; v.y = ty; clampView(); applyView(); } } }   // AB2: F — камера следует
  if (NAV.ok) routesDraw(x, v, z, dpr);
  const Hs = clamp(12 * z, 32, 64), sc = Hs / RIDER.fh, plate = z >= LADDER.plate, box = $('armymk');
  if (box && (!RIDER.els || RIDER.elsBox !== box.firstChild)) { RIDER.els = new Map(); for (const el of box.children) RIDER.els.set(+el.dataset.army, el); RIDER.elsBox = box.firstChild; }
  L.sort((p, q) => p.a._dp[1] - q.a._dp[1]); RIDER.drawn = [];
  for (const p of L) {
    const a = p.a, gx = a._dp[0], gy = a._dp[1], sel = UI.selArmy === a.id;
    if (box && NAV.ok) { const el = RIDER.els.get(a.id); if (el) { el.style.left = gx + 'px'; el.style.top = gy + 'px'; } }
    if (plate && !sel && !a.route && !a.leg && GRID.ok && armyCell(a) === cityCell(a.region)) continue;   // в городе — внутри таблички поселения
    const sx = (v.x + gx * z) * dpr, sy = (v.y + gy * z) * dpr;
    if (sx < -100 || sy < -100 || sx > cv.width + 100 || sy > cv.height + 200) continue;
    // скорость и направление в этот момент
    let vpx = 0, head = a.head || 0;
    if (a.route && a.route.t && UI.speed) { const t = (a.rt || 0) + dayFrac(a), q1 = routeAt(a.route, t), q2 = routeAt(a.route, t + 0.04); vpx = Math.hypot(q2[0] - q1[0], q2[1] - q1[1]) / 0.04 * DAYS_PER_SEC[UI.speed]; if (vpx > 0.01) head = Math.atan2(q2[1] - q1[1], q2[0] - q1[0]); }
    const want = Math.cos(head) < -0.15 ? -1 : Math.cos(head) > 0.15 ? 1 : (a._face || 1);
    if (want !== (a._face || 1) && vpx > 0.01) { a._ft = (a._ft || 0) + dt; if (a._ft >= 0.3) { a._face = want; a._ft = 0; } } else a._ft = 0;
    if (vpx > 0.01) a._ph = ((a._ph || 0) + dt * Math.min(12, vpx * z / 9)) % 4; else a._ph = 0;
    const lift = NAV.ok ? navLift(gx, gy) * z * dpr : 0, S = sc * dpr, wpx = RIDER.fw * S;
    x.fillStyle = 'rgba(25,18,8,.32)'; x.beginPath(); x.ellipse(sx, sy, wpx * 0.36, wpx * 0.11, 0, 0, 7); x.fill();
    if (sel) { x.strokeStyle = 'rgba(255,236,150,.95)'; x.lineWidth = 2 * dpr; x.beginPath(); x.ellipse(sx, sy - lift, wpx * 0.5, wpx * 0.17, 0, 0, 7); x.stroke(); x.strokeStyle = 'rgba(60,30,0,.6)'; x.lineWidth = 1 * dpr; x.beginPath(); x.ellipse(sx, sy - lift, wpx * 0.5 + 2 * dpr, wpx * 0.17 + 2 * dpr, 0, 0, 7); x.stroke(); }
    const fr = Math.floor(a._ph || 0) % 4, sh = riderSheet(FACTIONS[a.owner].color);
    x.save(); x.translate(sx, sy - lift); x.scale((a._face || 1) * S, S); x.drawImage(sh, fr * RIDER.fw, 0, RIDER.fw, RIDER.fh, -RIDER.fx, -RIDER.fy, RIDER.fw, RIDER.fh); x.restore();
    RIDER.drawn.push([a.id, (sx - RIDER.fx * S) / dpr, (sy - lift - RIDER.fy * S) / dpr, wpx / dpr, RIDER.fh * S / dpr]);   // AB2: прямоугольник картинки (px экрана) — для выбора щелчком
  }
}
if (!HEADLESS) requestAnimationFrame(armyFrame);
// рельеф, деревья и детализация земли грузятся сразу при открытии страницы (пока игрок на титуле), а не при первом приближении
if (!HEADLESS) setTimeout(() => { try { icoLoad(); } catch (e) {} try { preloadAll(); } catch (e) {} }, 400);

/* --- спокойное море: мягкое «дыхание» света, редкие линии зыби, тонкая полоса прибоя ---
   всё рисуется на отдельном холсте и в конце обрезается маской открытого моря (sea.png): реки и озёра не трогаем */
const WV = { on: true, foam: true, pts: null, spr: null, last: 0, t: 0, mask: null, md: null, mw: 0, mh: 0, rip: null };
try { WV.on = localStorage.getItem('poly_waves') !== 'off'; WV.foam = localStorage.getItem('poly_foam') !== 'off'; } catch (e) { }
if (!HEADLESS) { const im = new Image(); im.onload = () => { try { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; WV.md = new Uint8Array(c.width * c.height); for (let k = 0; k < WV.md.length; k++) WV.md[k] = d[k * 4 + 3]; WV.mw = c.width; WV.mh = c.height; WV.mask = im; } catch (e) { } }; im.src = 'sea.png'; }
const seaAt = (x, y) => { const X = Math.round(x / 2), Y = Math.round(y / 2); return X >= 0 && Y >= 0 && X < WV.mw && Y < WV.mh ? WV.md[Y * WV.mw + X] : 0; };
function rippleTile() {   // бесшовная плитка мягких светлых пятен (периодический шум) — «дыхание» света на воде
  const N = 256, G = 8, c = document.createElement('canvas'); c.width = N; c.height = N; const x = c.getContext('2d'), im = x.createImageData(N, N);
  let s = 77; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const oct = [G, G * 2].map(g => { const a = new Float32Array(g * g); for (let i = 0; i < a.length; i++) a[i] = r(); return [g, a]; });
  const sm = t => t * t * (3 - 2 * t);
  for (let y = 0; y < N; y++) for (let X = 0; X < N; X++) {
    let v = 0, wsum = 0, w = 1;
    for (const [g, a] of oct) { const fx = X / N * g, fy = y / N * g, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = sm(fx - x0), ty = sm(fy - y0), q = (i, j) => a[((j % g + g) % g) * g + ((i % g + g) % g)];
      v += w * ((q(x0, y0) * (1 - tx) + q(x0 + 1, y0) * tx) * (1 - ty) + (q(x0, y0 + 1) * (1 - tx) + q(x0 + 1, y0 + 1) * tx) * ty); wsum += w; w *= 0.45; }
    v /= wsum; const al = Math.max(0, (v - 0.5) * 2.2);
    const o = (y * N + X) * 4; im.data[o] = 225; im.data[o + 1] = 240; im.data[o + 2] = 248; im.data[o + 3] = Math.min(255, al * 120);
  }
  x.putImageData(im, 0, 0); return c;
}
function swellSprite(seed) {   // линия зыби: тонкая пологая дуга, светлая, с мягким ореолом
  let s = seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const W = 160, H = 24, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.lineCap = 'round';
  const bow = 3 + r() * 4, sk = (r() - 0.5) * 6;
  for (const [col, lw] of [['rgba(220,238,246,.25)', 5], ['rgba(236,246,250,.85)', 1.6]]) {
    x.strokeStyle = col; x.lineWidth = lw; x.beginPath(); x.moveTo(14, 14); x.quadraticCurveTo(W / 2 + sk, 14 - bow * 2, W - 14, 14); x.stroke();
  }
  return c;
}
function wavesInit() {
  if (WV.pts || !WV.md || !MAPINFO) return;
  let s = 99; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const pts = [], step = 95, M = MAPINFO;
  for (let gy = step / 2; gy < M.H; gy += step) for (let gx = step / 2; gx < M.W; gx += step) {
    const x = gx + (r() - 0.5) * step * 0.8, y = gy + (r() - 0.5) * step * 0.8;
    let ok = true; for (const [dx, dy] of [[0, 0], [-26, 0], [26, 0], [0, -16], [0, 16], [-18, -12], [18, 12]]) if (seaAt(x + dx, y + dy) < 250) { ok = false; break; }
    if (ok) pts.push({ x, y, ph: r(), sp: 0.033 + r() * 0.02, f: Math.floor(r() * 6), sz: 0.7 + r() * 0.6, rot: (r() - 0.5) * 0.12, lod: Math.floor(r() * 4) });
  }
  WV.pts = pts;
  WV.spr = { swell: [0, 1, 2, 3, 4, 5].map(i => swellSprite(311 + i * 97)) };
  WV.rip = rippleTile();
}
/* --- прибой (foam.png, половинное разрешение): R — расстояние до берега (у маленьких островов «сжато»), G — шум,
   B — направление от берега в море, A — открытость берега. Волны идут по ветру: наветренный берег получает сильный прибой,
   подветренный — слабый, бухты тише открытых берегов. Обновляется каждый кадр — без рывков. --- */
const FM = { ok: false };
if (!HEADLESS) { const im = new Image(); im.onload = () => { try {
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data, W = c.width, H = c.height, TS = 32, tw = Math.ceil(W / TS);
  const tiles = new Map(), dist = new Uint8Array(W * H), nz = new Uint8Array(W * H), ang = new Uint8Array(W * H), str = new Uint8Array(W * H);
  for (let k = 0; k < W * H; k++) { if (!d[k * 4 + 3] || d[k * 4] >= 180) continue; dist[k] = d[k * 4]; nz[k] = d[k * 4 + 1]; ang[k] = d[k * 4 + 2]; str[k] = d[k * 4 + 3]; const t = Math.floor((k % W) / TS) + Math.floor(Math.floor(k / W) / TS) * tw; let a = tiles.get(t); if (!a) tiles.set(t, a = []); a.push(k); }   // дальше 3,5 от берега пены нет — такие пиксели не перебираем
  // поле для плавной интерполяции: суша 0, полоса — расстояние, дальнее море 255; плюс пиксели суши у самой полосы (для гладкой кромки)
  const df = new Uint8Array(W * H), band = new Uint8Array(W * H), sea = WV.md && WV.mw === W ? WV.md : null;
  for (let k = 0; k < W * H; k++) band[k] = d[k * 4 + 3] ? 1 : 0;
  for (let k = 0; k < W * H; k++) df[k] = d[k * 4 + 3] ? d[k * 4] : (sea && sea[k] > 127 ? 255 : 0);
  for (const [t, a] of tiles) tiles.set(t, Int32Array.from(a));
  const ss = (a, b, t) => { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); };
  // Прибой «как в Героях»: у каждого участка берега (ячейки) — свои удары, в своё время; ничего не бежит вдоль берега.
  // Жизнь одного удара: короткая волна подходит (AP с) → вспышка белой воды на камнях (заходит на контур берега) →
  // пена держится у кромки, чуть расползается в море и тает (BD с). Таблицы [расстояние(256) × время(64)]:
  // WA — подход и вспышка (гладкие), WO — пена (с кружевом); CB — постоянная тонкая пенная кромка.
  const AP = 1.3, BD = 2.6, TT = AP + BD, WA = new Float32Array(256 * 64), WF = new Float32Array(256 * 64), WO = new Float32Array(256 * 64), CB = new Float32Array(256);
  for (let ai = 0; ai < 64; ai++) {
    const tau = (ai + 0.5) / 64 * TT - AP;
    let la = 0, lp = 0, lw = 0.3, fl = 0, fo = 0, front = 0;
    if (tau < 0) { const u = -tau / AP; lp = 0.35 + 2.2 * Math.pow(u, 1.3); lw = 0.28 + 0.25 * u; la = 0.34 * ss(1, 0.6, u) * (0.6 + 0.4 * (1 - u)); }
    else { const t = tau / BD; fl = ss(0, 0.05, tau) * Math.pow(Math.max(0, 1 - tau / 0.6), 1.4); fo = ss(0, 0.1, tau) * Math.pow(1 - t, 1.3); front = 0.35 + 0.9 * (1 - (1 - t) * (1 - t)); }
    for (let di = 0; di < 256; di++) {
      const dd = di / 40 - 1, onRock = ss(-0.85, -0.4, dd);   // заходит на нарисованный контур берега, но не дальше
      WA[di * 64 + ai] = la * Math.exp(-Math.pow((dd - lp) / lw, 2)) * ss(-0.1, 0.35, dd);
      WF[di * 64 + ai] = 0.95 * fl * onRock * (1 - ss(0.2, 0.8, dd));
      WO[di * 64 + ai] = 0.85 * fo * onRock * (1 - ss(front - 0.25, front + 0.35, dd)) * (1 - 0.3 * ss(0, 1.2, dd));
    }
  }
  for (let di = 0; di < 256; di++) { const dd = di / 40 - 1; CB[di] = Math.exp(-Math.pow((dd - 0.05) / 0.42, 2)) * ss(-0.85, -0.45, dd); }
  // ячейки берега по CS пикселей foam.png: у каждой — смещённый центр, свой период ударов и фаза
  const CS = 6, CW = Math.ceil(W / CS) + 2, CH = Math.ceil(H / CS) + 2, NC = CW * CH;
  const cox = new Float32Array(NC), coy = new Float32Array(NC), cper = new Float32Array(NC), cph = new Float32Array(NC);
  { let q = 31337; const r = () => (q = (q * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < NC; i++) { cox[i] = 0.15 + 0.7 * r(); coy[i] = 0.15 + 0.7 * r(); cper[i] = 5 + 3.5 * r(); cph[i] = r(); } }
  // LN — мелкий «кружевной» шум пены, бесшовный 256×256
  const pnoise = (gs, seed) => { let q = seed; const r = () => (q = (q * 16807) % 2147483647) / 2147483647, o = new Float32Array(65536);
    for (const [g, w] of gs) { const a = new Float32Array(g * g); for (let i = 0; i < a.length; i++) a[i] = r(); const cs = 256 / g;
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const fx = x / cs, fy = y / cs, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = ss(0, 1, fx - x0), ty = ss(0, 1, fy - y0), Q = (i, j) => a[(j % g) * g + (i % g)];
        o[y * 256 + x] += w * ((Q(x0, y0) * (1 - tx) + Q(x0 + 1, y0) * tx) * (1 - ty) + (Q(x0, y0 + 1) * (1 - tx) + Q(x0 + 1, y0 + 1) * tx) * ty); } }
    let mn = 1e9, mx = -1e9; for (const v of o) { mn = Math.min(mn, v); mx = Math.max(mx, v); } for (let i = 0; i < o.length; i++) o[i] = (o[i] - mn) / (mx - mn); return o; };
  const LN = pnoise([[64, 0.6], [128, 1]], 4243);
  Object.assign(FM, { ok: true, W, H, TS, tw, tiles, dist, df, band, nz, ang, str, sea, SA: new Float32Array(256), cv: document.createElement('canvas'), WA, WF, WO, CB, AP, BD, TT, CS, CW, CH, cox, coy, cper, cph, LN, CA: new Int16Array(NC), CHH: new Float32Array(NC) });
} catch (e) { } }; FM.im = im; }
function foamLoad() { if (!FM.started && WV.md) { FM.started = true; FM.im.src = 'foam.png'; } }
function foamUpdate(vx0, vy0, vx1, vy1, T, K) {
  const hx = Math.max(0, Math.floor(vx0 / 2) - 2), hy = Math.max(0, Math.floor(vy0 / 2) - 2), hx1 = Math.min(FM.W - 1, Math.ceil(vx1 / 2) + 2), hy1 = Math.min(FM.H - 1, Math.ceil(vy1 / 2) + 2);
  const w = hx1 - hx, h = hy1 - hy; if (w <= 0 || h <= 0) return;
  const cv = FM.cv, CWk = w * K, CHk = h * K; if (cv.width !== CWk || cv.height !== CHk) { cv.width = CWk; cv.height = CHk; FM.img = null; }
  const cx = cv.getContext('2d'); if (!FM.img) FM.img = cx.createImageData(CWk, CHk);
  const out = FM.img.data, key = hx + ',' + hy + ',' + K; if (FM.key !== key) { out.fill(0); FM.key = key; } FM.hx = hx; FM.hy = hy; FM.K = K;
  // ветер (как у облаков, направление медленно гуляет ±25°): наветренные берега бьёт чаще и сильнее; общий «прилив» — сила то больше, то меньше
  const th = Math.atan2(WIND[1], WIND[0]) + 0.45 * Math.sin(T / 190);
  const tide = 0.82 + 0.18 * Math.sin(T * 2 * Math.PI / 80);
  const SA = FM.SA; for (let b = 0; b < 256; b++) { const a = b / 255 * 2 * Math.PI, f = (1 - Math.cos(a - th)) / 2; SA[b] = (0.2 + 0.8 * Math.pow(f, 1.6)) * tide; }
  const W = FM.W, TS = FM.TS, DF = FM.df, NZ = FM.nz, AN = FM.ang, ST = FM.str, KK = FM.KK || (FM.KK = new Float32Array(FM.W * FM.H));
  const WA = FM.WA, WF = FM.WF, WO = FM.WO, CB = FM.CB, AP = FM.AP, BD = FM.BD, TT = FM.TT, CS = FM.CS, CW = FM.CW, CH = FM.CH, COX = FM.cox, COY = FM.coy, CPER = FM.cper, CPH = FM.cph, LN = FM.LN;
  const zs = UI.view.z * MAPINFO.W / 5298, rimA = 0.32 * clamp((zs - 0.35) / 1.0, 0.25, 1) * tide;   // постоянная кромка; издали — слабее
  const ih = (x, y, s) => { let q = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177)) | 0; q = Math.imul(q ^ (q >>> 13), 1103515245); q ^= q >>> 16; return (q >>> 0) / 4294967296; };
  // удар ячейки (ci, cj) в точке (gx, gy) — в единицах ячеек; R2 = 1/радиус²
  // ячейки берега: состояние удара считается лениво, один раз за кадр и только для ячеек у видимого берега.
  // CA — момент жизни удара (0..63) или −1 (тихо), CHH — случайность этого цикла (бьёт ли в этот раз и насколько сильно)
  const CA = FM.CA, CHH = FM.CHH, CF = FM.CF || (FM.CF = new Int32Array(CA.length)), fid = FM.fid = (FM.fid | 0) + 1;
  const TTAB = FM.TTAB || (FM.TTAB = Float32Array.from({ length: 64 }, (_, i) => Math.max(0, ((i + 0.5) / 64 * TT - AP) / BD)));
  const RR = 0.65, R2 = 1 / (RR * RR), RM2 = (RR + 0.12) * (RR + 0.12);   // радиус удара — 0,65 ячейки
  const AX = FM.AX || (FM.AX = new Float32Array(9)), AY = FM.AY || (FM.AY = new Float32Array(9)), AG = FM.AG || (FM.AG = new Float32Array(9)), AA = FM.AA || (FM.AA = new Int16Array(9));
  // активные удары рядом с базовым пикселем (3×3 ячейки) → AX/AY центр, AG сила, AA момент; возвращает их число
  const gather = (X, Y, mb, one) => {   // one — издали: только своя ячейка
    const gx = X / CS, gy = Y / CS, ci0 = Math.floor(gx), cj0 = Math.floor(gy), e = one ? 0 : 1; let na = 0;
    for (let cj = cj0 - e; cj <= cj0 + e; cj++) for (let ci = ci0 - e; ci <= ci0 + e; ci++) {
      if (ci < 0 || cj < 0 || ci >= CW || cj >= CH) continue; const c = cj * CW + ci;
      const ex = gx - ci - COX[c], ey = gy - cj - COY[c]; if (ex * ex + ey * ey > RM2) continue;
      if (CF[c] !== fid) { CF[c] = fid; const per = CPER[c], ph = T / per + CPH[c], cyc = Math.floor(ph), tau = (ph - cyc) * per - AP;
        if (tau >= BD) CA[c] = -1; else { CA[c] = Math.min(63, ((tau + AP) / TT * 64) | 0); CHH[c] = ih(ci, cj, cyc); } }
      if (CA[c] < 0 || CHH[c] > 0.42 + 0.53 * mb) continue;   // в этот раз — бьёт или нет (наветренный берег — чаще)
      AX[na] = ci + COX[c]; AY[na] = cj + COY[c]; AG[na] = 0.65 + 0.7 * ((CHH[c] * 7.31) % 1); AA[na] = CA[c]; na++;
    }
    return na;
  };
  const hits = (na, gx, gy, di, m, lace) => {
    let v = 0;
    for (let n = 0; n < na; n++) {
      const ex = gx - AX[n], ey = gy - AY[n], r2 = (ex * ex + ey * ey) * R2; if (r2 >= 1) continue;
      const ai = AA[n], bi = di * 64 + ai;
      v += (1 - r2) * (1 - r2) * AG[n] * (0.5 + 0.5 * m) * (WA[bi] + WF[bi] * (1 - 0.4 * (1 - lace)) + WO[bi] * (1 - (0.45 + 0.5 * TTAB[ai]) * (1 - lace)));
    }
    return v;
  };
  if (K > 1)   // сила прибоя по пикселям — для плавной интерполяции между соседями
    for (let ty = Math.floor(hy / TS); ty <= Math.floor((hy1 - 1) / TS); ty++) for (let tx = Math.floor(hx / TS); tx <= Math.floor((hx1 - 1) / TS); tx++) {
      const a = FM.tiles.get(tx + ty * FM.tw); if (!a) continue;
      for (let q = 0; q < a.length; q++) { const k = a[q]; KK[k] = SA[AN[k]] * (0.45 + 0.0022 * ST[k]) * (0.72 + 0.0022 * NZ[k]); }
    }
  const farHits = zs >= 0.8;   // вся карта на экране — удары размером в пару пикселей, не считаем
  const L1 = T * 0.8, L2 = T * 0.6;   // кружево пены медленно «кипит»: два слоя шума плывут в разные стороны
  for (let ty = Math.floor(hy / TS); ty <= Math.floor((hy1 - 1) / TS); ty++) for (let tx = Math.floor(hx / TS); tx <= Math.floor((hx1 - 1) / TS); tx++) {
    const a = FM.tiles.get(tx + ty * FM.tw); if (!a) continue;
    for (let q = 0; q < a.length; q++) {
      const k = a[q], X = k % W, Y = (k - X) / W; if (X < hx || X >= hx1 || Y < hy || Y >= hy1) continue;
      const kb = SA[AN[k]] * (0.45 + 0.0022 * ST[k]) * (0.72 + 0.0022 * NZ[k]), mb = kb > 1 ? 1 : kb, na = K > 1 ? gather(X, Y, mb, false) : farHits ? gather(X, Y, mb, true) : 0;
      if (K === 1) {   // издали: без кружева
        const di = DF[k]; let v = 0;
        if (di < 170) v = CB[di] * rimA * (0.45 + 0.55 * mb) * 0.75 + (na ? hits(na, X / CS, Y / CS, di, mb, 0.6) : 0);
        const o = ((Y - hy) * w + (X - hx)) * 4; out[o] = 240; out[o + 1] = 248; out[o + 2] = 252; out[o + 3] = v > 1 ? 255 : v * 255; continue;
      }
      // вблизи — K×K подпикселей: расстояние до берега и сила прибоя плавно интерполируются → гладкие кромки
      for (let sy = 0; sy < K; sy++) for (let sx = 0; sx < K; sx++) {
        const fx = X + (sx + 0.5) / K - 0.5, fy = Y + (sy + 0.5) / K - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0, i0 = y0 * W + x0;
        const dd = (DF[i0] * (1 - ax) + DF[i0 + 1] * ax) * (1 - ay) + (DF[i0 + W] * (1 - ax) + DF[i0 + W + 1] * ax) * ay;
        let v = 0;
        if (dd < 170) {
          const ki = (KK[i0] * (1 - ax) + KK[i0 + 1] * ax) * (1 - ay) + (KK[i0 + W] * (1 - ax) + KK[i0 + W + 1] * ax) * ay, m = ki > 1 ? 1 : ki, di = dd | 0;
          const lc = 0.5 * (LN[(((fy * 4) | 0) & 255) * 256 + (((fx * 4 + L1) | 0) & 255)] + LN[(((fy * 4 - L2) | 0) & 255) * 256 + (((fx * 4) | 0) & 255)]);
          const lace = lc < 0.3 ? 0 : lc > 0.7 ? 1 : (lc - 0.3) / 0.4;
          v = CB[di] * rimA * (0.45 + 0.55 * m) * (0.4 + 0.6 * lace) + (na ? hits(na, fx / CS, fy / CS, di, m, lace) : 0);
        }
        const o = (((Y - hy) * K + sy) * CWk + (X - hx) * K + sx) * 4; out[o] = 240; out[o + 1] = 248; out[o + 2] = 252; out[o + 3] = v > 1 ? 255 : v * 255;
      }
    }
  }
  cx.putImageData(FM.img, 0, 0);
}
/* --- живая поверхность моря (WebGL, видеокарта): пологая зыбь со светотенью бежит по ветру + сетка солнечных бликов,
   яркая на мелководье у берегов. Маска моря — sea.png; без WebGL остаётся прежнее «дыхание» света и линии зыби --- */
const SGL = { ok: false, tried: false };
function seaGLInit() {
  if (SGL.tried || !WV.mask) return; SGL.tried = true;
  try {
    const cv = document.createElement('canvas'); cv.id = 'seagl'; cv.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:1';
    $('mapwrap').insertBefore(cv, $('wavecv'));
    const gl = cv.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, alpha: true, antialias: false }); if (!gl) return;
    const FS = ISWC ? `precision highp float;
uniform vec2 uRes,uMap; uniform vec4 uView;
uniform float uT,uFoam; uniform sampler2D uSea,uSeaB;
float hash(vec2 p){
 vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
 q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);
}
float noise(vec2 p){
 vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
// Overview surf. Each overlapping shore patch has its own impact clock.
// Timing follows the original 1.3 s approach, 0.6 s flash, 2.6 s foam tail.
float overview(vec2 p,float d,float t,float z,float exposure){
 if(d>5.6)return 0.;
 vec2 grid=p/14.;
 float best=0.;
 for(int j=0;j<2;j++)for(int i=0;i<2;i++){
  vec2 id=floor(grid)+vec2(float(i),float(j));
  float seed=hash(id+17.3);
  float tau=mod(t+seed*9.,5.4+4.1*hash(id+5.7))-1.3;
  if(tau>2.6)continue;
  vec2 offset=(grid-id)*vec2(1.,1.05);
  float envelope=1.-smoothstep(.13,.88,length(offset));
  float u=clamp(-tau/1.3,0.,1.);
  float approach=(1.-smoothstep(.45,1.,u))*(1.-smoothstep(-.2,.12,tau));
  float flash=smoothstep(-.065,.07,tau)*(1.-smoothstep(.07,.6,tau));
  float tail=smoothstep(0.,.17,tau)*(1.-smoothstep(.15,2.6,tau));
  float width=.65+1.05/z;
  float crest=(d-(.54+2.35*u*u))/width;
  float foamD=(d-(.62+.42*max(tau,0.)))/(width*1.35);
  float pulse=(.27*approach+.91*flash)*exp(-crest*crest)+.46*tail*exp(-foamD*foamD);
  best=max(best,envelope*pulse);
 }
 return best*(.69+.31*exposure)*(.66+.46*noise(p*.55))*(1.-smoothstep(4.,5.6,d));
}
void main(){
 vec2 p=(vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)/uView.w-uView.xy)/uView.z;
 if(any(lessThan(p,vec2(0.)))||any(greaterThan(p,uMap))){gl_FragColor=vec4(0.);return;}
 vec2 m=p/uMap;
 float z=max(.1,uView.z),time=uT;
 float closeView=smoothstep(3.5,6.5,z);
 vec4 motion=vec4(1.,.77*uFoam,closeView,(1.-closeView)*uFoam);
 float sea=texture2D(uSea,m).a;
 if(sea<.01){gl_FragColor=vec4(0.);return;}
 vec3 coast=vec3(texture2D(uSeaB,m).r,sea,1.);
 float wet=smoothstep(.48,.97,coast.g);
 if(wet<.001){gl_FragColor=vec4(0.);return;}
 float d=coast.r*30.,t=time,amp=motion.x,surf=motion.y;
 float detail=smoothstep(3.,10.,z);
 float burst=0.;
 if(motion.w>0. && surf>0.)burst=motion.w*min(1.3,surf*1.28)*overview(p,d,t,z,coast.b);
 const vec3 whiteWater=vec3(.92,.98,.95);
 // At a distance use slow travelling fronts, with no repeating tile.
 float wide=0.;
 if(closeView<1.){
  float q=noise(p*.014+vec2(time*.021,-time*.028));
  float flank=noise(p*.032+vec2(-time*.042,time*.029));
  float pulse=.5+.5*sin(dot(p,vec2(.078,.145))+q*4.+flank*1.6-time*.83);
  float veil=smoothstep(.35,.91,flank*.6+q*.4);
  wide=(.018+.12*veil)*(.28+.72*smoothstep(.43,.97,pulse))*smoothstep(.2,6.,d);
 }
 if(motion.z<=0.){
  float surfA=min(.86,burst),bodyA=wide*(1.-surfA);
  gl_FragColor=vec4(wet*(whiteWater*surfA+vec3(.44,.82,.83)*bodyA),wet*(surfA+bodyA));return;
 }
 float openWater=mix(.28,1.,coast.b)*(.38+.62*smoothstep(.3,7.,d));
 float warp=noise(p*.46+vec2(.055*t,-.11*t));
 float grain=noise(p*vec2(1.7,3.8)+vec2(-.18*t,.28*t));
 float bend=noise(p*.135+vec2(-.031*t,.05*t));
 float eddy=noise(p*vec2(.31,.76)+vec2(.044*t,-.09*t));
 float body=sin(dot(p,vec2(.68,2.1))-1.43*t+3.4*warp+8.*bend);
 float crossWave=sin(dot(p,vec2(-1.38,3.77))-1.91*t+3.5*eddy-5.*bend);
 float fine=sin(dot(p,vec2(1.9,8.4))-2.63*t+4.5*warp+1.2*grain+6.2*eddy);
 float h=.49*body+.32*crossWave+.19*fine*detail;
 float light=smoothstep(.44,.9,h+.19*(grain-.5));
 float streak=detail*smoothstep(.6,.95,fine)*smoothstep(.48,.78,grain)*smoothstep(.03,.61,h);
 float grouping=noise(p*.19+vec2(.04*t,.03*t));
 float shine=(.065*max(h,0.)+.19*light+.19*streak)*(.15+1.35*smoothstep(.22,.85,grouping));
 float shadow=.15*max(-h,0.);
 // Positive phase speed in the distance coordinate moves crests toward d=0.
 float phase=d*2.85+t*1.95+2.3*warp+.62*grain+1.65*bend;
 float swell=.5+.5*cos(phase);
 float lip=smoothstep(.74,.99,swell);
 float lace=smoothstep(.24,.8,grain+.25*warp-.13);
 float breaker=(1.-smoothstep(.65,4.7,d))*lip*(.20+.68*lace);
 float wash=(1.-smoothstep(.1,1.34,d))*(.15+.34*swell)*(.38+.8*grain);
 float foam=surf*(breaker+wash)*(.52+.56*grouping)*mix(.62,1.,coast.b);
 foam+=.25*max(amp-1.,0.)*light*lace*openWater;
 float sun=shine*amp*openWater,shade=shadow*amp*openWater;
 float a=sun+shade+foam;
 vec3 rgb=(sun*vec3(.65,.89,.92)+shade*vec3(.015,.092,.17)+foam*vec3(.89,.97,.92))/max(a,.0001);
 float base=motion.z*min(a,.83);
 if(burst>0.){
  burst=min(.86,burst);float total=base+(1.-base)*burst;
  rgb=mix(rgb,whiteWater,burst/max(total,.0001));
  base=min(.86,total);
 }
 float veilA=wide*(1.-closeView)*(1.-base);
 rgb=(rgb*base+vec3(.44,.82,.83)*veilA)/max(.0001,base+veilA);
 float opacity=wet*(base+veilA);
 vec3 tint=mix(vec3(.26,.64,.65),vec3(.065,.29,.43),smoothstep(0.,18.,d));
 float washAlpha=wet*closeView*.22*(1.-opacity);
 gl_FragColor=vec4(rgb*opacity+tint*washAlpha,opacity+washAlpha);
}` : `precision highp float;
uniform vec2 uRes; uniform vec4 uView; uniform vec2 uMap; uniform float uT; uniform vec2 uWind; uniform sampler2D uSea, uSeaB;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return v; }
void main(){
  vec2 sp = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uView.w, mp = (sp - uView.xy) / uView.z;
  float sea = texture2D(uSea, mp / uMap).a; if (sea < 0.01) { gl_FragColor = vec4(0.0); return; }
  float shallow = clamp(1.0 - texture2D(uSeaB, mp / uMap).a, 0.0, 1.0), z = uView.z, T = uT;
  vec3 L = normalize(vec3(-0.55, -0.6, 0.6));
  // зыбь: 10 пологих волн разной длины, почти по ветру (две — встречная старая зыбь); мелкие на экране гасим — без муара
  vec2 g = vec2(0.0); float base = atan(uWind.y, uWind.x);
  for (int i = 0; i < 10; i++) {
    float fi = float(i), lam = 10.0 + 4.5 * fi + 4.0 * hash(vec2(fi, 3.0));
    float ang = base + (hash(vec2(fi, 7.0)) - 0.5) * 1.8 + (i > 7 ? 1.25 : 0.0);
    vec2 d = vec2(cos(ang), sin(ang)); float k = 6.2832 / lam;
    g += 0.085 * smoothstep(6.0, 14.0, lam * z) * (0.6 + 0.4 * hash(vec2(fi, 11.0))) * cos(dot(d, mp) * k - sqrt(3.3 * k) * T + 6.2832 * hash(vec2(fi, 5.0))) * d;
  }
  g *= 0.25 + 1.2 * smoothstep(0.3, 0.7, fbm(mp / 85.0 + uWind * T * 0.025));   // группы волн: где-то зыбь, где-то гладь
  float sw = (dot(normalize(vec3(-g, 1.0)), L) - L.z) * 3.0 * smoothstep(0.45, 1.1, z);   // издали зыбь гаснет — без полосатого муара
  // блики (каустика): у берегов ярче, в открытом море едва видны
  vec2 p = mod(mp / 34.0 * 6.2832, 6.2832) - 250.0, q = p; float c = 1.0;
  for (int n = 0; n < 4; n++) { float t = T * 0.22 * (1.0 - (3.5 / float(n + 1))); q = p + vec2(cos(t - q.x) + sin(t + q.y), sin(t - q.y) + cos(t + q.x));
    c += 1.0 / length(vec2(p.x / (sin(q.x + t) / 0.005), p.y / (cos(q.y + t) / 0.005))); }
  c = 1.17 - pow(c / 4.0, 1.4);
  float ca = clamp(pow(abs(c), 8.0), 0.0, 1.0) * (0.08 + smoothstep(0.05, 0.45, shallow)) * smoothstep(2.5, 6.0, z * 34.0 / 6.0);
  float Li = clamp(max(sw, 0.0) * 0.24 + ca * 0.5, 0.0, 0.7) * sea, Dk = min(1.0, max(-sw, 0.0)) * 0.2 * sea;
  gl_FragColor = vec4(vec3(0.90, 0.96, 0.99) * Li + vec3(0.02, 0.10, 0.20) * Dk * (1.0 - Li), Li + Dk * (1.0 - Li));
}`;
    const sh = (t, src) => { const o = gl.createShader(t); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }')); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error('link'); gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const ap = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(ap); gl.vertexAttribPointer(ap, 2, gl.FLOAT, false, 0, 0);
    const tex = (src, unit) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); };
    tex(WV.mask, 0);
    if(ISWC){
      // Original half-size sea mask. Two chamfer sweeps give world distance
      // to the nearest shore without allocating a full world HD texture.
      const w=WV.mw,h=WV.mh,d=WV.md.slice();
      for(let i=0;i<d.length;i++)d[i]=d[i]>=128?240:0;
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const i=y*w+x;
        if(x)d[i]=Math.min(d[i],d[i-1]+16);
        if(y)d[i]=Math.min(d[i],d[i-w]+16,x?d[i-w-1]+23:255,x+1<w?d[i-w+1]+23:255);
      }
      for(let y=h-1;y>=0;y--)for(let x=w-1;x>=0;x--){
        const i=y*w+x;
        if(x+1<w)d[i]=Math.min(d[i],d[i+1]+16);
        if(y+1<h)d[i]=Math.min(d[i],d[i+w]+16,x?d[i+w-1]+23:255,x+1<w?d[i+w+1]+23:255);
      }
      gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,w,h,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,d);
      if(gl.getError()!==gl.NO_ERROR)throw Error('Sea texture upload failed');
    }else{
    const bc = document.createElement('canvas'); bc.width = WV.mask.width; bc.height = WV.mask.height; const bx = bc.getContext('2d'); bx.filter = 'blur(7px)'; bx.drawImage(WV.mask, 0, 0); tex(bc, 1);
    }
    const U = {}; for (const n of ['uRes', 'uView', 'uMap', 'uT', 'uWind', 'uSea', 'uSeaB', 'uFoam']) U[n] = gl.getUniformLocation(pr, n);
    gl.uniform1i(U.uSea, 0); gl.uniform1i(U.uSeaB, 1);
    Object.assign(SGL, { ok: true, cv, gl, U });
  } catch (e) { SGL.ok = false; }
}
function seaGLDraw(T, dpr, Wd, Hd, show) {
  if (!SGL.ok) return false; const cv = SGL.cv, gl = SGL.gl, U = SGL.U;
  if (!show) { if (cv.width) cv.width = 0; return true; }
  const W = Math.round(Wd * dpr), H = Math.round(Hd * dpr);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; cv.style.width = Wd + 'px'; cv.style.height = Hd + 'px'; }
  const v = UI.view, wl = Math.hypot(WIND[0], WIND[1]);
  gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform2f(U.uRes, W, H); gl.uniform4f(U.uView, v.x, v.y, v.z, dpr); gl.uniform2f(U.uMap, MAPINFO.W, MAPINFO.H);
  gl.uniform1f(U.uFoam, WV.foam ? 1 : 0); gl.uniform1f(U.uT, T); gl.uniform2f(U.uWind, WIND[0] / wl, WIND[1] / wl);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); return true;
}
/* --- вулканы (ближний уровень): Этна по датам (спокойна → активна → извержение 1329 г.: лава проявляется и гаснет плавно, свечение
   пульсирует, лёгкий дым всегда), Стромболи — дым и слабое свечение кратера, Вулкано — белый пар, Везувий спит.
   Искья (без спрайта): землетрясения 1301 г., извержение 18 января — март 1302 г. (дым), затем тёмный лавовый язык на северо-востоке.
   Игровых последствий нет: только хук VOLC.hook(вид, данные) для будущих событий. --- */
const VOLC = {
  etnaActive: [[1284, 1286], [1321, 1329], [1333, 1335], [1350, 1351]],   // годы «активна» (конец — не включая)
  etnaErupt: [1329 + 178 / 365, 1329 + 216 / 365],                         // 28 июня — 4 августа 1329
  ischiaQuake: [1301, 1302], ischiaErupt: [1302 + 17 / 365, 1302 + 90 / 365],
  hook(kind, data) { /* сюда автор подключит игровые последствия: kind — 'ischia_quakes' | 'ischia_eruption' | 'ischia_lava_sea' | 'etna_eruption' */ },
  fired: {},
};
function gameYear() {   // дробный год по игровой дате
  if (!G) return 1261; const s = G.season, y = G.year, sm = [2, 5, 8, 11][s];
  const st = Date.UTC(y, sm, 1), en = Date.UTC(s === 3 ? y + 1 : y, (sm + 3) % 12, 1), t = st + Math.min(SEASON_DAYS, G.day || 0) / SEASON_DAYS * (en - st);
  return y + (t - Date.UTC(y, 0, 1)) / (Date.UTC(y + 1, 0, 1) - Date.UTC(y, 0, 1));
}
function etnaLevels(Y) {   // доли «активна» и «извержение» (0..1) с плавными переходами
  const ramp = (a, b, f) => Y < a - f || Y > b + f ? 0 : Y < a ? (Y - a + f) / f : Y > b ? 1 - (Y - b) / f : 1;
  let act = 0; for (const [a, b] of VOLC.etnaActive) act = Math.max(act, ramp(a, b, 0.12));
  const [e0, e1] = VOLC.etnaErupt, er = Y < e0 - 0.02 ? 0 : Y < e0 ? (Y - e0 + 0.02) / 0.02 : Y <= e1 ? 1 : Math.max(0, 1 - (Y - e1) / 0.35);   // затухание за ~4 месяца
  return [Math.max(act, er * 0.7), er];
}
// события-предвестники и извержения: раз в игру, через журнал (хук — для будущих последствий)
function volcEvents() {
  if (!G) return; const Y = gameYear(), f = VOLC.fired = G.volc || (G.volc = {});
  const once = (k, cond, text, imp) => { if (cond && !f[k]) { f[k] = 1; log(text, imp ? 'imp' : undefined); VOLC.hook(k, { year: Y }); } };
  once('ischia_quakes', Y >= 1301.2 && Y < 1302, 'Искья: на острове одно за другим трясётся земля — рыбаки говорят, что гора проснётся.');
  once('ischia_eruption', Y >= VOLC.ischiaErupt[0] && Y < VOLC.ischiaErupt[1], 'Искья: из склона горы вырвался огонь, над островом стоит чёрный дым.', true);
  once('ischia_lava_sea', Y >= VOLC.ischiaErupt[0] + 0.05 && Y < VOLC.ischiaErupt[1] + 0.2, 'Искья: лава дошла до моря, жители бегут с острова на лодках.', true);
  once('etna_eruption', Y >= VOLC.etnaErupt[0] && Y < VOLC.etnaErupt[1], 'Сицилия: Этна извергается — потоки лавы спускаются к Катании.', true);
}
const VCV = { last: 0, t: 0 };
function volcFrame(now) {
  requestAnimationFrame(volcFrame);
  const t0_ = performance.now(); try { volcFrame0(now); } finally { const d_ = performance.now() - t0_; if (d_ > 0.05) perfLay('вулканы', d_); }
}
function volcFrame0(now) {
  let cv = $('volccv');
  if (!cv) { const w = $('mapwrap'); if (!w) return; cv = document.createElement('canvas'); cv.id = 'volccv'; cv.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:1'; w.insertBefore(cv, $('cloudcv')); }
  const v = UI.view, dpr = Math.min(2, window.devicePixelRatio || 1), zd = v.z * dpr;
  const show = TSP.st === 2 && G && UI.tab === 'map' && v.z >= 2 && !document.hidden && !$('app').classList.contains('hidden');
  if (now - VCV.last > 1000) volcEvents();
  if (!show) { if (cv.width) cv.width = 0; VCV.last = now; return; }
  if (now - VCV.last < 40) return; VCV.t += Math.min(0.2, (now - VCV.last) / 1000); VCV.last = now;
  const wrap = $('mapwrap'), Wd = wrap.clientWidth, Hd = wrap.clientHeight;
  if (cv.width !== Math.round(Wd * dpr) || cv.height !== Math.round(Hd * dpr)) { cv.width = Math.round(Wd * dpr); cv.height = Math.round(Hd * dpr); cv.style.width = Wd + 'px'; cv.style.height = Hd + 'px'; }
  const x = cv.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cv.width, cv.height);
  const tt = clamp((zd - 1.8) / 1.6, 0, 1), vis = geoU(v.z), T = VCV.t, Y = gameYear();
  x.setTransform(dpr * v.z, 0, 0, dpr * v.z, dpr * v.x, dpr * v.y);
  const vx0 = -v.x / v.z, vy0 = -v.y / v.z, vx1 = vx0 + Wd / v.z, vy1 = vy0 + Hd / v.z;
  const A = TSP.atlas, S = TSP.sets, wl = Math.hypot(WIND[0], WIND[1]), wx = WIND[0] / wl, wy = WIND[1] / wl;
  // дым: клубы из атласа облаков поднимаются из точки и сносятся ветром
  const smoke = (cx, cy, size, amt, dark, n = 7) => {
    if (!CA.img || amt <= 0) return; const m = CA.meta, src = dark ? CA.sh : CA.img;
    for (let i = 0; i < n; i++) {
      const ph = (T * 0.07 + i / n) % 1, L = size * 3.2, s = size * (0.35 + 0.9 * ph), k = i % m.n;
      const px = cx + wx * ph * L + Math.sin(T * 0.3 + i) * size * 0.15, py = cy - ph * L * 0.55 + wy * ph * L;
      x.globalAlpha = amt * vis * Math.sin(Math.PI * ph) * (dark ? 0.55 : 0.6);
      x.drawImage(src, (k % m.cols) * m.w, Math.floor(k / m.cols) * m.h, m.w, m.h, px - s, py - s * 0.6, s * 2, s * 1.2);
    }
    x.globalAlpha = 1;
  };
  const glow = (cx, cy, r, a) => { if (a <= 0) return; const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, `rgba(255,170,60,${a * vis})`); g.addColorStop(0.4, `rgba(255,90,20,${a * vis * 0.5})`); g.addColorStop(1, 'rgba(255,60,0,0)'); x.globalCompositeOperation = 'lighter'; x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2); x.globalCompositeOperation = 'source-over'; };
  for (const l of TSP.lms) {
    if (!l.r) continue;   // модели (Афон) — без дыма
    const r = l.r, h = l.w * r[3] / r[2], top = l.y - h * l.an, cx = l.x, cy = top + h * 0.1;
    if (l.x + l.w < vx0 || l.x - l.w > vx1 || l.y + h < vy0 || top - h * 2 > vy1) continue;
    if (l.set === 'lm_etna') {
      const [act, er] = etnaLevels(Y), pulse = 0.8 + 0.2 * Math.sin(T * 2.3);
      for (const [nm, a] of [['lm_etna_active', act * (1 - er)], ['lm_etna_erupt', er]]) if (a > 0.01) { const q = S[nm].r[0], hh = l.w * q[3] / q[2]; x.globalAlpha = a * vis; x.drawImage(A, q[0], q[1], q[2], q[3], l.x - l.w / 2, l.y - hh * l.an, l.w, hh); }
      x.globalAlpha = 1; glow(cx, cy, l.w * (0.12 + 0.18 * er), (0.25 * act + 0.6 * er) * pulse);
      smoke(cx, cy, l.w * (0.14 + 0.12 * act + 0.2 * er), 0.35 + 0.35 * act + 0.3 * er, er > 0.2, 7 + Math.round(5 * er));
    } else if (l.set === 'lm_stromboli') { glow(cx, cy, l.w * 0.25, 0.25 * (0.75 + 0.25 * Math.sin(T * 3.1))); smoke(cx, cy, l.w * 0.3, 0.45, false, 5); }
    else if (l.set === 'lm_vulcano') smoke(cx, cy + h * 0.05, l.w * 0.28, 0.35, false, 4);
  }
  // Искья: дым во время извержения, после — тёмный лавовый язык на северо-востоке острова
  if (TSP.ischia) {
    const [ix, iy] = TSP.ischia;
    if (ix > vx0 - 60 && ix < vx1 + 60 && iy > vy0 - 60 && iy < vy1 + 60) {
      if (Y >= VOLC.ischiaErupt[0]) { x.globalAlpha = 0.55 * vis; x.fillStyle = '#2b2522'; x.beginPath(); x.ellipse(ix + 2.2, iy - 1.4, 2.6, 0.9, -0.6, 0, 2 * Math.PI); x.fill(); x.globalAlpha = 1; }
      if (Y >= VOLC.ischiaErupt[0] && Y < VOLC.ischiaErupt[1] + 0.05) { smoke(ix + 1, iy - 2, 6, 0.8, true, 8); glow(ix + 1.5, iy - 1, 4, 0.4 * (0.8 + 0.2 * Math.sin(T * 2))); }
    }
  }
  // П4: паромы на переправах через большие реки без моста (roadnet.ferries: место и направление дороги) — плот по канату туда и обратно, стоянка не рисуется
  const FR = RIVS.rn && RIVS.rn.ferries;
  if (FR && v.z >= 2) {
    const u = 1 / v.z, sc = Math.pow(v.z / 4, 0.35), Lr = 13 * sc * u, Wr = 6.5 * sc * u, A = 1.4, al = Math.min(1, (v.z - 2) * 3), ease = q => q * q * (3 - 2 * q);
    for (let i = 0; i < FR.length; i++) {
      const [fx, fy, an] = FR[i]; if (fx < vx0 - 5 || fx > vx1 + 5 || fy < vy0 - 5 || fy > vy1 + 5) continue;
      const ca = Math.cos(an), sa = Math.sin(an), per = 16 + (i % 5) * 2.5, ph = ((T + i * 3.7) % per) / per;
      const s_ = ph < 0.15 ? 0 : ph < 0.5 ? ease((ph - 0.15) / 0.35) : ph < 0.65 ? 1 : 1 - ease((ph - 0.65) / 0.35), o = A * (s_ * 2 - 1), px = fx + ca * o, py = fy + sa * o;
      x.globalAlpha = al;
      x.strokeStyle = 'rgba(58,42,26,0.55)'; x.lineWidth = 0.7 * u; x.beginPath(); x.moveTo(fx - ca * A * 1.35, fy - sa * A * 1.35); x.lineTo(fx + ca * A * 1.35, fy + sa * A * 1.35); x.stroke();   // канат
      const mv = ph < 0.5 ? (ph > 0.15 ? 1 : 0) : (ph > 0.65 ? -1 : 0);
      if (mv) { x.strokeStyle = 'rgba(235,245,250,0.45)'; x.lineWidth = 0.8 * u; x.beginPath(); x.moveTo(px - ca * mv * Wr * 0.6 - sa * Lr * 0.4, py - sa * mv * Wr * 0.6 + ca * Lr * 0.4); x.lineTo(px - ca * mv * Wr * 1.3, py - sa * mv * Wr * 1.3); x.lineTo(px - ca * mv * Wr * 0.6 + sa * Lr * 0.4, py - sa * mv * Wr * 0.6 - ca * Lr * 0.4); x.stroke(); }   // след на воде
      x.save(); x.translate(px, py); x.rotate(an);   // плот: длинная сторона — вдоль реки (поперёк дороги)
      x.fillStyle = 'rgba(20,14,8,0.3)'; x.fillRect(-Wr / 2 + 0.6 * u, -Lr / 2 + 0.8 * u, Wr, Lr);
      x.fillStyle = '#8b6b45'; x.fillRect(-Wr / 2, -Lr / 2, Wr, Lr); x.strokeStyle = '#3b2a18'; x.lineWidth = 0.7 * u; x.strokeRect(-Wr / 2, -Lr / 2, Wr, Lr);
      x.strokeStyle = 'rgba(59,42,24,0.6)'; x.lineWidth = 0.4 * u; x.beginPath(); for (let j = 1; j < 4; j++) { const yy = -Lr / 2 + Lr * j / 4; x.moveTo(-Wr / 2, yy); x.lineTo(Wr / 2, yy); } x.stroke();
      x.fillStyle = '#4a3523'; x.beginPath(); x.arc(0, -Lr * 0.15, 1.1 * sc * u, 0, Math.PI * 2); x.fill();   // паромщик
      x.fillStyle = '#c9b48a'; x.fillRect(-Wr * 0.3, Lr * 0.05, Wr * 0.6, Lr * 0.25);   // груз
      x.restore();
    }
    x.globalAlpha = 1;
  }
}
if (!HEADLESS) requestAnimationFrame(volcFrame);
// AH2: анимация водопадов по маске воды (R струя, G чаша/ручей, B пена; waterfalls_mask.webp — та же раскладка, что у атласа).
// Только видимые, с 2×, свой маленький холст на каждый, 20 кадров/с; в политическом режиме — нет; идёт и на паузе (окружение, не игровое время).
// Струя: петля вертикальных штрихов высотой 2H бежит вниз, цикл 1,4 с (ТЗ — 0,8; автор: медленнее и плавнее), яркость ±13 %, сдвиг с долями строки;
// чаша — рябь в 4 раза медленнее, ±7 %; пена — плавно меняющийся шум (круг 2,8 с), 35–60 % белого; туман — размытая пена (~1/60 ширины), 0,30–0,40, дыхание 2 с.
// Заготовка (текстуры, маски) — порциями ≤ 4 мс за кадр, пока готовится — прежняя (растянутая) или только неподвижный кусок.
const WFA = { last: 0, key: '', c: new Map(), ms: 0 };
function wfBlur(a, w, h, sx, sy, wrap) {   // гаусс ≈ три прохода коробкой; wrap — по кругу (петли текстур), иначе — край повторяется
  const rad = s => Math.max(0, Math.round((Math.sqrt(4 * s * s + 1) - 1) / 2)), n0 = Math.max(w, h), t = new Float32Array(n0 * 3 + 4);
  const line = (r, n, off, step) => {   // три прохода коробкой 2r+1 по одной строке/столбцу; t — строка с полями r с каждой стороны
    const k = 1 / (2 * r + 1);
    for (let p = 0; p < 3; p++) {
      for (let i = -r; i < n + r + 1; i++) { const j = wrap ? ((i % n) + n) % n : i < 0 ? 0 : i >= n ? n - 1 : i; t[i + r] = a[off + j * step]; }
      let s = 0; for (let i = 0; i < 2 * r + 1; i++) s += t[i];
      for (let i = 0; i < n; i++) { a[off + i * step] = s * k; s += t[i + 2 * r + 1] - t[i]; }
    }
  };
  const rx = Math.min(rad(sx), w - 1), ry = Math.min(rad(sy), h - 1);
  if (rx) for (let y = 0; y < h; y++) line(rx, w, y * w, 1);
  if (ry) for (let x = 0; x < w; x++) line(ry, h, x, w);
  return a;
}
function wfNorm(a) { let m = 0, s = 0; for (const v of a) m += v; m /= a.length; for (const v of a) s += (v - m) * (v - m); s = Math.sqrt(s / a.length) || 1; for (let i = 0; i < a.length; i++) a[i] = (a[i] - m) / s; return a; }
function wfNoise(n, seed) { const a = new Float32Array(n); let s = seed >>> 0; for (let i = 0; i < n; i++) { s = (s * 1664525 + 1013904223) >>> 0; a[i] = s / 4294967296; } return a; }
const WF_KF = 12, WF_FOAM_T = 2.8, WF_FALL_T = 1.4, WF_BR_T = 2.0;   // пена: 12 опорных кадров шума по кругу за 2,8 с; струя — 1,4 с; туман — 2 с
function* wfBuild(m, W) {   // заготовка водопада на ширину W px: основа (подкрашенный кусок), маски, текстуры-петли
  const r = m.r, H = Math.max(2, Math.round(W * r[3] / r[2])), N = W * H, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high';
  x.drawImage(ISWC?falls167(m).cv:tintedSprite(m.set, 0, m.tone), 0, 0, r[2], r[3], 0, 0, W, H); const base = x.getImageData(0, 0, W, H).data.slice();
  x.clearRect(0, 0, W, H); x.drawImage(TSP.wfm, r[0], r[1], r[2], r[3], 0, 0, W, H); const md = x.getImageData(0, 0, W, H).data;   // A маски — разрыв границы, здесь не нужен (getImageData — без умножения на A)
  const fall = new Float32Array(N), pool = new Float32Array(N), foam = new Float32Array(N);
  for (let i = 0; i < N; i++) { const a = md[i * 4 + 3] / 255 || 0; if (!a) continue; fall[i] = md[i * 4] / 255; pool[i] = md[i * 4 + 1] / 255; foam[i] = md[i * 4 + 2] / 255; }
  yield; const mist = wfBlur(foam.slice(), W, H, Math.max(2, W / 60), Math.max(2, W / 60), false); yield;
  const TH = 2 * H, st = wfNorm(wfBlur(wfNoise(TH * W, 5), W, TH, 0.8, Math.max(2.5, H / 28), true)); yield; const rp = wfNorm(wfBlur(wfNoise(TH * W, 7), W, TH, Math.max(2, W / 70), 1, true)); yield;
  const idx = []; for (let i = 0; i < N; i++) if (fall[i] + pool[i] + foam[i] > 0.02 || mist[i] > 0.03) idx.push(i);
  const n = idx.length, fn = new Float32Array(WF_KF * n);   // пена: опорные кадры шума (сглажены по месту), между ними — плавно
  for (let k = 0; k < WF_KF; k++) { const f = wfNorm(wfBlur(wfNoise(N, 11 + k * 977), W, H, 1.2, 1.2, true)); for (let j = 0; j < n; j++) fn[k * n + j] = f[idx[j]]; yield; }
  const img = x.createImageData(W, H);
  return { W, H, TH, cv, x, img, base, idx: Int32Array.from(idx), fall, pool, foam, mist, st, rp, fn, n };
}
function wfRender(e, T) {
  const { W, H, TH, base, idx, fall, pool, foam, mist, st, rp, fn, n } = e, d = e.img.data;
  const sF = (T / WF_FALL_T % 1) * TH, sOff = Math.floor(sF), sW = sF - sOff, rOff = Math.floor((T / (WF_FALL_T * 4) % 1) * TH);   // струя — цикл 1,4 с (с долями строки); рябь — в 4 раза медленнее
  const fp = (T / WF_FOAM_T % 1) * WF_KF, k0 = Math.floor(fp) % WF_KF, k1 = (k0 + 1) % WF_KF, fw = (1 - Math.cos(Math.PI * (fp - Math.floor(fp)))) / 2;
  const br = 0.35 + 0.05 * Math.sin(2 * Math.PI * T / WF_BR_T), my = Math.round(Math.sin(Math.PI * (T / WF_BR_T % 1)) * H * 0.01);   // туман: 0,30–0,40, дыхание 2 с
  for (let j = 0; j < n; j++) {
    const p = idx[j], y = (p / W) | 0, xx = p - y * W, o = p * 4, al = base[o + 3] / 255;
    const y0_ = ((y - sOff) % TH + TH) % TH, S = st[y0_ * W + xx] * (1 - sW) + st[(y0_ + TH - 1) % TH * W + xx] * sW, R = rp[((y - rOff) % TH + TH) % TH * W + xx];
    const f = fn[k0 * n + j] * (1 - fw) + fn[k1 * n + j] * fw, fo = al > 0.3 ? Math.min(1, Math.max(0, foam[p] * (0.475 + 0.125 * f / 1.0))) : 0;   // пена 35–60 % белого (±1σ)
    const ym = Math.min(H - 1, Math.max(0, y + my)), mi = mist[ym * W + xx] * br;
    const g = (1 + 0.13 * fall[p] * S) * (1 + 0.07 * pool[p] * R);
    let A = al, r = base[o] * g, gg = base[o + 1] * g, b = base[o + 2] * g;
    r = r * (1 - fo) + 250 * fo; gg = gg * (1 - fo) + 250 * fo; b = b * (1 - fo) + 250 * fo;
    const mw = Math.min(1, mi);   // туман: внутри силуэта — подмешать белый, снаружи — белая дымка α ≤ 0,4
    r = r * (1 - mw * 0.45) + 245 * mw * 0.45; gg = gg * (1 - mw * 0.45) + 245 * mw * 0.45; b = b * (1 - mw * 0.45) + 245 * mw * 0.45;
    const ma = mw * 0.45; if (ma > A) { const t = A / ma; r = r * t + 245 * (1 - t); gg = gg * t + 245 * (1 - t); b = b * t + 245 * (1 - t); A = ma; }
    d[o] = r; d[o + 1] = gg; d[o + 2] = b; d[o + 3] = A * 255;
  }
  e.x.putImageData(e.img, 0, 0);
}
function wfFrame(now) {
  requestAnimationFrame(wfFrame);
  const t0_ = performance.now(); try { wfFrame0(now); } finally { const d_ = performance.now() - t0_; if (d_ > 0.05) perfLay('водопады', d_); }
}
function wfFrame0(now) {
  let cv = $('wfcv');
  if (!cv) { const w = $('wavecv'); if (!w) return; cv = document.createElement('canvas'); cv.id = 'wfcv'; cv.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:1'; w.after(cv); }
  const v = UI.view, dpr = Math.min(2, window.devicePixelRatio || 1), z = v.z, k = z * dpr, pa = polA(), u = geoU(z);
  const show = TSP.st === 2 && TSP.wfm && G && UI.tab === 'map' && z >= 2 && pa < 1 && u > 0 && !document.hidden && !$('app').classList.contains('hidden');
  if (!show) { if (cv.width) cv.width = 0; WFA.key = ''; return; }
  const moved = [v.x, v.y, z, pa].join('|') !== WFA.key, tick = now - WFA.last >= 50;   // 20 кадров/с; вид сдвинут — перерисовать сразу готовые кадры
  if (!tick && !moved) return;
  const wrap = $('mapwrap'), Wd = wrap.clientWidth, Hd = wrap.clientHeight;
  if (cv.width !== Math.round(Wd * dpr) || cv.height !== Math.round(Hd * dpr)) { cv.width = Math.round(Wd * dpr); cv.height = Math.round(Hd * dpr); cv.style.width = Wd + 'px'; cv.style.height = Hd + 'px'; }
  const x = cv.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cv.width, cv.height); WFA.key = [v.x, v.y, z, pa].join('|');
  const T = now / 1000, a = Math.min(1, u * 8) * (1 - pa) * clamp((z - 2) / 0.3, 0, 1), still = performance.now() - (UI.lastMove || 0) > 200;
  const vx0 = -v.x / z, vy0 = -v.y / z, vx1 = vx0 + Wd / z, vy1 = vy0 + Hd / z;
  const seen = new Set();
  for (const m of TSP.lms) {
    if (!m.wf || !m.r) continue;
    const r = m.r, w = m.w, h = w * r[3] / r[2], x0 = m.x - w / 2, y0 = m.y - h * m.an;
    if (x0 > vx1 || x0 + w < vx0 || y0 > vy1 || y0 + h < vy0) continue;
    seen.add(m.set); const want = Math.min(224, Math.max(16, Math.round(w * k))), q = Math.round(Math.pow(1.25, Math.round(Math.log(want) / Math.log(1.25))));   // ширина — ступенями ×1,25 (пересборка редко)
    let e = WFA.c.get(m.set);
    if ((!e || e.W !== q) && still && (!WFA.job || WFA.job.set !== m.set || WFA.job.q !== q)) WFA.job = WFA.job && WFA.job.set !== m.set ? WFA.job : { set: m.set, q, g: wfBuild(m, q), ms: 0 };
    const J = WFA.job; if (J && J.set === m.set) { const t1 = performance.now(); let r_;   // порция заготовки ≤ 4 мс
      do r_ = J.g.next(); while (!r_.done && performance.now() - t1 < 4);
      J.ms = Math.max(J.ms, performance.now() - t1); if (r_.done) { WFA.c.set(m.set, e = r_.value); WFA.ms = J.ms; WFA.job = null; } }
    if (!e) continue;
    if (tick) wfRender(e, T);
    x.globalAlpha = a; x.imageSmoothingQuality = 'high'; x.drawImage(e.cv, dpr * v.x + x0 * k, dpr * v.y + y0 * k, w*k, h*k);
  }
  x.globalAlpha = 1; if (tick) WFA.last = now; if (WFA.job && !seen.has(WFA.job.set)) WFA.job = null;   // ушёл с экрана — заготовку бросить
  const hv = RIVS.hitsV; if (hv && RIVS.hits) { x.setTransform(dpr, 0, 0, dpr, 0, 0); const kk = z / hv.z;   // таблички — поверх воды
    for (const b of RIVS.hits) { const cx = v.x + ((b.x0 + b.x1) / 2 - hv.x) * kk, cy = v.y + ((b.y0 + b.y1) / 2 - hv.y) * kk, ww = b.x1 - b.x0, hh = b.y1 - b.y0; x.clearRect(cx - ww / 2, cy - hh / 2, ww, hh); } }
}
if (!HEADLESS) requestAnimationFrame(wfFrame);
function waveFrame(now) {
  requestAnimationFrame(waveFrame);
  const t0_ = performance.now(); try { waveFrame0(now); } finally { const d_ = performance.now() - t0_; if (d_ > 0.05) perfLay('волны, пена', d_); }
}
function waveFrame0(now) {
  const cv = $('wavecv'); if (!cv) return;
  const show = (WV.on || WV.foam) && G && UI.tab === 'map' && !$('app').classList.contains('hidden') && !document.hidden;
  if (!show) { if (cv.width) cv.width = 0; WV.last = now; seaGLDraw(0, 1, 0, 0, false); return; }
  if (now - WV.last < 40) { const vk = UI.view.x + ',' + UI.view.y + ',' + UI.view.z; if (vk !== WV.vk) { WV.vk = vk; layerShift(cv, WV.dv); if (SGL.cv) layerShift(SGL.cv, WV.dv); } return; }   // AD3: 25 раз/с; между ними — сдвиг вместе с картой
  WV.vk = UI.view.x + ',' + UI.view.y + ',' + UI.view.z; WV.dv = { x: UI.view.x, y: UI.view.y, z: UI.view.z }; layerReset(cv); if (SGL.cv) layerReset(SGL.cv);   // вид сменился — рисуем в том же кадре, что и сушу (иначе море отстаёт на кадр и «наползает» на края)
  const dt = Math.min(0.2, (now - WV.last) / 1000); WV.last = now; WV.t += dt;
  wavesInit(); if (!WV.pts) return;
  const wrap = $('mapwrap'), dpr = Math.min(2, window.devicePixelRatio || 1) * 0.5, Wd = wrap.clientWidth, Hd = wrap.clientHeight;   // AD3: половинное разрешение
  const CW = Math.round(Wd * dpr), CH = Math.round(Hd * dpr);
  if (cv.width !== CW || cv.height !== CH) { cv.width = CW; cv.height = CH; cv.style.width = Wd + 'px'; cv.style.height = Hd + 'px'; }
  const x = cv.getContext('2d'), v = UI.view, z = v.z, T = WV.t, M = MAPINFO;
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.clearRect(0, 0, CW, CH);
  const zs = z * M.W / 5298;
  const vx0 = -v.x / z, vy0 = -v.y / z, vx1 = vx0 + Wd / z, vy1 = vy0 + Hd / z;
  // живая поверхность моря на видеокарте; если получилось — прежние «дыхание света» и линии зыби не нужны
  if (WV.on) seaGLInit();
  const gl = WV.on && seaGLDraw(T, dpr, Wd, Hd, true); if (!WV.on && SGL.ok) seaGLDraw(0, 1, 0, 0, false);
  // медленный слой (мягкий свет + маска моря) — в отдельный холст ~8 раз в секунду; между обновлениями только сдвигается вместе с картой
  if (!WV.slow) WV.slow = document.createElement('canvas');
  const SL = WV.slow;
  if (SL.width !== CW || SL.height !== CH) { SL.width = CW; SL.height = CH; WV.st = 0; }
  const moving = performance.now() - (UI.lastMove || 0) < 150;
  if (now - (WV.st || 0) > (moving ? 260 : zs < 0.8 ? 220 : 120)) {
    WV.st = now; WV.sv = { x: v.x, y: v.y, z };
    const x = SL.getContext('2d'), mapT = () => x.setTransform(dpr * z, 0, 0, dpr * z, dpr * v.x, dpr * v.y);
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.clearRect(0, 0, CW, CH);
    if (WV.on && !gl) {
    // 1) «дыхание» света: два слоя крупных мягких пятен медленно плывут в разные стороны
      const ra = clamp(0.35 + zs * 0.12, 0.35, 0.6);
      if (ra > 0.01) {
        const pat = x.createPattern(WV.rip, 'repeat');
        for (const [sx, sy, sc, a] of [[2.2, 0.6, 2.4, 0.7], [-1.4, 1.5, 1.7, 0.5]]) {
          mapT(); x.translate((T * sx) % (256 * sc), (T * sy) % (256 * sc)); x.scale(sc, sc);
          x.globalAlpha = ra * a; x.fillStyle = pat; const m = 256; x.fillRect((vx0 - T * sx) / sc - m, (vy0 - T * sy) / sc - m, (vx1 - vx0) / sc + 2 * m, (vy1 - vy0) / sc + 2 * m);
        }
        x.globalAlpha = 1;
      }
    }
  // маска открытого моря: всё, что вне моря (суша, реки, озёра), стираем
  if (WV.mask) { x.globalCompositeOperation = 'destination-in'; x.globalAlpha = 1; mapT(); x.imageSmoothingEnabled = true; x.drawImage(WV.mask, 0, 0, M.W, M.H); x.globalCompositeOperation = 'source-over'; }
  }
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.clearRect(0, 0, CW, CH);
  if (WV.sv) { const s = WV.sv, kz = z / s.z; x.imageSmoothingEnabled = true; x.drawImage(SL, dpr * (v.x - s.x * kz), dpr * (v.y - s.y * kz), CW * kz, CH * kz); }
  // 3) прибой — каждый кадр (плавно)
  if (WV.foam && !(ISWC && gl)) foamLoad();
  if (WV.foam && !(ISWC && gl) && FM.ok && zs > 0.4) {
    WV.fc = (WV.fc || 0) + 1;
    const K = z * dpr > 3.2 ? 3 : z * dpr > 1.7 ? 2 : 1;   // вблизи пена считается в 2–3 раза подробнее — гладкие кромки
    const key = Math.max(0, Math.floor(vx0 / 2) - 2) + ',' + Math.max(0, Math.floor(vy0 / 2) - 2) + ',' + K;
    if (zs >= 0.8 || WV.fc % 2 === 0 || FM.key !== key) foamUpdate(vx0, vy0, vx1, vy1, T, K);   // вдали — через кадр
    if (FM.cv && FM.cv.width) {
      x.setTransform(dpr * z, 0, 0, dpr * z, dpr * v.x, dpr * v.y); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'low';
      x.drawImage(FM.cv, FM.hx * 2, FM.hy * 2, FM.cv.width * 2 / FM.K, FM.cv.height * 2 / FM.K);
      x.setTransform(1, 0, 0, 1, 0, 0);
    }
  }
  if (WV.on && !gl) {
    // 2) зыбь: редкие тонкие линии медленно проявляются, плывут по ветру и тают (цикл 20–30 с)
    x.setTransform(1, 0, 0, 1, 0, 0);
    const lod = zs < 0.4 ? 1 : zs < 0.7 ? 2 : 4, a0 = clamp(0.3 + zs * 0.12, 0.3, 0.55);
    for (const p of WV.pts) {
      if (p.lod >= lod) continue;
      const ph = (T * p.sp + p.ph) % 1, px = p.x + (ph * 22 - 11), py = p.y + (ph * 22 - 11) * WIND[1] / WIND[0];
      if (px < vx0 - 80 || px > vx1 + 80 || py < vy0 - 30 || py > vy1 + 30) continue;
      const a = Math.sin(Math.PI * ph); if (a < 0.05) continue;
      const w = clamp(62 * p.sz * z, 34, 170) * dpr, h = w * 24 / 160;
      x.save(); x.translate(dpr * (v.x + px * z), dpr * (v.y + py * z)); x.rotate(p.rot);
      x.globalAlpha = a * a * a0; x.drawImage(WV.spr.swell[p.f], -w / 2, -h / 2, w, h); x.restore();
    }
    x.globalAlpha = 1;
  }
}
if (!HEADLESS) requestAnimationFrame(waveFrame);

