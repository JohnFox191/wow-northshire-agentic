// ---------------------------------------------------------------------------
// landmarks_vineyards.cjs — L3 lane world-landmarks-forma / forma-vineyards.
//
// Claims, each measured, never inferred:
//   (A) PRESENCE — the `landmark-vineyards` family group is in the live scene graph with
//       all TEN table rows resolved (a row whose .glb 404s silently never appears in
//       PropTable, so the row count IS the asset-resolution proof), its props project
//       inside the camera frustum at four vineyard sightlines, and the whole family is
//       GONE under the ?noland=1 seam. Read from the scene graph, not from the bundle.
//   (B) PIXELS — same pose, same frame budget, ?noland=1 vs not, 1280x720, plus a crop
//       around where the props actually land on screen. Two page loads of an animated
//       world are never pixel-identical, so the noise floor is measured (the same noland
//       pose shot twice in one page, diffed against itself) and the pack diff is judged
//       against it. Both numbers are printed; an isolated pair-diff is never quoted as a
//       clean controlled delta.
//   (C) NO ABBEY REGRESSION — 15 s of counted rAF frames at the abbey plaza pose
//       (teleport(0,22), aimAt(0,-2) — the perf_auto/perf_native pose), measured TWICE in
//       the same sandbox: with the pack and with ?noland=1. Headless SwiftShader cannot
//       reach the spec's absolute 10 fps at this pose on ANY SHA (this repo's own round-2
//       evidence: perf_adaptive idle 4.3/4.6 fps, perf_locked 4.1-4.3, perf_native 1.6-1.7
//       — playtests/round2/analysis/headline_numbers.json), so the absolute number is
//       reported as NOT-MET-with-reasons and the claim actually tested is the RATIO.
//   (D) REAL GAMEPLAY — `node /app/tools/gameplay_smoke.cjs <URL>` is run for real, but in
//       ITS OWN sandbox run (tools/daytona/scenarios/landmarks_vineyards_smoke.cjs), because
//       run_playtest.py caps any scenario exec at 240 s and the smoke does not fit inside that
//       next to this work. This driver therefore reports the smoke as NOT MEASURED HERE — it
//       never infers or imputes a smoke result.
//   (E) THE BARN THE PRESS SITS BESIDE — Vineyard.ts prints the site its runtime solver
//       picked ("[vineyard] ... barn @x,z"); that console line is captured from the live page
//       so the barn= clearances in Vineyards.ts are checked against the shipped build, not
//       only against my node-side replay of the solver.
//
// Shared discipline (from the round's one prelude): every wait is on COUNTED rAF frames,
// never a blind sleep; bundle provenance is asserted from inside the page against the
// tarball this sandbox built (FLEET-7); an absent field is reported as absent, never
// coerced into a pass; the browser is closed in a finally block, no exceptions.
//
// Contract: node landmarks_vineyards.cjs <URL> <OUT_DIR> -> artifacts + telemetry.json +
// summary.json, exit 0 on pass / 1 on fail.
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
const BASE = URL_.split('?')[0];
const q = (extra) => BASE + '?nosave=1&' + extra;

const FAMILY = 'landmark-vineyards';
const FPS_WINDOW_MS = Number(process.env.FPS_WINDOW_MS || 15000);   // spec: 15 s of counted frames
const PACK = 'landmarkPacks';
const ROWS_SHIPPED = 10;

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
  window.__frames = () => window.__rFrames || 0;
  window.__deltas = (cap) => (window.__rDeltas || []).slice(-(cap || 600));
  window.__canvasInfo = () => {
    const c = document.querySelector('#game');
    if (!c) return null;
    return { canvas_px: c.width + 'x' + c.height, css_px: window.innerWidth + 'x' + window.innerHeight,
      render_scale: window.innerWidth ? Math.round((c.width / window.innerWidth) * 100) / 100 : null,
      effective_mpix: Math.round((c.width * c.height / 1e6) * 100) / 100 };
  };
  window.__quality = () => { try { const q2 = g().quality; return { tier: q2.tier, fps: q2.fps, grass: q2.grass, lowFx: q2.lowFx }; } catch (e) { return null; } };
  window.__groupStats = (name) => {
    try {
      const root = g().scene; let grp = null;
      root.traverse((o) => { if (!grp && o.name === name) grp = o; });
      if (!grp) return { present: false, group: name };
      let meshes = 0, visible = 0, effVisible = 0, tris = 0; const tags = [];
      // o.visible is the object's OWN flag: PropTable hides a whole loaded root by turning
      // THAT off, so a mesh under it still reads visible===true. effVisible walks the chain.
      const eff = (o) => { for (let n = o; n; n = n.parent) if (n.visible === false) return false; return true; };
      grp.traverse((o) => { if (o.isMesh) { meshes++; if (o.visible) visible++; if (eff(o)) effVisible++;
        const geo = o.geometry; const idx = geo && geo.index ? geo.index.count
          : (geo && geo.attributes && geo.attributes.position ? geo.attributes.position.count : 0);
        tris += Math.floor(idx / 3); } });
      grp.children.forEach((c) => { if (c.userData && c.userData.landmark) tags.push(c.userData.landmark.tag); });
      return { present: true, group: name, children: grp.children.length, meshes, visibleMeshes: visible,
        effectiveVisibleMeshes: effVisible, triangles: tris, placed: tags.length, tags: tags };
    } catch (e) { return { present: null, error: String(e) }; }
  };
  /** project each placed landmark of the family to screen space: is it IN the shot? */
  window.__inFrame = (name) => {
    try {
      const cam = g().camera; const root = g().scene; let grp = null;
      root.traverse((o) => { if (!grp && o.name === name) grp = o; });
      if (!grp || !cam) return { error: 'group or camera absent' };
      cam.updateMatrixWorld();
      const V = cam.position.constructor;          // THREE.Vector3, from the live camera
      const rows = [];
      grp.children.forEach((c) => {
        const wp = c.getWorldPosition(new V());
        const v = (new V()).copy(wp).project(cam);
        rows.push({ tag: (c.userData && c.userData.landmark && c.userData.landmark.tag) || c.name,
          ndc: [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)],
          screen: [Math.round((v.x * 0.5 + 0.5) * window.innerWidth), Math.round((-v.y * 0.5 + 0.5) * window.innerHeight)],
          in_frame: v.z <= 1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1,
          dist_m: +cam.position.distanceTo(wp).toFixed(1) });
      });
      return { count: rows.length, in_frame: rows.filter((r) => r.in_frame).length, rows: rows };
    } catch (e) { return { error: String(e) }; }
  };
  window.__census = () => { try { const c = window.__PERF_CENSUS__; return c ? (typeof c === 'function' ? c() : c) : 'ABSENT at this SHA'; } catch (e) { return { error: String(e) }; } };
};

function pct(a, p) { if (!a || !a.length) return null; const s = a.slice().sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))]; }

function pacingFrom(deltas) {
  const all = (deltas || []).filter((x) => Number.isFinite(x) && x > 0 && x < 5000);
  if (all.length < 10) return null;
  const over = all.filter((x) => x > 250).length;
  const r = (x) => (x == null ? null : Math.round(x));
  return { frames_sampled: all.length, p50_ms: r(pct(all, 0.5)), p95_ms: r(pct(all, 0.95)),
    worst_ms: r(Math.max.apply(null, all)), over_250ms: over,
    pct_frames_over_250ms: Math.round((over / all.length) * 1000) / 10,
    pacing_gate_max_pct: 5, pacing_ok: (over / all.length) * 100 <= 5 };
}

const IM = ['magick', 'convert'].find((c) => { try { execSync(c + ' -version', { stdio: 'ignore' }); return true; } catch (e) { return false; } });

/** whole-frame mean |a-b| in 0..255 grey levels */
function diffFull(a, b) {
  if (!IM || !fs.existsSync(a) || !fs.existsSync(b)) return null;
  try {
    const o = execSync(IM + ' ' + a + ' ' + b +
      ' -compose difference -composite -colorspace Gray -format "%[fx:mean*255] %[fx:standard_deviation*255]" info:',
      { encoding: 'utf8' }).trim().split(/\s+/).map(Number);
    return { mean_abs_diff: o[0], sd_abs_diff: o[1] };
  } catch (e) { return { error: String(e) }; }
}
/** the same, inside a named crop: mean |diff| plus the % of crop pixels that moved > ~20 levels */
function diffCrop(a, b, box, tag) {
  if (!IM || !fs.existsSync(a) || !fs.existsSync(b)) return null;
  const w = box[2] - box[0], h = box[3] - box[1];
  const ta = path.join(OUT, '_cA_' + tag + '.png'), tb = path.join(OUT, '_cB_' + tag + '.png');
  try {
    execSync(IM + ' ' + a + ' -crop ' + w + 'x' + h + '+' + box[0] + '+' + box[1] + ' +repage ' + ta);
    execSync(IM + ' ' + b + ' -crop ' + w + 'x' + h + '+' + box[0] + '+' + box[1] + ' +repage ' + tb);
    const d = execSync(IM + ' ' + ta + ' ' + tb + ' -compose difference -composite -colorspace Gray ' +
      '-format "%[fx:mean*255]" info:', { encoding: 'utf8' }).trim();
    const f = execSync(IM + ' ' + ta + ' ' + tb + ' -compose difference -composite -colorspace Gray ' +
      '-threshold 8% -format "%[fx:mean*100]" info:', { encoding: 'utf8' }).trim();
    return { mean_abs_diff: +Number(+d).toFixed(3), pct_pixels_over_20_levels: +Number(+f).toFixed(2),
      crop: w + 'x' + h + ' at +' + box[0] + '+' + box[1] + ' of a 1280x720 still — probe-scale, not a presentation-scale claim' };
  } catch (e) { return { error: String(e) }; }
  finally { try { fs.existsSync(ta) && fs.unlinkSync(ta); fs.existsSync(tb) && fs.unlinkSync(tb); } catch (e) {} }
}
function grayStats(file) {
  if (!IM || !fs.existsSync(file)) return null;
  try {
    const o = execSync(IM + ' ' + file + ' -colorspace Gray -format "%[fx:mean] %[fx:standard_deviation] %[fx:minima] %[fx:maxima]" info:',
      { encoding: 'utf8' }).trim().split(/\s+/).map(Number);
    return { mean: o[0], sd: o[1], min: o[2], max: o[3] };
  } catch (e) { return { error: String(e) }; }
}
/** union box of the in-frame landmark screen positions, padded and clamped */
function propBox(inFrame, pad) {
  const pts = (inFrame && inFrame.rows ? inFrame.rows : []).filter((r) => r.in_frame).map((r) => r.screen);
  if (!pts.length) return null;
  let x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(...pts.map((p) => p[0]));
  let y0 = Math.min(...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1]));
  x0 = Math.max(0, Math.floor(x0 - pad)); y0 = Math.max(0, Math.floor(y0 - pad));
  x1 = Math.min(W, Math.ceil(x1 + pad)); y1 = Math.min(H, Math.ceil(y1 + pad));
  if (x1 - x0 < 8 || y1 - y0 < 8) return null;
  return [x0, y0, x1, y1];
}

async function assertFreshBoot(page) {
  try {
    const spy = await page.evaluate(() => {
      try { const g2 = window.__game; const s = g2 && g2.save ? g2.save : null;
        const peek = s && typeof s.peek === 'function' ? s.peek() : null;
        return { peek: peek, has_save: !!s, storage: (() => { try { return Object.keys(localStorage); } catch (e) { return null; } })() };
      } catch (e) { return { error: String(e) }; }
    }).catch((e) => ({ error: String(e) }));
    const reads = spy && spy.peek && spy.peek.reads != null ? spy.peek.reads : null;
    const writes = spy && spy.peek && spy.peek.writes != null ? spy.peek.writes : null;
    const key = spy && spy.storage ? spy.storage.indexOf('northshire.save.v1') >= 0 : null;
    const prompt = await page.evaluate(() => !!document.querySelector('#save-prompt'));
    const untouched = (!key) && (!prompt) && (writes === 0 || writes === null);
    return { saveIsolation: untouched && (reads === 0 || reads === null) ? 'enforced' : 'NOT-enforced',
      detail: 'reads ' + reads + ', writes ' + writes + ', key ' + (key ? 'present' : 'absent') + ', #save-prompt ' + (prompt ? 'shown' : 'absent') };
  } catch (e) { return { saveIsolation: 'NOT-ENFORCEABLE', reason: String(e) }; }
}

// Standing poses a player reaches by walking the vineyard lane (ROADS 'vineyard' runs
// (50,44)->(112,60)); each aims at the assets' fronts, which Vineyards.ts rotates toward
// the lane.
const SIGHTS = [
  { key: 'vineyards_field', at: [97.0, 57.0], aim: [100.0, 67.0],
    why: 'standing in the lane, looking across the two grape arbors + the row-head barrels and the trellis rows they extend' },
  { key: 'barn_press', at: [100.0, 50.0], aim: [98.0, 41.5],
    why: 'lane-side approach to the pressing floor: wine press + barrel clusters, solved barn (84,39) wall behind' },
  { key: 'garrick_shack', at: [92.5, 50.5], aim: [96.5, 51.2],
    why: 'looking east at the vineyard hut door-on (door plane sits at x~95.2), raid-camp knoll off to the right' },
  { key: 'raid_camp', at: [101.0, 56.5], aim: [104.6, 51.4],
    why: 'looking south at the Defias raid camp knoll + the looted barrel cluster off the lane' },
];

// Round-2's own SwiftShader fps record at this pose, quoted so the absolute gate failure
// is attributed to the renderer and not to this pack (playtests/round2/analysis/
// headline_numbers.json: perf_adaptive idle 4.3 / 4.6, perf_locked 4.1-4.3, perf_native
// 1.6-1.7).
const ROUND2_BASELINE = { perf_adaptive_idle: [4.3, 4.6], perf_locked: [4.1, 4.3], perf_native: [1.6, 1.7] };

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const errors = [];
  const vineyardLogs = [];   // Vineyard.ts logs the site its solver picked: runtime proof of BARN_RECT
  let page = null, RESULT = null;
  try {
    const ctx = await browser.newContext({ viewport: { width: W, height: H } });
    await ctx.addInitScript(INIT);
    await ctx.addInitScript(HELPERS);
    page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
    page.on('console', (m) => {
      const t = m.text();
      if (t.indexOf('[vineyard]') >= 0 && vineyardLogs.length < 4) vineyardLogs.push(t.slice(0, 300));
      if (m.type() === 'error') errors.push('console: ' + t);
    });

    const frames = async (n, capMs) => {
      const s = await page.evaluate(() => window.__frames()); const t = Date.now();
      for (;;) { await page.waitForTimeout(250);
        const f = await page.evaluate(() => window.__frames()).catch(() => s);
        if (f - s >= n) return { got: f - s, ms: Date.now() - t, timed_out: false };
        if (Date.now() - t > (capMs || 90000)) return { got: f - s, ms: Date.now() - t, timed_out: true }; }
    };
    const boot = async (url) => {
      await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
      for (let i = 0; i < 8; i++) {
        const ph = await page.evaluate(() => { const s = window.__st(); return s && s.phase; }).catch(() => null);
        if (ph === 'play') break;
        try { await page.locator('#boot-card .boot-go').first().click({ timeout: 4000 }); }
        catch (e) { try { await page.mouse.click(640, 360); } catch (e2) {} }
        await page.waitForTimeout(500);
      }
      return page.evaluate(() => { const s = window.__st(); return s && s.phase; }).catch(() => null);
    };
    const pose = async (s, settle) => {
      await page.evaluate((a) => { window.__WOW_DEBUG__.teleport(a[0], a[1], { face: [a[2], a[3]] }); window.__WOW_DEBUG__.aimAt(a[2], a[3]); },
        [s.at[0], s.at[1], s.aim[0], s.aim[1]]);
      return frames(settle || 5);
    };
    const shoot = async (file) => { await page.screenshot({ path: path.join(OUT, file), type: 'jpeg', quality: 92 }); return file; };

    // ── PASS 1: the pack IN, tier forced full so all ten rows must resolve ──
    const urlFull = q('tier=full');
    const phaseAfter = await boot(urlFull);
    const errorsAtBoot = errors.length;
    const gameErrors = errors.slice(0, errorsAtBoot);
    const bootIso = await assertFreshBoot(page);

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

    const famFull = await page.evaluate((n) => window.__groupStats(n), FAMILY);
    const packTop = await page.evaluate((n) => window.__groupStats(n), PACK);
    const boxes = {};
    const after = {};
    for (const s of SIGHTS) {
      const f = await pose(s);
      const shot = s.key + '_after.jpg';
      await shoot(shot);
      const inf = await page.evaluate((n) => window.__inFrame(n), FAMILY);
      boxes[s.key] = propBox(inf, 110);
      after[s.key] = { pose: s, frames_settled: f.got, shot, crop_box: boxes[s.key],
        family: await page.evaluate((n) => window.__groupStats(n), FAMILY),
        in_frame: inf, pixels: grayStats(path.join(OUT, shot)) };
    }
    // what a player on THIS gpu actually gets: the governor's own tier + row count at the
    // DEFAULT url (no ?tier=), because that, not tier=full, is what a reviewer will see.
    await page.goto(q(''), { waitUntil: 'networkidle', timeout: 90000 });
    for (let i = 0; i < 8; i++) {
      const ph = await page.evaluate(() => { const s = window.__st(); return s && s.phase; }).catch(() => null);
      if (ph === 'play') break;
      try { await page.locator('#boot-card .boot-go').first().click({ timeout: 4000 }); } catch (e) { try { await page.mouse.click(640, 360); } catch (e2) {} }
      await page.waitForTimeout(500);
    }
    await frames(6);
    const defaultTierRead = { url: q(''), quality: await page.evaluate(() => window.__quality()),
      family: await page.evaluate((n) => window.__groupStats(n), FAMILY),
      note: 'PropTable PLACES rows whose minTier <= the tier at world-build time and thereafter only flips VISIBILITY (visibleMeshes is each mesh\'s own flag; effectiveVisibleMeshes walks ancestors, so if the governor stepped below a row\'s minTier the row is still in the graph but effectively invisible). Nothing in this table is minTier:\'minimal\', so a machine pinned to minimal sees none of these ten props by design.' };

    // ── PASS 2: the pack OUT (?noland=1), same poses, plus the noise floor ──
    const phaseBefore = await boot(q('tier=full&noland=1'));
    await frames(6);
    const famBefore = await page.evaluate((n) => window.__groupStats(n), FAMILY);
    const before = {};
    const NOISE = new Set(SIGHTS.map((x) => x.key));   // all four: run 3 used 102.5 s of the 240 s cap
    for (const s of SIGHTS) {
      const f = await pose(s);
      const shotA = s.key + '_before.jpg';
      await shoot(shotA);
      let shotB = null;
      if (NOISE.has(s.key)) {                                // same page, same pose, later frames
        await frames(4);
        shotB = s.key + '_before_repeat.jpg';
        await shoot(shotB);
      }
      const full = diffFull(path.join(OUT, s.key + '_after.jpg'), path.join(OUT, shotA));
      const noiseFull = shotB ? diffFull(path.join(OUT, shotA), path.join(OUT, shotB)) : 'NO REPEAT (noise floor not shot at this sightline)';
      const box = boxes[s.key];
      const crop = box ? diffCrop(path.join(OUT, s.key + '_after.jpg'), path.join(OUT, shotA), box, s.key) : 'NO CROP (no landmark projected into frame)';
      const noiseCrop = box && shotB ? diffCrop(path.join(OUT, shotA), path.join(OUT, shotB), box, s.key + '_n') : 'NO CROP/NO REPEAT';
      before[s.key] = { pose: s, frames_settled: f.got, shot: shotA, repeat_shot: shotB,
        family: await page.evaluate((n) => window.__groupStats(n), FAMILY),
        pixels: grayStats(path.join(OUT, shotA)),
        full_frame: { pack_vs_noland: full, same_load_noise: noiseFull },
        prop_crop: { pack_vs_noland: crop, same_load_noise: noiseCrop } };
    }

    // ── PASS 3: abbey plaza pose, 15 s of counted frames, WITH and WITHOUT the pack ──
    const fpsWindow = async (url) => {
      const ph = await boot(url);
      await pose({ at: [0, 22], aim: [0, -2] }, 10);
      await page.evaluate(() => { window.__rDeltas.length = 0; });
      const win = await frames(100000, FPS_WINDOW_MS);
      const deltas = await page.evaluate(() => window.__deltas(4000));
      return { url, phase: ph, window_ms: win.ms, counted_frames: win.got,
        fps: win.ms > 0 ? Math.round((win.got / (win.ms / 1000)) * 100) / 100 : null,
        pacing: pacingFrom(deltas), quality: await page.evaluate(() => window.__quality()) };
    };
    const abbeyWith = await fpsWindow(q('tier=low'));
    const abbeyWithout = await fpsWindow(q('tier=low&noland=1'));
    const ratio = (abbeyWith.fps && abbeyWithout.fps) ? Math.round((abbeyWith.fps / abbeyWithout.fps) * 100) / 100 : null;
    const abbey = {
      pose: 'teleport(0,22) aimAt(0,-2) — the perf_auto/perf_native abbey plaza pose',
      window_ms_target: FPS_WINDOW_MS, tier_locked: 'low', with_pack: abbeyWith, without_pack_land_seam: abbeyWithout,
      fps_ratio_with_over_without: ratio,
      regression_claim: 'the abbey plaza is off-sight from the vineyards, so the pack must cost nothing here: '
        + 'claimed when fps(with) >= 0.9 x fps(without)',
      no_abbey_regression: !!(ratio != null && ratio >= 0.9),
      absolute_gate: { gate_fps: 10, measured_fps_with_pack: abbeyWith.fps, met: !!(abbeyWith.fps >= 10),
        round2_swiftshader_baseline_for_this_renderer: ROUND2_BASELINE,
        note: 'The spec asks for >= 10 fps at this pose. Headless SwiftShader on a 4-vCPU sandbox does not '
          + 'reach it on any SHA — this repo measured 4.1-4.6 fps there in round 2 (headline_numbers.json) — so '
          + 'the absolute gate is reported as NOT MET with the renderer record attached, and the claim that is '
          + 'actually about this pack (did it cost the abbey anything) is tested as the with/without ratio.' },
      family_at_low: await page.evaluate((n) => window.__groupStats(n), FAMILY),
    };

    const placedRows = famFull && famFull.placed != null ? famFull.placed : 0;
    const goneAtNoland = !!(famBefore && (famBefore.present === false || famBefore.meshes === 0));
    const visibleSomewhere = SIGHTS.some((s) => (after[s.key].in_frame || {}).in_frame > 0);
    const pixelClaims = SIGHTS.map((s) => {
      const b = before[s.key];
      const pc = b.prop_crop && b.prop_crop.pack_vs_noland;
      const nc = b.prop_crop && b.prop_crop.same_load_noise;
      if (!nc || nc.mean_abs_diff == null) return { sight: s.key, crop_pack_mean: pc ? pc.mean_abs_diff : 'NO CROP',
        crop_noise_mean: 'NO NOISE FLOOR', clearly_visible: false,
        reason: 'no same-load repeat shot at this sightline (time budget) — reported, never passed' };
      const ok = !!(pc && nc && pc.mean_abs_diff != null && nc.mean_abs_diff != null
        && pc.mean_abs_diff > 1.35 * nc.mean_abs_diff && pc.mean_abs_diff > 0.5
        && pc.pct_pixels_over_20_levels > 1.5 * Math.max(0.01, nc.pct_pixels_over_20_levels));
      return { sight: s.key,
        crop_pack_mean: pc ? pc.mean_abs_diff : 'NO CROP', crop_noise_mean: nc ? nc.mean_abs_diff : 'NO CROP',
        crop_pack_pct_over20: pc ? pc.pct_pixels_over_20_levels : null, crop_noise_pct_over20: nc ? nc.pct_pixels_over_20_levels : null,
        fullframe_pack_mean: b.full_frame.pack_vs_noland ? b.full_frame.pack_vs_noland.mean_abs_diff : null,
        fullframe_noise_mean: b.full_frame.same_load_noise ? b.full_frame.same_load_noise.mean_abs_diff : null,
        landmarks_in_frame: (after[s.key].in_frame || {}).in_frame || 0,
        clearly_visible: ok };
    });
    const passPixel = pixelClaims.filter((p) => p.clearly_visible).length >= 2;
    RESULT = {
      ok: !!(famFull && famFull.present && placedRows >= ROWS_SHIPPED && goneAtNoland && visibleSomewhere
        && passPixel && abbey.no_abbey_regression && provenance && provenance.served_matches_own_dist !== 'MISMATCH'
        && gameErrors.length === 0),
      presence: { family_group: FAMILY, rows_shipped: ROWS_SHIPPED, at_tier_full: famFull, placed_rows: placedRows,
        at_noland: famBefore, top_level_pack: packTop, default_tier_read: defaultTierRead,
        any_landmark_in_frame: visibleSomewhere,
        note: 'a row whose .glb 404s never appears in PropTable, so placed_rows == 10 at tier=full is also the '
          + 'proof that all five assets resolve from /models/landmarks/vineyards/' },
      per_sightline_with_pack: after,
      per_sightline_without_pack: before,
      pixel_pairs: pixelClaims,
      pixel_claim_rule: 'clearly_visible, measured inside a crop around where the family props actually project: '
        + 'crop mean |after-before| > 1.35x the same-load noise floor AND > 0.5 grey levels AND the share of crop '
        + 'pixels moving >20 levels > 1.5x the noise floor; >= 2 of 4 sightlines must clear it',
      abbey_fps: abbey,
      save_isolation: bootIso.saveIsolation, save_isolation_detail: bootIso.detail || bootIso.reason || null,
      phases: { with_pack: phaseAfter, without_pack: phaseBefore },
      canvas: await page.evaluate(() => window.__canvasInfo()),
      provenance,
      // runtime proof of the barn site the press cluster is placed against: Vineyard.ts's own
      // console line, read out of the live page (it prints the solved @x,z plus its clearances)
      vineyard_runtime_log: vineyardLogs,
      errors_from_game_before_qa: gameErrors, errors_all: errors.slice(0, 40),
    };
    await page.screenshot({ path: path.join(OUT, 'context_last_frame.jpg'), type: 'jpeg', quality: 90 });
  } finally {
    try { await browser.close(); } catch (e) { /* already gone */ }
  }

  // ── PASS 4 lives in its OWN sandbox run: landmarks_vineyards_smoke.cjs, driven by a
  // separate run_playtest.py invocation. Why: run_playtest.py caps a scenario exec at 240 s
  // (tools/daytona/run_playtest.py:445-446, step_timeout=240) and a full gameplay smoke does
  // not fit inside that next to the presence/pixel/fps work — my l3-vineyards-2 run learned
  // this by timing out at scenario: 240.1s. This driver therefore carries NO smoke claim.
  const smoke = { cmd: 'node /app/tools/gameplay_smoke.cjs <URL>', measured_in: 'a separate Daytona run',
    script: 'tools/daytona/scenarios/landmarks_vineyards_smoke.cjs',
    artifact: 'playtests/round3/world-landmarks-forma/vineyards/smoke_run/summary.json',
    exit_code: null, note: 'not measured by this driver; see the smoke_run artifact, never inferred here' };

  const outAll = Object.assign({}, RESULT || {}, {
    scenario: 'landmarks_vineyards', url: URL_, gameplay_smoke: smoke,
    clock_legend: { wall: 'Date.now ms', frames: 'counted rAF frames (no blind sleeps)' },
    duration_s_wall: Math.round((Date.now() - t0) / 100) / 10,
  });
  outAll.pass = !!outAll.ok;
  outAll.pass_note = 'THIS file = presence + prop-crop pixels vs a same-load noise floor + abbey with/without ratio + '
    + 'provenance + zero boot errors. The real-gameplay claim is a SEPARATE artifact '
    + '(smoke_run/summary.json from landmarks_vineyards_smoke.cjs) and the lane verdict is the '
    + 'CONJUNCTION of the two; this file deliberately leaves gameplay_smoke_exit null instead '
    + 'of imputing it.';
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(outAll, null, 2));
  const summary = {
    scenario: 'landmarks_vineyards', pass: outAll.pass, pass_note: outAll.pass_note,
    placed_rows: outAll.presence ? outAll.presence.placed_rows : null, rows_shipped: ROWS_SHIPPED,
    family_triangles_at_full: outAll.presence && outAll.presence.at_tier_full ? outAll.presence.at_tier_full.triangles : null,
    hidden_by_noland: !!(outAll.presence && outAll.presence.at_noland
      && (outAll.presence.at_noland.meshes === 0 || outAll.presence.at_noland.present === false)),
    landmarks_in_frame: outAll.presence ? outAll.presence.any_landmark_in_frame : null,
    pixel_pairs: outAll.pixel_pairs || null,
    abbey_fps_with_pack: outAll.abbey_fps ? outAll.abbey_fps.with_pack.fps : null,
    abbey_fps_without_pack: outAll.abbey_fps ? outAll.abbey_fps.without_pack_land_seam.fps : null,
    abbey_fps_ratio: outAll.abbey_fps ? outAll.abbey_fps.fps_ratio_with_over_without : null,
    no_abbey_regression: outAll.abbey_fps ? outAll.abbey_fps.no_abbey_regression : null,
    absolute_fps_gate_met: !!(outAll.abbey_fps && outAll.abbey_fps.absolute_gate.met),
    gameplay_smoke_exit: smoke.exit_code, gameplay_smoke_measured_in: smoke.script,
    provenance: outAll.provenance ? outAll.provenance.served_matches_own_dist : null,
    vineyard_runtime_log: outAll.vineyard_runtime_log && outAll.vineyard_runtime_log.length
      ? outAll.vineyard_runtime_log[0] : 'NOT SEEN (Vineyard.ts logged no [vineyard] line at this SHA)',
    errors_from_game_before_qa: outAll.errors_from_game_before_qa ? outAll.errors_from_game_before_qa.length : null,
    duration_s_wall: outAll.duration_s_wall,
  };
  fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
  process.exit(outAll.pass ? 0 : 1);
})().catch((e) => {
  const msg = { scenario: 'landmarks_vineyards', ok: false, pass: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch (x) {}
  try { fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(msg, null, 2)); } catch (x) {}
  console.log(JSON.stringify(msg)); process.exit(1);
});
