#!/usr/bin/env node
'use strict';
/*╲═══════════════════════════════════════════════════════════════════════════════════════╱
 *  L3G — PRE-FIX vs POST-FIX comparison of two scene_measure.cjs result files.
 *
 *  Answers, in clock-free renderer.info numbers: did the per-material merge pass cut draw calls,
 *  by how much per pose and per asset, and did the pew-row move / waygate sink clear the flags.
 *  Every number is a median of 3 renderer.info reads at a NAMED POSE and TIER — there is no fps
 *  and no frame-time anywhere in this output (container ruling: rates are inadmissible on this
 *  host; they belong to the Daytona perf lanes).
 *
 *  usage: node tools/forma/measure/compare_baselines.cjs <pre.json> <post.json> [--csv]
 *╲═══════════════════════════════════════════════════════════════════════════════════════╯*/

const fs = require('fs');
const [prePath, postPath] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!prePath || !postPath) { console.error('usage: compare_baselines.cjs <pre.json> <post.json> [--csv]'); process.exit(2); }
const PRE = JSON.parse(fs.readFileSync(prePath, 'utf8'));
const POST = JSON.parse(fs.readFileSync(postPath, 'utf8'));

const k = (n) => n == null ? '?' : Math.abs(n) >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n);
const sgn = (n) => (n > 0 ? '+' : '') + n;
const pct = (a, b) => (a == null || b == null || a === 0) ? '?' : `${Math.round(((b - a) / Math.abs(a)) * 100)}%`;

console.log('═'.repeat(104));
console.log('L3G  Forma dressing props — PRE-FIX vs POST-FIX (renderer.info medians, 3 reads × 4 frames per pose)');
console.log(`  PRE : ${PRE.meta && PRE.meta.baselineKind ? PRE.meta.baselineKind.split('—')[0].trim() : '?'}  sha ${PRE.meta && PRE.meta.shaBuiltShort || '?'}  status ${PRE.meta && PRE.meta.status}`);
console.log(`  POST: ${POST.meta && POST.meta.baselineKind ? POST.meta.baselineKind.split('—')[0].trim() : '?'}  sha ${POST.meta && POST.meta.shaBuiltShort || '?'}  status ${POST.meta && POST.meta.status}`);
const host = (j) => { const h = j.meta && j.meta.hostContextNotAMeasurement || {}; return `start ${JSON.stringify((h.atStart || {}).loadavg)} end ${JSON.stringify((h.atEnd || {}).loadavg)}`; };
console.log(`  host load average at sample time (CONTEXT ONLY, never a measurement): PRE ${host(PRE)}`);
console.log(`                                                            POST ${host(POST)}`);
console.log('═'.repeat(104));

const SECTIONS = Object.keys(POST.per_tier || {}).filter((s) => PRE.per_tier && PRE.per_tier[s]);
const csv = process.argv.includes('--csv') ? [] : null;

for (const sec of SECTIONS) {
  const A = PRE.per_tier[sec], B = POST.per_tier[sec];
  const poses = Object.keys(B.per_pose).filter((p) => A.per_pose[p]);
  console.log(`\n── ${sec} ──   draw calls / triangles ADDED by the Forma props, per camera pose`);
  console.log('pose                     PRE calls→  Δcalls      POST calls→  Δcalls      ΔΔcalls    PRE Δtris   POST Δtris   ΔΔtris');
  let sA = 0, sB = 0;
  for (const p of poses) {
    const a = A.per_pose[p], b = B.per_pose[p];
    const dA = a.delta_vs_before.calls, dB = b.delta_vs_before.calls;
    const tA = a.delta_vs_before.triangles, tB = b.delta_vs_before.triangles;
    sA += dA; sB += dB;
    const line = `${p.padEnd(24)} ${String(a.before.calls).padStart(6)}→${String(a.calls).padStart(5)} ${sgn(dA).padStart(7)}   ` +
      `${String(b.before.calls).padStart(6)}→${String(b.calls).padStart(5)} ${sgn(dB).padStart(7)}   ` +
      `${sgn(dB - dA).padStart(9)}   ${sgn(tA).padStart(9)}  ${sgn(tB).padStart(10)}  ${sgn(tB - tA).padStart(9)}`;
    console.log(line);
    if (csv) csv.push([sec, p, a.before.calls, a.calls, dA, b.before.calls, b.calls, dB, dB - dA, tA, tB, tB - tA].join(','));
  }
  const wa = A.totals_added || {}, wb = B.totals_added || {};
  console.log(`   Σ Δcalls ${sA} → ${sB} (${pct(sA, sB)})   ·   worst pose Δcalls +${wa.calls_worst_pose_delta} → +${wb.calls_worst_pose_delta} @ ${wb.calls_worst_pose}`);
  console.log(`   props as placed: objects ${wa.objects} → ${wb.objects}   MESHES (draw units) ${wa.meshes} → ${wb.meshes} (${pct(wa.meshes, wb.meshes)})   prop tris ${k(wa.prop_triangles_as_placed)} → ${k(wb.prop_triangles_as_placed)}`);
}

// ── per-asset merge evidence: meshes per instance is what a merge pass is supposed to collapse
console.log('\n── per-asset draw units (meshes per placed instance) — the merge pass, asset by asset ──');
console.log('.glb                      PRE mesh/inst  POST mesh/inst   Δ      PRE tris/inst  POST tris/inst');
const cost = (t) => new Map(((t.wiring || {}).per_asset_cost || []).map((c) => [c.url, c]));
const urls = [...new Set([...cost(POST.per_tier.full || {}).keys(), ...cost(PRE.per_tier.full || {}).keys()])].sort();
for (const u of urls) {
  const a = cost(PRE.per_tier.full || {}).get(u), b = cost(POST.per_tier.full || {}).get(u);
  const ma = a ? Math.round(a.meshes / a.instances) : null, mb = b ? Math.round(b.meshes / b.instances) : null;
  console.log(`${u.padEnd(25)} ${String(ma).padStart(9)} ${String(mb).padStart(14)} ${sgn((mb ?? 0) - (ma ?? 0)).padStart(7)}   ` +
    `${String(a ? Math.round(a.triangles / a.instances) : '?').padStart(12)} ${String(b ? Math.round(b.triangles / b.instances) : '?').padStart(15)}`);
  if (csv) csv.push(['per_asset', u, ma, mb, (mb ?? 0) - (ma ?? 0), a ? Math.round(a.triangles / a.instances) : null, b ? Math.round(b.triangles / b.instances) : null].join(','));
}

// ── the two visual fixes: does anything still float, or sit in a wall?
const flagsOf = (j) => (j.grounding_and_collision_flags || []).filter((f) => f.tier === 'full')
  .map((f) => ({ url: f.url, at: f.center || f.at, kinds: f.flags.map((x) => x.split(' ')[0] + (x.startsWith('DRIVEN') ? ': ' + x.split(': ')[1] : x.split(' ')[1])) }));
console.log('\n── grounding / wall flags (full tier) ──');
const FA = flagsOf(PRE), FB = flagsOf(POST);
const key = (f) => `${f.url} ${f.kinds.join('|')}`;
const setA = new Set(FA.map(key)), setB = new Set(FB.map(key));
console.log(`   PRE  (${FA.length} flagged): ${FA.length ? FA.map(key).join('; ') : 'clean'}`);
console.log(`   POST (${FB.length} flagged): ${FB.length ? FB.map(key).join('; ') : 'clean'}`);
const cleared = [...setA].filter((x) => !setB.has(x));
const added = [...setB].filter((x) => !setA.has(x));
console.log(`   CLEARED by the fixes: ${cleared.length ? cleared.join('; ') : 'nothing'}`);
console.log(`   NEW in POST        : ${added.length ? added.join('; ') : 'nothing'}`);
const floatsA = FA.filter((f) => f.kinds.some((x) => x.startsWith('FLOATS'))).length;
const floatsB = FB.filter((f) => f.kinds.some((x) => x.startsWith('FLOATS'))).length;
console.log(`   FLOAT flags: PRE ${floatsA} → POST ${floatsB}`);

console.log('\n(All Δ values are clock-free renderer.info differences at the named pose/tier, with');
console.log(' renderScale + far recorded per section in the JSON. No fps / frame time is derived.)');

if (csv) {
  fs.writeFileSync('/tmp/opencode/forma-forge/measure/compare_pre_post.csv',
    'section,pose,pre_before_calls,pre_after_calls,pre_dcalls,post_before_calls,post_after_calls,post_dcalls,delta_of_dcalls,pre_dtris,post_dtris,delta_of_dtris\n' +
    'kind,url,pre_mesh_each,post_mesh_each,delta,pre_tris_each,post_tris_each\n' + csv.join('\n') + '\n');
  console.log('\ncsv: /tmp/opencode/forma-forge/measure/compare_pre_post.csv');
}
