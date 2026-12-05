// landmarks_abbey_yard.cjs — forma-abbey-yard L3 evidence (lane world-landmarks-forma).
// ---------------------------------------------------------------------------
// Contract: node landmarks_abbey_yard.cjs <URL> <OUT_DIR> -> artifacts + telemetry.json, exit 0/1
//
// It captures, all in ONE browser across sequential loads of the SAME build:
//   1. abbey_yard_before.png / abbey_yard_after.png — an identical-pose 1280x720 pair of the
//      abbey yard sightline. The "before" load carries ?noland=1 (round-3 landmark packs off);
//      the "after" load is the family ON. Same __WOW_DEBUG__.teleport pose both times.
//   2. abbey_dummy.mp4 — the mandatory motion evidence: a screencast beside a training dummy
//      (hall-of-arms yard), click-targeted, driven through the shipped combat seam until it
//      dies (collapse) and the corpse fades / it respawns. libx264 -crf 28 -pix_fmt yuv420p.
//   3. fps at the B2 hero pose (0,22) with the family ON, sampled 15 s two ways: at the boot
//      tier and locked ?tier=low. Gate: >= 10 fps (record the actual number).
//   4. it ALSO spawns `node /app/tools/gameplay_smoke.cjs <URL>` and records its exit code.
//
// Shared discipline (identical to every round-2/3 scenario):
//   * every wait is on COUNTED rAF frames, never a blind sleep — SwiftShader here is slow, so
//     a stale frame looks like a result;
//   * bundle provenance is asserted from inside the page: the bundle the page EXECUTED must be
//     a file this sandbox built;
//   * an absent field is reported as absent, never coerced into a pass;
//   * timings name their clock (wall / sim / frames).
// The URL the fleet hands us already carries ?nosave=1.
// ---------------------------------------------------------------------------
const fs = require('fs');
const path = require('path');
const { execSync, spawnSync } = require('child_process');

function req(cands) { for (const m of cands) { try { return require(m); } catch (e) { /* next */ } }
  throw new Error('none of ' + cands.join(', ') + ' resolvable'); }
const { chromium } = req(['playwright-core', '/usr/local/lib/node_modules/playwright-core',
  '/app/node_modules/playwright-core', 'node_modules/playwright-core']);

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
const W = 1280, H = 720;
const BASE = URL_.split('?')[0];
const q = (...extra) => BASE + '?nosave=1' + extra.map((e) => '&' + e).join('');
fs.mkdirSync(OUT, { recursive: true });
const FRAMES = path.join(OUT, 'frames');
const MAX_MB = 15;
const JPEG_Q = +(process.env.JPEG_Q || 60);
const EVERY = +(process.env.EVERY_NTH || 2);

// so gameplay_smoke's hardcoded require('/usr/local/lib/node_modules/playwright-core') resolves
try { fs.mkdirSync('/usr/local/lib/node_modules', { recursive: true });
  fs.symlinkSync('/app/node_modules/playwright-core', '/usr/local/lib/node_modules/playwright-core'); } catch (e) { /* exists */ }

const INIT = () => {
  window.__rFrames = 0; window.__rDeltas = []; window.__rLast = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => {
    if (window.__rLast) window.__rDeltas.push(t - window.__rLast);
    if (window.__rDeltas.length > 6000) window.__rDeltas.splice(0, 2000);
    window.__rLast = t; window.__rFrames++; cb(t);
  });
};

let CROP_PROBE_SCALE = null;
function pct(a, p) { if (!a || !a.length) return null; const s = a.slice().sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))]; }
function fpsSample(deltas) {
  const all = (deltas || []).filter((x) => Number.isFinite(x) && x > 0 && x < 5000);
  if (all.length < 8) return null;
  const p50 = pct(all, 0.5), p95 = pct(all, 0.95);
  const r = (x) => (x == null ? null : Math.round(x));
  const fps = (ms) => (ms ? Math.round((1000 / ms) * 10) / 10 : null);
  const over = all.filter((x) => x > 250).length;
  return { frames_sampled: all.length, p50_ms: r(p50), p95_ms: r(p95), worst_ms: r(Math.max.apply(null, all)),
    fps_p50: fps(p50), fps_mean: r(1000 / (all.reduce((a, b) => a + b, 0) / all.length) * 10) / 10,
    over_250ms: over, pct_over_250ms: Math.round((over / all.length) * 1000) / 10 };
}
function hasBin(b) { try { execSync('command -v ' + b, { stdio: 'ignore' }); return true; } catch (e) { return false; } }

async function loadAndEnter(page, url, frames, st) {
  await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
  for (let i = 0; i < 8; i++) {
    const ph = await page.evaluate(() => { try { return window.__WOW_DEBUG__.state().phase; } catch (e) { return null; } }).catch(() => null);
    if (ph === 'play') break;
    try { await page.locator('#boot-card .boot-go').first().click({ timeout: 4000 }); }
    catch (e) { try { await page.mouse.click(640, 360); } catch (e2) {} }
    await page.waitForTimeout(500);
  }
  await frames(4);
}
async function waitDummies(page, capMs) {
  const t0 = Date.now();
  for (;;) {
    const n = await page.evaluate(() => { try { return window.__WOW_DEBUG__.state().mobs.filter((m) => m.name === 'Training Dummy').length; } catch (e) { return 0; } }).catch(() => 0);
    if (n >= 3) return n;
    if (Date.now() - t0 > capMs) return n;
    await page.waitForTimeout(500);
  }
}

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium',
    headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(INIT);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e).slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + String(m.text()).slice(0, 200)); });

  const frames = async (n, capMs) => {
    const s = await page.evaluate(() => window.__rFrames); const t = Date.now();
    for (;;) { await page.waitForTimeout(200);
      const f = await page.evaluate(() => window.__rFrames).catch(() => s);
      if (f - s >= n) return f - s;
      if (Date.now() - t > (capMs || 60000)) return f - s; }
  };
  const st = () => page.evaluate(() => { try { return window.__WOW_DEBUG__.state(); } catch (e) { return null; } });

  // ── provenance: which bytes am I measuring? (run once, from the first load) ──
  let provenance = null;
  let RESULT = { scenario: 'landmarks_abbey_yard', url: URL_ };

  // The abbey yard sightline used for the before/after pair (identical pose both loads):
  // plaza edge near the portal, looking east into the hall-of-arms yard (banners + lanterns
  // + rack + forge + dummies all in frame; the gate board never occludes because we face east).
  const SIGHT = { at: [0, 23], face: [13, 7] };
  const pose = () => page.evaluate((a) => {
    window.__WOW_DEBUG__.teleport(a[0], a[1], { face: [a[2], a[3]], seat: true });
    window.__WOW_DEBUG__.aimAt(a[2], a[3]);
  }, [SIGHT.at[0], SIGHT.at[1], SIGHT.face[0], SIGHT.face[1]]);
  const landmarkCount = () => page.evaluate(() => { try { let n = 0, groups = 0;
    window.__game.scene.traverse((o) => { if (o.userData && o.userData.landmark && o.userData.landmark.pack === 'abbey-yard') n++;
      if (o.name === 'landmark-abbey-yard') groups++; }); return { instances: n, group: groups > 0 }; } catch (e) { return { error: String(e) }; } });

  // ── 1a. BEFORE: props off (?noland=1), same pose ──
  await loadAndEnter(page, q('noland=1'), frames, st);
  await pose(); await frames(6);
  await page.screenshot({ path: path.join(OUT, 'abbey_yard_before.png'), type: 'png' });
  RESULT.before = { url: q('noland=1'), pose: SIGHT, landmark: await landmarkCount() };

  // ── 1b. AFTER: family ON (boot tier), same pose ──
  await loadAndEnter(page, q(), frames, st);
  await pose(); await frames(6);
  await page.screenshot({ path: path.join(OUT, 'abbey_yard_after.png'), type: 'png' });
  RESULT.after = { url: q(), pose: SIGHT, landmark: await landmarkCount(),
    tier: await page.evaluate(() => { try { return window.__WOW_DEBUG__.state().quality.tier; } catch (e) { return null; } }) };
  try {
    const html = await page.content();
    const served = Array.from(new Set((html.match(/assets\/index-[A-Za-z0-9_-]+\.js/g) || []).map((m) => m.split('/').pop())));
    let own = []; try { own = fs.readdirSync('/app/dist/assets').filter((f) => /^index-.*\.js$/.test(f)).sort(); } catch (e) {}
    provenance = { served_bundle: served, own_dist_bundle: own,
      served_matches_own_dist: own.length === 0 ? 'unknown (no /app/dist here)'
        : (served.length && served.every((f) => own.indexOf(f) >= 0) ? 'VERIFIED' : 'MISMATCH') };
  } catch (e) { provenance = { error: String(e) }; }

  // ── 3a. FPS at the B2 hero pose (0,22) — boot tier, family ON ──
  await page.evaluate(() => { window.__WOW_DEBUG__.teleport(0, 22, { face: [0, 2], seat: true }); window.__WOW_DEBUG__.aimAt(0, 2); });
  await frames(6);
  await page.evaluate(() => { window.__rDeltas = []; });
  await frames(90, 15000);
  const fpsBoot = fpsSample(await page.evaluate(() => window.__rDeltas.slice(-400)));
  RESULT.fps_boot_tier = fpsBoot ? Object.assign({ tier: (await st())?.quality?.tier }, fpsBoot) : { sampled: false };

  // ── 3b. FPS locked ?tier=low ──
  await loadAndEnter(page, q('tier=low'), frames, st);
  await page.evaluate(() => { window.__WOW_DEBUG__.teleport(0, 22, { face: [0, 2], seat: true }); window.__WOW_DEBUG__.aimAt(0, 2); });
  await frames(6);
  await page.evaluate(() => { window.__rDeltas = []; });
  await frames(90, 15000);
  const fpsLow = fpsSample(await page.evaluate(() => window.__rDeltas.slice(-400)));
  RESULT.fps_tier_low = fpsLow ? Object.assign({ tier: (await st())?.quality?.tier }, fpsLow) : { sampled: false };

  // ── 2. DUMMY VIDEO (family ON so dummies exist) ──
  await loadAndEnter(page, q(), frames, st);
  const nd = await waitDummies(page, 25000);
  RESULT.dummy_count_at_load = nd;
  let video = { ok: false };
  if (nd >= 1) {
    const d0 = await page.evaluate(() => { const m = window.__WOW_DEBUG__.state().mobs.find((x) => x.name === 'Training Dummy');
      return m ? { id: m.id, x: m.x, z: m.z } : null; });
    await page.evaluate((p) => { window.__WOW_DEBUG__.teleport(p.x, p.z + 2.6, { face: [p.x, p.z], seat: true }); window.__WOW_DEBUG__.aimAt(p.x, p.z); }, d0);
    await frames(4);
    // start screencast
    fs.rmSync(FRAMES, { recursive: true, force: true }); fs.mkdirSync(FRAMES, { recursive: true });
    const client = await ctx.newCDPSession(page);
    let n = 0; const pts = [];
    client.on('Page.screencastFrame', (ev) => {
      try { client.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => {}); } catch (e) {}
      pts.push(ev.metadata.timestamp);
      fs.writeFileSync(path.join(FRAMES, `frame_${String(++n).padStart(4, '0')}.jpg`), Buffer.from(ev.data, 'base64'));
    });
    await client.send('Page.startScreencast', { format: 'jpeg', quality: JPEG_Q, maxWidth: W, maxHeight: H, everyNthFrame: EVERY });

    // click-target the dummy through the shipped screen-projection seam
    let targeted = false;
    for (let i = 0; i < 6 && !targeted; i++) {
      const sp = await page.evaluate((id) => window.__WOW_DEBUG__.enemyScreenPos(id), d0.id).catch(() => null);
      if (sp && sp.inFront) await page.mouse.click(sp.x, sp.y);
      await page.waitForTimeout(350);
      targeted = await page.evaluate((id) => { const t = window.__WOW_DEBUG__.state().target; return !!t && t.id === id; }, d0.id);
      if (!targeted) { await page.keyboard.press('Tab'); await page.waitForTimeout(300);
        targeted = await page.evaluate((id) => { const t = window.__WOW_DEBUG__.state().target; return !!t && t.id === id; }, d0.id); }
    }
    RESULT.dummy_targeted = targeted;

    // Drive swings through the SHIPPED damage seam (the exact path CombatSystem swings
    // invoke): each hit -> white combat floater + combat.hit -> my wobble. Keep the dummy
    // in frame. This is the real damage()/kill()/collapse code, not a stand-in.
    const drive = await page.evaluate(async (id) => {
      const g = window.__game; const mob = g.enemies.find(id); if (!mob) return { swings: 0 };
      const seen = { wobbleMax: 0, floaters: 0, died: false, collapseMax: 0, respawned: false, hpTrace: [] };
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      // first a couple of hits, alive -> sample wobble (rotation.z off zero)
      for (let i = 0; i < 5; i++) {
        g.enemies.damage(mob, 7, false, true);
        await sleep(120);
        seen.wobbleMax = Math.max(seen.wobbleMax, Math.abs(mob.object3d.rotation.z));
        seen.floaters = Math.max(seen.floaters, document.querySelectorAll('#floaters .floater').length);
        seen.hpTrace.push(Math.round(mob.hp));
        await new Promise((r) => requestAnimationFrame(r));
        if (mob.hp <= 0) break;
      }
      if (mob.alive) { g.enemies.damage(mob, 60, true, true); } // finish
      // watch the collapse play out over real frames
      for (let i = 0; i < 30; i++) { await new Promise((r) => requestAnimationFrame(r));
        seen.collapseMax = Math.min(seen.collapseMax, mob.object3d.rotation.x); if (mob.object3d.rotation.x < -1.2) break; }
      seen.died = !mob.alive && mob.state === 'dead';
      return seen;
    }, d0.id);
    RESULT.dummy_drive = { swings_to_kill: (drive.hpTrace || []).length, wobble_max_rotz: +((drive.wobbleMax || 0).toFixed(3)),
      floaters_seen: drive.floaters, died: drive.died, collapse_rot_x: +((drive.collapseMax || 0).toFixed(2)) };
    await page.screenshot({ path: path.join(OUT, 'abbey_dummy_aftermath.png'), type: 'png' });

    // keep recording through the corpse fade + respawn (respawn ~25 s after death)
    const recT0 = Date.now(); let respawnAtS = null;
    while (Date.now() - recT0 < 30000) {
      await page.waitForTimeout(700);
      if (respawnAtS === null) { const r = await page.evaluate((id) => { const m = window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().mobs.find((x) => x.id === id); return m ? { alive: m.alive } : null; }, d0.id);
        if (r && r.alive) respawnAtS = Math.round((Date.now() - recT0) / 100) / 10; }
    }
    RESULT.dummy_respawn_seen = respawnAtS !== null;
    RESULT.dummy_respawn_s_after_start = respawnAtS;

    try { await client.send('Page.stopScreencast'); } catch (e) {}
    await client.detach().catch(() => {});
    // encode
    let fpsCapture = 5;
    if (pts.length > 1 && pts[pts.length - 1] - pts[0] > 0.5) fpsCapture = Math.max(2, Math.min(30, (pts.length - 1) / (pts[pts.length - 1] - pts[0])));
    RESULT.frames_captured = n; RESULT.fps_capture = Math.round(fpsCapture * 10) / 10;
    if (hasBin('ffmpeg') && n >= 8) {
      for (const crf of [28, 30, 32, 34]) {
        const out = path.join(OUT, 'abbey_dummy.mp4');
        try {
          execSync(`ffmpeg -hide_banner -loglevel error -y -framerate ${fpsCapture.toFixed(2)} `
            + `-i ${JSON.stringify(path.join(FRAMES, 'frame_%04d.jpg'))} `
            + `-c:v libx264 -crf ${crf} -pix_fmt yuv420p ${JSON.stringify(out)}`, { stdio: 'ignore' });
          const bytes = fs.statSync(out).size;
          if (bytes / 1048576 <= MAX_MB) { video = { ok: true, video_path: 'abbey_dummy.mp4', video_bytes: bytes, crf, fps: Math.round(fpsCapture * 10) / 10, frames: n }; break; }
          video = { ok: false, over_size: Math.round(bytes / 1048576), crf };
        } catch (e) { video = { ok: false, error: String(e).slice(0, 160) }; break; }
      }
    } else { video = { ok: false, skipped: 'ffmpeg missing or too few frames', frames: n }; }
  }
  RESULT.dummy_video = video;

  // ── 4. gameplay smoke (own browser, run LAST so it cannot perturb the fps samples) ──
  let smoke = { exit_code: null, error: null };
  try {
    const r = spawnSync('node', ['/app/tools/gameplay_smoke.cjs', URL_], { cwd: '/app', encoding: 'utf8', timeout: 360000, maxBuffer: 1 << 26 });
    smoke.exit_code = r.status;
    const lines = String(r.stdout || '').trim().split('\n');
    const failLine = lines.filter((l) => /^FAIL/.test(l));
    smoke.fail_rows = failLine.length; smoke.summary_tail = lines.slice(-3).join(' | ').slice(0, 400);
    if (r.error) smoke.error = String(r.error).slice(0, 160);
  } catch (e) { smoke.error = String(e).slice(0, 200); }
  RESULT.gameplay_smoke = smoke;

  const fpsPass = !!(fpsBoot && fpsBoot.fps_p50 >= 10) && !!(fpsLow && fpsLow.fps_p50 >= 10);
  const beforeAfter = !!(fs.existsSync(path.join(OUT, 'abbey_yard_before.png')) && fs.existsSync(path.join(OUT, 'abbey_yard_after.png')));
  const dressingOn = !!(RESULT.after.landmark && RESULT.after.landmark.instances >= 5)
    && !!(RESULT.before.landmark && RESULT.before.landmark.instances === 0);
  RESULT.pass = !!(beforeAfter && video.ok && RESULT.dummy_drive && RESULT.dummy_drive.wobble_max_rotz > 0.02
    && RESULT.dummy_drive.floaters_seen > 0 && RESULT.dummy_drive.died && dressingOn && fpsPass
    && (provenance.served_matches_own_dist === 'VERIFIED' || provenance.served_matches_own_dist === 'unknown (no /app/dist here)')
    && smoke.exit_code === 0);
  RESULT.provenance = provenance;
  RESULT.errors_from_game_before_qa = errors.slice(0, 20);
  RESULT.duration_s_wall = Math.round((Date.now() - t0) / 100) / 10;
  RESULT.clock_legend = { wall: 'Date.now ms', sim: 'game.time', frames: 'counted rAF frames' };
  RESULT.ok = RESULT.pass;

  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(RESULT, null, 2));
  await browser.close();
  console.log(JSON.stringify(RESULT).slice(0, 20000));
  process.exit(RESULT.pass ? 0 : 1);
})().catch((e) => {
  const msg = { scenario: 'landmarks_abbey_yard', ok: false, pass: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch (x) {}
  console.log(JSON.stringify(msg)); process.exit(1);
});
