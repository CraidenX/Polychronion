/* --- заранее загружаем карту (с самого титульного экрана), со шкалой загрузки --- */
const PRE = { got: {}, total: { img: 3300000, ids: 600000 }, p: null, ready: false, imgOk: false };
function prefetch(url, key) {
  if (typeof fetch === 'undefined' || location.protocol === 'file:') return Promise.resolve(url);
  return fetch(url).then(r => {
    if (!r.ok || !r.body) return url;
    const len = +r.headers.get('content-length'); if (len) PRE.total[key] = len;
    const rd = r.body.getReader(), parts = []; let got = 0;
    const pump = () => rd.read().then(({ done, value }) => {
      if (done) { PRE.got[key] = PRE.total[key] = got; loadProgress(); return URL.createObjectURL(new Blob(parts)); }
      parts.push(value); got += value.length; PRE.got[key] = got; loadProgress(); return pump();
    });
    return pump();
  }).catch(() => url);
}
function loadProgress() {
  if (HEADLESS) return;
  const got = (PRE.got.img || 0) + (PRE.got.ids || 0), tot = PRE.total.img + PRE.total.ids;
  const pct = Math.min(100, Math.round(got / tot * 100)), done = PRE.ready && PRE.imgOk;
  const txt = got >= tot ? 'Подготовка карты…' : `Загрузка карты: ${pct}%`;
  const fr = typeof prlFrac === 'function' ? prlFrac() : 1, all = Math.min(100, Math.round(Math.min(1, got / tot) * 35 + fr * 65)), ready = got >= tot && fr >= 1;
  const tf = document.getElementById('tfill'); if (tf) tf.style.width = all + '%';
  const tt = document.getElementById('ttxt'); if (tt) tt.textContent = ready ? 'Карта готова' : got >= tot ? `Подготовка карты… ${all}%` : `Загрузка карты: ${all}%`;
  if (ready && document.getElementById('tload')) document.getElementById('tload').classList.add('done');
  const ml = document.getElementById('maploading');
  if (ml) { ml.querySelector('.lfill').style.width = pct + '%'; ml.querySelector('.ltxt').textContent = txt; ml.classList.toggle('done', done); }
}
// стиль подложки: акварель (по умолчанию) или прежняя «снимок»; выбор — в меню, запоминается
const MAPSTYLE = (() => { try { return localStorage.getItem('poly_style') || 'wc'; } catch (e) { return 'wc'; } })();
const WCV = MAPSTYLE === 'wc2' ? '2' : '', ISWC = MAPSTYLE === 'wc' || MAPSTYLE === 'wc2';
const MAPSRC = ISWC ? `map_wc${WCV}.jpg` : 'map.jpg', HIDIR = ISWC ? `hi_wc${WCV}` : 'hi';
const STYLENAMES = { wc: 'акварель, крупные значки', wc2: 'акварель, мелкие значки', sat: 'прежний' };
if (!HEADLESS) PRE.p = { img: prefetch(MAPSRC, 'img'), ids: prefetch('ids.png', 'ids') };
/* --- версия игры: номер сборки; раз в минуту проверяем, не вышла ли новая --- */
function versionText(v) { return v ? `версия ${v.v} · ${v.date}` : ''; }
function checkVersion() {
  if (HEADLESS || typeof fetch === 'undefined' || location.protocol === 'file:' || typeof GAME_VERSION === 'undefined') return;
  fetch('version.json?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(v => {
    if (!v || v.v <= GAME_VERSION.v || document.getElementById('newver')) return;
    const d = document.createElement('div'); d.id = 'newver';
    d.innerHTML = `Вышла новая ${esc(versionText(v))}. <button class="small main">Обновить</button>`;
    d.querySelector('button').onclick = () => location.reload();
    document.body.appendChild(d);
  }).catch(() => { });
}
if (!HEADLESS) { setTimeout(checkVersion, 4000); setInterval(checkVersion, 60000); }

