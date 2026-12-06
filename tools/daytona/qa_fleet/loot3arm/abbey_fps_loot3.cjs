// abbey_fps_loot3.cjs — Round-3 Abbey FPS protocol + loot3arm's TWO additions.
// ---------------------------------------------------------------------------
// Lane: qa-review-daytona-fleet / fps-loot3arm (task_8cfbdb41cd1e).
//
// WHY THIS IS A COPY AND NOT AN EDIT:
//   The shared `../abbey_fps/abbey_fps.cjs` is owned by the fleet-abbey-fps
//   sub-lane; the lane README rule is that children REQUEST changes by mail,
//   they do not edit the shared pieces. This wave needs two things that file
//   does not provide, and they are specific to a three-arm attribution run:
//     (1) a /proc/loadavg PAIR per row, captured INSIDE the sandbox at row
//         start and row end — the Director asked for the per-arm loadavg to be
//         stamped into the row so a Daytona number can be read against the
//         box's own contention, the exact thing that poisoned the loot lane's
//         LOCAL SwiftShader rows; and
//     (2) ONE gated quarter-pixel phase (arm D) to calibrate how much of any
//         B-vs-A gap is pixel-bound, using the instrument-proven mechanism.
//   So the protocol (pose, rAF-delta capture, p50/p95/%>250ms pacing, tier
//   provenance, census, native override, adaptive gate) is copied VERBATIM
//   from abbey_fps.cjs and stays byte-identical in its MEASUREMENT path; the
//   only deltas are marked `[loot3arm]` and are additive: a file read and one
//   gated phase. For A/B/C the fps figure is produced by the identical code as
//   the 54-row table, so those rows are comparable to it and to each other.
//
// Phases (all at CSS 1280x720, all idle samples at the Abbey plaza pose):
//   locked_full  ?tier=full  — governor FROZEN; cost-attribution row at fixed
//                              0.92 Mpix (the pixel budget the mine's four
//                              PointLights and +1.7k walkability tris must pay).
//   adaptive     no ?tier     — live governor; GATE ROW (>=10 fps AND <=5% >250ms).
//   native_full  ?tier=full + renderer.setPixelRatio(1)+setSize — unsoftened 0.92.
//   quarter      [AB_QUARTER=1] ?tier=minimal&scale=0.2 — governor frozen, backing
//                              store forced to 256x144 = ~0.04 Mpix (the D arm;
//                              single row, never blended into any build's score).
//
// Contract (fleet rule): node abbey_fps_loot3.cjs <URL> <OUT_DIR> -> ONE JSON
// line + telemetry.json (flushed after every phase so a truncated run keeps data).
// URL already carries ?nosave=1 from the runner; phase params are appended.
// Tunables (env): AB_IDLE=18  AB_ADAPT_WIN=35  AB_SETTLE_MS=110000
//                 AB_READY_MS=60000  AB_WARMUP=2200  AB_QUARTER=0|1
// ---------------------------------------------------------------------------
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = (() => {
  for (const m of ['playwright-core', '/app/node_modules/playwright-core', '/usr/local/lib/node_modules/playwright-core']) {
    try { return require(m); } catch (e) { /* next */ }
  }
  throw new Error('playwright-core not resolvable');
})();

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });
const W = 1280, H = 720;
const IDLE_S = parseFloat(process.env.AB_IDLE || '18') || 18;
const ADAPT_WIN = parseInt(process.env.AB_ADAPT_WIN || '35', 10) || 35;
const SETTLE_MS = parseInt(process.env.AB_SETTLE_MS || '110000', 10) || 110000;
const READY_MS = parseInt(process.env.AB_READY_MS || '60000', 10) || 60000;
const WARMUP = parseInt(process.env.AB_WARMUP || '2200', 10) || 2200;
const WANT_QUARTER = /^(1|true|yes)$/i.test(process.env.AB_QUARTER || '');
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const withQuery = (base, qs) => (qs ? base + (base.includes('?') ? '&' : '?') + qs : base);

// ── [loot3arm] loadavg: read the sandbox's OWN contention, no page involved ──
// /proc/loadavg "0.52 0.48 0.41 1/389 12345" — 1/5/15-min means + run/total +
// last pid. This is the box's load, not the game's; the Director wants it per
// row because the ONLY difference between a number about the game and a number
// about the box is whether the box was quiet while the row ran.
function LOADAVG() {
  try {
    const raw = fs.readFileSync('/proc/loadavg', 'utf8').trim();
    const p = raw.split(/\s+/);
    return { raw, load1: parseFloat(p[0]), load5: parseFloat(p[1]), load15: parseFloat(p[2]),
             run_total: p[3] || null };
  } catch (e) { return { raw: null, error: String(e).slice(0, 80) }; }
}
const LOAD_START = LOADAVG();   // [loot3arm] row-start capture

// ── page-side primitives (patterns verbatim from perf_locked.cjs) ──────────
const RAF = () => {
  window.__plF = 0; window.__plD = [];
  const raf = window.requestAnimationFrame.bind(window);
  let prev = 0;
  window.requestAnimationFrame = (cb) => raf((t) => {
    if (prev) { window.__plD.push(t - prev); if (window.__plD.length > 6000) window.__plD.shift(); }
    prev = t; window.__plF++; cb(t);
  });
};
const QPROBE = () => {
  const g = window.__game, d = window.__WOW_DEBUG__;
  let st = null; try { st = d && typeof d.state === 'function' ? d.state() : null; } catch (e) { /* */ }
  const runtimeQ = g && g.quality ? g.quality : null;
  const c = document.querySelector('#game');
  const derived = c && window.innerWidth ? Math.round((c.width / window.innerWidth) * 100) / 100 : null;
  const m = c ? /(\d+)x(\d+)/.exec(c.width + 'x' + c.height) : null;
  return {
    tier: runtimeQ ? runtimeQ.tier : null,
    governor_fps: runtimeQ ? runtimeQ.fps : null,
    render_scale: derived,
    render_scale_declared: g ? (g.renderScale != null ? g.renderScale : null) : null,
    tier_lock: g ? (g.tierLock != null ? g.tierLock : null) : null,
    phase: st ? st.phase : null,
    build_version: (window.__northshire && window.__northshire.version) || null,
    css_px: c ? `${window.innerWidth}x${window.innerHeight}` : null,
    canvas_px: c ? `${c.width}x${c.height}` : null,
    effective_mpix: m ? Math.round((+m[1] * +m[2]) / 1e6 * 100) / 100 : null,
  };
};
const CENSUS = () => {
  try {
    const c = window.__PERF_CENSUS__;
    if (!c) return { present: false, why: 'no __PERF_CENSUS__ at this SHA' };
    const raw = typeof c === 'function' ? c() : c;
    const rows = (raw && raw.SCENE_TOTAL && raw.SCENE_TOTAL.byTopLevel) || [];
    const dressRe = /dress|prop|landmark|forma|tree|grass|veget/i;
    const top = rows.slice(0, 10).map((r) => ({ child: r.child, draws: r.draws, tris_k: Math.round(r.tris / 100) / 10 }));
    const dressing = rows.filter((r) => dressRe.test(r.child))
      .reduce((a, r) => ({ draws: a.draws + r.draws, tris_k: a.tris_k + Math.round(r.tris / 100) / 10 }), { draws: 0, tris_k: 0 });
    return {
      present: true,
      scene_total: { draws: raw.SCENE_TOTAL.draws, tris_k: Math.round(raw.SCENE_TOTAL.tris / 100) / 10 },
      last_frame_calls: raw.lastFrameCalls, last_frame_tris_k: raw.lastFrameTris != null ? Math.round(raw.lastFrameTris / 100) / 10 : null,
      top_rows: top, dressing_rows_combined: dressing,
    };
  } catch (e) { return { present: false, why: 'census threw: ' + String(e).slice(0, 120) }; }
};

function pacing(all) {
  if (!Array.isArray(all) || all.length < 10) return null;   // UNMEASURED, never a silent pass
  const s = all.slice().sort((x, y) => x - y);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))];
  const over250 = all.filter((x) => x > 250).length;
  return {
    frames_in_window: all.length, p50_ms: Math.round(q(0.5)), p95_ms: Math.round(q(0.95)),
    worst_ms: Math.round(s[s.length - 1]), over_250ms: over250,
    pct_frames_over_250ms: Math.round((over250 / all.length) * 1000) / 10,
    pacing_ok: (over250 / all.length) <= 0.05,
  };
}

// ── driver ──────────────────────────────────────────────────────────────────
let __browser = null;
const t0 = Date.now();
const results = {};
const flush = () => fs.writeFileSync(path.join(OUT, 'telemetry.json'),
  JSON.stringify({ scenario: 'abbey_fps_loot3', partial: true, loadavg_start: LOAD_START,
    phases: results, url: URL_, clock_utc: new Date().toISOString(), duration_s: r1((Date.now() - t0) / 1000) }, null, 2));

async function measure(page, seconds) {
  const a = await page.evaluate(() => ({ f: window.__plF, t: performance.now(), d: (window.__plD || []).length }));
  await page.waitForTimeout(Math.round(seconds * 1000));
  const b = await page.evaluate(() => ({ f: window.__plF, t: performance.now(), d: (window.__plD || []).length }));
  const dt = (b.t - a.t) / 1000, frames = b.f - a.f;
  let deltas = [];
  try { deltas = await page.evaluate(([from, to]) => (window.__plD || []).slice(from, to), [a.d, b.d]); } catch (e) { /* pacing=null */ }
  return { seconds: r1(dt), frames, fps: r1(dt > 0 ? frames / dt : 0), pacing: pacing(deltas) };
}

async function openPhase(query) {
  const ctx = await __browser.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(RAF);
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  const url = withQuery(URL_, query);
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(WARMUP);
  try { const btn = await page.$('#boot-card .boot-go'); if (btn) await btn.click({ timeout: 4000 }); else await page.mouse.click(640, 360); }
  catch (e) { await page.mouse.click(640, 360).catch(() => { /* */ }); }
  let q = null; const tReady = Date.now();
  while (Date.now() - tReady < READY_MS) {
    q = await page.evaluate(QPROBE).catch(() => null);
    if (q && q.phase === 'play') break;
    await page.waitForTimeout(400);
  }
  if (!q || q.phase !== 'play') {
    await ctx.close().catch(() => { /* */ });
    return { failed: 'never reached phase:play within ' + READY_MS + ' ms', url, errors };
  }
  await page.evaluate(() => { try { window.__WOW_DEBUG__.teleport(0, 22); } catch (e) { /* */ } try { window.__WOW_DEBUG__.aimAt(0, -2); } catch (e) { /* */ } }).catch(() => { /* */ });
  await page.waitForTimeout(2200);
  return { ctx, page, errors, url, boot: q };
}

async function phaseLocked(name, query, shot) {
  let run = null;
  try {
    run = await openPhase(query);
    if (run.failed) return run;
    const atBoot = await run.page.evaluate(QPROBE);
    await run.page.screenshot({ path: path.join(OUT, shot), type: 'jpeg', quality: 88 });
    const load = LOADAVG();                                   // [loot3arm] per-phase snapshot
    const m = await measure(run.page, IDLE_S);
    const after = await run.page.evaluate(QPROBE).catch(() => null);
    const census = await run.page.evaluate(CENSUS).catch(() => null);
    return {
      url: run.url, tier_requested: 'full', loadavg_at_measure: load,   // [loot3arm]
      tier_at_boot: atBoot ? atBoot.tier : null, tier_after: after ? after.tier : null,
      tier_stayed_locked: !!(atBoot && after && atBoot.tier === 'full' && after.tier === 'full'),
      tier_lock_flag: atBoot ? atBoot.tier_lock : null,
      render_scale: atBoot ? atBoot.render_scale : null,
      render_scale_declared: atBoot ? atBoot.render_scale_declared : null,
      canvas_px: atBoot ? atBoot.canvas_px : null, effective_mpix: atBoot ? atBoot.effective_mpix : null,
      build_version: atBoot ? atBoot.build_version : null,
      fps: m.fps, frames: m.frames, p50_ms: m.pacing ? m.pacing.p50_ms : null,
      p95_ms: m.pacing ? m.pacing.p95_ms : null, worst_ms: m.pacing ? m.pacing.worst_ms : null,
      pct_frames_over_250ms: m.pacing ? m.pacing.pct_frames_over_250ms : 'UNMEASURED',
      pacing: m.pacing, census, errors: run.errors,
    };
  } finally { if (run && run.ctx) await run.ctx.close().catch(() => { /* */ }); }
}

async function phaseAdaptive() {
  let run = null;
  try {
    run = await openPhase(null);              // NO ?tier — the governor is live
    if (run.failed) return run;
    const timeline = [];
    let stable = 0, last = null, settleWall = null;
    const tS = Date.now();
    while (Date.now() - tS < SETTLE_MS) {
      const q = await run.page.evaluate(QPROBE).catch(() => null);
      const tier = q ? q.tier : null;
      if (tier !== last) { stable = 0; last = tier; } else { stable++; }
      timeline.push({ at_s: r1((Date.now() - tS) / 1000), tier, scale: q ? q.render_scale : null, gov_fps: q ? q.governor_fps : null });
      if (stable >= 3 && tier != null) { settleWall = r1((Date.now() - tS) / 1000); break; }
      await run.page.waitForTimeout(1500);
    }
    const atSettle = await run.page.evaluate(QPROBE);
    await run.page.screenshot({ path: path.join(OUT, 'abbey_adaptive.jpg'), type: 'jpeg', quality: 88 });
    const load = LOADAVG();                                   // [loot3arm] per-phase snapshot
    const m = await measure(run.page, ADAPT_WIN);
    const after = await run.page.evaluate(QPROBE).catch(() => null);
    const census = await run.page.evaluate(CENSUS).catch(() => null);
    const fpsAfter = m.fps, pct = m.pacing ? m.pacing.pct_frames_over_250ms : null;
    return {
      url: run.url, loadavg_at_measure: load,                 // [loot3arm]
      settled_tier: atSettle ? atSettle.tier : null, tier_after_sample: after ? after.tier : null,
      settle_wall_s: settleWall, tier_timeline: timeline.slice(-30),
      governor_lock_leak: atSettle && atSettle.tier_lock ? 'tierLock=' + JSON.stringify(atSettle.tier_lock) + ' on an UNLOCKED run' : null,
      render_scale: after ? after.render_scale : (atSettle ? atSettle.render_scale : null),
      render_scale_declared: after ? after.render_scale_declared : null,
      canvas_px: after ? after.canvas_px : null, effective_mpix: after ? after.effective_mpix : null,
      fps: fpsAfter, frames: m.frames, p50_ms: m.pacing ? m.pacing.p50_ms : null,
      p95_ms: m.pacing ? m.pacing.p95_ms : null, worst_ms: m.pacing ? m.pacing.worst_ms : null,
      pct_frames_over_250ms: pct == null ? 'UNMEASURED' : pct,
      pacing: m.pacing, census, errors: run.errors,
      gate: {
        basis: 'CSS 1280x720, live governor, idle at Abbey plaza pose (0,22)->(0,-2)',
        fps_bar: 10, measured_fps: fpsAfter, fps_ok: fpsAfter != null ? fpsAfter >= 10 : 'UNMEASURED',
        pct_over_250ms_bar: 5, measured_pct: pct == null ? 'UNMEASURABLE' : pct,
        pct_ok: m.pacing ? m.pacing.pacing_ok : 'UNMEASURED',
        pass: !!(fpsAfter != null && m.pacing && fpsAfter >= 10 && m.pacing.pacing_ok),
      },
    };
  } finally { if (run && run.ctx) await run.ctx.close().catch(() => { /* */ }); }
}

async function phaseNative() {
  let run = null;
  try {
    run = await openPhase('tier=full');
    if (run.failed) return run;
    await run.page.evaluate(() => {
      try { const g = window.__game; g.renderer.setPixelRatio(1); g.renderer.setSize(window.innerWidth, window.innerHeight, false); } catch (e) { /* */ }
    });
    await run.page.waitForTimeout(1500);
    const probe = await run.page.evaluate(QPROBE);
    await run.page.screenshot({ path: path.join(OUT, 'abbey_native.jpg'), type: 'jpeg', quality: 88 });
    const load = LOADAVG();                                   // [loot3arm]
    const m = await measure(run.page, IDLE_S);
    const after = await run.page.evaluate(QPROBE).catch(() => null);
    const census = await run.page.evaluate(CENSUS).catch(() => null);
    const native_expected = Math.round((W * H) / 1e6 * 100) / 100;
    return {
      url: run.url + ' & setPixelRatio(1)+setSize (forced native)', loadavg_at_measure: load,   // [loot3arm]
      tier: probe ? probe.tier : null, tier_stayed_locked: !!(probe && after && probe.tier === 'full' && after.tier === 'full'),
      render_scale: probe ? probe.render_scale : null, canvas_px: probe ? probe.canvas_px : null,
      effective_mpix: probe ? probe.effective_mpix : null, native_expected_mpix: native_expected,
      native_scale_held: !!(probe && probe.render_scale === 1 && probe.effective_mpix >= native_expected - 0.06),
      fps: m.fps, frames: m.frames, p50_ms: m.pacing ? m.pacing.p50_ms : null,
      p95_ms: m.pacing ? m.pacing.p95_ms : null, worst_ms: m.pacing ? m.pacing.worst_ms : null,
      pct_frames_over_250ms: m.pacing ? m.pacing.pct_frames_over_250ms : 'UNMEASURED',
      pacing: m.pacing, census, errors: run.errors,
    };
  } finally { if (run && run.ctx) await run.ctx.close().catch(() => { /* */ }); }
}

// [loot3arm] phaseQuarter — THE D ARM. Single gated row, never blended.
// Uses the fps-instrument-proven mechanism (three_clocks.cjs minimal_quarter):
// ?tier=minimal pins dressing/far-plane, ?scale=0.2 forces the backing store to
// renderScale 0.2 (256x144 = ~0.04 Mpix) AND freezes the governor (Game.ts:174-
// 179). With pixels driven to ~4% of the native fill, the residual frame cost is
// geometry + light-loop setup + the ~90 ms SwiftShader fixed floor — so D-vs-the-
// locked rows tells us how much of a B-vs-A gap was raster (pixel-bound, not the
// mine's fault) vs fixed scene cost. Verified at 0.04 Mpix + tier=minimal or the
// phase files itself as UNMEASURABLE rather than publish a mis-scaled pixel arm.
async function phaseQuarter() {
  let run = null;
  try {
    run = await openPhase('tier=minimal&scale=0.2');
    if (run.failed) return run;
    await run.page.waitForTimeout(1500);   // let the forced buffer settle
    const probe = await run.page.evaluate(QPROBE);
    await run.page.screenshot({ path: path.join(OUT, 'abbey_quarter.jpg'), type: 'jpeg', quality: 88 });
    const load = LOADAVG();
    const m = await measure(run.page, IDLE_S);
    const after = await run.page.evaluate(QPROBE).catch(() => null);
    const census = await run.page.evaluate(CENSUS).catch(() => null);
    const mpix_ok = probe && probe.effective_mpix != null && Math.abs(probe.effective_mpix - 0.04) <= 0.01;
    const tier_ok = !!(probe && probe.tier === 'minimal' && after && after.tier === 'minimal');
    return {
      url: run.url, arm: 'D (quarter-pixel sensitivity)', loadavg_at_measure: load,
      tier: probe ? probe.tier : null, tier_stayed_minimal: tier_ok,
      render_scale: probe ? probe.render_scale : null, canvas_px: probe ? probe.canvas_px : null,
      effective_mpix: probe ? probe.effective_mpix : null, target_mpix: 0.04,
      quarter_scale_held: mpix_ok && tier_ok,
      fps: m.fps, frames: m.frames, p50_ms: m.pacing ? m.pacing.p50_ms : null,
      p95_ms: m.pacing ? m.pacing.p95_ms : null, worst_ms: m.pacing ? m.pacing.worst_ms : null,
      pct_frames_over_250ms: m.pacing ? m.pacing.pct_frames_over_250ms : 'UNMEASURED',
      pacing: m.pacing, census, errors: run.errors,
      calibration_note: 'quarter-pixel arm: at ~0.04 Mpix pixel cost collapses; the residual is fixed scene cost (geo + light-loop setup + ~90 ms SwiftShader floor). Never blended into any build score.',
    };
  } finally { if (run && run.ctx) await run.ctx.close().catch(() => { /* */ }); }
}

(async () => {
  __browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  results.locked_full = await phaseLocked('locked_full', 'tier=full', 'abbey_locked_full.jpg'); flush();
  results.adaptive = await phaseAdaptive(); flush();
  results.native_full = await phaseNative(); flush();
  if (WANT_QUARTER) { results.quarter = await phaseQuarter(); flush(); }   // [loot3arm] D arm

  const gates = (results.adaptive && results.adaptive.gate) || null;
  const phaseOk = (p) => p && !p.failed && p.frames > 5 && p.pacing;
  const summary = {
    scenario: 'abbey_fps_loot3',
    ok: !!(phaseOk(results.locked_full) && gates && gates.measured_fps !== 'UNMEASURABLE' && phaseOk(results.native_full)),
    protocol: 'Round-3 Abbey FPS (abbey_fps-identical) + loot3arm loadavg pair + gated quarter-pixel D arm',
    basis: `CSS ${W}x${H}, Daytona SwiftShader sandbox, one context per phase, idle sample ${IDLE_S}s (${ADAPT_WIN}s adaptive)`,
    pose: 'teleport(0,22) aimAt(0,-2) — abbey_plaza hero view (perf_locked/abbey_fps-identical)',
    url: URL_, clock_utc: new Date().toISOString(),
    loadavg_start: LOAD_START, loadavg_end: LOADAVG(),       // [loot3arm] the required pair
    adaptive_gate: gates,
    phases: results, duration_s: r1((Date.now() - t0) / 1000),
  };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
  process.exitCode = summary.ok ? 0 : 1;
})().catch((e) => {
  const msg = { scenario: 'abbey_fps_loot3', ok: false, error: String((e && e.stack) || e),
    loadavg_start: LOAD_START, loadavg_end: LOADAVG() };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch (e2) { /* */ }
  console.log(JSON.stringify(msg));
  process.exitCode = 1;
}).finally(async () => { if (__browser) { try { await __browser.close(); } catch (e) { /* */ } } });
