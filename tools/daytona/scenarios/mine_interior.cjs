// mine_interior.cjs — scenario "mine_interior": can you actually GET INTO Echo Ridge Mine?
// ---------------------------------------------------------------------------
// "A Threat Within" sends the recruit to the Echo Ridge Mine, and src/world/Mine.ts
// builds a real interior: a bent ~30 m corridor from the timbered portal at
// LANDMARKS.mineEntrance (8,-95) down to a 12 × 11 chamber at
// LANDMARKS.mineInterior (8,-125) where six kobold_laborers squat. World.heightAt /
// isWalkable / isIndoors all special-case that tunnel (src/world/World.ts). This
// scenario does not take the geometry on faith — it drives there and looks.
//
// Drive, real inputs only:
//   1. boot → dismiss the parchment card → wait for phase 'play'
//   2. exterior evidence: stand on the mine road at (8,-70) and at (8,-88) with the
//      camera aimed at the portal → mine_exterior.jpg + mine_portal_close.jpg
//   3. WALK IN: teleport to the yard at (8,-91), aim at the portal and hold the
//      shipped W key through the corridor's five waypoints (TUN_PATH in Mine.ts),
//      re-aiming as each one is closed. The reachability oracle is the game's own
//      world.isIndoors(player) plus the chamber box test, not a guess.
//   4. if the walk never gets inside (SwiftShader frame rates, a wall, a cliff
//      gradient — the reason is recorded, not hidden), fall back to
//      __WOW_DEBUG__.teleport() straight to the chamber, log that as debug_assist,
//      and still take the interior frame.
//   5. interior evidence: mine_interior.jpg with the camera on the chamber lantern,
//      the player's y vs the OUTDOOR surface height 22 m east (the proof you are
//      under the hill, not standing on it), how many kobold_laborers are nearby,
//      and a height/isWalkable/isIndoors query table over portal / corridor /
//      chamber / outdoor-control points.
//
// PASS ORACLE (ok): mine_exterior.jpg AND mine_interior.jpg were written with real
//   pixels (non-zero grayscale spread) and there were no page errors. Whether the
//   interior is REACHABLE ON FOOT is reported honestly in `interior_reachable`
//   (on_foot / by_teleport / method / why a walk failed) — a teleport-only interior
//   is a finding, not a pass on the walk.
//
// Contract: node mine_interior.cjs <URL> <OUT_DIR> → ONE JSON line, exit 0/1.
//   Full detail in OUT_DIR/telemetry.json.
//
// Tunables: WALK_SECONDS 24 · WARMUP 2500 · READY_MS 60000 · ENTRY_X/ENTRY_Z 8/-95
//           CHAMBER_X/CHAMBER_Z 8/-125 · WALK_KEY KeyW
// ---------------------------------------------------------------------------
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

/* ══════════ SELF-CONTAINED HELPERS (the sandbox ships exactly ONE file) ══════════ */
function loadPlaywright() {
  for (const m of ['playwright-core', '/app/node_modules/playwright-core', '/usr/local/lib/node_modules/playwright-core']) {
    try { return require(m); } catch (e) { /* next candidate */ }
  }
  throw new Error('playwright-core not resolvable (tried bare, /app/node_modules, global)');
}
const { chromium } = loadPlaywright();

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
const SCENARIO = 'mine_interior';
fs.mkdirSync(OUT, { recursive: true });

const W = 1280, H = 720;
const ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'];
const WARMUP = parseInt(process.env.WARMUP || '2500', 10) || 2500;
const READY_MS = parseInt(process.env.READY_MS || '60000', 10) || 60000;
const WALK_SECONDS = parseFloat(process.env.WALK_SECONDS || '24') || 24;
const WALK_KEY = process.env.WALK_KEY || 'KeyW';
const ENTRY = { x: parseFloat(process.env.ENTRY_X || '8'), z: parseFloat(process.env.ENTRY_Z || '-95') };
const CHAMBER = { x: parseFloat(process.env.CHAMBER_X || '8'), z: parseFloat(process.env.CHAMBER_Z || '-125') };
// corridor polyline — mirrors TUN_PATH in src/world/Mine.ts (read, never edited)
const WAYPOINTS = [
  [ENTRY.x, ENTRY.z - 1.2], [ENTRY.x - 0.8, ENTRY.z - 7], [ENTRY.x - 2.5, ENTRY.z - 13],
  [ENTRY.x + 1.5, CHAMBER.z + 6], [CHAMBER.x, CHAMBER.z],
];
const YARD = [ENTRY.x, ENTRY.z + 4];                    // the rail/cart yard, outdoors
const LANTERN = [CHAMBER.x - 1.5, CHAMBER.z - 4.6];    // the chamber's glow quad
const BUS_EVENTS = ['chat', 'mob.aggro', 'mob.died', 'combat.hit', 'quest.progress', 'game.ready'];

const num = (v) => (typeof v === 'number' && isFinite(v) ? Math.round(v * 100) / 100 : null);
async function safeEval(page, fn, arg) {
  try { return await page.evaluate(fn, arg); } catch (e) { return { __eval_error: String(e).slice(0, 200) }; }
}
const isErr = (v) => v && typeof v === 'object' && v.__eval_error;
const hasBin = (b) => { try { execSync(`command -v ${b} >/dev/null 2>&1`, { stdio: 'ignore' }); return true; } catch (e) { return false; } };
function pickImBin() { for (const b of ['magick', 'convert']) if (hasBin(b)) return b; return null; }
function pixelStats(im, file) {
  if (!im) return null;
  try {
    const r = execSync(`${im} ${JSON.stringify(file)} -colorspace Gray -format "%[fx:standard_deviation] %[fx:minima] %[fx:maxima] %[fx:mean]" info:`)
      .toString().trim().split(/\s+/).map((x) => parseFloat(x) || 0);
    return { std: r[0], min: r[1], max: r[2], mean: r[3], spread: Math.round((r[2] - r[1]) * 1000) / 1000 };
  } catch (e) { return { stats_error: String(e).slice(0, 120) }; }
}
async function launch() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true, args: ARGS,
  });
  const context = await browser.newContext({ viewport: { width: W, height: H } });
  await context.addInitScript(() => {
    window.__qaFrames = 0;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => raf((t) => { window.__qaFrames++; cb(t); });
  });
  const page = await context.newPage();
  const errors = { page: [], console: [] };
  page.on('pageerror', (e) => errors.page.push(String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')));
  page.on('console', (m) => { if (m.type() === 'error') errors.console.push(String(m.text()).slice(0, 300)); });
  return { browser, context, page, errors };
}
async function waitReady(page, timeout = 45000) {
  const r = { game: false, bus: false, debug: false, world: false, version: null, waited_ms: 0 };
  const t0 = Date.now();
  try { await page.waitForFunction(() => !!(window.__game && window.__game.bus), null, { timeout }); r.game = true; r.bus = true; }
  catch (e) { r.game_error = String(e).slice(0, 160); }
  try { await page.waitForFunction(() => !!(window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state), null, { timeout: 15000 }); r.debug = true; }
  catch (e) { r.debug_error = String(e).slice(0, 160); }
  try { await page.waitForFunction(() => { const g = window.__game; return !!(g && g.world && typeof g.world.heightAt === 'function'); }, null, { timeout: 15000 }); r.world = true; }
  catch (e) { r.world_error = String(e).slice(0, 160); }
  const v = await safeEval(page, () => (window.__northshire && window.__northshire.version) || null);
  if (!isErr(v)) r.version = v;
  r.waited_ms = Date.now() - t0;
  return r;
}
async function dismissCard(page) {
  const r = { present: null, method: null };
  const p = await safeEval(page, () => {
    const c = document.getElementById('boot-card');
    return !!c && !c.classList.contains('done');
  });
  if (!isErr(p)) r.present = p;
  try {
    const btn = await page.$('#boot-card .boot-go');
    if (btn) { await btn.click({ timeout: 4000 }); r.method = 'boot-go'; }
  } catch (e) { r.boot_go_error = String(e).slice(0, 160); }
  if (!r.method) { await page.mouse.click(640, 360); r.method = 'canvas-center'; }
  return r;
}
async function waitForPlay(page, timeout) {
  const r = { phase: null, play: false };
  try {
    await page.waitForFunction(() => {
      const d = window.__WOW_DEBUG__;
      if (!d || !d.state) return true;
      const s = d.state();
      return !!s && s.phase !== 'boot';
    }, null, { timeout: timeout || 20000 });
    r.play = true;
  } catch (e) { r.phase_error = String(e).slice(0, 160); }
  const s = await safeEval(page, () => (window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().phase) || null);
  if (!isErr(s)) r.phase = s;
  return r;
}
async function busTap(page, events) {
  return page.evaluate((evs) => {
    const g = window.__game;
    if (!g || !g.bus || typeof g.bus.on !== 'function') return false;
    if (window.__qaBusTap) return true;
    const rec = { t0: performance.now(), counts: {}, rows: {} };
    const sane = (p) => {
      const o = { t: Math.round(performance.now() - rec.t0) };
      if (!p || typeof p !== 'object') return o;
      for (const k of ['kind', 'npcId', 'channel', 'text', 'line', 'amount', 'reason']) {
        const v = p[k];
        if (typeof v === 'number' || typeof v === 'boolean') o[k] = v;
        else if (typeof v === 'string') o[k] = v.slice(0, 160);
      }
      return o;
    };
    for (const name of evs) {
      g.bus.on(name, (p) => {
        rec.counts[name] = (rec.counts[name] || 0) + 1;
        const rows = rec.rows[name] || (rec.rows[name] = []);
        if (rows.length < 120) rows.push(sane(p));
      });
    }
    window.__qaBus = rec; window.__qaBusTap = true;
    return true;
  }, events);
}
const readBus = (page) => safeEval(page, () => (window.__qaBus
  ? { counts: window.__qaBus.counts, rows: window.__qaBus.rows } : null));
/* ── page-side queries against the shipped World API (read-only) ── */
const WORLD_QUERY = (pts) => {
  const g = window.__game;
  const w = g && g.world;
  if (!w || typeof w.heightAt !== 'function') return { available: false };
  const out = { available: true, has_isIndoors: typeof w.isIndoors === 'function', has_isWalkable: typeof w.isWalkable === 'function', points: [] };
  for (const [label, x, z] of pts) {
    const row = { label, x, z };
    try { row.height_at = Math.round(w.heightAt(x, z) * 100) / 100; } catch (e) { row.height_err = String(e).slice(0, 80); }
    try { row.indoors = typeof w.isIndoors === 'function' ? w.isIndoors(x, z) : null; } catch (e) { row.indoors_err = String(e).slice(0, 80); }
    try { row.walkable = typeof w.isWalkable === 'function' ? w.isWalkable(x, z) : null; } catch (e) { row.walkable_err = String(e).slice(0, 80); }
    out.points.push(row);
  }
  return out;
};
const PLAYER_AND_INDOORS = (ch) => {
  const d = window.__WOW_DEBUG__;
  if (!d || !d.state) return null;
  const s = d.state();
  const g = window.__game;
  const x = s.player.x, z = s.player.z;
  return {
    x: Math.round(x * 10) / 10, y: Math.round(s.player.y * 10) / 10, z: Math.round(z * 10) / 10,
    anim: s.player.anim, moving: !!s.player.moving, hp: s.player.hp,
    indoors: g && g.world && g.world.isIndoors ? !!g.world.isIndoors(x, z) : null,
    in_chamber: Math.abs(x - ch[0]) < 6.2 && Math.abs(z - ch[1]) < 5.7,
    mobs_laborer_near: (s.mobs || []).filter((m) => m.kind === 'kobold_laborer' && m.alive && Math.hypot(m.x - x, m.z - z) < 28).length,
    mobs_total_alive: (s.mobs || []).filter((m) => m.alive).length,
    fps: s.fps,
  };
};
async function snap(page, name) {
  const file = path.join(OUT, `${name}.jpg`);
  const r = { file: `${name}.jpg`, exists: false };
  try {
    await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
    r.exists = fs.existsSync(file);
    if (r.exists) r.bytes = fs.statSync(file).size;
    r.pixels = pixelStats(pickImBin(), file);
  } catch (e) { r.error = String(e).slice(0, 160); }
  return r;
}
function finish(summary) {
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2)); } catch (e) { /* best effort */ }
  console.log(JSON.stringify(summary));
  process.exit(summary.ok ? 0 : 1);
}

/* ══════════════════════════════ THE DRIVE ══════════════════════════════ */
(async () => {
  const t0 = Date.now();
  const { browser, page, errors } = await launch();
  const drive = [];
  const assist = [];
  const step = (what, ok, info) => drive.push(Object.assign({ what, ok: !!ok }, info === undefined ? {} : { info }));
  const shots = [];
  let fatal = null;

  const aim = async (x, z) => { await safeEval(page, (a) => { try { window.__WOW_DEBUG__.aimAt(a[0], a[1]); } catch (e) { /* no surface */ } }, [x, z]); };
  const tele = async (x, z) => { await safeEval(page, (a) => { try { window.__WOW_DEBUG__.teleport(a[0], a[1]); } catch (e) { /* no surface */ } }, [x, z]); };

  try {
    await page.goto(URL_, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(WARMUP);
    const ready = await waitReady(page);
    const card = await dismissCard(page);
    await page.waitForTimeout(700);
    const phase = await waitForPlay(page, READY_MS);
    let tapped = null;
    if (ready.bus) { try { tapped = await busTap(page, BUS_EVENTS); } catch (e) { tapped = String(e).slice(0, 160); } }
    step('boot_to_play', phase.play, { ready, card, phase, bus_tapped: tapped });

    const gl = await page.evaluate(() => {
      const c = document.createElement('canvas'); const g2 = c.getContext('webgl2'); if (!g2) return null;
      const d = g2.getExtension('WEBGL_debug_renderer_info');
      return d ? String(g2.getParameter(d.UNMASKED_RENDERER_WEBGL)) : String(g2.getParameter(g2.RENDERER));
    }).catch(() => null);
    step('webgl2', !!gl, gl);

    const spawn = await safeEval(page, () => {
      const d = window.__WOW_DEBUG__; if (!d || !d.state) return null;
      const p = d.state().player;
      return { x: p.x, z: p.z, y: p.y };
    });

    // ── 1. exterior evidence, from the mine road and from the portal yard
    await tele(ENTRY.x, ENTRY.z + 25);
    await aim(ENTRY.x, ENTRY.z - 2);
    await page.waitForTimeout(2200);
    shots.push(Object.assign({ at: 'road_viewpoint', where: [ENTRY.x, ENTRY.z + 25] }, await snap(page, 'mine_exterior')));

    await tele(YARD[0], YARD[1]);
    await aim(ENTRY.x, ENTRY.z - 2);
    await page.waitForTimeout(2200);
    shots.push(Object.assign({ at: 'portal_yard', where: YARD }, await snap(page, 'mine_portal_close')));

    // ── 2. the game's own answers about the tunnel (read-only World API)
    const qpts = [
      ['portal', ENTRY.x, ENTRY.z - 1.2],
      ['corridor_1', WAYPOINTS[1][0], WAYPOINTS[1][1]],
      ['corridor_2', WAYPOINTS[2][0], WAYPOINTS[2][1]],
      ['corridor_bend', WAYPOINTS[3][0], WAYPOINTS[3][1]],
      ['chamber', CHAMBER.x, CHAMBER.z],
      ['control_outdoor_east', CHAMBER.x + 22, CHAMBER.z],
      ['control_outdoor_west', ENTRY.x - 22, ENTRY.z],
    ];
    const queries = await safeEval(page, WORLD_QUERY, qpts);
    step('world_queries', !isErr(queries) && !!queries.available, isErr(queries) ? queries : { points: queries.points });

    // ── 3. WALK IN on the shipped W key through the corridor waypoints
    await tele(YARD[0], YARD[1]);
    await page.waitForTimeout(900);
    let wp = 0;
    await aim(WAYPOINTS[0][0], WAYPOINTS[0][1]);
    await page.keyboard.down(WALK_KEY);
    const tWalk = Date.now();
    const trail = [];
    let reached = null, stuckSince = Date.now(), lastPos = null, sawLaborers = false;
    while ((Date.now() - tWalk) / 1000 < WALK_SECONDS) {
      await page.waitForTimeout(600);
      const p = await safeEval(page, PLAYER_AND_INDOORS, [CHAMBER.x, CHAMBER.z]);
      if (isErr(p) || !p) break;
      trail.push(Object.assign({ t_s: Math.round((Date.now() - tWalk) / 100) / 10 }, p));
      if (p.mobs_laborer_near > 0) sawLaborers = true;
      // re-aim at the next waypoint as each one closes, like a player rounding a bend
      const here = [p.x, p.z];
      while (wp < WAYPOINTS.length - 1 && Math.hypot(WAYPOINTS[wp][0] - here[0], WAYPOINTS[wp][1] - here[1]) < 3.4) wp++;
      await aim(WAYPOINTS[wp][0], WAYPOINTS[wp][1]);
      if (p.indoors && p.in_chamber) { reached = { method: 'on_foot', at: p, waypoints_advanced: wp + 1 }; break; }
      const moved = lastPos ? Math.hypot(p.x - lastPos[0], p.z - lastPos[1]) : 1;
      if (lastPos && moved > 0.05) stuckSince = Date.now();
      lastPos = here;
      // not moving for 5 s means the walk is not going to finish — stop early, say why
      if (Date.now() - stuckSince > 5200) break;
    }
    await page.keyboard.up(WALK_KEY);
    await page.waitForTimeout(800);
    const afterWalk = await safeEval(page, PLAYER_AND_INDOORS, [CHAMBER.x, CHAMBER.z]);
    const walkFailWhy = reached ? null
      : (isErr(afterWalk) || !afterWalk ? 'player state unreadable'
        : (afterWalk.indoors ? 'reached the tunnel but not the chamber box' : 'never entered the tunnel volume (isIndoors stayed false)'));
    step('walk_in', !!reached, {
      seconds: Math.round((Date.now() - tWalk) / 100) / 10, waypoints_advanced: wp + 1, waypoints: WAYPOINTS.length,
      after: isErr(afterWalk) ? null : afterWalk, why_not_reached: walkFailWhy,
      trail_first: trail[0] || null, trail_last: trail[trail.length - 1] || null, trail_points: trail.length,
    });

    // ── 4. the interior frame, on foot or (logged) by debug teleport
    let interiorBy = reached ? 'on_foot' : null;
    if (!reached) {
      // first try the corridor — a short teleport proves the volume, not just the box
      await tele(WAYPOINTS[1][0], WAYPOINTS[1][1]);
      await page.waitForTimeout(1500);
      const inCorridor = await safeEval(page, PLAYER_AND_INDOORS, [CHAMBER.x, CHAMBER.z]);
      assist.push(`teleport(${WAYPOINTS[1][0]},${WAYPOINTS[1][1]}) into the corridor — held W did not get inside in ${WALK_SECONDS} s (${walkFailWhy})`);
      await tele(CHAMBER.x, CHAMBER.z);
      await page.waitForTimeout(1800);
      interiorBy = 'debug_teleport';
      step('teleport_interior', !isErr(inCorridor) && !!inCorridor.indoors, {
        corridor_indoors: isErr(inCorridor) ? null : inCorridor.indoors,
        corridor_player: isErr(inCorridor) ? null : { x: inCorridor.x, y: inCorridor.y, z: inCorridor.z },
        teleported_to: [CHAMBER.x, CHAMBER.z],
      });
    }
    // look at the chamber lantern so the frame is not a black wall
    await aim(LANTERN[0], LANTERN[1]);
    await page.waitForTimeout(2400);
    const interiorState = await safeEval(page, PLAYER_AND_INDOORS, [CHAMBER.x, CHAMBER.z]);
    const interiorShot = Object.assign({ at: 'chamber', by: interiorBy, player: isErr(interiorState) ? null : interiorState }, await snap(page, 'mine_interior'));
    shots.push(interiorShot);
    // a second angle: turn 180° back down the drift toward the portal daylight
    await aim(ENTRY.x, ENTRY.z - 1.2);
    await page.waitForTimeout(1800);
    shots.push(Object.assign({ at: 'looking_back_down_the_drift' }, await snap(page, 'mine_interior_back')));

    // ── 5. am I actually UNDER the hill? compare y with the outdoor surface height
    const underHill = await safeEval(page, ([ch, entry]) => {
      const d = window.__WOW_DEBUG__, g = window.__game;
      if (!d || !d.state || !g || !g.world || typeof g.world.heightAt !== 'function') return null;
      const p = d.state().player;
      const outdoor = g.world.heightAt(ch[0] + 22, ch[1]);
      const atFeet = g.world.heightAt(p.x, p.z);
      return {
        player_y: Math.round(p.y * 10) / 10,
        outdoor_surface_22m_east: Math.round(outdoor * 10) / 10,
        height_at_player: Math.round(atFeet * 10) / 10,
        delta_vs_outdoor: Math.round((atFeet - outdoor) * 10) / 10,
        // the ridge rises behind the portal, so "lower than the flat control point"
        // is NOT the test — isIndoors() is. This says what the numbers actually mean.
        below_outdoor_surface: (atFeet - outdoor) < 0,
        indoors_at_player: g.world.isIndoors ? !!g.world.isIndoors(p.x, p.z) : null,
        entrance_height: Math.round(g.world.heightAt(entry[0], entry[1] - 1.2) * 10) / 10,
      };
    }, [[CHAMBER.x, CHAMBER.z], [ENTRY.x, ENTRY.z]]);
    step('under_hill_probe', !isErr(underHill) && !!underHill, isErr(underHill) ? null : underHill);

    const bus = await readBus(page);
    const chats = await safeEval(page, () => Array.from(document.querySelectorAll('#chat-log .chat-line')).slice(-8).map((e) => String(e.textContent || '').slice(0, 160)));
    const sf = await safeEval(page, () => {
      const d = window.__WOW_DEBUG__; if (!d || !d.state) return null;
      const s = d.state();
      return { version: s.version, phase: s.phase, fps: s.fps, stats: s.stats, camera: s.camera };
    });

    const ext = shots.find((s) => s.file === 'mine_exterior.jpg') || {};
    const intr = shots.find((s) => s.file === 'mine_interior.jpg') || {};
    const realPixels = (s) => !!(s.exists && s.pixels && typeof s.pixels.spread === 'number' && s.pixels.spread > 0.02);
    const interiorReached = !isErr(interiorState) && !!interiorState && (interiorState.indoors || interiorState.in_chamber);

    const checks = {
      exterior_screenshot: realPixels(ext),
      interior_screenshot: realPixels(intr),
      standing_in_the_tunnel: !!interiorReached,
      zero_page_errors: errors.page.length === 0,
      zero_console_errors: errors.console.length === 0,
    };
    const qpts2 = (!isErr(queries) && queries.points) || [];
    const at = (label) => qpts2.find((r) => r.label === label) || null;

    const summary = {
      scenario: SCENARIO,
      // PASS ORACLE (per the brief): both named screenshots captured with real
      // pixels and no errors. Reachability is REPORTED in interior_reachable —
      // a build that blocks the door must still report, not silently fail.
      ok: checks.exterior_screenshot && checks.interior_screenshot
        && checks.zero_page_errors && checks.zero_console_errors,
      url: URL_, viewport: `${W}x${H}`,
      landmarks: { entrance: ENTRY, chamber: CHAMBER, waypoints: WAYPOINTS },
      interior_reachable: {
        // THE headline the reviewer asked for, in one flat pair of booleans:
        on_foot: !!(reached && reached.method === 'on_foot'),
        by_debug_teleport: !reached,
        method: reached ? 'held W through the corridor waypoints' : '__WOW_DEBUG__.teleport into the chamber',
        standing_indoors_at_the_end: !!interiorReached,
        in_chamber_box_at_the_end: !isErr(interiorState) && interiorState ? !!interiorState.in_chamber : false,
        why_the_walk_failed: walkFailWhy,
        walk_seconds_used: Math.round((Date.now() - tWalk) / 100) / 10,
        kobold_laborers_seen_inside: sawLaborers || (!isErr(interiorState) && interiorState ? interiorState.mobs_laborer_near > 0 : false),
        laborers_inside_count: !isErr(interiorState) && interiorState ? interiorState.mobs_laborer_near : null,
        geometry_evidence: {
          world_api: !isErr(queries) ? queries.available : false,
          portal: at('portal'), corridor_1: at('corridor_1'), corridor_2: at('corridor_2'),
          chamber: at('chamber'), control_outdoor_east: at('control_outdoor_east'),
          under_hill_probe: isErr(underHill) ? null : underHill,
        },
      },
      player_spawn: isErr(spawn) ? null : spawn,
      walk_trail: trail.slice(-40),
      walk_trail_points: trail.length,
      world_query_table: isErr(queries) ? null : queries.points,
      interior_player_state: isErr(interiorState) ? null : interiorState,
      debug_assist: assist,
      bus_counts: bus && !isErr(bus) ? bus.counts : null,
      bus_rows: bus && !isErr(bus) ? bus.rows : null,
      chat_tail: isErr(chats) ? [] : chats,
      screenshots: shots,
      version: !isErr(sf) && sf ? sf.version : null, phase: !isErr(sf) && sf ? sf.phase : null,
      fps_in_game: !isErr(sf) && sf ? num(sf.fps) : null,
      webgl_renderer: gl,
      checks, drive,
      page_errors: errors.page.slice(0, 12), page_error_count: errors.page.length,
      console_errors: errors.console.slice(0, 12), console_error_count: errors.console.length,
      artifacts_hint: ['mine_exterior.jpg', 'mine_portal_close.jpg', 'mine_interior.jpg', 'mine_interior_back.jpg', 'telemetry.json'],
      total_s: Math.round((Date.now() - t0) / 100) / 10,
    };
    await browser.close().catch(() => {});
    finish(summary);
  } catch (e) {
    fatal = String((e && e.stack) || e).slice(0, 400);
    await browser.close().catch(() => {});
    finish({
      scenario: SCENARIO, ok: false, error: fatal, url: URL_, screenshots: shots, drive,
      interior_reachable: { on_foot: false, by_debug_teleport: false, method: null, note: 'scenario crashed before reaching the mine' },
      page_errors: errors.page.slice(0, 12), console_errors: errors.console.slice(0, 12),
      total_s: Math.round((Date.now() - t0) / 100) / 10,
    });
  }
})().catch((e) => {
  const msg = { scenario: SCENARIO, ok: false, error: String((e && e.stack) || e) };
  try { finish(msg); } catch (e2) { console.log(JSON.stringify(msg)); process.exit(1); }
});
