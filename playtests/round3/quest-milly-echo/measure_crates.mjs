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
  const H = require(path.join(TMP, 'harvest.cjs'));
  // The flavour barrels are measured in the same pass: a barrel is scenery, but a barrel in the
  // lane's bed or 1.5 m from a harvest crate is a readability defect of exactly the kind round 3 QA
  // reported, so the harness has to see them. nn() below ignores them; `nearestBarrel` does not.
  spots = [
    ...H.HARVEST_SPOTS.map((s) => ({ x: s.pos.x, z: s.pos.z, id: s.id, kind: 'crate' })),
    ...H.VINEYARD_BARRELS.map((p, i) => ({ x: +p.x.toFixed(2), z: +p.z.toFixed(2), id: `barrel_${i + 1}`, kind: 'barrel' })),
  ];
}

const rows = spots.map((s) => {
  const w = s.x != null ? { x: s.x, z: s.z } : P.toWorld(frame, s.along, s.perp);
  const m = P.sample(frame, w.x, w.z);
  const canopy = P.inCanopy(frame, m);
  return {
    id: s.id ?? `${(m.along / 8 + 2).toFixed(1)},${m.perp.toFixed(1)}`, kind: s.kind ?? 'crate', ...w, ...m,
    idLabel: s.id, canopy,
    // "beyond the fence" is NOT a defect here: the harvest apron (the strip between the trellis
    // fence and the vineyard lane) is exactly where a farmer leaves crates for the cart, and it is
    // the only ground in the vineyard where a 0.6 m crate is not read against a wall of leaves.
    // What IS a defect is being in the lane's painted bed, in the canopy, on a slope, or by a
    // scenery crate of the same plank skin.
    beyond_fence: !m.insideFence,
    flags: [
      !m.walkable ? 'SLOPE-UNWALKABLE' : null,
      m.slope > 0.45 ? 'SLOPE-STEEP' : null,
      canopy ? 'IN-CANOPY' : null,
      m.roadClear < 0 ? 'IN-LANE-BED' : null,
      m.dScenery < 2.5 ? 'CONFUSES-WITH-SCENERY-CRATE' : null,
      m.riverClear < 2 ? 'IN-RIVER' : null,
    ].filter(Boolean),
  };
});

// nearest-neighbour spacing: "never hunting for the next one" but not a stack. Barrels are excluded
// from nn (they are not nodes) but each crate records how far the nearest one is, because an
// identical-toned prop a metre from the thing you are hunting for is how a crate stops being findable.
const crates = rows.filter((r) => !r.kind || r.kind === 'crate');
for (const r of crates) {
  let nn = Infinity;
  for (const o of crates) {
    if (o === r) continue;
    nn = Math.min(nn, Math.hypot(r.x - o.x, r.z - o.z));
  }
  r.nearestCrate = +nn.toFixed(2);
  if (nn < 3) r.flags.push('CRATES-TOO-CLOSE');
  if (nn > 18) r.flags.push('NEXT-CRATE-HARD-TO-FIND');
  let nb = Infinity;
  for (const b of rows.filter((x) => x.kind === 'barrel')) nb = Math.min(nb, Math.hypot(r.x - b.x, r.z - b.z));
  if (isFinite(nb)) {
    r.nearestBarrel = +nb.toFixed(2);
    if (nb < 3) r.flags.push('BARREL-CONFUSES-CRATE');
  }
}

const fmt = (r) => `${String(r.idLabel ?? r.id).padEnd(9)} x=${String(r.x).padStart(6)} z=${String(r.z).padStart(6)} y=${String(r.y).padStart(5)} `
  + `slope=${String(r.slope).padStart(5)} along=${String(r.along).padStart(6)} perp=${String(r.perp).padStart(6)} `
  + `dRow=${String(r.dRow).padStart(5)} dScenery=${String(r.dScenery).padStart(5)} roadClear=${String(r.roadClear).padStart(6)} nn=${String(r.nearestCrate ?? 'n/a').padStart(5)} bar=${String(r.nearestBarrel ?? 'n/a').padStart(5)} `
  + `${r.beyond_fence ? '[apron] ' : '[in-block] '}`
  + `${r.flags.length ? '⚠ ' + r.flags.join(',') : 'ok'}`;

console.log(`vineyard block: centre (${frame.vx.toFixed(2)}, ${frame.vz.toFixed(2)}) yaw ${(frame.yaw * 57.2958).toFixed(1)}° `
  + `rows=${K.ROWS} len=${K.ROW_LEN} pitch=${K.ROW_PITCH} off=${K.ROW_OFF} · fence |along|<=${frame.alongMax} |perp|<=${frame.perpMax.toFixed(2)}`);
console.log(`scenery crates (Vineyard.ts, look identical): ${frame.scenery.map((s) => `${s.x.toFixed(1)},${s.z.toFixed(1)}`).join(' | ')}`);
for (const r of rows) console.log('  ' + fmt(r));
const bad = rows.filter((r) => r.flags.length);
console.log(`\n${crates.length} harvest crates · ${crates.length - crates.filter((r) => r.flags.length).length} clean`
  + ` · ${rows.length - crates.length} scenery barrels · ${(rows.length - crates.length) - rows.filter((r) => r.kind === 'barrel' && r.flags.length).length} clean`);
if (bad.length) console.log('DEFECTS: ' + bad.map((r) => `${r.idLabel ?? r.id}[${r.flags.join('+')}]`).join('  '));
// loud in CI: a harvest objective that is hard to read is a defect, not a warning
process.exitCode = crates.length !== 8 || crates.some((r) => r.flags.length) ? 1 : 0;

mkdirSync(OUT, { recursive: true });
writeFileSync(path.join(OUT, 'crate_geometry.json'), JSON.stringify({
  measured_at: new Date().toISOString(), frame: { ...frame, yawDeg: +(frame.yaw * 57.2958).toFixed(2) },
  constants_from_source: K, crates: rows,
  defects: bad.map((r) => ({ id: r.idLabel ?? r.id, flags: r.flags })),
}, null, 2));
console.log(`wrote ${path.relative(ROOT, path.join(OUT, 'crate_geometry.json'))}`);
