#!/usr/bin/env node
// placement_math.cjs — pure arithmetic behind src/content/wolvesDefias.ts (no browser, no deps).
// Reads both spawn tables the way EnemySystem does and prints the three numbers that decide this
// lane's content: (1) how much quest loot exists at boot in the place the quest SENDS you,
// (2) the exact home position each SpawnDef produces (Enemy.spawnMob's own formula), (3) the
// Level-5 survivability window against Garrick's camp. Same style as docs/GAMEPLAY_AUDIT.md §2.
//
//   node playtests/round3/quest-wolves-defias/placement_math.cjs
//
// Exit 0 and a final `OK`, or this lane's content is not doing what it claims.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

// the tables name some centres through data/layout.ts — the values are that file's, by hand
const NAMED = {
  'LANDMARKS.koboldCampA': [-14, -72], 'LANDMARKS.koboldCampB': [30, -78],
  'LANDMARKS.mineInterior': [8, -125], 'LANDMARKS.vineyard': [78, 52],
  'LANDMARKS.garrickShack': [112, 60], 'LANDMARKS.wolfSpot1': [-44, -55],
  'LANDMARKS.wolfSpot2': [38, -42], 'OBJECTIVE_POINTS.wolves': [-30, -48],
};

/** x/z of a `center:` expression: either an inline `{ x: …, z: … }` or a bare named object. */
function coordOf(blob, axis) {
  const inline = new RegExp('center:\\s*\\{[^}]*\\b' + axis + ':\\s*([^,}]+)').exec(blob);
  if (inline) return evalExpr(inline[1].trim());
  const bare = /center:\s*([A-Za-z_][A-Za-z0-9_.]*)\b/.exec(blob);
  if (bare && NAMED[bare[1]]) return NAMED[bare[1]][axis === 'x' ? 0 : 1];
  return null;
}
function evalExpr(expr) {
  const lit = Number(expr);
  if (!Number.isNaN(lit)) return lit;
  const parts = expr.split(/[+\-]/).map((s) => s.trim()).filter(Boolean);
  const signs = (expr.match(/[+-]/g) || []).map((s) => (s === '-' ? -1 : 1));
  let sum = 0;
  parts.forEach((p, i) => {
    const sign = i === 0 ? 1 : signs[i - 1] || 1;
    const axis = /\.x$/.test(p) ? 0 : /\.z$/.test(p) ? 1 : null;
    const v = axis !== null ? NAMED[p.replace(/\.[xz]$/, '')][axis] : Number(p);
    if (v === undefined || Number.isNaN(v)) throw new Error('unresolved coord: ' + expr);
    sum += sign * v;
  });
  return sum;
}

/** one SpawnDef per source line (both files keep that shape) */
function rows(file) {
  const out = [];
  for (const line of read(file).split(/\r?\n/)) {
    const m = /\{\s*kind:\s*'[a-z_]+'.*\}/.exec(line);
    if (!m) continue;
    const blob = m[0];
    const num = (k) => { const g = new RegExp(k + ':\\s*([^,}]+)').exec(blob); return g ? parseFloat(g[1].trim()) : null; };
    const str = (k) => { const g = new RegExp(k + ":\\s*'([^']+)'").exec(blob); return g ? g[1] : null; };
    const x = coordOf(blob, 'x'), z = coordOf(blob, 'z');
    if (x === null || z === null) continue;
    out.push({ kind: m[0].match(/kind:\s*'([a-z_]+)'/)[1], count: num('count'), x, z,
      radius: num('radius'), packId: str('packId'), respawn: num('respawn'), file });
  }
  return out;
}

// Enemy.spawnMob home for index i (Enemy.ts: `spread = count > 1 ? radius*0.55 : 2`)
function home(row, i) {
  const a = (i / Math.max(1, row.count)) * Math.PI * 2 + row.x * 0.13;
  const spread = row.count > 1 ? row.radius * 0.55 : 2;
  return { x: row.x + Math.cos(a) * spread * (0.5 + ((i * 37) % 11) / 18),
    z: row.z + Math.sin(a) * spread * (0.5 + ((i * 53) % 9) / 16) };
}

const shared = rows('src/data/spawns.ts');
const mine = rows('src/content/wolvesDefias.ts');
const all = shared.concat(mine);
const isWolf = (k) => k === 'timber_wolf' || k === 'young_wolf';
const units = (list) => list.reduce((n, r) => n + r.count, 0);

// 1) what a Level-2 wolf-hunter actually meets in the west, and what a bandana-hunter meets
const MEAT_GOAL = 8;                                     // loot:tough_wolf_meat, 1 per wolf kill
const BANDANA_GOAL = 8;                                  // loot:red_burlap_bandana, 1 per thug
const west = all.filter((r) => isWolf(r.kind) && home(r, 0).x < -18 && home(r, 0).z < 30);
const wolvesTotal = all.filter((r) => isWolf(r.kind));
const thugs = all.filter((r) => r.kind === 'defias_thug');

// 2) Garrick's camp: everything within 30 m of the shack, with how far it stands from him
const SHACK = NAMED['LANDMARKS.garrickShack'];
const camp = all.filter((r) => (r.kind === 'garrick_padfoot' || r.kind === 'defias_thug')
  && Math.hypot(home(r, 0).x - SHACK[0], home(r, 0).z - SHACK[1]) < 30)
  .map((r) => Object.assign({}, r, home(r, 0), { dGarrick: 0 }))
  .map((c) => { const g = camp0(c); c.dGarrick = g; return c; });
function camp0(c) {
  const g = all.find((r) => r.kind === 'garrick_padfoot');
  const gh = home(g, 0);
  return +Math.hypot(c.x - gh.x, c.z - gh.z).toFixed(1);
}
const linkedThugs = camp.filter((c) => c.kind === 'defias_thug' && c.packId === 'garrick').length;
const sightSafe = camp.filter((c) => c.kind === 'defias_thug' && !c.packId)
  .every((c) => c.dGarrick > 12);      // > 9 m aggro + melee reach, so the pair can be pulled alone

// 3) the Level-5 fight window (Combat.ts: 100 + 22/level hp; Bandage = 30 + 6·level, 2 charges)
const LEVEL = 5, effHp = 100 + (LEVEL - 1) * 22 + 2 * (30 + 6 * LEVEL);
const stat = { garrick_padfoot: [10, 14, 2.1, 190], defias_thug: [8, 11, 2.0, 120] };
const dpsOf = (k) => (stat[k][0] + stat[k][1]) / 2 / stat[k][2];
// white 9-13 + 3/level, 2.0 s cadence, 5 % crit, plus Rend/Heroic uptime ≈ +40 %
const playerDps = ((9 + (LEVEL - 1) * 3 + 2) / 2) * 1.05 * 1.4;
const scenarios = [0, 1, 2, 3].map((n) => {
  const incoming = dpsOf('garrick_padfoot') + n * dpsOf('defias_thug');
  const pool = stat.garrick_padfoot[3] + n * stat.defias_thug[3];
  const window_s = effHp / incoming, needed_s = pool / playerDps;
  return { linked_thugs: n, incoming_dps: +incoming.toFixed(2), survive_s: +window_s.toFixed(1), kill_s: +needed_s.toFixed(1), winnable: window_s > needed_s };
});

console.log('wolf pool           : valley ' + units(wolvesTotal) + ' (shared ' + units(shared.filter((r) => isWolf(r.kind))) + ' + lane ' + units(mine.filter((r) => isWolf(r.kind))) + '), western sweep ' + units(west));
console.log('meat  @boot         : goal ' + MEAT_GOAL + ' → western wolves ' + units(west) + ' ⇒ one sweep ' + (units(west) >= MEAT_GOAL));
console.log('bandanas @boot      : goal ' + BANDANA_GOAL + ' → thug pool ' + units(thugs) + ' (+0.5 Garrick) ⇒ one sweep ' + (units(thugs) >= BANDANA_GOAL));
console.log('garrick camp        : ' + camp.length + ' units, linked thugs ' + linkedThugs + ', pullable-alone ' + sightSafe);
console.log(camp.map((c) => `  ${c.kind.padEnd(16)} pack=${String(c.packId || '-').padEnd(8)} @ ${c.x.toFixed(1)},${c.z.toFixed(1)} r${c.radius} dGarrick=${c.dGarrick}`).join('\n'));
console.log('L5 effective hp ' + effHp + ', player dps ≈ ' + playerDps.toFixed(1));
console.log(scenarios.map((s) => `  Garrick+${s.linked_thugs}: incoming ${s.incoming_dps} dps, survive ${s.survive_s}s, need ${s.kill_s}s → ${s.winnable ? 'WINNABLE' : 'WIPE'}`).join('\n'));

const ok = units(west) >= MEAT_GOAL && units(thugs) >= BANDANA_GOAL && sightSafe
  && scenarios[1].winnable && !scenarios[3].winnable && linkedThugs === 1;
console.log(ok ? 'OK' : 'NOT-OK');
process.exit(ok ? 0 : 1);
