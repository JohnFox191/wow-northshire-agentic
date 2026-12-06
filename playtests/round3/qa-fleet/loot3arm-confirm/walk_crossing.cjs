// walk_crossing.cjs — WALK-CROSSING row for the mine lantern footprint gate. (v2)
// ---------------------------------------------------------------------------
// Lane: qa-review-daytona-fleet / loot3arm-confirm (task_508b16ade564), Director
// amendment msg_4c137c0d5a17 (B2): "Idle-at-pose cannot see the 34 m boundary
// crossing; the gate trades steady cost for a ONE-TIME recompile at the boundary."
//
// WHAT THIS IS NOT: a pose-protocol row. This is ONE WALKING row with no
// fixed-pose claims (rule 11: a trajectory verdict walks with HELD KEYS — the
// crossing event is the evidence; teleport places the START only). Rule 18: the
// sampler carries position AND camYaw with every sample.
//
// v1 (qa3-l2gate-W1) walked a straight line toward the portal and STALLED at
// (4.0,-11.2); v2 (qa3-l2gate-W1b) followed the mineN road spline and stalled at
// (-1.6,-11.9) after 4 steer-nudges — the same terrain barrier, twice, ~z≈-12.
// Consistent obstacle = the route is not walkable there (rule 19 says stop
// hammering), so v3 crosses the boundary in the segment the LANE ITSELF proved
// walkable (tools/r3mine_walk.cjs starts at (8,-84) and walks the portal route):
// the walker is POSED at (8,-72), ~39 m from the anchor — OUTSIDE the r=34.4
// footprint — and every boundary crossing after that is WALKED with held keys.
// Approach posed, crossing walked; disclosed here and in the telemetry header.
// Rule 11 shape: the gate decision is a pure per-frame distance test (gateLights
// reads hero position); nothing en route (no aggro line, no zone trigger) is
// part of THIS row's evidence. Stalls trigger steer-nudges before a named
// blocker (rule 15).
//
// The gate flip (visible mine lanterns 0<->4) IS the boundary event; flips are
// LABELED by phase: 'boot-settle' (the world's first gated update after load —
// v1 measured THAT hitch at 2233 ms, a real recompile datum), 'leg_in', 'leg_out'.
// Frame cost before/around/after each flip, sustained inside-vs-outside with the
// flip windows +-3 s excluded. Telemetry flushes after EVERY segment (rule 16).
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
const READY_MS = parseInt(process.env.AB_READY_MS || '60000', 10) || 60000;
const WARMUP = parseInt(process.env.AB_WARMUP || '2200', 10) || 2200;
const EXPECT_BUNDLE = process.env.AB_EXPECT_BUNDLE || null;
const EXPECT_BUILD = process.env.AB_EXPECT_BUILD || null;
const LEG_TIMEOUT_S = parseFloat(process.env.WK_LEG_TIMEOUT || '300');
// Gate as shipped by bc9ce56 (v1 READ IT BACK LIVE: {x:8, z:-110.6, r:34.4, lights:4}).
const ANCHOR = { x: 8, z: -110.6 };
const RADIUS = 34.4;
// Held-key route (v3): the lane-proven walkable yard segment. IN crosses the
// boundary circle (~z=-76 at x=8) on the way to the portal; OUT walks back past
// radius+8. Approach is POSED (disclosed); crossings are WALKED.
const LEG_IN = [[8, -72], [8, -80], [8, -88]];
const LEG_OUT = [[8, -72], [8, -60]];   // walk out until dist > RADIUS+8
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const withQuery = (b, qs) => (qs ? b + (b.includes('?') ? '&' : '?') + qs : b);

function LOADAVG() {
  try {
    const p = fs.readFileSync('/proc/loadavg', 'utf8').trim().split(/\s+/);
    return { load1: parseFloat(p[0]), load5: parseFloat(p[1]), load15: parseFloat(p[2]) };
  } catch (e) { return {}; }
}
const LOAD_START = LOADAVG();

// page-side: rAF deltas WITH timestamps (spikes must be attributable to a crossing)
const RAF = () => {
  window.__plF = 0; window.__plD = [];   // [t, deltaMs] pairs
  const raf = window.requestAnimationFrame.bind(window);
  let prev = 0;
  window.requestAnimationFrame = (cb) => raf((t) => {
    if (prev) { window.__plD.push([t, t - prev]); if (window.__plD.length > 20000) window.__plD.shift(); }
    prev = t; window.__plF++; cb(t);
  });
};
// page-side 4 Hz sampler: position + camYaw + live gate state (ancestor-effective,
// colour-as-owner exactly like abbey_fps_gate.cjs LIGHTS).
const REC = () => {
  window.__wkS = [];
  const MINE = 0xffb066, CANDLE = 0x9dff6a;
  const tick = () => {
    try {
      const g = window.__game; if (!g || !g.player) return;
      let mine = 0, candle = 0, loopTotal = 0, set = null;
      g.scene.traverse((o) => {
        if (!o.isLight) return;
        let on = o.visible !== false, p = o.parent;
        while (on && p) { on = p.visible !== false; p = p.parent; }
        if (!on) return;
        loopTotal++;
        if (o.isPointLight && o.color) {
          const hex = o.color.getHex();
          if (hex === MINE) mine++; else if (hex === CANDLE) candle++;
        }
      });
      const ctx = (g.ctx && g.ctx.lightSets) ? g.ctx
        : (g.world && g.world.ctx && g.world.ctx.lightSets ? g.world.ctx : null);
      if (ctx && ctx.lightSets && ctx.lightSets.length) {
        const s = ctx.lightSets.find((ls) => (ls.lights || []).some((l) => l.color && l.color.getHex() === MINE));
        if (s) set = { x: s.x, z: s.z, r: s.r, lights: s.lights.length };
      }
      const p2 = g.player;
      window.__wkS.push({ t: Math.round(performance.now()), px: +p2.position.x.toFixed(2), pz: +p2.position.z.toFixed(2),
        camYaw: p2.camYaw != null ? +p2.camYaw.toFixed(3) : null,
        mineVis: mine, candleVis: candle, lights_in_loop: loopTotal, gateSet: set });
      if (window.__wkS.length > 6000) window.__wkS.shift();
    } catch (e) { /* recorder must never kill the frame loop */ }
  };
  setInterval(tick, 250); tick();
};
const IDENTITY = () => {
  const s = Array.from(document.querySelectorAll('script[src]'))
    .map((x) => x.src).filter((u) => /assets\/index-[^/]+\.js$/.test(u));
  return { served_script_bundle: s.length ? s[s.length - 1].split('/').pop() : null,
    page_build: (window.__northshire && window.__northshire.build) || null };
};

const dist = (px, pz) => Math.hypot(px - ANCHOR.x, pz - ANCHOR.z);
const segStats = (samples, deltas, from, to) => {
  const inw = deltas.filter(([t]) => t >= from && t <= to).map(([, d]) => d);
  if (inw.length < 5) return { window_s: r1((to - from) / 1000), frames: inw.length, note: 'TOO_FEW_FRAMES' };
  const s = inw.slice().sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))];
  const wall = (to - from) / 1000;
  const sam = samples.filter((x) => x.t >= from && x.t <= to);
  return {
    window_s: r1(wall), frames: inw.length, fps: r1(wall > 0 ? inw.length / wall : null),
    p50_ms: Math.round(q(0.5)), p95_ms: Math.round(q(0.95)), max_ms: Math.round(s[s.length - 1]),
    over_500ms: inw.filter((d) => d > 500).length, over_1000ms: inw.filter((d) => d > 1000).length,
    pos: sam.length ? { first: [sam[0].px, sam[0].pz], last: [sam[sam.length - 1].px, sam[sam.length - 1].pz] } : null,
    mineVis_last: sam.length ? sam[sam.length - 1].mineVis : null,
  };
};

let __browser = null;
const t0 = Date.now();
const T = { scenario: 'walk_crossing', version: 3, partial: true, url: URL_, clock_utc: new Date().toISOString(),
  pose_protocol: false, basis: 'ONE walking row, held keys, tier=full (0.92 Mpix frozen); approach POSED at (8,-72) OUTSIDE the footprint, every crossing WALKED; NO fixed-pose claims' };
const flush = () => { T.duration_s = r1((Date.now() - t0) / 1000); T.loadavg_end = LOADAVG();
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(T, null, 2)); };

(async () => {
  __browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const ctx = await __browser.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(RAF);
  await ctx.addInitScript(REC);
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  const url = withQuery(URL_, 'tier=full');
  T.loadavg_start = LOAD_START; T.url = url;

  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(WARMUP);
  try { const b = await page.$('#boot-card .boot-go'); if (b) await b.click({ timeout: 4000 }); else await page.mouse.click(640, 360); }
  catch (e) { await page.mouse.click(640, 360).catch(() => {}); }
  let phase = null; const tR = Date.now();
  while (Date.now() - tR < READY_MS) {
    phase = await page.evaluate(() => { try { return window.__WOW_DEBUG__.state().phase; } catch (e) { return null; } }).catch(() => null);
    if (phase === 'play') break;
    await page.waitForTimeout(400);
  }
  if (phase !== 'play') { T.failed = 'never reached phase:play'; T.errors = errors; flush(); process.exitCode = 1; return; }

  const ident = await page.evaluate(IDENTITY).catch(() => ({}));
  const want = { requested_bundle: EXPECT_BUNDLE, requested_build: EXPECT_BUILD };
  const mismatch = [];
  if (EXPECT_BUNDLE && ident.served_script_bundle !== EXPECT_BUNDLE) mismatch.push(`bundle=${ident.served_script_bundle}!=${EXPECT_BUNDLE}`);
  if (EXPECT_BUILD && ident.page_build !== EXPECT_BUILD) mismatch.push(`build=${ident.page_build}!=${EXPECT_BUILD}`);
  T.identity = { ...ident, ...want, mismatch: mismatch.length ? mismatch : null };
  if (mismatch.length) { T.failed = 'ARTIFACT-IDENTITY: ' + mismatch.join('; '); flush(); process.exitCode = 1; return; }
  flush();

  // start framing ONLY (v3): POSE the walker at (8,-72) — OUTSIDE the footprint
  // (dist 38.6 > r 34.4), in the segment the lane's own r3mine_walk proves
  // walkable — then every crossing event below is produced by held-key walking.
  await page.evaluate(() => { try { window.__WOW_DEBUG__.teleport(8, -72); window.__WOW_DEBUG__.aimAt(8, -80); } catch (e) {} }).catch(() => {});
  await page.waitForTimeout(3000);

  const tBase0 = await page.evaluate(() => performance.now());
  await page.waitForTimeout(12000);                          // outside baseline (mineVis 0)
  const tBase1 = await page.evaluate(() => performance.now());
  const tLeg1a = Date.now(); const tPf1 = await page.evaluate(() => performance.now());

  // ── held-key segment walker ────────────────────────────────────────────────
  // Returns {done, blocker, segs[]}. Each segment: aimAt(wp) (facing), hold W+Sprint,
  // poll; a 10 s no-progress stall triggers up to 4 steer-nudges (aim at an
  // offset point, walk 5 s, re-aim) before the leg gives up with a NAMED blocker.
  async function walkLeg(waypoints, untilFn) {
    const segs = [];
    // NO sprint (ShiftLeft) on this row: the kobold camp sits at the mine mouth and
    // an engaged walker is a different trajectory than a walking one.
    await page.keyboard.down('w');
    try {
      for (let i = 0; i < waypoints.length - 1; i++) {
        const to = waypoints[i + 1];
        const seg = { leg_from: waypoints[i], leg_to: to, nudges: 0, stall_s: null };
        const tSeg = Date.now();
        let lastD = null, staleSince = Date.now(), nudged = 0, dir = 1;
        await page.evaluate((p) => { try { window.__WOW_DEBUG__.aimAt(p[0], p[1]); } catch (e) {} }, to).catch(() => {});
        await page.waitForTimeout(1500);
        while (Date.now() - tSeg < LEG_TIMEOUT_S * 1000) {
          await page.waitForTimeout(1000);
          const p = await page.evaluate(() => { const g = window.__game; return g && g.player ? { x: +g.player.position.x.toFixed(2), z: +g.player.position.z.toFixed(2) } : null; }).catch(() => null);
          if (!p) { seg.blocker = 'player handle unreadable'; return { done: false, blocker: seg.blocker, segs }; }
          const dd = Math.hypot(p.x - to[0], p.z - to[1]);
          seg.reached_dist = +dd.toFixed(1); seg.last = p;
          if (dd < 6) break;                                   // reached this road node
          if (untilFn && untilFn(p)) { seg.reached_until = true; segs.push(seg); return { done: true, segs }; }
          if (lastD !== null && lastD - dd < 0.2) {
            if (Date.now() - staleSince > 10000) {
              if (nudged >= 4) { seg.blocker = `stalled at ${p.x},${p.z} toward ${to} after 4 steer-nudges`; segs.push(seg); return { done: false, blocker: seg.blocker, segs }; }
              nudged++; seg.nudges = nudged; dir *= -1;
              const ox = to[0] + dir * 6, oz = to[1] + dir * 3;   // side-step aim, road is 5 m wide
              await page.evaluate((q) => { try { window.__WOW_DEBUG__.aimAt(q[0], q[1]); } catch (e) {} }, [ox, oz]).catch(() => {});
              await page.waitForTimeout(5000);
              await page.evaluate((q) => { try { window.__WOW_DEBUG__.aimAt(q[0], q[1]); } catch (e) {} }, to).catch(() => {});
              staleSince = Date.now();
            }
          } else { staleSince = Date.now(); if (seg.stall_s == null) seg.stall_s = 0; }
          lastD = dd;
        }
        seg.wall_s = r1((Date.now() - tSeg) / 1000);
        segs.push(seg);
        if (untilFn) { const p0 = seg.last; if (p0 && untilFn(p0)) return { done: true, segs }; }
      }
      return { done: true, segs };
    } finally {
      await page.keyboard.up('w');
    }
  }

  const in1 = await walkLeg(LEG_IN, (p) => dist(p.x, p.z) < 20);   // deep inside
  const tPf1b = await page.evaluate(() => performance.now());
  T.leg_in = { started_utc: new Date(tLeg1a).toISOString(), waypoints: LEG_IN, timeout_s: LEG_TIMEOUT_S, ...in1 };
  T.blocker = in1.blocker || null; flush();
  await page.screenshot({ path: path.join(OUT, 'walk_inside.jpg'), type: 'jpeg', quality: 88 }).catch(() => {});

  await page.waitForTimeout(20000);                                 // sustain INSIDE
  const tIns1 = await page.evaluate(() => performance.now());

  const tLeg2a = Date.now();
  const out1 = await walkLeg(LEG_OUT, (p) => dist(p.x, p.z) > RADIUS + 8);   // walk back out
  const tPf2b = await page.evaluate(() => performance.now());
  T.leg_out = { started_utc: new Date(tLeg2a).toISOString(), waypoints: LEG_OUT, timeout_s: LEG_TIMEOUT_S, ...out1 };
  if (out1.blocker && !T.blocker) T.blocker = out1.blocker;
  flush();

  await page.waitForTimeout(15000);                                 // sustain OUT (post-flip)
  const tOut2 = await page.evaluate(() => performance.now());

  // harvest
  const samples = await page.evaluate(() => window.__wkS || []);
  const deltas = await page.evaluate(() => window.__plD || []);
  const leg1_pf = [tPf1, tPf1b];           // performance.now() windows (approx: Date.now only)
  T.samples_n = samples.length; T.frames_total = deltas.length;
  T.gateSet_shipped = samples.length && samples[samples.length - 1].gateSet ? samples[samples.length - 1].gateSet : null;

  const flips = [];
  for (let i = 1; i < samples.length; i++) {
    if (samples[i].mineVis !== samples[i - 1].mineVis)
      flips.push({ t: samples[i].t, from: samples[i - 1].mineVis, to: samples[i].mineVis,
        px: samples[i].px, pz: samples[i].pz, camYaw: samples[i].camYaw,
        gate_dist_m: r1(dist(samples[i].px, samples[i].pz)) });
  }
  // label by phase: before leg_in starts => boot-settle; inside leg windows => leg_*
  const tLegInStart = samples.length ? tPf1 : 0;   // note: tPf1 is performance.now at leg start
  for (const f of flips) f.phase = f.t <= tLegInStart + 1500 ? 'boot-settle-or-teleport'
    : (f.t <= tPf1b ? 'leg_in' : f.t >= tPf2b ? 'after-leg_out' : 'leg_out-or-inside');
  T.flips = flips;
  T.crossing_windows = flips.map((f) => ({
    flip: `${f.from}->${f.to}`, phase: f.phase, at: f,
    before_5s: segStats(samples, deltas, f.t - 5000, f.t),
    around_2_5s: segStats(samples, deltas, f.t - 2500, f.t + 2500),
    after_5s: segStats(samples, deltas, f.t, f.t + 5000),
    max_ms_within_2_5s: (() => { const w = deltas.filter(([t]) => Math.abs(t - f.t) <= 2500).map((x) => x[1]);
      return w.length ? Math.round(Math.max(...w)) : null; })(),
  }));
  const clean = (lo, hi) => { const out = [[lo, hi]]; for (const f of flips) { const a = f.t - 3000, b = f.t + 3000;
    const next = []; for (const [x, y] of out) { if (b <= x || a >= y) next.push([x, y]); else { if (x < a) next.push([x, a]); if (b < y) next.push([b, y]); } } out.length = 0; out.push(...next); } return out; };
  const winBy = (fn) => { const ws = []; for (const [a, b] of clean(...(deltas.length ? [deltas[0][0], deltas[deltas.length - 1][0]] : [0, 0]))) {
    let lo = a, cur = null; for (const smp of samples) { const ok = fn(smp); if (cur === null) cur = ok; if (ok !== cur) { if (cur) ws.push([lo, smp.t]); lo = smp.t; cur = ok; } } if (cur) ws.push([lo, b]); } return ws; };
  const insideWins = winBy((s) => dist(s.px, s.pz) < RADIUS);
  const outsideWins = winBy((s) => dist(s.px, s.pz) > RADIUS + 4);
  const statWins = (ws) => { const dsel = ws.flatMap(([a, b]) => deltas.filter(([t]) => t >= a && t <= b).map((x) => x[1]));
    if (dsel.length < 10) return { frames: dsel.length, note: 'TOO_FEW_FRAMES' };
    const ss = dsel.slice().sort((x, y) => x - y); const q = (p) => ss[Math.min(ss.length - 1, Math.floor(p * (ss.length - 1)))];
    return { windows: ws.length, frames: dsel.length, p50_ms: Math.round(q(0.5)), p95_ms: Math.round(q(0.95)), max_ms: Math.round(ss[ss.length - 1]),
      over_500ms: dsel.filter((d) => d > 500).length }; };
  T.sustained = { inside_gate_radius: statWins(insideWins), outside_gate_radius: statWins(outsideWins),
    note: 'flip windows +-3 s EXCLUDED; tier=full fixed 0.92 Mpix both sides, so this is same-build same-pixel steady state' };
  T.segments = { outside_baseline: segStats(samples, deltas, tBase0, tBase1) };
  await page.screenshot({ path: path.join(OUT, 'walk_end_outside.jpg'), type: 'jpeg', quality: 88 }).catch(() => {});
  T.errors = errors.slice(0, 20);
  const walkFlips = flips.filter((f) => f.phase !== 'boot-settle-or-teleport');
  T.ok = !T.failed && !T.blocker && walkFlips.length >= 1 && samples.length > 20 && deltas.length > 20;
  T.sample_tail = samples.slice(-8);
  T.sample_head = samples.slice(0, 8);
  flush();
  console.log(JSON.stringify(T));
  process.exitCode = T.ok ? 0 : 1;
})().catch((e) => {
  T.ok = false; T.error = String((e && e.stack) || e);
  try { flush(); console.log(JSON.stringify(T)); } catch (e2) {}
  process.exitCode = 1;
}).finally(async () => { if (__browser) { try { await __browser.close(); } catch (e) {} } });
