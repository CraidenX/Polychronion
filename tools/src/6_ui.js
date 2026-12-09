
/* ---------- 5. ИНТЕРФЕЙС ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const UI = { tab: 'map', sel: null, selArmy: null, view: { x: 0, y: 0, z: 0.6 }, ridgeA: 85, dayTicks: true, mapMode: 'geo', sborder: 'black', passcol: 'black' };
// хребты: в цвет владельца (по умолчанию) или всегда своего, коричневого цвета — настройка в меню
try { UI.dayTicks = localStorage.getItem('poly_dayticks') !== 'off'; } catch (e) { }
try { if (localStorage.getItem('poly_ridge') === 'own') UI.ridgeA = 190; UI.sborder = localStorage.getItem('poly_sborder') || 'black'; UI.passcol = localStorage.getItem('poly_passcol') || 'black'; } catch (e) { }
// граница держав: чёрная, красная или без неё (настройка в меню)
// перевал: [цвет пунктира, цвет подложки]
const PASSCOL = { black: ['#140c10', 'rgba(240,226,190,.75)'], red: ['#d21c1c', 'rgba(255,240,215,.7)'], brown: ['#4a2408', 'rgba(240,214,160,.8)'] };
const SBORDER = { black: 'rgba(12,4,12,.95)', red: 'rgba(205,22,22,.95)', none: null };
function toast(t) { const d = document.createElement('div'); d.textContent = t; $('toast').appendChild(d); setTimeout(() => d.remove(), 4200); while ($('toast').children.length > 4) $('toast').firstChild.remove(); }
function bar(v, max = 100, col) { return `<div class="bar"><i style="width:${clamp(v / max * 100, 0, 100)}%;${col ? 'background:' + col : ''}"></i></div>`; }
function sign(n) { n = Math.round(n); return (n >= 0 ? '+' : '') + n; }
function moodCol(m) { return m > 60 ? 'var(--good)' : m > 35 ? 'var(--warn)' : 'var(--bad)'; }

function renderAll() { if (!G) return; const tR = performance.now(); renderAll0(); const d = performance.now() - tR; PERF.ui.push(d); perfLay('интерфейс', d); }
function renderAll0() { syncProv(); applyNames(); renderTop(); renderTabs(); if (UI.tab === 'map') { const sg = ownSig() + '|' + UI.ridgeA + '|' + UI.mapMode; if (sg !== UI.ownSigR || !PIX.pCol) { UI.ownSigR = sg; drawOverlay(); drawVector(); } else scheduleVector(); SELP.key = ''; renderMarkers(); renderSide(); } if (UI.tab === 'court') renderCourt(); if (UI.tab === 'state') renderState(); if (UI.tab === 'log') renderLog(); }

function renderTop() {
  const I = computeIncome();
  $('top').innerHTML = `<span class="date" id="tdate" title="${SEASONS[G.season]} ${G.year}">${dayDate()}</span>
   <span class="stat rul" title="${esc(ruler().desc)}">♛ ${esc(ruler().name)}</span>
   <span class="stat" title="Казна (тыс. иперпиров) и ожидаемый итог за сезон">⛁ ${fmt(G.treasury)} <span class="${I.total >= 0 ? 'good' : 'bad'}">(${sign(I.total)})</span></span>
   <span class="stat" title="Порядок в державе">⚖ Порядок ${Math.round(G.order)}</span>
   <span class="stat" title="Единство Церкви">☦ Церковь ${Math.round(G.church)}</span>
   <span class="stat" title="Престиж императора">✦ Престиж ${Math.round(G.prestige)}</span>
   <span class="stat" title="Областей у ромеев">▦ ${myRegions().length}</span>
   <span class="sp"></span>
   <span class="clock">${[['0', '❚❚', 'Пауза (пробел)'], ['1', '1', '5 с/день (клавиша 1)'], ['2', '2', '2 с/день (2)'], ['3', '3', '1 с/день (3)'], ['4', '4', '3 дня/с (4)'], ['5', '5', '8 дней/с (5)']].map(([v, t, ti]) => `<button class="spd ${UI.speed === +v ? 'on' : ''}" data-spd="${v}" title="${ti}">${t}</button>`).join('')}</span>
   <button id="bMenu">Меню</button>`;
  $('top').querySelectorAll('[data-spd]').forEach(b => b.onclick = () => setSpeed(+b.dataset.spd));
  $('bMenu').onclick = showMenu;
}
function renderTabs() {
  const tabs = [['map', 'Карта'], ['court', 'Двор'], ['state', 'Государство'], ['log', 'Летопись']];
  $('tabs').innerHTML = tabs.map(([k, n]) => `<button class="${UI.tab === k ? 'sel' : ''}" data-t="${k}">${n}</button>`).join('') + `<span class="small muted" style="margin-left:auto;align-self:center">${G.autoBattle ? 'Бои: автоматически' : ''}</span>`;
  $('tabs').querySelectorAll('button').forEach(b => b.onclick = () => { UI.tab = b.dataset.t; ['map', 'court', 'state', 'log'].forEach(k => $('view-' + k).classList.toggle('hidden', k !== UI.tab)); renderAll(); });
}
async function doEndTurn(n) {
  if (busy || G.over) return;
  SFX.play('turn');
  for (let i = 0; i < n; i++) {
    const before = G.log.length ? G.log[0] : null;
    await endTurn();
    save();
    renderAll();
    if (G.over) { showFinale(); return; }
    const imp = G.log.slice(0, Math.max(0, G.log.indexOf(before))).some(l => l.k === 'imp');
    const threat = myRegions().some(r => G.armies.some(a => a.region === r.id && atWar('byz', a.owner)));
    if (n > 1 && (imp || threat)) break;
  }
}


/* --- звуки (синтез Web Audio, без файлов и без музыки) --- */
const SFX = (() => {
  let ctx = null, master = null;
  let on = true; try { on = localStorage.getItem('poly_sound') !== 'off'; } catch (e) { }
  function ac() {
    if (!on) return null;
    try {
      if (!ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination); }
      if (ctx.state === 'suspended') ctx.resume();
    } catch (e) { return null; }
    return ctx;
  }
  function tone(f, dur, type = 'sine', vol = 0.08, delay = 0, f2 = null, lp = null) {
    const c = ac(); if (!c) return; const t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o; if (lp) { const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; o.connect(fl); node = fl; }
    node.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, freq, vol = 0.1, delay = 0, type = 'bandpass', f2 = null) {
    const c = ac(); if (!c) return; const t = c.currentTime + delay;
    const n = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = c.createBufferSource(); src.buffer = buf;
    const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(freq, t); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur); fl.Q.value = 1.2;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl); fl.connect(g); g.connect(master); src.start(t);
  }
  const last = {};
  const S = {
    click: () => tone(1300, 0.035, 'square', 0.025, 0, 900, 3000),
    select: () => { tone(660, 0.09, 'sine', 0.07); tone(990, 0.12, 'sine', 0.045, 0.05); },
    army: () => { tone(196, 0.22, 'sawtooth', 0.05, 0, null, 900); tone(294, 0.3, 'sawtooth', 0.045, 0.1, null, 900); },
    turn: () => { tone(392, 1.1, 'sine', 0.11); tone(784, 0.7, 'sine', 0.035); tone(1176, 0.4, 'sine', 0.015); },
    event: () => { tone(523, 0.35, 'triangle', 0.06); tone(659, 0.4, 'triangle', 0.05, 0.09); tone(784, 0.55, 'triangle', 0.045, 0.18); },
    coin: () => { tone(1760, 0.07, 'square', 0.03, 0, null, 5000); tone(2350, 0.12, 'square', 0.025, 0.06, null, 5000); },
    hit: () => { noise(0.14, 900, 0.22); tone(150, 0.12, 'square', 0.05, 0, 70, 600); },
    arrow: () => { noise(0.22, 2500, 0.07, 0, 'bandpass', 6000); },
    rout: () => tone(330, 0.5, 'sawtooth', 0.045, 0, 140, 1200),
    win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.45, 'triangle', 0.07, i * 0.11)),
    lose: () => [440, 349, 294, 220].forEach((f, i) => tone(f, 0.5, 'sine', 0.07, i * 0.15)),
    alert: () => { tone(880, 0.12, 'sine', 0.06); tone(660, 0.16, 'sine', 0.05, 0.11); },
    error: () => tone(170, 0.16, 'square', 0.04, 0, null, 900),
    bell: () => { tone(262, 2.2, 'sine', 0.12); tone(523, 1.6, 'sine', 0.05); tone(659, 1.2, 'sine', 0.025); },
  };
  return {
    play(k) { try { const now = Date.now(); if (!on || !S[k] || (last[k] && now - last[k] < 350)) return; last[k] = now; S[k](); } catch (e) { } },
    get on() { return on; },
    ctx() { return ctx; }, out() { return master; },
    toggle() { on = !on; try { localStorage.setItem('poly_sound', on ? 'on' : 'off'); } catch (e) { } if (on) S.select(); return on; },
  };
})();
if (!HEADLESS) document.addEventListener('click', e => { if (e.target.closest && e.target.closest('button') && !e.target.closest('.nosfx')) SFX.play('click'); }, true);

/* --- звуки природы: настоящие записи (папка sounds/, авторы — sounds/CREDITS.txt; готовит tools/mksounds.py).
   Море: ровный плеск волн (петля) и чайки — громкость от того, сколько берега на экране и насколько близко камера.
   Горы: ветер (петля), редкие порывы и крики хищных птиц — громкость от того, сколько гор на экране. Вдали от того и другого — тишина --- */
const SEASND = (() => {
  let on = true; try { on = localStorage.getItem('poly_seasnd') !== 'off'; } catch (e) { }
  const st = { sea: null, mt: null, lib: null, loading: false, nextGull: 0, nextGust: 0, nextRaptor: 0, lastG: -1, lastR: -1 };
  const R = Math.random;
  // петля без шва: срезаем края (паузы mp3) и плавно сводим конец записи с её началом
  function loopify(c, b, F) {
    const sr = b.sampleRate, cut = Math.floor(0.08 * sr), f = Math.floor(F * sr), n = b.length - 2 * cut - f;
    if (n < 2 * f) return b;
    const o = c.createBuffer(b.numberOfChannels, n, sr);
    for (let ch = 0; ch < b.numberOfChannels; ch++) {
      const s = b.getChannelData(ch), d = o.getChannelData(ch);
      for (let i = 0; i < n; i++) d[i] = s[cut + i];
      for (let i = 0; i < f; i++) { const a = i / f; d[i] = s[cut + i] * Math.sqrt(a) + s[cut + n + i] * Math.sqrt(1 - a); }
    }
    return o;
  }
  function loop(c, buf, gain, out) { const s = c.createBufferSource(), g = c.createGain(); s.buffer = buf; s.loop = true; g.gain.value = gain; s.connect(g); g.connect(out); s.start(0, R() * 10); }
  // звуки грузятся (~1,2 МБ) только когда звук уже включён — после первого клика игрока
  async function loadLib(c) {
    st.loading = true;
    try {
      const m = await (await fetch('sounds/sounds.json')).json();
      const get = f => fetch('sounds/' + f).then(r => r.arrayBuffer()).then(b => new Promise((ok, no) => c.decodeAudioData(b, ok, no)));
      const lib = { gull: await Promise.all(m.gull.map(get)), gust: await Promise.all(m.gust.map(get)), raptor: await Promise.all(m.raptor.map(get)),
        sea: loopify(c, await get(m.sea), 3), wind: loopify(c, await get(m.wind), 3), wf: m.wf ? loopify(c, await get(m.wf), 3) : null };
      loop(c, lib.sea, 0.4, st.sea); loop(c, lib.wind, 0.4, st.mt);   // море — на ~18% тише прежнего плеска с волнами
      st.lib = lib;
    } catch (e) { }   // нет файлов (например, игра открыта как файл с диска) — просто без звуков природы
  }
  function play(c, out, buf, vol, pan, lp, when = 0) {   // одна запись: чуть другая высота, своё место в стереопанораме, даль — глуше
    const s = c.createBufferSource(); s.buffer = buf; s.playbackRate.value = 0.94 + R() * 0.12;
    const g = c.createGain(); g.gain.value = vol; let node = s;
    if (lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; s.connect(f); node = f; }
    node.connect(g);
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(out); } else g.connect(out);
    s.start(c.currentTime + when);
  }
  // AH3: шум водопада — своя петля на каждый водопад: громкость 0,35·clamp((z−2)/2)·max(0, 1−d)², d — от центра экрана в долях полудиагонали;
  // панорама — по положению на экране по горизонтали; даль — глуше (нижние частоты 1500 Гц на краю → 6000 Гц в центре)
  function wfInit(c) {
    st.wf = (TSP.lms || []).filter(l => l.wf).map(l => { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = st.lib.wf; s.loop = true; f.type = 'lowpass'; f.frequency.value = 1500; g.gain.value = 0;
      s.connect(f); f.connect(g); let p = null; if (c.createStereoPanner) { p = c.createStereoPanner(); g.connect(p); p.connect(SFX.out()); } else g.connect(SFX.out()); s.start(0, R() * 15); return { l, f, g, p }; });
  }
  function wfLevels() {   // [громкость, панорама, частота среза] каждого водопада
    if (!G || UI.tab !== 'map' || $('app').classList.contains('hidden') || document.hidden) return null;
    const v = UI.view, z = v.z, w = $('mapwrap'), W = w.clientWidth, H = w.clientHeight, hd = Math.hypot(W, H) / 2, zk = clamp((z - 2) / 2, 0, 1);
    return (TSP.lms || []).filter(l => l.wf).map(l => { const sx = v.x + l.x * z, sy = v.y + l.y * z, d = Math.hypot(sx - W / 2, sy - H / 2) / hd, n = Math.max(0, 1 - d);
      return [0.35 * zk * n * n, clamp((sx - W / 2) / (W / 2), -1, 1), 1500 + 4500 * n]; });
  }
  const pick = (a, k) => { let i = Math.floor(R() * a.length); if (i === st[k] && a.length > 1) i = (i + 1) % a.length; st[k] = i; return a[i]; };   // не повторять одну запись подряд
  function gull(c, out, near) { const d = 0.55 + 0.45 * R(); play(c, out, pick(st.lib.gull, 'lastG'), 1.2 * d * (0.6 + 0.4 * near), (R() - 0.5) * 1.5, 3000 + 6000 * d); }
  function raptor(c, out) { const d = 0.4 + 0.6 * R(); play(c, out, pick(st.lib.raptor, 'lastR'), 0.75 * d, (R() - 0.5) * 1.6, 2500 + 6000 * d); }
  function gust(c, out) { play(c, out, st.lib.gust[Math.floor(R() * st.lib.gust.length)], 0.35 + 0.2 * R(), (R() - 0.5) * 1.2, 0); }
  // что видно на экране: сетка точек — где рядом и море, и суша (берег), и где горы
  function level() {
    if (!G || UI.tab !== 'map' || $('app').classList.contains('hidden') || document.hidden || !WV.md || !MAPINFO) return [0, 0, 0];
    const v = UI.view, z = v.z, w = $('mapwrap'), W = w.clientWidth, H = w.clientHeight, NX = 24, NY = 15, r = Math.min(W / NX, H / NY) * 0.6;
    const m = (a, b) => seaAt((a - v.x) / z, (b - v.y) / z) > 127, md = mtDensity(), ps = PIX.s || 2;
    let sea = 0, coast = 0, hills = 0;
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const sx = (i + 0.5) * W / NX, sy = (j + 0.5) * H / NY, c0 = m(sx, sy); if (c0) sea++;
      if (c0 !== m(sx + r, sy) || c0 !== m(sx - r, sy) || c0 !== m(sx, sy + r) || c0 !== m(sx, sy - r)) coast++;
      if (md && !c0) { const mx = Math.floor((sx - v.x) / z / ps / 16), my = Math.floor((sy - v.y) / z / ps / 16); if (mx >= 0 && my >= 0 && mx < md.w && my < md.h) hills += md.d[my * md.w + mx]; }
    }
    const n = NX * NY, zs = z * MAPINFO.W / 5298, zf = clamp(0.3 + 0.45 * zs, 0.3, 1);
    return [clamp(coast / n * 3.5 + sea / n * 0.3, 0, 1) * zf, clamp(coast / n * 4, 0, 1) * clamp((zs - 0.6) / 1.2, 0, 1), clamp(hills / Math.max(n - sea, n * 0.25) * 1.6, 0, 1) * zf]   // горы — доля среди суши на экране;
  }
  // плотность гор по клеткам 16×16 пикселей маски рельефа (1 — значок горы), сглаженная и нормированная: 1 — сплошной хребет
  function mtDensity() {
    if (st.md !== undefined && st.mdSrc === PIX.mtn) return st.md;
    const mt = PIX.mtn; st.mdSrc = mt; if (!mt) return st.md = null;
    const W = PIX.w, H = PIX.h, w = Math.ceil(W / 16), h = Math.ceil(H / 16), a = new Float32Array(w * h), d = new Float32Array(w * h);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (mt[y * W + x] === 1) a[(y >> 4) * w + (x >> 4)]++;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let t = 0, c = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < w && Y < h) { t += a[Y * w + X]; c++; } } d[y * w + x] = Math.min(1, t / c / 256 / 0.18); }   // 18% пикселей под значками — уже «горы»
    return st.md = { w, h, d };
  }
  if (!HEADLESS) setInterval(() => {
    const c = SFX.ctx(); if (!c || c.state !== 'running') return;
    if (!st.sea) { for (const k of ['sea', 'mt']) { st[k] = c.createGain(); st[k].gain.value = 0; st[k].connect(SFX.out()); } const t = c.currentTime; st.nextGull = t + 5 + R() * 8; st.nextGust = t + 8 + R() * 10; st.nextRaptor = t + 10 + R() * 15; }
    const [lv, near, mv] = on && SFX.on ? level() : [0, 0, 0], now = c.currentTime;   // общие «Звуки» выключены — природа тоже молчит
    const wl = on && SFX.on && TSP.st === 2 ? wfLevels() : null, wv = wl ? Math.max(0, ...wl.map(q => q[0])) : 0;
    if (!st.loading && (lv > 0 || mv > 0 || wv > 0)) loadLib(c);
    if (!st.wf && st.lib && st.lib.wf && TSP.st === 2) wfInit(c);
    if (st.wf) st.wf.forEach((q, i) => { const [g, p, f] = wl && wl[i] || [0, 0, 1500]; q.g.gain.setTargetAtTime(g, now, 0.3); q.f.frequency.setTargetAtTime(f, now, 0.3); if (q.p) q.p.pan.setTargetAtTime(p, now, 0.3); });
    st.sea.gain.setTargetAtTime(lv * 0.7, now, 0.8); st.mt.gain.setTargetAtTime(mv * 0.7, now, 1.2);
    if (!st.lib) return;
    if (now > st.nextGull) { if (lv > 0.03 && near > 0.12) gull(c, st.sea, near); st.nextGull = now + 10 + R() * 22; }
    if (now > st.nextGust) { if (mv > 0.25) gust(c, st.mt); st.nextGust = now + 14 + R() * 18; }
    if (now > st.nextRaptor) { if (mv > 0.35) raptor(c, st.mt); st.nextRaptor = now + 20 + R() * 35; }
  }, 250);
  return {
    get on() { return on; },
    toggle() { on = !on; try { localStorage.setItem('poly_seasnd', on ? 'on' : 'off'); } catch (e) { } return on; },
    _t: { loopify, play, level, st, wfLevels },
  };
})();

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
  const at = TSP.atlas, pc = document.createElement('canvas'); pc.width = at.width; pc.height = at.height;
  const px = pc.getContext('2d', { willReadFrequently: true }); px.drawImage(at, 0, 0); TSP.pxc = px;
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
function rivLoad() {
  if (RIVS.st || HEADLESS || typeof fetch === 'undefined' || location.protocol === 'file:') return; RIVS.st = 1;
  Promise.all([fetch('rivers.json').then(r => r.json()), fetch('bridges.json').then(r => r.json()).catch(() => ({ bridges: [] })), fetch('settlements.json').then(r => r.json()).catch(() => ({ settlements: [] })), fetch('passes.json').then(r => r.json()).catch(() => ({ passes: [] }))]).then(([j, b, se, pm]) => {
    RIVS.pm = pm.passes || [];
    RIVS.st5 = se.settlements || [];
    fetch('roadnet.json').then(r => r.json()).then(rn => {   // U2/U3: дорожная сеть (mkroadnet.py)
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
  const sig0 = G.prov.join('|') + '#' + Object.keys(FACTIONS).map(f => fname(f)).join('|'); if (PIX.stl && PIX.stl.sig === sig0) return PIX.stl.list;
  const P = MAPINFO.provs, own = {}, LF = (MAPINFO.lfit && MAPINFO.lfit.st) || {}, C = PIX.lfc || (PIX.lfc = {}), list = [];
  G.prov.forEach((f, k) => { if (f && f !== 'free' && f !== 'rebel' && FACTIONS[f] && P[k] && P[k][0] >= 0) (own[f] = own[f] || []).push(k); });
  for (const f in own) {
    const sg = lfitSig(own[f]), nm = fname(f).toUpperCase(), key = sg + '#' + nm; let L = null;
    if (LF[f] && LF[f].sig === sg && (LF[f].t === nm || LF[f].t === (FACTIONS[f].short || '').toUpperCase())) L = LF[f];
    else if (C[f] && C[f].key === key) L = C[f].L;
    else { L = lfitState(f, own[f], [fname(f), FACTIONS[f].short].filter((t, i, a) => t && a.indexOf(t) === i)); C[f] = { key, L }; }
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
function labelsDraw(ctx, vx0, vy0, vx1, vy1, z, dpr, v) {
  if (!MAPINFO.provs || !G || !G.prov || !PIX.ids) return;
  const md = UI.lblMode || 'std';
  const dS = md === 'st' ? fadeIn(z, 2.2) : 0, dP = md === 'pv' ? fadeIn(z, LADDER.pv[1]) : 0;   // режимы: с 2,2× (державы) и 5× (регионы) — подпись по видимой части
  const aS = md === 'st' ? 1 - dS : fadeOut(z, LADDER.st[1]), aP = fadeIn(z, LADDER.pv[0]) * (md === 'pv' ? 1 - dP : fadeOut(z, LADDER.pv[1]));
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
  // державы. Крупные (буква подписи ≥ 12 px карты) — всегда одна и та же изогнутая подпись: издали она лишь раздвигается от своей середины,
  //   чтобы буквы были не мельче 9 px (до ×2,6), — тот же наклон и место на любом приближении, без смены вида. Мелкие (название почти не
  //   влезает) — издали прямой подписью, переход плавный по размеру букв 7–11 px. Перекрытие (по буквам) плавно гасит меньшую державу.
  if (aS > 0.01) {
    const L = [], FMIN = 9, SMAX = 2.6;
    for (const t of stateLabels()) {
      const big = t.h >= 12, fsC = t.h * z, sc = big && fsC < FMIN ? Math.min(SMAX, FMIN / fsC) : 1, b = t.bx;
      let mx = 0, my = 0; for (const q of t.g) { mx += q[1]; my += q[2]; } mx /= t.g.length; my /= t.g.length;
      const e = (sc - 1) * Math.max(b[2] - b[0], b[3] - b[1]) / 2; if (b[2] + e < vx0 || b[0] - e > vx1 || b[3] + e < vy0 || b[1] - e > vy1) continue;
      L.push({ t, big, fsC, sc, wC: big ? 1 : smooth01((fsC - LBL_MIN_SCR) / 4), cap: LBLR.st.cap, mx, my, ar: (b[2] - b[0]) * (b[3] - b[1]) });
    }
    L.sort((a, b) => b.ar - a.ar);
    for (const o of L) {
      const { t, fsC, wC, cap, sc, mx, my } = o;
      if (wC > 0.01 && fsC * sc >= 5) {   // изогнутая
        const kq = fsC > cap ? cap / fsC : 1, g0 = t.nc ? t.g : lblShrink(t, kq), fs = Math.min(fsC * sc, cap) * dpr;
        const gl = sc > 1 ? g0.map(([c, x, y, an]) => [c, mx + (x - mx) * sc, my + (y - my) * sc, an]) : g0;
        const rs = []; for (const g of gl) { if (g[0] === ' ') continue; const X = dpr * (v.x + g[1] * z), Y = dpr * (v.y + g[2] * z); rs.push([X - fs * 0.42, Y - fs * 0.5, X + fs * 0.42, Y + fs * 0.5]); }
        const a = aS * wC * clamp(1 - ovRects(rs, drawn) * 3.2, 0, 1);
        if (a > 0.01) { glyphs(t, gl, fs, a); drawn.push([rs, a / aS]); }
      }
      if (wC < 0.99) {   // мелкие издали: прямая, 8–11 px
        const X = dpr * (v.x + mx * z), Y = dpr * (v.y + my * z), fs = clamp(fsC * 1.1, 8, 11) * dpr;
        ctx.setTransform(1, 0, 0, 1, 0, 0); if ('letterSpacing' in ctx) ctx.letterSpacing = (1.2 * dpr) + 'px';
        ctx.font = `700 ${fs.toFixed(1)}px Georgia,serif`; const w = ctx.measureText(t.t || '').width, rs = [[X - w / 2 - 3 * dpr, Y - fs * 0.6, X + w / 2 + 3 * dpr, Y + fs * 0.6]];
        const a = aS * (1 - wC) * clamp(1 - ovRects(rs, drawn) * 3.2, 0, 1);
        if (a > 0.01) { ctx.globalAlpha = a; ctx.lineWidth = Math.max(2 * dpr, fs / 4); ctx.strokeStyle = 'rgba(248,240,220,0.9)'; ctx.strokeText(t.t || '', X, Y); ctx.fillStyle = stLabelCol(t.f); ctx.fillText(t.t || '', X, Y); drawn.push([rs, a / aS]); }
        if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      }
    }
  }
  if (aP > 0.01) for (const t of provLabels()) {   // регионы
    const b = t.bx; if (b[2] < vx0 || b[0] > vx1 || b[3] < vy0 || b[1] > vy1) continue;
    const fsC = t.h * z; if (fsC < LBL_MIN_SCR + 1) continue;
    const cap = LBLR.pv.cap, kq = fsC > cap ? cap / fsC : 1, gl = t.nc ? t.g : lblShrink(t, kq);
    glyphs(t, gl, Math.min(fsC, cap) * dpr, aP);
  }
  if (dS > 0.01) { const T = {}; for (const t of stateLabels()) T[t.f] = t.t; viewNames(ctx, vx0, vy0, vx1, vy1, z, dpr, v, k => { const f = G.prov[k]; return f && FACTIONS[f] && f !== 'free' && f !== 'rebel' && MAPINFO.provs[k] && MAPINFO.provs[k][0] >= 0 ? f : null; }, f => T[f] || fname(f).toUpperCase(), { font: '700', fs: 17, ls: 3, lw: 3.4, halo: 'rgba(248,240,220,0.9)', fill: f => stLabelCol(f) }, dS * 0.9, drawn); }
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
function landmarksLive(ctx, vx0, vy0, vx1, vy1, z, dpr, v, wf) {   // wf: только водопады (до значков поселений: город Эдесса — на террасе)
  const u = geoU(z); if (u <= 0 || TSP.st !== 2) return;
  const k = dpr * z, a = Math.min(1, u * 8), pa = polA();
  for (const m of TSP.lms) {
    if (m.model || !m.r || !!m.wf !== !!wf) continue;
    const r = m.r, w = m.w, h = w * r[3] / r[2], x0 = m.x - w / 2, y0 = m.y - h * m.an;
    if (x0 > vx1 || x0 + w < vx0 || y0 > vy1 || y0 + h < vy0) continue;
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
    const FS = `precision highp float;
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
    const bc = document.createElement('canvas'); bc.width = WV.mask.width; bc.height = WV.mask.height; const bx = bc.getContext('2d'); bx.filter = 'blur(7px)'; bx.drawImage(WV.mask, 0, 0); tex(bc, 1);
    const U = {}; for (const n of ['uRes', 'uView', 'uMap', 'uT', 'uWind', 'uSea', 'uSeaB']) U[n] = gl.getUniformLocation(pr, n);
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
  gl.uniform1f(U.uT, T); gl.uniform2f(U.uWind, WIND[0] / wl, WIND[1] / wl);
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
  x.drawImage(tintedSprite(m.set, 0, m.tone), 0, 0, r[2], r[3], 0, 0, W, H); const base = x.getImageData(0, 0, W, H).data.slice();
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
    x.globalAlpha = a; x.imageSmoothingQuality = 'high'; x.drawImage(e.cv, dpr * v.x + x0 * k, dpr * v.y + y0 * k, Math.ceil(w * k), Math.ceil(h * k));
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
  if (WV.foam) foamLoad();
  if (WV.foam && FM.ok && zs > 0.4) {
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

/* --- боковая панель --- */
function renderSide() {
  const S = $('side');
  const a = UI.selArmy && G.armies.find(x => x.id === UI.selArmy);
  if (a) { S.innerHTML = armyPanel(a); bindArmyPanel(a); return; }
  if (!UI.sel && UI.selOuter >= 0 && MAPINFO.outer) { const o = MAPINFO.outer[UI.selOuter]; S.innerHTML = `<h3>${esc(o[0])}</h3>${String(o[3]).split('\n').map(t => `<p class="small">${esc(t)}</p>`).join('')}<p class="small muted">Земли за пределами игровой карты. Войти туда пока нельзя; связи с этими землями появятся позже.</p><p><button class="small" id="outerBack">← К державе</button></p>`; $('outerBack').onclick = () => { UI.selOuter = -1; renderAll(); }; return; }
  if (!UI.sel) { S.innerHTML = introPanel(); bindIntro(); return; }
  const r = R(UI.sel); S.innerHTML = regionPanel(r); bindRegionPanel(r);
}
function introPanel() {
  const threats = myRegions().filter(r => G.armies.some(a => a.region === r.id && atWar('byz', a.owner)));
  const near = myRegions().filter(r => NEIGH[r.id].some(n => G.armies.some(a => a.region === n.to && atWar('byz', a.owner) && a.units.length >= 3)));
  return `<h3>Держава ромеев</h3>
  <p class="small">Нажмите на область, чтобы увидеть её; на флажок войска — чтобы выбрать его и затем нажать область, куда идти.</p>
  ${threats.length ? `<p class="bad">Враг в наших землях: ${threats.map(r => RNAME[r.id]).join(', ')}</p>` : ''}
  ${near.length ? `<p class="warn">Вражеские войска у границ: ${near.map(r => RNAME[r.id]).join(', ')}</p>` : ''}
  <h3>Наши войска</h3>${myArmies().map(a => `<div><button class="small" data-a="${a.id}">⚑ ${esc(a.name)}</button> <span class="small muted">${RNAME[a.region]}, ${fmt(armyMen(a))} чел.</span></div>`).join('') || '<p class="muted">Нет войск.</p>'}
  <h3>Войны</h3><p class="small">${Object.keys(FACTIONS).filter(f => f !== 'byz' && G.factions[f].war && factionAlive(f)).map(f => `<span class="tag" style="border-color:${FACTIONS[f].color}">${esc(fshort(f))}</span>`).join(' ') || 'Мир со всеми.'}</p>
  <h3>Последние вести</h3><div class="log small">${G.log.slice(0, 8).map(l => `<div><span class="d">${l.d}</span>${esc(l.t)}</div>`).join('')}</div>`;
}
function bindIntro() { $('side').querySelectorAll('[data-a]').forEach(b => b.onclick = () => clickArmy(+b.dataset.a)); }
function regionPanel(r) {
  const mine = r.owner === 'byz', gv = governorOf(r.id);
  const armies = G.armies.filter(a => a.region === r.id);
  const myHere = armies.filter(a => a.owner === 'byz');
  const besiegers = armies.filter(a => atWar(a.owner, r.owner));
  const M = MAPINFO, ri = ID_BY_IDX.indexOf(r.id);
  const provs = M.provs ? M.provs.map((p, k) => [k, p]).filter(([k, p]) => p[0] === ri) : [];
  const area = provs.reduce((s2, [k, p]) => s2 + p[3], 0) || 1;
  let ph = '';
  if (UI.selProv != null && M.provs && M.provs[UI.selProv] && M.provs[UI.selProv][0] === ri) {
    const p = M.provs[UI.selProv], sh = p[3] / area;
    const po = G.prov && G.prov[UI.selProv];
    ph = `<div class="card" style="margin:0 0 8px;padding:8px"><div class="small muted">Провинция</div><b>${esc(p[4])}</b> <button class="small" id="rnP" title="Переименовать провинцию">✎</button>
      ${po ? `<div style="margin:3px 0"><span style="color:${FACTIONS[po].color};font-size:18px">■</span> <b>${esc(fname(po))}</b>${po !== r.owner ? ' <span class="small warn">(не хозяин региона)</span>' : ''}</div>` : ''}
      <div class="small">${p[5] ? `Горы: ${Math.round(p[5] * 100)}%<br>` : ''}${Math.round(sh * 100)}% земель региона · население ≈ ${fmt(r.pop * sh)} тыс.${r.owner === 'byz' ? ` · доход ≈ ${(regionIncome(r) * sh).toFixed(1)}` : ''}</div></div>`;
  }
  let h = ph + `<h3>${esc(RNAME[r.id])} <button class="small" id="rnR" title="Переименовать регион">✎</button></h3>
  <div><span class="dot" style="display:inline-block;width:12px;height:12px;background:${FACTIONS[r.owner].color}"></span> ${esc(fname(r.owner))}${FACTIONS[r.owner].house ? ` <span class="muted">· дом: ${esc(FACTIONS[r.owner].house)}</span>` : ''}</div>
  <table class="small">
  <tr><td>Местность</td><td>${TERRAIN_NAMES[r.ter]}</td></tr>
  ${provs.length ? `<tr><td>Провинций</td><td>${provs.length}</td></tr>` : ''}
  ${(() => { const c = {}; provs.forEach(([k]) => { const o = G.prov && G.prov[k]; if (o && o !== r.owner) c[o] = (c[o] || 0) + 1; }); const l = Object.entries(c); return l.length ? `<tr><td>Другие владельцы</td><td>${l.map(([o, n]) => `<span style="color:${FACTIONS[o].color}">■</span> ${esc(fshort(o))} (${n})`).join(', ')}</td></tr>` : ''; })()}
  ${mine ? `<tr><td>Доход за сезон</td><td>${regionIncome(r).toFixed(1)} (база ${r.wealth})</td></tr>` : `<tr><td>Богатство</td><td>${r.wealth}</td></tr>`}
  <tr><td>Население</td><td>${fmt(r.pop)} тыс.</td></tr>
  <tr><td>Гарнизон</td><td>${fmt(r.garrison)} / ${fmt(garCap(r))}</td></tr>
  <tr><td>Укрепления</td><td>${r.fort} ${'▮'.repeat(r.fort)} (осада ≈ ${siegeTurns(r)} сез.)</td></tr>
  <tr><td>Настроение</td><td style="color:${moodCol(r.mood)}">${Math.round(r.mood)} ${r.mood < 25 ? '— грозит бунт!' : ''}</td></tr>
  ${mine ? `<tr><td>Хозяйство</td><td>${r.dev}/5</td></tr><tr><td>Наместник</td><td>${gv ? esc(gv.name) : '<span class="muted">нет</span>'}</td></tr>` : ''}
  ${r.siege ? `<tr><td class="bad">Осада</td><td class="bad">${r.siege} из ${siegeTurns(r)} сез.</td></tr>` : ''}
  ${r.devast > 10 ? `<tr><td>Разорение</td><td class="warn">${Math.round(r.devast)}%</td></tr>` : ''}
  </table>`;
  if (mine) {
    h += `<div class="btnrow">
      <button data-b="fort" ${G.treasury < buildCost(r, 'fort') || r.fort >= (r.id === 'konst' ? 6 : 5) ? 'disabled' : ''}>Укрепить (${buildCost(r, 'fort')})</button>
      <button data-b="econ" ${G.treasury < buildCost(r, 'econ') || r.dev >= 5 ? 'disabled' : ''}>Хозяйство (${buildCost(r, 'econ')})</button>
      <button data-b="gar" ${G.treasury < 12 ? 'disabled' : ''}>Гарнизон +200 (12)</button>
      <button data-b="army" title="Новое войско (10); число войск ограничено числом полководцев + 2">Новое войско</button></div>`;
  }
  myHere.forEach(a => { if (atWar('byz', r.owner) && !a.stormed) h += `<div class="btnrow"><button class="main" data-storm="${a.id}">⚔ Штурм силами «${esc(a.name)}»</button></div>`; });
  if (besiegers.length && mine) h += `<p class="bad small">Город осаждён! Отправьте войско на выручку или ждите: осада длится до ${siegeTurns(r)} сезонов.</p>`;
  h += `<h3>Войска здесь</h3>` + (armies.map(a => `<div><button class="small" data-a="${a.id}" style="border-color:${FACTIONS[a.owner].color}">⚑ ${esc(a.name)}</button> <span class="small muted">${esc(fshort(a.owner))}, ${armyLabel(a)} чел.</span></div>`).join('') || '<p class="muted small">Нет.</p>');
  h += `<h3>Соседи</h3><p class="small">${NEIGH[r.id].map(n => `${esc(RNAME[n.to])}${n.t === 'sea' ? ' (море)' : n.t === 'strait' ? ' (пролив)' : n.t === 'pass' ? ' (перевал: +1 сезон)' : ''}`).join(', ')}</p>`;
  return h;
}
function bindRegionPanel(r) {
  const S = $('side');
  if ($('rnR')) $('rnR').onclick = () => renameAsk('r', r.id);
  if ($('rnP')) $('rnP').onclick = () => renameAsk('p', UI.selProv);
  S.querySelectorAll('[data-b]').forEach(b => b.onclick = () => {
    if (b.dataset.b === 'army') { const a = newArmyAt(r.id); if (!a) toast('Нельзя: не хватает денег или полководцев (войск не больше, чем полководцев + 2).'); else { UI.selArmy = a.id; toast('Войско создано. Наймите в него отряды.'); } }
    else if (!manualBuild(r, b.dataset.b)) { toast('Не хватает денег.'); SFX.play('error'); } else SFX.play('coin');
    renderAll();
  });
  S.querySelectorAll('[data-a]').forEach(b => b.onclick = () => clickArmy(+b.dataset.a));
  S.querySelectorAll('[data-storm]').forEach(b => b.onclick = async () => { const a = G.armies.find(x => x.id === +b.dataset.storm); if (!a) return; await playerStorm(a); save(); renderAll(); if (G.over) showFinale(); });
}
function armyPanel(a) {
  const mine = a.owner === 'byz', g = genOf(a);
  let h = `<h3>⚑ ${esc(a.name)}</h3><div class="small">${esc(fname(a.owner))} · ${esc(RNAME[a.region])}</div>`;
  if (!mine) {
    h += `<p>Полководец: ${g ? esc(g.name) : 'нет'}</p><p>Численность: ${armyLabel(a)} чел.</p>`;
    if (scouted(a.owner)) h += `<table class="small">${a.units.map(u => `<tr><td>${UNIT[u.type].icon} ${UNIT[u.type].name}</td><td>${fmt(u.men)}</td></tr>`).join('')}</table>`;
    else h += `<p class="small muted">Пошлите шпиона на разведку к «${esc(fshort(a.owner))}», чтобы знать точный состав.</p>`;
    h += `<p class="small">Сила ≈ ${Math.round(armyPower(a))}. Сила наших войск рядом: ${Math.round(myArmies().filter(x => x.region === a.region || NEIGH[a.region].some(n => n.to === x.region)).reduce((s, x) => s + armyPower(x), 0))}</p>`;
    h += `<div class="btnrow"><button id="bBack">Назад</button></div>`;
    return h;
  }
  const gens = courtHeroes().filter(x => x.role === 'general');
  h += `<p>Полководец: <select id="selGen"><option value="">— нет —</option>${gens.map(x => `<option value="${x.id}" ${a.gen === x.id ? 'selected' : ''}>${esc(x.name)} (ур. ${x.level})${heroArmy(x) && heroArmy(x) !== a ? ' [в другом войске]' : ''}</option>`).join('')}</select></p>`;
  if (!a.gen) h += `<p class="small warn">Без полководца войско слабее на 15%.</p>`;
  if (!UI.selUnits || UI.selUnits.army !== a.id) UI.selUnits = { army: a.id, set: new Set() };
  h += `<table class="small">${a.units.map((u, i) => `<tr draggable="true" data-u="${i}" class="urow"><td><input type="checkbox" data-uc="${i}" ${UI.selUnits.set.has(i) ? 'checked' : ''} title="Выбрать отряд (или перетащите строку на кнопку другого войска)"></td><td>${UNIT[u.type].icon} ${UNIT[u.type].name}</td><td>${fmt(u.men)}/${u.max}</td><td>опыт ${u.xp.toFixed(1)}</td><td><button class="small" data-dis="${i}" title="Распустить отряд">✕</button></td></tr>`).join('')}</table>
  <p class="small">Всего ${fmt(armyMen(a))} чел., сила ≈ ${Math.round(armyPower(a))}, содержание ${upkeepOf(a).toFixed(1)} за сезон.</p>`;
  if (canRecruit(a)) h += `<div class="small">Нанять отряд:</div><div class="btnrow">${UTYPES.map(t => `<button class="small" data-rec="${t}" ${G.treasury < recruitCost(t) ? 'disabled' : ''} title="Атака ${UNIT[t].atk}, защита ${UNIT[t].def}, ход ${UNIT[t].spd}${UNIT[t].rng > 1 ? ', стреляет на ' + UNIT[t].rng : ''}; содержание ${UNIT[t].up} за 100 чел.">${UNIT[t].icon} ${UNIT[t].name} (${recruitCost(t)})</button>`).join('')}</div>`;
  else h += `<p class="small muted">Нанимать можно только в своей области без врагов (не больше 12 отрядов).</p>`;
  const PN = k => typeof k === 'number' && MAPINFO.provs[k] ? MAPINFO.provs[k][4] : '?';
  h += `<div class="small muted">Провинция: ${esc(PN(armyProv(a)))}</div>`;
  if (a.leg) h += `<p class="small">${a.leg.back ? 'Возвращается в' : 'В пути в'} «${esc(PN(a.leg.to))}»: ещё ${a.leg.dur - a.leg.t} дн.</p>`;
  h += `<p class="small">${a.path.length ? `Поход в «${esc(PN(a.path[a.path.length - 1]))}» (${esc(RNAME[provReg(a.path[a.path.length - 1])] || '')}): ${a.path.length} пров., ≈ ${pathDays(a)} дн.` : a.leg ? '' : 'Стоит на месте. Нажмите на провинцию на карте, чтобы отдать приказ идти.'}</p>
  <div class="btnrow">${a.path.length && !a.stopping ? `<button id="bStop">${a.leg && !a.leg.back && !GRID.ok ? 'Повернуть назад' : 'Стоять'}</button>` : ''}
  ${atWar('byz', R(a.region).owner) && !a.stormed && nearCity(a, a.region) ? `<button class="main" id="bStorm">⚔ Штурмовать (${RNAME[a.region]})</button>` : ''}
  ${myArmies().filter(x => armiesTogether(a, x)).map(x => `<button data-merge="${x.id}" title="Всё войско «${esc(x.name)}» — сюда">Влить «${esc(x.name)}»</button><button data-xfer="${x.id}" title="Выбранные отряды (или перетащенный) — в «${esc(x.name)}»">Отряды → «${esc(x.name)}»</button>`).join('')}
  ${!a.leg && a.units.length > 1 ? '<button id="bSplit" title="Выбранные отряды — в новое войско здесь же">Отделить выбранные</button>' : ''}
  <button id="bBack">Готово</button></div>`;
  if (atWar('byz', R(a.region).owner) && !nearCity(a, a.region)) h += `<p class="small">Осада и штурм — только у города: подведите войско к центру области «${esc(RNAME[a.region])}».</p>`;
  else if (atWar('byz', R(a.region).owner)) h += `<p class="small">Идёт осада: ${a.siege} из ${siegeTurns(R(a.region))} сезонов. Гарнизон ${fmt(R(a.region).garrison)}, укрепления ${R(a.region).fort}.</p>`;
  return h;
}
function bindArmyPanel(a) {
  const S = $('side');
  if ($('bBack')) $('bBack').onclick = () => { UI.selArmy = null; selChanged(); };
  if ($('selGen')) $('selGen').onchange = e => { const v = +e.target.value; if (!v) { const g = genOf(a); if (g && g.id) unassignGeneral(g); a.gen = null; } else assignGeneral(G.heroes.find(h => h.id === v), a); renderAll(); };
  S.querySelectorAll('[data-rec]').forEach(b => b.onclick = () => { if (!recruit(a, b.dataset.rec)) { toast('Нельзя нанять (деньги, люди или лимит отрядов).'); SFX.play('error'); } else SFX.play('coin'); renderAll(); });
  S.querySelectorAll('[data-dis]').forEach(b => b.onclick = () => { const u = a.units[+b.dataset.dis]; if (u.type !== 'merc' && R(a.region).owner === 'byz') R(a.region).pop += u.men / 2000; a.units.splice(+b.dataset.dis, 1); if (!a.units.length) { removeArmyQuiet(a); UI.selArmy = null; } renderAll(); });
  S.querySelectorAll('[data-merge]').forEach(b => b.onclick = () => { const o = G.armies.find(x => x.id === +b.dataset.merge); const room = 12 - a.units.length; a.units.push(...o.units.splice(0, room)); if (!o.units.length) removeArmyQuiet(o); renderAll(); });
  if ($('bStop')) $('bStop').onclick = () => armyHalt(a);   // Z4: замирает там, где стоит в этот кадр
  const selIdx = () => [...UI.selUnits.set].filter(i => i < a.units.length);
  S.querySelectorAll('[data-uc]').forEach(cb => cb.onchange = () => { const i = +cb.dataset.uc; if (cb.checked) UI.selUnits.set.add(i); else UI.selUnits.set.delete(i); });
  const xfer = (o, idx) => { if (!idx.length) { toast('Отметьте отряды галочками или перетащите строку на кнопку.'); return; } const n = transferUnits(a, o, idx); UI.selUnits = null; toast(n ? `Передано отрядов: ${n} → «${o.name}».` : 'В том войске нет места (не больше 12 отрядов).'); if (!G.armies.includes(a)) UI.selArmy = o.id; renderAll(); };
  S.querySelectorAll('[data-xfer]').forEach(b => {
    const o = G.armies.find(x => x.id === +b.dataset.xfer);
    b.onclick = () => xfer(o, selIdx());
    b.ondragover = e => { e.preventDefault(); b.classList.add('drop'); }; b.ondragleave = () => b.classList.remove('drop');
    b.ondrop = e => { e.preventDefault(); const i = +e.dataTransfer.getData('text/unit'); xfer(o, UI.selUnits.set.has(i) ? selIdx() : [i]); };
  });
  S.querySelectorAll('tr[data-u]').forEach(tr => tr.ondragstart = e => { e.dataTransfer.setData('text/unit', tr.dataset.u); e.dataTransfer.effectAllowed = 'move'; });
  if ($('bSplit')) $('bSplit').onclick = () => { const n = splitArmy(a, selIdx()); if (!n) { toast(selIdx().length ? 'Нельзя: войск не больше, чем полководцев при дворе плюс два.' : 'Отметьте отряды, которые отделить.'); return; } UI.selUnits = null; toast(`Новое войско: «${n.name}».`); renderAll(); };
  if ($('bStorm')) $('bStorm').onclick = async () => { await playerStorm(a); save(); renderAll(); if (G.over) showFinale(); };
}
function removeArmyQuiet(a) { const g = genOf(a); if (g && g.id) unassignGeneral(g); G.armies = G.armies.filter(x => x !== a); }

/* --- двор --- */
function heroCard(h) {
  const R0 = ROLES[h.role];
  const opts = MISSIONS[h.role];
  const cur = h.mission ? h.mission.type : '';
  return `<div class="card hero">
   <div class="hd"><div class="av" title="${R0.name}">${R0.icon}</div><div><b>${esc(h.name)}</b><div class="lv">${R0.name}, ур. ${h.level} · ${h.age} лет</div></div></div>
   <div class="small muted">${esc(h.desc)}</div>
   <div class="small">${R0.skills[0]} ${'★'.repeat(h.sk[0])}${'☆'.repeat(5 - h.sk[0])} · ${R0.skills[1]} ${'★'.repeat(h.sk[1])}${'☆'.repeat(5 - h.sk[1])}</div>
   <div>${h.traits.map(t => `<span class="tag" title="${esc(TRAITS[t])}">${t}</span>`).join('')}</div>
   <div class="small">Опыт ${Math.round(h.xp)}/${h.level * 60}</div>${bar(h.xp, h.level * 60)}
   <div class="small">Верность <span style="color:${moodCol(h.loyalty)}">${Math.round(h.loyalty)}</span></div>${bar(h.loyalty, 100, moodCol(h.loyalty))}
   <div class="small" style="margin-top:4px">Сейчас: <b>${esc(missionText(h))}</b></div>
   <div class="btnrow"><select data-mt="${h.id}">${opts.map(o => `<option value="${o[0]}" ${o[0] === cur ? 'selected' : ''}>${o[1]}</option>`).join('')}</select>
   <select data-mg="${h.id}"></select></div>
   <div class="btnrow"><button class="small main" data-ms="${h.id}">Поручить</button><button class="small" data-dm="${h.id}">Отпустить</button></div></div>`;
}
function missionTargets(h, type) {
  const kind = (MISSIONS[h.role].find(o => o[0] === type) || [])[2];
  if (kind === 'army') return myArmies().map(a => [a.id, a.name + ' (' + RNAME[a.region] + ')']);
  if (kind === 'region') return myRegions().map(r => [r.id, RNAME[r.id]]);
  if (kind === 'enemyRegion') return Object.values(G.regions).filter(r => r.owner !== 'byz' && NEIGH[r.id].some(n => R(n.to).owner === 'byz')).map(r => [r.id, RNAME[r.id] + ' (' + fshort(r.owner) + ')']);
  if (kind === 'faction') return Object.keys(FACTIONS).filter(f => f !== 'byz' && factionAlive(f)).map(f => [f, fshort(f) + (G.factions[f].war ? ' (война)' : '')]);
  if (kind === 'trade') return [['genoa', 'Генуя'], ['venice', 'Венеция'], ['trebizond', 'Трапезунд']];
  return [];
}
function renderCourt() {
  const V = $('view-court');
  const court = courtHeroes();
  const slots = []; for (let s = 0; s < COUNCIL; s++) slots.push(court.find(h => h.slot === s));
  const captives = G.heroes.filter(h => h.status === 'captive');
  V.innerHTML = `<h2>Совет императора (${court.length}/${COUNCIL})</h2>
  <p class="small muted">Назначайте героям поручения. Полководцы водят войска, купцы приносят доход от торговли, наместники управляют областями, священники держат веру, шпионы разведывают и подкупают, дипломаты заключают мир, союзы и браки. Герои растут в уровне, но могут погибнуть, попасть в плен или предать.</p>
  <div class="grid">${slots.map(h => h ? heroCard(h) : `<div class="card muted">Свободное место в совете</div>`).join('')}</div>
  <h2>Ищут места при дворе</h2>
  <div class="grid">${G.candidates.map((h, i) => `<div class="card hero"><div class="hd"><div class="av">${ROLES[h.role].icon}</div><div><b>${esc(h.name)}</b><div class="lv">${ROLES[h.role].name}, ур. ${h.level}${h.hist ? ' · историческое лицо' : ''}</div></div></div>
     <div class="small muted">${esc(h.desc)}</div><div>${h.traits.map(t => `<span class="tag" title="${esc(TRAITS[t])}">${t}</span>`).join('')}</div>
     <div class="btnrow"><button class="main" data-hire="${i}" ${court.length >= COUNCIL || G.treasury < hireCost(h) ? 'disabled' : ''}>Принять (${hireCost(h)})</button></div></div>`).join('')}</div>
  <p class="small muted">Новые кандидаты появляются раз в год. Жалованье: 2 + 0,8×уровень за сезон каждому.</p>
  ${captives.length ? `<h2>В плену</h2>${captives.map(h => `<div class="card">${esc(h.name)} (${ROLES[h.role].name}) — в плену у «${esc(fshort(h.captor))}». <button data-ransom="${h.id}" ${G.treasury < h.ransom ? 'disabled' : ''}>Выкупить (${h.ransom})</button></div>`).join('')}` : ''}
  ${G.heroes.some(h => h.status === 'dead' || h.status === 'traitor') ? `<h2>Ушедшие</h2><p class="small">${G.heroes.filter(h => h.status === 'dead' || h.status === 'traitor').map(h => esc(h.name) + (h.status === 'traitor' ? ' (изменник)' : ' †')).join(', ')}</p>` : ''}`;
  V.querySelectorAll('[data-mt]').forEach(s => {
    const h = G.heroes.find(x => x.id === +s.dataset.mt);
    const tg = V.querySelector(`[data-mg="${h.id}"]`);
    const fill = () => { const list = missionTargets(h, s.value); tg.innerHTML = list.map(([v, n]) => `<option value="${v}" ${h.mission && String(h.mission.target) === String(v) ? 'selected' : ''}>${esc(n)}</option>`).join(''); tg.style.display = list.length ? '' : 'none'; };
    s.onchange = fill; fill();
  });
  V.querySelectorAll('[data-ms]').forEach(b => b.onclick = () => {
    const h = G.heroes.find(x => x.id === +b.dataset.ms);
    const type = V.querySelector(`[data-mt="${h.id}"]`).value, tgs = V.querySelector(`[data-mg="${h.id}"]`);
    const target = tgs.style.display === 'none' ? null : tgs.value;
    const kind = (MISSIONS[h.role].find(o => o[0] === type) || [])[2];
    if (kind && !target) { toast('Нет подходящей цели.'); return; }
    if (type === 'army') { const a = G.armies.find(x => x.id === +target); assignGeneral(h, a); }
    else if (!setMission(h, type, target)) { toast('Нельзя: не хватает денег, цель занята или условие не выполнено.'); return; }
    toast(`${h.name}: ${missionText(h)}`); renderAll();
  });
  V.querySelectorAll('[data-dm]').forEach(b => b.onclick = () => { const h = G.heroes.find(x => x.id === +b.dataset.dm); if (confirm(`Отпустить ${h.name}?`)) { dismiss(h); renderAll(); } });
  V.querySelectorAll('[data-hire]').forEach(b => b.onclick = () => { if (!hire(+b.dataset.hire)) { toast('Нельзя нанять.'); SFX.play('error'); } else SFX.play('coin'); renderAll(); });
  V.querySelectorAll('[data-ransom]').forEach(b => b.onclick = () => { const h = G.heroes.find(x => x.id === +b.dataset.ransom); if (G.treasury < h.ransom) return; G.treasury -= h.ransom; if (courtHeroes().length < COUNCIL) { h.status = 'court'; const taken = new Set(courtHeroes().filter(x => x !== h).map(x => x.slot)); for (let s = 0; s < COUNCIL; s++) if (!taken.has(s)) { h.slot = s; break; } log(`${h.name} выкуплен из плена.`); } else { h.status = 'gone'; log(`${h.name} выкуплен, но места в совете нет — он удалился в имение.`); } renderAll(); });
}

/* --- государство --- */
function renderState() {
  const V = $('view-state'), I = computeIncome(), r = ruler();
  const row = (n, v) => `<tr><td>${n}</td><td class="${v >= 0 ? 'good' : 'bad'}">${sign(v)}</td></tr>`;
  const relTxt = f => { const F = G.factions[f]; return F.war ? '<span class="bad">война</span>' : F.ally ? '<span class="good">союз</span>' : F.truce ? `перемирие (${F.truce})` : 'мир'; };
  V.innerHTML = `<h2>Государство</h2><p class="small muted">Здесь — то, что василевс решает сам. У решений долгие последствия: они действуют каждый сезон.</p>
  <div class="grid">
  <div class="card"><h3>Казна и налоги</h3>
    <table class="t small">${row('Области', I.regions)}${row('Таможня Города', I.customs)}${row('Торговля (купцы)', I.trade)}${row('Законы', I.laws)}${row('Войска', I.army)}${row('Флот', I.fleet)}${row('Жалованье двора', I.heroes)}${row('Стройки', I.build)}<tr><td><b>Итого за сезон</b></td><td class="${I.total >= 0 ? 'good' : 'bad'}"><b>${sign(I.total)}</b></td></tr></table>
    <p class="small">Налоги:</p><div class="btnrow">${Object.entries(TAX).map(([k, t]) => `<button class="small ${G.tax === k ? 'sel' : ''}" data-tax="${k}" title="Доход ×${t.m}, настроение ${sign(t.mood)}">${t.name}</button>`).join('')}</div>
    <p class="small muted">Высокие налоги быстро дают деньги, но области начинают бунтовать.</p></div>
  <div class="card"><h3>Монета</h3>
    <p>Иперпир: <b>${G.coin}</b> каратов золота из 24.</p>${bar(G.coin, 24)}
    <p class="small">Порча монеты сразу приносит деньги, но бьёт по торговле и таможне (их доход ×${(G.coin / 15).toFixed(2)}), а ниже 12 каратов жители недовольны ростом цен.</p>
    <div class="btnrow"><button data-coin="down" ${G.coin <= 6 ? 'disabled' : ''}>Испортить (+55, −1 карат)</button><button data-coin="up" ${G.coin >= 18 || G.treasury < 90 ? 'disabled' : ''}>Восстановить (−90)</button></div></div>
  <div class="card"><h3>Законы и указы</h3>${Object.entries(LAWS).map(([k, l]) => `<div style="margin-bottom:6px"><button class="small ${G.laws[k] ? 'sel' : ''}" data-law="${k}">${G.laws[k] ? '✔' : '✗'} ${l.name}</button><div class="small muted">${l.desc} <i>${l.on}</i></div></div>`).join('')}
    <p class="small muted">Изменить закон можно раз в год.${G.flags.lawCd > G.turn ? ` Следующее изменение через ${G.flags.lawCd - G.turn} сез.` : ''}</p></div>
  <div class="card"><h3>Уния с Римом</h3>
    <p>Положение: <b>${{ none: 'нет переговоров', talks: 'идут переговоры', accepted: 'уния принята', rejected: 'уния отвергнута', repudiated: 'уния расторгнута' }[G.union]}</b></p>
    <p class="small">Угроза Карла Анжуйского: ${Math.round(G.anjou)}${G.flags.vespers ? ' (миновала после Сицилийской вечерни)' : ''}</p>${bar(G.anjou, 100, 'var(--bad)')}
    <p class="small muted">Переговоры сдерживают Карла и Запад, но раскалывают Церковь. Принятая уния злит греков во всех областях.</p>
    <div class="btnrow">${G.union !== 'talks' && G.union !== 'accepted' ? '<button data-un="talks">Начать переговоры</button>' : ''}${G.union === 'talks' ? `<button data-un="accept" ${G.unionProg < 8 ? 'disabled title="Нужен прогресс переговоров (священник на поручении «Переговоры об унии»)"' : ''}>Принять унию (${Math.round(G.unionProg)}/8)</button><button data-un="stop">Прервать</button>` : ''}${G.union === 'accepted' ? '<button data-un="repud">Расторгнуть унию</button>' : ''}</div></div>
  <div class="card"><h3>Флот</h3>
    <p>${['Флота нет. Морские пути закрыты, пираты хозяйничают у берегов.', 'Малый флот (расход 18 за сезон).', 'Полный флот (расход 34 за сезон).'][G.fleet]}${G.fleetRebuild ? ` Строится новый флот: ещё ${G.fleetRebuild} сез.` : ''}</p>
    <p class="small muted">Флот нужен, чтобы перебрасывать войска по морю (пунктир на карте), защищать острова и побережье от пиратов. Андроник II распустил флот около 1285 года — и потом горько об этом пожалел.</p>
    <div class="btnrow">${G.fleet > 0 ? `<button data-fl="2" ${G.fleet === 2 ? 'disabled' : ''}>Полный</button><button data-fl="1" ${G.fleet === 1 ? 'disabled' : ''}>Малый</button><button data-fl="0">Распустить (+40)</button>` : `<button data-fl="build" ${G.treasury < 150 || G.fleetRebuild ? 'disabled' : ''}>Построить заново (−150, 4 сезона)</button>`}</div></div>
  <div class="card"><h3>Строительство</h3>
    <p class="small">Каждый сезон часть дохода откладывается на стройки и тратится по приоритету.</p>
    <p>Приоритет: <select id="bPrio">${Object.entries(BUILD_PRIO).map(([k, n]) => `<option value="${k}" ${G.build.prio === k ? 'selected' : ''}>${n}</option>`).join('')}</select></p>
    <p>Доля дохода: <select id="bShare">${[0, 5, 10, 20, 30].map(v => `<option ${G.build.share === v ? 'selected' : ''}>${v}</option>`).join('')}</select>% · накоплено ${Math.round(G.build.fund)}</p></div>
  <div class="card"><h3>Трон и наследник</h3>
    <p><b>${esc(r.name)}</b><br><span class="small muted">${esc(r.desc)}</span></p>
    <p class="small">Война ${r.mar} · Хозяйство ${r.stw} · Дипломатия ${r.dip} · Благочестие ${r.pie}</p>
    ${r.minor ? `<p class="small">Регентство: <b>${{ kant: 'Иоанн Кантакузин', anna: 'Анна Савойская и Алексей Апокавк', council: 'совет регентов' }[G.regent] || 'не определено'}</b></p>` : `
    <p class="small">Наследник: ${G.heir.co ? 'коронован соправителем' : 'не коронован'}. Воспитание: <b>${{ none: 'обычное', war: 'военное', books: 'книжное', church: 'церковное' }[G.heir.educ]}</b></p>
    <div class="btnrow"><button data-heir="co" ${G.heir.co || G.treasury < 40 ? 'disabled' : ''}>Короновать соправителем (−40)</button></div>
    <div class="btnrow">${['war', 'books', 'church'].map(k => `<button class="small ${G.heir.educ === k ? 'sel' : ''}" data-educ="${k}">${{ war: 'Военное', books: 'Книжное', church: 'Церковное' }[k]} воспитание</button>`).join('')}</div>
    <p class="small muted">Соправитель укрепляет порядок при смене императора. Воспитание даёт следующему правителю +1 к войне, хозяйству или благочестию.</p>`}</div>
  <div class="card" style="grid-column:1/-1"><h3>Державы</h3><table class="t small"><tr><th>Держава</th><th>Отношение</th><th>Положение</th><th></th></tr>
    ${Object.keys(FACTIONS).filter(f => f !== 'byz' && factionAlive(f)).map(f => `<tr><td><span style="color:${FACTIONS[f].color}">■</span> ${esc(fname(f))}${G.factions[f].married ? ' 💍' : ''}</td><td>${Math.round(G.factions[f].rel)}</td><td>${relTxt(f)}</td><td>${!G.factions[f].war && f !== 'rebel' ? `<button class="small" data-war="${f}">Объявить войну</button>` : ''}</td></tr>`).join('')}</table>
    <p class="small muted">Мир, союзы и браки заключают дипломаты (вкладка «Двор»). Война нарушает перемирие — это бьёт по престижу.</p></div>
  </div>`;
  V.querySelectorAll('[data-tax]').forEach(b => b.onclick = () => { G.tax = b.dataset.tax; renderAll(); });
  V.querySelectorAll('[data-coin]').forEach(b => b.onclick = () => {
    if (b.dataset.coin === 'down') { G.coin--; G.treasury += 55; G.order -= 3; G.prestige -= 2; G.factions.venice.rel -= 5; G.factions.genoa.rel -= 5; log(`Иперпир испорчен: теперь ${G.coin} каратов.`); }
    else { G.coin++; G.treasury -= 90; G.order += 2; G.prestige += 3; log(`Монета улучшена: ${G.coin} каратов.`); }
    normalize(); renderAll();
  });
  V.querySelectorAll('[data-law]').forEach(b => b.onclick = () => { if (!toggleLaw(b.dataset.law)) toast('Законы можно менять раз в год.'); renderAll(); });
  V.querySelectorAll('[data-un]').forEach(b => b.onclick = () => { unionAction(b.dataset.un); renderAll(); });
  V.querySelectorAll('[data-fl]').forEach(b => b.onclick = () => { fleetAction(b.dataset.fl); renderAll(); });
  $('bPrio').onchange = e => { G.build.prio = e.target.value; };
  $('bShare').onchange = e => { G.build.share = +e.target.value; renderAll(); };
  V.querySelectorAll('[data-heir]').forEach(b => b.onclick = () => { G.treasury -= 40; G.heir.co = true; G.order += 4; log('Наследник коронован соправителем.'); renderAll(); });
  V.querySelectorAll('[data-educ]').forEach(b => b.onclick = () => { G.heir.educ = b.dataset.educ; renderAll(); });
  V.querySelectorAll('[data-war]').forEach(b => b.onclick = () => { if (confirm(`Объявить войну: ${fname(b.dataset.war)}?`)) { declareWar(b.dataset.war); renderAll(); } });
}
function renderLog() {
  $('view-log').innerHTML = `<h2>Летопись</h2><div class="log">${G.log.map(l => `<div><span class="d">${l.d}</span>${l.k === 'imp' ? '<b>' + esc(l.t) + '</b>' : esc(l.t)}</div>`).join('')}</div>`;
}

/* --- окна --- */
function modal(html) { $('mbox').innerHTML = html; $('modal').classList.remove('hidden'); }
function closeModal() { $('modal').classList.add('hidden'); }
eventHook = (ev, opts) => new Promise(res => {
  renderAll(); SFX.play('event');
  modal(`<div class="small muted">${dateStr()}</div><h2>${esc(ev.title)}</h2><p>${esc(evText(ev.text))}</p>${ev.note ? `<div class="note">${esc(ev.note)}</div>` : ''}
   ${opts.map((o, k) => `<button class="opt" data-k="${k}">${esc(o.t)}<span class="h">${esc(evText(o.h) || '')}</span></button>`).join('')}`);
  $('mbox').querySelectorAll('.opt').forEach(b => b.onclick = () => { closeModal(); res(opts[+b.dataset.k]); });
});
function showMenu() {
  modal(`<h2>Меню</h2><div class="small muted" style="margin:-6px 0 8px">${typeof GAME_VERSION !== 'undefined' ? esc(versionText(GAME_VERSION)) : ''}</div><div class="btnrow" style="flex-direction:column">
   <button id="mSave">Сохранить</button><button id="mLoad">Загрузить сохранение</button>
   <button id="mGfx">Графика ▸</button>
   <button id="mAuto">${G.autoBattle ? 'Бои: автоматически (включить ручные)' : 'Бои: вручную (включить автоматические)'}</button>
   <button id="mAP">${UI.autoPause ? 'Пауза при важных событиях: включена' : 'Пауза при важных событиях: выключена'}</button>
   <button id="mSnd">${SFX.on ? 'Звуки: включены (выключить)' : 'Звуки: выключены (включить)'}</button>
   <button id="mSea">${SEASND.on ? 'Звуки природы (море, чайки, ветер в горах, птицы, водопады): включены' : 'Звуки природы (море, чайки, ветер в горах, птицы, водопады): выключены'}</button>
   <button id="mNames">Скачать мои названия (файл)</button>
   <button id="mHelp">Как играть</button><button id="mNew">Новая игра</button><button id="mClose" class="main">Закрыть</button></div>`);
  $('mSave').onclick = () => { save(); toast('Сохранено.'); closeModal(); };
  $('mLoad').onclick = () => { if (load()) { closeModal(); renderAll(); toast('Загружено.'); } else toast('Сохранения нет.'); };
  $('mGfx').onclick = showGfxMenu;
  $('mAuto').onclick = () => { G.autoBattle = !G.autoBattle; closeModal(); renderAll(); };
  $('mSnd').onclick = () => { SFX.toggle(); showMenu(); };
  $('mSea').onclick = () => { SEASND.toggle(); showMenu(); };
  $('mNames').onclick = exportNames;
  $('mAP').onclick = () => { UI.autoPause = !UI.autoPause; try { localStorage.setItem('poly_autopause', UI.autoPause ? 'on' : 'off'); } catch (e) { } showMenu(); };
  $('mHelp').onclick = showHelp;
  $('mNew').onclick = () => { if (confirm('Начать новую игру? Текущая партия будет потеряна.')) { closeModal(); startNew(); } };
  $('mClose').onclick = closeModal;
}
// все настройки внешнего вида — в одном окне
function showGfxMenu() {
  const onoff = v => v ? 'включены' : 'выключены';
  modal(`<h2>Графика</h2><div class="btnrow" style="flex-direction:column">
   <button id="gStyle">Стиль карты: ${STYLENAMES[MAPSTYLE] || MAPSTYLE} (сменить — страница перезагрузится, игра сохранится)</button>
   <button id="gSB">Граница держав: ${{ black: 'чёрная', red: 'красная', none: 'нет' }[UI.sborder]} (сменить)</button>
   <button id="gPC">Перевалы: ${{ black: 'чёрные', red: 'красные', brown: 'коричневые' }[UI.passcol]} (сменить)</button>
   <button id="gCl">Облака: ${onoff(CL.on)}</button>
   <button id="gWv">Свет и зыбь на море: ${onoff(WV.on)}</button>
   <button id="gFm">Пена у берегов: ${onoff(WV.foam)}</button>
   <button id="gDT">Засечки по дням на маршруте: ${UI.dayTicks ? 'есть' : 'нет'}</button>
   <button id="gBack">← Назад</button><button id="gClose" class="main">Закрыть</button></div>`);
  const st = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };
  $('gStyle').onclick = () => { save(); st('poly_style', { wc: 'wc2', wc2: 'sat', sat: 'wc' }[MAPSTYLE] || 'wc'); location.reload(); };
  if ($('gRidge')) $('gRidge').onclick = () => { UI.ridgeA = UI.ridgeA === 85 ? 190 : 85; st('poly_ridge', UI.ridgeA === 85 ? 'owner' : 'own'); drawOverlay(); PIX.vtKey = ''; scheduleVector(); showGfxMenu(); };
  $('gSB').onclick = () => { UI.sborder = { black: 'red', red: 'none', none: 'black' }[UI.sborder]; st('poly_sborder', UI.sborder); VEC.cache = null; scheduleVector(); showGfxMenu(); };
  $('gPC').onclick = () => { UI.passcol = { black: 'red', red: 'brown', brown: 'black' }[UI.passcol]; st('poly_passcol', UI.passcol); scheduleVector(); showGfxMenu(); };
  $('gCl').onclick = () => { CL.on = !CL.on; st('poly_clouds', CL.on ? 'on' : 'off'); showGfxMenu(); };
  $('gWv').onclick = () => { WV.on = !WV.on; st('poly_waves', WV.on ? 'on' : 'off'); showGfxMenu(); };
  $('gDT').onclick = () => { UI.dayTicks = !UI.dayTicks; st('poly_dayticks', UI.dayTicks ? 'on' : 'off'); scheduleVector(); showGfxMenu(); };
  $('gFm').onclick = () => { WV.foam = !WV.foam; st('poly_foam', WV.foam ? 'on' : 'off'); showGfxMenu(); };
  $('gBack').onclick = showMenu; $('gClose').onclick = closeModal;
}
function showHelp() {
  modal(`<h2>Как играть</h2>
  <p><b>Цель.</b> Пройти от лета 1261 до 1354 года. Летом 1347 года придёт Чёрная смерть — встретьте её сильной державой и переживите. Удар чумы мягче, если в казне есть деньги, в стране порядок, а крепости крепки. Потеря Константинополя — конец игры.</p>
  <p><b>Время</b> идёт само, по дням. Кнопки вверху: ❚❚ пауза, 1–5 — скорость: от дня за 2 секунды до 10 дней в секунду (клавиши: пробел, 1–5, + и −). Приказы можно отдавать и на паузе. Налоги, стройки, двор и события считаются раз в сезон (3 месяца). При важных событиях и вторжении врага игра сама встаёт на паузу (это можно выключить в меню).</p>
  <p><b>Карта.</b> Тяните мышью, колесо — масштаб. Нажмите на флажок своего войска (с золотой рамкой), затем — на любую провинцию: войско пойдёт туда самым быстрым путём; Ctrl/Shift + щелчок добавляет точку маршрута (свой путь), правый щелчок отменяет приказ; войско проходит около 20 км в день, по морю — около 45, перевал добавляет ещё 15 дней. Пунктир — морские пути (нужен флот), коричневый пунктир — проливы. Коричневые хребты закрывают путь; пройти через них можно только по перевалу (светлая тропа), переход занимает сезон.</p>
  <p><b>Осады.</b> Войско во вражеской области осаждает её: через несколько сезонов (зависит от укреплений) гарнизон сдаётся. Можно штурмовать сразу — откроется экран боя.</p>
  <p><b>Бой.</b> Выберите свой отряд, нажмите светлую клетку, чтобы пойти, или врага с красной рамкой, чтобы атаковать. Лучники стреляют на 3 клетки. Конница с разгона (2+ клетки) бьёт в полтора раза сильнее, но вязнет в лесу и против пехоты в обороне. Холмы и леса защищают. Отряд с низким духом бежит. Можно «Рассчитать автоматически».</p>
  <p><b>Двор</b> — до 7 героев с поручениями. <b>Государство</b> — налоги, монета, законы, уния, флот, стройки, наследник, войны.</p>
  <p class="small muted">Клавиши: пробел — пауза, 1–5 — скорость, / — поиск, Esc — снять выбор.</p>
  <p class="small muted">Звуки природы — записи: море и чайки — присланные автором игры; ветер — bashar3a и remaxim (OpenGameArt, CC0); хищные птицы — qubodup (CC BY 3.0) и antumdeluge (CC BY-SA 4.0), OpenGameArt.</p>
  <button class="main" onclick="closeModal()">Понятно</button>`);
}
function toggleLaw(k) {
  if ((G.flags.lawCd || 0) > G.turn) return false;
  G.laws[k] = !G.laws[k]; G.flags.lawCd = G.turn + 4;
  const on = G.laws[k];
  if (k === 'pronoia' && on) G.order += 5;
  if (k === 'monktax' && on) G.church -= 5;
  if (k === 'judges' && on) G.treasury -= 20;
  if (k === 'grain') { G.factions.venice.rel += on ? -10 : 5; G.factions.genoa.rel += on ? -10 : 5; }
  if (k === 'genoapriv' && !on) { G.factions.genoa.rel -= 30; if (G.factions.genoa.rel < -40) declareWar('genoa'); }
  if (k === 'genoapriv' && on) G.factions.genoa.rel += 15;
  if (k === 'akritai' && !on) ANATOLIA.forEach(id => { if (own(id)) R(id).mood -= 10; });
  log(`Указ: «${LAWS[k].name}» ${on ? 'введён' : 'отменён'}.`);
  normalize(); return true;
}
function unionAction(k) {
  if (k === 'talks') { G.union = 'talks'; G.church -= 5; G.anjou -= 5; log('Начаты переговоры с папой об унии.'); }
  if (k === 'accept') { G.union = 'accepted'; G.church -= 25; G.order -= 8; G.anjou -= 40; G.prestige += 5; log('Уния с Римом принята.', 'imp'); }
  if (k === 'stop') { G.union = 'rejected'; G.church += 5; G.anjou += 10; log('Переговоры об унии прерваны.'); }
  if (k === 'repud') { G.union = 'repudiated'; G.church += 15; G.anjou += 20; log('Уния расторгнута.', 'imp'); }
  normalize();
}
function fleetAction(k) {
  if (k === 'build') { G.treasury -= 150; G.fleetRebuild = 4; log('На верфях заложены новые корабли.'); return; }
  const v = +k; if (v === 0) { G.treasury += 40; G.prestige -= 4; log('Флот распущен.', 'imp'); }
  G.fleet = v;
}
function showFinale() {
  const F = G.final || (G.final = finale());
  SFX.play('bell');
  modal(`<h2>${G.over === 'konst' ? 'Город пал' : 'После Чёрной смерти, 1354'}</h2>
   <p style="font-size:22px;color:var(--gold2)">«${esc(F.title)}» — ${F.score} из 100</p>
   ${F.ep.map(p => `<p>${esc(p)}</p>`).join('')}
   <table class="t small"><tr><td>Областей к концу</td><td>${F.regs} (больше всего: ${G.stats.peakRegions})</td></tr><tr><td>Побед / поражений</td><td>${G.stats.won} / ${G.stats.lost}</td></tr><tr><td>Казна</td><td>${fmt(G.treasury)}</td></tr><tr><td>Порядок / Церковь / Престиж</td><td>${Math.round(G.order)} / ${Math.round(G.church)} / ${Math.round(G.prestige)}</td></tr><tr><td>Смертность от чумы</td><td>${Math.round(F.mort * 100)}%</td></tr></table>
   <div class="btnrow"><button class="main" id="fNew">Новая игра</button><button id="fLook">Посмотреть на карту</button></div>`);
  $('fNew').onclick = () => { closeModal(); startNew(); };
  $('fLook').onclick = closeModal;
}

/* --- экран боя --- */
const BV = { b: null, pk: 'A', sel: null, cs: 40, busy: false, resolve: null, fx: null };
battleHook = input => new Promise(res => {
  if (G.autoBattle) { const r = Battle.autoResolve(input); toast(`Битва: ${input.place}. ${r.winner === (input.attacker.player ? 'attacker' : 'defender') ? 'Победа!' : 'Поражение.'}`); res(r); return; }
  BV.endSfx = false; BV.b = Battle.Sim.create(input); BV.pk = input.attacker.player ? 'A' : 'D'; BV.sel = null; BV.resolve = res; BV.fx = null;
  $('battle').classList.remove('hidden');
  const cv = $('bcv');
  const avail = Math.min(window.innerWidth - (window.innerWidth > 760 ? 330 : 20), 18 * 48);
  BV.cs = clamp(Math.floor(avail / 18), 22, 48);
  cv.width = 18 * BV.cs; cv.height = 12 * BV.cs;
  cv.onclick = bvClick;
  bvRender();
  if (BV.b.active !== BV.pk) bvAiTurn();
});
const TCOL = { g: '#7f9a55', h: '#a8955f', f: '#3f6a35', w: '#3f6f9f', d: '#79a2bb', r: '#6e6a66', s: '#335f8c', W: '#7d7064', G: '#5a3c22', t: '#b8a988' };
function bvRender() {
  const b = BV.b, cv = $('bcv'), ctx = cv.getContext('2d'), cs = BV.cs, S = Battle.Sim;
  for (let y = 0; y < S.H; y++) for (let x = 0; x < S.W; x++) {
    const c = b.grid[y][x]; ctx.fillStyle = TCOL[c]; ctx.fillRect(x * cs, y * cs, cs, cs);
    if (c === 'h') { ctx.strokeStyle = 'rgba(80,60,30,.6)'; ctx.beginPath(); ctx.arc(x * cs + cs / 2, y * cs + cs * 0.75, cs * 0.35, Math.PI, 0); ctx.stroke(); }
    if (c === 'f') { ctx.fillStyle = '#2c5228'; for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(x * cs + cs * (0.25 + k * 0.25), y * cs + cs * (k % 2 ? 0.35 : 0.65), cs * 0.16, 0, 7); ctx.fill(); } }
    if (c === 'W') { ctx.fillStyle = '#5d5248'; for (let k = 0; k < 3; k++) ctx.fillRect(x * cs + k * cs / 3, y * cs, cs / 5, cs / 4); }
    if (c === 'd') { ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.beginPath(); ctx.moveTo(x * cs + 4, y * cs + cs / 2); ctx.lineTo(x * cs + cs - 4, y * cs + cs / 2); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(0,0,0,.08)'; ctx.strokeRect(x * cs, y * cs, cs, cs);
  }
  const u0 = BV.sel && b.units.find(u => u.id === BV.sel && !u.out);
  if (u0 && b.active === BV.pk && !b.over) {
    for (const [k] of S.reachable(b, u0)) { const [x, y] = k.split(',').map(Number); ctx.fillStyle = 'rgba(255,255,220,.33)'; ctx.fillRect(x * cs + 2, y * cs + 2, cs - 4, cs - 4); }
  }
  for (const u of b.units) {
    if (u.out) continue;
    const cx = u.x * cs + cs / 2, cy = u.y * cs + cs / 2, rr = cs * 0.38;
    const col = b.sides[u.side].color || (u.side === 'A' ? '#a33' : '#33a');
    ctx.fillStyle = col; ctx.strokeStyle = u.id === BV.sel ? '#fff' : (u.side === BV.pk ? '#f3dc95' : '#111'); ctx.lineWidth = u.id === BV.sel ? 3 : 2;
    ctx.beginPath();
    if (u.type === 'cav') { ctx.moveTo(cx, cy - rr); ctx.lineTo(cx + rr, cy); ctx.lineTo(cx, cy + rr); ctx.lineTo(cx - rr, cy); ctx.closePath(); }
    else if (u.type === 'inf') ctx.rect(cx - rr, cy - rr, rr * 2, rr * 2);
    else if (u.type === 'merc') { for (let k = 0; k < 6; k++) { const a = Math.PI / 3 * k; ctx.lineTo(cx + rr * Math.cos(a), cy + rr * Math.sin(a)); } ctx.closePath(); }
    else ctx.arc(cx, cy, rr, 0, 7);
    ctx.fill(); ctx.stroke();
    if (u.stance === 'defend') { ctx.strokeStyle = '#e8e8ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, rr + 3, 0, 7); ctx.stroke(); }
    ctx.fillStyle = '#fff'; ctx.font = `${Math.round(cs * 0.4)}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(UNIT[u.type].icon, cx, cy);
    if (u.gen) { ctx.fillStyle = '#ffd84a'; ctx.font = `${Math.round(cs * 0.3)}px serif`; ctx.fillText('♛', cx + rr * 0.8, cy - rr * 0.8); }
    ctx.fillStyle = '#300'; ctx.fillRect(cx - rr, cy + rr + 1, rr * 2, 3); ctx.fillStyle = '#5c5'; ctx.fillRect(cx - rr, cy + rr + 1, rr * 2 * u.men / u.start, 3);
    ctx.fillStyle = '#330'; ctx.fillRect(cx - rr, cy + rr + 4, rr * 2, 2); ctx.fillStyle = '#fd4'; ctx.fillRect(cx - rr, cy + rr + 4, rr * 2 * clamp(u.morale / 100, 0, 1), 2);
    if (u.side === b.active && b.active === BV.pk && !u.acted) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(cx - rr * 0.85, cy - rr * 0.85, 3, 0, 7); ctx.fill(); }
    if (u0 && u.side !== u0.side && S.canAttack(b, u0, u)) { ctx.strokeStyle = '#ff3030'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, cy, rr + 5, 0, 7); ctx.stroke(); }
  }
  if (BV.fx) { const f = BV.fx; ctx.strokeStyle = f.ranged ? 'rgba(255,255,255,.8)' : 'rgba(255,60,40,.9)'; ctx.lineWidth = 3; ctx.setLineDash(f.ranged ? [4, 4] : []); ctx.beginPath(); ctx.moveTo(f.from[0] * cs + cs / 2, f.from[1] * cs + cs / 2); ctx.lineTo(f.to[0] * cs + cs / 2, f.to[1] * cs + cs / 2); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.round(cs * 0.4)}px sans-serif`; ctx.fillText('−' + f.cas, f.to[0] * cs + cs / 2, f.to[1] * cs + 4); }
  bvSide();
}
function sideSum(b, k) { const l = Battle.Sim.active(b, k); return { men: l.reduce((s, u) => s + u.men, 0), mor: l.length ? Math.round(l.reduce((s, u) => s + u.morale, 0) / l.length) : 0, n: l.length }; }
function bvSide() {
  const b = BV.b, S = Battle.Sim, me = BV.pk, en = me === 'A' ? 'D' : 'A';
  const sm = sideSum(b, me), se = sideSum(b, en);
  const myTurn = b.active === me && !b.over && !BV.busy;
  $('btop').innerHTML = `<b style="color:var(--gold2)">⚔ ${esc(b.input.place || 'Битва')}${b.input.storm ? ' — штурм' : ''}</b>
   <span>Раунд ${Math.min(b.round, S.MAX_ROUNDS)}/${S.MAX_ROUNDS}</span>
   <span class="${myTurn ? 'good' : 'warn'}">${b.over ? 'Бой окончен' : myTurn ? 'Ваш ход' : 'Ход противника…'}</span>
   <span style="flex:1"></span>
   <button id="bvEnd" class="main" ${myTurn ? '' : 'disabled'}>Конец хода</button>
   <button id="bvInsp" ${myTurn && !b.inspired[me] && b.sides[me].general ? '' : 'disabled'} title="Один раз за бой: +15 к духу всех отрядов">Воодушевить</button>
   <button id="bvRet" ${b.over ? 'disabled' : ''}>Отступить</button>
   <button id="bvAuto" ${b.over ? 'disabled' : ''}>Рассчитать автоматически</button>`;
  const u = BV.sel && b.units.find(x => x.id === BV.sel && !x.out);
  let h = `<div class="small"><b style="color:${b.sides[me].color}">■ ${esc(b.sides[me].name)}</b> (вы): ${fmt(sm.men)} чел., дух ${sm.mor}${b.sides[me].general ? '<br>Полководец: ' + esc(b.sides[me].general.name) : ''}</div>
   <div class="small"><b style="color:${b.sides[en].color}">■ ${esc(b.sides[en].name)}</b>: ${fmt(se.men)} чел., дух ${se.mor}${b.sides[en].general ? '<br>Полководец: ' + esc(b.sides[en].general.name) : ''}</div><hr>`;
  if (b.over) {
    const R0 = S.result(BV.b); BV.result = BV.result || R0;
    const won = (BV.result.winner === 'attacker') === (me === 'A');
    if (!BV.endSfx) { BV.endSfx = true; SFX.play(won ? 'win' : 'lose'); }
    h += `<h2 class="${won ? 'good' : 'bad'}">${won ? 'Победа!' : 'Поражение'}</h2><p class="small">Наши потери: ${fmt(BV.result[me === 'A' ? 'attacker' : 'defender'].lost)}<br>Потери врага: ${fmt(BV.result[me === 'A' ? 'defender' : 'attacker'].lost)}</p><button class="main" id="bvDone">Вернуться на карту</button><hr>`;
  } else if (u) {
    const c = b.grid[u.y][u.x];
    h += `<div><b>${UNIT[u.type].icon} ${UNIT[u.type].name}</b> ${u.side === me ? '' : '(враг)'}${u.gen ? ' ♛' : ''}</div>
     <div class="small">Люди: ${u.men}/${u.start} · Дух: ${Math.round(u.morale)} · ${u.stance === 'defend' ? 'в обороне' : 'обычный строй'}<br>Клетка: ${Battle.Rules.CELL[c].n} (защита ×${Battle.Rules.CELL[c].def})</div>`;
    if (u.side === me && myTurn) h += `<div class="btnrow"><button id="bvDef" ${u.acted ? 'disabled' : ''}>Оборона</button><button id="bvWait" ${u.acted ? 'disabled' : ''}>Ждать</button></div><div class="small muted">Светлые клетки — куда можно пойти. Красная рамка — кого можно атаковать.</div>`;
  } else h += `<p class="small muted">Выберите свой отряд (с золотой рамкой). Белая точка — отряд ещё не ходил.<br>▣ пехота · ♞ конница · ➶ лучники · ✠ наёмники.</p>`;
  h += `<div id="blog">${b.log.slice(-40).reverse().map(l => `<div>${esc(l)}</div>`).join('')}</div>`;
  $('bside').innerHTML = h;
  $('bvEnd').onclick = () => { if (b.active !== me) return; BV.sel = null; S.endSide(b); bvRender(); if (!b.over) bvAiTurn(); };
  $('bvInsp').onclick = () => { S.inspire(b, me); bvRender(); };
  $('bvRet').onclick = () => { if (confirm('Отступить с поля боя? Бой будет проигран.')) { S.retreat(b, me); bvRender(); } };
  $('bvAuto').onclick = () => { BV.busy = false; BV.result = Battle.finishAuto(b); bvRender(); };
  if ($('bvDone')) $('bvDone').onclick = () => { $('battle').classList.add('hidden'); const r = BV.result || S.result(b); BV.result = null; BV.b = null; BV.resolve(r); };
  if ($('bvDef')) $('bvDef').onclick = () => { S.defend(b, u); BV.sel = null; bvRender(); };
  if ($('bvWait')) $('bvWait').onclick = () => { S.wait(b, u); BV.sel = null; bvRender(); };
}
function bvClick(e) {
  const b = BV.b; if (!b || b.over || b.active !== BV.pk || BV.busy) { if (b) { const r = e.target.getBoundingClientRect(); const x = Math.floor((e.clientX - r.left) / r.width * 18), y = Math.floor((e.clientY - r.top) / r.height * 12); const u = Battle.Sim.unitAt(b, x, y); if (u) { BV.sel = u.id; bvRender(); } } return; }
  const S = Battle.Sim, r = e.target.getBoundingClientRect();
  const x = Math.floor((e.clientX - r.left) / r.width * 18), y = Math.floor((e.clientY - r.top) / r.height * 12);
  const t = S.unitAt(b, x, y), u = BV.sel && b.units.find(q => q.id === BV.sel && !q.out);
  BV.fx = null;
  if (t && t.side === BV.pk) { BV.sel = t.id; bvRender(); return; }
  if (u && u.side === BV.pk) {
    if (t && t.side !== BV.pk) {
      if (S.canAttack(b, u, t)) { bvAttackSfx(b, () => S.attack(b, u, t), u); BV.fx = b.lastFx; BV.sel = u.out ? null : u.id; bvRender(); return; }
      // подойти и ударить
      if (!u.moved && u.type !== 'arch') {
        let best = null, bc = 1e9;
        for (const [k, c] of S.reachable(b, u)) { const [X, Y] = k.split(',').map(Number); if (Math.max(Math.abs(X - t.x), Math.abs(Y - t.y)) === 1 && c < bc) { bc = c; best = [X, Y]; } }
        if (best) { S.move(b, u, best[0], best[1]); bvAttackSfx(b, () => S.attack(b, u, t), u); BV.fx = b.lastFx; bvRender(); return; }
      }
      toast('Не достать: подойдите ближе.'); BV.sel = t.id; bvRender(); return;
    }
    if (!t && S.move(b, u, x, y)) { bvRender(); return; }
  }
  BV.sel = t ? t.id : null; bvRender();
}
function bvAttackSfx(b, fn, u) {
  const before = b.units.filter(x => x.out).length; fn();
  SFX.play(u.type === 'arch' ? 'arrow' : 'hit');
  if (b.units.filter(x => x.out).length > before) setTimeout(() => SFX.play('rout'), 160);
}
function bvAiTurn() {
  const b = BV.b, side = b.active, S = Battle.Sim;
  BV.busy = true; bvRender();
  const step = () => {
    if (!BV.b || b.over || b.active !== side || !BV.busy) { BV.busy = false; if (BV.b) bvRender(); return; }
    const act = Battle.AI.next(b, side);
    if (!act) { S.endSide(b); BV.busy = false; BV.fx = null; bvRender(); if (!b.over && b.active !== BV.pk) bvAiTurn(); return; }
    if (act.kind === 'attack' || act.kind === 'moveAttack') bvAttackSfx(b, () => Battle.AI.apply(b, side, act), act.u); else Battle.AI.apply(b, side, act);
    BV.fx = (act.kind === 'attack' || act.kind === 'moveAttack') ? b.lastFx : null;
    bvRender();
    setTimeout(step, act.kind === 'wait' || act.kind === 'defend' ? 60 : 280);
  };
  setTimeout(step, 300);
}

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
