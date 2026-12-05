// zone_walk_sweep.cjs — fleet-zones lane (QA Round 3): zone stills + REAL-INPUT waypoint walks.
// ---------------------------------------------------------------------------
// One sandbox, three zones (the mine is measured by the merged mine_interior.cjs):
//   abbey_yard   — mainS road north through the gate, plaza, Abbey steps/yard
//   kobold_campA — mineN road at (2,-58) off-road west to the candle camp
//   vineyards    — vineyard spline (50,44) -> (64,48) -> (78,52) trellis/barn
// Coordinates are read from src/data/layout.ts (read-only, quoted in the table below):
//   ABBEY.gate (0,28), plaza (0,20), spawn road mainS [[0,28],[0,48]],
//   koboldCampA (-14,-72), ROADS.mineN [[2,-58],[8,-90]], ROADS.vineyard [[50,44]..[78,52]].
//
// What it measures per zone, on the shipped inputs only after the approach pose:
//   * approach still (<zone>_<BR>.arrive.jpg): what is VISIBLE standing on the road;
//   * N fixed waypoints walked with the real KeyW (re-aim between legs, same discipline
//     as walk_check.cjs and mine_interior.cjs): each waypoint reports
//     reached | blocked | timeout AND the exact position the player stopped at;
//   * on-foot still (<zone>_<BR>.jpg) from the LAST REACHED waypoint, camera on the zone
//     core — on foot where a walk path exists, otherwise the arrive still says so;
//   * walk distance, observed m/s, pixel spread of every still.
//
// Shared prelude discipline (identical to b38_loot.cjs et al.):
//   * every wait is on COUNTED rAF frames or on the game's own position probe — SwiftShader
//     here runs ~4 fps, a blind sleep captures a stale frame and a stale frame looks like
//     a result;
//   * the teleport to the APPROACH point is a disclosed debug_assist (same pattern as
//     mine_interior.cjs: teleport to the road head, then WALK); every metre after it is
//     real KeyW + real re-aim;
//   * bundle provenance is asserted from inside the page (executed bundle == /app/dist);
//   * an absent field is reported as absent, never coerced into a pass.
// Contract: node zone_walk_sweep.cjs <URL> <OUT_DIR> -> ONE JSON line + telemetry.json
// Tunables: BR (branch short, default 'build') · ZONES (default 'abbay,kobold,vineyard'
//           — typos tolerated: 'abbey') · WALK_TIMEOUT_S 40 · READY_TIMEOUT 60000
// ---------------------------------------------------------------------------
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function req(cands) { for (const m of cands) { try { return require(m); } catch (e) { /* next */ } }
  throw new Error('none of ' + cands.join(', ') + ' resolvable'); }
const { chromium } = req(['playwright-core', '/app/node_modules/playwright-core',
  '/usr/local/lib/node_modules/playwright-core', 'node_modules/playwright-core']);

let URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
// Director seam (2026-12-06): aa2bf95 merged a ?noland=1 landmark seam; the Abbey-yard
// row is walked with AND without it so a new stall/floating-prop claim can be attributed
// to a landmark pack instead of the terrain. Applied to the URL the fleet hands us.
if (process.env.NOLAND === '1') URL_ += (URL_.indexOf('?') >= 0 ? '&' : '?') + 'noland=1';
const OUT = process.argv[3] || '/app/artifacts';
const W = 1280, H = 720;
fs.mkdirSync(OUT, { recursive: true });

const BR = (process.env.BR || 'build').replace(/[^A-Za-z0-9_-]/g, '');
const WALK_TIMEOUT_S = parseFloat(process.env.WALK_TIMEOUT_S || '40');
const READY_TIMEOUT = parseInt(process.env.READY_TIMEOUT || '60000', 10);
const REACH_R = parseFloat(process.env.REACH_R || '1.8');          // m, "reached" radius
const BLOCK_STALL_M = 0.12;   // moved less than this across BLOCK_POLLS polls -> blocked
const BLOCK_POLLS = 5;        // polls at 600 ms apart
const WKEY = 'KeyW';

// zones: approach = a point ON the painted road (layout.ts ROADS), wps = ordered walk
// targets toward the zone core, aim = what the camera faces for the stills.
const ZONES = [
  { id: 'abbey_yard', approach: [-1, 44], face: [0, 28],
    wps: [[0, 28], [0, 20], [0, 12]], aim: [0, 2],
    note: 'gate board of fix-camera-collision-ui is on this sight line (arrive still)' },
  { id: 'kobold_campA', approach: [2, -58], face: [-14, -72],
    wps: [[-6, -64], [-12, -69], [-14, -71]], aim: [-14, -72],
    note: 'off-road west leg: open ground, no painted path' },
  { id: 'vineyards', approach: [50, 44], face: [64, 48],
    wps: [[64, 48], [78, 52]], aim: [78, 52],
    note: 'vineyard spline legs; river crossing happens BEFORE the approach pose' },
];
const want = (process.env.ZONES || 'abbey,kobold,vineyard').split(',').map((s) => s.trim().toLowerCase());
const ACTIVE = ZONES.filter((z) => want.some((w) => z.id.indexOf(w) >= 0 || w.indexOf(z.id) >= 0 ||
  (w === 'abbay' && z.id === 'abbey_yard') || (w === 'abbey' && z.id === 'abbey_yard')));

const INIT = () => {
  window.__rFrames = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { window.__rFrames++; cb(t); });
};
const HELPERS = () => {
  window.__st = () => { try { return window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.state() : null; }
    catch (e) { return { probe_error: String(e) }; } };
  window.__frames = () => window.__rFrames || 0;
  window.__tele = (a) => { try { window.__WOW_DEBUG__.teleport(a.x, a.z, a.face ? { face: a.face } : undefined);
    return true; } catch (e) { return 'threw: ' + String(e); } };
  window.__aim = (a) => { try { window.__WOW_DEBUG__.aimAt(a.x, a.z); return true; }
    catch (e) { return 'threw: ' + String(e); } };
};

function jpgStats(file) {
  const im = ['magick', 'convert'].find((c) => { try { execSync(c + ' -version', { stdio: 'ignore' }); return true; } catch (e) { return false; } });
  if (!im || !fs.existsSync(file)) return null;
  try {
    const out = execSync(im + ' ' + file + ' -colorspace Gray -format "%[fx:standard_deviation] %[fx:mean] %[fx:minima] %[fx:maxima]" info:',
      { encoding: 'utf8' }).trim().split(/\s+/).map(Number);
    return { std: out[0], mean: out[1], min: out[2], max: out[3], spread: Math.round((out[3] - out[2]) * 1000) / 1000 };
  } catch (e) { return { error: String(e) }; }
}

(async () => {
  const t0 = Date.now();
  let wallDeadline = t0 + Math.max(300000, (parseFloat(process.env.SCENARIO_WALL_MS || '') || 460000));
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(INIT);
  await ctx.addInitScript(HELPERS);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(URL_, { waitUntil: 'networkidle', timeout: 90000 });
  const frames = async (n, capMs) => {
    const s = await page.evaluate(() => window.__frames()); const t = Date.now();
    for (;;) { await page.waitForTimeout(250);
      const f = await page.evaluate(() => window.__frames()).catch(() => s);
      if (f - s >= n) return { got: f - s, ms: Date.now() - t };
      if (Date.now() - t > (capMs || 60000)) return { got: f - s, ms: Date.now() - t, timed_out: true }; }
  };
  // dismiss the boot card by COUNTED state, not by a blind sleep
  for (let i = 0; i < 8; i++) {
    const ph = await page.evaluate(() => { const s = window.__st(); return s && s.phase; }).catch(() => null);
    if (ph === 'play') break;
    try { await page.locator('#boot-card .boot-go').first().click({ timeout: 4000 }); }
    catch (e) { try { await page.mouse.click(640, 360); } catch (e2) {} }
    await frames(2, 10000);
  }
  await page.waitForFunction(() => { const d = window.__WOW_DEBUG__;
    return !!(d && d.state && d.state().phase === 'play'); }, null, { timeout: READY_TIMEOUT, polling: 400 }).catch(() => {});
  const st = () => page.evaluate(() => window.__st()).catch(() => null);
  const phase = (await st()) ? (await st()).phase : null;

  // provenance: which bytes is this walk measuring?
  let provenance = null;
  try {
    const html = await page.content();
    const served = Array.from(new Set((html.match(/assets\/index-[A-Za-z0-9_-]+\.js/g) || []).map((m) => m.split('/').pop())));
    let own = []; try { own = fs.readdirSync('/app/dist/assets').filter((f) => /^index-.*\.js$/.test(f)).sort(); } catch (e) {}
    provenance = { served_bundle: served, own_dist_bundle: own,
      served_matches_own_dist: own.length === 0 ? 'unknown (no /app/dist here)'
        : (served.length && served.every((f) => own.indexOf(f) >= 0) ? 'VERIFIED' : 'MISMATCH') };
  } catch (e) { provenance = { error: String(e) }; }

  const playerPos = async () => { const s = await st();
    return s && s.player ? { x: s.player.x, z: s.player.z, anim: s.player.anim, level: s.player.level,
      hp: s.player.hp } : null; };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  const shot = async (name) => {
    const file = path.join(OUT, name);
    await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
    return { file: name, pixels: jpgStats(file) };
  };

  // one leg: real KeyW toward the waypoint; polls the game's own player position.
  async function walkLeg(from, target) {
    await page.evaluate((a) => window.__aim(a), { x: target[0], z: target[1] });
    await frames(3, 15000);
    await page.keyboard.down(WKEY);
    const t0w = Date.now();
    let last = await playerPos(), prev = last, stalled = 0, samples = 0;
    let outcome = 'timeout', stopped = last;
    while (Date.now() - t0w < WALK_TIMEOUT_S * 1000 && Date.now() < wallDeadline - 20000) {
      await page.waitForTimeout(600);
      const p = await playerPos(); samples++;
      if (!p) { outcome = 'probe-failed'; break; }
      if (dist([p.x, p.z], target) <= REACH_R) { outcome = 'reached'; stopped = p; break; }
      const moved = prev ? Math.hypot(p.x - prev.x, p.z - prev.z) : null;
      if (moved != null && moved < BLOCK_STALL_M) stalled++; else stalled = 0;
      prev = p; stopped = p;
      if (stalled >= BLOCK_POLLS) { outcome = 'blocked'; break; }
    }
    await page.keyboard.up(WKEY);
    await frames(2, 12000);
    const end = await playerPos();
    const seconds = (Date.now() - t0w) / 1000;
    const travelled = (from && end) ? Math.hypot(end.x - from[0], end.z - from[1]) : null;
    return { outcome, stopped_at: end ? [+end.x.toFixed(2), +end.z.toFixed(2)] : null,
      metres_travelled: travelled == null ? null : +travelled.toFixed(2),
      metres_to_target: (end && outcome !== 'reached') ? +dist([end.x, end.z], target).toFixed(2) : 0,
      observed_mps: (travelled != null && seconds > 0) ? +(travelled / seconds).toFixed(2) : null,
      wall_s: Math.round(seconds * 10) / 10, anim_at_end: end ? end.anim : null, polls: samples };
  }

  const zones = [];
  for (const z of ACTIVE) {
    const zres = { zone: z.id, note: z.note, approach: z.approach, waypoints: [],
      debug_assist: 'teleport to road-head approach ' + JSON.stringify(z.approach) +
        ' + aimAt (disclosed; every metre after it is real ' + WKEY + ')' };
    // approach pose (disclosed assist) then drive real frames so the follow camera settles
    await page.evaluate((a) => window.__tele(a), { x: z.approach[0], z: z.approach[1], face: z.face });
    await frames(6, 20000);
    zres.arrive_still = await shot(`${z.id}_${BR}.arrive.jpg`);
    zres.arrive_player = await playerPos();
    let cur = z.arrive_player ? [z.arrive_player.x, z.arrive_player.z] : z.approach;
    let allReached = true;
    for (const wp of z.wps) {
      if (Date.now() > wallDeadline - 30000) { zres.waypoints.push({ target: wp, outcome: 'wall-budget-stop' });
        allReached = false; break; }
      const leg = await walkLeg(cur, wp);
      leg.target = wp;
      zres.waypoints.push(leg);
      if (leg.stopped_at) cur = leg.stopped_at;
      if (leg.outcome !== 'reached') allReached = false;
    }
    zres.all_waypoints_reached = allReached;
    zres.reached_on_foot = zres.waypoints.filter((w) => w.outcome === 'reached').length;
    // on-foot still from where the walk actually ended, camera on the zone core
    await page.evaluate((a) => window.__aim(a), { x: z.aim[0], z: z.aim[1] });
    await frames(6, 20000);
    zres.onfoot_still = await shot(`${z.id}_${BR}.jpg`);
    zres.end_player = await playerPos();
    zones.push(zres);
  }

  const endState = await st();
  // v2 addition (wave 2+): the chat UI channel evidence the Director asked for — the
  // R3 §6 fix routes Auto-quality/governor notices to a quiet Info tab (button label
  // dots itself, lines carry .ch-info). Scraped read-only at the end of the sweep.
  let chat = null;
  try {
    chat = await page.evaluate(() => {
      const tabs = Array.from(document.querySelectorAll('.chat-tab')).map((b) => (b.textContent || '').trim());
      const lines = Array.from(document.querySelectorAll('#chat-log .chat-line, .chat-line'));
      const byClass = {};
      for (const l of lines) { const m = (l.className.match(/ch-([a-z]+)/) || [])[1] || 'unknown';
        byClass[m] = (byClass[m] || 0) + 1; }
      const info = Array.from(document.querySelectorAll('.chat-line.ch-info')).slice(-3)
        .map((l) => (l.textContent || '').trim().slice(0, 70));
      return { tab_labels: tabs, line_class_counts: byClass, last_info_lines: info };
    });
  } catch (e) { chat = { error: String(e) }; }
  const summary = {
    scenario: 'zone_walk_sweep', v: 2,
    gates: {
      all_waypoints_reached: zones.length === ACTIVE.length && zones.every((z) => z.all_waypoints_reached),
      every_zone_has_both_stills: zones.every((z) => z.arrive_still && z.onfoot_still),
      page_errors_zero: errors.length === 0,
    },
    ok: errors.length === 0 && phase === 'play' && zones.length === ACTIVE.length &&
        zones.every((z) => z.all_waypoints_reached),
    unmeasurable: (zones.some((z) => z.waypoints.some((w) => w.outcome === 'wall-budget-stop' || w.outcome === 'probe-failed'))
      || zones.length !== ACTIVE.length)
      ? 'a leg hit the harness wall-budget or the state probe failed — do not read a game verdict from this row'
      : undefined,
    url: URL_, noland: process.env.NOLAND === '1', branch_short: BR, phase, provenance, zones, chat_channels: chat,
    player_end: endState && endState.player ? { x: endState.player.x, z: endState.player.z, level: endState.player.level } : null,
    quests_end: endState ? (endState.quests || []).map((q) => `${q.internal}:${q.status}`) : null,
    errors, duration_s: Math.round((Date.now() - t0) / 100) / 10,
  };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  await browser.close();
  console.log(JSON.stringify(summary));
  process.exit(summary.ok ? 0 : 1);
})().catch((e) => {
  const msg = { scenario: 'zone_walk_sweep', ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch (x) {}
  console.log(JSON.stringify(msg)); process.exit(1);
});
