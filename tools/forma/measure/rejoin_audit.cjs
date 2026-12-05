#!/usr/bin/env node
'use strict';
/*╲═══════════════════════════════════════════════════════════════════════════════════════╱
 *  L3G — re-grade a recorded result.json's grounding/wall audit OFFLINE.
 *
 *  A run records the raw per-instance `Box3` + `heightAt` samples in `collision_audit`; the join
 *  back to the placement table (x/z/yOff) and the wall-band LABELS are derived from src at run
 *  time. If those readers are improved later, this re-grades the recorded numbers without needing
 *  a browser, a build or a port — the census itself is never touched, only its interpretation.
 *
 *  ⚠ A re-grade joins the run's Box3s to TODAY's table. `join_stale` / `join_drift_m` (computed by
 *  src_introspection.gradeAudit) say when a placement row has moved or been reworded since the run
 *  finished; then the bbox centre, not the table's x/z, is the truth for that artifact.
 *
 *  usage: node tools/forma/measure/rejoin_audit.cjs <result.json> [--write] [--in=src@<sha>]
 *╲═══════════════════════════════════════════════════════════════════════════════════════╯*/

const fs = require('fs');
const path = require('path');
const { readFileSync } = require('fs');
const { execSync } = require('child_process');
const { readPlacementTable, parseWallBands, gradeAudit } = require('./src_introspection.cjs');

const file = process.argv[2];
if (!file || !fs.existsSync(file)) { console.error('usage: rejoin_audit.cjs <result.json> [--write]'); process.exit(2); }
const WRITE = process.argv.includes('--write');
// the run's OWN thresholds, if it recorded them (a PRE-FIX run graded sink at 12 cm; silently
// re-grading it at 30 would make the two baselines incomparable)
const recorded = (j0) => (j0.meta && j0.meta.auditThresholdsCm) ? {
  floatCm: j0.meta.auditThresholdsCm.floatFlag ?? 12, sinkCm: j0.meta.auditThresholdsCm.sinkFlag ?? 30,
    buryCm: j0.meta.auditThresholdsCm.buryFlag ?? 30, slopeSpreadCm: j0.meta.auditThresholdsCm.slopeSpreadFlag ?? 40,
} : { floatCm: 12, sinkCm: 30, buryCm: 30, slopeSpreadCm: 40 };

const j = JSON.parse(fs.readFileSync(file, 'utf8'));
const th = recorded(j);
const table = readPlacementTable();
const walls = parseWallBands();
let srcSha = 'unknown'; try { srcSha = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim(); } catch { /* offline */ }

let flagged = 0;
for (const [tier, T] of Object.entries(j.per_tier || {})) {
  if (!T.collision_audit) continue;
  // stored entries carry the instance name under `tag`; gradeAudit expects `name`
  const raw = T.collision_audit.map((a) => ({
    name: a.tag, bboxMin: a.bboxMin, bboxMax: a.bboxMax, groundUnderFootprint: a.groundUnderFootprint,
    floatCm: a.floatCm, sinkCm: a.sinkCm, groundSpreadCm: a.groundSpreadCm, meshes: a.meshes, triangles: a.triangles,
    footprintMode: a.footprintMode, footprintSize: a.footprintSize, footprintSamples: a.footprintSamples, footprintCorners: a.footprintCorners,
  }));
  // keep anything the recorded run stored that the grader does not model (footprint corners etc.)
  T.collision_audit = gradeAudit(raw, table, walls, th).map((g, i) => ({ ...raw[i], ...g }));
}
j.grounding_and_collision_flags = Object.entries(j.per_tier || {}).flatMap(([tier, t]) =>
  (t.collision_audit || []).filter((a) => a.flags.length)
    .map((a) => ({ tier, url: a.url, tag: a.tag, at: [a.x, a.z], center: a.center, yOff: a.yOff, baseBuriedCm: a.baseBuriedCm, footAirGapCm: a.footAirGapCm, join_stale: a.join_stale, join_drift_m: a.join_drift_m, flags: a.flags })));
flagged = j.grounding_and_collision_flags.length;

j.meta = j.meta || {};
j.meta.auditRegradedOffline = {
  by: 'tools/forma/measure/rejoin_audit.cjs', when: new Date().toISOString(),
  srcReadAt: srcSha, thresholdsCm: th, wallBands: walls.length, placementRows: table ? table.rows.length : 0,
  note: 'renderer.info census, Box3s and heightAt samples are the ORIGINAL recorded values; only the '
      + 'table join (x/z/yOff), wall-band labels and flag grading were recomputed from current src.',
};

const k = (n) => Math.abs(n) >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n);
const staleN = j.grounding_and_collision_flags.filter((f) => f.join_stale).length;
console.log(`${path.basename(file)}  ·  ${table.rows.length} table rows, ${walls.length} wall bands  ·  ${flagged} flagged instances  ·  ${staleN} joined against a since-moved table row (bbox used as truth)`);
const seen = new Set();
for (const f of j.grounding_and_collision_flags) {
  const sig = f.url + JSON.stringify(f.center) + f.flags.join();
  if (seen.has(sig)) continue; seen.add(sig);
  // when the table row has moved since the run, the bbox centre is the only honest position
  const where = f.join_stale ? `placed@(${f.center[0]},${f.center[1]})${f.join_drift_m != null ? ` (row has since moved ${f.join_drift_m} m)` : ' (tag not in current table)'}`
    : `table(${f.at[0]},${f.at[1]})`;
  console.log(`   ${f.url.padEnd(20)} ${String(where).padEnd(46)} yOff=${String(f.yOff).padEnd(5)} ${f.flags.join('  +  ')}`);
}
const floats = j.grounding_and_collision_flags.filter((f) => f.flags.some((x) => x.startsWith('FLOATS')));
const walls2 = j.grounding_and_collision_flags.filter((f) => f.flags.some((x) => x.startsWith('DRIVEN')));
console.log(`   → FLOAT flags: ${floats.length ? [...new Set(floats.map((f) => f.url))].join(', ') : 'NONE'}   wall-band intersections: ${walls2.length ? [...new Set(walls2.map((f) => f.url))].join(', ') : 'NONE'}`);

if (WRITE) { fs.writeFileSync(file, JSON.stringify(j, null, 1)); console.log(`written: ${file}`); }
else console.log('(dry run — pass --write to store)');
