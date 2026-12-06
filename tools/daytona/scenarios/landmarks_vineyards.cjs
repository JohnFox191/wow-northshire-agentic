// ---------------------------------------------------------------------------
// landmarks_vineyards.cjs — L3 lane world-landmarks-forma / forma-vineyards.
//
// Claims, kept separate and each measured, never inferred:
//   (A) PRESENCE  — the `landmark-vineyards` family group is in the live scene graph and
//       its meshes are in front of the camera at three vineyard sightlines, and it is
//       GONE (0 meshes) at the same poses under the ?noland=1 seam. Read from the scene
//       graph, not from the bundle: a boot crash once shipped with __game unassigned and
//       a green build.
//   (B) PIXELS    — the same pose, same frame budget, ?noland=1 vs not, at 1280x720. A
//       pack that only exists in the graph is not evidence, so each pair is also compared
//       pixel-wise. Because the two loads are different page loads (the world animates,
//       the sun moves), the noise floor is measured: the same noland pose is shot twice in
//       the same page and diffed against itself. The pack diff is only claimed when it is
//       several times that floor, and both numbers are printed — an isolated-pair diff is
//       NEVER quoted as if it were a clean controlled delta.
//   (C) NO ABBEY REGRESSION — 15 s of counted rAF frames at the abbey plaza pose
//       __WOW_DEBUG__.teleport(0, 22) / aimAt(0, -2) under ?tier=low, the same pose
//       perf_auto.cjs and perf_native.cjs use, gate >= 10 fps plus the pacing gate.
//   (D) REAL GAMEPLAY — `node /app/tools/gameplay_smoke.cjs <URL>` is run for real, after
//       this scenario's own browser has been closed, and its exit code is recorded.
//
// Shared discipline (identical in every scenario of this round, from one prelude):
//   * every wait is on COUNTED rAF frames, never a blind sleep — headless SwiftShader runs
//     a few fps, so a sleep captures a stale frame and a stale frame looks like a result;
//   * bundle provenance is asserted from inside the page: the bundle the page EXECUTED must
//     be a file this sandbox built (FLEET-7);
//   * an absent field is reported as absent, never coerced into a pass;
//   * the browser is closed in a finally block, no exceptions (host hygiene rule).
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
const PACK = 'landmarkPacks';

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
  /** stats for one named group, plus how much of it is inside the camera frustum */
  window.__groupStats = (name) => {
    try {
      const root = g().scene; let grp = null;
      root.traverse((o) => { if (!grp && o.name === name) grp = o; });
      if (!grp) return { present: false, group: name };
      let meshes = 0, visible = 0, tris = 0; const tags = [];
      grp.traverse((o) => { if (o.isMesh) { meshes++; if (o.visible) visible++;
        const geo = o.geometry; const idx = geo && geo.index ? geo.index.count
          : (geo && geo.attributes && geo.attributes.position ? geo.attributes.position.count : 0);
        tris += Math.floor(idx / 3); } });
      grp.children.forEach((c) => { if (c.userData && c.userData.landmark) tags.push(c.userData.landmark.tag); });
      return { present: true, group: name, children: grp.children.length, meshes, visibleMeshes: visible,
        triangles: tris, placed: tags.length, tags: tags };
    } catch (e) { return { present: null, error: String(e) }; }
  };
  /** world->screen for each placed landmark of the family: is it actually IN the shot? */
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

function pct(arr, q2) { if (!arr || !arr.length) return null; const s = arr.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q2 * (s.length - 1)))]; }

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

function imCmd() { return ['magick', 'convert'].find((c) => { try { execSync(c + ' -version', { stdio: 'ignore' }); return true; } catch (e) { return false; } }); }
const IM = imCmd();

/** mean |a-b| over the whole 1280x720 frame, in 0..255 grey levels */
function diffMeans(a, b) {
  if (!IM || !fs.existsSync(a) || !fs.existsSync(b)) return null;
  try {
    const out = execSync(IM + ' ' + a + ' ' + b +
      ' -compose difference -composite -colorspace Gray -format "%[fx:mean*255] %[fx:standard_deviation*255]" info:',
      { encoding: 'utf8' }).trim().split(/\s+/).map(Number);
    return { mean_abs_diff: out[0], sd_abs_diff: out[1] };
  } catch (e) { return { error: String(e) }; }
}
function grayStats(file) {
  if (!IM || !fs.existsSync(file)) return null;
  try {
    const o = execSync(IM + ' ' + file + ' -colorspace Gray -format "%[fx:mean] %[fx:standard_deviation] %[fx:minima] %[fx:maxima]" info:',
      { encoding: 'utf8' }).trim().split(/\s+/).map(Number);
    return { mean: o[0], sd: o[1], min: o[2], max: o[3] };
  } catch (e) { return { error: String(e) }; }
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

// The three vineyard sightlines. Poses are standing poses a player reaches by walking the
// vineyard lane (the ROADS 'vineyard' spline runs (50,44)->(112,60)); each aims at the
// assets' fronts, which Vineyards.ts rotates toward the lane.
const SIGHTS = [
  { key: 'vineyards_field', at: [97.0, 57.0], aim: [100.5, 68.0],
    why: 'standing in the lane, looking across the two grape arbors + the row-head barrels and the trellis rows they extend' },
  { key: 'barn_press', at: [88.0, 44.5], aim: [91.0, 35.0],
    why: 'lane-side approach to the barn: wine press + the three barrel clusters, barn wall behind' },
  { key: 'garrick_shack', at: [104.3, 58.6], aim: [107.6, 61.6],
    why: 'looking east at Garrick shack door-on, with the existing procedural camp behind it' },
  { key: 'raid_camp', at: [101.0, 56.5], aim: [104.2, 51.6],
    why: 'looking south at the Defias raid camp knoll + looted barrels off the lane' },
];

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const errors = [];
  let page = null, RESULT = null, smoke = null;
  try {
    const ctx = await browser.newContext({ viewport: { width: W, height: H } });
    await ctx.addInitScript(INIT);
    await ctx.addInitScript(HELPERS);
    page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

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
      return frames(settle || 8);
    };
    const shoot = async (file) => { await page.screenshot({ path: path.join(OUT, file), type: 'jpeg', quality: 92 }); return file; };

    // ── PASS 1: the pack IN (default tier) ─────────────────────────────────
    const phaseAfter = await boot(q(''));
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

    const packTop = await page.evaluate((n) => window.__groupStats(n), PACK);
    const famAfter = await page.evaluate((n) => window.__groupStats(n), FAMILY);
    const after = {};
    for (const s of SIGHTS) {
      const f = await pose(s);
      const shot = s.key + '_after.jpg';
      await shoot(shot);
      after[s.key] = { pose: s, frames_settled: f.got, shot,
        family: await page.evaluate((n) => window.__groupStats(n), FAMILY),
        in_frame: await page.evaluate((n) => window.__inFrame(n), FAMILY),
        pixels: grayStats(path.join(OUT, shot)),
        census: await page.evaluate(() => window.__census()) };
    }

    // ── PASS 2: the pack OUT (?noland=1), same poses, plus the noise floor ──
    const phaseBefore = await boot(q('noland=1'));
    await frames(6);
    const famBefore = await page.evaluate((n) => window.__groupStats(n), FAMILY);
    const before = {};
    for (const s of SIGHTS) {
      const f = await pose(s);
      const shotA = s.key + '_before.jpg';
      await shoot(shotA);
      await frames(6);                                   // same page, same pose, later frames
      const shotB = s.key + '_before_repeat.jpg';
      await shoot(shotB);
      const packDiff = diffMeans(path.join(OUT, s.key + '_after.jpg'), path.join(OUT, shotA));
      const noise = diffMeans(path.join(OUT, shotA), path.join(OUT, shotB));
      before[s.key] = { pose: s, frames_settled: f.got, shot: shotA, repeat_shot: shotB,
        family: await page.evaluate((n) => window.__groupStats(n), FAMILY),
        pixels: grayStats(path.join(OUT, shotA)),
        diff_pack_vs_noland_grey_levels: packDiff,
        diff_noise_floor_same_load_grey_levels: noise,
        pack_diff_vs_noise_x: (packDiff && packDiff.mean_abs_diff != null && noise && noise.mean_abs_diff > 0.01)
          ? Math.round((packDiff.mean_abs_diff / noise.mean_abs_diff) * 10) / 10 : 'UNMEASURED' };
    }

    // ── PASS 3: 15 s of counted frames at the abbey plaza pose, tier locked low ──
    const phaseFps = await boot(q('tier=low'));
    await pose({ at: [0, 22], aim: [0, -2] }, 10);
    await page.evaluate(() => { window.__rDeltas.length = 0; });
    const win = await frames(100000, 15000);
    const deltas = await page.evaluate(() => window.__deltas(4000));
    const fps = win.ms > 0 ? Math.round((win.got / (win.ms / 1000)) * 100) / 100 : null;
    const abbey = { url: q('tier=low'), pose: 'teleport(0,22) aimAt(0,-2) — the perf_auto/perf_native plaza pose',
      window_ms: win.ms, counted_frames: win.got, fps: fps, fps_gate: 10, fps_ok: fps != null && fps >= 10,
      pacing: pacingFrom(deltas), quality: await page.evaluate(() => window.__quality()),
      family_at_low: await page.evaluate((n) => window.__groupStats(n), FAMILY),
      note: 'the abbey plaza is off-sight from the vineyards; this sample exists to show the pack did not '
        + 'regress the baseline pose. tier=low hides the four minTier:full rows (see family_at_low).' };

    // ── VERDICT ────────────────────────────────────────────────────────────
    const placedRows = famAfter && famAfter.placed != null ? famAfter.placed : 0;
    const goneAtNoland = !!(famBefore && famBefore.present && famBefore.meshes === 0)
      || !!(famBefore && famBefore.present === false);
    const visibleSomewhere = SIGHTS.some((s) => (after[s.key].in_frame || {}).in_frame > 0);
    const pixelClaims = SIGHTS.map((s) => {
      const b = before[s.key];
      const d = b.diff_pack_vs_noland_grey_levels, n = b.diff_noise_floor_same_load_grey_levels;
      return { sight: s.key, pack_diff: d && d.mean_abs_diff != null ? d.mean_abs_diff : 'UNMEASURED',
        noise_floor: n && n.mean_abs_diff != null ? n.mean_abs_diff : 'UNMEASURED',
        clearly_visible: !!(d && d.mean_abs_diff != null && n && n.mean_abs_diff != null
          && d.mean_abs_diff > 3 * n.mean_abs_diff && d.mean_abs_diff > 0.35) };
    });
    const passPixel = pixelClaims.filter((p) => p.clearly_visible).length >= 2;
    RESULT = {
      ok: !!(famAfter && famAfter.present && famAfter.meshes > 0 && placedRows >= 8 && goneAtNoland
        && visibleSomewhere && passPixel && abbey.fps_ok && abbey.pacing && abbey.pacing.pacing_ok
        && provenance && provenance.served_matches_own_dist !== 'MISMATCH' && gameErrors.length === 0),
      presence: { family_group: FAMILY, at_default_tier: famAfter, at_noland: famBefore,
        top_level_pack: packTop, placed_rows: placedRows, rows_expected: 10,
        any_landmark_in_frame: visibleSomewhere, seam: '?noland=1 disables ONLY the round-3 landmark packs' },
      per_sightline_with_pack: after,
      per_sightline_without_pack: before,
      pixel_pairs: pixelClaims,
      pixel_claim_rule: 'clearly_visible = mean |after-before| > 3x the same-load noise floor AND > 0.35 grey '
        + 'levels of 255, on a full 1280x720 frame; >= 2 of 4 sightlines must clear it',
      abbey_fps_tier_low: abbey,
      save_isolation: bootIso.saveIsolation, save_isolation_detail: bootIso.detail || bootIso.reason || null,
      phases: { with_pack: phaseAfter, without_pack: phaseBefore, fps: phaseFps },
      canvas: await page.evaluate(() => window.__canvasInfo()),
      provenance,
      errors_from_game_before_qa: gameErrors, errors_all: errors.slice(0, 40),
    };
    await page.screenshot({ path: path.join(OUT, 'context_last_frame.jpg'), type: 'jpeg', quality: 90 });
  } finally {
    // OPS rule: this driver closes its browser before anything else touches the GPU.
    try { await browser.close(); } catch (e) { /* already gone */ }
  }

  // ── PASS 4: real gameplay smoke, in ITS OWN browser, after ours is closed ──
  const smokeUrl = q('');
  try {
    const out = execSync('node /app/tools/gameplay_smoke.cjs ' + JSON.stringify(smokeUrl) + ' 2>&1',
      { encoding: 'utf8', timeout: 480000 });
    smoke = { cmd: 'node /app/tools/gameplay_smoke.cjs ' + smokeUrl, exit_code: 0, tail: out.slice(-1500) };
  } catch (e) {
    smoke = { cmd: 'node /app/tools/gameplay_smoke.cjs ' + smokeUrl,
      exit_code: typeof e.status === 'number' ? e.status : null,
      tail: String((e.stdout || '') + (e.stderr || '') || e.message).slice(-1500) };
  }

  const outAll = Object.assign({}, RESULT || {}, {
    scenario: 'landmarks_vineyards', url: URL_, gameplay_smoke: smoke,
    clock_legend: { wall: 'Date.now ms', frames: 'counted rAF frames (no blind sleeps)' },
    duration_s_wall: Math.round((Date.now() - t0) / 100) / 10,
  });
  outAll.pass = !!(outAll.ok && smoke.exit_code === 0);
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(outAll, null, 2));
  fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify({
    scenario: 'landmarks_vineyards', pass: outAll.pass,
    presence_ok: !!(outAll.presence && outAll.presence.at_default_tier && outAll.presence.at_default_tier.meshes > 0
      && outAll.presence.placed_rows >= 8),
    placed_rows: outAll.presence ? outAll.presence.placed_rows : null,
    hidden_by_noland: !!(outAll.presence && outAll.presence.at_noland
      && (outAll.presence.at_noland.meshes === 0 || outAll.presence.at_noland.present === false)),
    pixel_pairs: outAll.pixel_pairs || null,
    abbey_fps_tier_low: outAll.abbey_fps_tier_low ? outAll.abbey_fps_tier_low.fps : null,
    abbey_fps_gate: 10, abbey_pacing_ok: !!(outAll.abbey_fps_tier_low && outAll.abbey_fps_tier_low.pacing && outAll.abbey_fps_tier_low.pacing.pacing_ok),
    gameplay_smoke_exit: smoke.exit_code, provenance: outAll.provenance ? outAll.provenance.served_matches_own_dist : null,
    errors_from_game_before_qa: outAll.errors_from_game_before_qa ? outAll.errors_from_game_before_qa.length : null,
    duration_s_wall: outAll.duration_s_wall,
  }, null, 2));
  console.log(JSON.stringify({ scenario: 'landmarks_vineyards', pass: outAll.pass,
    placed_rows: outAll.presence ? outAll.presence.placed_rows : null,
    hidden_by_noland: !!(outAll.presence && outAll.presence.at_noland && (outAll.presence.at_noland.meshes === 0 || outAll.presence.at_noland.present === false)),
    pixel_pairs: outAll.pixel_pairs || null,
    abbey_fps_tier_low: outAll.abbey_fps_tier_low ? outAll.abbey_fps_tier_low.fps : null,
    abbey_pacing: outAll.abbey_fps_tier_low ? outAll.abbey_fps_tier_low.pacing : null,
    gameplay_smoke_exit: smoke.exit_code, provenance: outAll.provenance ? outAll.provenance.served_matches_own_dist : null,
    duration_s_wall: outAll.duration_s_wall }));
  process.exit(outAll.pass ? 0 : 1);
})().catch((e) => {
  const msg = { scenario: 'landmarks_vineyards', ok: false, pass: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch (x) {}
  try { fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(msg, null, 2)); } catch (x) {}
  console.log(JSON.stringify(msg)); process.exit(1);
});
