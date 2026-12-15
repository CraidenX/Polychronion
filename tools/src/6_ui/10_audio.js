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

