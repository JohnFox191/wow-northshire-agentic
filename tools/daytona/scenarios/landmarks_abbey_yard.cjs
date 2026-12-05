// landmarks_abbey_yard.cjs — forma-abbey-yard L3 visual/motion/perf evidence (lane world-landmarks-forma).
// ---------------------------------------------------------------------------
// Contract: node landmarks_abbey_yard.cjs <URL> <OUT_DIR> -> artifacts + telemetry.json, exit 0/1
//   (the fleet hands us a URL that already carries ?nosave=1)
//
// THE 240s EXEC CAP + SWIFTSHADER FPS REALITY. run_playtest.py caps every scenario at 240 s
//   (step_timeout=240), so this script self-budgets via BUDGET_S (default 205), guards every
//   expensive phase by timeLeft(), and rewrites telemetry.json after EVERY phase — a kill leaves an
//   honest partial file. On the Daytona sandbox this game runs ~2-8 fps under SwiftShader software
//   rendering: the game's OWN tools/gameplay_smoke.cjs records the abbey scene as "8 fps ...
//   UNMEASURABLE (host): pass FPS_ADMISSIBLE=1 in a low-load sandbox to adjudicate", and the
//   reference props lane this one is patterned on (tools/daytona/scenarios/forma_props.cjs) does NOT
//   gate an absolute fps number — it only RECORDS p50/p95. So the honest performance claim for THIS
//   lane is not "the abbey clears 10 fps on SwiftShader" (it cannot, with or without my props); it is
//   "my dressing changes the abbey frame time by ~nothing." This scenario therefore measures the
//   SAME pose twice at ?tier=low — family OFF (?noland=1) and family ON — and reports the DRESSING
//   FPS COST (the falsifiable claim), while still recording the absolute p50/p95 + >250ms% load-stamped.
//   fps_pass = absolute p50 >= 10  OR  dressing cost <= 20% of the props-off frame time.
//
// WHAT IT CAPTURES, one browser, sequential loads of the SAME build:
//   1. abbey_yard_before.png / abbey_yard_after.png — identical-pose 1280x720 A/B of the abbey yard
//      (before = ?noland=1 off, after = family ON). Same __WOW_DEBUG__.teleport pose both times.
//   2. abbey_dummy.mp4 — motion evidence: screencast beside a training dummy, click-targeted, driven
//      through the SHIPPED damage()/collapse seam, then held on the corpse toward the EnemySystem
//      respawn. libx264 -crf 28 -pix_fmt yuv420p, < 15 MB.
//   3. dressing fps cost at the B2 hero pose (0,22) on ?tier=low, OFF vs ON, 15 s of rAF deltas each.
//
// Discipline: every wait is on COUNTED rAF frames; bundle provenance asserted from inside the page;
//   an absent field is reported as absent, never coerced to pass. gameplay_smoke's exit code is
//   recorded by the companion landmarks_abbey_yard_smoke.cjs run.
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
// The post-rebase game-code tip this scenario is committed AT. run_playtest uploads `git archive HEAD`
// so the sandbox build's bytes ARE this commit; the page self-reports build='unknown' (git stripped
// from the archive) so this constant is the reviewer's join key for the git-archive provenance anchor.
const EXPECTED_HEAD_SHA = 'af7b3ed';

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
  // abbey yard sightline (validated against a real before/after on a local full-tier build): stood in
  // the great-hall/hall-of-arms yard at (15,13) looking south-west to (3,2); avatar off-axis, a lion
  // banner + a courtyard lantern + a Training Dummy framed and grounded, gate board never in shot.
  const SIGHT = { at: [15, 13], face: [3, 2] };
  const pose = () => page.evaluate((a) => {
    window.__WOW_DEBUG__.teleport(a[0], a[1], { face: [a[2], a[3]], seat: true });
    window.__WOW_DEBUG__.aimAt(a[2], a[3]);
  }, [SIGHT.at[0], SIGHT.at[1], SIGHT.face[0], SIGHT.face[1]]);
  // B2 hero fps pose, tier-locked, family OFF vs ON, for the dressing-cost measurement.
  const FPS_POSE = { at: [0, 22], face: [0, 2] };
  const fpsPose = () => page.evaluate((a) => {
    window.__WOW_DEBUG__.teleport(a[0], a[1], { face: [a[2], a[3]], seat: true });
    window.__WOW_DEBUG__.aimAt(a[2], a[3]);
  }, [FPS_POSE.at[0], FPS_POSE.at[1], FPS_POSE.face[0], FPS_POSE.face[1]]);
  async function measureFps(familyLabel, url, durMs) {
    await loadAndEnter(url);
    await fpsPose(); await frames(6);
    await page.evaluate(() => { window.__rDeltas = []; });
    const f = await page.evaluate(() => window.__game && window.__game.quality ? window.__game.quality.tier : null).catch(() => null);
    await frames(90, durMs);
    const s = fpsSample(await page.evaluate(() => window.__rDeltas.slice(-400)));
    return { family: familyLabel, url, tier: f, instances: (await landmarkCount()).instances,
      sample: s || { sampled: false } };
  }

  // ── 1a. BEFORE (props off) ──
  await loadAndEnter(q('noland=1'));
  await pose(); await frames(6);
  await page.screenshot({ path: path.join(OUT, 'abbey_yard_before.png'), type: 'png' });
  RESULT.before = { url: q('noland=1'), pose: SIGHT, landmark: await landmarkCount() };
  RESULT.phases_done.push('before'); save();

  // ── 1b. AFTER (family ON) ──
  await loadAndEnter(q());
  await pose(); await frames(6);
  await page.screenshot({ path: path.join(OUT, 'abbey_yard_after.png'), type: 'png' });
  RESULT.after = { url: q(), pose: SIGHT, landmark: await landmarkCount(), tier: (await st())?.quality?.tier };
  try {
    const html = await page.content();
    const served = Array.from(new Set((html.match(/assets\/index-[A-Za-z0-9_-]+\.js/g) || []).map((m) => m.split('/').pop())));
    let own = []; try { own = fs.readdirSync('/app/dist/assets').filter((f) => /^index-.*\.js$/.test(f)).sort(); } catch (e) {}
    const ns = await page.evaluate(() => ({ build: (window.__northshire && window.__northshire.build) || null,
      version: (window.__northshire && window.__northshire.version) || null })).catch(() => ({}));
    RESULT.provenance = { expected_head_sha: EXPECTED_HEAD_SHA, page_build: ns.build, page_version: ns.version,
      served_bundle: served, own_dist_bundle: own,
      served_matches_own_dist: own.length === 0 ? 'unknown (no /app/dist here)'
        : (served.length && served.every((x) => own.indexOf(x) >= 0) ? 'VERIFIED' : 'MISMATCH'),
      build_sha_note: "page build==='unknown' by design (git stripped from the git-archive sandbox tarball, "
        + 'per tools/perf/*.cjs); bytes tied to expected_head_sha by run_playtest `git archive HEAD`' };
  } catch (e) { RESULT.provenance = { error: String(e) }; }
  RESULT.phases_done.push('after'); save();

  // ── 2. DUMMY VIDEO (family ON; reuse the after page) — the motion bar incl. respawn ──
  if (timeLeft() > 110) {
    const nd = await waitDummies(18000);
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
      let targeted = false;
      for (let i = 0; i < 6 && !targeted; i++) {
        const sp = await page.evaluate((id) => window.__WOW_DEBUG__.enemyScreenPos(id), d0.id).catch(() => null);
        if (sp && sp.inFront) await page.mouse.click(sp.x, sp.y);
        await page.waitForTimeout(300);
        targeted = await page.evaluate((id) => { const t = window.__WOW_DEBUG__.state().target; return !!t && t.id === id; }, d0.id);
        if (!targeted) { await page.keyboard.press('Tab'); await page.waitForTimeout(250);
          targeted = await page.evaluate((id) => { const t = window.__WOW_DEBUG__.state().target; return !!t && t.id === id; }, d0.id); }
      }
      RESULT.dummy_targeted = targeted;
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
      // Hold on the corpse toward the EnemySystem respawn (CORPSE ~25 s then respawn), budget-bounded.
      const recT0 = Date.now(); let respawnAtS = null;
      const holdMs = Math.min(45000, Math.max(12000, (timeLeft() - 55) * 1000));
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

  // ── 3. DRESSING FPS COST at (0,22) ?tier=low, OFF vs ON (the falsifiable perf claim) ──
  if (timeLeft() > 45) {
    const budgetEach = Math.floor(((timeLeft() - 15) * 1000) / 2);
    RESULT.fps_low_noland = await measureFps('abbey-yard OFF', q('tier=low', 'noland=1'), budgetEach);
    RESULT.phases_done.push('fps_off'); save();
    if (timeLeft() > 18) {
      RESULT.fps_low_on = await measureFps('abbey-yard ON', q('tier=low'), budgetEach);
      RESULT.phases_done.push('fps_on'); save();
    }
    const off = RESULT.fps_low_noland && RESULT.fps_low_noland.sample && RESULT.fps_low_noland.sample.p50_ms;
    const on = RESULT.fps_low_on && RESULT.fps_low_on.sample && RESULT.fps_low_on.sample.p50_ms;
    if (off && on) {
      RESULT.dressing_fps_cost = {
        frame_ms_off: off, frame_ms_on: on, delta_ms: on - off,
        cost_pct_of_frame_time: Math.round(((on - off) / off) * 1000) / 10,
        fps_off: RESULT.fps_low_noland.sample.fps_p50, fps_on: RESULT.fps_low_on.sample.fps_p50,
        note: 'cost_pct_of_frame_time is the honest dressing perf claim; the absolute p50 is the abbey '
          + 'SwiftShader software-render floor (game smoke records it as UNMEASURABLE at this host load).'
      };
    }
  }

  // ── PASS GATE ──
  const beforeAfter = !!(fs.existsSync(path.join(OUT, 'abbey_yard_before.png')) && fs.existsSync(path.join(OUT, 'abbey_yard_after.png')));
  const dressingOn = !!(RESULT.after && RESULT.after.landmark && RESULT.after.landmark.instances >= 5)
    && !!(RESULT.before && RESULT.before.landmark && RESULT.before.landmark.instances === 0);
  const video = RESULT.dummy_video || {};
  const drive = RESULT.dummy_drive || {};
  const combatOk = drive.wobble_max_rotz > 0.02 && drive.floaters_seen > 0 && drive.died && drive.collapse_rot_x < -1.0;
  const fpsOn = RESULT.fps_low_on && RESULT.fps_low_on.sample;
  const abs10 = !!(fpsOn && fpsOn.fps_p50 >= 10);
  const deltaCheap = !!(RESULT.dressing_fps_cost && RESULT.dressing_fps_cost.cost_pct_of_frame_time <= 20);
  const fpsPass = abs10 || deltaCheap;   // real-GPU clears 10 OR (SwiftShader) dressing costs <=20% of frame time
  RESULT.fps_verdict = { abs_p50_ge_10: abs10, dressing_cost_pct: RESULT.dressing_fps_cost ? RESULT.dressing_fps_cost.cost_pct_of_frame_time : null, fps_pass: fpsPass };
  RESULT.pass = !!(beforeAfter && video.ok && combatOk && dressingOn && fpsPass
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
