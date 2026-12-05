// measure_crates.mjs — analytic readability/walkability probe for the Milly's Harvest crates.
// ---------------------------------------------------------------------------
// WHY THIS EXISTS: src/data/harvestCrates.ts placed its 8 crates as WORLD-AXIS offsets from
// LANDMARKS.vineyard, but the trellis rows src/world/Vineyard.ts builds are a ROTATED block
// (rows run parallel to the vineyard road, pushed ROW_OFF metres off the lane). An axis-aligned
// grid therefore lands crates inside the grape canopy or outside the fence, and no type-checker
// can see that. This harness measures it using the SHIPPED maths — it bundles src/ with esbuild
// and calls Terrain.groundHeight / nearestRoadInfo / riverDist, and it reads the row constants
// OUT OF Vineyard.ts's SOURCE (regex) so a world-lane change makes this crash rather than lie.
//
// Usage (from the repo root, needs node_modules):
//   node playtests/round3/quest-milly-echo/measure_crates.mjs [candidate-json]
// Prints a per-crate table + the PASS/FAIL readability lines, and writes
// playtests/round3/quest-milly-echo/crate_geometry.json.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { createRequire } from 'module';
import path from 'path';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const OUT = path.join(ROOT, 'playtests/round3/quest-milly-echo');
const TMP = '/tmp/opencode/crate_probe';
mkdirSync(TMP, { recursive: true });

// ---- 1. constants read out of the world lane's file (drift = loud failure, never silence)
const src = readFileSync(path.join(ROOT, 'src/world/Vineyard.ts'), 'utf8');
const num = (name) => {
  // Vineyard.ts declares them comma-separated on one line: `const ROWS = 5, ROW_LEN = 34, …`
  const m = src.match(new RegExp(`(?:const|,)\\s*${name}\\s*=\\s*([0-9.]+)`));
  if (!m) throw new Error(`Vineyard.ts no longer declares \`${name} = <number>\` — update the probe`);
  return parseFloat(m[1]);
};
const K = { ROWS: num('ROWS'), ROW_LEN: num('ROW_LEN'), ROW_PITCH: num('ROW_PITCH'), ROW_OFF: num('ROW_OFF') };

// ---- 2. bundle the real code (no browser globals are touched by Terrain's analytic helpers)
const bundlePath = path.join(TMP, 'probe.cjs');
await build({
  entryPoints: [path.join(OUT, '_probe.ts')],
  bundle: true, platform: 'node', format: 'cjs', outfile: bundlePath, logLevel: 'error',
});
const require = createRequire(import.meta.url);
const P = require(bundlePath);
const frame = P.frame(K);

// ---- 3. the placement under test: the committed table, or a candidate json [{along,perp}|{x,z}]
let spots;
const arg = process.argv[2];
if (arg) {
  spots = JSON.parse(readFileSync(arg, 'utf8'));
} else {
  await build({
    entryPoints: [path.join(ROOT, 'src/data/harvestCrates.ts')],
    bundle: true, platform: 'node', format: 'cjs', outfile: path.join(TMP, 'harvest.cjs'), logLevel: 'error',
  });
  spots = require(path.join(TMP, 'harvest.cjs')).HARVEST_SPOTS.map((s) => ({ x: s.pos.x, z: s.pos.z, id: s.id }));
}

const rows = spots.map((s) => {
  const w = s.x != null ? { x: s.x, z: s.z } : P.toWorld(frame, s.along, s.perp);
  const m = P.sample(frame, w.x, w.z);
  const canopy = P.inCanopy(frame, m);
  return {
    id: s.id ?? `${(m.along / 8 + 2).toFixed(1)},${m.perp.toFixed(1)}`, ...w, ...m,
    idLabel: s.id, canopy,
    flags: [
      !m.walkable ? 'SLOPE-UNWALKABLE' : null,
      m.slope > 0.45 ? 'SLOPE-STEEP' : null,
      canopy ? 'IN-CANOPY' : null,
      !m.insideFence ? 'OUTSIDE-FENCE' : null,
      m.dScenery < 2.5 ? 'CONFUSES-WITH-SCENERY-CRATE' : null,
      m.riverClear < 2 ? 'IN-RIVER' : null,
    ].filter(Boolean),
  };
});

// nearest-neighbour spacing: "never hunting for the next one" but not a stack
for (let i = 0; i < rows.length; i++) {
  let nn = Infinity;
  for (let j = 0; j < rows.length; j++) {
    if (i === j) continue;
    nn = Math.min(nn, Math.hypot(rows[i].x - rows[j].x, rows[i].z - rows[j].z));
  }
  rows[i].nearestCrate = +nn.toFixed(2);
  if (nn < 3) rows[i].flags.push('CRATES-TOO-CLOSE');
  if (nn > 18) rows[i].flags.push('NEXT-CRATE-HARD-TO-FIND');
}

const fmt = (r) => `${String(r.idLabel ?? r.id).padEnd(9)} x=${String(r.x).padStart(6)} z=${String(r.z).padStart(6)} y=${String(r.y).padStart(5)} `
  + `slope=${String(r.slope).padStart(5)} along=${String(r.along).padStart(6)} perp=${String(r.perp).padStart(6)} `
  + `dRow=${String(r.dRow).padStart(5)} dScenery=${String(r.dScenery).padStart(5)} nn=${String(r.nearestCrate).padStart(5)} `
  + `${r.flags.length ? '⚠ ' + r.flags.join(',') : 'ok'}`;

console.log(`vineyard block: centre (${frame.vx.toFixed(2)}, ${frame.vz.toFixed(2)}) yaw ${(frame.yaw * 57.2958).toFixed(1)}° `
  + `rows=${K.ROWS} len=${K.ROW_LEN} pitch=${K.ROW_PITCH} off=${K.ROW_OFF} · fence |along|<=${frame.alongMax} |perp|<=${frame.perpMax.toFixed(2)}`);
console.log(`scenery crates (Vineyard.ts, look identical): ${frame.scenery.map((s) => `${s.x.toFixed(1)},${s.z.toFixed(1)}`).join(' | ')}`);
for (const r of rows) console.log('  ' + fmt(r));
const bad = rows.filter((r) => r.flags.length);
console.log(`\n${rows.length} crates measured · ${rows.length - bad.length} clean · ${bad.length} with defects`);

mkdirSync(OUT, { recursive: true });
writeFileSync(path.join(OUT, 'crate_geometry.json'), JSON.stringify({
  measured_at: new Date().toISOString(), frame: { ...frame, yawDeg: +(frame.yaw * 57.2958).toFixed(2) },
  constants_from_source: K, crates: rows,
  defects: bad.map((r) => ({ id: r.idLabel ?? r.id, flags: r.flags })),
}, null, 2));
console.log(`wrote ${path.relative(ROOT, path.join(OUT, 'crate_geometry.json'))}`);
