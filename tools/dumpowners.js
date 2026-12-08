// W2: начальные владельцы земель, названия держав и провинций (как в игре после newGame) — для mklabelsfit.py
// Запуск после build.py: node dumpowners.js  → umap/owners0.json
globalThis.__HEADLESS__ = true;
const fs = require('fs'), vm = require('vm');
vm.runInThisContext(fs.readFileSync(__dirname + '/game.js', 'utf8') + `
newGame();
globalThis.__OUT__ = { prov: G.prov, fn: {}, col: {}, rn: {} };
for (const f in FACTIONS) { __OUT__.fn[f] = fname(f); __OUT__.col[f] = FACTIONS[f].color; }
for (const p of MAPINFO.provs) { if (!p || p[0] < 0) continue; const id = MAPINFO.ids[p[0]]; __OUT__.rn[p[0]] = (id && RNAME[id]) || ''; }`);
fs.writeFileSync(__dirname + '/umap/owners0.json', JSON.stringify(globalThis.__OUT__));
const o = globalThis.__OUT__; console.log('земель', o.prov.length, 'держав', new Set(o.prov).size, 'провинций', Object.keys(o.rn).length);
