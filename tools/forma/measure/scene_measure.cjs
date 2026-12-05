#!/usr/bin/env node
/**
 * L3G — AGGREGATE IN-SCENE CENSUS / EVIDENCE HARNESS for the Forma dressing props.
 *
 * What it answers (the SwiftShader ≥10 fps gate's INPUT): what do the Forma .glb props actually
 * add to the live render — triangles, draw calls, geometry/texture memory — per quality tier, at
 * seven fixed camera poses, measured inside a real headless SwiftShader Chromium against a real
 * vite build of the real src/, plus 1280×720 screenshot proof.
 *
 *   node tools/forma/measure/scene_measure.cjs [--tiers=full,low,minimal] [--quick] [--skip-build]
 *                                              [--no-shots] [--no-settier] [--port=4314]
 *                                              [--wait-assets=35] [--dist=DIR]
 *
 * Honesty rules this file is built around
 *  - renderer.info comes from the game's own WebGLRenderer after real rendered frames (median of
 *    3 reads spaced by real frames — one frame's census wobbles with roaming mobs).
 *  - NO WALL-CLOCK FPS IS MEASURED OR REPORTED. Coordinator ruling msg_dbf28f453efd: this host's
 *    load average is ~68-84, so any on-host frame-rate number is inadmissible; fps belongs to the
 *    Daytona perf lanes. Poses are therefore settled by RENDERED FRAME COUNT, not by seconds.
 *  - The auto quality governor is PINNED by the scratch entry (a starved SwiftShader run would
 *    otherwise step the tier down mid-census and make the tier table meaningless). The dynamic path
 *    is exercised deliberately instead: `bus_minimal` (only the quality.tier bus event, exactly as
 *    specified) and `governor_minimal` (the real Game.setTier: viewport ×0.65 + far 260 + bus).
 *  - The wiring under test lives in tools/forma/measure/entry.ts (scratch) — src/ is never edited.
 *  - Exactly ONE chromium instance at a time, closed in a finally block; only this process's own
 *    static server is ever shut down, on 4314 (forward-only within 4314-4319 if a peer holds it).
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const cp = require('child_process');
const { spawnSync } = cp;
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
// pure readers for the game's own data (placement table, wall bands) — shared with rejoin_audit.cjs
const { readPlacementTable, parseWallBands, gradeAudit } = require('./src_introspection.cjs');

const ROOT = path.resolve(__dirname, '../../..');
const SCRATCH = '/tmp/opencode/forma-forge/measure';
const DIST = (() => { const a = process.argv.find((x) => x.startsWith('--dist=')); return a ? a.slice(7) : process.env.L3G_DIST || path.join(SCRATCH, 'dist'); })();
const SHOTS = path.join(SCRATCH, 'shots');
const RESULT = path.join(SCRATCH, 'result.json');
const SHIM = path.join(__dirname, 'props-shim.ts');
const FORMA_PROPS = path.join(ROOT, 'src/world/FormaProps.ts');
const MODELS = path.join(ROOT, 'public/models');
const CENSUS_READS = 3;      // renderer.info reads per pose (median)
const FRAME_SPACING = 4;     // rendered frames between reads
const SETTLE_FRAMES = 10;    // frames to let the spring camera converge before the first read
const ORBIT_DIST = 11;       // harness camera rig (game default 7.4 / 0.2 gets buried in the gate gantry)
const ORBIT_PITCH = 0.5;     // radians
// Grounding-audit grading thresholds (cm). See auditCollisions(): float is graded tight because a
// prop must never stand proud of its ground, sink is graded loose because the integrator's
// road-camber fix is a deliberate −0.25 m per-prop y-sink.
const FLOAT_FLAG_CM = 12;
const SINK_FLAG_CM = 30;
const SLOPE_FLAG_CM = 40;
// how far uphill ground may stand above a flat base before the prop counts as buried
const BURY_FLAG_CM = 30;
const AUDIT_TH = { floatCm: FLOAT_FLAG_CM, sinkCm: SINK_FLAG_CM, buryCm: BURY_FLAG_CM, slopeSpreadCm: SLOPE_FLAG_CM };
const FRAME_CAP_MS = 15000;  // hard wall cap on any single frame wait (never used as a rate)

// ───────────────────────────────────────────────────────────── args
const argv = process.argv.slice(2);
const flag = (n, d) => { const h = argv.find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : d; };
const has = (n) => argv.includes(`--${n}`);
const QUICK = has('quick');
const NO_SHOTS = has('no-shots');
const SKIP_BUILD = has('skip-build');
const TIERS = (QUICK ? flag('tiers', 'full') : flag('tiers', 'full,low,minimal')).split(',').filter(Boolean);
const PORT0 = parseInt(flag('port', '4314'), 10);
const WAIT_ASSETS_MIN = parseFloat(flag('wait-assets', '35'));
const WITH_GOVERNOR = WITH_GOVERNOR_VALUE();
function WITH_GOVERNOR_VALUE() { const a = process.argv.slice(2); return !a.includes('--no-settier') && !a.includes('--quick'); }
const NO_DYNAMIC = process.argv.includes('--no-bus');   // framing-check pass: skip the dynamic phases
/** Which side of the integrator's fix commit this run is, stamped into meta.baselineKind so two
 *  result.json files can never be confused with each other. */
const BASELINE = flag('baseline', 'UNSTAMPED');
/** `--poses=a,f,g` — measure only these camera poses. The grounding audit covers the whole placed
 *  group regardless of pose, so re-grading three props after a re-spot costs 4 minutes, not 30. */
const POSE_ONLY = flag('poses', '') ? flag('poses', '').split(',').map((x) => x.trim()).filter(Boolean) : null;
/** `--addpose=px,pz,ax,az` (repeatable) — stand the camera somewhere the fixed table does not go,
 *  aimed at a prop that has just been re-spotted off-poses (e.g. a log pile moved to (107,2)).
 *  Same rig and the same census discipline as the built-in poses. */
const EXTRA_POSES = process.argv.filter((a) => a.startsWith('--addpose=')).map((a, i) => {
  const n = a.slice(10).split(',').map(Number);
  if (n.length !== 4 || n.some((v) => !Number.isFinite(v))) throw new Error(`bad --addpose=${a.slice(10)} (want px,pz,ax,az)`);
  return { key: `custom_${i + 1}_${n[2]}_${n[3]}`, p: [n[0], n[1]], aim: [n[2], n[3]], desc: `ad-hoc look at (${n[2]},${n[3]}) from (${n[0]},${n[1]})` };
});

const log = (...a) => console.error('[l3g]', ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const loadNow = () => ({ loadavg: os.loadavg().map((x) => +x.toFixed(1)), uptimeSec: Math.round(os.uptime()), cpus: os.cpus().length });
/** the SHA the bundle is compiled from — read at BUILD time, not aggregation time, because a shared
 *  branch keeps moving while a long measurement run is in progress. */
const gitSha = () => { try { return cp.execSync('git rev-parse HEAD', { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { return 'UNKNOWN'; } };
let shaAtBuild = 'NOT_CAPTURED';

// ───────────────────────────────────────────────────────────── camera poses (task spec)
// p = player teleport (x,z); aim = world point to face (yaw only, same maths as __WOW_DEBUG__.aimAt)
const POSES = [
  { key: 'a_spawn_vista', p: [-12, 52], aim: [0, 0], desc: 'spawn vista, looking at the abbey' },
  { key: 'b_abbey_plaza', p: [0, 22], aim: [0, -2], desc: 'abbey plaza, looking north up the nave axis' },
  { key: 'c_farmstead_well', p: [-60, 40], aim: [-66, 46], desc: 'farmstead looking at the well (farmPlots -72,42 +6,+4)' },
  { key: 'd_mine_portal', p: [8, -80], aim: [8, -95], desc: 'mine road approach, looking north at the portal' },
  { key: 'e_kobold_camp_a', p: [-8, -66], aim: [-14, -72], desc: 'looking at the kobold camp A pack' },
  { key: 'f_waygate', p: [2, 88], aim: [8, 95], desc: 'Goldshire road, looking south at the waygate arch' },
  { key: 'g_vineyard_defias', p: [70, 40], aim: [90, 44], desc: 'vineyard, looking at the Defias camp' },
];
const INTERIOR = [
  { key: 'h_abbey_interior_pewrow', p: [5.5, 8], aim: [6.1, -3], desc: 'nave interior (5.5,8) looking north at the pew row + transept altar' },
  { key: 'i_abbey_interior_altar', p: [4, 10], aim: [11.5, -3], desc: 'nave interior (4,10) toward the transept altar' },
];

/** A) re-export the real module, B) a loudly-named stub — so a peer file that has not landed yet
 *  can never turn the scratch build red (the harness then reports "FormaProps missing"). */
function writeShim(available) {
  const body = available
    ? `export { buildFormaProps } from '../../../src/world/FormaProps';\n`
    : `// STUB — src/world/FormaProps.ts was absent when this build was made.\n` +
      `export function buildFormaProps(_game: unknown): never {\n` +
      `  throw new Error('FORMA_PROPS_MISSING: src/world/FormaProps.ts not present at build time');\n` +
      `}\n`;
  if (!fs.existsSync(SHIM) || fs.readFileSync(SHIM, 'utf8') !== body) fs.writeFileSync(SHIM, body);
  return available ? 'real' : 'stub';
}

const assetsOnDisk = () => (fs.existsSync(MODELS) ? fs.readdirSync(MODELS).filter((f) => f.endsWith('.glb')) : []);

/** WAIT-FOR-ASSETS: block until every url in the placement table has a .glb, or the deadline. */
async function waitForAssets(wanted) {
  const deadline = Date.now() + WAIT_ASSETS_MIN * 60000;
  let missing = wanted.filter((u) => !fs.existsSync(path.join(MODELS, `${u}.glb`)));
  let waited = 0;
  while (missing.length && Date.now() < deadline) {
    log(`waiting on ${missing.length} missing .glb (${missing.join(', ')}) — ${Math.round((deadline - Date.now()) / 60000)} min of patience left`);
    await sleep(60000);
    waited += 1;
    missing = wanted.filter((u) => !fs.existsSync(path.join(MODELS, `${u}.glb`)));
  }
  return { missing, waitedMinutes: waited };
}

// ───────────────────────────────────────────────────────────── build
function buildOnce(attempt) {
  const args = ['vite', 'build', '--config', 'tools/forma/measure/vite.config.mts', '--outDir', DIST, '--emptyOutDir'];
  log(`vite build attempt ${attempt}: npx ${args.join(' ')}`);
  const r = spawnSync('npx', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 40 * 1024 * 1024 });
  const out = `${r.stdout || ''}${r.stderr || ''}`;
  if (r.status === 0) { log('build OK'); shaAtBuild = gitSha(); log(`build SHA (stamp): ${shaAtBuild.slice(0, 12)}`); return { ok: true, attempts: attempt, shaBuilt: shaAtBuild, tail: out.split('\n').slice(-6) }; }
  log(`build FAILED (exit ${r.status}):\n${out.split('\n').slice(-20).join('\n')}`);
  return { ok: false, attempts: attempt, tail: out.split('\n').slice(-20) };
}
/** A peer mid-edit in src is expected on a shared branch: wait 60 s, retry, max 6 attempts. */
async function buildWithRetry() {
  let last = { ok: false, attempts: 0, tail: [] };
  for (let round = 1; round <= 6; round++) {
    last = buildOnce(round);
    if (last.ok) return last;
    if (round < 6) { log('src is probably mid-edit under a peer — waiting 60 s'); await sleep(60000); }
  }
  return last;
}

// ───────────────────────────────────────────────────────────── my own static server
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.map': 'application/json',
  '.woff2': 'font/woff2', '.ico': 'image/x-icon',
};
function findEmittedHtml(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { const hit = findEmittedHtml(full); if (hit) return hit; }
    else if (e.name === 'measure.html') return full;
  }
  return null;
}
function streamFile(file, res) {
  res.writeHead(200, {
    'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'cache-control': 'no-store', 'content-length': String(fs.statSync(file).size),
  });
  fs.createReadStream(file).pipe(res);
}
/** `/models/*` is served from the LIVE public/models (an asset that lands mid-run is therefore
 *  picked up without a rebuild); everything else comes from the built dist. */
function requestHandler(dir, liveModels) {
  return (req, res) => {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    if (liveModels && /^\/models\/[\w.-]+$/.test(urlPath)) {
      const live = path.join(liveModels, path.basename(urlPath));
      if (fs.existsSync(live)) return streamFile(live, res);
    }
    let file = path.normalize(path.join(dir, urlPath === '/' ? '/index.html' : urlPath));
    if (!file.startsWith(dir)) { res.writeHead(403, { 'content-type': 'text/plain' }).end('403'); return; }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dir, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404, { 'content-type': 'text/plain' }).end(`404 ${urlPath}`); return; }
    streamFile(file, res);
  };
}
/** Bind one port and ACTUALLY await the listen event (a blocking poll would never see it — the
 *  event loop has to turn for `listening`/`error` to fire). */
function bindPort(dir, liveModels, port) {
  return new Promise((resolve, reject) => {
    const srv = http.createServer(requestHandler(dir, liveModels));
    const onErr = (e) => { srv.removeListener('listening', onOk); reject(e); };
    const onOk = () => { srv.removeListener('error', onErr); resolve(srv); };
    srv.once('error', onErr);
    srv.once('listening', onOk);
    srv.listen(port, '127.0.0.1');
  });
}
async function serve(dir, liveModels, ports) {
  for (const port of [...new Set(ports)]) {
    try {
      const srv = await bindPort(dir, liveModels, port);
      log(`static server: 127.0.0.1:${port} → ${dir} (live /models ← ${liveModels}) my pid ${process.pid}`);
      return { srv, port };
    } catch (e) {
      log(`port ${port} unavailable (${e && e.code}) — moving forward, never killing anyone else's`);
    }
  }
  throw new Error(`no free port in ${[...new Set(ports)].join(',')}`);
}

// ───────────────────────────────────────────────────────────── SwiftShader launch (one instance)
const LAUNCH_TASK_ARGS = ['--headless=new', '--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-first-run'];
const LAUNCH_ANGLE_ARGS = ['--headless=new', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-first-run'];
const EXTRA_ARGS = ['--disable-dev-shm-usage', '--enable-webgl', '--ignore-gpu-blocklist'];

async function probeRenderer(browser) {
  const ctx = await browser.newContext({ viewport: { width: 320, height: 240 } });
  const p = await ctx.newPage();
  await p.goto('about:blank');
  const r = await p.evaluate(() => {
    const c = document.createElement('canvas');
    const g = c.getContext('webgl2');
    if (!g) return null;
    const d = g.getExtension('WEBGL_debug_renderer_info');
    return d ? String(g.getParameter(d.UNMASKED_RENDERER_WEBGL)) : String(g.getParameter(g.RENDERER));
  });
  await ctx.close();
  return r;
}
async function launchSwiftShader() {
  for (const [label, args] of [['task-args', LAUNCH_TASK_ARGS], ['angle-args', LAUNCH_ANGLE_ARGS]]) {
    const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: args.concat(EXTRA_ARGS) });
    let renderer = null;
    try { renderer = await probeRenderer(browser); } catch (e) { renderer = `probe failed: ${e}`; }
    log(`launch (${label}) webgl renderer = ${renderer}`);
    if (renderer && /swiftshader|angle/i.test(renderer)) return { browser, renderer, argSet: label };
    log('   not SwiftShader — discarding this arg set');
    await browser.close();
  }
  throw new Error('WebGL2 via SwiftShader unavailable in /usr/bin/chromium — refusing to measure dishonestly');
}

// ───────────────────────────────────────────────────────────── pose measurement
async function measurePose(page, pose, opts = {}) {
  await page.evaluate(([px, pz, ax, az]) => window.__MEASURE__.pose(px, pz, ax, az), [pose.p[0], pose.p[1], pose.aim[0], pose.aim[1]]);
  const rig = await page.evaluate(([d, p]) => window.__MEASURE__.orbit(d, p), [ORBIT_DIST, ORBIT_PITCH]);
  const simStart = await page.evaluate(() => window.__MEASURE__.sample().simTime);
  await page.evaluate(([f, cap]) => window.__MEASURE__.advance(f, cap), [SETTLE_FRAMES, FRAME_CAP_MS]);
  const census = await page.evaluate(([reads, spacing, cap]) => window.__MEASURE__.census(reads, spacing, cap), [CENSUS_READS, FRAME_SPACING, FRAME_CAP_MS]);
  const s = await page.evaluate(() => window.__MEASURE__.sample());
  let shot = null;
  if (opts.shot) { shot = opts.shot; await page.screenshot({ path: shot, type: 'jpeg', quality: 90 }); }
  return {
    pose: pose.key, desc: pose.desc,
    // ── clock-free census: state the capture pose + tier, never a rate ──
    triangles: census.triangles, calls: census.calls, frame: census.frame,
    trianglesRange: [census.trianglesMin, census.trianglesMax], callsRange: [census.callsMin, census.callsMax],
    geometries: s.geometries, textures: s.textures, programs: s.programs,
    backingStore: s.backingStore, renderScale: s.renderScale, tier: s.tier, grass: s.grass, lowFx: s.lowFx, far: s.far,
    // ── FRAME clock: how long the pose was held ──
    settle_frames: SETTLE_FRAMES, census_frames: CENSUS_READS * FRAME_SPACING, census_reads: CENSUS_READS,
    // ── SIM clock: game.time (dt-clamped) elapsed across the pose hold ──
    pose_hold_sim_s: Number(((s.simTime || 0) - (simStart || 0)).toFixed(2)), simTime: s.simTime,
    camera: s.camera, orbit: rig, playerAfter: s.player, scene: s.scene, props: s.props, shot,
  };
}
const dlt = (a, b) => a - b;

// ───────────────────────────────────────────────────────────── one boot = one tier
async function runTier(browser, url, tier, { shots, propsAvailable, expectedInstances }) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const consoleErrors = [], pageErrors = [], warns = [], missingWarn = [], reqFail = [], modelsNet = [];
  page.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error') consoleErrors.push(t);
    if (m.type() === 'warning') {
      const hit = /could not load \/models\/([\w.-]+)\.glb/.exec(t);
      if (hit) missingWarn.push(hit[1]); else warns.push(t);
    }
  });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('requestfailed', (r) => reqFail.push(`${r.url()} :: ${(r.failure() && r.failure().errorText) || '?'}`));
  page.on('response', (r) => {
    const u = r.url();
    if (/\/models\/.*\.glb$/.test(u)) modelsNet.push({ url: u.replace(/^https?:\/\/[^/]+/, ''), status: r.status() });
  });

  const target = `${url}?tier=${tier}`;
  log(`[${tier}] goto ${target}`);
  const t0 = Date.now();
  await page.goto(target, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('!!(window.__MEASURE__ && window.__MEASURE__.ready)', null, { timeout: 300000 });
  const boot = await page.evaluate(() => ({
    game_boot_ms_wall: window.__MEASURE__.bootMsWall,
    webglRenderer: window.__MEASURE__.webglRenderer,
    tier: window.__MEASURE__.tier(), phase: window.__MEASURE__.phase(), debugApi: window.__MEASURE__.debugApi(),
    // game.quality carries a governor `fps` field — NOT reported (inadmissible at this load average)
    qualityAtBoot: (() => { const q = window.__MEASURE__.quality(); delete q.fps; return q; })(),
    scene: window.__MEASURE__.scene(),
  }));
  // the real first-gesture click: dismisses the parchment boot card (and un-overlaps the shots)
  await page.mouse.click(640, 360);
  await page.waitForTimeout(1000);
  await page.waitForFunction('window.__MEASURE__.sample().frame > 3', null, { timeout: 300000 });
  const toFirstFrameMsWall = Date.now() - t0;   // WALL clock: cold start incl. shader compiles — never a frame rate
  log(`[${tier}] first rendered frame ${toFirstFrameMsWall} ms wall after goto · game boot ${boot.game_boot_ms_wall} ms wall · tier=${boot.tier} phase=${boot.phase}`);

  let poses = QUICK ? POSES.slice(0, 2) : POSES;
  if (EXTRA_POSES.length) poses = poses.concat(EXTRA_POSES);
  if (POSE_ONLY) {
    const pick = poses.filter((p) => POSE_ONLY.some((k) => p.key === k || p.key.startsWith(k + '_') || k === p.p.join(',')));
    if (!pick.length) throw new Error(`--poses=${POSE_ONLY} matched nothing; keys are ${POSES.map((p) => p.key).join(',')}`);
    poses = pick;
    log(`pose filter active: ${pick.map((p) => p.key).join(', ')}`);
  }
  const out = { url: target, boot, to_first_frame_ms_wall: toFirstFrameMsWall, consoleErrors, pageErrors, warns, missingWarn, reqFail, modelsNet, phases: {} };

  // phase 1 — BEFORE: the same poses with no Forma props in the scene at all
  log(`[${tier}] BEFORE pass (${poses.length} poses × ${CENSUS_READS} census reads)`);
  out.phases.before = {};
  for (const pose of poses) out.phases.before[pose.key] = await measurePose(page, pose);

  // phase 2 — THE WIRING, exactly as docs/FORMA_PLACEMENT.md §1 prescribes
  let addProps = null, propsError = null;
  if (propsAvailable) {
    log(`[${tier}] applying wiring: const fp = buildFormaProps(game); if (fp) game.scene.add(fp)`);
    try {
      addProps = await page.evaluate((e) => window.__MEASURE__.addProps(e), expectedInstances ?? null);
      log(`[${tier}]   ${addProps.instances} instances / ${addProps.meshes} meshes under formaProps`);
    } catch (e) { propsError = String(e); log(`[${tier}]   wiring FAILED: ${propsError}`); }
  } else {
    propsError = 'FormaProps missing — src/world/FormaProps.ts was absent at build time (wiring skipped)';
    log(`[${tier}]   ${propsError}`);
  }
  out.addProps = addProps;
  out.propsError = propsError;

  // phase 3 — AFTER: the same poses with the props in
  log(`[${tier}] AFTER pass`);
  out.phases.after = {};
  for (const pose of poses) {
    const shot = shots ? path.join(SHOTS, `${pose.key}_after.jpg`) : null;
    out.phases.after[pose.key] = await measurePose(page, pose, { shot });
  }
  if (shots && tier === 'full' && !QUICK) {
    out.interior = {};
    for (const pose of INTERIOR) {
      out.interior[pose.key] = await measurePose(page, pose, { shot: path.join(SHOTS, `${pose.key}_after.jpg`) });
    }
  }

  // grounding + wall-collision audit of every placed instance (Box3 vs the game's own heightAt)
  out.audit = await page.evaluate(() => window.__MEASURE__.groundAudit());
  // count every grounding failure mode, not just the two a naive float test sees (see README)
  const offGround = (out.audit || []).filter((a) => a.floatCm > FLOAT_FLAG_CM || a.sinkCm > SINK_FLAG_CM
    || -(a.floatCm | 0) > BURY_FLAG_CM || -(a.sinkCm | 0) > BURY_FLAG_CM).length;
  log(`[${tier}] grounding audit: ${offGround}/${(out.audit || []).length} instances not seated on the ground under their own footprint`);

  // phase 4 (full boot only) — the DYNAMIC paths, on the already-filled group (--no-bus skips them)
  if (tier === 'full' && addProps && !NO_DYNAMIC) {
    log('[full] bus_minimal — emit the quality.tier bus event to "minimal" (no viewport/far change)');
    const before = await page.evaluate(() => window.__MEASURE__.propsVisibility());
    out.busEmit = await page.evaluate(() => window.__MEASURE__.busTier('minimal'));
    await page.waitForTimeout(800);
    const after = await page.evaluate(() => window.__MEASURE__.propsVisibility());
    out.busVisibility = {
      before, after,
      visibleBefore: before ? before.filter((v) => v.visible).length : null,
      visibleAfter: after ? after.filter((v) => v.visible).length : null,
    };
    out.phases.bus_minimal = {};
    for (const pose of poses) out.phases.bus_minimal[pose.key] = await measurePose(page, pose);

    if (WITH_GOVERNOR) {
      log('[full] governor_minimal — the real Game.setTier("minimal") (viewport ×0.65 + far 260 + bus)');
      out.setTierCall = await page.evaluate(() => window.__MEASURE__.forceTier('minimal'));
      await page.waitForTimeout(1000);
      out.phases.governor_minimal = {};
      for (const pose of poses) out.phases.governor_minimal[pose.key] = await measurePose(page, pose);
    }
  }

  await ctx.close();
  out.loadAtEnd = loadNow();
  return out;
}


// ───────────────────────────────────────────────────────────── aggregation
function totalsFor(run, phaseKey) {
  const before = run.phases.before, after = run.phases[phaseKey];
  if (!before || !after) return null;
  const keys = Object.keys(after);
  const rows = keys.map((k) => ({ k, tri: dlt(after[k].triangles, before[k].triangles), calls: dlt(after[k].calls, before[k].calls) }));
  const sum = (f) => rows.reduce((s, x) => s + f(x), 0);
  const worst = (f) => rows.reduce((m, x) => (f(x) > f(m) ? x : m), rows[0]);
  const worstTri = worst((x) => x.tri), worstCalls = worst((x) => x.calls);
  const any = after[keys[0]];
  const g = any.props || {};
  return {
    triangles: Math.round(sum((x) => x.tri)),
    calls: Math.round(sum((x) => x.calls)),
    objects: g.instances ?? 0,
    meshes: g.meshes ?? 0,
    triangles_mean_per_pose: Math.round(sum((x) => x.tri) / keys.length),
    triangles_max_pose: Math.max(...keys.map((k) => dlt(after[k].triangles, before[k].triangles))),
    triangles_worst_pose: worstTri.k, triangles_worst_pose_delta: worstTri.tri,
    calls_worst_pose: worstCalls.k, calls_worst_pose_delta: worstCalls.calls,
    pose_sum: Math.round(sum((x) => x.tri)), pose_sum_calls: Math.round(sum((x) => x.calls)),
    prop_triangles_as_placed: g.triangles ?? 0,
    prop_triangles_onscreen_at_first_pose: g.visibleTriangles ?? 0,
    prop_nodes: g.objects ?? 0,
    geometries: any.geometries, textures: any.textures, programs: any.programs,
    renderScale: any.renderScale, far: any.far, backingStore: any.backingStore,
  };
}
/** Which single .glb costs what: the entry reports every placed instance (name = the placement
 *  table's `tag`), so joining back to the table gives a per-asset triangle/mesh census — the number
 *  a Director needs to decide which prop to trim. */
function perAssetCost(run, table) {
  if (!run || !run.addProps || !run.addProps.perInstance || !table) return null;
  const byTag = new Map(table.rows.map((r) => [r.tag, r]));
  const agg = {};
  for (const inst of run.addProps.perInstance) {
    const row = byTag.get(inst.tag);
    const url = row ? row.url : '(unmatched tag)';
    const a = agg[url] || (agg[url] = { url, minTier: row ? row.minTier : '?', instances: 0, meshes: 0, triangles: 0, nodes: 0, meshes_each: inst.meshes, triangles_each: inst.triangles });
    a.instances++; a.meshes += inst.meshes; a.triangles += inst.triangles; a.nodes += inst.objects;
  }
  return Object.values(agg).sort((x, y) => y.triangles - x.triangles);
}
function perPoseTable(run, phaseKey) {
  const before = run.phases.before, after = run.phases[phaseKey];
  if (!before || !after) return null;
  const out = {};
  for (const k of Object.keys(after)) {
    const a = after[k], b = before[k];
    out[k] = {
      triangles: a.triangles, calls: a.calls,
      geometries: a.geometries, textures: a.textures, programs: a.programs,
      before: { triangles: b.triangles, calls: b.calls, geometries: b.geometries, textures: b.textures },
      delta_vs_before: { triangles: dlt(a.triangles, b.triangles), calls: dlt(a.calls, b.calls), geometries: dlt(a.geometries, b.geometries), textures: dlt(a.textures, b.textures) },
      trianglesRange: a.trianglesRange, callsRange: a.callsRange,
      settle_frames: a.settle_frames, census_frames: a.census_frames, pose_hold_sim_s: a.pose_hold_sim_s,
      camera: a.camera, playerAfter: a.player,
      propMeshesVisibleInTree: a.props ? a.props.visibleMeshes : 0,
      sceneObjects: a.scene ? a.scene.objects : null,
      shot: a.shot,
    };
  }
  return out;
}

// ───────────────────────────────────────────────────────────── main
/** `--selftest`: exercise the two static parsers (placement table + wall bands) with no build, no
 *  browser and no port — the parsers read live src, so this proves the audit's joins are honest. */
if (process.argv.includes('--selftest')) {
  const t = readPlacementTable(); const w = parseWallBands();
  if (!t) { console.error('selftest: could not read the placement table'); process.exit(1); }
  const unresolved = t.rows.filter((r) => r.x === null || r.z === null);
  console.log(`selftest: ${t.rows.length} placement rows (${t.rows.length - unresolved.length} with resolved x/z), ${t.urls.length} unique urls, ${w.length} wall bands`);
  for (const r of t.rows) console.log(`   ${(r.url + ' ').padEnd(22)} x=${String(r.x).padStart(7)} z=${String(r.z).padStart(7)} rotY=${String(r.rotY).padStart(7)} yOff=${String(r.yOff).padStart(5)}  min=${r.minTier.padEnd(8)} ${r.x === null ? 'UNRESOLVED from: ' + r.xExpr : ''}`);
  console.log('   band labels:', [...new Set(w.map((b) => b.label))].join(' | '));
  process.exit(0);
}
(async () => {
  fs.mkdirSync(SCRATCH, { recursive: true });
  fs.mkdirSync(SHOTS, { recursive: true });
  const loadAtStart = loadNow();
  log(`host context (not a measurement): ${JSON.stringify(loadAtStart)}`);

  const table = readPlacementTable();
  const propsAvailable = !!table;
  const shimKind = writeShim(propsAvailable);
  log(`FormaProps.ts ${propsAvailable ? `PRESENT (${table.rows.length} placement rows, ${table.urls.length} unique .glb)` : 'MISSING'} → shim=${shimKind}`);

  const wanted = table ? table.urls : [];
  const assetWait = wanted.length ? await waitForAssets(wanted) : { missing: [], waitedMinutes: 0 };
  const present = assetsOnDisk();
  log(`public/models: ${present.length} .glb; still missing for the table: ${assetWait.missing.length ? assetWait.missing.join(', ') : 'none'}`);

  let buildInfo = { ok: true, skipped: true, attempts: 0, tail: ['--skip-build: reusing existing dist'] };
  if (!SKIP_BUILD) {
    buildInfo = await buildWithRetry();
    if (!buildInfo.ok) {
      console.error(JSON.stringify({ error: 'BUILD_RED', detail: 'vite build failed on 6 attempts — src is broken under a peer, or the scratch entry does not resolve', tail: buildInfo.tail }, null, 1));
      process.exit(2);
    }
  }
  const html = findEmittedHtml(DIST);
  if (!html) { console.error(JSON.stringify({ error: 'NO_HTML_IN_DIST', dist: DIST }, null, 1)); process.exit(2); }
  const rel = '/' + path.relative(DIST, html).split(path.sep).join('/');
  const { srv, port } = await serve(DIST, MODELS, [PORT0, PORT0 + 1, PORT0 + 2, PORT0 + 3, PORT0 + 4, PORT0 + 5, 4320, 4321, 4322]);
  const url = `http://127.0.0.1:${port}${rel}`;

  let browser = null;
  const runs = {};
  let renderer = null, argSet = null;
  const started = Date.now();
  try {
    const ls = await launchSwiftShader();
    browser = ls.browser; renderer = ls.renderer; argSet = ls.argSet;
    for (const tier of TIERS) {
      runs[tier] = await runTier(browser, url, tier, { shots: !NO_SHOTS && tier === TIERS[0], propsAvailable, expectedInstances: table ? table.instancesAt(tier) : null });
    }
  } finally {
    if (browser) { try { await browser.close(); log('chromium closed (finally)'); } catch (e) { log('browser.close failed', e); } }
    try { srv.close(); log('static server closed'); } catch (e) { log('srv.close failed', e); }
  }

  // ── assemble
  const wallBands = parseWallBands();
  const perTier = {};
  for (const tier of TIERS) {
    const run = runs[tier];
    if (!run) continue;
    perTier[tier] = {
      per_pose: perPoseTable(run, 'after'),
      per_pose_before: Object.fromEntries(Object.entries(run.phases.before).map(([k, v]) => [k, {
        triangles: v.triangles, calls: v.calls, geometries: v.geometries, textures: v.textures, trianglesRange: v.trianglesRange, camera: v.camera,
      }])),
      totals_added: totalsFor(run, 'after'),
      wiring: { addProps: run.addProps, error: run.propsError, expectedInstances: table ? table.instancesAt(tier) : null, per_asset_cost: perAssetCost(run, table) },
      collision_audit: gradeAudit(run.audit, table, wallBands, AUDIT_TH),
      boot: { to_first_frame_ms_wall: run.to_first_frame_ms_wall, game_boot_ms_wall: run.boot.game_boot_ms_wall, tierAtBoot: run.boot.tier, qualityAtBoot: run.boot.qualityAtBoot, sceneBeforeProps: run.boot.scene },
      consoleErrors: run.consoleErrors, pageErrors: run.pageErrors, warns: run.warns, reqFail: run.reqFail,
      modelsNet: run.modelsNet, loadAtEnd: run.loadAtEnd,
    };
    if (run.phases.bus_minimal) {
      perTier.bus_minimal = {
        per_pose: perPoseTable(run, 'bus_minimal'),
        totals_added: totalsFor(run, 'bus_minimal'),
        delta_note: 'Same FULL boot, props already placed: `before` = that boot pre-wiring at tier full. Only game.bus.emit("quality.tier",{tier:"minimal"}) was emitted — render scale and far plane deliberately UNCHANGED, so this isolates the prop-hiding lever.',
        visibility: run.busVisibility,
      };
    }
    if (run.phases.governor_minimal) {
      perTier.governor_minimal = {
        per_pose: perPoseTable(run, 'governor_minimal'),
        totals_added: totalsFor(run, 'governor_minimal'),
        delta_note: 'Same FULL boot, stepped with the real Game.setTier("minimal"): viewport ×0.65 + far 260 + the quality.tier bus event. This is what a live SwiftShader session ends up rendering.',
        setTierCall: run.setTierCall,
      };
    }
  }

  const netFail = TIERS.flatMap((t) => (runs[t] ? runs[t].modelsNet.filter((m) => m.status >= 400).map((m) => path.basename(m.url, '.glb')) : []));
  const missingAssets = [...new Set([
    ...assetWait.missing,
    ...TIERS.flatMap((t) => (runs[t] ? runs[t].missingWarn : [])),
    ...netFail,
  ])];

  const shots = [];
  for (const tier of TIERS) {
    const run = runs[tier];
    if (!run) continue;
    for (const [phase, bag] of [['after', run.phases.after], ['interior', run.interior], ['bus_minimal', run.phases.bus_minimal], ['governor_minimal', run.phases.governor_minimal]]) {
      for (const v of Object.values(bag || {})) {
        if (v.shot) shots.push({ tier, phase, pose: v.pose, file: v.shot, bytes: fs.existsSync(v.shot) ? fs.statSync(v.shot).size : 0 });
      }
    }
  }

  const result = {
    meta: {
      tool: 'tools/forma/measure/scene_measure.cjs', scratchEntry: 'tools/forma/measure/entry.ts', when: new Date().toISOString(),
      /** SHA the DIST BUNDLE was built from (container-wide stamping policy). Captured right after
       *  the vite build, not at aggregation time, because a shared branch moves under a long run. */
      shaBuilt: shaAtBuild, shaBuiltShort: shaAtBuild.slice(0, 7),
      buildClass: 'branch build via scratch measure bundle (lane entry.ts mirrors main.ts; NOT merged main)',
      commitReadonly: spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim(),
      branchReadonly: spawnSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim(),
      wiringDoc: 'docs/FORMA_PLACEMENT.md §1', dist: DIST, url, port,
      chromium: '/usr/bin/chromium', launchArgSet: argSet, webglRenderer: renderer, viewport: '1280x720',
      census: `${CENSUS_READS} renderer.info reads × median, spaced ${FRAME_SPACING} rendered frames; ${SETTLE_FRAMES}-frame camera settle; per-wait wall cap ${FRAME_CAP_MS} ms`,
      poseRig: `follow-camera orbit fixed at camDist ${ORBIT_DIST} / camPitch ${ORBIT_PITCH} rad for every pose (game defaults 7.4 / 0.2 park the camera inside the abbey gate gantry at the plaza pose); indoors the game re-clamps its own arm, so the interior shots use the game rig`,
      fpsPolicy: 'NO fps measured or reported (coordinator ruling msg_dbf28f453efd: on-host wall-clock rates are inadmissible at this load average — fps is owned by the Daytona perf lanes). Poses settle by RENDERED FRAME COUNT.',
      governor: 'PINNED by the scratch entry for the static tiers (a starved SwiftShader run would step game.quality.tier mid-census); the dynamic path is measured deliberately as bus_minimal / governor_minimal',
      propsAvailable, shimKind,
      placementRows: table ? table.rows.length : 0,
      expectedAssets: wanted, assetsOnDisk: present,
      assetsAtEnd: assetsOnDisk(),   // drift check: an asset that lands mid-run arrives late for the earlier tiers
      expectedInstancesPerTier: table ? { full: table.instancesAt('full'), low: table.instancesAt('low'), minimal: table.instancesAt('minimal') } : null,
      asset_wait_min_wall: assetWait.waitedMinutes, build: buildInfo,
      hostContextNotAMeasurement: { atStart: loadAtStart, atEnd: loadNow(), note: 'uptime/loadavg only — context, never a proxy for fps' },
      duration_s_wall: Math.round((Date.now() - started) / 1000),
      /** Clock labels live in the KEY NAMES (coordinator ruling msg_61e667227fd6): *_wall = host
       *  performance.now/Date, *_frames = renderer.info.render.frame counter, *_sim_s = game.time
       *  (dt-clamped). renderer.info census values are clock-free and carry capture pose + tier. */
      baselineKind: `${BASELINE} — commit under test is meta.commitReadonly; PRE-FIX = before the integrator's merge pass / pew-row move / waygate sink (5bff565), POST-FIX = at or after it`,
      auditThresholdsCm: { floatFlag: FLOAT_FLAG_CM, sinkFlag: SINK_FLAG_CM, buryFlag: BURY_FLAG_CM, slopeSpreadFlag: SLOPE_FLAG_CM },
      clockLegend: {
        _wall: 'host wall clock (performance.now / Date.now): page boot, first frame after goto, async asset-fill await, harness duration. Durations ONLY — never converted into a frame rate.',
        _frames: 'renderer.info.render.frame counter: how many REAL frames a pose was held / the census spaced by. Clock-free.',
        _sim_s: 'window.__game.time: dt-CLAMPED accumulated game time across a pose hold. Frame-rate independent by construction.',
        'clock-free': 'renderer.info triangles/calls/geometries/textures + screenshot bytes: reported with capture pose + tier + render scale, no clock attached.',
        omitted: 'NO fps/frame-time anywhere in this file (inadmissible on this host at load average ~70-110; fps belongs to the Daytona perf lanes). game.quality.fps is explicitly stripped from every snapshot.',
      },
      status: missingAssets.length ? 'PARTIAL' : 'COMPLETE',
    },
    per_tier: perTier,
    totals_added: Object.fromEntries(Object.entries(perTier).map(([k, v]) => [k, v.totals_added])),
    missing_assets: missingAssets,
    grounding_and_collision_flags: Object.entries(perTier).flatMap(([tier, t]) =>
      (t.collision_audit || []).filter((a) => a.flags.length).map((a) => ({ tier, url: a.url, tag: a.tag, at: [a.x, a.z], center: a.center, yOff: a.yOff, baseBuriedCm: a.baseBuriedCm, footAirGapCm: a.footAirGapCm, join_stale: a.join_stale, join_drift_m: a.join_drift_m, flags: a.flags }))),
    wall_bands_parsed: wallBands.length,
    screenshots: shots,
  };
  fs.writeFileSync(RESULT, JSON.stringify(result, null, 1));

  // ── stdout: JSON blob, then the human table
  console.log(JSON.stringify({
    per_tier: Object.fromEntries(Object.entries(perTier).map(([k, v]) => [k, { per_pose: v.per_pose, totals_added: v.totals_added }])),
    totals_added: result.totals_added, missing_assets: missingAssets, status: result.meta.status,
  }, null, 1));

  const k = (n) => (typeof n === 'number' ? (Math.abs(n) >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${n}`) : '–');
  const sgn = (n) => (n >= 0 ? `+${k(n)}` : `-${k(Math.abs(n))}`);
  const L = ['', '═══ L3G AGGREGATE FORMA SCENE CENSUS — headless SwiftShader WebGL2, 1280×720 ═══',
    `webgl        : ${renderer}`,
    `target       : ${url}   (dist ${DIST})`,
    `status       : ${result.meta.status}   harness duration ${result.meta.duration_s_wall}s (WALL clock, not a rate)   build attempts ${buildInfo.attempts}`,
    `placement    : ${result.meta.placementRows} rows · expected instances full/low/minimal ${JSON.stringify(result.meta.expectedInstancesPerTier)}`,
    `wiring       : ${TIERS.map((t) => `${t}=${runs[t] && runs[t].addProps ? `${runs[t].addProps.instances}/${table ? table.instancesAt(t) : '?'}` : 'ERR'}`).join('   ')}`,
    `assets       : ${present.length} .glb on disk · missing: ${missingAssets.length ? missingAssets.join(', ') : 'none'}`,
    `fps policy   : ${result.meta.fpsPolicy}`, ''];
  for (const [tier, t] of Object.entries(perTier)) {
    L.push(`── ${tier} ${t.delta_note ? '· ' + t.delta_note : ''} ──`);
    L.push('   (clock-free renderer.info medians; capture = this pose × this tier × renderScale/far in the totals line; poses held SETTLE_FRAMES + reads×spacing FRAMES, hold length in sim_s per pose in result.json)');
    L.push('pose                          tris  before →   after       Δtris    calls  b→   a   Δcalls     geo  tex');
    for (const [name, v] of Object.entries(t.per_pose || {})) {
      const dl = v.delta_vs_before;
      L.push(name.padEnd(28) + k(v.before.triangles).padStart(8) + ' →' + k(v.triangles).padStart(9) + sgn(dl.triangles).padStart(10) +
        String(v.before.calls).padStart(8) + '→' + String(v.calls).padStart(5) + sgn(dl.calls).padStart(7) +
        String(v.geometries).padStart(7) + String(v.textures).padStart(5));
    }
    const tt = t.totals_added || {};
    L.push(`   Σ Δtris across poses = ${tt.triangles}   Σ Δcalls = ${tt.calls}   mean Δtris/pose = ${tt.triangles_mean_per_pose}`);
    L.push(`   worst-pose Δtris = +${tt.triangles_worst_pose_delta} @ ${tt.triangles_worst_pose}   worst-pose Δcalls = +${tt.calls_worst_pose_delta} @ ${tt.calls_worst_pose}`);
    L.push(`   totals_added: objects=${tt.objects} meshes=${tt.meshes} prop triangles as placed=${tt.prop_triangles_as_placed} (${tt.prop_nodes} nodes) · geometries +${tt.geometries} textures +${tt.textures} · renderScale ${tt.renderScale} far ${tt.far}`);
    L.push('');
  }
  const firstTier = TIERS[0];
  const costs = perTier[firstTier] && perTier[firstTier].wiring.per_asset_cost;
  if (costs && costs.length) {
    L.push(`── per-asset cost (${firstTier} boot, as placed) ──`);
    L.push('   .glb                      minTier   inst   meshes   tris   tris/inst   prims/inst');
    for (const c of costs) {
      L.push(`   ${c.url.padEnd(26)} ${String(c.minTier).padEnd(9)} ${String(c.instances).padStart(4)} ${String(c.meshes).padStart(7)} ${String(c.triangles).padStart(7)} ${String(Math.round(c.triangles / c.instances)).padStart(10)} ${String(Math.round(c.meshes / c.instances)).padStart(11)}`);
    }
    L.push('');
  }
  const flags = result.grounding_and_collision_flags.filter((f) => f.tier === firstTier);
  L.push(`── grounding / wall-collision audit (${result.wall_bands_parsed} wall bands parsed out of World.ts) ──`);
  if (!flags.length) L.push('   clean: no float, no sink, no wall-band intersection');
  for (const f of flags) {
    // the table's x/z and the measured bbox centre should agree; if they don't, say so out loud
    const where = f.at[0] == null ? `placed@(${f.center})`
      : (f.join_stale ? `table(${f.at}) but placed@(${f.center}) — ${f.join_drift_m} m apart, CHECK THE PARSER` : `at(${f.at})`);
    L.push(`   ${String(f.url).padEnd(24)} ${String(where).padEnd(44)} ${f.flags.join('  +  ')}`);
  }
  L.push('');
  L.push('screenshots (1280×720 JPEG q90):');
  for (const s of shots) L.push(`   ${s.file}  ${(s.bytes / 1024).toFixed(0)} kB  [${s.tier}/${s.phase}]`);
  L.push(`result.json: ${RESULT}`);
  console.log(L.join('\n'));
  process.exit(0);
})().catch(async (e) => {
  log('FATAL', e && e.stack ? e.stack : String(e));
  console.error(JSON.stringify({ error: 'HARNESS_FAILED', detail: String(e && e.message ? e.message : e) }, null, 1));
  process.exit(1);
});
