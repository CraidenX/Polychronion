
/* --- AC: владения (1300 мест, построенных и нет) и их зоны охвата (holdzones.json, mkholdzones.py); правила столкновений ---
   Проверка 20 раз за игровой день (holdTick, каждые 0,05 дня), отдельно от ежедневной экономики:
   касание — враждебные войска ближе 7 px: оба стоят, полевой бой; у владения — враг стоит в зоне (или его цель — это владение):
   войско хозяина или союзника в зоне — бой с бонусом защитнику; стены — осада; без стен — бой с гарнизоном, победа = владение взято;
   непостроенное место — 2 дня стояния без противника. После боя проигравший отходит на ~20 px к своему ближайшему владению
   и 2 дня не воюет. Скорость — по самому медленному отряду. Преследование — каждые 0,25 дня, с упреждением. */
const HZ = { ok: false };
const CONTACT_PX = 7, RETREAT_PX = 20, CALM_DAYS = 2, STAND_DAYS = 2, PX_DAY = 21;   // PX_DAY — px карты за день хода по равнине (20 км)
const SUBT = { k: 0, f: null };   // номер проверки внутри дня (UI ведёт сам по часам; безголовый — в dayTick) и её доля дня
const SPD = { cav: 1.3, siege: 0.6 };
function armySpd(a) { if (!a || !a.units || !a.units.length) return 1; let s = 9; for (const u of a.units) s = Math.min(s, SPD[u.type] || 1); return s; }
function holdInit(z) {
  const n = z.zones.length, C = 16, M = (typeof MAPINFO !== 'undefined' && MAPINFO.W) ? MAPINFO : { W: 5298, H: 2899 };
  HZ.h = z.h; HZ.n = z.n || []; HZ.r = z.r; HZ.rk = z.rk || null; HZ.r0 = z.r0 || 6; HZ.rmax = z.rmax || z.r; HZ.pc = new Map(); HZ.bb = z.zones.map(q => q.bb); HZ.poly = z.zones.map(q => q.poly); HZ.m = new Array(n); HZ.prov2k = {};
  HZ.C = C; HZ.GW = Math.ceil(M.W / C); HZ.GH = Math.ceil(M.H / C); HZ.grid = new Map();
  for (let k = 0; k < n; k++) {
    const [x0, y0, w, h] = HZ.bb[k], m = new Uint8Array(w * h), rl = z.zones[k].m ? z.zones[k].m.split(',') : [];
    let p = 0, v = 0; for (const s of rl) { const L = parseInt(s, 36); if (v) m.fill(1, p, p + L); p += L; v ^= 1; }
    HZ.m[k] = m; HZ.prov2k[HZ.h[k][0]] = k;
    if (!w) continue;
    for (let gy = Math.floor(y0 / C); gy <= Math.floor((y0 + h - 1) / C); gy++) for (let gx = Math.floor(x0 / C); gx <= Math.floor((x0 + w - 1) / C); gx++) {
      const key = gy * HZ.GW + gx; let L = HZ.grid.get(key); if (!L) HZ.grid.set(key, L = []); L.push(k); }
  }
  HZ.seat = null; HZ.ok = true;
}
// уровень и «построено» владения: из игры (G.hlv / G.hbuilt — когда поселения начнут расти), иначе — из данных карты
const HKIND = ['город', 'крепость', 'монастырь'];
function holdLevel(k) { return G && G.hlv && G.hlv[k] != null ? G.hlv[k] : HZ.h[k][6]; }
function holdBuilt(k) { return G && G.hbuilt && G.hbuilt[k] != null ? !!G.hbuilt[k] : !!HZ.h[k][3]; }
// радиус зоны сейчас: по ступени вида (rk); маска зоны нарезана под наибольшую ступень — зона растёт вместе с поселением
function holdRad(k) { if (!HZ.rk) return HZ.r[k]; if (!holdBuilt(k)) return HZ.r0; const L = HZ.rk[HKIND[HZ.h[k][5]]] || [8]; return L[Math.max(0, Math.min(L.length - 1, holdLevel(k)))]; }
// номер зоны в точке карты (или −1); в наслоении — та, чьё «расстояние / радиус» меньше
function zoneAt(x, y) {
  if (!HZ.ok) return -1; const px = Math.floor(x), py = Math.floor(y), L = HZ.grid.get(Math.floor(py / HZ.C) * HZ.GW + Math.floor(px / HZ.C)); if (!L) return -1;
  let best = -1, bs = 1e9;
  for (const k of L) { const [x0, y0, w, h] = HZ.bb[k], i = px - x0, j = py - y0; if (i < 0 || j < 0 || i >= w || j >= h || !HZ.m[k][j * w + i]) continue;
    const r = holdRad(k), d = Math.hypot(px + 0.5 - HZ.h[k][1], py + 0.5 - HZ.h[k][2]); if (d > r + 0.5) continue; const sc = d / r; if (sc < bs) { bs = sc; best = k; } }
  return best;
}
// контур зоны сейчас: контур наибольшей зоны, точки за кругом нынешнего радиуса — на окружность (зона звездообразна от центра)
function holdPoly(k) {
  const r = holdRad(k), c = HZ.pc.get(k); if (c && c.r === r) return c.L;
  const cx = HZ.h[k][1], cy = HZ.h[k][2], L = (HZ.poly[k] || []).map(a => { const o = new Array(a.length);
    for (let i = 0; i < a.length; i += 2) { const dx = a[i] - cx, dy = a[i + 1] - cy, d = Math.hypot(dx, dy), f = d > r ? r / d : 1; o[i] = cx + dx * f; o[i + 1] = cy + dy * f; } return o; });
  HZ.pc.set(k, { r, L, P: null }); return L;
}
function holdPath(k) {   // Path2D нынешнего контура (интерфейс)
  holdPoly(k); const c = HZ.pc.get(k); if (c.P) return c.P; const p = new Path2D();
  for (const a of c.L) { p.moveTo(a[0], a[1]); for (let i = 2; i < a.length; i += 2) p.lineTo(a[i], a[i + 1]); p.closePath(); } return c.P = p;
}
const holdName = k => HZ.n[k] || ('место ' + k);
const holdOwner = k => G.prov ? G.prov[HZ.h[k][0]] : null;
const holdRid = k => { const P = MAPINFO.provs[HZ.h[k][0]]; return P && P[0] >= 0 ? REGION_DEFS[P[0]][0] : null; };
// главное владение региона — самое крупное построенное (как settleSeat в интерфейсе), иначе место главной провинции региона
function holdSeat(rid) {
  if (!HZ.ok) return -1; rid = RID(rid);
  if (!HZ.seat) {
    HZ.seat = {}; const best = {};
    HZ.h.forEach((h, k) => { if (!h[3]) return; const rg = holdRid(k); if (!rg) return; const sc = (h[7] || 0) + (h[5] === 0 ? 1 : 0); if (!best[rg] || sc > best[rg][0]) best[rg] = [sc, k]; });
    for (const id in G.regions) { if (best[id]) HZ.seat[id] = best[id][1]; else { const mp = provGraph().main[id], k = HZ.prov2k[mp]; HZ.seat[id] = k != null ? k : -1; } }
  }
  const k = HZ.seat[rid]; return k == null ? -1 : k;
}
function holdIsSeat(k) { const rg = holdRid(k); return !!rg && holdSeat(rg) === k; }
function holdWalls(k) { const h = HZ.h[k]; if (holdIsSeat(k)) { const r = R(holdRid(k)); return !!(h[4] || (r && r.fort > 0)); } return !!h[4]; }
// гарнизон владения: у главного — гарнизон региона; у прочих построенных — по уровню (свой счётчик, восполняется за сезон)
const HGAR = [80, 150, 250, 350, 500];
function holdGar(k) { if (holdIsSeat(k)) return R(holdRid(k)).garrison; const h = HZ.h[k]; if (!h[3]) return 0; G.hgar = G.hgar || {}; if (G.hgar[k] == null) G.hgar[k] = HGAR[Math.min(4, h[6] | 0)]; return G.hgar[k]; }
const holdSiegeDays = k => 20 + 15 * (HZ.h[k][6] | 0);   // осада не главного владения со стенами — дни (у главного — сезоны, как прежде)
const dayNow = () => (G.tday || 0) + (SUBT.f != null ? SUBT.f : (typeof clockAcc !== 'undefined' ? Math.min(1, clockAcc) : 0));
const isCalm = a => a.calm != null && dayNow() < a.calm;
const friendOf = (x, o) => x.owner === o || (o === 'byz' && G.factions[x.owner] && G.factions[x.owner].ally) || (x.owner === 'byz' && G.factions[o] && G.factions[o].ally);
// где войско сейчас (доля дня f): [x, y, идёт ли]
function armyAt(a) {
  const r = a.route;
  if (r && r.t) { const t = (a.rt || 0) + navFrac(a), p = routeAt(r, t); return [p[0], p[1], !r.hold && t < r.t[r.t.length - 1] - 1e-6]; }
  const q = a.pos || (GRID.ok ? cellXY(armyCell(a)) : [0, 0]); return [q[0], q[1], false];
}
// взять владение: земля провинции — победителю; главное владение региона — и регион (capture)
function takeHolding(k, by, how) {
  const p = HZ.h[k][0], old = G.prov[p]; if (old === by) return;
  HZ.taken = (HZ.taken || 0) + 1;
  if (G.hs) delete G.hs[k];
  if (holdIsSeat(k)) { const r = R(holdRid(k)); if (r.owner !== by) { capture(r, by); return; } }
  G.prov[p] = by; if (G.hgar) G.hgar[k] = Math.round(HGAR[Math.min(4, HZ.h[k][6] | 0)] * 0.4);
  const nm = holdName(k);
  if (by === 'byz') log(`Наши войска ${how || 'заняли'}: ${nm} (прежде — ${fshort(old)}).`);
  else if (old === 'byz') log(`Потеряно владение ${nm} — его заняли ${fshort(by)}.`, 'imp');
}
// отход на ~20 px к ближайшему своему владению; 2 дня без боёв
function holdRetreat(a) {
  if (!G.armies.includes(a)) return;
  const [x, y] = armyAt(a); let best = -1, bd = 1e18;
  for (let k = 0; k < HZ.h.length; k++) { if (holdOwner(k) !== a.owner) continue; const d = (HZ.h[k][1] - x) ** 2 + (HZ.h[k][2] - y) ** 2; if (d < bd) { bd = d; best = k; } }
  a.calm = dayNow() + CALM_DAYS; a.pursue = null; a.goalHold = null; a.wps = []; a.siege = 0;
  if (a.route) armyStopNow(a);
  if (best < 0 || !GRID.ok) return;
  const d = Math.sqrt(bd), u = Math.min(1, RETREAT_PX / Math.max(1e-6, d)), tx = x + (HZ.h[best][1] - x) * u, ty = y + (HZ.h[best][2] - y) * u;
  for (const [qx, qy] of [[tx, ty], [HZ.h[best][1], HZ.h[best][2]]]) { const c = cellAt(qx, qy), pv = cellProv(c); if (pv >= 0 && setArmyPath(a, provReg(pv), pv, c, [qx, qy])) return; }
}
// бой у владения или при касании. def — войско или null (гарнизон владения k)
async function holdBattle(att, def, k, bonus) {
  const [x, y] = armyAt(att), c = GRID.ok ? cellAt(x, y) : 0, pv = GRID.ok ? cellProv(c) : -1;
  const rid = k >= 0 ? holdRid(k) : (pv >= 0 ? provReg(pv) : null), r = R(rid || att.region);
  let near = k; if (near < 0) { let bd = 1e18; for (let j = 0; j < HZ.h.length; j++) { const d = (HZ.h[j][1] - x) ** 2 + (HZ.h[j][2] - y) ** 2; if (d < bd) { bd = d; near = j; } } }
  const place = near >= 0 ? holdName(near) : RNAME[r.id];
  GRID.meets = (GRID.meets || 0) + 1;
  if (def) {
    const won = await fieldBattle(att, def, r, { bonus, place, noRetreat: true }); if (G.over) return won;
    const lo = won ? def : att; if (G.armies.includes(lo)) holdRetreat(lo);
    return won;
  }
  // гарнизон владения (без стен)
  const seat = holdIsSeat(k), own = holdOwner(k), gar = holdGar(k);
  if (gar < 20) { takeHolding(k, att.owner, 'заняли'); return true; }   // гарнизона нет — сдаётся
  G.lastEnemy = att.owner === 'byz' ? own : att.owner;
  const input = battleInput(att, null, r, false); input.place = place;
  input.defender = { faction: own, name: 'Гарнизон: ' + place, color: FACTIONS[own].color, player: own === 'byz', units: garrisonUnits({ garrison: gar }), general: null, ruler: 0 };
  const res = await runBattle(input), aWon = res.winner === 'attacker';
  applySurvivors(att, res.attacker.survivors, aWon); generalFate(att, res.attacker.generalFate); heroXpBattle(att, aWon);
  const left = res.defender.survivors.reduce((s, u) => s + u.men, 0);
  if (seat) r.garrison = left; else G.hgar[k] = left;
  battleStats(att.owner, own, aWon, place, res);
  if (!att.units.length) removeArmy(att);
  if (aWon) takeHolding(k, att.owner, 'взяли боем');
  else if (G.armies.includes(att)) holdRetreat(att);
  return aWon;
}
// преследование: каждые 0,25 дня — точка цели с упреждением по её скорости и направлению
function pursueStep(a, P) {
  const t = G.armies.find(x => x.id === a.pursue);
  if (!t || !t.units.length || !atWar(a.owner, t.owner)) { a.pursue = null; return; }
  const p = P.get(a), q = P.get(t); if (!p || !q) return;
  const d = Math.hypot(q[0] - p[0], q[1] - p[1]), tau = Math.min(1, d / (PX_DAY * armySpd(a)));
  let L = [q[0], q[1]]; if (t.route && t.route.t && q[2]) { const z = routeAt(t.route, (t.rt || 0) + navFrac(t) + tau * armySpd(t)); L = [z[0], z[1]]; }
  if (a.goalXY && Math.hypot(L[0] - a.goalXY[0], L[1] - a.goalXY[1]) < 2 && a.route) return;
  const c = cellAt(L[0], L[1]), pv = cellProv(c); if (pv >= 0) { const id = a.pursue; setArmyPath(a, provReg(pv), pv, c, L); a.pursue = id; }
}
// одна проверка (доля дня f). Возвращает true, если что-то случилось (бой, взятие)
async function holdTick(f) {
  if (!HZ.ok || !G || G.over || !GRID.ok) return false;
  const prevF = SUBT.f; SUBT.f = f; let ev = false;
  try {
    const live = () => G.armies.filter(a => a.units.length), P = new Map();
    for (const a of live()) P.set(a, armyAt(a));
    if (Math.round(f * 20) % 5 === 0) for (const a of live()) if (a.pursue != null) pursueStep(a, P);
    // касание
    let L = live();
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j]; if (!G.armies.includes(a) || !G.armies.includes(b) || !a.units.length || !b.units.length) continue;
      if (!atWar(a.owner, b.owner) || isCalm(a) || isCalm(b)) continue;
      const p = P.get(a), q = P.get(b); if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= CONTACT_PX) continue;
      const att = b.pursue === a.id || (q[2] && !p[2]) ? b : a, def = att === a ? b : a;
      if (a.route) armyStopNow(a); if (b.route) armyStopNow(b);
      a.wps = []; b.wps = [];
      await holdBattle(att, def, -1, false); ev = true; if (G.over) return true;
      for (const x of [a, b]) if (G.armies.includes(x)) P.set(x, armyAt(x));
    }
    // у владения
    L = live();
    for (const a of L) {
      if (!G.armies.includes(a) || !a.units.length || isCalm(a)) { a._st = null; continue; }
      const p = P.get(a) || armyAt(a), k = zoneAt(p[0], p[1]);
      if (k < 0 || (p[2] && a.goalHold !== k)) { a._st = null; continue; }   // проход через зону — без последствий
      const o = holdOwner(k); if (!o || !atWar(a.owner, o)) { if (a.goalHold === k) a.goalHold = null; a._st = null; continue; }
      if (p[2]) { armyStopNow(a); }   // цель — это владение: стоит в его зоне
      const defs = live().filter(x => x !== a && friendOf(x, o) && !isCalm(x) && zoneAt(...(P.get(x) || armyAt(x))) === k);
      if (defs.length) { const d = defs.sort((x, y) => armyPower(y) - armyPower(x))[0]; await holdBattle(a, d, k, true); ev = true; if (G.over) return true; continue; }
      const h = HZ.h[k];
      if (!h[3]) {   // непостроенное место: 2 дня стояния без противника
        if (!a._st || a._st[0] !== k) a._st = [k, dayNow()];
        else if (dayNow() - a._st[1] >= STAND_DAYS - 1e-6) { takeHolding(k, a.owner); a._st = null; a.goalHold = null; ev = true; }
        continue;
      }
      a._st = null;
      if (holdWalls(k)) {   // осада: главное владение — сезонами (processSieges), прочие — днями
        if (holdIsSeat(k)) { if (!a.siege) a.siege = R(holdRid(k)).siege || 0; continue; }
        G.hs = G.hs || {}; const s = G.hs[k];
        if (!s || s[0] !== a.owner) { G.hs[k] = [a.owner, dayNow()]; if (a.owner === 'byz' || o === 'byz') log(`Осада: ${holdName(k)} (${fshort(a.owner)} против ${fshort(o)}).`); ev = true; }
        else if (dayNow() - s[1] >= holdSiegeDays(k)) { log(`${holdName(k)}: после ${holdSiegeDays(k)} дней осады гарнизон сдался.`, a.owner === 'byz' || o === 'byz' ? 'imp' : ''); takeHolding(k, a.owner, 'взяли осадой'); a.goalHold = null; ev = true; }
        continue;
      }
      await holdBattle(a, null, k, false); a.goalHold = null; ev = true; if (G.over) return true;   // без стен — бой с гарнизоном
    }
    // осада снята: у осаждённого не главного владения больше нет осаждающих
    if (G.hs) for (const k in G.hs) { const s = G.hs[k]; if (!live().some(a => a.owner === s[0] && zoneAt(...(P.get(a) || armyAt(a))) === +k)) delete G.hs[k]; }
  } finally { SUBT.f = prevF; }
  return ev;
}
// войско стоит в зоне главного владения региона (осада, штурм)
function inSeatZone(a, rid) { if (!HZ.ok) return null; const k = holdSeat(rid); if (k < 0) return false; const p = armyAt(a); return !p[2] && zoneAt(p[0], p[1]) === k; }
// ИИ: ближайшее враждебное владение в регионе войска или своих регионах (зачистка земли после взятия главного владения)
function aiHoldTarget(a, maxD) {
  if (!HZ.ok) return -1; const [x, y] = armyAt(a); let best = -1, bd = maxD * maxD;
  for (let k = 0; k < HZ.h.length; k++) { const o = holdOwner(k); if (!o || !atWar(a.owner, o)) continue; const d = (HZ.h[k][1] - x) ** 2 + (HZ.h[k][2] - y) ** 2; if (d >= bd) continue;
    const rg = holdRid(k); if (!rg || (rg !== RID(a.region) && R(rg).owner !== a.owner)) continue; if (a._ng && Math.abs(HZ.h[k][1] - a._ng[0]) <= 4 && Math.abs(HZ.h[k][2] - a._ng[1]) <= 4 && navDayNo() < a._ng[2]) continue; bd = d; best = k; }
  return best;
}
function goHold(a, k) { const x = HZ.h[k][1], y = HZ.h[k][2], c = cellAt(x, y), pv = cellProv(c); if (pv < 0) return false; const ok = setArmyPath(a, provReg(pv), pv, c, [x, y]); if (ok) a.goalHold = k; return ok; }
if (typeof globalThis !== 'undefined' && globalThis.__HZ__) holdInit(globalThis.__HZ__);
