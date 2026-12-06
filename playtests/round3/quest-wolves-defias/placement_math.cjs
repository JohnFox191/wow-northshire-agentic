#!/usr/bin/env node
// placement_math.cjs — pure arithmetic behind src/content/wolvesDefias.ts. No browser, no game.
// It loads the SHIPPED tables through esbuild (the same TS→JS transform vite uses), so the numbers
// below are data/spawns.ts + src/content/wolvesDefias.ts as the engine sees them, not a hand-copy
// of them, and it prints the three things that decide this lane's content:
//   1. how much quest loot exists AT BOOT in the place the quest actually sends you,
//   2. the exact home position Enemy.spawnMob produces for each SpawnDef, and its clearance from
//      the roads/landmarks a recruit walks past,
//   3. the Level-5 survivability window against Garrick's camp (why the linked pack is two, not four).
//
//   node playtests/round3/quest-wolves-defias/placement_math.cjs
//
// Exit 0 with a final `OK`, or this lane's content is not doing what it claims.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

// ── minimal TS module loader (esbuild is already a vite dependency of this repo) ──────────────
let loaderNote = 'esbuild';
const cache = {};
function resolveSpec(fromRel, spec) {
  if (!spec.startsWith('.')) throw new Error('bare import ' + spec + ' in ' + fromRel);
  const base = path.posix.dirname(fromRel);
  let t = path.posix.normalize(path.posix.join(base, spec));
  for (const cand of [t + '.ts', t + '/index.ts', t]) if (fs.existsSync(path.join(ROOT, cand))) return cand;
  throw new Error('unresolved ' + spec + ' from ' + fromRel);
}
function loadTs(rel) {
  if (cache[rel]) return cache[rel];
  let js;
  try {
    js = require('esbuild').transformSync(read(rel), { loader: 'ts', format: 'cjs' }).code;
  } catch (e) {
    loaderNote = 'esbuild-unavailable(' + e.message.slice(0, 40) + ')';
    throw e;
  }
  const mod = { exports: {} };
  cache[rel] = mod.exports;                       // cycle-safe: registry ← chain file
  const req2 = (spec) => loadTs(resolveSpec(rel, spec));
  new Function('module', 'exports', 'require', 'process', js)(mod, mod.exports, req2, { env: {} });
  cache[rel] = mod.exports;
  return mod.exports;
}

let SPAWNS, MOB_STATS, chain, L;
try {
  L = loadTs('src/data/layout.ts');
  SPAWNS = loadTs('src/data/spawns.ts').SPAWNS;
  MOB_STATS = loadTs('src/data/spawns.ts').MOB_STATS;
  loadTs('src/content/wolvesDefias.ts');
  chain = loadTs('src/content/registry.ts').loreChains().find((c) => c.key === 'wolves-defias');
  if (!chain) throw new Error('chain wolves-defias did not register');
} catch (e) {
  console.log('CANNOT-LOAD: ' + e.message);
  process.exit(2);
}
const mine = chain.spawns || [];
const shared = SPAWNS.filter((s) => !mine.includes(s));

// ── Enemy.spawnMob home for index i (src/entities/Enemy.ts:96-100) ───────────────────────────
function home(row, i) {
  const a = (i / Math.max(1, row.count)) * Math.PI * 2 + row.center.x * 0.13;
  const spread = row.count > 1 ? row.radius * 0.55 : 2;
  return { x: row.center.x + Math.cos(a) * spread * (0.5 + ((i * 37) % 11) / 18),
    z: row.center.z + Math.sin(a) * spread * (0.5 + ((i * 53) % 9) / 16) };
}
const segDist = (px, pz, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  let t = l2 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
};
const roadClear = (x, z) => Math.min(...L.ROADS.flatMap((r) => {
  const out = [];
  for (let i = 0; i + 1 < r.pts.length; i++) out.push(segDist(x, z, r.pts[i][0], r.pts[i][1], r.pts[i + 1][0], r.pts[i + 1][1]) - r.width / 2);
  return out;
}));
const isWolf = (k) => k === 'timber_wolf' || k === 'young_wolf';
const units = (list) => list.reduce((n, r) => n + r.count, 0);

// ── 1) the two 8-count objectives, measured against where the quests send the player ──────────
const MEAT_GOAL = 8, BANDANA_GOAL = 8;                 // data/quests.ts objectives 33 / 18
// installLoreContent() pushes the chain rows into SPAWNS at boot; here they are still separate,
// so `all` is what EnemySystem.init() will iterate.
const all = SPAWNS.concat(mine);
// the wolf hunt: Minimap.ts points the arrow at OBJECTIVE_POINTS.wolves; "western sweep" = the
// arc a Level-2 recruit walks from the Abbey gate towards that arrow.
const west = all.filter((r) => isWolf(r.kind) && home(r, 0).x < -18 && home(r, 0).z < 30);
const wolvesValley = all.filter((r) => isWolf(r.kind));
const thugs = all.filter((r) => r.kind === 'defias_thug');
const wolfPool = units(wolvesValley), westPool = units(west);
// drops are chance-1 for both quest items (MOB_STATS), so pool == items available at boot
const meatDrop = MOB_STATS.timber_wolf.drops.find((d) => d.item === 'tough_wolf_meat');
const bandanaDrop = MOB_STATS.defias_thug.drops.find((d) => d.item === 'red_burlap_bandana');

// ── 2) the camp: everyone within 30 m of the shack, with the spacing that makes it pullable ───
const SH = L.LANDMARKS.garrickShack;
const garrickHome = home(all.find((r) => r.kind === 'garrick_padfoot'), 0);
const camp = all.filter((r) => (r.kind === 'garrick_padfoot' || r.kind === 'defias_thug')
  && Math.hypot(home(r, 0).x - SH.x, home(r, 0).z - SH.z) < 30)
  .map((r) => { const h = home(r, 0); return { kind: r.kind, packId: r.packId || '-', x: h.x, z: h.z, radius: r.radius,
    dGarrick: Math.hypot(h.x - garrickHome.x, h.z - garrickHome.z), roadClear: roadClear(h.x, h.z) }; });
const linkedThugs = camp.filter((c) => c.kind === 'defias_thug' && c.packId === 'garrick').length;
const pickets = camp.filter((c) => c.kind === 'defias_thug' && c.packId === '-');
// a picket is singly-pullable while its CLOSEST approach to the fight at the door stays outside
// the Defias 9 m sight-aggro plus a few metres of player movement: d(home→Garrick) − roam ≥ 12 m,
// and the two pickets never cover each other either. (Garrick's own thug roams toward the door
// when the player is there, so the door — not the thug's wander extreme — is the reference point.)
const picketsIsolated = pickets.every((p) => (p.dGarrick - p.radius) > 12)
  && pickets.every((p) => pickets.filter((q) => q !== p).every((q) => Math.hypot(p.x - q.x, p.z - q.z) - p.radius - q.radius > 12));

// the new wolves must not stand on a road, nor within 40 m of the spawn road / Abbey gate
const newWolves = mine.filter((r) => isWolf(r.kind)).map((r) => { const h = home(r, 0); return { kind: r.kind, packId: r.packId, x: h.x, z: h.z, roadClear: roadClear(h.x, h.z), dGate: Math.hypot(h.x - L.ABBEY.gate.x, h.z - L.ABBEY.gate.z), dSpawn: Math.hypot(h.x - L.LANDMARKS.spawn.pos.x, h.z - L.LANDMARKS.spawn.pos.z) }; });
const wolvesOffRoad = newWolves.every((w) => w.roadClear > 3 && w.dGate > 35 && w.dSpawn > 35);
const arrowCovered = mine.some((r) => isWolf(r.kind) && Math.hypot(home(r, 0).x - L.OBJECTIVE_POINTS.wolves.x, home(r, 0).z - L.OBJECTIVE_POINTS.wolves.z) < 12);

// ── 3) Garrick's fight window at the bounty's own level (Combat.ts numbers) ───────────────────
const LEVEL = 5, effHp = 100 + (LEVEL - 1) * 22 + 2 * (30 + 6 * LEVEL);
const dpsOf = (k) => (MOB_STATS[k].dmg[0] + MOB_STATS[k].dmg[1]) / 2 / MOB_STATS[k].swingTime;
// white 9-13 + 3/level at 2.0 s, 5 % crit, Rend + Heroic Strike uptime ≈ +40 %; the live probe
// measured ~16 dps with this formula (190 hp of Garrick in 12 s of game clock)
const playerDps = ((9 + (LEVEL - 1) * 3 + 2) / 2) * 1.05 * 1.4;
const scenarios = [0, 1, 2, 3].map((n) => {
  const incoming = dpsOf('garrick_padfoot') + n * dpsOf('defias_thug');
  const pool = MOB_STATS.garrick_padfoot.hp + n * MOB_STATS.defias_thug.hp;
  const survive_s = effHp / incoming, kill_s = pool / playerDps;
  return { linked_thugs: n, incoming_dps: +incoming.toFixed(2), survive_s: +survive_s.toFixed(1), kill_s: +kill_s.toFixed(1), winnable: survive_s > kill_s };
});

console.log('table source        : ' + loaderNote + ' (data/spawns.ts + src/content/wolvesDefias.ts through the registry)');
console.log('chain registers     : ' + mine.length + ' spawns, ' + (chain.quests || []).length + ' quests, ' + Object.keys(chain.items || {}).length + ' items');
console.log('wolf pool           : valley ' + wolfPool + ' (shared ' + units(shared.filter((r) => isWolf(r.kind))) + ' + lane ' + units(mine.filter((r) => isWolf(r.kind))) + '), western sweep ' + westPool + ', arrow covered ' + arrowCovered);
console.log('meat @boot          : goal ' + MEAT_GOAL + ' ×' + meatDrop.chance + ' → western wolves ' + westPool + ' ⇒ one sweep ' + (westPool >= MEAT_GOAL));
console.log('bandanas @boot      : goal ' + BANDANA_GOAL + ' ×' + bandanaDrop.chance + ' → thug pool ' + units(thugs) + ' ⇒ one sweep ' + (units(thugs) >= BANDANA_GOAL));
console.log('new wolves off-road : ' + wolvesOffRoad + ' (road clearance / gate distance per pack)');
console.log(newWolves.map((w) => `  ${w.kind.padEnd(12)} pack=${String(w.packId).padEnd(10)} @ ${w.x.toFixed(1)},${w.z.toFixed(1)} roadClear=${w.roadClear.toFixed(1)}m dGate=${w.dGate.toFixed(0)}m dSpawn=${w.dSpawn.toFixed(0)}m`).join('\n'));
console.log('garrick camp        : ' + camp.length + ' units — linked thugs ' + linkedThugs + ', pickets ' + pickets.length + ', pickets singly-pullable ' + picketsIsolated);
console.log(camp.map((c) => `  ${c.kind.padEnd(16)} pack=${String(c.packId).padEnd(8)} @ ${c.x.toFixed(1)},${c.z.toFixed(1)} r${c.radius} dGarrick=${c.dGarrick.toFixed(1)}m roadClear=${c.roadClear.toFixed(1)}m`).join('\n'));
console.log('L5 effective hp ' + effHp + ', player dps ≈ ' + playerDps.toFixed(1) + ' (probe-measured ~16)');
console.log(scenarios.map((s) => `  Garrick+${s.linked_thugs}: incoming ${s.incoming_dps} dps, survive ${s.survive_s}s, need ${s.kill_s}s → ${s.winnable ? 'WINNABLE' : 'WIPE'}`).join('\n'));

const ok = westPool >= MEAT_GOAL && units(thugs) >= BANDANA_GOAL && arrowCovered && wolvesOffRoad
  && linkedThugs === 1 && pickets.length === 2 && picketsIsolated
  && scenarios[1].winnable && !scenarios[3].winnable;
console.log(ok ? 'OK' : 'NOT-OK');
process.exit(ok ? 0 : 1);
