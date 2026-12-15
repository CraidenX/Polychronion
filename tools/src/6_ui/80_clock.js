/* --- часы: реальное время с паузой и тремя скоростями --- */
// AB3: 5 с/день, 2 с/день, 1 с/день, 3 дня/с, 8 дней/с
const DAYS_PER_SEC = [0, 0.2, 0.5, 1, 3, 8];
// AB4: замеры (F9): кадры в секунду, самый долгий кадр за 10 с, мс на игровой день, мс на перерисовку интерфейса, память, деревья в кадре
const PERF = { on: false, fr: [], day: [], ui: [], sel: [], lay: new Map(), partial: 0, fills: 0, trees: 0, last: 0, save: 0 };
// AD4: время слоя за кадр — среднее и худшее за 10 с (суммируется, если слой рисовался в кадре несколько раз)
function perfLay(name, ms) { const now = performance.now(); let a = PERF.lay.get(name); if (!a) PERF.lay.set(name, a = []); a.push([now, ms]); }
function perfFrame(now) {
  requestAnimationFrame(perfFrame);
  const gap = now - PERF.last;
  // AD4: «долгий кадр» — без скрытой вкладки и промежутков больше 2 с (свёрнуто, отладчик, переключение окна)
  if (PERF.last && !document.hidden && !PERF.wasHidden && gap <= 2000) PERF.fr.push([now, gap]);
  PERF.wasHidden = document.hidden; PERF.last = now;
  while (PERF.fr.length && now - PERF.fr[0][0] > 10000) PERF.fr.shift();
  for (const a of PERF.lay.values()) while (a.length && now - a[0][0] > 10000) a.shift();
  for (const k of ['day', 'ui', 'sel']) if (PERF[k].length > 60) PERF[k].splice(0, PERF[k].length - 60);
  if (PERF.on && (!PERF.shown || now - PERF.shown > 500)) { PERF.shown = now; perfPanel(); }
}
if (!HEADLESS) addEventListener('visibilitychange', () => { PERF.wasHidden = true; });
function perfStats() {
  const now = performance.now(), f1 = PERF.fr.filter(f => now - f[0] <= 1000), avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0, mx = a => a.length ? Math.max(...a) : 0;
  const mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null, nF = Math.max(1, PERF.fr.length), lay = {};
  for (const [k, a] of PERF.lay) if (a.length) { const t = a.reduce((s, q) => s + q[1], 0); lay[k] = { avg: +(t / nF).toFixed(1), max: +mx(a.map(q => q[1])).toFixed(1), n: a.length }; }
  return { fps: f1.length, maxFrame: Math.round(mx(PERF.fr.map(f => f[1]))), avgFrame: +avg(PERF.fr.map(f => f[1])).toFixed(1), dayMs: +avg(PERF.day.slice(-20)).toFixed(1), dayMax: Math.round(mx(PERF.day.slice(-20))), uiMs: +avg(PERF.ui.slice(-20)).toFixed(1), selMs: +avg(PERF.sel.slice(-10)).toFixed(1), selMax: +mx(PERF.sel.slice(-10)).toFixed(1), memMB: mem, trees: PERF.trees, save: +PERF.save.toFixed(1), partial: PERF.partial, fills: PERF.fills, lay };
}
function perfPanel() {
  let p = $('perfp'); if (!PERF.on) { if (p) p.remove(); return; }
  if (!p) { p = document.createElement('div'); p.id = 'perfp'; p.style.cssText = 'position:fixed;right:8px;bottom:8px;z-index:60;background:rgba(15,12,8,.88);color:#e8e0c8;font:12px/1.45 monospace;padding:6px 10px;border-radius:6px;pointer-events:none;white-space:pre'; document.body.appendChild(p); }
  const s = perfStats(), pad = (t, n) => (t + ' '.repeat(n)).slice(0, n);
  const L = Object.entries(s.lay).sort((a, b) => b[1].avg - a[1].avg).map(([k, q]) => `  ${pad(k, 22)} ${pad(q.avg.toFixed(1), 5)} ${q.max.toFixed(1)}`).join('\n');
  p.textContent = `кадров/с        ${s.fps}  (кадр ср ${s.avgFrame} мс)\nдолгий кадр 10с ${s.maxFrame} мс\nигровой день    ${s.dayMs} мс (макс ${s.dayMax})\nщелчок (выбор)  ${s.selMs} мс (макс ${s.selMax})\nперерисовка UI  ${s.uiMs} мс\nсохранение      ${s.save} мс\nпамять JS       ${s.memMB == null ? '—' : s.memMB + ' МБ'}\nдеревьев в кадре ${s.trees}\nкусков ждёт     ${TCH.q.length + TCH.pend.size}\nпоказано подменой ${TCH.sub}\nпусто           ${TCH.empty}\nслои за 10 с, мс/кадр: ср  худш.\n${L || '  —'}`;
}
if (!HEADLESS) requestAnimationFrame(perfFrame);
UI.speed = 0; UI.autoPause = true;
try { UI.autoPause = localStorage.getItem('poly_autopause') !== 'off'; } catch (e) { }
function setSpeed(v) { if (!v && UI.speed && G && UI.saveT) { clearTimeout(UI.saveT); UI.saveT = 0; save(); } UI.speed = v; if (v) { UI.lastSpeed = v; SFX.play('turn'); } document.querySelectorAll('[data-spd]').forEach(b => b.classList.toggle('on', +b.dataset.spd === v)); }
let clockAcc = 0, clockLast = 0;
// AB1: дробь дня для войска. Пока идёт расчёт дня, войска, уже сдвинутые на сутки (rt вырос), берут clockAcc − 1 — без отката назад
const DAYRUN = { on: false, rt: new Map() };
function dayFrac(a) {
  // до расчёта дня дробь может чуть перейти за 1 (кадр, в котором наступил новый день): без упора и без рывка после расчёта
  const f = Math.min(2, clockAcc), k = a ? armySpd(a) : 1;   // AC3: × скорость войска (время маршрута — в днях хода пехоты)
  if (DAYRUN.on && a) { const r0 = DAYRUN.rt.get(a); if (r0 !== undefined && (a.rt || 0) !== r0[0] || r0 && a.route !== r0[1]) return Math.max(0, Math.min(1, clockAcc - 1)) * k; }
  return f * k;
}
function clockFrame(now) {
  requestAnimationFrame(clockFrame);
  const dt = clockLast ? Math.min(0.25, (now - clockLast) / 1000) : 0; clockLast = now;
  if (!G || G.over || !UI.speed || busy || $('app').classList.contains('hidden') || !$('modal').classList.contains('hidden') || !$('battle').classList.contains('hidden')) return;
  clockAcc += dt * DAYS_PER_SEC[UI.speed];
  if (HZ.ok && GRID.ok && SUBT.k < 19 && Math.floor(Math.min(clockAcc, 0.999) * 20) > SUBT.k) { subTicks(); return; }   // AC3: проверки столкновений 20 раз в день
  if (clockAcc >= 1) runDay();
  else if (GRID.ok && G.armies.some(a => a.route)) moveMarkers();   // плавное движение войск между днями
}
// AB4: ежедневная частичная перерисовка: верхняя строка, боковая панель, метки; заливка и границы — только при смене владельца
function ownSig() { syncProv(); let h = 0; for (const id in G.regions) { const o = G.regions[id].owner; for (let i = 0; i < o.length; i++) h = (h * 31 + o.charCodeAt(i)) | 0; h = (h * 7 + 1) | 0; } if (G.prov) for (const o of G.prov) { const t = o || ''; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; h = (h * 5 + 3) | 0; } return h; }
function dayRedraw() {
  const tR = performance.now(), sig = ownSig();
  renderTop(); renderTabs();
  if (UI.tab === 'map') { if (sig !== UI.ownSig) { UI.ownSig = sig; UI.ownSigR = ''; applyNames(); drawOverlay(); SELP.key = ''; drawVector(); PERF.fills++; } renderMarkers(); renderSide(); }
  else if (UI.tab === 'court') renderCourt(); else if (UI.tab === 'state') renderState(); else if (UI.tab === 'log') renderLog();
  PERF.ui.push(performance.now() - tR); perfLay('интерфейс', performance.now() - tR); PERF.partial++;
}
// сохранение — не чаще раза в 3 с (и при паузе / уходе со страницы)
function saveSoon() { if (UI.saveT) return; UI.saveT = setTimeout(() => { UI.saveT = 0; save(); }, 3000); }
if (!HEADLESS) { addEventListener('visibilitychange', () => { if (document.hidden && G) save(); }); addEventListener('pagehide', () => { if (G) save(); }); }
async function subTicks() {
  busy = true; let ev = false;
  try { const K = Math.min(19, Math.floor(Math.min(clockAcc, 0.999) * 20)); while (SUBT.k < K && G && !G.over) { SUBT.k++; if (await holdTick(SUBT.k / 20)) ev = true; } }
  finally { busy = false; }
  if (!G) return; if (G.over) { save(); renderAll(); showFinale(); return; }
  if (ev) { saveSoon(); dayRedraw(); scheduleVector(); } else if (G.armies.some(a => a.route)) moveMarkers();
}
async function runDay() {
  DAYRUN.on = true; DAYRUN.rt.clear(); for (const a of G.armies) DAYRUN.rt.set(a, [a.rt || 0, a.route]);
  if (typeof navResume === 'function') navResume();
  const tD = performance.now();
  try { await runDay1(); } finally { DAYRUN.on = false; clockAcc = Math.min(Math.max(0, clockAcc - 1), 3); PERF.day.push(performance.now() - tD); }
}
async function runDay1() {
  const before = G.log.length ? G.log[0] : null, season = G.season;
  const mineBefore = new Set(myRegions().filter(r => G.armies.some(a => a.region === r.id && atWar('byz', a.owner))).map(r => r.id));
  const changed = await advanceDay();
  if (!G) return;
  if (G.over) { save(); renderAll(); showFinale(); return; }
  const fresh = G.log.slice(0, Math.max(0, G.log.indexOf(before)));
  const threat = myRegions().filter(r => G.armies.some(a => a.region === r.id && atWar('byz', a.owner)) && !mineBefore.has(r.id));
  if (changed) { save(); renderAll(); } else if (fresh.length) { saveSoon(); dayRedraw(); } else { $('tdate') && ($('tdate').textContent = dayDate()); renderArmies(); if (G.day % 3 === 0 && myArmies().some(x => x.leg)) scheduleVector(); if (UI.selArmy && G.day % 2 === 0) renderSide(); }   // карта — только ради линий маршрутов, и не каждый день
  if (UI.autoPause && (threat.length || fresh.some(l => l.k === 'imp'))) {
    setSpeed(0); toast(threat.length ? `Враг вошёл в наши земли: ${threat.map(r => RNAME[r.id]).join(', ')}. Пауза.` : 'Важное событие — пауза.');
  }
}
if (!HEADLESS) requestAnimationFrame(clockFrame);

