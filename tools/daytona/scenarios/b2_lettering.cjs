// B2: the NORTHSHIRE sign plane, tested as geometry + a human look.
// ---------------------------------------------------------------------------
// My Round-1 std oracle emitted a false LIKELY_FIXED on this defect and the Director found the frame that explains it, so this row deliberately contains NO detail threshold as a verdict.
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
// Contract: node b2_lettering.cjs <URL> <OUT_DIR> -> artifacts + telemetry.json, exit 0/1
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

  // ── B2 LETTERING. My Round-1 oracle measured detail in the lower two-thirds and said
  //    LIKELY_FIXED; the Director then found the frame that explains it: the abbey "shipped"
  //    framing is DOMINATED by the NORTHSHIRE sign, and lettering is the highest-detail thing
  //    a frame can contain. So a std oracle on that region measures TYPOGRAPHY. This row
  //    therefore never uses a std threshold as a verdict: it reads the plane's geometry from
  //    the scene graph at the verified pose, and leaves the look to a human.
  await page.evaluate(() => { window.__WOW_DEBUG__.teleport(0, 22, { face: [0, 8] }); });
  await page.evaluate(() => { window.__WOW_DEBUG__.aimAt(0, 8); });
  const pose = await frames(6);
  const shot = path.join(OUT, 'b2_abbey_pose_shipped.jpg');
  await page.screenshot({ path: shot, type: 'jpeg', quality: 92 });
  const cam = await st();
  const geom = await page.evaluate(() => {
    const g = window.__game; const hits = [];
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      const n = (o.name || '') + ' ' + ((o.material && o.material.name) || '') + ' ' +
                ((o.material && o.material.map && o.material.map.name) || '');
      if (!/northshire|sign|banner|plaque|board|hoard/i.test(n)) return;
      let size = null;
      try {
        o.geometry.computeBoundingBox();
        const b = o.geometry.boundingBox;
        if (b) { const s = b.max.clone().sub(b.min);
          size = { x: +s.x.toFixed(2), y: +s.y.toFixed(2), z: +s.z.toFixed(2) }; }
      } catch (e) { size = { error: String(e) }; }
      let wp = null;
      try { const v = o.getWorldPosition(o.position.clone());
        wp = { x: +v.x.toFixed(2), y: +v.y.toFixed(2), z: +v.z.toFixed(2) }; } catch (e) {}
      hits.push({ name: (o.name || '(unnamed)').slice(0, 60), material: ((o.material && o.material.name) || '').slice(0, 40),
        visible: !!o.visible, world: wp, local_size: size,
        scale: { x: +o.scale.x.toFixed(2), y: +o.scale.y.toFixed(2), z: +o.scale.z.toFixed(2) } });
    });
    return { named_candidates: hits, scanned: true };
  }).catch((e) => ({ error: String(e) }));
  // Is the abbey tower actually in front of the camera at this pose? If it is not, the pose
  // is wrong and no B2 conclusion drawn from the frame means anything.
  const tower = await page.evaluate(() => {
    const g = window.__game; let found = null;
    g.scene.traverse((o) => { if (found) return;
      const n = (o.name || '').toLowerCase();
      if (o.isMesh && /tower|steeple|abbey_tower|bell/.test(n)) found = o; });
    if (!found) return { present: false, note: 'no mesh named like a tower; inFront asserted from camera basis only' };
    try {
      const v = found.getWorldPosition(found.position.clone());
      const cam3 = g.camera; const dir = new (v.constructor)(v.x - cam3.position.x, v.y - cam3.position.y, v.z - cam3.position.z);
      const fwd = new (v.constructor)(0, 0, -1).applyQuaternion(cam3.quaternion);
      const inFront = dir.dot(fwd) > 0;
      const d = Math.sqrt(dir.x * dir.x + dir.y * dir.y + dir.z * dir.z);
      return { present: true, name: (found.name || '').slice(0, 40), world: { x: +v.x.toFixed(1), y: +v.y.toFixed(1), z: +v.z.toFixed(1) },
        distance_m: +d.toFixed(1), in_front_of_camera: inFront };
    } catch (e) { return { present: true, error: String(e) }; }
  }).catch((e) => ({ error: String(e) }));
  const stat = jpgStats(shot);
  const ground_band = cropStats(shot, [120, 520, 980, 700], 'b2band');
  RESULT = {
    ok: !!(pose && !pose.timed_out && provenance && provenance.served_matches_own_dist !== 'MISMATCH' && gameErrors.length === 0),
    verdict_class: 'visual_review_required',
    adjudication: 'NOT ADJUDICATED BY AN ORACLE — deliberately. A std/detail oracle false-passed this '
      + 'defect in Round 1 because the sign lettering raises std. The numbers below are measurements '
      + 'of geometry and framing; the verdict is a human looking at b2_abbey_pose_shipped.jpg.',
    pose_verified: { teleported_to: [0, 22], aimed_at: [0, 8], camera: cam ? { x: cam.camera.x, y: cam.camera.y, z: cam.camera.z } : null,
      frames_driven: pose.got, stale_frame_risk: !!pose.timed_out },
    tower: tower, sign_plane_candidates: geom.named_candidates || geom,
    // reported, never gated: what a std oracle WOULD have said, so the reader can see the trap
    std_oracle_would_have_said: { frame_std: stat ? stat.std : null, band_std: ground_band ? ground_band.std : null,
      why_this_is_the_wrong_test: 'lettering raises std; a plane occupying the lower band reads as "detail present"' },
    human_review_shot: path.basename(shot),
  };

  await page.screenshot({ path: path.join(OUT, 'context.jpg'), type: 'jpeg', quality: 90 });
  const sent = await drainSentinels(page);
  const out = Object.assign({ scenario: 'b2_lettering', url: URL_, phase, provenance,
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
  const msg = { scenario: 'b2_lettering', ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch (x) {}
  console.log(JSON.stringify(msg)); process.exit(1);
});
