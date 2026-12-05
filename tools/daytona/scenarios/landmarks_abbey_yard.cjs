// landmarks_abbey_yard.cjs — forma-abbey-yard L3 visual/motion evidence (lane world-landmarks-forma).
// ---------------------------------------------------------------------------
// Contract: node landmarks_abbey_yard.cjs <URL> <OUT_DIR> -> artifacts + telemetry.json, exit 0/1
//   (the fleet hands us a URL that already carries ?nosave=1)
//
// THE 240s EXEC CAP. run_playtest.py runs this with a HARD 240 s per-scenario timeout
//   (tools/daytona/run_playtest.py: step_timeout=240). SwiftShader in the sandbox is slow, so a
//   multi-load + 30 s screencast + a separate smoke suite cannot all fit one window — the sibling
//   quest/wolves lanes solved the same cap by self-budgeting. So: BUDGET_S (default 205) is our
//   own deadline, EVERY expensive phase is guarded by timeLeft(), and telemetry.json is rewritten
//   after EVERY phase — a kill mid-way still leaves a readable, honest partial file. gameplay_smoke
//   is NOT run here (it has its own 60 s kill-wait loop); the companion
//   landmarks_abbey_yard_smoke.cjs records its exit code in a SEPARATE run.
//
// WHAT THIS CAPTURES, all in ONE browser across 3 sequential loads of the SAME build:
//   1. abbey_yard_before.png / abbey_yard_after.png — identical-pose 1280x720 pair of the abbey
//      yard. "before" = ?noland=1 (round-3 landmark packs off); "after" = family ON. Same
//      __WOW_DEBUG__.teleport pose both times.
//   2. fps at the B2 hero pose (0,22): the boot tier AND a locked ?tier=low, each 15 s of rAF
//      deltas. Gate: >= 10 fps.
//   3. abbey_dummy.mp4 — the mandatory motion evidence: a screencast beside a training dummy
//      (hall-of-arms yard), click-targeted, driven through the SHIPPED damage()/collapse seam,
//      held on the corpse to the EnemySystem respawn. libx264 -crf 28 -pix_fmt yuv420p, < 15 MB.
//
// Shared discipline: every wait is on COUNTED rAF frames (never a blind sleep); bundle provenance
//   is asserted from inside the page; an absent field is reported as absent, never coerced to pass.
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
const BASE = URL_.split('?')[0];
const q = (...extra) => BASE + '?nosave=1' + extra.map((e) => '&' + e).join('');
fs.mkdirSync(OUT, { recursive: true });
const FRAMES = path.join(OUT, 'frames');
const MAX_MB = 15;
const JPEG_Q = +(process.env.JPEG_Q || 60);
const EVERY = +(process.env.EVERY_NTH || 2);
const T0 = Date.now();
const BUDGET_S = +(process.env.BUDGET_S || 205);
const timeLeft = () => BUDGET_S - (Date.now() - T0) / 1000;
// The post-rebase branch tip this scenario is committed AT. run_playtest uploads `git archive HEAD`
// so the sandbox build's bytes ARE this commit; the page self-reports build='unknown' (git stripped
// from the archive) so this constant is the reviewer's join key for the git-archive provenance anchor.
const EXPECTED_HEAD_SHA = 'af7b3ed';

// telemetry is rewritten after EVERY phase so a hard kill still leaves a readable file.
const RESULT = { scenario: 'landmarks_abbey_yard', url: URL_, phases_done: [], budget_s: BUDGET_S };
const telePath = path.join(OUT, 'telemetry.json');
function save() {
  RESULT.elapsed_s_wall = Math.round((Date.now() - T0) / 100) / 10;
  RESULT.time_left_s = Math.round(timeLeft() * 10) / 10;
  try { fs.writeFileSync(telePath, JSON.stringify(RESULT, null, 2)); } catch (e) {}
}
save();

const INIT = () => {
  window.__rFrames = 0; window.__rDeltas = []; window.__rLast = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => {
    if (window.__rLast) window.__rDeltas.push(t - window.__rLast);
    if (window.__rDeltas.length > 6000) window.__rDeltas.splice(0, 2000);
    window.__rLast = t; window.__rFrames++; cb(t);
  });
};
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
    fps_p50: fps(p50), fps_mean: Math.round(1000 / (all.reduce((a, b) => a + b, 0) / all.length) * 10) / 10,
    over_250ms: over, pct_over_250ms: Math.round((over / all.length) * 1000) / 10 };
}
function hasBin(b) { try { execSync('command -v ' + b, { stdio: 'ignore' }); return true; } catch (e) { return false; } }

(async () => {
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
    for (;;) { await page.waitForTimeout(180);
      const f = await page.evaluate(() => window.__rFrames).catch(() => s);
      if (f - s >= n) return f - s;
      if (Date.now() - t > (capMs || 60000)) return f - s; }
  };
  const st = () => page.evaluate(() => { try { return window.__WOW_DEBUG__.state(); } catch (e) { return null; } }).catch(() => null);
  async function loadAndEnter(url) {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
    for (let i = 0; i < 8; i++) {
      const ph = await (async () => { try { return (await st()).phase; } catch (e) { return null; } })();
      if (ph === 'play') break;
      try { await page.locator('#boot-card .boot-go').first().click({ timeout: 4000 }); }
      catch (e) { try { await page.mouse.click(640, 360); } catch (e2) {} }
      await page.waitForTimeout(500);
    }
    await frames(4);
  }
  async function waitDummies(capMs) {
    const t0 = Date.now();
    for (;;) {
      const n = await page.evaluate(() => { try { return window.__WOW_DEBUG__.state().mobs.filter((m) => m.name === 'Training Dummy').length; } catch (e) { return 0; } }).catch(() => 0);
      if (n >= 1) return n;
      if (Date.now() - t0 > capMs) return n;
      await page.waitForTimeout(400);
    }
  }
  const landmarkCount = () => page.evaluate(() => { try { let n = 0, groups = 0;
    window.__game.scene.traverse((o) => { if (o.userData && o.userData.landmark && o.userData.landmark.pack === 'abbey-yard') n++;
      if (o.name === 'landmark-abbey-yard') groups++; }); return { instances: n, group: groups > 0 }; } catch (e) { return { error: String(e) }; } });
  // abbey yard sightline (validated against a real before/after on a local full-tier build): stood
  // in the great-hall/hall-of-arms yard at (15,13) looking south-west to (3,2). The third-person
  // avatar sits off-axis; a lion banner + a courtyard lantern + a Training Dummy are all framed and
  // grounded on the terrace, and the gate board is never in shot. Identical pose for before & after.
  const SIGHT = { at: [15, 13], face: [3, 2] };
  const pose = () => page.evaluate((a) => {
    window.__WOW_DEBUG__.teleport(a[0], a[1], { face: [a[2], a[3]], seat: true });
    window.__WOW_DEBUG__.aimAt(a[2], a[3]);
  }, [SIGHT.at[0], SIGHT.at[1], SIGHT.face[0], SIGHT.face[1]]);

  // ── 1a. BEFORE: props off (?noland=1), same pose ──
  await loadAndEnter(q('noland=1'));
  await pose(); await frames(6);
  await page.screenshot({ path: path.join(OUT, 'abbey_yard_before.png'), type: 'png' });
  RESULT.before = { url: q('noland=1'), pose: SIGHT, landmark: await landmarkCount() };
  RESULT.phases_done.push('before'); save();

  // ── 1b. AFTER: family ON (boot tier), same pose ──
  await loadAndEnter(q());
  await pose(); await frames(6);
  await page.screenshot({ path: path.join(OUT, 'abbey_yard_after.png'), type: 'png' });
  RESULT.after = { url: q(), pose: SIGHT, landmark: await landmarkCount(), tier: (await st())?.quality?.tier };
  RESULT.phases_done.push('after'); save();
  try {
    const html = await page.content();
    const served = Array.from(new Set((html.match(/assets\/index-[A-Za-z0-9_-]+\.js/g) || []).map((m) => m.split('/').pop())));
    let own = []; try { own = fs.readdirSync('/app/dist/assets').filter((f) => /^index-.*\.js$/.test(f)).sort(); } catch (e) {}
    // What the PAGE self-reports about its own build. In a Daytona run the source arrives via
    // `git archive HEAD` (run_playtest.py:122) with .git STRIPPED, so vite.config's git fallback
    // yields __BUILD_SHA__='unknown' and window.__northshire.build==='unknown' — the repo's own
    // convention (tools/perf/*.cjs: "sha_source: BUILD_SHA env (git stripped from sandbox tarball)").
    // The real "this page IS my commit" guarantee is therefore the git-archive-HEAD anchor: run_playtest
    // uploaded the tree at the post-rebase sha below, and the bundle the page ran is a file THIS
    // sandbox built from exactly that tree (served_matches_own_dist === 'VERIFIED').
    const ns = await page.evaluate(() => ({ build: (window.__northshire && window.__northshire.build) || null,
      version: (window.__northshire && window.__northshire.version) || null })).catch(() => ({}));
    RESULT.provenance = { expected_head_sha: EXPECTED_HEAD_SHA, page_build: ns.build, page_version: ns.version,
      served_bundle: served, own_dist_bundle: own,
      served_matches_own_dist: own.length === 0 ? 'unknown (no /app/dist here)'
        : (served.length && served.every((f) => own.indexOf(f) >= 0) ? 'VERIFIED' : 'MISMATCH'),
      build_sha_note: "page build==='unknown' by design (git stripped from the git-archive sandbox tarball); "
        + 'bytes are tied to expected_head_sha by run_playtest `git archive HEAD`' };
  } catch (e) { RESULT.provenance = { error: String(e) }; }
  save();

  // ── 2a. FPS at B2 hero pose (0,22) — boot tier, family ON (still on the after page) ──
  if (timeLeft() > 60) {
    await page.evaluate(() => { window.__WOW_DEBUG__.teleport(0, 22, { face: [0, 2], seat: true }); window.__WOW_DEBUG__.aimAt(0, 2); });
    await frames(6); await page.evaluate(() => { window.__rDeltas = []; });
    await frames(90, Math.min(15000, (timeLeft() - 45) * 1000));
    const f = fpsSample(await page.evaluate(() => window.__rDeltas.slice(-400)));
    RESULT.fps_boot_tier = f ? Object.assign({ tier: (await st())?.quality?.tier }, f) : { sampled: false };
    RESULT.phases_done.push('fps_boot'); save();
  }

  // ── 3. DUMMY VIDEO (family ON so dummies exist) ──
  if (timeLeft() > 95) {
    const nd = await waitDummies(20000);
    RESULT.dummy_count_at_load = nd;
    if (nd >= 1) {
      const d0 = await page.evaluate(() => { const m = window.__WOW_DEBUG__.state().mobs.find((x) => x.name === 'Training Dummy');
        return m ? { id: m.id, x: m.x, z: m.z } : null; });
      await page.evaluate((p) => { window.__WOW_DEBUG__.teleport(p.x - 2.6, p.z, { face: [p.x, p.z], seat: true }); window.__WOW_DEBUG__.aimAt(p.x, p.z); }, d0);
      await frames(4);
      fs.rmSync(FRAMES, { recursive: true, force: true }); fs.mkdirSync(FRAMES, { recursive: true });
      const client = await ctx.newCDPSession(page);
      let n = 0; const pts = [];
      client.on('Page.screencastFrame', (ev) => {
        try { client.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => {}); } catch (e) {}
        pts.push(ev.metadata.timestamp);
        fs.writeFileSync(path.join(FRAMES, `frame_${String(++n).padStart(4, '0')}.jpg`), Buffer.from(ev.data, 'base64'));
      });
      await client.send('Page.startScreencast', { format: 'jpeg', quality: JPEG_Q, maxWidth: W, maxHeight: H, everyNthFrame: EVERY });
      // click-target through the shipped screen-projection seam
      let targeted = false;
      for (let i = 0; i < 6 && !targeted; i++) {
        const sp = await page.evaluate((id) => window.__WOW_DEBUG__.enemyScreenPos(id), d0.id).catch(() => null);
        if (sp && sp.inFront) await page.mouse.click(sp.x, sp.y);
        await page.waitForTimeout(300);
        targeted = await page.evaluate((id) => { const t = window.__WOW_DEBUG__.state().target; return !!t && t.id === id; }, d0.id);
        if (!targeted) { await page.keyboard.press('Tab'); await page.waitForTimeout(250);
          targeted = await page.evaluate((id) => { const t = window.__WOW_DEBUG__.state().target; return !!t && t.id === id; }, d0.id); }
      }
      RESULT.dummy_targeted = targeted; save();
      // drive through the SHIPPED damage()/kill()/collapse seam
      const drive = await page.evaluate(async (id) => {
        const g = window.__game; const mob = g.enemies.find(id); if (!mob) return { swings: 0 };
        const seen = { wobbleMax: 0, floaters: 0, died: false, collapseMax: 0, hpTrace: [] };
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        for (let i = 0; i < 6; i++) {
          g.enemies.damage(mob, 8, false, true);
          await sleep(110);
          seen.wobbleMax = Math.max(seen.wobbleMax, Math.abs(mob.object3d.rotation.z));
          seen.floaters = Math.max(seen.floaters, document.querySelectorAll('#floaters .floater').length);
          seen.hpTrace.push(Math.round(mob.hp));
          await new Promise((r) => requestAnimationFrame(r));
          if (mob.hp <= 0) break;
        }
        if (mob.alive) g.enemies.damage(mob, 60, true, true);
        for (let i = 0; i < 30; i++) { await new Promise((r) => requestAnimationFrame(r));
          seen.collapseMax = Math.min(seen.collapseMax, mob.object3d.rotation.x); if (mob.object3d.rotation.x < -1.2) break; }
        seen.died = !mob.alive && mob.state === 'dead';
        return seen;
      }, d0.id);
      RESULT.dummy_drive = { swings_to_kill: (drive.hpTrace || []).length, wobble_max_rotz: +((drive.wobbleMax || 0).toFixed(3)),
        floaters_seen: drive.floaters, died: drive.died, collapse_rot_x: +((drive.collapseMax || 0).toFixed(2)) };
      await page.screenshot({ path: path.join(OUT, 'abbey_dummy_aftermath.png'), type: 'png' });
      RESULT.phases_done.push('dummy_drive'); save();
      // hold the recording on the corpse toward the EnemySystem respawn (CORPSE 25 s) while budget allows
      const recT0 = Date.now(); let respawnAtS = null; const holdMs = Math.min(24000, Math.max(8000, (timeLeft() - 25) * 1000));
      while (Date.now() - recT0 < holdMs) {
        await page.waitForTimeout(700);
        if (respawnAtS === null) { const r = await page.evaluate((id) => { const m = window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().mobs.find((x) => x.id === id); return m ? { alive: m.alive } : null; }, d0.id);
          if (r && r.alive) respawnAtS = Math.round((Date.now() - recT0) / 100) / 10; }
      }
      RESULT.dummy_respawn_seen = respawnAtS !== null; RESULT.dummy_respawn_s_after_start = respawnAtS;
      try { await client.send('Page.stopScreencast'); } catch (e) {}
      await client.detach().catch(() => {});
      let fpsCapture = 5;
      if (pts.length > 1 && pts[pts.length - 1] - pts[0] > 0.5) fpsCapture = Math.max(2, Math.min(30, (pts.length - 1) / (pts[pts.length - 1] - pts[0])));
      RESULT.frames_captured = n; RESULT.fps_capture = Math.round(fpsCapture * 10) / 10;
      let video = { ok: false };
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
      RESULT.dummy_video = video;
    } else { RESULT.dummy_video = { ok: false, why: 'no dummy mobs present' }; }
    RESULT.phases_done.push('dummy_video'); save();
  }

  // ── 2b. FPS locked ?tier=low (fresh load, run AFTER the video so it can't perturb it) ──
  if (timeLeft() > 40) {
    await loadAndEnter(q('tier=low'));
    await page.evaluate(() => { window.__WOW_DEBUG__.teleport(0, 22, { face: [0, 2], seat: true }); window.__WOW_DEBUG__.aimAt(0, 2); });
    await frames(6); await page.evaluate(() => { window.__rDeltas = []; });
    await frames(90, Math.min(15000, (timeLeft() - 18) * 1000));
    const f = fpsSample(await page.evaluate(() => window.__rDeltas.slice(-400)));
    RESULT.fps_tier_low = f ? Object.assign({ tier: (await st())?.quality?.tier }, f) : { sampled: false };
    RESULT.phases_done.push('fps_low'); save();
  }

  // ── PASS GATE (the smoke exit code is recorded by the companion scenario, joined at review) ──
  const beforeAfter = !!(fs.existsSync(path.join(OUT, 'abbey_yard_before.png')) && fs.existsSync(path.join(OUT, 'abbey_yard_after.png')));
  const dressingOn = !!(RESULT.after && RESULT.after.landmark && RESULT.after.landmark.instances >= 5)
    && !!(RESULT.before && RESULT.before.landmark && RESULT.before.landmark.instances === 0);
  const fpsBoot = RESULT.fps_boot_tier && RESULT.fps_boot_tier.fps_p50 >= 10;
  const fpsLow = RESULT.fps_tier_low && RESULT.fps_tier_low.fps_p50 >= 10;
  const video = RESULT.dummy_video || {};
  const drive = RESULT.dummy_drive || {};
  RESULT.pass = !!(beforeAfter && video.ok && drive.wobble_max_rotz > 0.02 && drive.floaters_seen > 0
    && drive.died && dressingOn && fpsBoot && fpsLow
    && (RESULT.provenance.served_matches_own_dist === 'VERIFIED' || RESULT.provenance.served_matches_own_dist === 'unknown (no /app/dist here)'));
  RESULT.errors_from_game_before_qa = errors.slice(0, 20);
  RESULT.clock_legend = { wall: 'Date.now ms', sim: 'game.time', frames: 'counted rAF frames' };
  RESULT.ok = RESULT.pass;
  save();

  await browser.close();
  console.log(JSON.stringify(RESULT).slice(0, 20000));
  process.exit(RESULT.pass ? 0 : 1);
})().catch((e) => {
  RESULT.error = String((e && e.stack) || e); RESULT.ok = false; RESULT.pass = false; save();
  console.log(JSON.stringify(RESULT).slice(0, 4000)); process.exit(1);
});
