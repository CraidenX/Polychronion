
/* --- Z1–Z4: движение по растру проходимости 1 px (nav.bin, mknav.py).
   Поиск в два уровня: граф кусков 16×16 px (узел — связный кусок проходимого в квадрате) → точный поиск по пикселям в «коридоре»
   (квадраты пути и их соседи; не нашлось — коридор шире) → выпрямление (узел убирается, если прямой отрезок не медленнее и не
   пересекает больше рек и перевалов) → сглаживание кривой. Ход — непрерывный, по времени (дробные дни), без привязки к клеткам.
   Решения ИИ и правила (провинции, встречи, осады) — по-прежнему по сетке клеток GRID. Без nav.bin — прежний поиск по клеткам. --- */
const NAV = { ok: false, cache: new Map(), plans: 0, ms: 0, msMax: 0, fails: 0 };
const NF = { FORD: 1, BRIDGE: 2, PASS: 4, STRAIT: 8, FERRY: 16 };
// разбор nav.bin (после распаковки): заголовок W, H, SQ, N, E и данные
function navSetup(W, H, SQ, NN, E, d) {
  const WH = W * H; let o = 0; const take = (n, T) => { const b = d.buffer.slice(d.byteOffset + o, d.byteOffset + o + n * T.BYTES_PER_ELEMENT); o += n * T.BYTES_PER_ELEMENT; return new T(b); };
  const cost = take(WH, Uint8Array), fl = take(WH, Uint8Array), lift = take(WH, Uint8Array), cx = take(NN, Uint16Array), cy = take(NN, Uint16Array), nc = take(NN, Uint8Array), nf = take(NN, Uint8Array), off = take(NN + 1, Uint32Array), tgt = take(E, Uint32Array);
  const SW = Math.ceil(W / SQ), SH = Math.ceil(H / SQ), ncx = new Float32Array(NN), ncy = new Float32Array(NN), sqFirst = new Int32Array(SW * SH + 1);
  for (let v = 0; v < NN; v++) { ncx[v] = cx[v] / 8; ncy[v] = cy[v] / 8; sqFirst[Math.floor(ncy[v] / SQ) * SW + Math.floor(ncx[v] / SQ) + 1]++; }
  for (let q = 0; q < SW * SH; q++) sqFirst[q + 1] += sqFirst[q];
  const k = (typeof MAPINFO !== 'undefined' && MAPINFO.W ? MAPINFO.W : 5298) / 5298;
  Object.assign(NAV, { ok: true, W, H, SQ, SW, SH, N: NN, E, cost, fl, lift, ncx, ncy, ncost: nc, nflag: nf, off, tgt, sqFirst, kx: 0.63 / k, ky: 0.82 / k });
  NAV.cache.clear(); navWorkerInit();
}
function navLoadBuf(buf, inflate) {   // inflate: (Uint8Array) → Promise<Uint8Array> или Uint8Array
  const h = new DataView(buf); if (h.getUint32(0, false) !== 0x4E415631) return;   // 'NAV1'
  const W = h.getUint32(4, true), H = h.getUint32(8, true), SQ = h.getUint32(12, true), NN = h.getUint32(16, true), E = h.getUint32(20, true);
  const r = inflate(new Uint8Array(buf, 24));
  if (r && r.then) r.then(d => navSetup(W, H, SQ, NN, E, d)); else navSetup(W, H, SQ, NN, E, r);
}
if (typeof globalThis !== 'undefined' && globalThis.__NAV_BUF__) { const t_ = () => { if (GRID.ok) navLoadBuf(globalThis.__NAV_BUF__, globalThis.__INFLATE__); else setTimeout(t_, 50); }; t_(); }
else if (!HEADLESS && typeof fetch !== 'undefined' && typeof location !== 'undefined' && location.protocol !== 'file:' && typeof DecompressionStream !== 'undefined')
  fetch('nav.bin').then(r => r.ok ? r.arrayBuffer() : null).then(b => { if (!b) return;
    const inf = u => new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer().then(x => new Uint8Array(x));
    const go = () => { if (GRID.ok && typeof MAPINFO !== 'undefined') navLoadBuf(b, inf); else setTimeout(go, 100); }; go();
  }).catch(() => { });
// --- сам поиск: чистая функция (её же исходник выполняет Web Worker). N — данные NAV и сетки провинций, mv — константы движения
function navSolve(N, x0, y0, x1, y1, allow, mv, wantDbg) {
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()), T0 = now();
  const W = N.W, H = N.H, SQ = N.SQ, SW = N.SW, SH = N.SH, cost = N.cost, fl = N.fl, KX = N.kx, KY = N.ky, GP = N.gprov, C = N.C, GW = N.GW;
  const provOk = (x, y) => { const p = GP[Math.floor(y / C) * GW + Math.floor(x / C)]; return !p || allow[p - 1] === 1; };
  const pOK = i => { if (!cost[i]) return false; const x = i % W; return provOk(x, (i - x) / W); };
  function snap(x, y) {
    x = Math.round(x); y = Math.round(y);
    for (let r = 0; r <= 40; r++) { let best = -1, bd = 1e9;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue; const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const i = yy * W + xx; if (pOK(i)) { const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } } }
      if (best >= 0) return best; }
    return -1;
  }
  const s = snap(x0, y0), g = snap(x1, y1); if (s < 0 || g < 0) return { fail: 'snap' };
  function nodeOf(i) {   // узел пикселя: кусок своего квадрата (заливка внутри квадрата, сравнение центров)
    const x = i % W, y = (i - x) / W, sx = Math.floor(x / SQ), sy = Math.floor(y / SQ), q = sy * SW + sx, a = N.sqFirst[q], b = N.sqFirst[q + 1];
    if (b - a <= 1) return a < b ? a : -1;
    const bx = sx * SQ, by = sy * SQ, seen = new Uint8Array(SQ * SQ), st = [(y - by) * SQ + (x - bx)]; seen[st[0]] = 1; let mx = 0, my = 0, n = 0;
    while (st.length) { const k = st.pop(), kx = k % SQ, ky = (k - kx) / SQ; mx += kx + bx + 0.5; my += ky + by + 0.5; n++;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = kx + dx, yy = ky + dy; if (xx < 0 || yy < 0 || xx >= SQ || yy >= SQ) continue; const kk = yy * SQ + xx; if (seen[kk]) continue; const X = bx + xx, Y = by + yy; if (X >= W || Y >= H || !cost[Y * W + X]) continue; seen[kk] = 1; st.push(kk); } }
    mx /= n; my /= n; let best = a, bd = 1e18; for (let v = a; v < b; v++) { const d = (N.ncx[v] - mx) ** 2 + (N.ncy[v] - my) ** 2; if (d < bd) { bd = d; best = v; } } return best;
  }
  // двоичная куча (ключ — f, значение — номер)
  function Heap() { let K = new Float64Array(1024), V = new Int32Array(1024), n = 0;
    return { get n() { return n; },
      push(k, v) { if (n === K.length) { const K2 = new Float64Array(n * 2), V2 = new Int32Array(n * 2); K2.set(K); V2.set(V); K = K2; V = V2; } let i = n++; while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; },
      pop() { const top = V[0], k = K[--n], v = V[n]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c; } K[i] = k; V[i] = v; return top; } }; }
  const ns = nodeOf(s); let ng = nodeOf(g); if (ns < 0 || ng < 0) return { fail: 'node' };
  const vh = mv.march * 1.6; let gx = g % W, gy = (g - gx) / W;
  // 1) узлы
  const NN = N.N, gn = new Float64Array(NN).fill(Infinity), fromN = new Int32Array(NN).fill(-1), clN = new Uint8Array(NN), hp = Heap();
  const nAllow = v => v === ns || v === ng || provOk(N.ncx[v], N.ncy[v]);
  gn[ns] = 0; hp.push(0, ns); let found = false, near = -1, nearD = 1e18;
  const tx = N.ncx[ng], ty = N.ncy[ng];
  while (hp.n) { const u = hp.pop(); if (clN[u]) continue; clN[u] = 1; if (u === ng) { found = true; break; }
    { const d = (N.ncx[u] - tx) ** 2 + (N.ncy[u] - ty) ** 2; if (d < nearD) { nearD = d; near = u; } }
    const ux = N.ncx[u], uy = N.ncy[u], fu = N.nflag[u];
    for (let e = N.off[u]; e < N.off[u + 1]; e++) { const v = N.tgt[e]; if (clN[v] || !nAllow(v)) continue;
      const fv = N.nflag[v], km = Math.hypot((N.ncx[v] - ux) * KX, (N.ncy[v] - uy) * KY);
      let w = km * (N.ncost[u] + N.ncost[v]) / 40 / mv.march;
      if ((fv & 4) && !(fu & 4)) w += mv.pass; if ((fv & 24) && !(fu & 24)) w += mv.boat; if (fv & 1) w += mv.ford * 0.5;
      const nd = gn[u] + w; if (nd < gn[v]) { gn[v] = nd; fromN[v] = u; hp.push(nd + Math.hypot((N.ncx[v] - tx) * KX, (N.ncy[v] - ty) * KY) / vh, v); } } }
  if (!found) {   // цель в замкнутом кармане рядом (до 80 px) — идём к ближайшей достижимой точке; дальше (за морем) — пути нет
    if (near < 0 || nearD > 80 * 80) return { fail: 'graph' };
    ng = near; let gi = snap(N.ncx[ng], N.ncy[ng]);
    if (gi < 0 || nodeOf(gi) !== ng) { gi = -1; const sx = Math.floor(N.ncx[ng] / SQ), sy = Math.floor(N.ncy[ng] / SQ);
      for (let yy = sy * SQ; yy < Math.min(H, sy * SQ + SQ) && gi < 0; yy++) for (let xx = sx * SQ; xx < Math.min(W, sx * SQ + SQ); xx++) { const i = yy * W + xx; if (pOK(i) && nodeOf(i) === ng) { gi = i; break; } } }
    if (gi < 0) return { fail: 'graph' };
    gx = gi % W; gy = (gi - gx) / W; x1 = gx + 0.5; y1 = gy + 0.5;
  }
  const npath = []; for (let v = ng; v >= 0; v = fromN[v]) npath.push(v);
  const tCoarse = now() - T0;
  if (wantDbg === 'coarse') {   // предварительный маршрут по центрам кусков (пока точный считается в Worker)
    const xs = [x0], ys = [y0], ts = [0]; for (let k = npath.length - 2; k >= 1; k--) { const v = npath[k]; xs.push(N.ncx[v]); ys.push(N.ncy[v]); ts.push(gn[v]); }
    xs.push(x1); ys.push(y1); ts.push(Math.max(gn[ng], ts[ts.length - 1])); return { x: xs, y: ys, t: ts, coarse: true, ms: now() - T0 };
  }
  // 2) пиксели в коридоре
  const sqLoc = new Int32Array(SW * SH);
  function fine(R) {
    sqLoc.fill(-1); const sqs = [];
    for (const v of npath) { const sx = Math.floor(N.ncx[v] / SQ), sy = Math.floor(N.ncy[v] / SQ);
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const X = sx + dx, Y = sy + dy; if (X < 0 || Y < 0 || X >= SW || Y >= SH) continue; const q = Y * SW + X; if (sqLoc[q] < 0) { sqLoc[q] = sqs.length; sqs.push(q); } } }
    const L = sqs.length * SQ * SQ, gL = new Float32Array(L).fill(Infinity), fr = new Int32Array(L).fill(-1), cl = new Uint8Array(L), hq = Heap();
    const loc = (x, y) => { const q = sqLoc[Math.floor(y / SQ) * SW + Math.floor(x / SQ)]; return q < 0 ? -1 : q * SQ * SQ + (y % SQ) * SQ + (x % SQ); };
    const glob = l => { const q = sqs[Math.floor(l / (SQ * SQ))], r = l % (SQ * SQ), sx = q % SW, sy = (q - sx) / SW; return (sy * SQ + Math.floor(r / SQ)) * W + sx * SQ + r % SQ; };
    const sx0 = s % W, sy0 = (s - sx0) / W, ls = loc(sx0, sy0), lg = loc(gx, gy); if (ls < 0 || lg < 0) return null;
    gL[ls] = 0; hq.push(0, ls); let n = 0;
    while (hq.n) { const l = hq.pop(); if (cl[l]) continue; cl[l] = 1; n++;
      if (l === lg) { const out = []; for (let k = l; k >= 0; k = fr[k]) out.push(glob(k)); out.reverse(); return { px: out, sqs, n }; }
      const i = glob(l), x = i % W, y = (i - x) / W, f1 = fl[i];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue;
        const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = Y * W + X, c = cost[j]; if (!c) continue;
        const lj = loc(X, Y); if (lj < 0 || cl[lj] || !provOk(X, Y)) continue;
        const f2 = fl[j]; let d = Math.hypot(dx * KX, dy * KY) * c / 20 / mv.march;
        if ((f2 & 1) && !(f1 & 1)) d += mv.ford; if ((f2 & 4) && !(f1 & 4)) d += mv.pass; if ((f2 & 24) && !(f1 & 24)) d += mv.boat; if ((f2 & 2) && !(f1 & 2)) d += mv.bridge;
        const nd = gL[l] + d; if (nd < gL[lj]) { gL[lj] = nd; fr[lj] = l; hq.push(nd + Math.hypot((X - gx) * KX, (Y - gy) * KY) / vh * 1.2, lj); } } }
    return null;
  }
  let F = null, R = 1; for (const r of [1, 2, 4]) { R = r; F = fine(r); if (F) break; }
  if (!F) return { fail: 'fine', coarse: npath.length };
  const P = F.px, n = P.length, PX = new Float32Array(n), PY = new Float32Array(n);
  for (let k = 0; k < n; k++) { PX[k] = P[k] % W; PY[k] = (P[k] - PX[k]) / W; }
  // время и «события» (вход в брод, перевал, переправу) вдоль точного пути — накопительно
  const stopAt = (f1, f2) => ((f2 & 1) && !(f1 & 1) ? mv.ford : 0) + ((f2 & 4) && !(f1 & 4) ? mv.pass : 0) + ((f2 & 24) && !(f1 & 24) ? mv.boat : 0) + ((f2 & 2) && !(f1 & 2) ? mv.bridge : 0);
  const evAt = (f1, f2) => ((f2 & 1) && !(f1 & 1) ? 1 : 0) + ((f2 & 4) && !(f1 & 4) ? 1 : 0) + ((f2 & 24) && !(f1 & 24) ? 1 : 0) + ((f2 & 2) && !(f1 & 2) ? 1 : 0);
  const TT = new Float64Array(n), EV = new Int32Array(n);
  for (let k = 1; k < n; k++) { const i = P[k], j = P[k - 1]; TT[k] = TT[k - 1] + Math.hypot((PX[k] - PX[k - 1]) * KX, (PY[k] - PY[k - 1]) * KY) * cost[i] / 20 / mv.march + stopAt(fl[j], fl[i]); EV[k] = EV[k - 1] + evAt(fl[j], fl[i]); }
  // прямой отрезок a→b: время, события; null — задевает непроходимое или чужие земли
  function seg(ax, ay, bx, by) {
    const L = Math.hypot(bx - ax, by - ay), m = Math.max(1, Math.ceil(L / 0.5)); let t = 0, ev = 0, pi = Math.round(ay) * W + Math.round(ax);
    for (let k = 1; k <= m; k++) { const x = Math.round(ax + (bx - ax) * k / m), y = Math.round(ay + (by - ay) * k / m), i = y * W + x; if (i === pi) continue;
      if (!cost[i] || !provOk(x, y)) return null;
      const px_ = pi % W, py_ = (pi - px_) / W; if (x !== px_ && y !== py_ && (!cost[py_ * W + x] || !cost[y * W + px_])) return null;   // диагональ не протискивается между двумя непроходимыми
      t += Math.hypot((x - px_) * KX, (y - py_) * KY) * cost[i] / 20 / mv.march + stopAt(fl[pi], fl[i]); ev += evAt(fl[pi], fl[i]); pi = i; }
    return [t, ev];
  }
  // 3) выпрямление: от узла i — самый дальний k, до которого прямой отрезок не медленнее и не пересекает больше рек и перевалов
  const keep = [0]; let i = 0;
  while (i < n - 1) { let best = i + 1, miss = 0;
    for (let k = i + 2; k < n && k < i + 400; k += 2) { const r = seg(PX[i], PY[i], PX[k], PY[k]);
      if (r && r[0] <= TT[k] - TT[i] + 1e-6 && r[1] <= EV[k] - EV[i]) { best = k; miss = 0; } else if (++miss > 12) break; }
    if (best < n - 1 && n - 1 - i < 400) { const r = seg(PX[i], PY[i], PX[n - 1], PY[n - 1]); if (r && r[0] <= TT[n - 1] - TT[i] + 1e-6 && r[1] <= EV[n - 1] - EV[i]) best = n - 1; }
    keep.push(best); i = best; }
  // 4) сглаживание (Catmull-Rom; отрезок, где кривая задела бы непроходимое, остаётся прямым) и время вдоль кривой
  const V = keep.map(k => [PX[k] + 0.5, PY[k] + 0.5]); V[0] = [x0, y0]; if (Math.hypot(V[V.length - 1][0] - x1, V[V.length - 1][1] - y1) < 3 && pOK(Math.round(y1) * W + Math.round(x1))) V[V.length - 1] = [x1, y1];
  const X = [], Y = [];
  for (let a = 0; a < V.length - 1; a++) {
    const p0 = V[Math.max(0, a - 1)], p1 = V[a], p2 = V[a + 1], p3 = V[Math.min(V.length - 1, a + 2)], m = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 2.5));   // точка кривой — через ~2,5 px (меньше сохранение)
    const cx_ = [], cy_ = []; let ok = true;
    for (let k = 0; k < m; k++) { const t = k / m, t2 = t * t, t3 = t2 * t;
      const qx = 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const qy = 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      if (k && !cost[Math.floor(qy) * W + Math.floor(qx)]) ok = false; cx_.push(qx); cy_.push(qy); }
    if (ok) { X.push(...cx_); Y.push(...cy_); } else for (let k = 0; k < m; k++) { X.push(p1[0] + (p2[0] - p1[0]) * k / m); Y.push(p1[1] + (p2[1] - p1[1]) * k / m); }
  }
  const last = V[V.length - 1]; X.push(last[0]); Y.push(last[1]);
  const RX = [X[0]], RY = [Y[0]], RT = [0]; let t = 0, pi = Math.floor(Y[0]) * W + Math.floor(X[0]), pc = cost[pi] || 20;
  for (let k = 1; k < X.length; k++) { const i2 = Math.floor(Y[k]) * W + Math.floor(X[k]), c = cost[i2] || pc; pc = c;
    if (i2 !== pi) { const st = stopAt(fl[pi], fl[i2]); if (st) { RX.push(X[k - 1]); RY.push(Y[k - 1]); t += st; RT.push(t); } }
    t += Math.hypot((X[k] - X[k - 1]) * KX, (Y[k] - Y[k - 1]) * KY) * c / 20 / mv.march; RX.push(X[k]); RY.push(Y[k]); RT.push(t); pi = i2; }
  const out = { x: RX.map(v => Math.round(v * 10) / 10), y: RY.map(v => Math.round(v * 10) / 10), t: RT.map(v => Math.round(v * 1000) / 1000), ms: now() - T0, msCoarse: tCoarse, nodes: npath.length, px: n, exp: F.n, R };
  if (wantDbg) { out.fine = Array.from(P); out.sqs = F.sqs; out.keep = keep.map(k => P[k]); }
  return out;
}
const navMv = () => ({ march: MARCH_KM, ford: MOVE.ford, pass: MOVE.pass, bridge: MOVE.bridge || 0, boat: 1 });
function navData() { return { W: NAV.W, H: NAV.H, SQ: NAV.SQ, SW: NAV.SW, SH: NAV.SH, N: NAV.N, cost: NAV.cost, fl: NAV.fl, ncx: NAV.ncx, ncy: NAV.ncy, ncost: NAV.ncost, nflag: NAV.nflag, off: NAV.off, tgt: NAV.tgt, sqFirst: NAV.sqFirst, kx: NAV.kx, ky: NAV.ky, gprov: GRID.prov, C: GRID.C, GW: GRID.GW }; }
// синхронный поиск (ИИ, проверка приказа) с кэшем
function navRoute(x0, y0, x1, y1, allow, akey, dbg) {
  const key = Math.round(x0) + ',' + Math.round(y0) + '>' + Math.round(x1) + ',' + Math.round(y1) + ':' + akey;
  let r = NAV.cache.get(key);
  if (r === undefined || (dbg && r && !r.fine)) { if (!NAV.D) NAV.D = navData(); r = navSolve(NAV.D, x0, y0, x1, y1, allow, navMv(), dbg); NAV.plans++; NAV.ms += r.ms || 0; NAV.msMax = Math.max(NAV.msMax, r.ms || 0); if (r.fail) { NAV.fails++; (NAV.why = NAV.why || {})[r.fail] = (NAV.why[r.fail] || 0) + 1; r = null; }
    if (NAV.cache.size > 300) NAV.cache.delete(NAV.cache.keys().next().value); NAV.cache.set(key, r); }
  return r;
}
// Web Worker: точный поиск для приказов игрока (основной поток не замирает); ответ подменяет предварительный маршрут
const NAVW = { w: null, id: 0, cb: new Map() };
function navWorkerInit() {
  if (HEADLESS || typeof Worker === 'undefined' || typeof Blob === 'undefined' || NAVW.w) return;
  try {
    const src = navSolve.toString() + '\nlet D=null;onmessage=e=>{const m=e.data;if(m.data){D=m.data;return;}const r=navSolve(D,m.x0,m.y0,m.x1,m.y1,m.allow,m.mv,m.dbg);postMessage({id:m.id,r});};';
    NAVW.w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    NAVW.w.postMessage({ data: navData() });
    NAVW.w.onmessage = e => { const f = NAVW.cb.get(e.data.id); NAVW.cb.delete(e.data.id); if (f) f(e.data.r); };
  } catch (e) { NAVW.w = null; }
}
function navAsync(x0, y0, x1, y1, allow, dbg) {
  if (!NAVW.w) return Promise.resolve(null);
  return new Promise(res => { const id = ++NAVW.id; NAVW.cb.set(id, res); NAVW.w.postMessage({ id, x0, y0, x1, y1, allow, mv: navMv(), dbg }); });
}
const navLift = (x, y) => {   // Z5: видимая высота (px карты) в точке, билинейно по 4 соседям
  if (!NAV.ok) return 0; const W = NAV.W, x0 = Math.floor(x - 0.5), y0 = Math.floor(y - 0.5), fx = x - 0.5 - x0, fy = y - 0.5 - y0, L = NAV.lift;
  if (x0 < 0 || y0 < 0 || x0 + 1 >= W || y0 + 1 >= NAV.H) return 0; const i = y0 * W + x0;
  return ((L[i] * (1 - fx) + L[i + 1] * fx) * (1 - fy) + (L[i + W] * (1 - fx) + L[i + W + 1] * fx) * fy) / 8;
};

// скрыть отладочные поля маршрута от сохранения (JSON)
function navHide(r) { if (r) for (const k of ['fine', 'sqs', 'keep', 'ms', 'msCoarse', 'nodes', 'px', 'exp', 'R', 'coarse']) if (k in r) Object.defineProperty(r, k, { value: r[k], enumerable: false, writable: true, configurable: true }); return r; }
// текущая дробная часть дня (часы интерфейса; в безголовом прогоне — 0)
const navFrac = () => (typeof UI !== 'undefined' && UI.speed && typeof clockAcc !== 'undefined') ? Math.min(1, clockAcc) : 0;
// Z4: склейка — уже пройденный за сегодня кусок старого маршрута (от a.rt до a.rt + fr) и новый маршрут из текущей точки
function routeSplice(old, rt0, fr, nr) {
  const X = [], Y = [], T = [], [x0, y0, lo] = routeAt(old, rt0), [x1, y1, lo1, hi1] = routeAt(old, rt0 + fr);
  X.push(x0); Y.push(y0); T.push(0);
  for (let i = lo + 1; i < old.t.length && old.t[i] < rt0 + fr; i++) { X.push(old.x[i]); Y.push(old.y[i]); T.push(old.t[i] - rt0); }
  X.push(x1); Y.push(y1); T.push(fr);
  if (nr) for (let i = 1; i < nr.t.length; i++) { X.push(nr.x[i]); Y.push(nr.y[i]); T.push(fr + nr.t[i]); }
  const r = { x: X.map(v => Math.round(v * 100) / 100), y: Y.map(v => Math.round(v * 100) / 100), t: T.map(v => Math.round(v * 10000) / 10000) };
  if (nr && nr.fine) { r.fine = nr.fine; r.sqs = nr.sqs; r.keep = nr.keep; } return navHide(r);
}
// «Стоять»: войско замирает ровно там, где оно в этот кадр; остаток дня доигрывает переходы границ до этой точки
function armyStopNow(a) {
  const r = a.route;
  if (!NAV.ok || !r || !r.t) { a.path = []; return; }
  a.route = routeSplice(r, a.rt || 0, navFrac(), null); a.rt = 0; a.stopping = true;
  const n = a.route.x.length - 1; a.goalXY = [a.route.x[n], a.route.y[n]]; a.goal = cellAt(a.goalXY[0], a.goalXY[1]);
}
// приказ игрока: сразу — предварительный маршрут по графу, точный — из Worker (подменяет, если приказ не сменился)
function navRefine(a, base) {
  const prov = a.route, from = base.from;
  navAsync(from[0], from[1], a.goalXY[0], a.goalXY[1], base.allow, true).then(r => {
    if (a.route !== prov || !G.armies.includes(a)) return;
    if (!r || r.fail) { NAV.fails++; return; }
    NAV.plans++; NAV.ms += r.ms || 0; NAV.msMax = Math.max(NAV.msMax, r.ms || 0); NAV.last = r.ms;
    if ((a.rt || 0) > 0) { const fr = navFrac(), p = routeAt(prov, a.rt + fr); a.route = routeSplice(prov, a.rt, fr, null); a.rt = 0; navRefine(a, { from: [p[0], p[1]], allow: base.allow }); return; }   // день прошёл — досчитать из новой точки
    a.route = base.old ? routeSplice(base.old, base.rt0, base.fr, r) : navHide(r);
    if (typeof scheduleVector === 'function') scheduleVector(); if (typeof renderSide === 'function' && UI.selArmy === a.id) renderSide();
  });
}
