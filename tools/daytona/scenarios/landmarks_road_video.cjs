// landmarks_road_video.cjs — DAYTONA gameplay VIDEO for the `road` landmark family
// (lane world-landmarks-forma, worker forma-road-markers, round 3).
// ---------------------------------------------------------------------------
// One scenario, one deliverable: a real recorded take of the props IN MOTION, because
// a still screenshot cannot show that a fingerpost is on the player's path or that a
// field wall reads as a boundary while walking past it. Recorded inside the Daytona
// sandbox (never local SwiftShader for browser evidence, per the lane's OPS rules) by
// Playwright's own context recorder, then re-encoded to h264 with ffmpeg so it is a
// streamable mp4 under the repo's 15 MB budget.
//
// The take is honest about its own construction, which telemetry.json states verbatim:
//   TAKE 1 (continuous, no cut): the player's own spawn sightline. Stand at (-12,52)
//     facing ABBEY.gate (0,28) and WALK forward — the 4-way fingerpost at (7.65,34.75)
//     enters frame about 20 m down the lane, which is the claim this pack exists for.
//   CUT (one teleport, logged as such): to the west farm plots at (-60,40.5), panning
//     across the stone boundary line (z~33) and the field fences (z~46-48).
// Camera framing is driven by the sanctioned __WOW_DEBUG__ seam (teleport/aimAt) and
// movement by real `w` key-down, so nothing about the rendering path is stubbed.
//
// Contract: node landmarks_road_video.cjs <URL> <OUT_DIR> -> artifacts + telemetry.json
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
const DAY_HOUR = 13;
const WALK_MS = 12000;        // take 1: walking the spawn sightline
const PAN_MS = 10000;         // take 2: panning the west farm plots
const MIN_SECONDS = 12;
const MIN_FPS = 10;
fs.mkdirSync(OUT, { recursive: true });
const bytes = (f) => { try { return fs.statSync(f).size; } catch (e) { return null; } };

const INIT = () => {
  window.__rFrames = 0; window.__rDeltas = []; window.__rLast = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => {
    if (window.__rLast) window.__rDeltas.push(t - window.__rLast);
    window.__rLast = t; window.__rFrames++; cb(t);
  });
};
const HELPERS = () => {
  window.__st = () => { try { return window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.state() : null; } catch (e) { return null; } };
  window.__frames = () => window.__rFrames || 0;
  window.__deltas = (n) => (window.__rDeltas || []).slice(-(n || 2000));
  window.__build = () => { try { return { version: window.__northshire.version, build: window.__northshire.build }; } catch (e) { return null; } };
  window.__quality = () => { try { const q = window.__game.quality; return { tier: q.tier, fps: Math.round(q.fps) }; } catch (e) { return null; } };
  window.__road = () => { try { let n = 0, vis = 0; window.__game.scene.traverse((o) => { const lm = o.userData && o.userData.landmark; if (lm && lm.pack === 'road') { n++; if (o.visible) vis++; } }); return { road_objects: n, visible: vis }; } catch (e) { return { error: String(e) }; } };
};

(async () => {
  const t0 = Date.now();
  const videoDir = path.join(OUT, '_video_raw');
  fs.mkdirSync(videoDir, { recursive: true });
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  // Playwright's context recorder refuses to start without ITS OWN bundled ffmpeg, which a
  // Daytona sandbox does not have (`Executable doesn't exist at
  // /root/.cache/ms-playwright/ffmpeg-1013/ffmpeg-linux` - that is exactly how the first two
  // video runs died). Rather than depend on a download, this probes for it, and on failure reads
  // the demanded path straight out of the error, writes a two-line wrapper that execs the
  // sandbox's system ffmpeg there, and reports the shim in telemetry. Self-healing and version
  // agnostic: it uses whatever build Playwright asks for.
  const ensurePlaywrightFfmpeg = async () => {
    const probe = path.join(OUT, '_pw_probe');
    try {
      const c = await browser.newContext({ recordVideo: { dir: probe, size: { width: 320, height: 240 } } });
      const p = await c.newPage(); await p.close(); await c.close();
      try { fs.rmSync(probe, { recursive: true, force: true }); } catch (e) { /* litter in artifacts dir */ }
      return { shimmed: false, how: 'playwright bundled ffmpeg already present' };
    } catch (e) {
      const msg = String((e && e.message) || e);
      const m = msg.match(/Executable doesn't exist at (\S+)/);
      if (!m) return { shimmed: false, how: 'probe failed for another reason: ' + msg.slice(0, 180) };
      const target = m[1];
      try {
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, '#!/bin/sh\nexec /usr/bin/ffmpeg "$@"\n');
        fs.chmodSync(target, 0o755);
        return { shimmed: true, wrapper: target, execs: '/usr/bin/ffmpeg' };
      } catch (e2) { return { shimmed: false, how: 'could not write ' + target + ': ' + String(e2).slice(0, 140) }; }
    }
  };
  const errors = [];
  let context = null, RESULT = {};
  try {
    const ffmpegShim = await ensurePlaywrightFfmpeg();
    console.log('[road-video] playwright recorder ffmpeg: ' + JSON.stringify(ffmpegShim));
    const u = (() => { try { const x = new URL(URL_); x.searchParams.set('tier', 'low'); x.searchParams.set('hour', String(DAY_HOUR)); return x.toString(); } catch (e) { return URL_; } })();
    context = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: videoDir, size: { width: W, height: H } } });
    await context.addInitScript(INIT);
    await context.addInitScript(HELPERS);
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

    await page.goto(u, { waitUntil: 'networkidle', timeout: 90000 });
    for (let i = 0; i < 12; i++) {
      const ph = (await page.evaluate(() => { const s = window.__st(); return s && s.phase; }).catch(() => null));
      if (ph === 'play') break;
      try { await page.locator('#boot-card .boot-go').first().click({ timeout: 4000 }); }
      catch (e) { try { await page.mouse.click(640, 360); } catch (e2) { /* headerless */ } }
      await page.waitForTimeout(500);
    }
    await page.evaluate((h) => { try { window.__WOW_DEBUG__.gm.setTimeOfDay(h); } catch (e) { /* seam absent */ } }, DAY_HOUR).catch(() => {});
    const roadAtBoot = await page.evaluate(() => window.__road());
    const build = await page.evaluate(() => window.__build());

    // ── TAKE 1: the spawn sightline, walked for real ────────────────────────────────
    await page.evaluate(() => { window.__WOW_DEBUG__.teleport(-12, 52, { face: [0, 28], seat: true }); window.__WOW_DEBUG__.aimAt(0, 28); });
    await page.waitForTimeout(1500);
    const pos0 = (await page.evaluate(() => window.__st())).player;
    await page.evaluate(() => { window.__rDeltas = []; window.__rFrames = 0; window.__rLast = 0; });
    await page.keyboard.down('w');
    await page.waitForTimeout(WALK_MS);
    await page.keyboard.up('w');
    const pos1 = (await page.evaluate(() => window.__st())).player;
    // and a two-beat look: the fingerpost, then the gate it points at
    await page.evaluate(() => window.__WOW_DEBUG__.aimAt(7.65, 34.75));
    await page.waitForTimeout(2500);
    await page.evaluate(() => window.__WOW_DEBUG__.aimAt(0, 28));
    await page.waitForTimeout(2000);
    const shotMid = path.join(OUT, 'road_video_frame_take1.png');
    await page.screenshot({ path: shotMid, type: 'png', timeout: 90000 }).catch(() => {});

    // ── CUT (one teleport, disclosed) ──────────────────────────────────────────────
    await page.evaluate(() => { window.__WOW_DEBUG__.teleport(-60, 40.5, { face: [-75, 41], seat: true }); window.__WOW_DEBUG__.aimAt(-75, 41); });
    await page.waitForTimeout(1200);
    const panStart = Date.now();
    for (const [ax, az] of [[-75, 41], [-72, 34], [-66, 33], [-62, 45], [-75, 41]]) {
      await page.evaluate((p) => window.__WOW_DEBUG__.aimAt(p[0], p[1]), [ax, az]);
      await page.waitForTimeout(PAN_MS / 5);
    }
    const pos2 = (await page.evaluate(() => window.__st())).player;
    const shotEnd = path.join(OUT, 'road_video_frame_take2.png');
    await page.screenshot({ path: shotEnd, type: 'png', timeout: 90000 }).catch(() => {});
    const fpsDeltas = await page.evaluate(() => window.__deltas(4000));
    const frames = await page.evaluate(() => window.__frames());
    const wallMs = Date.now() - t0;

    // ── finalise the recording ─────────────────────────────────────────────────────
    await context.close();            // closes the page AND flushes the .webm
    context = null;
    const raw = fs.readdirSync(videoDir).filter((f) => /\.webm$/.test(f)).map((f) => path.join(videoDir, f));
    const webm = path.join(OUT, 'road_gameplay_take.webm');
    let renamed = null;
    if (raw.length) { try { fs.renameSync(raw.sort((a, b) => fs.statSync(b).size - fs.statSync(a).size)[0], webm); renamed = 'road_gameplay_take.webm'; } catch (e) { /* keep raw */ } }
    const ffprobe = (f) => { try { return JSON.parse(execSync(`ffprobe -v error -show_entries format=duration,size:stream=width,height,r_frame_rate,codec_name -of json ${f}`, { encoding: 'utf8' })); } catch (e) { return { error: String(e).slice(0, 200) }; } };
    let mp4 = null, mp4Info = null;
    const hasFfmpeg = (() => { try { execSync('ffmpeg -version', { stdio: 'ignore' }); return true; } catch (e) { return false; } })();
    if (renamed && hasFfmpeg) {
      mp4 = path.join(OUT, 'road_gameplay_take.mp4');
      try {
        execSync(`ffmpeg -y -i ${webm} -c:v libx264 -preset veryfast -crf 30 -pix_fmt yuv420p -movflags +faststart ${mp4}`, { stdio: 'ignore', timeout: 180000 });
      } catch (e) { mp4 = { error: String(e).slice(0, 200) }; }
      mp4Info = typeof mp4 === 'string' ? ffprobe(mp4) : null;
    }
    const dur = mp4Info && mp4Info.format ? Number(mp4Info.format.duration) : null;
    const RESULT2 = {
      scenario: 'landmarks_road_video',
      ok: !!(renamed && typeof mp4 === 'string' && bytes(mp4) > 10000 && dur != null && dur >= MIN_SECONDS),
      take_1: { kind: 'continuous walk, no cut', start: [+pos0.x.toFixed(1), +pos0.z.toFixed(1)], end: [+pos1.x.toFixed(1), +pos1.z.toFixed(1)],
        walked_m: +Math.hypot(pos1.x - pos0.x, pos1.z - pos0.z).toFixed(1), ms: WALK_MS, then: 'aimAt fingerpost (7.65,34.75) 2.5 s, then ABBEY.gate (0,28) 2 s' },
      cut: { kind: 'single teleport (disclosed)', to: [-60, 40.5], landed_at: [+pos2.x.toFixed(1), +pos2.z.toFixed(1)], pan_waypoints: [[-75, 41], [-72, 34], [-66, 33], [-62, 45], [-75, 41]], ms: PAN_MS },
      time_of_day_posed: DAY_HOUR, tier_param: 'low', build_on_page: build, road_pack: roadAtBoot,
      playwright_recorder_ffmpeg: ffmpegShim,
      frames_counted_during_take: frames, wall_ms: wallMs,
      fps_from_counted_frames: +((frames / (wallMs / 1000)).toFixed(1)),
      video: { raw_webm: renamed, webm_bytes: renamed ? bytes(webm) : null, mp4: typeof mp4 === 'string' ? path.basename(mp4) : null,
        mp4_bytes: typeof mp4 === 'string' ? bytes(mp4) : null, ffprobe: mp4Info,
        duration_s: dur, budget_bytes_max: 15 * 1024 * 1024, within_15mb: typeof mp4 === 'string' ? bytes(mp4) < 15 * 1024 * 1024 : null },
      still_frames: [path.basename(shotMid), path.basename(shotEnd)],
      errors_all: errors.slice(0, 20),
    };
    fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(Object.assign({ ts: new Date().toISOString(), url: u,
      load: (() => { try { return fs.readFileSync('/proc/loadavg', 'utf8').split(' ').slice(0, 3).join(' '); } catch (e) { return null; } })(),
      fps_gate_min: MIN_FPS, min_seconds: MIN_SECONDS }, RESULT2), null, 2));
    console.log(JSON.stringify(RESULT2).slice(0, 20000));
    process.exit(RESULT2.ok ? 0 : 1);
  } finally {
    if (context) await context.close().catch(() => {});
    await browser.close().catch(() => { /* hygiene, never mask the verdict */ });
  }
})().catch((e) => {
  const msg = { scenario: 'landmarks_road_video', ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch (x) { /* nothing left */ }
  console.log(JSON.stringify(msg));
  process.exit(1);
});
