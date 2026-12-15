// Run after python tools/build.py. No npm dependencies.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name));
const json = name => JSON.parse(read(name).toString('utf8'));
const buffer = name => {
  const b = read(name);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
globalThis.__HEADLESS__ = true;
globalThis.__GRID_BUF__ = buffer('grid.bin');
globalThis.__NAV_BUF__ = buffer('nav.bin');
globalThis.__INFLATE__ = b => new Uint8Array(zlib.inflateSync(b));
globalThis.__HZ__ = json('holdzones.json');
globalThis.__RN__ = json('roadnet.json').links;
globalThis.__ASSERT__ = assert;
let seed = 1261;
Math.random = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};

const source = read('tools/game.js').toString('utf8');
const smoke = vm.runInThisContext(source + '\n' + String.raw`
(async () => {
  const a = globalThis.__ASSERT__;
  a.equal(HEADLESS, true);
  a.equal(GRID.ok, true, 'grid failed to initialize');
  a.equal(NAV.ok, true, 'navigation failed to initialize');
  a.equal(HZ.ok, true, 'holding zones failed to initialize');
  roadNetSet(globalThis.__RN__);
  newGame();
  a.equal(Object.keys(G.regions).length, GEN.regions.length);
  a.equal(G.prov.length, MAPINFO.provs.length);
  a.equal(R('konst').owner, 'byz');
  a.ok(myArmies().length >= 2);
  a.ok(myRegions().length > 0);
  eventChooser = (ev, opts) => opts[0];
  await runPrologue();
  a.ok(G.fired.prologue);
  const oldDay = G.day;
  await dayTick();
  a.equal(G.day, oldDay + 1);
  a.ok(Number.isFinite(computeIncome().total));
  const saved = JSON.parse(JSON.stringify(G));
  a.equal(saved.day, G.day);
  a.equal(saved.regions[RID('konst')].owner, 'byz');
  const army = name => ({ name, color: '#888888', player: false, general: null,
    ruler: 0, units: [{ type: 'inf', men: 100, xp: 0 }] });
  const result = Battle.autoResolve({attacker: army('A'), defender: army('B'), terrain: 'plain', fort: 0});
  a.ok(['attacker', 'defender'].includes(result.winner));
  a.ok(result.attacker.lost >= 0 && result.defender.lost >= 0);
  console.log('OK: map, scenario, navigation, new game, prologue, day, income, state and battle');
})()
`, {filename: 'game-smoke.js'});
smoke.catch(err => { console.error(err); process.exitCode = 1; });
