// assemble_2b.cjs — render the four Round-2b Daytona telemetry.json files into deliverable tables.
// Pure formatting; no measurement. Reads <root>/{sweep,overdraw,pacing,sharpness}/telemetry.json.
//   node assemble_2b.cjs [ROOT=/tmp/opencode/fleet2b]
const fs = require('fs');
const path = require('path');
const ROOT = process.argv[2] || '/tmp/opencode/fleet2b';
const rd = (p) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8')); } catch (e) { return { _err: String(e) }; } };
const f = (v, n = 1) => (v == null ? '—' : (typeof v === 'number' ? +v.toFixed(n) : v));

// ---- 1. FLOOR SWEEP ------------------------------------------------------
const sw = rd('sweep/telemetry.json');
let out = `# Round 2b — Daytona SwiftShader performance gate\n\n` +
  `Basis: ${sw.basis || '?'}  ·  gate ≥${sw.gate ? sw.gate.threshold_fps : 10} fps + ≤${sw.gate ? sw.gate.pacing.max_pct : 5}% frames>${sw.gate ? sw.gate.pacing.pct_frames_over_ms : 250}ms\n`;
out += `\n## 1. renderScale floor sweep (wall-clock rAF, 2 samples/pose)\n\n`;
out += `| scale | pose | smp | fps | p50 | p95 | worst | %>250ms | eff Mpx | lastFrameCalls | tris |\n|---|---|---|---|---|---|---|---|---|---|---|\n`;
for (const r of (sw.rows || [])) {
  const m = r.frame_ms || {};
  out += `| ${r.renderScale}${r.native ? ' (native)' : ''} | ${r.pose} | ${r.sample} | ${f(r.fps)} | ${f(m.p50)} | ${f(m.p95)} | ${f(m.worst)} | ${f(r.pctFramesOver250)} | ${r.effectiveMpx} | ${r.lastFrameCalls} | ${r.lastFrameTris} |\n`;
}
out += `\nPer-floor worst (min fps across poses/samples) — the per-floor gate number:\n\n`;
out += `| floor scale | eff Mpx | worst fps | max p95 | max %>250ms | ≥10fps? | pacing≤5%? |\n|---|---|---|---|---|---|---|\n`;
const mpxOf = (s) => +((1280 * s) * (720 * s) / 1e6).toFixed(3);
for (const [k, b] of Object.entries(sw.floors || {})) {
  out += `| ${k}${k === '1' ? ' (native)' : ''} | ${mpxOf(parseFloat(k))} | ${f(b.worst_fps)} | ${f(b.max_p95)} | ${f(b.max_pctOver250)} | ${b.worst_fps >= 10 ? 'YES' : 'no'} | ${b.max_pctOver250 != null && b.max_pctOver250 <= 5 ? 'YES' : (b.max_pctOver250 == null ? '?' : 'no')} |\n`;
}
out += `\nnative row (publish unsoftened): ${JSON.stringify(sw.native_row)}\n`;
out += `best floor: ${JSON.stringify(sw.best_floor)}\nadaptive baseline: ${JSON.stringify(sw.adaptive_baseline)}\n`;

// ---- 2. OVERDRAW ---------------------------------------------------------
const ov = rd('overdraw/telemetry.json');
out += `\n## 2. Overdraw at MATCHED Mpx (${ov.scale} scale = ${ov.matched_mpx} Mpx)\n\n`;
out += `| pose | fps | lastFrameCalls | lastFrameTris | coverage(layers/px) | covMesh | covInst | culled | instTotal |\n|---|---|---|---|---|---|---|---|---|\n`;
for (const [k, v] of Object.entries(ov.poses || {})) {
  const c = v.coverage || {};
  out += `| ${k} | ${f(v.fps)} | ${v.calls} | ${v.tris} | ${c.coverageTotal} | ${c.coverageMeshes} | ${c.coverageInstanced} | ${c.culled} | ${c.instTotal} |\n`;
}
out += `\nprops A/B (deliverable 5): ${JSON.stringify(ov.props_ab)}\n\n${ov.interpretation_note || ''}\n`;

// ---- 3. PACING -----------------------------------------------------------
const pa = rd('pacing/telemetry.json');
out += `\n## 3. Pacing / hitch attribution (frame-0 series, wall rAF)\n\n`;
out += `thresholds: stall>${pa.thresholds ? pa.thresholds.stall_ms : 250}ms, boot<=${pa.thresholds ? pa.thresholds.boot_ms : 6000}ms, settle-link±${pa.thresholds ? pa.thresholds.settle_link_ms : 250}ms\n\n`;
out += `| mode | p50 | p95 | worst (ms @frame, class) | stalls BOOT/SETTLE/STEADY | steady>250ms % | tier events |\n|---|---|---|---|---|---|---|\n`;
for (const [k, v] of Object.entries(pa.modes || {})) {
  const a = v.analyze || {}; const w = a.worst || {};
  out += `| ${k} | ${f(a.p50)} | ${f(a.p95)} | ${f(w.d)} @#${w.index} ${w.class || '?'} | ${a.stallsByClass ? `${a.stallsByClass.BOOT}/${a.stallsByClass.SETTLE}/${a.stallsByClass.STEADY}` : '?'} | ${f(a.steady ? a.steady.pctOver : null)} | ${(a.tierTimeline || []).length} |\n`;
}
out += `\nadaptive tier timeline: ${JSON.stringify(((pa.modes || {}).adaptive || {}).analyze ? ((pa.modes || {}).adaptive || {}).analyze.tierTimeline : null)}\n`;
out += `adaptive top-worst frames: ${JSON.stringify(((pa.modes || {}).adaptive || {}).analyze ? ((pa.modes || {}).adaptive || {}).analyze.topWorst : null)}\n`;

// ---- 4. SHARPNESS --------------------------------------------------------
const sh = rd('sharpness/telemetry.json');
out += `\n## 4. Sharpness pair (full-res captures, scales ${(sh.scales || []).join('/')})\n\n`;
out += (sh.shots || []).map((s) => `- ${s.scale} (${s.bufW}x${s.bufH}) ${s.pose}: ${s.file}`).join('\n') + '\n';

console.log(out);
