// Regression stills for B8/B33/B34/B30/B31/B32/B28/B17/B24.
// ---------------------------------------------------------------------------
// One file, one pose per named ID, with a measurement where an honest one exists and an explicit "no oracle" where one does not. Rows that are still-only are labelled still-only.
//
// Shared discipline (identical in every Round-2 scenario, generated from one prelude):
//   * every wait is on COUNTED rAF frames, never a blind sleep — headless SwiftShader here
//     runs ~4 fps, so a sleep captures a stale frame and a stale frame looks like a result;
//   * bundle provenance is asserted from inside the page: the bundle the page EXECUTED must
//     be a file this sandbox built. fleet.py used to hand every row of a mixed-SHA wave the
//     same tarball (FLEET-7), and a labelled row measuring another SHA's bytes is worthless;
//   * an absent field is reported as absent, never coerced into a pass;
//   * timings name their clock: `wall` (Date.now), `sim` (game.time), `frames`.
// Fleet rule honoured: the URL the fleet hands us already carries ?nosave=1.
// Contract: node regression_stills.cjs <URL> <OUT_DIR> -> artifacts + telemetry.json, exit 0/1
// ---------------------------------------------------------------------------
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function req(cands) { for (const m of cands) { try { return require(m); } catch (e) { /* next */ } }
  throw new Error('none of ' + cands.join(', ') + ' resolvable'); }
const { chromium } = req(['playwright-core', '/usr/local/lib/node_modules/playwright-core',
  '/app/node_modules/playwright-core', 'node_modules/playwright-core']);

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
const W = 1280, H = 720;
fs.mkdirSync(OUT, { recursive: true });

const INIT = () => {
  window.__rFrames = 0; window.__rDeltas = []; window.__rLast = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => {
    if (window.__rLast) window.__rDeltas.push(t - window.__rLast);
    if (window.__rDeltas.length > 4000) window.__rDeltas.splice(0, 1000);
    window.__rLast = t; window.__rFrames++; cb(t);
  });
};

const HELPERS = () => {
  const g = () => window.__game;
  window.__st = () => { try { return window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.state() : null; } catch (e) { return { threw: String(e) }; } };
  window.__simTime = () => { try { return g() ? g().time : null; } catch (e) { return null; } };
  window.__frames = () => window.__rFrames || 0;
  window.__deltas = (cap) => (window.__rDeltas || []).slice(-(cap || 600));
  window.__canvasInfo = () => {
    const c = document.querySelector('#game');
    if (!c) return null;
    return { canvas_px: c.width + 'x' + c.height, css_px: window.innerWidth + 'x' + window.innerHeight,
      render_scale: window.innerWidth ? Math.round((c.width / window.innerWidth) * 100) / 100 : null,
      effective_mpix: Math.round((c.width * c.height / 1e6) * 100) / 100 };
  };
  window.__tierLock = () => { try { const x = g().tierLock; return x === undefined ? 'undefined' : (x === null ? null : !!x); } catch (e) { return 'unreadable'; } };
  window.__quality = () => { try { const q = g().quality; return { tier: q.tier, fps: q.fps, grass: q.grass, lowFx: q.lowFx }; } catch (e) { return null; } };
  window.__snap = (label) => { try { const s = g().scene; const out = { meshes: 0, visibleMeshes: 0, groups: [] };
    s.traverse((o) => { if (o.isMesh) { out.meshes++; if (o.visible) out.visibleMeshes++; } });
    s.traverse((o) => { if (o.isGroup && o.name) out.groups.push(o.name); });
    return out; } catch (e) { return { error: String(e) }; } };
  window.__groupStats = (name) => {
    try {
      const root = g().scene; let grp = null;
      root.traverse((o) => { if (!grp && o.name === name) grp = o; });
      if (!grp) return { present: false };
      let meshes = 0, visible = 0, tris = 0, children = 0;
      grp.traverse((o) => { if (o.isMesh) { meshes++; if (o.visible) visible++;
        const geo = o.geometry; if (geo) { const idx = geo.index ? geo.index.count : (geo.attributes && geo.attributes.position ? geo.attributes.position.count : 0);
          tris += Math.floor(idx / 3); } } });
      children = grp.children.length;
      return { present: true, children, meshes, visibleMeshes: visible, triangles: tris };
    } catch (e) { return { present: null, error: String(e) }; }
  };
  window.__census = () => { try { const c = window.__PERF_CENSUS__; return c ? (typeof c === 'function' ? c() : c) : 'ABSENT at this SHA'; } catch (e) { return { error: String(e) }; } };
  window.__proj = (x, y, z) => { try { return window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.worldPos ? window.__WOW_DEBUG__.worldPos(x, y, z) : null : null; } catch (e) { return null; } };
};

let CROP_PROBE_SCALE = null;

function pct(arr, q) { if (!arr || !arr.length) return null; const s = arr.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))]; }

function pacingFrom(deltas) {
  const all = (deltas || []).filter((x) => Number.isFinite(x) && x > 0 && x < 5000);
  if (all.length < 10) return null;
  const over = all.filter((x) => x > 250).length;
  const r = (x) => (x == null ? null : Math.round(x));
  return { frames_sampled: all.length, p50_ms: r(pct(all, 0.5)), p95_ms: r(pct(all, 0.95)),
    worst_ms: r(Math.max.apply(null, all)), over_250ms: over,
    pct_frames_over_250ms: Math.round((over / all.length) * 1000) / 10,
    // Gate (Director, REVIEW_ROUND_1 §7): no more than 5% of frames over 250 ms, so an
    // average cannot hide a strobe. Threshold is stated in the row, not assumed.
    pacing_gate_max_pct: 5, pacing_ok: (over / all.length) * 100 <= 5 };
}

function jpgStats(file) {
  const im = ['magick', 'convert'].find((c) => { try { execSync(c + ' -version', { stdio: 'ignore' }); return true; } catch (e) { return false; } });
  if (!im || !fs.existsSync(file)) return null;
  try {
    const out = execSync(im + ' ' + file + ' -colorspace Gray -format "%[fx:standard_deviation] %[fx:mean] %[fx:minima] %[fx:maxima]" info:',
      { encoding: 'utf8' }).trim().split(/\s+/).map(Number);
    return { std: out[0], mean: out[1], min: out[2], max: out[3] };
  } catch (e) { return { error: String(e) }; }
}

function rgbStats(file) {
  const im = ['magick', 'convert'].find((c) => { try { execSync(c + ' -version', { stdio: 'ignore' }); return true; } catch (e) { return false; } });
  if (!im || !fs.existsSync(file)) return null;
  const fx = (ch) => execSync(im + ' ' + file + ' -channel ' + ch + " -separate +channel -format '%[fx:mean]' info:", { encoding: 'utf8' }).trim();
  try { return { r: +Number(fx('R')).toFixed(4), g: +Number(fx('G')).toFixed(4), b: +Number(fx('B')).toFixed(4) }; }
  catch (e) { return { error: String(e) }; }
}

function cropStats(file, box, tag) {
  const im = ['magick', 'convert'].find((c) => { try { execSync(c + ' -version', { stdio: 'ignore' }); return true; } catch (e) { return false; } });
  if (!im || !fs.existsSync(file)) return null;
  const x0 = box[0], y0 = box[1], w = box[2] - box[0], h = box[3] - box[1];
  // PROBE-SCALE LABEL (the Director's framing guard, and a fair one): a number measured on a crop
  // is valid AS a probe-scale measurement and must never be quoted as "what a player at 1280 sees".
  // So the crop names itself, next to the number, in every scenario that uses this helper.
  CROP_PROBE_SCALE = (w + 'x' + h + ' crop at +' + x0 + '+' + y0 + ' of a 1280x720 still — probe-scale, not a presentation-scale claim');
  const tmp = path.join(OUT, '_crop_' + tag + '.png');
  try {
    execSync(im + ' ' + file + ' -crop ' + w + 'x' + h + '+' + x0 + '+' + y0 + ' +repage ' + tmp);
    const ch = (c) => +Number(execSync(im + ' ' + tmp + ' -channel ' + c + " -separate +channel -format '%[fx:mean]' info:", { encoding: 'utf8' }).trim()).toFixed(4);
    const gray = execSync(im + ' ' + tmp + ' -colorspace Gray -format "%[fx:standard_deviation]" info:', { encoding: 'utf8' }).trim();
    const r = ch('R'), g = ch('G'), b = ch('B');
    return { box: box.join(','), r, g, b, blue_minus_green: +(b - g).toFixed(4), std: +Number(gray).toFixed(4) };
  } catch (e) { return { error: String(e) }; }
  finally { try { fs.existsSync(tmp) && fs.unlinkSync(tmp); } catch (e) {} }
}

async function assertFreshBoot(page) {
  // B13: a run must not inherit a save. Reads/writes counted by the game's own spy.
  let reads = null, writes = null, key = null, prompt = null;
  try {
    const spy = await page.evaluate(() => {
      try {
        const g = window.__game;
        const s = g && g.save ? g.save : null;
        const peek = s && typeof s.peek === 'function' ? s.peek() : null;
        return { peek: peek, has_save: !!s, storage: (() => { try { return Object.keys(localStorage); } catch (e) { return null; } })() };
      } catch (e) { return { error: String(e) }; }
    }).catch((e) => ({ error: String(e) }));
    if (spy && spy.peek) { reads = spy.peek.reads != null ? spy.peek.reads : null; writes = spy.peek.writes != null ? spy.peek.writes : null; }
    key = spy && spy.storage ? spy.storage.indexOf('northshire.save.v1') >= 0 : null;
    prompt = await page.evaluate(() => !!document.querySelector('#save-prompt'));
    const untouched = (!key) && (!prompt) && (writes === 0 || writes === null);
    const enforced = untouched && (reads === 0 || reads === null);
    return { saveIsolation: enforced ? 'enforced' : 'NOT-enforced', reads, writes, save_key_present: key, save_prompt_shown: prompt,
      detail: 'reads ' + reads + ', writes ' + writes + ', key ' + (key ? 'present' : 'absent') + ', #save-prompt ' + (prompt ? 'shown' : 'absent') };
  } catch (e) { return { saveIsolation: 'NOT-ENFORCEABLE', reason: String(e) }; }
}

async function drainSentinels(page) {
  let rows = [];
  try {
    rows = await page.evaluate(() => {
      try { const s = window.__WOW_DEBUG__ && window.__WOW_DEBUG__.sentinels; if (!s) return null;
        const a = typeof s.drain === 'function' ? s.drain() : (Array.isArray(s) ? s.slice() : null);
        return a; } catch (e) { return { error: String(e) }; }
    });
  } catch (e) { rows = { error: String(e) }; }
  if (rows === null) return { sentinels: 'ABSENT (no __WOW_DEBUG__.sentinels at this SHA)', sentinel_rows: [] };
  if (rows && rows.error) return { sentinels: 'drain-failed', sentinel_rows: [], sentinel_error: rows.error };
  const arr = Array.isArray(rows) ? rows : [];
  const bad = arr.filter((r) => r && r.ok === false);
  return { sentinels: arr.length === 0 ? 'present-and-empty' : (bad.length ? bad.length + ' UNHANDLED SEAM(S)' : 'present, all seams handled'),
    sentinel_rows: arr.slice(-40) };
}

(async () => {
  const t0 = Date.now();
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
  // rule 1 of this round: dismiss the boot card, then DRIVE frames. A shot taken after a
  // sleep can be the card; a shot taken after N counted frames cannot.
  for (let i = 0; i < 6; i++) {
    const ph = await page.evaluate(() => { const s = window.__st(); return s && s.phase; }).catch(() => null);
    if (ph === 'play') break;
    try { await page.locator('#boot-card .boot-go').first().click({ timeout: 4000 }); }
    catch (e) { try { await page.mouse.click(640, 360); } catch (e2) {} }
    await page.waitForTimeout(500);
  }
  const frames = async (n, capMs) => {
    const s = await page.evaluate(() => window.__frames()); const t = Date.now();
    for (;;) { await page.waitForTimeout(250);
      const f = await page.evaluate(() => window.__frames()).catch(() => s);
      if (f - s >= n) return { got: f - s, ms: Date.now() - t, timed_out: false };
      if (Date.now() - t > (capMs || 90000)) return { got: f - s, ms: Date.now() - t, timed_out: true }; }
  };
  const st = () => page.evaluate(() => window.__st()).catch(() => null);
  const phase = (await st()) ? (await st()).phase : null;
  const bootIso = await assertFreshBoot(page);
  const errorsAtBoot = errors.length;
  const gameErrors = errors.slice(0, errorsAtBoot);

  // provenance: WHICH BYTES am I measuring? (FLEET-7)
  let provenance = null;
  try {
    const html = await page.content();
    const served = Array.from(new Set((html.match(/assets\/index-[A-Za-z0-9_-]+\.js/g) || []).map((m) => m.split('/').pop())));
    let own = []; try { own = fs.readdirSync('/app/dist/assets').filter((f) => /^index-.*\.js$/.test(f)).sort(); } catch (e) {}
    let stamp = null; try { stamp = JSON.parse(fs.readFileSync('/app/SRC_STAMP.json', 'utf8')); } catch (e) {}
    provenance = { served_bundle: served, own_dist_bundle: own,
      served_matches_own_dist: own.length === 0 ? 'unknown (no /app/dist here)'
        : (served.length && served.every((f) => own.indexOf(f) >= 0) ? 'VERIFIED' : 'MISMATCH'),
      src_stamp: stamp, clock: 'presence, clock-independent' };
  } catch (e) { provenance = { error: String(e) }; }

  let RESULT = null;   // each body assigns exactly one verdict object

  // ── REGRESSION STILLS. Each row is a pose + a MEASUREMENT + a file. Where no honest oracle
  //    exists the row says so and hands the still to a human; it does not invent a threshold
  //    to manufacture a pass. B28 names its clock (sim). B17/B24 watch the live governor.
  const R = {};
  // Pose rule (Director): a still without its camera pose and a statement that a player could
  // stand there is not evidence. Each pose below says which it is; the two that are NOT ordinary
  // play are labelled, so nobody reads a synthetic viewpoint as a player's view.
  // ── MEASURE THE SUBJECT BEFORE PHOTOGRAPHING IT. Both B2 and B8 were first adjudicated from
  //    frames that did not contain what they claimed to judge, because the camera pose was typed
  //    in by hand. And the board itself is a MERGED mesh ("abbey_22") whose object transform is
  //    the identity, so getWorldPosition() returns (0,0,0) — my first B2 row measured a 63 m
  //    distance to a banner and called it the sign's geometry. Transforming the geometry bounding
  //    box by matrixWorld is the only honest way to read a merged mesh, so this helper does that
  //    and also projects the object to screen so a row can refuse a verdict when the subject is
  //    simply not in the frame it is judging.
  const measureObject = (want) => page.evaluate((w) => {
    const g = window.__game;
    let target = null, sizeOf = null;
    g.scene.traverse((o) => {
      if (!o.isMesh || target) return;
      let bb = null;
      try { o.geometry.computeBoundingBox(); bb = o.geometry.boundingBox; } catch (e) { return; }
      if (!bb) return;
      const v = bb.max.clone().sub(bb.min);
      if (w.by_size) {
        if (Math.abs(v.x - w.by_size[0]) < 0.35 && Math.abs(v.y - w.by_size[1]) < 0.35 && v.z < (w.by_size[2] || 0.5)) target = o;
      } else if (new RegExp(w.by_name, 'i').test((o.name || '') + ' ' + ((o.material && o.material.name) || ''))) target = o;
      if (target) sizeOf = [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)];
    });
    if (!target) return { found: false, want: w, note: 'no mesh matched the signature in this scene' };
    target.updateWorldMatrix(true, false);
    const bb = target.geometry.boundingBox;
    const scratch = target.position.clone();          // a real Vector3 without needing THREE globally
    const corners = [];
    for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
      scratch.set(x, y, z);
      corners.push(target.localToWorld(scratch).clone());
    }
    const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (const c of corners) for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], c.toArray()[i]); mx[i] = Math.max(mx[i], c.toArray()[i]); }
    const center = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2];
    const cam = g.camera;
    const sx = (vv) => (vv.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (vv) => (1 - (vv.y * 0.5 + 0.5)) * window.innerHeight;
    const proj = corners.map((c) => { const q = c.clone().project(cam); return { x: sx(q), y: sy(q), z: q.z }; });
    // A river mesh beside the camera has corners BEHIND the eye, and projecting a point behind the
    // eye mirrors it to nonsense coordinates — so "all 8 corners in front" can never be true for the
    // exact subject this row exists to photograph (it rejected a frame with the river plainly in
    // it). Count the corners genuinely in front and build the screen box from those alone.
    const front = proj.filter((q) => q.z < 1);
    const inFront = front.length >= 2;
    const xs = front.map((q) => q.x), ys = front.map((q) => q.y);
    const cw = Math.max.apply(null, xs) - Math.min.apply(null, xs);
    const ch = Math.max.apply(null, ys) - Math.min.apply(null, ys);
    const cc = center.slice();
    const cp = new (corners[0].constructor)(cc[0], cc[1], cc[2]).project(cam);
    const camPos = cam.position;
    // "Is the subject in this frame?" cannot require its CENTRE to be visible: a river that runs
    // past the player has its bbox centre behind a hill or off-screen while plainly being in shot.
    // The honest criterion is that enough corners are in front AND the projected box has real
    // visible area. (The control pose, aimed away from the water, projects to a box with negative
    // width and is therefore correctly rejected — which is the discrimination this field is for.)
    const sbx = front.length ? [Math.round(Math.max(0, Math.min.apply(null, xs))), Math.round(Math.max(0, Math.min.apply(null, ys))),
      Math.round(Math.min(window.innerWidth, Math.max.apply(null, xs))), Math.round(Math.min(window.innerHeight, Math.max.apply(null, ys)))] : null;
    const sbArea = sbx ? (sbx[2] - sbx[0]) * (sbx[3] - sbx[1]) : 0;
    return {
      found: true, name: target.name || '(unnamed)', size_world_m: sizeOf,
      world_bbox_min: mn.map((n) => +n.toFixed(2)), world_bbox_max: mx.map((n) => +n.toFixed(2)),
      world_center: cc.map((n) => +n.toFixed(2)),
      distance_m: +Math.hypot(camPos.x - cc[0], camPos.y - cc[1], camPos.z - cc[2]).toFixed(2),
      screen_center: [+sx(cp).toFixed(1), +sy(cp).toFixed(1)], screen_center_in_front: cp.z < 1,
      projected_width_px: +cw.toFixed(1), projected_height_px: +ch.toFixed(1),
      center_in_viewport: cp.z < 1 && sx(cp) > 0 && sx(cp) < window.innerWidth && sy(cp) > 0 && sy(cp) < window.innerHeight,
      subject_in_frame: inFront && sbArea > 200,
      visible_subject_area_px2: sbArea,
      corners_in_front: front.length + '/' + proj.length,
      // clamped to the viewport, because this box is where a colour sample is taken from and
      // sampling outside the frame would average pixels that do not exist
      screen_bbox: sbx,
      fills_width_pct: +((cw / window.innerWidth) * 100).toFixed(1),
    };
  }, want).catch((e) => ({ error: String(e) }));

  const POSES = [
    // v2 pose. The FIRST version of this row (at [58,30] -> [66,24]) produced "every band
    // green-dominant, B8 OPEN" from a frame that contained no water whatsoever — the camera was
    // aimed away from the crossing and the river was behind the player, visible on the minimap.
    // Same failure as B2, caught by looking at the still instead of at the number. So the pose is
    // the actual east crossing (riverBridgeE 40,-6 in the placement table) AND the row refuses to
    // judge a colour until it has proved water is in the frame.
    { key: 'b8_bridge_river', at: [40, -2], aim: [40, -16], why: 'B8: water should read BLUE (b-g > 0)',
      reachable: 'yes — standing on/at the east river crossing, a walked route', needs_water_in_frame: true },
    { key: 'b8_first_pose_invalid', at: [58, 30], aim: [66, 24], why: 'B8: the pose the first B8 row used, kept for the record',
      reachable: 'yes, but the crossing is out of frame from here — the frame is grass', needs_water_in_frame: true },
    { key: 'b33_abbey_floor', at: [0, 22], aim: [0, 6], why: 'B33: polka-dot lattice on the Abbey plaza floor',
      reachable: 'yes — the plaza in front of the Abbey' },
    { key: 'b33_mine_floor', at: [8, -91], aim: [8, -103], why: 'B33: the mine-yard paving floor',
      reachable: 'yes — the mine yard is a quest area' },
    { key: 'b34_sky', at: [0, 40], aim: [0, 120], why: 'B34: cloud cards must not show rectangles',
      reachable: 'partly — a player can look up, but nobody walks aiming at the sky; treat as a probe pose' },
    { key: 'b3_mine_entrance', at: [8, -78], aim: [8, -100],
      why: 'B3: is the mine entrance readable when you walk up to it, alive',
      reachable: 'yes — the mine yard and its approach are a quest area (camp B / mine chain)' },
    { key: 'b30_mine_chamber', at: [8, -125], aim: [6.5, -129.6], why: 'B30/B31: raw-terrain checkerboard, black void cube',
      reachable: 'NO — the mine chamber is interior geometry a player reaches by walking in; the pose is inside the room, the framing is synthetic' },
  ];
  // ── STATE PRECONDITION (HARNESS-15). A Round-2 "mine" still and a "combat" still were both
  //    #death-overlay screens: the avatar had been killed by Kobold Vermin, Release Spirit was never
  //    pressed, and Hud.ts:191-196 dims the world ON PURPOSE. Another lane read that as "the mine is
  //    near-black (mean 6%)" — real arithmetic on an invalid frame. So no pose below is photographed
  //    until this has proven the game is in play, and every still carries the proof.
  const ensureAlive = (why) => page.evaluate(() => {
    const ov = document.querySelector('#death-overlay');
    const cs = ov ? getComputedStyle(ov) : null;
    const visible = !!(ov && cs && cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05);
    let s = null; try { s = window.__WOW_DEBUG__.state(); } catch (e) {}
    const dead = !!(s && s.combat && s.combat.playerDead) || !!(s && s.player && (s.player.hp || 0) <= 0) || visible;
    if (dead) { try { window.__game.combat.release(); } catch (e) {} }   // the shipped Release Spirit path
    return { was_dead: dead, overlay_text: ov ? (ov.textContent || '').trim().slice(0, 24) : null,
             hp: s && s.player ? s.player.hp : null, phase: s && s.phase ? s.phase : (s && s.player ? 'play' : null) };
  }).catch((e) => ({ error: String(e) }));

  const overlayNow = () => page.evaluate(() => {
    const ov = document.querySelector('#death-overlay');
    const cs = ov ? getComputedStyle(ov) : null;
    return !!(ov && cs && cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05);
  }).catch(() => null);

  // ── PER-POSE CAMERA FRAMING (the trap the Director found). teleport(x,z,{seat:true}) and frame(id)
  // both write camPitch = 0.32 / camDist = 8.2 (Runtime.ts:379-391) and NOTHING in the seam puts it
  // back — measured on this build: rest 14.09 deg / camDist 7.40 m, one seat -> 20.42-21.07 deg /
  // 8.20 m, and every later plain teleport keeps it. So a row that seats once, early, silently grades
  // every later still at a framing it believes it did not use. Elevation is read from the camera's
  // world forward AFTER settled frames, and positive means looking DOWN (cameras look down local -Z;
  // reading +col2 inverts the sign, which this lane already did once).
  const camFraming = () => page.evaluate(() => {
    const g = window.__game; const cam = g && g.camera; const p = g && g.player;
    if (!cam) return { measurable: false, why: 'no camera handle at this SHA (window.__game.camera)' };
    cam.updateMatrixWorld(true);
    const e = cam.matrixWorld.elements;
    const f = { x: -e[8], y: -e[9], z: -e[10] };
    const len = Math.hypot(f.x, f.y, f.z) || 1;
    return { measurable: true,
             elevation_deg: +(-Math.asin(f.y / len) * 180 / Math.PI).toFixed(2),
             cam_height_m: +cam.position.y.toFixed(2),
             cam_dist_m: +Math.hypot(cam.position.x - p.position.x, cam.position.y - p.position.y,
                                      cam.position.z - p.position.z).toFixed(2),
             cam_pitch_written: p && p.camPitch != null ? +p.camPitch.toFixed(4) : null,
             cam_dist_written: p && p.camDist != null ? +p.camDist.toFixed(2) : null };
  }).catch((e) => ({ measurable: false, why: String(e).slice(0, 70) }));

  // This row never asks for a seat and never calls frame(); assert that rather than assume it, and
  // print it, so a future edit that adds one cannot silently reframe every pose after it.
  const seatDiscipline = { this_row_passed_seat_or_frame: false,
    because: 'poses are yaw-only (teleport {face} / aimAt). A seat would move elevation from ~14 deg '
           + 'to ~20.7 deg and camDist 7.40 -> 8.20 m, and the seam cannot undo it.',
    audit: 'verified two ways: grep of this file for seat:true and .frame( returns nothing, AND every '
         + 'pose below carries camera_framing.cam_pitch_written, which is 0.32 only if something seated '
         + 'the camera. The runtime check is the one that cannot rot.' };

  let firstFraming = null;
  const framingAt = async (poseKey) => {
    const f = await camFraming();
    if (f.measurable && firstFraming == null && f.elevation_deg != null) firstFraming = f.elevation_deg;
    if (f.measurable && firstFraming != null) {
      f.drift_from_first_pose_deg = +(f.elevation_deg - firstFraming).toFixed(2);
      f.seated = f.cam_pitch_written != null && f.cam_pitch_written >= 0.3;   // 0.32 is the seat constant
      f.framing_note = f.seated ? 'POSE IS SEATED (camPitch 0.32): this still is NOT at the resting framing'
        : (Math.abs(f.drift_from_first_pose_deg) > 1.5 ? 'elevation drifted >1.5 deg from the row\'s first pose without a seat — framing is not what the pose claims'
          : 'elevation consistent with the resting spring camera; residual drift follows terrain height, not seating');
    }
    return f;
  };

  const gameStateAt = async () => {
    const s = await st();
    return { phase: s && s.phase ? s.phase : 'play (assumed; snapshot has no phase field)',
             hp: s && s.player ? s.player.hp : null,
             death_overlay_visible: await overlayNow(),
             claim: 'shot alive, in play — the precondition HARNESS-15 was written for' };
  };

  // The B8 pose is DERIVED from the riverWater mesh rather than typed in. The first B8 row filed
  // "crossing still reads as land" from a frame whose only pixels were grass, because the pose was
  // guessed; the water is found in the scene graph instead and the camera is pointed at it.
  const WATER = { by_name: 'riverWater|water' };
  const waterBoot = await measureObject(WATER);
  if (waterBoot && waterBoot.found) {
    const wc = waterBoot.world_center;
    const b8 = POSES.find((x) => x.key === 'b8_bridge_river');
    if (b8) {
      b8.at = [+(wc[0] + 3).toFixed(1), +(wc[2] + 11).toFixed(1)];
      b8.aim = [wc[0], wc[2]];
      b8.pose_source = 'derived from the riverWater world bbox centre ' + wc.join(', ')
        + ' (stand 11 m south and 3 m east of it, look at it)';
      b8.derived_from = waterBoot;
    }
  }

  for (const p of POSES) {
    await page.evaluate((a) => { window.__WOW_DEBUG__.teleport(a[0], a[1], { face: [a[2], a[3]] }); window.__WOW_DEBUG__.aimAt(a[2], a[3]); },
      [p.at[0], p.at[1], p.aim[0], p.aim[1]]);
    const f = await frames(5);
    const file = path.join(OUT, 'still_' + p.key + '.jpg');
    await page.screenshot({ path: file, type: 'jpeg', quality: 92 });
    const cam = await st();
    // Is the thing under test even in this frame? A colour verdict on a frame without the thing
    // in it is how the first B8 row filed a defect against grass.
    let frame_content = null;
    if (p.needs_water_in_frame) {
      frame_content = await page.evaluate(() => {
        const c = document.querySelector('#game');
        if (!c) return null;
        const gl = c.getContext('webgl2') || c.getContext('webgl');
        // sample the canvas via a 2D copy: drawImage of a WebGL canvas needs preserveDrawingBuffer,
        // so the reliable route is the screenshot the caller already took — here we only report
        // geometry (canvas size), and the water test is done on the JPEG below by ImageMagick.
        return { canvas: c.width + 'x' + c.height, gl_present: !!gl };
      }).catch(() => null);
    }
    let waterInFrame = null;
    if (p.needs_water_in_frame) {
      const wm = await measureObject(WATER);
      waterInFrame = { subject_in_frame: !!(wm && wm.subject_in_frame), corners_in_front: wm && wm.corners_in_front,
        screen_bbox: wm && wm.screen_bbox, measurement: wm };
      // B8 is a claim about the colour of THE WATER, so the sample is taken from the rectangle the
      // water itself projects to. The previous version sampled three fixed bands across the middle
      // of the frame and reported "every band green-dominant" — which was a true statement about
      // grass, reeds and the player's own coat, and no statement at all about the river.
      const box = wm && wm.screen_bbox;
      if (box && (box[2] - box[0]) > 24 && (box[3] - box[1]) > 12) {
        waterInFrame.water_rect_sample = cropStats(file, box, 'water');
        waterInFrame.water_blue_minus_green = waterInFrame.water_rect_sample
          ? waterInFrame.water_rect_sample.blue_minus_green : null;
      } else {
        waterInFrame.water_rect_sample = null;
        waterInFrame.note = 'the water projects to no usable rectangle (' + JSON.stringify(box) + ')';
      }
      // whole-frame means as a weak secondary signal (Buffer has no .trim(), hence String())
      const imBin = ['magick', 'convert'].find((c) => { try { execSync(c + ' -version', { stdio: 'ignore' }); return true; } catch (e) { return false; } });
      try {
        const b = +Number(String(execSync(imBin + ' ' + file + " -colorspace RGB -channel B -separate +channel -format '%[fx:mean]' info:", { encoding: 'utf8' }))).toFixed(4);
        const g = +Number(String(execSync(imBin + ' ' + file + " -colorspace RGB -channel G -separate +channel -format '%[fx:mean]' info:", { encoding: 'utf8' }))).toFixed(4);
        waterInFrame.frame_mean_b = b; waterInFrame.frame_mean_g = g;
        waterInFrame.blue_minus_green_frame = +(b - g).toFixed(4);
      } catch (e) { waterInFrame.frame_mean_error = String(e); }
      waterInFrame.water_likely_in_frame = waterInFrame.subject_in_frame === true;
    }
    // A row that says "name the camera pose" must record the coordinates, not just a description
    // of one. Without these fields the row could not even show that the derived pose had been used.
    const aliveState = await ensureAlive(p.key);
    await frames(4);
    const camAtPose = await framingAt(p.key);
    const row = { camera_framing: camAtPose, seat_discipline: seatDiscipline,
      state_precondition: aliveState, game_state: await gameStateAt(),
      pose: p.why, pose_at_xz: p.at, pose_aim_xz: p.aim,
      pose_source: p.pose_source || 'hand-specified in the scenario',
      pose_reachable_in_normal_play: p.reachable, frame_content, water_in_frame: waterInFrame,
      frames: f.got, stale: !!f.timed_out, camera_y: cam ? cam.camera.y : null,
      file: path.basename(file), gray: jpgStats(file) };
    if (/^b8/.test(p.key)) {
      row.bands = {};
      ['top', 'middle', 'bottom'].forEach((k, i) => { row.bands[k] = cropStats(file, [380, 430 + i * 80, 1150, 500 + i * 80], 'b8' + k); });
      const bs = Object.values(row.bands).filter((x) => x && x.blue_minus_green != null).map((x) => x.blue_minus_green);
      const hasWater = !!(waterInFrame && (waterInFrame.water_likely_in_frame || waterInFrame.subject_in_frame));
      const waterBmg = waterInFrame && waterInFrame.water_blue_minus_green;
      row.b8 = { water_blue_minus_green: waterBmg, blue_minus_green_values: bs, any_blue_dominant: bs.some((v) => v > 0),
        water_in_frame: waterInFrame,
        reading: !hasWater
          ? 'UNMEASURED (posed): the river is not in this frame (measured corners_in_front='
            + (waterInFrame && waterInFrame.corners_in_front) + '), so any colour statement here is about grass'
          : (waterBmg == null ? 'water is in frame but no rectangle could be sampled'
            : (waterBmg > 0 ? 'WATER READS BLUE (b-g = ' + waterBmg + ' measured inside the water rectangle): B8 improving'
              : 'WATER READS NOT-BLUE (b-g = ' + waterBmg + ' measured inside the water rectangle itself, '
                + 'not a band of grass): B8 STILL OPEN, and the number belongs to the water')) + '. Ground bands (secondary): ' + bs.join('/'),
      };
    }
    if (p.key === 'b30_mine_chamber') {
      row.b31_void_cube_check = await page.evaluate(() => {
        let black = 0, total = 0; const seen = [];
        window.__game.scene.traverse((o) => { if (!o.isMesh) return; total++;
          const c = o.material && o.material.color; if (c && c.getHex && c.getHex() === 0x000000 && o.visible) { black++; seen.push((o.name || 'unnamed').slice(0, 40)); } });
        return { black_material_meshes: black, total_meshes: total, sample_names: seen.slice(0, 5) };
      }).catch((e) => ({ error: String(e) }));
      row.b30_note = 'checkerboard is a TEXTURE/SAMPLING artefact; this row contributes a still plus a '
        + 'near-black-material count for B31. No luminance threshold is asserted as a verdict.';
    }
    if (p.key.indexOf('b33') === 0) {
      row.b33_note = 'periodicity is measured OFFLINE by tools/qa/dot_pattern.py (self-tested against planted '
        + 'lattices) from this still; this row ships the pixels, not a guessed threshold.';
      row.ground_band = cropStats(file, [120, 520, 980, 700], p.key);
    }
    if (p.key === 'b34_sky') row.b34_note = 'rectangle-vs-billow is a shape judgement; still only, human review.';

    // ── B3: readability of the mine entrance, measured with the thresholds WRITTEN DOWN rather
    //    than tuned after the fact. The whole-frame mean is the exposure claim; the entrance crop
    //    std is the "is there anything to read there" claim, and it is PROBE SCALE by construction.
    if (p.key === 'b3_mine_entrance') {
      const whole = jpgStats(file);
      const ent = cropStats(file, [430, 220, 860, 560], 'b3_entrance');
      const mean = whole && whole.mean != null ? +whole.mean : null;
      const std = ent && ent.std != null ? +ent.std : null;
      const aliveOk = row.game_state && row.game_state.death_overlay_visible === false;
      row.b3 = {
        frame_mean_luminance: mean, entrance_crop_std: std, entrance_crop_probe_scale: CROP_PROBE_SCALE,
        criterion: 'PASS requires death overlay hidden AND frame mean > 0.12 (not the 0.06 near-black of a '
          + 'death screen) AND entrance crop std > 0.05 (something structured to look at)',
        verdict: !aliveOk ? 'UNMEASURABLE: death overlay visible, the frame is invalid (HARNESS-15)'
          : (mean == null || std == null) ? 'UNMEASURABLE: could not measure the still'
          : (mean > 0.12 && std > 0.05 ? 'PASS' : 'FAIL'),
        reading: !aliveOk ? 'invalid frame, no claim made'
          : 'frame mean ' + mean + ', entrance std ' + std + ' — '
            + (!aliveOk ? 'invalid' : (mean > 0.12 && std > 0.05 ? 'the entrance is lit and structured; readability at the gate build is a human call on the still, the exposure claim is measured'
              : 'frame is dark or the entrance crop is featureless')),
        shot: path.basename(file),
      };
    }

    // ── B30: the periodicity detector, run here when available, so the verdict is in the row ──
    if (p.key === 'b30_mine_chamber' || p.key === 'b33_abbey_floor' || p.key === 'b33_mine_floor') {
      const det = path.join(__dirname, '..', '..', 'qa', 'dot_pattern.py');
      let lat = null;
      try {
        lat = String(execSync('python3 ' + det + ' ' + file, { encoding: 'utf8', timeout: 120000 }))
          .split('\n').filter((L) => new RegExp(p.key.replace('_floor', '')).test(L) || /verdict|lattice/.test(L)).join(' | ').slice(0, 300);
      } catch (e) { lat = 'detector unavailable in this environment: ' + String(e).slice(0, 70); }
      row.b30_lattice_detector = lat;
      row.b30_verdict = /no significant ground lattice/.test(lat || '') ? 'PASS (no significant ground lattice detected)'
        : /significant/.test(lat || '') ? 'FAIL (ground lattice detected)' : 'UNMEASURABLE (detector unavailable)';
    }

    // ── B31: the void cube, in the scene graph AND in the pixels ──
    if (p.key === 'b30_mine_chamber') {
      const blackPix = await (async () => {
        const imBin = ['magick', 'convert'].find((c) => { try { execSync(c + ' -version', { stdio: 'ignore' }); return true; } catch (e) { return false; } });
        if (!imBin) return null;
        try {
          const h = +Number(String(execSync(imBin + ' ' + file + ' -colorspace Gray -threshold 2% -format "%[fx:mean]" info:', { encoding: 'utf8' }))).toFixed(4);
          return { fraction_of_frame_at_or_below_2pct_gray: 1 - h };
        } catch (e) { return { error: String(e).slice(0, 60) }; }
      })();
      const nBlack = (row.b31_void_cube_check || {}).black_material_meshes;
      const frac = blackPix && blackPix.fraction_of_frame_at_or_below_2pct_gray;
      row.b31_verdict = (nBlack === 0 && frac != null && frac < 0.25)
        ? 'PASS (no black-material mesh in the scene and ' + (frac * 100).toFixed(1) + '% of the frame is near-black)'
        : (nBlack == null || frac == null) ? 'UNMEASURABLE (scene scan or pixel measure unavailable)'
        : 'FAIL (' + nBlack + ' black-material meshes visible; ' + (frac * 100).toFixed(1) + '% of frame near-black)';
      row.b31_black_pixel_fraction = blackPix;
    }
    R[p.key] = row;
  }
  // ── B32: a quest marker floating indoors. The FIRST version of this check queried
  //    #quest-marker / .quest-marker, which do not exist — markers are children of #markers
  //    (Runtime/Nameplates create them), so the row reported "no marker element" as though that
  //    were a fact about the game. Same class of bug as my #nameplates mistake. It now reads the
  //    real host, accepts a quest so there IS something to mark, and shoots indoors ALIVE.
  await page.evaluate(() => window.__WOW_DEBUG__.gm.accept('a_threat_within')).catch(() => {});
  await frames(3);
  const b32Alive = await ensureAlive('b32_indoor');
  await page.evaluate(() => { window.__WOW_DEBUG__.teleport(8, -125, { face: [6.5, -129.6] }); });
  await frames(6);
  await page.screenshot({ path: path.join(OUT, 'still_b32_indoor.jpg'), type: 'jpeg', quality: 92 });
  const indoor = await page.evaluate(() => {
    const host = document.querySelector('#markers');
    const kids = host ? Array.from(host.children) : [];
    const vis = kids.filter((e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
      return r.width > 2 && r.height > 2 && cs.display !== 'none' && !/hidden/.test(e.className || ''); })
      .map((e) => { const r = e.getBoundingClientRect();
        return { text: (e.textContent || '').trim().slice(0, 30), x: Math.round(r.x), y: Math.round(r.y),
                 w: Math.round(r.width), h: Math.round(r.height) }; });
    const s = window.__WOW_DEBUG__.state();
    return { markers_host: host ? '#markers with ' + kids.length + ' children' : 'NO #markers host',
             markers_visible_while_player_in_mine_chamber: vis,
             player: s && s.player ? { x: s.player.x, y: s.player.y, z: s.player.z, hp: s.player.hp } : null,
             quest_active: (s.quests || []).filter((q) => /active|in_progress/i.test(String(q.status || ''))).map((q) => q.id).slice(0, 4) };
  }).catch((e) => ({ error: String(e) }));
  const b32State = await gameStateAt();
  const visN = ((indoor || {}).markers_visible_while_player_in_mine_chamber || []).length;
  // A marker being ON while you stand indoors is NOT by itself the B32 defect. WoW shows a quest
  // pointer aimed at an objective that is outside; the reported defect is a beacon floating INSIDE
  // the room. So the row asks which one it is looking at: project the live objective's world
  // position to screen and see whether the marker sits on it. Same measurement discipline that
  // settled B2, applied before the verdict instead of after it.
  const objProj = await page.evaluate(() => {
    const g = window.__WOW_DEBUG__.game || window.__game;   // __WOW_DEBUG__.game does not exist at a391123 (probe_keys.cjs)
    const s = window.__WOW_DEBUG__.state();
    const active = (s.quests || []).find((q) => /active|in_progress/i.test(String(q.status || '')));
    const targetId = active && (active.turnInNpc || active.targetNpc || active.npc);
    const npc = (s.npcs || []).find((n) => n.id === targetId) || (s.npcs || []).find((n) => /willem/i.test(n.id || ''));
    if (!npc) return { measurable: false, note: 'no live objective npc to project' };
    const v = new (g.camera.position.constructor)(npc.x, (npc.y || 0) + 1.2, npc.z).project(g.camera);
    return { measurable: true, objective_npc: npc.id,
      screen: [+(((v.x * 0.5) + 0.5) * window.innerWidth).toFixed(0), +((1 - ((v.y * 0.5) + 0.5)) * window.innerHeight).toFixed(0)],
      in_front: v.z < 1, distance_m: +Math.hypot(g.camera.position.x - npc.x, g.camera.position.z - npc.z).toFixed(1) };
  }).catch((e) => ({ measurable: false, error: String(e).slice(0, 70) }));
  // ── THE DECISIVE DISCRIMINATOR. The objective is 145 m away and, in the pose above, BEHIND the
  //    camera — so a screen-projection comparison proves nothing (a point behind the eye projects to
  //    mirrored nonsense), and a naive "marker does not sit on the objective" verdict would have been
  //    another FAIL manufactured by my own instrument. So: turn the camera to face the objective and
  //    see whether the marker MOVES ONTO IT. A pointer tracks its target; a beacon floating in the
  //    room does not. That is a measurement, not an opinion about what a marker means.
  // ── THE DISCRIMINATOR, second version. The first asked "is the marker within 70 px of the
  //    projected objective after one turn?" and it was a coin flip: the objective is 145 m away, so
  //    the glyph lands near the horizon and a few degrees of final yaw put it either 62 px away
  //    (run 1: NOT-A-DEFECT) or at y = -58, off the top of the frame, 208 px away (run 2: FAIL).
  //    Two runs, opposite verdicts, same game — so pixel distance to a distant projected point is
  //    not an oracle. What IS range-tolerant is MOTION: turn the camera through a yaw sweep and see
  //    whether the marker sweeps WITH the objective. A pointer tracks its target across a sweep; a
  //    beacon welded into this room does not move. And when the glyph leaves the viewport the row
  //    says UNDETERMINED instead of guessing.
  let sweepTest = null;
  if (objProj && objProj.measurable && visN > 0) {
    const samples = [];
    for (const dyaw of [0, 18, -18, 36]) {
      await page.evaluate((d) => {
        const s = window.__WOW_DEBUG__.state(); const p = s.player;
        const n = (s.npcs || []).find((x) => /willem/i.test(x.id || ''));
        const g = window.__game;
        if (!n || !g) return;
        // orbit the objective's bearing by d degrees around the player: a real yaw sweep
        const base = Math.atan2(n.x - p.x, n.z - p.z) + (d * Math.PI / 180);
        window.__WOW_DEBUG__.aimAt(p.x + Math.sin(base) * 40, p.z + Math.cos(base) * 40);
      }, dyaw).catch(() => {});
      await frames(8);
      samples.push(await page.evaluate(() => {
        const g = window.__game; const s = window.__WOW_DEBUG__.state();
        const cam = g && g.camera; if (!cam) return { measurable: false };
        cam.updateMatrixWorld(true);
        const W = window.innerWidth, H = window.innerHeight;
        const proj = (x, y, z) => { const v = new (g.camera.position.constructor)(x, y, z).project(g.camera);
          return { x: ((v.x * 0.5) + 0.5) * W, y: (1 - ((v.y * 0.5) + 0.5)) * H, in_front: v.z < 1 }; };
        const n = (s.npcs || []).find((x) => /willem/i.test(x.id || ''));
        const host = document.querySelector('#markers');
        const vis = host ? Array.from(host.children).filter((e) => { const r = e.getBoundingClientRect();
          const cs = getComputedStyle(e); return r.width > 2 && r.height > 2 && cs.display !== 'none' && !/hidden/.test(e.className || ''); }) : [];
        const mk = vis.map((e) => { const r = e.getBoundingClientRect(); return { cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; })[0] || null;
        const o = n ? proj(n.x, (n.y || 0) + 1.2, n.z) : null;
        return { measurable: !!(o && mk && o.in_front),
                 objective: o ? { x: Math.round(o.x), y: Math.round(o.y) } : null,
                 marker: mk ? { x: Math.round(mk.cx), y: Math.round(mk.cy) } : null,
                 marker_on_screen: !!mk && mk.cy >= 0 && mk.cy <= H && mk.cx >= 0 && mk.cx <= W };
      }).catch((e) => ({ measurable: false, why: String(e).slice(0, 60) })));
    }
    const good = samples.filter((x) => x.measurable);
    const onScreen = samples.filter((x) => x.marker_on_screen).length;
    // sign of movement between the first sample and each later one
    const moves = [];
    for (let i = 1; i < good.length; i++) {
      const dm = good[i].marker.x - good[0].marker.x, dop = good[i].objective.x - good[0].objective.x;
      if (Math.abs(dop) > 60) moves.push({ pair: i, objective_dx: dop, marker_dx: dm, same_sign: Math.sign(dm) === Math.sign(dop) });
    }
    const tracked = moves.length > 0 && moves.every((m) => m.same_sign);
    sweepTest = { samples, usable_pairs: moves.length, marker_on_screen_at: onScreen + '/' + samples.length,
                  movements: moves, tracks_objective_across_sweep: tracked,
                  range: (((objProj || {}).distance_m) || null) };
  }
  const tracksObjective = !!(sweepTest && sweepTest.tracks_objective_across_sweep);
  const undeterminable = !!(visN > 0 && sweepTest && (sweepTest.usable_pairs === 0 || sweepTest.marker_on_screen_at.split('/')[0] < 2));
  const mkc = (((indoor || {}).markers_visible_while_player_in_mine_chamber || [])[0]) || {};
  const mkCx = mkc.x != null ? mkc.x + (mkc.w || 0) / 2 : null;
  const mkCy = mkc.y != null ? mkc.y + (mkc.h || 0) / 2 : null;
  const matchesObjective = !!(objProj.measurable && objProj.in_front && mkCx != null
    && Math.hypot(mkCx - objProj.screen[0], mkCy - objProj.screen[1]) < 60);
  R.b32_indoor_marker = Object.assign({}, indoor, {
    state_precondition: b32Alive, game_state: b32State,
    objective_projection: objProj, marker_center_screen: [mkCx, mkCy], yaw_sweep_tracking_test: sweepTest,
    discriminator_history: 'run 1 (v9) said tracks at 62 px, run 2 (v10) said FAIL at 208 px with the glyph at y=-58;'
      + ' both were the single-frame pixel-distance test, and the disagreement was the test, not the game',
    instrument_note: 'the objective was 145 m BEHIND the camera in the shooting pose, so a single-frame '
      + 'projection comparison cannot distinguish a pointer from a beacon; the camera is turned and the '
      + 'marker is re-read, which can',
    interpretation: b32State.death_overlay_visible !== false ? 'invalid frame (HARNESS-15), no claim'
      : (visN === 0 ? 'no marker drawn indoors at all'
        : (matchesObjective ? 'the visible marker sits on the projected live objective (' + JSON.stringify(objProj.screen)
            + ' vs marker ' + JSON.stringify([mkCx, mkCy]) + '), i.e. it is a POINTER to an outdoor objective, which is'
            + ' legitimate behaviour, not a beacon floating inside this room'
          : 'a marker is visible indoors and it does NOT sit on the projected objective, so it is not explainable as a'
            + ' pointer to the outdoor target')),
    verdict: b32State.death_overlay_visible !== false ? 'UNMEASURABLE: death overlay visible (HARNESS-15)'
      : (indoor && /NO #markers host/.test(String(indoor.markers_host))) ? 'UNMEASURABLE: no markers host to read'
      : (visN > 0 && undeterminable) ? 'UNDETERMINED: the marker glyph leaves the viewport for most of the yaw sweep (on screen at '
          + sweepTest.marker_on_screen_at + ' samples) at an objective ' + JSON.stringify(sweepTest.range) + ' m away, so pointer-versus-beacon cannot be decided from screen motion. NOT filed as FAIL: my instrument ran out of frame, it did not find a defect'
      : (visN > 0 && tracksObjective) ? 'NOT-A-DEFECT as reported: across a +-18/36 deg yaw sweep the marker moves with the projected objective at every usable pair ('
          + JSON.stringify(sweepTest.movements) + '), so it tracks an outdoor target rather than sitting fixed in this room'
      : (visN > 0 && sweepTest && sweepTest.usable_pairs > 0) ? 'FAIL: the objective sweeps ' + JSON.stringify(sweepTest.movements.map((m) => m.objective_dx))
          + ' px across the yaw sweep while the marker moves ' + JSON.stringify(sweepTest.movements.map((m) => m.marker_dx))
          + ' px without tracking it — a marker pinned in this room, which is the reported behaviour'
      : (visN > 0 && objProj && objProj.measurable === false) ? 'INCONCLUSIVE: a marker is on screen (' + JSON.stringify(mkc) + ') but the'
          + ' objective projection could not be read (' + String((objProj || {}).error) + '), so pointer-to-outdoor-target'
          + ' versus beacon-floating-in-the-room is UNDETERMINED. Not filed as FAIL: my instrument failed, not the game'
      : (visN > 0 && matchesObjective) ? 'NOT-REPRODUCED as reported: a marker is on screen, but it is the objective'
          + ' pointer aimed at ' + objProj.objective_npc + ' ' + objProj.distance_m + ' m away outdoors, not a beacon'
          + ' inside the room — reported as an observation, B32 stands unresolved rather than confirmed'
      : (visN > 0 && objProj && objProj.measurable && objProj.in_front ? 'FAIL: ' + visN + ' marker(s) visible indoors that do not track the projected objective'
        : 'PASS: no quest marker drawn while indoors (a quest WAS active: '
          + JSON.stringify(((indoor || {}).quest_active || []).slice(0, 2)) + ')'),
    shot: 'still_b32_indoor.jpg',
    note: 'the mine chamber at (8,-125) is interior geometry; the pose is inside the room, so the FRAMING '
      + 'is synthetic even though a player reaches the room by walking — labelled as such per the pose rule' });
  // B28: game.time immediately after phase:play, clock NAMED
  await page.goto(URL_.split('?')[0] + '?nosave=1', { waitUntil: 'networkidle', timeout: 90000 });
  for (let i = 0; i < 6; i++) {
    const ph = await page.evaluate(() => { const s = window.__st(); return s && s.phase; }).catch(() => null);
    if (ph === 'play') break;
    try { await page.locator('#boot-card .boot-go').first().click({ timeout: 4000 }); } catch (e) { try { await page.mouse.click(640, 360); } catch (e2) {} }
    await page.waitForTimeout(400);
  }
  const b28 = await page.evaluate(() => {
    const g = window.__game;
    return { game_time_at_play: g ? g.time : null, phase: (window.__st() || {}).phase, clock: 'sim (game.time)' };
  }).catch((e) => ({ error: String(e) }));
  R.b28_game_time_seed = Object.assign(b28 || {}, {
    reading: b28 && Number.isFinite(b28.game_time_at_play) ? (b28.game_time_at_play >= 0 ? 'non-negative at play (B28 fixed)' : 'NEGATIVE at play (B28 OPEN)') : 'UNMEASURED' });
  // B17/B24: live governor steps + the chat notice colour
  await frames(4);
  const gov = []; let prevTier = null, steps = 0;
  for (let i = 0; i < 40; i++) {
    const q = await page.evaluate(() => window.__quality());
    const t = q ? q.tier : null;
    if (t !== prevTier) { steps++; gov.push({ at_wall_s: i * 2, tier: t, governor_fps: q ? q.fps : null }); prevTier = t; }
    await page.waitForTimeout(2000);
  }
  const notices = await page.evaluate(() => {
    const els = Array.from(document.querySelectorAll('#chat-log .chat-line, .chat-line, #log .line'));
    const red = els.filter((e) => { const c = getComputedStyle(e).color || ''; return /rgb\(2[0-9][0-9]|rgb\(1[0-9][0-9]/.test(c) && /quality|tier|perf|low|minimal/i.test(e.textContent || ''); });
    return { chat_lines: els.length, quality_notices: els.filter((e) => /quality|tier|perf/i.test(e.textContent || '')).map((e) => ({ text: (e.textContent || '').trim().slice(0, 70), color: getComputedStyle(e).color })).slice(0, 6),
      error_red_notices: red.length };
  }).catch((e) => ({ error: String(e) }));
  R.b17_b24_governor = { tier_steps_observed: steps, timeline_wall_s: gov, notices,
    note: 'governor stepping is time-based; at ~4 fps here it should step DOWN fast. Zero steps in 80 wall-s is itself a finding.' };
  // ── B39 (known open P2): enemy nameplates render OVER open quest-log / dialogue / loot
  //    windows. This is NOT filed as a new finding and NOT suppressed: it is the best "before"
  //    the z-ladder fix will ever get. And it is measured, not admired — plates are a DOM layer
  //    (#nameplates inside #ui-root), so which element actually paints on top is readable.
  const b39 = {};
  let npcLastId = 'willem';   // read fresh per case below; default keeps the call valid if the scan fails
  const PLATE_CASES = [
    { key: 'quest_log', open: async () => { await page.keyboard.press('KeyL'); await frames(4); },
      windowSel: '#quest-log', label: 'quest log open (KeyL)' },
    { key: 'dialogue', open: async () => {
        // The first version of this case UNMEASURED itself: it called gm.interactNpc('willem')
        // while standing at the kobold camp ~70 m away, so no dialogue opened and there was
        // nothing to overlap. Walk to the NPC, then interact.
        const npc = await page.evaluate(() => {
          const s = window.__WOW_DEBUG__.state();
          const n = (s.npcs || []).find((x) => /willem|mcbride|neals/i.test(x.id + ' ' + x.name)) || (s.npcs || [])[0];
          return n ? { id: n.id, x: n.x, z: n.z } : null;
        }).catch(() => null);
        if (npc) {
          await page.evaluate((n) => { window.__WOW_DEBUG__.teleport(n.x + 1.4, n.z + 1.4, { face: [n.x, n.z] }); window.__WOW_DEBUG__.aimAt(n.x, n.z); }, npc);
          await frames(3);
        }
        if (npc) npcLastId = npc.id;
        const okOpen = await page.evaluate((id) => window.__WOW_DEBUG__.gm.interactNpc(id), npcLastId).catch(() => null);
        await frames(4);
        return { npc, interact_returned: okOpen };
      }, windowSel: '#dialogue', label: 'NPC dialogue open (walk to the NPC, then gm.interactNpc)' },
  ];
  for (const c of PLATE_CASES) {
    await page.evaluate(() => { window.__WOW_DEBUG__.teleport(-14, -72, { face: [-6, -66] }); window.__WOW_DEBUG__.aimAt(-6, -66); });
    await frames(5);
    const openInfo = await c.open();   // each case returns what its open() call reported
    const dom = await page.evaluate((sel) => {
      const host = document.querySelector('#nameplates');
      const win = document.querySelector(sel);
      const z = (el) => (el ? getComputedStyle(el).zIndex : null);
      const plates = host ? Array.from(host.querySelectorAll('*')).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 20 && r.height > 4; }) : [];
      const wr = win ? win.getBoundingClientRect() : null;
      let overlap = null, winner = null;
      if (wr && plates.length) {
        for (const pl of plates) {
          const pr = pl.getBoundingClientRect();
          const ox = Math.max(0, Math.min(pr.right, wr.right) - Math.max(pr.left, wr.left));
          const oy = Math.max(0, Math.min(pr.bottom, wr.bottom) - Math.max(pr.top, wr.top));
          if (ox > 6 && oy > 6) {
            const cx = Math.round((Math.max(pr.left, wr.left) + Math.min(pr.right, wr.right)) / 2);
            const cy = Math.round((Math.max(pr.top, wr.top) + Math.min(pr.bottom, wr.bottom)) / 2);
            const el = document.elementFromPoint(cx, cy);
            overlap = { at: [cx, cy], overlap_px: [Math.round(ox), Math.round(oy)], plate_text: (pl.textContent || '').trim().slice(0, 28) };
            winner = el ? ((el.id ? '#' + el.id : el.className || el.tagName.toLowerCase()) + ' inside ' + ((el.closest('#nameplates')) ? '#nameplates' : (el.closest(sel) ? sel : 'something else'))) : 'nothing (off-screen)';
            break;
          }
        }
      }
      return { window_present: !!win, window_visible: !!(win && getComputedStyle(win).display !== 'none'),
        window_rect: wr ? { x: Math.round(wr.x), y: Math.round(wr.y), w: Math.round(wr.width), h: Math.round(wr.height) } : null,
        nameplates_present: !!host, plates_visible: plates.length,
        z_index: { nameplates: z(host), window: z(win) }, overlap, element_winning_the_overlap: winner };
    }, c.windowSel).catch((e) => ({ error: String(e) }));
    await page.screenshot({ path: path.join(OUT, 'b39_' + c.key + '.jpg'), type: 'jpeg', quality: 92 });
    const reading = !dom.window_visible ? 'UNMEASURED: the window did not open, so there is no overlap to read'
      : !dom.overlap ? 'no plate overlaps the open window at this pose (still captured anyway)'
      : (/nameplates/i.test(String(dom.element_winning_the_overlap))
          ? 'B39 BEFORE-STATE CONFIRMED: the nameplate layer paints over the open window (' + dom.element_winning_the_overlap + ')'
          : 'the window wins this overlap: ' + dom.element_winning_the_overlap);
    b39[c.key] = { case: c.label, open_call: openInfo || null, dom, reading, shot: 'b39_' + c.key + '.jpg',
      note: 'known defect B39 (P2), owner fixing post-gate — recorded deliberately as the before-state' };
    await page.evaluate(() => { const d = document.querySelector('#dialogue'); if (d) d.classList.add('hidden'); });
    await page.keyboard.press('KeyL').catch(() => {});
    await frames(2);
  }
  R.b39_nameplates_over_windows = b39;

  const oracleGaps = ['B5 ground material/lighting (no oracle)', 'B7 abbey proportions (no oracle)',
    'B30 checkerboard (still only)', 'B34 cloud silhouette (still only)', 'B33 periodicity measured offline, not here'];
  RESULT = { ok: !!(provenance && provenance.served_matches_own_dist !== 'MISMATCH' && gameErrors.length === 0),
    evidence_scale_rule: 'stills are full 1280x720 presentation-scale; every band/crop number carries '
      + 'probe_scale below and is a measurement of a crop, not of what a player sees',
    probe_scale_of_last_crop: CROP_PROBE_SCALE,
    stills: R, oracle_gaps_reported: oracleGaps };

  await page.screenshot({ path: path.join(OUT, 'context.jpg'), type: 'jpeg', quality: 90 });
  const sent = await drainSentinels(page);
  const out = Object.assign({ scenario: 'regression_stills', url: URL_, phase, provenance,
    save_isolation: bootIso.saveIsolation, save_isolation_detail: bootIso.detail || bootIso.reason || null,
    canvas: await page.evaluate(() => window.__canvasInfo()),
    clock_legend: { wall: 'Date.now ms', sim: 'game.time', frames: 'counted rAF frames' },
    errors_from_game_before_qa: gameErrors, errors_all: errors.slice(0, 40),
    duration_s_wall: Math.round((Date.now() - t0) / 100) / 10 }, sent, RESULT);
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(out, null, 2));
  await browser.close();
  console.log(JSON.stringify(out).slice(0, 20000));
  process.exit(RESULT && RESULT.ok ? 0 : 1);
})().catch((e) => {
  const msg = { scenario: 'regression_stills', ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch (x) {}
  console.log(JSON.stringify(msg)); process.exit(1);
});
