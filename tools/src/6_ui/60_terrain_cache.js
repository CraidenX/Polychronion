// J3: рельеф и деревья вблизи — кэш кусков. Карта делится на квадраты 256×256 px экрана на ступени приближения (3×, 6×, 12×);
// спрайты квадрата рисуются один раз в свой холст, дальше выводятся готовые холсты (между ступенями — масштабирование ближайшей сверху).
// Кусков вне кадра не строим, далёкие освобождаются (не больше TCH.MAX). Отсев мелочи: купы — от 3×, одиночные деревья и кусты — от 5×.
// J3/K1: рельеф и деревья вблизи — кэш кусков. Квадраты 256×256 px экрана на ступенях 3×, 6×, 12×; кусок рисуется один раз и дальше выводится готовым.
// K1: куски строятся в фоновом потоке (Web Worker + OffscreenCanvas: своя копия атласа, подкраска под землю, отрисовка); не больше 4 новых заказов
// за кадр, остальные — в очереди по удалённости от центра экрана; заранее готовятся соседние ступени (ближе и дальше) и кольцо у краёв экрана.
// Пока куска нужной ступени нет — растянутые куски соседних ступеней (сколько есть), а если нет ничего — живая отрисовка: пустых квадратов нет.
// Без Worker/OffscreenCanvas — построение в основном потоке в паузах между кадрами. Отсев мелочи: купы — от 3×, одиночные деревья и кусты — от 5×.
const TCH = { vis: new Set(), m: new Map(), use: 0, MAX: 640, P: 256, LV: [3, 6, 12, 24], pend: new Set(), q: [], w: null, wst: 0, pre: 0, preN: 0,
  FBL: 0.5, fb: new Map(), fbCv: null, lvT: 0, lastL: 0, FADE: 250, sub: 0, empty: 0 };
// AG1: запасной слой светотени гор (политическая) на всю карту в половинном разрешении: куски ступени 0,5 из фонового потока, собранные в один холст.
// Готовится на титуле; рисуется под точными кусками на любом приближении — горы видны с первого кадра и одинаковы на всех ступенях
function fbCompose() {
  const CS = TCH.P / TCH.FBL, CW = Math.ceil(MAPINFO.W / CS), CH = Math.ceil(MAPINFO.H / CS);
  if (TCH.fb.size < CW * CH) return;
  const c = document.createElement('canvas'); c.width = Math.ceil(MAPINFO.W * TCH.FBL); c.height = Math.ceil(MAPINFO.H * TCH.FBL); const x = c.getContext('2d');
  for (const [k, bm] of TCH.fb) { const [, , cx, cy] = k.split(':').map(Number); x.drawImage(bm, 1, 1, TCH.P, TCH.P, cx * TCH.P, cy * TCH.P, TCH.P, TCH.P); }
  TCH.fbCv = c; scheduleVector();
}
function fbReq() {   // заказать недостающие куски запасного слоя (по 6 за раз)
  if (TCH.fbCv || TCH.wst !== 2 || !TCH.lsReady) return false; const CS = TCH.P / TCH.FBL, CW = Math.ceil(MAPINFO.W / CS), CH = Math.ceil(MAPINFO.H / CS); let n = 0;
  for (let cy = 0; cy < CH; cy++) for (let cx = 0; cx < CW; cx++) { const key = TCH.FBL + ':' + FSH + ':' + cx + ':' + cy; if (TCH.fb.has(key) || TCH.pend.has(key)) continue; if (n >= 6 || TCH.pend.size > 8) return true; TCH.pend.add(key); TCH.w.postMessage({ t: 'build', key, L: TCH.FBL, f: FSH, cx, cy, P: TCH.P }); n++; }
  return true;
}
function fbDraw(ctx, dpr, v, z, clip, a) {   // запасной слой (весь или в прямоугольнике экрана clip)
  const c = TCH.fbCv; if (!c) return false; const k = dpr * z / TCH.FBL;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = a; ctx.imageSmoothingEnabled = true; if (clip) { ctx.beginPath(); ctx.rect(clip[0], clip[1], clip[2], clip[3]); ctx.clip(); }
  ctx.drawImage(c, dpr * v.x, dpr * v.y, c.width * k, c.height * k); ctx.restore(); return true;
}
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
function hiRegion(ctx, X0, Y0, X1, Y1, clip, k, dpr, v) {   // участок дальних плиток (HI, с впечатанным рельефом) в прямоугольник экрана clip
  if (!HI.idx) return false; const T = HI.idx.T; let ok = true;
  ctx.save(); ctx.beginPath(); ctx.rect(clip[0], clip[1], clip[2], clip[3]); ctx.clip();
  for (let ty = Math.floor(Y0 / T); ty <= Math.floor((Y1 - 1e-6) / T); ty++) for (let tx = Math.floor(X0 / T); tx <= Math.floor((X1 - 1e-6) / T); tx++) {
    const key = tx + '_' + ty; if (!HI.has.has(key)) continue; let e = HI.img.get(key);
    if (!e) { const im = new Image(); e = { im, ok: false }; im.onload = () => { (im.decode ? im.decode() : Promise.resolve()).catch(() => {}).then(() => { e.ok = true; scheduleVector(); }); }; im.src = HI.dir + '/' + key + '.jpg'; HI.img.set(key, e); }   // из кэша браузера
    e.use = ++HI.use; if (!e.ok) { ok = false; continue; }
    const iw = e.im.naturalWidth / 2, ih = e.im.naturalHeight / 2; ctx.drawImage(e.im, dpr * v.x + tx * T * k, dpr * v.y + ty * T * k, iw * k, ih * k); }
  ctx.restore(); return ok;
}
function tchBuild(L, f, cx, cy) {   // построение куска в основном потоке (запасной путь)
  const P = TCH.P, CS = P / L, X0 = cx * CS, Y0 = cy * CS, X1 = X0 + CS, Y1 = Y0 + CS, Mx = 150, q = [];
  const g = ICO.sg; for (let gy = Math.floor((Y0 - 30) / ICO.CELL); gy <= Math.floor((Y1 + Mx) / ICO.CELL); gy++) for (let gx = Math.floor((X0 - Mx) / ICO.CELL); gx <= Math.floor((X1 + Mx) / ICO.CELL); gx++) { const a = g.get(gy * ICO.cw + gx); if (a) for (const o of a) if (!o.lm && tchShow(o, f)) q.push(o); }
  q.sort((a, b) => a.y - b.y);
  const cv = document.createElement('canvas'); cv.width = cv.height = P + 2; const c = cv.getContext('2d');   // запас 1 px по краям — без швов при масштабировании
  c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.setTransform(L, 0, 0, L, 1 - X0 * L, 1 - Y0 * L);
  const e0 = 1 / L; for (const m of q) spriteDraw(c, m, L, X0 - e0, Y0 - e0, X1 + e0, Y1 + e0);
  if (f === FSH) { c.setTransform(1, 0, 0, 1, 0, 0); const im = c.getImageData(0, 0, P + 2, P + 2); shadePx(im.data); c.putImageData(im, 0, 0); }   // AD2
  return { cv, use: 0 };
}
// фоновый поток: исходник — функция ниже (самодостаточная), запускается из Blob
function tchWorkerMain() {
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
    for (const m of q) sprite(c, m, L, X0 - e0, Y0 - e0, X1 + e0, Y1 + e0);
    if (LSOFT) { c.globalCompositeOperation = 'destination-in'; c.drawImage(LSOFT, X0 - e0, Y0 - e0, CS + 2 * e0, CS + 2 * e0, X0 - e0, Y0 - e0, CS + 2 * e0, CS + 2 * e0); c.globalCompositeOperation = 'source-over'; }   // P3: всё — в пределах видимой суши
    if (f === 0.5) { c.setTransform(1, 0, 0, 1, 0, 0); const im = c.getImageData(0, 0, P + 2, P + 2), d = im.data;   // AD2: светотень — серый кусок готовится здесь, один раз
      for (let o = 0; o < d.length; o += 4) { const a = d[o + 3]; if (!a) continue; const g = (d[o] * 0.2126 + d[o + 1] * 0.7152 + d[o + 2] * 0.0722) / 255 * 0.8; d[o] = d[o + 1] = d[o + 2] = 0; d[o + 3] = a * (1 - g) * 0.5; }
      c.putImageData(im, 0, 0); }
    return cv.transferToImageBitmap();
  }
  onmessage = e => {
    const d = e.data;
    if (d.t === 'init') {
      A = d.atlas; S = d.sets; TONES = d.tones; CELL = d.cell; CW = d.cw;
      const ac = new OffscreenCanvas(A.width, A.height); AD = ac.getContext('2d', { willReadFrequently: true }); AD.drawImage(A, 0, 0);
      G = new Map(); for (const o of d.items) { const k = Math.floor(o.y / CELL) * CW + Math.floor(o.x / CELL); let a = G.get(k); if (!a) G.set(k, a = []); a.push(o); }
      const keys = [], seen = new Set(); for (const o of d.items) { const k = o.set + ':' + o.v + ':' + o.tone; if (!seen.has(k)) { seen.add(k); keys.push(o); } }
      let i = 0; const step = () => { const t0 = performance.now(); while (i < keys.length && performance.now() - t0 < 30) { const o = keys[i++]; tint(o.set, o.v, o.tone); } postMessage({ t: 'pre', i, n: keys.length }); if (i < keys.length) setTimeout(step, 0); };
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
    const url = URL.createObjectURL(new Blob(['(' + tchWorkerMain.toString() + ')()'], { type: 'text/javascript' })), w = new Worker(url);
    w.onmessage = e => { const d = e.data;
      if (d.t === 'done') { TCH.pend.delete(d.key); if (d.key.startsWith(TCH.FBL + ':')) { TCH.fb.set(d.key, d.bm); fbCompose(); return; }   // AG1: запасной слой светотени
        const vis = TCH.vis.has(d.key); TCH.m.set(d.key, { cv: d.bm, use: ++TCH.use, t0: vis ? performance.now() : 0 }); if (vis) scheduleVector(); }
      else if (d.t === 'fail') { TCH.pend.delete(d.key); TCH.wst = -1; }
      else if (d.t === 'pre') { TCH.pre = d.i; TCH.preN = d.n; } };
    w.onerror = () => { TCH.wst = -1; };
    createImageBitmap(atlas).then(bm => {
      const it = items.map(o => ({ x: o.x, y: o.y, w: o.w, set: o.set, v: o.v, tone: o.tone, c: o.c ? 1 : 0, kd: o.kd }));
      w.postMessage({ t: 'init', atlas: bm, sets: Object.fromEntries(Object.entries(sets).map(([k, s]) => [k, { r: s.r, anchor: s.anchor, tint: s.tint || null }])), tones, items: it, cell: ICO.CELL, cw: ICO.cw }, [bm]);
      TCH.w = w; TCH.wst = 2;
    }).catch(() => { TCH.wst = -1; });
  } catch (e) { TCH.wst = -1; }
}
function tchSea() {   // маска моря (размытая) — в фоновый поток, как только готова; P3: мягкая маска суши (landsoft.png) — тоже
  if (TCH.wst === 2 && !TCH.lsSent) { TCH.lsSent = true; fetch('landsoft.png').then(r => r.blob()).then(b => createImageBitmap(b)).then(bm => { TCH.w.postMessage({ t: 'lsoft', bm }, [bm]); TCH.lsReady = true; for (const k of [...TCH.m.keys()]) TCH.m.delete(k); scheduleVector(); }).catch(() => {}); }
  if (TCH.wst !== 2 || TCH.seaSent || !WV.mask) return; TCH.seaSent = true;
  createImageBitmap(seaBlur()).then(bm => TCH.w.postMessage({ t: 'sea', sea: bm, k: seaBlur().width / MAPINFO.W }, [bm])).catch(() => {});
}
function tchPump() {   // очередь заказов: не больше 4 новых за кадр, в работе — не больше 12
  if (TCH.wst !== 2) return; let n = 0;
  TCH.q.sort((a, b) => a[0] - b[0]);
  while (TCH.q.length && n < 4 && TCH.pend.size < 12) { const [, L, f, cx, cy, key] = TCH.q.shift(); if (TCH.m.has(key) || TCH.pend.has(key)) continue; TCH.pend.add(key); TCH.w.postMessage({ t: 'build', key, L, f, cx, cy, P: TCH.P }); n++; }
}
// AB4: куски деревьев заранее, в простое фонового потока: на титуле — вокруг стартового вида (Константинополь), в игре — от камеры наружу.
// Не больше 60 % кэша, чтобы не вытеснять видимые
function tchIdle() {
  setTimeout(tchIdle, 200);
  if (TCH.wst === 2) tchSea();
  if (TCH.wst === 2 && TCH.lsReady && ICO.st === 2 && TSP.st === 2 && !document.hidden && fbReq()) return;   // AG1: сначала запасной слой
  if (TCH.wst === 2 && TCH.q.length && !document.hidden) { tchPump(); return; }   // очередь вида (видимые, запас за краем, цель колеса) — отправлять и в покое: кадров нет, а очередь стояла бы
  if (TCH.wst !== 2 || !TCH.lsReady || !TCH.seaSent || ICO.st !== 2 || TSP.st !== 2 || TCH.q.length || TCH.pend.size > 2 || TCH.m.size >= TCH.MAX * 0.6 || document.hidden) return;
  const inGame = G && !$('app').classList.contains('hidden'), v = UI.view, w = $('mapwrap');
  let cx, cy, L = 3, f = 1;
  if (inGame && w && w.clientWidth) { cx = (w.clientWidth / 2 - v.x) / v.z; cy = (w.clientHeight / 2 - v.y) / v.z; const k = Math.min(2, devicePixelRatio || 1) * v.z; if (geoU(v.z) > 0) L = tchLv(k); f = UI.mapMode === 'pol' ? FSH : 1; }
  else { const p = MAPINFO.pos && MAPINFO.pos.konst, tl = document.getElementById('tload'); if (!p || !tl || !tl.classList.contains('done')) return;   // титул: только когда он готов (не мешать запуску)
    // AG3: стартовый вид (Город) — все три ступени и оба режима: экран вокруг Города в масштабе каждой ступени
    const dp = Math.min(2, devicePixelRatio || 1), Wd = innerWidth, Hd = innerHeight; let n = 0;
    for (const f2 of [1, FSH]) for (const L2 of TCH.LV) { if (!tchLvOk(L2, dp)) continue; const zz = L2 / dp, CS2 = TCH.P / L2, hw = Wd / 2 / zz * 1.2, hh = Hd / 2 / zz * 1.2;
      for (let Y = Math.floor((p[1] - hh) / CS2); Y <= Math.floor((p[1] + hh) / CS2); Y++) for (let X = Math.floor((p[0] - hw) / CS2); X <= Math.floor((p[0] + hw) / CS2); X++) {
        const key = L2 + ':' + f2 + ':' + X + ':' + Y; if (TCH.m.has(key) || TCH.pend.has(key)) continue; if (n >= 3 || TCH.m.size >= TCH.MAX * 0.6) return;
        TCH.pend.add(key); TCH.w.postMessage({ t: 'build', key, L: L2, f: f2, cx: X, cy: Y, P: TCH.P }); TCH.idleN = (TCH.idleN || 0) + 1; n++; } }
    return; }
  // AG3: в игре — сначала экран вокруг камеры на всех трёх ступенях (ближайшая к текущей — первой): приближение к центру застаёт куски готовыми
  if (inGame) { const dp = Math.min(2, devicePixelRatio || 1), Wd = w.clientWidth, Hd = w.clientHeight; let n = 0;
    for (const L2 of [...TCH.LV].sort((a, b) => Math.abs(Math.log(a / L)) - Math.abs(Math.log(b / L)))) { if (!tchLvOk(L2, dp)) continue; const zz = Math.max(v.z, L2 / dp / 1.41), CS2 = TCH.P / L2, hw = Wd / 2 / zz * 1.8, hh = Hd / 2 / zz * 1.8;   // с запасом 40 % за краем
      for (const f2 of f === 1 && L2 * 1.41 / dp >= LADDER.detail - 0.5 ? [1, 2] : [f])   // «Местность»: с 5× — и слой мелких деталей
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
function terrainLive(ctx, vx0, vy0, vx1, vy1, z, dpr, v) {
  if (PERF.on && ICO.sg && geoU(z) > 0) { let n = 0; const g = ICO.sg;   // AB4: деревьев в кадре (для панели F9)
    for (let gy = Math.floor(vy0 / ICO.CELL); gy <= Math.floor(vy1 / ICO.CELL); gy++) for (let gx = Math.floor(vx0 / ICO.CELL); gx <= Math.floor(vx1 / ICO.CELL); gx++) { const a = g.get(gy * ICO.cw + gx); if (a) for (const o of a) if (o.set.charCodeAt(0) === 116 && o.set.startsWith('tree_') && o.x >= vx0 && o.x <= vx1 && o.y >= vy0 && o.y <= vy1 && (UI.mapMode !== 'pol' || !o.kd)) n++; }
    PERF.trees = n; } else if (PERF.on) PERF.trees = 0;
  if (geoU(z) <= 0) TCH.q.length = 0;   // ступени кусков не видны: старая очередь (прежнего вида) не должна держать сборку в простое
  tchTarget(vx0, vy0, vx1, vy1, z, dpr);   // AG3: куски для приближения, к которому идёт камера
  if (UI.mapMode === 'pol') { const a = Math.min(1, geoU(z) * 8); if (a < 1) fbDraw(ctx, dpr, v, z, null, 1 - a); return terrainLiveF(ctx, vx0, vy0, vx1, vy1, z, dpr, v, FSH, 1, true); }   // AG1: запасная светотень — на любом приближении   // Y5: снежные хребты и уникальные горы — только светотень   // W3: только снежные хребты
  const aD = fadeIn(z, LADDER.detail);   // W1: с 5× — мелкие детали (переход 4,5–5,5×: поверх куска без них)
  if (aD < 0.99) terrainLiveF(ctx, vx0, vy0, vx1, vy1, z, dpr, v, 1, 1);
  if (aD > 0.01) terrainLiveF(ctx, vx0, vy0, vx1, vy1, z, dpr, v, 2, aD);
}
// AG3: при вращении колеса — куски для целевого приближения (вид после шага: точка под курсором стоит на месте), сразу после видимых
const tchLv = k => k <= 3 * 1.41 ? 3 : k <= 6 * 1.41 ? 6 : k <= 12 * 1.41 ? 12 : 24;   // 24 — экраны с плотностью ×1,5–2 на ×12–16
const tchLvOk = (L, dp) => L / 1.41 <= dp * MAXZ;   // ступень достижима на этом экране (×24 — только при плотности > 1,05)
function tchTarget(vx0, vy0, vx1, vy1, z, dpr) {
  TCH.tq = null; if (TCH.wst !== 2 || !ZA.raf || Math.abs(Math.log(ZA.zt / z)) < 0.01 || geoU(ZA.zt) <= 0) return;
  const zt = ZA.zt, Wd = (vx1 - vx0) * z, Hd = (vy1 - vy0) * z, X0 = ZA.mx - ZA.cx / zt, Y0 = ZA.my - ZA.cy / zt, X1 = X0 + Wd / zt, Y1 = Y0 + Hd / zt;
  TCH.tq = { L: tchLv(dpr * zt), f: UI.mapMode === 'pol' ? FSH : 1, f2: UI.mapMode !== 'pol' && fadeIn(zt, LADDER.detail) > 0.01, X0, Y0, X1, Y1 };
  if (geoU(z) <= 0) { TCH.q.length = 0; tchWantT(); tchPump(); }   // ещё дальше порога: terrainLiveF не идёт — заказать здесь
}
function tchWantT() { const t = TCH.tq; if (!t) return; const CS = TCH.P / t.L, mx = (t.X0 + t.X1) / 2, my = (t.Y0 + t.Y1) / 2;
  for (const f of t.f2 ? [t.f, 2] : [t.f])
  for (let cy = Math.floor(t.Y0 / CS); cy <= Math.floor(t.Y1 / CS); cy++) for (let cx = Math.floor(t.X0 / CS); cx <= Math.floor(t.X1 / CS); cx++) { const key = t.L + ':' + f + ':' + cx + ':' + cy; if (!TCH.m.has(key) && !TCH.pend.has(key) && !TCH.q.some(q => q[5] === key)) TCH.q.push([5e4 + Math.hypot((cx + 0.5) * CS - mx, (cy + 0.5) * CS - my), t.L, f, cx, cy, key]); } }
function terrainLiveF(ctx, vx0, vy0, vx1, vy1, z, dpr, v, f, alpha, shade) {
  const u = geoU(z); if (u <= 0 || ICO.st !== 2 || TSP.st !== 2) return;
  tchSea();
  const k = dpr * z, P = TCH.P, LV = TCH.LV,   /* отсев мелочи по масштабу отключён: деревья и кусты не появляются и не исчезают при приближении */ L = tchLv(k), W2 = TCH.wst === 2;
  const now = performance.now(); if (f === 1 || shade) { if (TCH.lastL && TCH.lastL !== L) TCH.lvT = now; TCH.lastL = L; TCH.sub = 0; TCH.empty = 0; }   // AG2: смена ступени — новая проявляется за 250 мс
  ctx.save(); ctx.setTransform(k, 0, 0, k, dpr * v.x, dpr * v.y); ctx.globalAlpha = Math.min(1, u * 8) * alpha;
  if (!shade) modelsDraw(ctx, vx0, vy0, vx1, vy1);   // модели (Афон) — земля под спрайтами, живьём (монастыри меняются по ходу игры)
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  const t0 = performance.now(), mx = (vx0 + vx1) / 2, my = (vy0 + vy1) / 2;
  const ga = ctx.globalAlpha; let fading = false;
  const put = (Lq, fq, cx, cy, clip) => {   // вывести кусок ступени Lq; clip — прямоугольник экрана (подмена с другой ступени)
    const e = TCH.m.get(Lq + ':' + fq + ':' + cx + ':' + cy); if (!e) return false; e.use = ++TCH.use;
    const CS = P / Lq, sx = dpr * v.x + cx * CS * k, sy = dpr * v.y + cy * CS * k, sz = CS * k;
    const x0 = Math.round(sx), y0 = Math.round(sy), x1 = Math.round(sx + sz), y1 = Math.round(sy + sz);
    if (clip) { ctx.save(); ctx.beginPath(); ctx.rect(clip[0], clip[1], clip[2], clip[3]); ctx.clip(); }
    ctx.drawImage(e.cv, 1, 1, P, P, x0, y0, x1 - x0, y1 - y0); if (clip) ctx.restore(); return true; };
  const want = (Lq, fq, cx, cy, pr) => { const key = Lq + ':' + fq + ':' + cx + ':' + cy; if (!TCH.m.has(key) && !TCH.pend.has(key)) TCH.q.push([pr, Lq, fq, cx, cy, key]); };
  if (W2) TCH.q.length = 0;   // очередь — заново каждый кадр (по текущему виду)
  const CS = P / L, cx0 = Math.floor(vx0 / CS), cy0 = Math.floor(vy0 / CS), cx1 = Math.floor(vx1 / CS), cy1 = Math.floor(vy1 / CS), list = [];
  for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) list.push([Math.hypot((cx + 0.5) * CS - mx, (cy + 0.5) * CS - my), cx, cy]);
  if (W2) {   // запас за краем экрана: ~40 % вида с каждой стороны (не меньше куска) — после видимых и цели колеса
    const mxg = Math.max(CS, (vx1 - vx0) * 0.4), myg = Math.max(CS, (vy1 - vy0) * 0.4), X0 = Math.max(0, Math.floor((vx0 - mxg) / CS)), Y0 = Math.max(0, Math.floor((vy0 - myg) / CS)), X1 = Math.floor((vx1 + mxg) / CS), Y1 = Math.floor((vy1 + myg) / CS);
    for (let cy = Y0; cy <= Y1; cy++) for (let cx = X0; cx <= X1; cx++) if (cx < cx0 || cx > cx1 || cy < cy0 || cy > cy1) want(L, f, cx, cy, 6e4 + Math.hypot((cx + 0.5) * CS - mx, (cy + 0.5) * CS - my));
  }
  list.sort((a, b) => a[0] - b[0]); let pending = false; if (!TCH.visF || TCH.visF !== VEC.frameN) { TCH.vis.clear(); TCH.visF = VEC.frameN; }
  for (const [d, cx, cy] of list) {
    const key = L + ':' + f + ':' + cx + ':' + cy; TCH.vis.add(key);
    if (!TCH.m.has(key)) {
      if (W2) want(L, f, cx, cy, d);
      else if (performance.now() - t0 < 12 || !TCH.m.size) TCH.m.set(key, tchBuild(L, f, cx, cy));
    }
    const e0 = TCH.m.get(key), fa = e0 ? (now - Math.max(e0.t0 || 0, TCH.lvT)) / TCH.FADE : 0;   // AG2: свежий кусок (или новая ступень) — поверх подмены, проявляясь
    if (e0 && fa >= 1) { put(L, f, cx, cy); continue; }
    if (!e0) pending = true; else fading = true;
    const sx = dpr * v.x + cx * CS * k, sy = dpr * v.y + cy * CS * k, clip = [Math.round(sx), Math.round(sy), Math.round(sx + CS * k) - Math.round(sx), Math.round(sy + CS * k) - Math.round(sy)];
    const fw = e0 ? Math.max(0, fa * fa * (3 - 2 * fa)) : 0; ctx.globalAlpha = ga;   // AG2: подмена — непрозрачна, новый кусок проявляется поверх (при «уходящей» подмене на середине перехода сквозь горы просвечивала земля — мерцание)
    let any = false;   // подмена: куски соседних ступеней (ближайшая первой), сколько есть
    for (const L2 of [...LV].sort((a, b) => Math.abs(Math.log(a / L)) - Math.abs(Math.log(b / L)))) { if (L2 === L) continue;
      const C2 = P / L2, ya = Math.floor(cy * CS / C2), yb = Math.floor(((cy + 1) * CS - 1e-6) / C2), xa = Math.floor(cx * CS / C2), xb = Math.floor(((cx + 1) * CS - 1e-6) / C2);
      for (const f2 of [f]) { let got = 0; for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) if (put(L2, f2, x, y, clip)) got++; if (got) { any = true; break; } }
      if (any) break; }
    if (!any && shade) any = fbDraw(ctx, dpr, v, z, clip, ctx.globalAlpha);   // AG1: запасной слой светотени
    if (!any && !shade) { any = true;   // нет ничего (AD2: в политической — ждём готовый серый кусок, без живой отрисовки) — участок дальней плитки (там рельеф и деревья уже впечатаны): одна копия вместо живой отрисовки
      const X0 = cx * CS, Y0 = cy * CS; if (true) {   // живьём — так же, как будет выглядеть готовый кусок (дальняя плитка давала «мигание» другой земли)
        ctx.save(); ctx.beginPath(); ctx.rect(clip[0], clip[1], clip[2], clip[3]); ctx.clip(); ctx.setTransform(k, 0, 0, k, dpr * v.x, dpr * v.y);   // и плитки нет — живьём
        const g = ICO.sg, q = [];
        for (let gy = Math.floor((Y0 - 30) / ICO.CELL); gy <= Math.floor((Y0 + CS + 150) / ICO.CELL); gy++) for (let gx = Math.floor((X0 - 150) / ICO.CELL); gx <= Math.floor((X0 + CS + 150) / ICO.CELL); gx++) { const a = g.get(gy * ICO.cw + gx); if (a) for (const o of a) if (!o.lm && tchShow(o, f)) q.push(o); }
        q.sort((a, b) => a.y - b.y); for (const m of q) spriteDraw(ctx, m, k, X0, Y0, X0 + CS, Y0 + CS); ctx.restore(); }
    }
    if (any) TCH.sub++; else TCH.empty++;
    if (e0) { ctx.globalAlpha = ga * fw; put(L, f, cx, cy); } ctx.globalAlpha = ga;
  }
  if (W2) {   // заранее: целевое приближение (колесо), кольцо у краёв экрана и соседние ступени (на шаг ближе и дальше) для того же вида
    if (TCH.tq && (TCH.tq.f === f || f === 2)) tchWantT();
    for (let cy = cy0 - 1; cy <= cy1 + 1; cy++) for (let cx = cx0 - 1; cx <= cx1 + 1; cx++) if (cy < cy0 || cy > cy1 || cx < cx0 || cx > cx1) want(L, f, cx, cy, 1e5 + Math.hypot((cx + 0.5) * CS - mx, (cy + 0.5) * CS - my));
    for (const L2 of LV) { if (L2 === L || Math.abs(Math.log2(L2 / L)) > 1.01 || !tchLvOk(L2, dpr)) continue; const C2 = P / L2, f2 = f;
      for (let cy = Math.floor(vy0 / C2); cy <= Math.floor(vy1 / C2); cy++) for (let cx = Math.floor(vx0 / C2); cx <= Math.floor(vx1 / C2); cx++) want(L2, f2, cx, cy, 2e5 + Math.hypot((cx + 0.5) * C2 - mx, (cy + 0.5) * C2 - my)); }
    tchPump();   // AD3: очередь и заготовки не держат карту в перерисовке — только недостающие видимые куски
  }
  ctx.restore();
  if (pending || fading) scheduleVector();
  if (TCH.m.size > TCH.MAX) { const old = [...TCH.m.entries()].sort((a, b) => a[1].use - b[1].use).slice(0, TCH.m.size - TCH.MAX); for (const [kk, e] of old) { if (e.cv.close) e.cv.close(); TCH.m.delete(kk); } }
}
// Гладкая заливка держав вблизи: участок карты [X0..X1)×[Y0..Y1) в S раз подробнее. Для каждой «категории» (суша державы,
// река, значок горы, лес, внешние земли) берётся маска 0/1, слегка размывается и интерполируется по подпикселям, а затем
// снова делается чёткой (крутой порог) — так кромки рек, берегов и гор становятся плавными кривыми, а не квадратами пикселей.
function sharpFill(X0, Y0, X1, Y1, S, geo) {   // geo — режим «Местность»: только реки
  const W = PIX.w, ids = PIX.ids, pr = PIX.provReg, pc = PIX.pCol, po = PIX.pOwn, mt = PIX.mtn, outer = PIX.outer, pf = PIX.pFree;
  const rw = X1 - X0 + 2, rh = Y1 - Y0 + 2, n = rw * rh;   // с запасом в 1 пиксель по краям
  const F = new Float32Array(n), Rv = new Float32Array(n), Mo = new Float32Array(n), Fo = new Float32Array(n), Ou = new Float32Array(n), col = new Int32Array(n).fill(-1);
  for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
    const gx = X0 + x - 1, gy = Y0 + y - 1, j = y * rw + x; if (gx < 0 || gy < 0 || gx >= W || gy >= PIX.h) continue;
    const i = gy * W + gx, v = ids[i];
    if (false && mt && mt[i] === 2) Rv[j] = 1;   // J5: реки вблизи — линиями (riversSmall), растровый слой рек отключён   // реки — сплошные, и за краем игровой зоны (поверх вуали): иначе большие реки «рвутся» на границе зоны
    if (!v) { if (outer && outer[i]) Ou[j] = 1; continue; }
    if (geo) continue;
    if (pr[v] < 0 || po[v] < 0) continue;
    F[j] = 1; col[j] = v; const m = mt && mt[i] && !pf[v];
    if (m) { if (mt[i] === 3) Fo[j] = 1; else if (mt[i] === 1) Mo[j] = 1; }
  }
  const blur = a => { const t = new Float32Array(n), o = new Float32Array(n);   // [1 2 1]⊗[1 2 1] / 16
    for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) { const j = y * rw + x; t[j] = (a[j - (x > 0)] + 2 * a[j] + a[j + (x < rw - 1)]) / 4; }
    for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) { const j = y * rw + x; o[j] = (t[j - (y > 0) * rw] + 2 * t[j] + t[j + (y < rh - 1) * rw]) / 4; }
    return o; };
  const Fb = blur(F), Rb = blur(Rv), Mb = blur(Mo), Fob = blur(Fo), Oub = blur(Ou);
  const ow = (X1 - X0) * S, oh = (Y1 - Y0) * S, cv = (PIX.sk && PIX.sk.cv) || document.createElement('canvas');
  if (cv.width !== ow || cv.height !== oh) { cv.width = ow; cv.height = oh; }
  const cx = cv.getContext('2d'), im = cx.createImageData(ow, oh), d = im.data, e = 0.09, A0 = 190, AR = 20, AM = TSP.st === 2 ? Math.min(UI.ridgeA, 50) : UI.ridgeA, AF = 115;   // нарисованный рельеф — под лёгким оттенком державы
  // свои значки (горы, деревья): в «Местности» — просто поверх подложки; на политической — под цветом державы (просвечивают, как раньше)
  const useIco = ICO.st === 2 && !geo && UI.ridgeA < 190;   // в «Местности» рельеф и деревья рисуются поверх, каждый кадр (terrainLive)
  let ic = null;
  if (useIco) { const t = PIX.icCv || (PIX.icCv = document.createElement('canvas')); t.width = ow; t.height = oh; const tc = t.getContext('2d'); icoDraw(tc, X0, Y0, X1, Y1, S); ic = tc.getImageData(0, 0, ow, oh).data; }
  const crisp = t => t <= 0.5 - e ? 0 : t >= 0.5 + e ? 1 : (t = (t - 0.5 + e) / (2 * e), t * t * (3 - 2 * t));
  for (let oy = 0; oy < oh; oy++) {
    const fy = (oy + 0.5) / S + 0.5, y0 = Math.floor(fy), ay = fy - y0;   // +1 запас −0,5 центр пикселя
    for (let ox = 0; ox < ow; ox++) {
      const fx = (ox + 0.5) / S + 0.5, x0 = Math.floor(fx), ax = fx - x0, j = y0 * rw + x0;
      const bl = a => (a[j] * (1 - ax) + a[j + 1] * ax) * (1 - ay) + (a[j + rw] * (1 - ax) + a[j + rw + 1] * ax) * ay;
      const o = (oy * ow + ox) * 4, f = geo ? 0 : crisp(bl(Fb)), rv = crisp(bl(Rb));
      if (rv > 0) {   // река — своим чётким цветом (а не размытой подложкой), с чуть более тёмной кромкой; деревья и горы — поверх реки, как в подложке
        const edge = 1 - Math.abs(rv * 2 - 1); let r0 = 56 - 22 * edge, g0 = 104 - 26 * edge, b0 = 150 - 30 * edge, a0 = 245 * rv / 255;
        if (ic && ic[o + 3]) {
          let ir = ic[o], ig = ic[o + 1], ib = ic[o + 2]; const pv = col[j] >= 0 ? col[j] : col[j + 1] >= 0 ? col[j + 1] : col[j + rw];
          if (!geo && pv >= 0 && pc[pv] && !pf[pv]) { const t = AM / 255, cc = pc[pv]; ir = ir * (1 - t) + cc[0] * t; ig = ig * (1 - t) + cc[1] * t; ib = ib * (1 - t) + cc[2] * t; }   // тот же оттенок державы, что у остальных значков
          const ia = ic[o + 3] / 255, oa = ia + a0 * (1 - ia); r0 = (ir * ia + r0 * a0 * (1 - ia)) / oa; g0 = (ig * ia + g0 * a0 * (1 - ia)) / oa; b0 = (ib * ia + b0 * a0 * (1 - ia)) / oa; a0 = oa; }
        d[o] = r0; d[o + 1] = g0; d[o + 2] = b0; d[o + 3] = a0 * 255; continue;
      }
      if (f > 0) {
        // цвет — ближайшего пикселя державы (на стыке держав цвет меняется резко — его закрывает векторная граница)
        // цвет — «голосование» четырёх соседних пикселей с весами по расстоянию: стык держав идёт плавной кривой, а не ступеньками
        let c = col[j], c1 = col[j + 1], c2 = col[j + rw], c3 = col[j + rw + 1];
        if (c !== c1 || c !== c2 || c !== c3) {
          const w0 = (1 - ax) * (1 - ay), w1 = ax * (1 - ay), w2 = (1 - ax) * ay, w3 = ax * ay, cs = [c, c1, c2, c3], ws = [w0, w1, w2, w3]; let best = -1, bw = -1;
          for (let q = 0; q < 4; q++) { const cq = cs[q]; if (cq < 0) continue; let t = 0; for (let r = 0; r < 4; r++) if (cs[r] === cq) t += ws[r]; if (t > bw) { bw = t; best = cq; } }
          c = best;
        }
        if (c < 0) continue;
        const cc = pc[c]; let a = A0;
        if (pf[c]) { const gx = X0 + ox / S, gy = Y0 + oy / S; a = ((gx + gy) % 10 < 1 || (gx - gy + 99999) % 10 < 1) ? 120 : 0; }
        else if (!useIco) { const mm = crisp(bl(Mb)), fo = crisp(bl(Fob)); a = a + (AF - a) * fo; a = a + (AM - a) * mm; }
        if (ic && ic[o + 3]) {   // значок под цветом державы: цвет державы — полупрозрачный слой над резким значком
          const ia = ic[o + 3] / 255, af = (AM / 255) * f, oa = af + ia * (1 - af);
          d[o] = (cc[0] * af + ic[o] * ia * (1 - af)) / oa; d[o + 1] = (cc[1] * af + ic[o + 1] * ia * (1 - af)) / oa; d[o + 2] = (cc[2] * af + ic[o + 2] * ia * (1 - af)) / oa; d[o + 3] = oa * 255 * (a * f + (255 - a * f) * ia) / 255 / Math.max(1e-3, oa);
          d[o + 3] = Math.min(255, (af + ia * (1 - af)) * 255); continue;
        }
        d[o] = cc[0]; d[o + 1] = cc[1]; d[o + 2] = cc[2]; d[o + 3] = a * f;
      } else { const u = crisp(bl(Oub)); if (u > 0) { d[o] = 118; d[o + 1] = 116; d[o + 2] = 112; d[o + 3] = 175 * u; } }
      if (ic && ic[o + 3] && d[o + 3] === 0) { d[o] = ic[o]; d[o + 1] = ic[o + 1]; d[o + 2] = ic[o + 2]; d[o + 3] = ic[o + 3]; }   // «Местность» и края — значок как есть
    }
  }
  cx.putImageData(im, 0, 0);
  PIX.sk = { cv, X0, Y0, X1, Y1, S, geo, ico: useIco };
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
    if (z * dpr >= 1.15 && HS.idx && !(TSP.st === 2 && geoU(z) >= 1 && HIC.idx)) drawHiTiles(ctx, vx0, vy0, vx1, vy1, toS, HS);   // вблизи — плитки вдвое чётче (в «Местности» с 3× их целиком закрывают чистые)
    // вблизи — подложка без гор и деревьев: их рисует ближний уровень рельефа (плавно, вместе с ним)
    const tt = clamp((z * dpr - 1.8) / 1.6, 0, 1), tA = TSP.st === 2 ? geoU(z) : 0;
    if (tA > 0) { HIC.load(); if (HIC.idx) { ctx.globalAlpha = tA; drawHiTiles(ctx, vx0, vy0, vx1, vy1, toS, HIC); ctx.globalAlpha = 1; } }
    groundDetail(ctx, vx0, vy0, vx1, vy1, z, dpr, v);   // резкая фактура земли при сильном приближении
  } else { ctx.fillStyle = '#808080'; ctx.fillRect(dx0, dy0, dx1 - dx0, dy1 - dy0); }
  // раскраска держав: вблизи — видимая часть в полном разрешении, на отдалении — общий холст вполовину разрешения
  // вблизи — гладкая заливка с подпикселями и резкими значками гор и лесов. Пересчёт дорогой: пока карту двигают, показываем
  // последний готовый чёткий кадр (растянутый), а пересчитываем после остановки. Между 1,8× и 3,4× — плавный переход.
  const zd = z * dpr, shS = clamp(Math.round(zd / 2), 1, 10), shGeo = true, sk = PIX.sk;   // обе карты — на основе «Местности»: политическая — тонировка и цветные границы поверх
  if (zd >= 1.5) icoLoad();
  const shSame = sk && sk.geo === shGeo && sk.ver === PIX.shInv && sk.ico === (ICO.st === 2 && (shGeo || UI.ridgeA < 190));
  const shFits = shSame && sk.S === shS && vx0 >= sk.X0 && vy0 >= sk.Y0 && vx1 <= sk.X1 && vy1 <= sk.Y1;
  const shMoving = performance.now() - (UI.lastMove || 0) < 140, shWant = false;   // чёткий слой отключён: при движении он растягивался и сдвигал вуаль внешних земель на край карты
  if (shWant && !shFits && !shMoving) {
    const G16 = 16;
    const X0 = Math.max(0, Math.floor((vx0 - (vx1 - vx0) * 0.3) / G16) * G16), Y0 = Math.max(0, Math.floor((vy0 - (vy1 - vy0) * 0.3) / G16) * G16);
    const X1 = Math.min(PIX.w, Math.ceil((vx1 + (vx1 - vx0) * 0.3) / G16) * G16), Y1 = Math.min(PIX.h, Math.ceil((vy1 + (vy1 - vy0) * 0.3) / G16) * G16);
    sharpFill(X0, Y0, X1, Y1, shS, shGeo); PIX.sk.ver = PIX.shInv;
  } else if (shWant && !shFits) { clearTimeout(PIX.shT); PIX.shT = setTimeout(scheduleVector, 170); }
  const skNow = PIX.sk, shReady = shWant && skNow && skNow.geo === shGeo && skNow.ver === PIX.shInv;
  const shT = clamp((zd - 1.8) / 1.6, 0, 1), shA = shReady ? (shGeo ? geoU(z) : shT * shT * (3 - 2 * shT)) : 0;   // доля чёткого слоя: «Местность» — коротко 2,6–3,0×, политическая — 1,8–3,4×
  const drawSharp = () => { if (!shA) return; const k = PIX.sk, [sx0, sy0] = toS(k.X0, k.Y0), [sx1, sy1] = toS(k.X1, k.Y1); ctx.globalAlpha = shA; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(k.cv, sx0, sy0, sx1 - sx0, sy1 - sy0); ctx.globalAlpha = 1; };
  const shFull = shA >= 1 && skNow.X0 <= vx0 && skNow.Y0 <= vy0 && skNow.X1 >= vx1 && skNow.Y1 >= vy1;
  if (shFull) drawSharp();   // чёткий кадр закрывает весь экран
  else if (true) {   // обе карты: державы без заливки; земли за краем зоны — сплошная вуаль (вместе с руслами), затем чёткий слой вблизи
    if (false && PIX.ids && PIX.outer) {   // U8: серая вуаль за краем убрана — полоса в сепии и однотонный фон запечены в плитки
      if (!PIX.outerCv) {
        const W = PIX.w, H2 = PIX.h, tw = Math.ceil(W / 2), th = Math.ceil(H2 / 2), c = document.createElement('canvas'); c.width = tw; c.height = th;
        const cx = c.getContext('2d'), im = cx.createImageData(tw, th), d = im.data, ids = PIX.ids, ou = PIX.outer, mt = PIX.mtn;
        const riv = i => mt && (mt[i] === 2 || mt[i + 1] === 2 || mt[i + W] === 2 || mt[i + W + 1] === 2);   // клетка 2×2 с рекой — без вуали: русло видно и издали
        for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) { const i = Math.min(H2 - 2, y * 2) * W + Math.min(W - 2, x * 2); if (!ids[i] && ou[i])   /* реки — линиями поверх вуали: «дыры» по старому руслу давали ступенчатую кайму */ { const o = (y * tw + x) * 4; d[o] = 118; d[o + 1] = 116; d[o + 2] = 112; d[o + 3] = 175; } }
        cx.putImageData(im, 0, 0); PIX.outerCv = c;
      }
      const t = PIX.outerCv, k = t.width / M.W; ctx.drawImage(t, vx0 * k, vy0 * k, (vx1 - vx0) * k, (vy1 - vy0) * k, dx0, dy0, dx1 - dx0, dy1 - dy0);
    }
    drawSharp();
  }
  else if (PIX.ids && PIX.pCol && z >= 1.1) {
    const X0 = Math.floor(vx0), Y0 = Math.floor(vy0), X1 = Math.min(PIX.w, Math.ceil(vx1)), Y1 = Math.min(PIX.h, Math.ceil(vy1));
    const vw = X1 - X0, vh = Y1 - Y0, key = X0 + ',' + Y0 + ',' + vw + ',' + vh;
    if (!PIX.vt) PIX.vt = document.createElement('canvas');
    if (PIX.vtKey !== key) {
      const vt = PIX.vt; if (vt.width !== vw || vt.height !== vh) { vt.width = vw; vt.height = vh; }
      const vc = vt.getContext('2d'), im = vc.createImageData(vw, vh), d = im.data, ids = PIX.ids, pr = PIX.provReg, pc = PIX.pCol, po = PIX.pOwn, mt = PIX.mtn, W = PIX.w;
      for (let y = 0; y < vh; y++) { const row = (Y0 + y) * W + X0; for (let x = 0; x < vw; x++) { const i = row + x, v = ids[i]; if (!v) { if (PIX.outer && PIX.outer[i] && !(mt && mt[i] === 2)) { const o = (y * vw + x) * 4; d[o] = 118; d[o + 1] = 116; d[o + 2] = 112; d[o + 3] = 175; } continue; } if (pr[v] < 0 || po[v] < 0) continue; const m = mt && mt[i] && !PIX.pFree[v], c = pc[v], o = (y * vw + x) * 4; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; const gx = X0 + x, gy = Y0 + y; d[o + 3] = PIX.pFree[v] ? (((gx + gy) % 10 < 1 || (gx - gy + 99999) % 10 < 1) ? 120 : 0) : (m ? (mt[i] === 2 ? 20 : mt[i] === 3 ? 115 : UI.ridgeA) : 190); } }
      vc.putImageData(im, 0, 0); PIX.vtKey = key;
    }
    const [sx0, sy0] = toS(X0, Y0), [sx1, sy1] = toS(X1, Y1);
    ctx.drawImage(PIX.vt, sx0, sy0, sx1 - sx0, sy1 - sy0);
  } else if (PIX.tint) { const t = PIX.tint, k = t.width / M.W; ctx.drawImage(t, vx0 * k, vy0 * k, (vx1 - vx0) * k, (vy1 - vy0) * k, dx0, dy0, dx1 - dx0, dy1 - dy0); }
  PM('подложка, плитки');
  if (false) drawSharp();   // переход и края: чёткий слой поверх быстрого
  const polNow = polA() > 0 && G && G.prov && PIX.ids;
  if (polNow) { PM('подложка, плитки'); polModels(ctx, vx0, vy0, vx1, vy1, z, dpr, v); polFill(ctx, vx0, vy0, vx1, vy1, z, dpr, v); PM('карта: заливка'); terrainLive(ctx, vx0, vy0, vx1, vy1, z, dpr, v); PM('горы-светотень'); }   // Y5: горы — светотенью поверх заливки (в её тоне)   // W3: заливка держав — над подложкой и снежными хребтами, под реками, дорогами и поселениями
  riversSmall(ctx, vx0, vy0, vx1, vy1, z, dpr, v);   // J5: малые реки — линией (в ближних плитках их нет)
  if (!polNow) { PM('карта: реки'); terrainLive(ctx, vx0, vy0, vx1, vy1, z, dpr, v); PM('деревья, рельеф'); }
  if (UI.roadsOn) roadsDraw(ctx, vx0, vy0, vx1, vy1, z, dpr, v); PM('карта: дороги');   // AD7: опыт — дороги выключены (UI.roadsOn = true — вернуть)   // X5: дороги — поверх рельефа (спрайты деревьев, холмов, кустов и кочек вблизи перекрывали полотно — дорога рвалась)
  landmarksLive(ctx, vx0, vy0, vx1, vy1, z, dpr, v, true);   // AE: водопады — под значками поселений
  settleDraw(ctx, vx0, vy0, vx1, vy1, z, dpr, v); PM('карта: поселения');   // K5: временные значки поселений
  // (тонировка G6 заменена заливкой I4 — polFill поверх итоговой картинки)   // политическая карта: тонировка цветом державы (плавно при переключении)   // «Местность»: рельеф и рощи — каждый кадр, с коротким переходом
  if (TSP.st === 2 && z * dpr >= 1.2 && !(geoU(z) > 0)) { ctx.save(); ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * v.x, dpr * v.y); modelsDraw(ctx, vx0, vy0, vx1, vy1, false); ctx.restore(); }   // монастыри Афона — и издали, и на политической карте (модель уже запечена в плитки)
  ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * v.x, dpr * v.y);
  ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
  if (VEC.cls) viewLayer(BORL, VEC.key + '|' + UI.mapMode + '|' + UI.sborder + '|' + (VEC.coast ? 1 : 0) + '|' + (PIX.outer ? 1 : 0) + (TSP.wfm ? '|w' : ''), ctx, z, dpr, v, vx0, vy0, vx1, vy1, borStrokes);   // AD6: берег и границы — один готовый слой в точном стиле (не подменяется при движении)
  PM('карта: берег, границы');
  passTowersDraw(ctx, vx0, vy0, vx1, vy1, z, dpr, v);
  landmarksLive(ctx, vx0, vy0, vx1, vy1, z, dpr, v);   // уникальные горы вблизи — поверх границ (границы под ними)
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

