#!/usr/bin/env node
// fps_local.cjs — genuine LOCAL SwiftShader FPS bench for the Northshire game.
// ---------------------------------------------------------------------------
// Mirrors tools/daytona/scenarios/fps_bench.cjs's honest measurement (rAF wrapped
// in an init script, fps from UNCLAMPED frame deltas, p50/p95/worst from raw
// timestamps) but drives SIX named scenes purely through
// window.__WOW_DEBUG__.teleport(x,z) and samples each for a fixed window.
//
// Conditions per scene (comma list via env CONDITIONS):
//   default : the URL as handed  → the live auto-quality governor (a real player)
//   perf    : + ?perf=1          → shipped "low" perf mode
//   high    : + ?tier=full&lock  → frozen HIGH tier (raw scene cost + art A/B)
//   minimal : + ?tier=minimal    → frozen minimal tier
//
// Reports p50/p95/worst frame ms, average fps, fps/Mpix, the renderer.info cost
// census (draw calls, triangles, geometries, textures, programs), one screenshot
// per scene, and proves the teleport actually moved the avatar.
//
// Usage:
//   node fps_local.cjs [URL] [OUT_DIR]
// Env:
//   FPS_SECONDS  window seconds per scene   (default 20)
//   CONDITIONS   default,perf,high,minimal  (default "default,perf,high")
//   SCENES       comma list of scene names  (default all 6)
//   CENSUS       1 to include scene-graph census (default 1)
// ---------------------------------------------------------------------------
const fs = require('fs');
const path = require('path');
const { launch, SCENES, withQuery, sampleScene, VP } = require('./lib.cjs');

const URL_ = process.argv[2] || 'http://127.0.0.1:4380/';
const OUT = process.argv[3] || '/tmp/opencode/perf-render/bench';
fs.mkdirSync(OUT, { recursive: true });

const SEC = parseFloat(process.env.FPS_SECONDS || '20') || 20;
const COND = (process.env.CONDITIONS || 'default,perf,high').split(',').map((s) => s.trim()).filter(Boolean);
const ONLY = (process.env.SCENES || '').split(',').map((s) => s.trim()).filter(Boolean);
const CENSUS = process.env.CENSUS !== '0';
const GATE = parseFloat(process.env.FPS_GATE || '10') || 10;

function condUrl(base, cond) {
  if (cond === 'perf') return withQuery(base, 'perf', '1');
  if (cond === 'high') return withQuery(withQuery(base, 'tier', 'full'), 'lock', '1');
  if (cond === 'low') return withQuery(withQuery(base, 'tier', 'low'), 'lock', '1');
  if (cond === 'minimal') return withQuery(withQuery(base, 'tier', 'minimal'), 'lock', '1');
  return base; // default
}

(async () => {
  const t0 = Date.now();
  const scenes = ONLY.length ? SCENES.filter((s) => ONLY.includes(s.name)) : SCENES;
  const browser = await launch();
  const gpu = await browser.newContext({ viewport: { width: VP.width, height: VP.height } })
    .then(async (ctx) => { const p = await ctx.newPage(); await p.setContent('<canvas id=c></canvas>'); const r = await p.evaluate(() => { const gl = document.getElementById('c').getContext('webgl2'); const d = gl && gl.getExtension('WEBGL_debug_renderer_info'); return { webgl: !!gl, renderer: d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : null }; }); await ctx.close(); return r; });

  const results = {};
  const flush = () => {
    const flat = Object.values(results);
    const partial = {
      bench: 'fps_local', partial: true, url: URL_, fps_seconds: SEC, viewport: `${VP.width}x${VP.height}`,
      gpu, n: flat.length, results, duration_s: Math.round((Date.now() - t0) / 10) / 100,
    };
    fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(partial, null, 2));
  };

  for (const scene of scenes) {
    for (const cond of COND) {
      const tag = cond;
      const url = condUrl(URL_, cond);
      const res = await sampleScene(browser, url, scene, { tag, sec: SEC, outDir: OUT, census: CENSUS });
      results[`${scene.name}/${cond}`] = res;
      process.stdout.write(`  ${scene.name.padEnd(18)} ${cond.padEnd(8)} p50=${String(res.frame_ms.p50).padStart(6)}ms  fps=${String(res.fps).padStart(5)}  calls=${res.renderer_info ? res.renderer_info.calls : '?'}  tier=${res.tier_at_sample ? res.tier_at_sample.tier : '?'}  reached=${res.position_reached}(${res.reached_target_m}m)  fps/Mpix=${res.fps_per_mpix}\n`);
      flush();
    }
  }
  await browser.close();

  // Roll-up per condition + overall gate verdict.
  const byCond = {};
  for (const cond of COND) {
    const rows = scenes.map((s) => results[`${s.name}/${cond}`]).filter(Boolean);
    if (!rows.length) continue;
    byCond[cond] = {
      min_fps: Math.min(...rows.map((r) => r.fps)),
      mean_fps: Math.round(rows.reduce((a, r) => a + r.fps, 0) / rows.length * 10) / 10,
      worst_ms: Math.max(...rows.map((r) => r.frame_ms.worst || 0)),
      gate_pass: rows.every((r) => r.fps >= GATE),
      positions_reached: rows.every((r) => r.position_reached),
      errors: rows.flatMap((r) => r.errors),
    };
  }
  const flat = Object.values(results);
  const worst = flat.length ? Math.min(...flat.map((r) => r.fps)) : 0;
  const span = (() => { const pts = scenes.map((s) => [s.x, s.z]); let m = 0; for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) m = Math.max(m, Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1])); return Math.round(m); })();
  const summary = {
    bench: 'fps_local', ok: flat.length > 0 && flat.every((r) => r.frames > 10 && r.position_reached),
    url: URL_, fps_seconds: SEC, viewport: `${VP.width}x${VP.height}`, gpu,
    position_driving: { all_positions_reached: flat.every((r) => r.position_reached), scene_span_m: span },
    merge_gate: { threshold_fps: GATE, worst_sample_fps: worst, pass: worst >= GATE },
    by_condition: byCond, results,
    duration_s: Math.round((Date.now() - t0) / 100) / 10,
  };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  console.log('\n=== ' + (OUT) + ' ===');
  console.log(JSON.stringify({ merge_gate: summary.merge_gate, by_condition: byCond }, null, 2));
  process.exit(summary.ok ? 0 : 1);
})().catch((e) => {
  const msg = { bench: 'fps_local', ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch { /* ignore */ }
  console.error(msg.error);
  process.exit(1);
});
