/* --- названия: базовые, свои (переименованные игроком) и динамические (зависят от хозяина) --- */
let BASE_RNAME = null, BASE_PNAME = null;
// группа державы для динамических названий: '*greek', '*turk', '*latin' и т. п. (см. DYN_NAMES в данных)
function nameGroup(f) { const F = FACTIONS[f] || {}; return F.greek ? 'greek' : (['seljuk', 'rum_east', 'osman', 'germiyan', 'menteshe', 'denizli', 'aydin', 'karasi', 'candar', 'karaman', 'mengujek'].includes(f) ? 'turk' : ''); }
function dynName(e, owner) { return e ? (e[owner] || e['*' + nameGroup(owner)] || null) : null; }
function applyNames() {
  if (!BASE_RNAME) { BASE_RNAME = Object.assign({}, RNAME); BASE_PNAME = (MAPINFO.provs || []).map(p => p[4]); }
  if (!G.names) G.names = { r: {}, p: {} };
  const DN = typeof DYN_NAMES !== 'undefined' ? DYN_NAMES : { regions: {}, provs: {} };
  for (const id in G.regions) RNAME[id] = G.names.r[id] || dynName(DN.regions[id], G.regions[id].owner) || BASE_RNAME[id];
  for (const k in ALIAS) RNAME[k] = RNAME[ALIAS[k]];
  if (MAPINFO.provs) MAPINFO.provs.forEach((p, k) => { p[4] = G.names.p[k] || dynName(DN.provs[k] || DN.provs[BASE_PNAME[k]], G.prov && G.prov[k]) || BASE_PNAME[k]; });
}
function renameAsk(kind, key) {
  if (key == null) return;
  const cur = kind === 'r' ? RNAME[key] : MAPINFO.provs[key][4], base = kind === 'r' ? BASE_RNAME[key] : BASE_PNAME[key];
  const v = prompt(`Новое название ${kind === 'r' ? 'региона' : 'провинции'} (пусто — вернуть «${base}»):`, cur);
  if (v === null) return;
  const t = v.trim().slice(0, 60);
  if (t && t !== base) G.names[kind][key] = t; else delete G.names[kind][key];
  renderAll(); toast(t && t !== base ? `Переименовано: «${t}».` : `Возвращено название «${base}».`);
}
// свои названия — в файл (его можно прислать автору карты, чтобы названия вошли в игру)
function exportNames() {
  applyNames();
  const out = { regions: Object.keys(G.names.r).map(id => ({ id, base: BASE_RNAME[id], name: G.names.r[id] })), provinces: Object.keys(G.names.p).map(k => ({ i: +k, base: BASE_PNAME[k], name: G.names.p[k] })) };
  if (!out.regions.length && !out.provinces.length) { toast('Вы ещё ничего не переименовали.'); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' })); a.download = 'polychronion-names.json'; a.click();
}

/* --- поиск по карте: регионы, провинции, земли за краем карты --- */
function searchMap(q) {
  q = q.trim().toLowerCase(); if (q.length < 2) return [];
  const res = [], M = MAPINFO, OLD = M.oldnames || {};
  const hit = n => n && (n.toLowerCase().includes(q) || (OLD[n] && OLD[n].toLowerCase().includes(q)));
  const was = n => OLD[n] && !n.toLowerCase().includes(q) ? ` (прежде: ${OLD[n]})` : '';
  (ID_BY_IDX || []).forEach(id => { if (hit(RNAME[id])) res.push({ t: 'Регион' + was(RNAME[id]), n: RNAME[id], go: () => focusOn(M.pos[id], () => { UI.selOuter = -1; UI.selProv = null; clickRegion(id); }) }); });
  (M.provs || []).forEach((p, k) => { if (p[0] >= 0 && hit(p[4])) res.push({ t: 'Провинция · ' + RNAME[ID_BY_IDX[p[0]]] + was(p[4]), n: p[4], go: () => focusOn([p[1], p[2]], () => { UI.selOuter = -1; UI.selProv = k; clickRegion(ID_BY_IDX[p[0]]); }) }); });
  (M.outer || []).forEach((o, i) => { if (hit(o[0])) res.push({ t: 'За пределами карты' + was(o[0]), n: o[0], go: () => focusOn([o[1], o[2]], () => { UI.sel = null; UI.selArmy = null; UI.selOuter = i; renderAll(); }) }); });
  const starts = r => r.n.toLowerCase().startsWith(q) ? 0 : 1;
  return res.sort((a, b) => starts(a) - starts(b) || (a.t[0] === 'Р' ? -1 : 1) - (b.t[0] === 'Р' ? -1 : 1)).slice(0, 14);
}
function focusOn(pt, then) {
  if (!pt) { then(); return; }
  const w = $('mapwrap').clientWidth, h = $('mapwrap').clientHeight, z = Math.max(UI.view.z, 1.4);
  UI.view.z = z; UI.view.x = w / 2 - pt[0] * z; UI.view.y = h / 2 - pt[1] * z; clampView(); applyView(); then();
}
function setupSearch() {
  const inp = $('msearch'), box = $('msres'); let list = [], on = 0;
  const show = () => { box.innerHTML = list.map((r, i) => `<div data-i="${i}" class="${i === on ? 'on' : ''}">${esc(r.n)} <span class="k">${esc(r.t)}</span></div>`).join('') || '<div class="k">Ничего не найдено</div>'; box.classList.toggle('hidden', inp.value.trim().length < 2); };
  const sb = $('msearchbox'), open = v => { sb.classList.toggle('hidden', !v); if (v) { inp.value = ''; list = []; box.classList.add('hidden'); setTimeout(() => inp.focus(), 0); } };
  $('zsearch').onclick = e => { e.stopPropagation(); open(sb.classList.contains('hidden')); };
  document.addEventListener('keydown', e => { if (e.key === '/' && UI.tab === 'map' && document.activeElement !== inp && !$('app').classList.contains('hidden')) { e.preventDefault(); open(true); } });
  const pickI = i => { const r = list[i]; if (!r) return; open(false); inp.blur(); SFX.play('select'); r.go(); };
  inp.addEventListener('input', () => { list = searchMap(inp.value); on = 0; show(); });
  inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'ArrowDown') { on = Math.min(list.length - 1, on + 1); show(); e.preventDefault(); } else if (e.key === 'ArrowUp') { on = Math.max(0, on - 1); show(); e.preventDefault(); } else if (e.key === 'Enter') pickI(on); else if (e.key === 'Escape') { open(false); inp.blur(); } });
  box.addEventListener('pointerdown', e => { const d = e.target.closest('[data-i]'); if (d) { e.preventDefault(); pickI(+d.dataset.i); } });
  ['pointerdown', 'wheel'].forEach(ev => $('msearchbox').addEventListener(ev, e => e.stopPropagation()));
  inp.addEventListener('blur', () => setTimeout(() => { if (!inp.value.trim()) open(false); else box.classList.add('hidden'); }, 150));
}

/* --- карта --- */
let regionGrid = null, borderSegs = null, ID_BY_IDX = null;
// Попиксельная карта провинций: ids.png (номер провинции в цвете пикселя). Если браузер не даёт прочитать
// пиксели (файл открыт с диска), остаётся запасная грубая сетка регионов.
const PIX = { ids: null, w: 0, h: 0, s: 2, buf: null, provReg: null };
// любое «PIX.vtKey = ''» (смена владельцев, режима карты, стиля гор) заодно сбрасывает чёткий слой
{ let vk = PIX.vtKey; PIX.shInv = 1; Object.defineProperty(PIX, 'vtKey', { get: () => vk, set: v => { if (v === '') PIX.shInv++; vk = v; } }); }
const MAXZ = 16;   // запас приближения — под будущие объекты на карте
function initMap() {
  const M = MAPINFO; setTimeout(() => setMapMode(UI.mapMode), 0);   // кнопка режима и подписи — в том режиме, с которым открылась карта
  ID_BY_IDX = M.ids;
  regionGrid = new Int16Array(M.GW * M.GH).fill(-1);
  const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  let i = 0, p = 0; const s = M.rle;
  while (p < s.length) { let n = 0; while (s[p] >= '0' && s[p] <= '9') n = n * 10 + (s.charCodeAt(p++) - 48); const ch = s[p++]; const v = ch === '.' ? -1 : (M.abase ? ch.charCodeAt(0) - M.abase : alpha.indexOf(ch)); for (let k = 0; k < (n || 1); k++) regionGrid[i++] = v; }
  borderSegs = [];
  for (let y = 0; y < M.GH; y++) for (let x = 0; x < M.GW; x++) {
    const a = regionGrid[y * M.GW + x];
    if (x + 1 < M.GW) { const b = regionGrid[y * M.GW + x + 1]; if (a !== b && a >= 0 && b >= 0) borderSegs.push([a, b, (x + 1) * M.C, y * M.C, (x + 1) * M.C, (y + 1) * M.C]); }
    if (y + 1 < M.GH) { const b = regionGrid[(y + 1) * M.GW + x]; if (a !== b && a >= 0 && b >= 0) borderSegs.push([a, b, x * M.C, (y + 1) * M.C, (x + 1) * M.C, (y + 1) * M.C]); }
  }
  const cv = document.createElement('canvas'); PIX.tint = cv; cv.width = Math.ceil(M.W / 2); cv.height = Math.ceil(M.H / 2);
  $('mapinner').style.width = M.W + 'px'; $('mapinner').style.height = M.H + 'px';
  $('mapover').style.width = M.W + 'px'; $('mapover').style.height = M.H + 'px';
  $('mapimg').width = M.W; $('mapimg').height = M.H;
  $('mapimg').onload = () => { PIX.bgHalf = null; PRE.imgOk = true; loadProgress(); scheduleVector(); };
  $('mapimg').onerror = () => { PIX.noImg = true; PRE.imgOk = true; loadProgress(); scheduleVector(); };
  PRE.p.img.then(u => { $('mapimg').src = u; });
  if (M.provs) {
    PIX.provReg = new Int16Array(M.provs.length + 1).fill(-1);
    M.provs.forEach((p, k) => PIX.provReg[k + 1] = p[0]);
    const im = new Image();
    im.onload = () => {
      try {
        const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
        const cx = c.getContext('2d'); cx.drawImage(im, 0, 0);
        const d = cx.getImageData(0, 0, im.width, im.height).data;
        const ids = new Uint16Array(im.width * im.height);
        const mtn = new Uint8Array(ids.length), outer = new Uint8Array(ids.length);
        for (let k = 0; k < ids.length; k++) { ids[k] = (d[k * 4] << 8) | d[k * 4 + 1]; const b = d[k * 4 + 2]; mtn[k] = b > 200 ? 1 : b >= 170 && b <= 190 ? 2 : b >= 162 && b <= 168 ? 3 : 0; if (b >= 100 && b < 160) outer[k] = b - 99; }   // 1 — горы, 2 — река
        PIX.mtn = mtn; PIX.outer = outer;
        if (ISWC) {   // акварель: прозрачнее цвет державы ровно там, где нарисованы горы, леса и реки
          const rm = new Image(); rm.onload = () => { try { const c2 = document.createElement('canvas'); c2.width = rm.width; c2.height = rm.height; const x2 = c2.getContext('2d'); x2.drawImage(rm, 0, 0); const q = x2.getImageData(0, 0, rm.width, rm.height).data; for (let k2 = 0; k2 < mtn.length; k2++) { const b = q[k2 * 4]; mtn[k2] = b > 200 ? 1 : b >= 170 && b <= 190 ? 2 : b >= 162 && b <= 168 ? 3 : 0; } POLF.tx = null; if (G) { drawOverlay(); PIX.vtKey = ''; scheduleVector(); } } catch (e) { } }; rm.src = `relief_wc${WCV}.png`;
        }
        PIX.ids = ids; PIX.w = im.width; PIX.h = im.height; PIX.s = M.idsScale || 2;
        const np = M.provs.length + 1, bb = new Int32Array(np * 4);
        for (let k = 0; k < np; k++) { bb[k * 4] = 1e9; bb[k * 4 + 1] = 1e9; bb[k * 4 + 2] = -1; bb[k * 4 + 3] = -1; }
        for (let y = 0; y < im.height; y++) for (let x = 0; x < im.width; x++) { const v = ids[y * im.width + x]; if (!v) continue; const o = v * 4; if (x < bb[o]) bb[o] = x; if (y < bb[o + 1]) bb[o + 1] = y; if (x > bb[o + 2]) bb[o + 2] = x; if (y > bb[o + 3]) bb[o + 3] = y; }
        PIX.bb = bb;
        cv.width = PIX.w; cv.height = PIX.h; PIX.buf = null;
        PRE.ready = true; loadProgress();
        if (G) renderAll();
      } catch (e) { PIX.idsFailed = true; if (G) renderAll(); /* файл открыт с диска: работает запасная сетка */ }
    };
    im.onerror = () => { PIX.idsFailed = true; if (G) renderAll(); };
    PRE.p.ids.then(u => { im.src = u; });
  }
  setupPanZoom(); setupSearch(); loadProgress();
  fitMap();
}
function fitMap() {   // T6: по умолчанию 4× у столицы (Константинополь)
  const w = $('mapwrap').clientWidth || 800, h = $('mapwrap').clientHeight || 600;
  const cd = typeof REGION_DEFS !== 'undefined' && REGION_DEFS.find(d => RNAME[d[0]] === 'Константинополь'), pt = (cd && MAPINFO.pos[cd[0]]) || [2357, 1000];
  const z = clamp(4, minZoom(), MAXZ);
  UI.view.z = z; UI.view.x = w / 2 - pt[0] * z; UI.view.y = h / 2 - pt[1] * z; clampView(); applyView();
}
function minZoom() { const w = $('mapwrap').clientWidth || 800, h = $('mapwrap').clientHeight || 600; return Math.max(w / MAPINFO.W, h / MAPINFO.H); }   // карта всегда закрывает окно — без полос по краям
function clampView() { const w = $('mapwrap').clientWidth, h = $('mapwrap').clientHeight, v = UI.view; const mw = MAPINFO.W * v.z, mh = MAPINFO.H * v.z; v.x = mw < w ? (w - mw) / 2 : clamp(v.x, w - mw, 0); v.y = mh < h ? (h - mh) / 2 : clamp(v.y, h - mh, 0); }
// масштаб карты на экране: «×4,0» в левом нижнем углу карты
function zoomLabel(z) {
  if (HEADLESS || typeof document === 'undefined') return; let e = document.getElementById('zoomlbl');
  if (!e) { const w = document.getElementById('mapwrap'); if (!w) return; e = document.createElement('div'); e.id = 'zoomlbl';
    e.style.cssText = 'position:absolute;left:10px;bottom:10px;z-index:30;padding:3px 9px;border-radius:7px;background:rgba(24,18,30,.78);color:#f1e6c8;font:600 13px/1.3 Georgia,serif;pointer-events:none;letter-spacing:.02em';
    w.appendChild(e); }
  e.textContent = '×' + (z >= 10 ? z.toFixed(0) : z.toFixed(1)).replace('.', ',');
}
function applyView() {
  const z = UI.view.z, k = MAPINFO.W / 4000; // подписи держат читаемый размер при отдалении
  zoomLabel(z);

  $('markers').style.setProperty('--s', clamp(1.2 / (z * k), 0.03, 2.2).toFixed(4));   // вблизи значки не растут вместе с картой — войско ≈ ширине реки при сильном приближении
  $('markers').classList.toggle('far', z * k < 0.5 && REGION_DEFS.length > 40);
  $('markers').classList.toggle('near', z * k >= 1.5);
  $('markers').classList.toggle('plates', z >= LADDER.plate);   // U6: войска в городе — внутри таблички
  $('markers').classList.toggle('z3', z >= 3);   // Z6: табличка с номером войска у ног — с 3×
  { const hs = clamp(12 * z, 32, 64), sc = z * clamp(1.2 / (z * k), 0.03, 2.2); $('markers').style.setProperty('--hh', (hs / sc).toFixed(1) + 'px'); $('markers').style.setProperty('--hw', (hs * 0.62 / sc).toFixed(1) + 'px'); }
  const tp = $('ptip'); if (tp) tp.classList.add('hidden');
  UI.lastMove = performance.now();
  if (typeof scheduleVector === 'function') scheduleVector();
}
// K1: приближение — плавно (≈ 150–200 мс на шаг колёсика): цель копится, масштаб догоняет её экспоненциально; точка под курсором стоит на месте
const ZA = { zt: 0, cx: 0, cy: 0, mx: 0, my: 0, raf: 0, t: 0 };
function zoomAt(f, cx, cy) {
  const v = UI.view; if (!ZA.raf) ZA.zt = v.z;
  ZA.zt = clamp(ZA.zt * f, minZoom(), MAXZ); ZA.cx = cx; ZA.cy = cy; ZA.mx = (cx - v.x) / v.z; ZA.my = (cy - v.y) / v.z;
  if (HEADLESS || typeof requestAnimationFrame === 'undefined') { zoomStep(1e9); return; }
  if (!ZA.raf) { ZA.t = performance.now(); ZA.raf = requestAnimationFrame(zoomTick); }
}
function zoomStep(dt) {
  const v = UI.view, k = 1 - Math.exp(-dt / 45), lz = Math.log(v.z) + (Math.log(ZA.zt) - Math.log(v.z)) * k, done = Math.abs(Math.log(ZA.zt) - lz) < 0.003;
  const nz = done ? ZA.zt : Math.exp(lz); v.x = ZA.cx - ZA.mx * nz; v.y = ZA.cy - ZA.my * nz; v.z = nz; clampView(); applyView(); return done;
}
function zoomTick(now) { const dt = Math.min(50, now - ZA.t); ZA.t = now; if (zoomStep(dt)) { ZA.raf = 0; return; } ZA.raf = requestAnimationFrame(zoomTick); }
function setupPanZoom() {
  const w = $('mapwrap'); let drag = null; const pts = new Map(); let pinch = null;
  w.addEventListener('wheel', e => { e.preventDefault(); const r = w.getBoundingClientRect(); zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  w.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button !== 0) return;   // правая кнопка — отмена приказа, не щелчок
    pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 1) drag = { x: e.clientX, y: e.clientY, vx: UI.view.x, vy: UI.view.y, moved: false }; else if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: UI.view.z }; } });
  w.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); const r = w.getBoundingClientRect(); zoomAt(pinch.z * d / pinch.d / UI.view.z, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top); if (drag) drag.moved = true; return; }
    if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 6) drag.moved = true;
    if (drag.moved) { UI.follow = false; UI.view.x = drag.vx + dx; UI.view.y = drag.vy + dy; clampView(); applyView(); w.style.cursor = 'grabbing'; }
  });
  const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; w.style.cursor = ''; if (pts.size === 0) { const d = drag; drag = null; if (d && !d.moved && e.type === 'pointerup') mapClick(e); } };
  w.addEventListener('pointerup', up); w.addEventListener('pointercancel', up);
  let tipRaf = 0;
  w.addEventListener('pointermove', e => {
    if (drag && drag.moved) { $('ptip').classList.add('hidden'); return; }
    if (tipRaf) return; const cx = e.clientX, cy = e.clientY;
    tipRaf = requestAnimationFrame(() => { tipRaf = 0; provTip(cx, cy); pvMove({ clientX: cx, clientY: cy });
      const r0 = w.getBoundingClientRect(), px = cx - r0.left, py = cy - r0.top, h = (RIVS.hits || []).slice().reverse().find(b => px >= b.x0 && px <= b.x1 && py >= b.y0 && py <= b.y1), hv = h ? h.i : null;   // V3: наведение на табличку — вторая строка
      if (hv !== RIVS.hov) { RIVS.hov = hv; scheduleVector(); }
      const hk = h ? h.i : holdAtScreen(px, py); if (hk !== UI.hovHold) UI.hovHold = hk; });   // AC2: наведение на владение — контур
  });
  w.addEventListener('pointerleave', () => { UI.hovHold = null; $('ptip').classList.add('hidden'); PV.want = null; PV.r = null; PV.show = false; pvTip(null); if (RIVS.hov != null) { RIVS.hov = null; scheduleVector(); } });
  $('zin').onclick = e => { e.stopPropagation(); zoomAt(1.3, w.clientWidth / 2, w.clientHeight / 2); };
  $('zout').onclick = e => { e.stopPropagation(); zoomAt(1 / 1.3, w.clientWidth / 2, w.clientHeight / 2); };
  $('zfit').onclick = e => { e.stopPropagation(); fitMap(); };
  w.addEventListener('contextmenu', e => { e.preventDefault(); if (G) mapOrder(e); });   // AB2: правая кнопка — приказ (не отмена)
  $('zmode').onclick = e => { e.stopPropagation(); setMapMode(UI.mapMode === 'geo' ? 'pol' : 'geo'); };
  ['zin', 'zout', 'zfit', 'zsearch', 'zmode', 'zlbl', 'lblmenu'].forEach(id => $(id).addEventListener('pointerdown', e => e.stopPropagation()));
  $('zlbl').onclick = e => { e.stopPropagation(); $('lblmenu').classList.toggle('hidden'); };
  document.querySelectorAll('#lblmenu button').forEach(q => q.onclick = e => { e.stopPropagation(); setLblMode(q.dataset.m); $('lblmenu').classList.add('hidden'); });
  setLblMode(UI.lblMode);
  window.addEventListener('resize', () => { clampView(); applyView(); });
}
function provAt(clientX, clientY) {
  if (!PIX.ids) return -1;
  const r = $('mapwrap').getBoundingClientRect();
  const mx = (clientX - r.left - UI.view.x) / UI.view.z, my = (clientY - r.top - UI.view.y) / UI.view.z;
  const px = Math.floor(mx / PIX.s), py = Math.floor(my / PIX.s);
  if (px < 0 || py < 0 || px >= PIX.w || py >= PIX.h) return -1;
  return idsNear(px, py) - 1;
}
// земля за краем игровой карты под точкой: индекс в MAPINFO.outer или -1
function outerAt(px, py) {
  if (!PIX.outer || !MAPINFO.outer) return -1;
  return PIX.outer[py * PIX.w + px] - 1;   // номер земли записан в карте провинций (синий канал)
}
// номер провинции под точкой; если там море — ближайший клочок суши в радиусе ~9 экранных пикселей (мелкие острова)
function idsNear(px, py) {
  const W = PIX.w, H = PIX.h, ids = PIX.ids, v = ids[py * W + px];
  if (v) return v;
  const r = Math.min(14, Math.ceil(9 / UI.view.z / PIX.s)); let best = 0, bd = 1e9;
  for (let y = Math.max(0, py - r); y <= Math.min(H - 1, py + r); y++) for (let x = Math.max(0, px - r); x <= Math.min(W - 1, px + r); x++) {
    const u = ids[y * W + x]; if (!u) continue; const d = (x - px) * (x - px) + (y - py) * (y - py); if (d < bd && d <= r * r) { bd = d; best = u; }
  }
  return best;
}
function outerAtClient(clientX, clientY) {
  if (!PIX.ids) return -1;
  const r = $('mapwrap').getBoundingClientRect();
  const px = Math.floor((clientX - r.left - UI.view.x) / UI.view.z / PIX.s), py = Math.floor((clientY - r.top - UI.view.y) / UI.view.z / PIX.s);
  if (px < 0 || py < 0 || px >= PIX.w || py >= PIX.h) return -1;
  return outerAt(px, py);
}
// уникальная гора под курсором (только вблизи, где она нарисована)
function passAt(cx, cy) {   // K6: значок перевала под курсором
  const Q = MAPINFO.passes; if (!Q || !G || !G.passes || UI.view.z < 0.8) return null;
  const r = $('mapwrap').getBoundingClientRect(), z = UI.view.z, mx = (cx - r.left - UI.view.x) / z, my = (cy - r.top - UI.view.y) / z, rr = Math.max(6 / z, 2.4);
  for (let i = 0; i < Q.length; i++) { const [x, y0] = passTower(i), y = y0 - 12 / z; if (Math.abs(mx - x) < Math.max(9 / z, 2) && Math.abs(my - y) < Math.max(15 / z, 3)) return [Q[i], G.passes[i]]; }   // U4: по башне
  return null;
}
function bridgeAt(cx, cy) {   // K3: мост под курсором (значок ~ 22 px экрана)
  if (RIVS.st !== 2 || UI.view.z < 2) return null;
  const r = $('mapwrap').getBoundingClientRect(), mx = (cx - r.left - UI.view.x) / UI.view.z, my = (cy - r.top - UI.view.y) / UI.view.z, R2 = 12 / UI.view.z;
  for (const b of RIVS.br) if (Math.abs(b[0] - mx) < R2 && Math.abs(b[1] - my) < R2) return b;
  return null;
}
function landmarkAt(cx, cy) {
  if (TSP.st !== 2 || geoU(UI.view.z) < 0.5) return null;
  const r = $('mapwrap').getBoundingClientRect(), mx = (cx - r.left - UI.view.x) / UI.view.z, my = (cy - r.top - UI.view.y) / UI.view.z;
  for (const l of TSP.lms) { if (l.box) { if (mx >= l.box[0] && mx <= l.box[2] && my >= l.box[1] && my <= l.box[3]) return l; continue; } const rr = l.r, h = l.w * rr[3] / rr[2]; if (Math.abs(mx - l.x) < l.w * 0.4 && my > l.y - h * l.an * 0.9 && my < l.y + h * (1 - l.an) * 0.5) return l; }
  return null;
}
function provTip(cx, cy) {
  const t = $('ptip'), lm = landmarkAt(cx, cy), bz = bridgeAt(cx, cy), pz = passAt(cx, cy);
  if (pz) { const [q, ps] = pz, nm = i => esc(MAPINFO.provs[q[i]][4].replace(/,\s*земля\s*\d+$/, '')), mt = RIVS.pm[ps.id] || {}; t.innerHTML = `<b>${mt.name ? esc(mt.name) : 'Перевал'}</b>${mt.name2 ? ` <span class="muted">(${esc(mt.name2)})</span>` : ''}${mt.type ? ` · ${esc(mt.type)}` : ''} · ${nm(0)} — ${nm(1)}${mt.info ? `<br><span class="muted">${esc(mt.info)}</span>` : ''}<br><span class="muted">Владелец: ${ps.owner && FACTIONS[ps.owner] ? esc(fshort(ps.owner)) : '—'} · укрепление: ${ps.fort ? ps.fort : 'нет'}${ps.winterClosed ? ' · ❄ зимой закрыт' : ''}</span>`; t.style.left = (cx + 14) + 'px'; t.style.top = (cy + 16) + 'px'; t.classList.remove('hidden'); return; }
  if (bz) { t.innerHTML = `<b>${esc(bz[3] || 'Мост')}</b><br><span class="muted">Каменный мост через большую реку${bz[4] === 'город' ? ' у города' : bz[4] === 'дорога' ? ' на дороге' : ''}: переправа без задержки. Без моста большую реку не перейти.</span>`; t.style.left = (cx + 14) + 'px'; t.style.top = (cy + 16) + 'px'; t.classList.remove('hidden'); return; }
  if (lm) { t.innerHTML = `<b>${esc(lm.name)}</b><br><span class="muted">${esc(lm.info)}</span>`; t.style.left = (cx + 14) + 'px'; t.style.top = (cy + 16) + 'px'; t.classList.remove('hidden'); return; }
  const k = provAt(cx, cy);
  if (k < 0 && G) { const oi = outerAtClient(cx, cy); if (oi >= 0) { t.innerHTML = `<b>${esc(MAPINFO.outer[oi][0])}</b> <span class="muted">· за пределами карты</span>`; t.style.left = (cx + 14) + 'px'; t.style.top = (cy + 16) + 'px'; t.classList.remove('hidden'); return; } }
  if (k < 0 || !G) { t.classList.add('hidden'); return; }
  const p = MAPINFO.provs[k], o = (G.prov && G.prov[k]) || null, reg = p[0] >= 0 ? R(ID_BY_IDX[p[0]]) : null;
  t.innerHTML = `<b>${esc(p[4])}</b> · <span style="color:${o && FACTIONS[o] ? FACTIONS[o].color : '#ccc'}">■</span> ${o ? esc(fshort(o)) : '—'}${reg ? ` <span class="muted">· ${esc(RNAME[reg.id])}</span>` : ''}`;
  t.style.left = (cx + 14) + 'px'; t.style.top = (cy + 16) + 'px'; t.classList.remove('hidden');
}
// AB2: войско под точкой экрана — по прямоугольнику картинки всадника (верхний — последний нарисованный)
function riderAt(px, py) { const D = RIDER.drawn || []; for (let i = D.length - 1; i >= 0; i--) { const [id, x0, y0, w, h] = D[i]; if (px >= x0 + w * 0.15 && px <= x0 + w * 0.85 && py >= y0 + h * 0.25 && py <= y0 + h) return G.armies.find(a => a.id === id) || null; } return null; }
// AB2: левая кнопка — только выбор (войско, город, провинция); пустое место — снять выбор
// AC2: владение под точкой экрана — в его зоне охвата (значок и место вокруг него)
function holdAtScreen(px, py) { if (!HZ.ok) return null; const k = zoneAt((px - UI.view.x) / UI.view.z, (py - UI.view.y) / UI.view.z); return k >= 0 ? k : null; }
function mapClick(e) {
  const r0 = $('mapwrap').getBoundingClientRect(), px = e.clientX - r0.left, py = e.clientY - r0.top;
  { const ra = riderAt(px, py); if (ra) { UI.selHold = null; clickArmy(ra.id); return; } }
  { const h = (RIVS.hits || []).slice().reverse().find(b => px >= b.x0 && px <= b.x1 && py >= b.y0 && py <= b.y1);   // U6: табличка поселения: ⚑ — войско в городе, остальное — регион
    UI.selHold = h ? h.i : holdAtScreen(px, py);   // AC2: выбор владения — по табличке или значку (его зоне)
    if (h && h.rid) { if (h.ax != null && px >= h.ax && h.arm.length) { const mine = h.arm.map(id => G.armies.find(a => a.id === id)).filter(a => a && a.owner === 'byz'); clickArmy((mine[0] || G.armies.find(a => a.id === h.arm[0])).id); return; } UI.selProv = null; selectRegion(h.rid); return; } }
  const t = e.target.closest('.ar,.rm');
  if (t) { if (t.dataset.army) clickArmy(+t.dataset.army); else if (t.dataset.reg) { UI.selProv = null; selectRegion(t.dataset.reg); } return; }
  const mx = (px - UI.view.x) / UI.view.z, my = (py - UI.view.y) / UI.view.z;
  let idx = -1, prov = null;
  if (PIX.ids) {
    const qx = Math.floor(mx / PIX.s), qy = Math.floor(my / PIX.s);
    if (qx >= 0 && qy >= 0 && qx < PIX.w && qy < PIX.h) { const v = idsNear(qx, qy); if (v) { prov = v - 1; idx = PIX.provReg[v]; } }
  } else {
    const gx = Math.floor(mx / MAPINFO.C), gy = Math.floor(my / MAPINFO.C);
    if (gx >= 0 && gy >= 0 && gx < MAPINFO.GW && gy < MAPINFO.GH) idx = regionGrid[gy * MAPINFO.GW + gx];
  }
  if (prov != null && prov >= 0) settleCard(prov, e.clientX, e.clientY);
  if (idx >= 0) { UI.selOuter = -1; UI.selProv = prov; SFX.play('select'); selectRegion(ID_BY_IDX[idx]); }
  else if (outerAtClient(e.clientX, e.clientY) >= 0) { UI.selOuter = outerAtClient(e.clientX, e.clientY); UI.sel = null; UI.selArmy = null; UI.selProv = null; SFX.play('select'); selChanged(); }
  else deselect();
}
function deselect() { UI.selHold = null; UI.selOuter = -1; UI.sel = null; UI.selArmy = null; UI.selProv = null; UI.follow = false; PV.r = null; PV.show = false; pvTip(null); selChanged(); }
function selectRegion(id) { UI.sel = id; UI.selArmy = null; UI.follow = false; PV.r = null; pvTip(null); selChanged(); }
// AD1: смена выделения — без полной перерисовки: классы меток, боковая панель; контур — в своём слое (selFrame)
function selChanged() {
  if (!G) return; const t = performance.now();
  if (!(GRID.ok && NAV.ok)) { renderAll(); return; }
  const box = $('markers');
  if (box) { box.querySelectorAll('.selr').forEach(e => e.classList.remove('selr')); if (UI.sel) { const e = box.querySelector(`.rm[data-reg="${UI.sel}"]`); if (e) e.classList.add('selr'); }
    box.querySelectorAll('.ar.sela').forEach(e => e.classList.remove('sela')); if (UI.selArmy) { const e = box.querySelector(`.ar[data-army="${UI.selArmy}"]`); if (e) e.classList.add('sela'); } }
  renderSide(); PERF.sel.push(performance.now() - t); perfLay("интерфейс", performance.now() - t);
}
// AB2: правая кнопка — приказ выбранному своему войску: в точку; по городу — к нему; по вражескому войску (война) — преследовать. Shift — точка маршрута
function mapOrder(e) {
  const a = UI.selArmy && G.armies.find(x => x.id === UI.selArmy); if (!a || a.owner !== 'byz') return;
  const r0 = $('mapwrap').getBoundingClientRect(), px = e.clientX - r0.left, py = e.clientY - r0.top, add = e.shiftKey && (a.path.length || a.leg);
  let tgtArmy = riderAt(px, py); if (!tgtArmy) { const t = e.target.closest && e.target.closest('.ar'); if (t) tgtArmy = G.armies.find(x => x.id === +t.dataset.army); }
  if (tgtArmy && tgtArmy !== a && atWar('byz', tgtArmy.owner) && GRID.ok) {   // преследовать
    const q = NAV.ok ? armyGround(tgtArmy) : cellXY(armyCell(tgtArmy)), c = cellAt(q[0], q[1]), pv = cellProv(c);
    if (pv >= 0 && setArmyPath(a, provReg(pv), pv, c, [q[0], q[1]])) { a.pursue = tgtArmy.id; a.wps = []; SFX.play('army'); toast(`${a.name}: преследует «${tgtArmy.name}».${UI.speed ? '' : ' Время на паузе: нажмите 1–5.'}`); renderAll(); }
    else toast('Туда не пройти.');
    return;
  }
  let rid = null, prov = null, cell = null, xy = null;
  const h = (RIVS.hits || []).slice().reverse().find(b => px >= b.x0 && px <= b.x1 && py >= b.y0 && py <= b.y1);
  const rm = e.target.closest && e.target.closest('.rm');
  const hk = HZ.ok && GRID.ok ? (h ? h.i : holdAtScreen(px, py)) : null;
  if (hk != null && !add) {   // AC2: по владению (табличка, значок, его зона) — идти к нему: у врага — осада, бой с гарнизоном или занятие
    if (goHold(a, hk)) { a.pursue = null; a.wps = []; SFX.play('army'); const o = holdOwner(hk); toast(`${a.name}: к владению «${holdName(hk)}»${o && atWar('byz', o) ? ' — взять' : ''}.${UI.speed ? '' : ' Время на паузе: нажмите 1–5.'}`); UI.selProv = null; renderAll(); }
    else { const rg = holdRid(hk); toast(rg && !canEnter('byz', rg) ? `С державой «${fshort(R(rg).owner)}» нет войны — войти нельзя.` : 'Туда не пройти.'); }
    return;
  }
  if (h && h.rid) rid = RID(h.rid); else if (rm && rm.dataset.reg) rid = RID(rm.dataset.reg);
  if (rid) { if (GRID.ok) { const c = cityCell(rid); xy = cellXY(c); } }   // к городу (осада / вход)
  else {
    const mx = (px - UI.view.x) / UI.view.z, my = (py - UI.view.y) / UI.view.z; xy = [mx, my];
    const qx = Math.floor(mx / PIX.s), qy = Math.floor(my / PIX.s); if (!PIX.ids || qx < 0 || qy < 0 || qx >= PIX.w || qy >= PIX.h) return;
    const v = idsNear(qx, qy); if (!v) { pvNo(e); toast('Туда не пройти (море или чужая земля за краем карты).'); return; }
    prov = v - 1; rid = ID_BY_IDX[PIX.provReg[v]]; cell = GRID.ok ? cellAt(mx, my) : null;
  }
  if (add && GRID.ok) {   // точка маршрута: после текущей цели
    if (rid !== RID(a.region) && !canEnter('byz', rid)) { toast(`С державой «${fshort(R(rid).owner)}» нет войны — войти нельзя.`); return; }
    (a.wps = a.wps || []).push([xy[0], xy[1]]); SFX.play('click'); toast(`Точка маршрута ${a.wps.length + 1} добавлена.`); return;
  }
  const ok = cell != null || !GRID.ok ? setArmyPath(a, rid, prov, cell, xy) : setArmyPath(a, rid);
  if (ok) { a.pursue = null; a.wps = []; SFX.play('army'); const last = a.path[a.path.length - 1]; toast(last != null ? `${a.name}: поход в «${MAPINFO.provs[last][4]}» (${RNAME[provReg(last)]}).${UI.speed ? '' : ' Время на паузе: нажмите 1–5.'}` : `${a.name}: на месте.`); UI.selProv = null; renderAll(); }
  else toast(canEnter('byz', rid) ? 'Туда не пройти (нужен флот или путь через чужие земли).' : `С державой «${fshort(R(rid).owner)}» нет войны — войти нельзя.`);
}
function clickRegion(id) { selectRegion(id); }
function clickArmy(id) {
  const a = G.armies.find(x => x.id === id); if (!a) return;
  if (UI.selArmy !== id) SFX.play('army');
  UI.selArmy = id; UI.sel = a.region; UI.selProv = null; PV.r = null;
  selChanged();
}
// AB2: остановить выбранное своё войско (S, «Стоять»): замирает там, где оно в этот кадр
function armyHalt(a) { if (!a || a.owner !== 'byz') return; a.wps = []; a.pursue = null; if (NAV.ok) armyStopNow(a); else a.path = []; renderAll(); }
// AB2: предпросмотр пути под курсором (в фоне, не чаще раза в 100 мс)
const PV = { r: null, aid: null, t: 0, busy: false, want: null, show: false, no: false };
function pvTip(txt, cx, cy, bad) {
  let t = $('pvtip'); if (!t) { t = document.createElement('div'); t.id = 'pvtip'; t.style.cssText = 'position:fixed;z-index:50;pointer-events:none;padding:2px 7px;border-radius:4px;font:600 12px/1.4 sans-serif;color:#fff;white-space:nowrap'; document.body.appendChild(t); }
  if (!txt) { t.style.display = 'none'; $('mapwrap').classList.remove('nopath'); return; }
  t.textContent = txt; t.style.display = 'block'; t.style.left = (cx + 16) + 'px'; t.style.top = (cy - 26) + 'px'; t.style.background = bad ? 'rgba(170,20,20,.92)' : 'rgba(40,30,20,.85)';
  $('mapwrap').classList.toggle('nopath', !!bad);
}
function pvNo(e) { PV.r = null; PV.show = false; pvTip('Туда не пройти', e.clientX, e.clientY, true); }
function pvMove(e) {
  const a = UI.selArmy && G && G.armies.find(x => x.id === UI.selArmy);
  if (!a || a.owner !== 'byz' || !NAV.async || !GRID.ok) { if (PV.show || PV.r) { PV.r = null; PV.show = false; pvTip(null); } return; }
  PV.want = { cx: e.clientX, cy: e.clientY, a }; pvPump();
}
function pvPump() {
  const w = PV.want; if (!w || PV.busy) return; const now = performance.now(); if (now - PV.t < 100) { if (!PV.tm) PV.tm = setTimeout(() => { PV.tm = 0; pvPump(); }, 100 - (now - PV.t)); return; }
  PV.want = null; const a = w.a; if (!G.armies.includes(a)) return;
  const r0 = $('mapwrap').getBoundingClientRect(), px = w.cx - r0.left, py = w.cy - r0.top;
  const ra = riderAt(px, py); if (ra === a) { PV.r = null; PV.show = false; pvTip(null); return; }
  let xy, rid;
  const h = (RIVS.hits || []).slice().reverse().find(b => px >= b.x0 && px <= b.x1 && py >= b.y0 && py <= b.y1);
  if (ra && atWar('byz', ra.owner)) { xy = armyGround(ra); rid = RID(ra.region); }
  else if (HZ.ok && (h || holdAtScreen(px, py) != null)) { const k = h ? h.i : holdAtScreen(px, py); rid = holdRid(k) || RID(a.region); xy = [HZ.h[k][1], HZ.h[k][2]]; }   // AC2: к владению
  else if (h && h.rid) { rid = RID(h.rid); xy = cellXY(cityCell(rid)); }
  else { const mx = (px - UI.view.x) / UI.view.z, my = (py - UI.view.y) / UI.view.z, qx = Math.floor(mx / PIX.s), qy = Math.floor(my / PIX.s);
    const v = PIX.ids && qx >= 0 && qy >= 0 && qx < PIX.w && qy < PIX.h ? idsNear(qx, qy) : 0; if (!v) { PV.r = null; PV.show = false; pvTip('Туда не пройти', w.cx, w.cy, true); return; }
    rid = ID_BY_IDX[PIX.provReg[v]]; xy = [mx, my]; }
  if (rid !== RID(a.region) && !canEnter('byz', rid)) { PV.r = null; PV.show = false; pvTip('Туда не пройти', w.cx, w.cy, true); return; }
  const g = armyGround(a); PV.busy = true; PV.t = now;
  navReq('pv', [g[0], g[1]], xy, provAllow(a), (k, r) => { if (k !== 'f') return; PV.busy = false;
    if (UI.selArmy !== a.id) { PV.r = null; pvTip(null); return; }
    if (!r || r.fail) { PV.r = null; PV.show = false; pvTip('Туда не пройти', w.cx, w.cy, true); }
    else { PV.r = r; PV.aid = a.id; PV.show = true; const d = r.t[r.t.length - 1]; pvTip(d < 0.5 ? '< 1 дн.' : `≈ ${Math.max(1, Math.round(d))} дн.`, w.cx, w.cy, false); }
    pvPump(); });
}
// AB2: Tab / Shift+Tab — следующее / предыдущее своё войско; камера к нему
function cycleArmy(dir) {
  const L = myArmies().filter(a => a.units.length).sort((p, q) => p.id - q.id); if (!L.length) return;
  const i = L.findIndex(a => a.id === UI.selArmy), a = L[((i < 0 ? (dir > 0 ? -1 : 0) : i) + dir + L.length) % L.length];
  clickArmy(a.id); camTo(a);
}
function camTo(a) { const p = a._dp || (NAV.ok ? armyGround(a) : armyXY(a)), w = $('mapwrap'); UI.view.x = w.clientWidth / 2 - p[0] * UI.view.z; UI.view.y = w.clientHeight / 2 - p[1] * UI.view.z; clampView(); applyView(); }
function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; }
function drawOverlay() {
  const M = MAPINFO, cv = PIX.tint, ctx = cv.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
  const selIdx = UI.sel ? ID_BY_IDX.indexOf(R(UI.sel) ? R(UI.sel).id : UI.sel) : -1;
  const ownIdx = {}; let on = 0; const oi = o => (o in ownIdx) ? ownIdx[o] : (ownIdx[o] = on++);
  const hex = f => { const n = parseInt(((FACTIONS[f] || {}).color || '#808080').slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const regOwn = new Int16Array(ID_BY_IDX.length), regCol = ID_BY_IDX.map((id, k) => { const o = R(id).owner; regOwn[k] = oi(o); return hex(o); });
  const NP = (MAPINFO.provs || []).length;
  const pOwn = new Int16Array(NP + 1).fill(-1), pCol = new Array(NP + 1);
  for (let k = 0; k < NP; k++) { const o = (G.prov && G.prov[k]) || (MAPINFO.provs[k][0] >= 0 ? R(ID_BY_IDX[MAPINFO.provs[k][0]]).owner : null); if (!o) continue; pOwn[k + 1] = oi(o); pCol[k + 1] = hex(o); }
  const pFree = new Uint8Array(NP + 1);
  for (let k = 0; k < NP; k++) if (G.prov && G.prov[k] === 'free') { pFree[k + 1] = 1; pCol[k + 1] = [40, 40, 40]; }
  PIX.pColD = pCol.map(c => c && [c[0] * 0.5 | 0, c[1] * 0.5 | 0, c[2] * 0.5 | 0]);
  PIX.pCol = pCol; PIX.pOwn = pOwn; PIX.pFree = pFree;
  const sig = pCol.map(c => c ? c.join(',') : '').join(';') + '|' + pFree.join('');   // заливку пересчитываем, только если цвета правда изменились
  if (sig !== PIX.colSig) { PIX.colSig = sig; PIX.vtKey = ''; }
  if (PIX.ids) {
    // раскраска для отдалённого вида: вполовину разрешения (выборка каждого второго пикселя карты провинций)
    const tw = cv.width, th = cv.height, W = PIX.w, ids = PIX.ids, pr = PIX.provReg, st = W / tw;
    if (!PIX.buf || PIX.buf.width !== tw) PIX.buf = ctx.createImageData(tw, th);
    const d = PIX.buf.data; d.fill(0);
    for (let y = 0; y < th; y++) {
      const sy = Math.min(PIX.h - 1, Math.floor(y * st)) * W;
      for (let x = 0; x < tw; x++) {
        const i = sy + Math.min(W - 1, Math.floor(x * st)), v = ids[i];
        if (!v) { if (PIX.outer && PIX.outer[i] && !(PIX.mtn && PIX.mtn[i] === 2)) { const o = (y * tw + x) * 4; d[o] = 118; d[o + 1] = 116; d[o + 2] = 112; d[o + 3] = 175; } continue; }   // земли за краем зоны — серая вуаль
        if (pr[v] < 0 || pOwn[v] < 0) continue;
        const m = PIX.mtn && PIX.mtn[i] && !pFree[v], c = pCol[v], o = (y * tw + x) * 4;
        d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = pFree[v] ? (((x + y) % 5 === 0 || (x - y + 9999) % 5 === 0) ? 110 : 0) : (m ? (PIX.mtn[i] === 2 ? 20 : PIX.mtn[i] === 3 ? 115 : UI.ridgeA) : 190);
      }
    }
    ctx.putImageData(PIX.buf, 0, 0);
  } else if (PIX.idsFailed || !M.provs) {
    // запасной режим: грубая сетка регионов (только если точная карта провинций недоступна)
    const off = document.createElement('canvas'); off.width = M.GW; off.height = M.GH;
    const oc = off.getContext('2d'); const img = oc.createImageData(M.GW, M.GH);
    for (let i = 0; i < regionGrid.length; i++) { const v = regionGrid[i]; if (v < 0) continue; const c = regCol[v]; img.data.set([c[0], c[1], c[2], v === selIdx ? 160 : 112], i * 4); }
    oc.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true; ctx.drawImage(off, 0, 0, cv.width, cv.height);
    ctx.setTransform(cv.width / M.W, 0, 0, cv.height / M.H, 0, 0);
    const thick = new Path2D();
    if (typeof BORDERS === 'undefined') for (const [a, b, x1, y1, x2, y2] of borderSegs) if (regOwn[a] !== regOwn[b]) { thick.moveTo(x1, y1); thick.lineTo(x2, y2); }
    ctx.strokeStyle = 'rgba(15,5,15,.85)'; ctx.lineWidth = 3; ctx.stroke(thick);
  }
}
/* --- чёткий векторный контур выделения (SVG поверх карты) ---
   Берём пиксели провинции (или региона) из ids.png, обходим их границу,
   сглаживаем углы (алгоритм Чайкина) и рисуем линией постоянной толщины на экране. */
const SEL_CACHE = {};
function traceOutline(test, x0, y0, x1, y1) {
  const W = PIX.w, ids = PIX.ids, next = new Map();
  const add = (ax, ay, bx, by) => { const k = ax * 65536 + ay; (next.get(k) || next.set(k, []).get(k)).push(bx * 65536 + by); };
  const inS = (x, y) => x >= 0 && y >= 0 && x < W && y < PIX.h && test(ids[y * W + x]);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (!test(ids[y * W + x])) continue;
    if (!inS(x, y - 1)) add(x, y, x + 1, y);
    if (!inS(x + 1, y)) add(x + 1, y, x + 1, y + 1);
    if (!inS(x, y + 1)) add(x + 1, y + 1, x, y + 1);
    if (!inS(x - 1, y)) add(x, y + 1, x, y);
  }
  const loops = [];
  for (const [start] of next) {
    if (!next.get(start) || !next.get(start).length) continue;
    const pts = []; let k = start, guard = 0;
    while (guard++ < 200000) {
      const lst = next.get(k); if (!lst || !lst.length) break;
      const n = lst.pop(); pts.push([k >> 16 & 0xffff, k & 0xffff]); k = n;
      if (k === start) break;
    }
    if (pts.length >= 4) loops.push(pts);
  }
  const S = PIX.s;
  return loops.map(pts => {
    // убрать промежуточные точки на прямых, затем два прохода сглаживания
    let p = pts.filter((q, i) => { const a = pts[(i - 1 + pts.length) % pts.length], b = pts[(i + 1) % pts.length]; return !((a[0] === q[0] && q[0] === b[0]) || (a[1] === q[1] && q[1] === b[1])); });
    if (p.length < 3) p = pts;
    for (let it = 0; it < 2; it++) { const r = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; r.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]); } p = r; }
    return 'M' + p.map(q => (q[0] * S).toFixed(1) + ' ' + (q[1] * S).toFixed(1)).join('L') + 'Z';
  }).join('');
}
function provOutline(k) {
  const key = 'p' + k; if (SEL_CACHE[key]) return SEL_CACHE[key];
  const v = k + 1, o = v * 4, bb = PIX.bb; if (bb[o + 2] < 0) return '';
  return SEL_CACHE[key] = traceOutline(x => x === v, bb[o], bb[o + 1], bb[o + 2], bb[o + 3]);
}
function regionOutline(ri) {
  const key = 'r' + ri; if (SEL_CACHE[key]) return SEL_CACHE[key];
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; const bb = PIX.bb, pr = PIX.provReg;
  for (let v = 1; v < pr.length; v++) if (pr[v] === ri && bb[v * 4 + 2] >= 0) { x0 = Math.min(x0, bb[v * 4]); y0 = Math.min(y0, bb[v * 4 + 1]); x1 = Math.max(x1, bb[v * 4 + 2]); y1 = Math.max(y1, bb[v * 4 + 3]); }
  if (x1 < 0) return '';
  return SEL_CACHE[key] = traceOutline(x => x > 0 && pr[x] === ri, x0, y0, x1, y1);
}
