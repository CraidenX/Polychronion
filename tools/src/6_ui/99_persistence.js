/* ---------- 6. СОХРАНЕНИЕ И ЗАПУСК ---------- */
const SAVE_KEY = 'polychronion_save_v2';
const UI_KEYS = new Set(['_dp', '_de', '_rref', '_ox', '_oy', '_face', '_ft', '_ph']);   // поля показа — не в сохранение
function save() { const t = performance.now(); try { localStorage.setItem(SAVE_KEY, JSON.stringify(G, (k, v) => UI_KEYS.has(k) ? undefined : v)); } catch (e) { } PERF.save = performance.now() - t; }
function load() { try { const s = localStorage.getItem(SAVE_KEY); if (!s) return false; G = JSON.parse(s); if (!G.prov) initProv(); return true; } catch (e) { return false; } }
function hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; } }
function enterGame() { $('title').classList.add('hidden'); $('app').classList.remove('hidden'); if (!regionGrid) initMap(); else fitMap(); UI.sel = null; UI.selArmy = null; UI.tab = 'map'; ['map', 'court', 'state', 'log'].forEach(k => $('view-' + k).classList.toggle('hidden', k !== 'map')); renderAll(); if (G.over) showFinale();
  (window.requestIdleCallback || setTimeout)(() => { if (typeof roadsApply === 'function') roadsApply(); });   // AD1: разовая подготовка дорог — в простое, а не на первом щелчке
}
function showIntro() {
  return new Promise(res => {
    SFX.play('event');
    modal(`<div class="small muted">Пролог · Лето 1261</div><h2>Город снова ромейский</h2>
    <p>${esc(INTRO_TEXT)}</p>
    <div class="note"><b>Как играть.</b> Время идёт само, по дням: кнопки ❚❚ и 1–5 вверху (или пробел, клавиши 1–5, + и −). Игра начинается на паузе. Тяните карту мышью, колесо — масштаб. Нажмите на флажок своего войска (с золотой рамкой), затем на любую провинцию — войско пойдёт туда самым быстрым путём. Ctrl или Shift + щелчок — продлить маршрут через выбранную провинцию (свой путь). Правый щелчок — отменить приказ. Пунктир — морские пути (нужен флот). Горы: через хребты не пройти, кроме как по перевалу (чёрный пунктир), а переход через перевал занимает на 15 дней дольше. Войско во вражеском регионе осаждает его; штурм открывает экран боя. Во вкладке «Двор» — герои с поручениями, в «Государстве» — налоги, монета, законы, уния, флот и наследник.</div>
    <p class="small muted">Цель — дожить до 1354 года, встретив Чёрную смерть 1347 года сильной державой. Потеря Константинополя — конец игры.</p>
    <button class="main" id="introNext">Далее: кто будет править?</button>`);
    $('introNext').onclick = () => { closeModal(); res(); };
  });
}
async function startNew() { newGame(); enterGame(); await showIntro(); await runPrologue(); save(); renderAll(); }
// кнопки титула недоступны, пока карта не готова (иначе — чёрный экран): та же готовность, что у полоски «Карта готова»
function titleReady() { if (HEADLESS || location.protocol === 'file:') return true; const tl = document.getElementById('tload'); return !!(tl && tl.classList.contains('done')); }
function titleLock() {
  const r = titleReady();
  for (const id of ['tNew', 'tCont']) { const b = document.getElementById(id); if (!b) continue; b.disabled = !r; b.title = r ? '' : 'Карта ещё загружается…'; b.style.opacity = r ? '' : '0.45'; b.style.cursor = r ? '' : 'wait'; }
  if (!r) setTimeout(titleLock, 200);
}
function boot() {
  if (typeof GAME_VERSION !== 'undefined' && $('tver')) $('tver').textContent = versionText(GAME_VERSION);
  $('titlebtns').innerHTML = `<button class="main" id="tNew">Новая игра</button>${hasSave() ? '<button id="tCont">Продолжить</button>' : ''}`;
  $('tNew').onclick = () => { if (!titleReady()) return; startNew(); };
  if ($('tCont')) $('tCont').onclick = () => { if (!titleReady()) return; if (load()) enterGame(); };
  titleLock();
  document.addEventListener('keydown', e => {
    if (!G || !$('modal').classList.contains('hidden') || !$('battle').classList.contains('hidden') || $('app').classList.contains('hidden')) return;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (e.key === 'm' || e.key === 'M' || e.key === 'ь' || e.key === 'Ь') setMapMode(UI.mapMode === 'geo' ? 'pol' : 'geo');
    if (e.key === 'k' || e.key === 'K' || e.key === 'л' || e.key === 'Л') { UI.navDbg = !UI.navDbg; toast(UI.navDbg ? 'Путь выбранного войска: тонкая — точный путь по пикселям, точки — узлы после выпрямления, квадраты — коридор поиска' : 'Отладка пути выключена'); scheduleVector(); }
    if (e.key === 'l' || e.key === 'L' || e.key === 'д' || e.key === 'Д') { COVD.on = !COVD.on; toast(COVD.on ? 'Плотность объектов (окно 30 px): зелёный < 30 %, красный > 50 %' : 'Плотность объектов скрыта'); if (COVD.on && !COVD.im) { COVD.im = new Image(); COVD.im.onload = () => scheduleVector(); COVD.im.src = 'coverage.png'; } scheduleVector(); }
    if (e.key === 'j' || e.key === 'J' || e.key === 'о' || e.key === 'О') { MCD.on = !MCD.on; toast(MCD.on ? 'Проходимость: зелёный — быстро, бурый — медленно, красный — непроходимо, жёлтый — перевал, синий — брод, белый — мост, голубой — переправа на лодках' : 'Растр проходимости скрыт'); if (MCD.on) mcLoad(); scheduleVector(); }
    if ((e.key === 'g' || e.key === 'G' || e.key === 'п' || e.key === 'П') && GRID.ok) { UI.gridDbg = !UI.gridDbg; UI._lastToast = null; toast(UI.gridDbg ? 'Сетка перемещений: зелёный — быстро, охра — медленно (горы, лес, болото), красный — непроходимые хребты, серый — вне игры; точки — броды, синие — большие реки (G — скрыть).' : 'Сетка скрыта.'); scheduleVector(); }
    if (e.key === ' ') { e.preventDefault(); setSpeed(UI.speed ? 0 : (UI.lastSpeed || 1)); }
    if (['1', '2', '3', '4', '5'].includes(e.key)) setSpeed(+e.key);
    if (e.key === '+' || e.key === '=') setSpeed(Math.min(5, (UI.speed || UI.lastSpeed || 0) + 1));
    if (e.key === '-') setSpeed(Math.max(0, UI.speed - 1));
    if (e.key === 'Escape') deselect();
    if (e.key === 's' || e.key === 'S' || e.key === 'ы' || e.key === 'Ы') { const a = UI.selArmy && G.armies.find(x => x.id === UI.selArmy); if (a && a.owner === 'byz' && (a.path.length || (a.wps && a.wps.length))) { armyHalt(a); toast(`${a.name}: стоять.`); } }
    if (e.key === 'Tab') { e.preventDefault(); cycleArmy(e.shiftKey ? -1 : 1); }
    if (e.key === 'f' || e.key === 'F' || e.key === 'а' || e.key === 'А') { UI.follow = !UI.follow && !!UI.selArmy; toast(UI.follow ? 'Камера следует за войском (F — выключить)' : 'Камера свободна'); }
    if (e.key === 'F9') { e.preventDefault(); PERF.on = !PERF.on; perfPanel(); }
  });
}
if (!HEADLESS) boot();
