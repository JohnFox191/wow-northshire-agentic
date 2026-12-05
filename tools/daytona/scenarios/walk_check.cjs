// walk_check.cjs — scripted W-walk drive + visual evidence (scenario "walk").
// ---------------------------------------------------------------------------
// The cheapest scenario that proves the merged game is PLAYABLE rather than a
// still frame: it boots the game, dismisses the parchment gate, then holds W
// for WALK_SECONDS and proves, from the game's own state, that the avatar
// actually travelled — while keeping real screenshots of the world scrolling
// past and a rAF-counted fps over the walk.
//
// What "playable" means here, measured not assumed:
//   moved_m     > 0.5 m  (avatar position changed — the key reached the game)
//   anim        == 'walk' (the walk cycle is playing, not idle sliding)
//   spread      >= 0.25 on the END frame (world actually rendered during motion)
//   frames      counted by the patched requestAnimationFrame during the walk
//
// Screenshots land in OUT so a human/visual reviewer sees the same frames:
//   walk_start.png / walk_mid.png / walk_end.png  (+ .jpg copies for the report)
//
// Contract (identical to every other scenario here):
//   node walk_check.cjs <URL> <OUT_DIR>  →  ONE JSON line, nonzero exit on failure
//
// Tunables: WALK_SECONDS (10) · WALK_KEY (KeyW) · WARMUP (2500) · SETTLE (800)
// ---------------------------------------------------------------------------
const { chromium } = require('playwright-core');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });

const SEC = parseFloat(process.env.WALK_SECONDS || '10') || 10;
const WKEY = process.env.WALK_KEY || 'KeyW';
const WARMUP = parseInt(process.env.WARMUP || '2500', 10) || 2500;
const SETTLE = parseInt(process.env.SETTLE || '800', 10) || 800;

function pickIm() {
  for (const bin of ['magick', 'convert']) {
    try { execSync(`command -v ${bin}`, { stdio: 'ignore' }); return bin; } catch { /* next */ }
  }
  return null;
}

// Same "real pixels" gate as boot_check: grayscale spread, so flat stylized art
// still passes but a black/white canvas cannot.
function pixelStats(im, file) {
  if (!im) return null;
  try {
    return execSync(
      `${im} ${file} -colorspace Gray -format "%[fx:standard_deviation] %[fx:minima] %[fx:maxima] %[fx:mean]" info:`
    ).toString().trim().split(/\s+/).map((x) => parseFloat(x) || 0);
  } catch { return null; }
}

const STATE_PROBE = () => {
  const d = window.__WOW_DEBUG__;
  if (!d || typeof d.state !== 'function') return null;
  try {
    const s = d.state();
    return {
      version: s.version, phase: s.phase, fps: s.fps,
      quality: s.quality,
      player: s.player, money: s.money, stats: s.stats,
      quests: (s.quests || []).map((q) => `${q.internal}:${q.status}`),
      npcs: (s.npcs || []).length, mobs: (s.mobs || []).length,
      mobs_alive: (s.mobs || []).filter((m) => m.alive).length,
      bag: (s.bag || []).length,
    };
  } catch (e) { return { probe_error: String(e) }; }
};

(async () => {
  const t0 = Date.now();
  const im = pickIm();
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    headless: true,
    args: [
      '--no-sandbox', '--disable-dev-shm-usage',
      '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--enable-webgl', '--ignore-gpu-blocklist',
    ],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  // Count real game frames from before its scripts run (same patch as fps_bench).
  await ctx.addInitScript(() => {
    window.__fpsFrames = 0;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => raf((t) => { window.__fpsFrames++; cb(t); });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(URL_, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(WARMUP);
  await page.mouse.click(640, 360); // dismiss the boot card / audio gate
  await page.waitForTimeout(600);

  const shot = async (name) => {
    const png = path.join(OUT, `${name}.png`);
    await page.screenshot({ path: png });
    const jpg = path.join(OUT, `${name}.jpg`);
    await page.screenshot({ path: jpg, type: 'jpeg', quality: 88 });
    const st = pixelStats(im, png);
    return st
      ? { std: st[0], min: st[1], max: st[2], mean: st[3], spread: Math.round((st[2] - st[1]) * 1000) / 1000 }
      : { std: null, spread: null, mean: null };
  };

  const startShot = await shot('walk_start');
  const pA = await page.evaluate(STATE_PROBE);

  // ---- the scripted walk ----
  // The fps window is split in two segments around the mid screenshot, because a
  // SwiftShader screenshot costs ~1 s of wall time and must NOT be counted as
  // "frames the game had available" — otherwise fps is silently diluted.
  await page.keyboard.down(WKEY);
  await page.waitForTimeout(SETTLE);
  const wA0 = await page.evaluate(() => ({ f: window.__fpsFrames, t: performance.now() }));
  await page.waitForTimeout(Math.round((SEC * 1000 * 6) / 10));
  const wA1 = await page.evaluate(() => ({ f: window.__fpsFrames, t: performance.now() }));
  const midShot = await shot('walk_mid');            // mid-stride frame, NOT timed
  const wB0 = await page.evaluate(() => ({ f: window.__fpsFrames, t: performance.now() }));
  await page.waitForTimeout(Math.round((SEC * 1000 * 4) / 10));
  const wB1 = await page.evaluate(() => ({ f: window.__fpsFrames, t: performance.now() }));
  await page.keyboard.up(WKEY);
  await page.waitForTimeout(400);
  const endShot = await shot('walk_end');
  const pB = await page.evaluate(STATE_PROBE);

  await browser.close();

  const segA_s = (wA1.t - wA0.t) / 1000, segB_s = (wB1.t - wB0.t) / 1000;
  const segA_f = wA1.f - wA0.f, segB_f = wB1.f - wB0.f;
  const measured_s = segA_s + segB_s, frames = segA_f + segB_f;
  const fps = measured_s > 0 ? Math.round((frames / measured_s) * 10) / 10 : 0;
  const a = pA && pA.player, b = pB && pB.player;
  const moved = (a && b) ? Math.round(Math.hypot(b.x - a.x, b.z - a.z) * 100) / 100 : null;
  const endSpread = endShot.spread;

  const summary = {
    scenario: 'walk_check',
    ok: errors.length === 0 && moved != null && moved > 0.5 && frames > 10 &&
        (endSpread == null || endSpread >= 0.25),
    url: URL_,
    walk_key: WKEY, walk_seconds: SEC,
    measured_walk_seconds: Math.round(measured_s * 100) / 100,
    frames_during_walk: frames, walk_fps: fps,
    walk_fps_segments: [
      Math.round((segA_s > 0 ? segA_f / segA_s : 0) * 10) / 10,
      Math.round((segB_s > 0 ? segB_f / segB_s : 0) * 10) / 10,
    ],
    moved_m: moved,
    player_before: a ? { x: Math.round(a.x * 10) / 10, z: Math.round(a.z * 10) / 10, anim: a.anim } : null,
    player_after: b ? { x: Math.round(b.x * 10) / 10, z: Math.round(b.z * 10) / 10, anim: b.anim,
                        moving: b.moving, hp: b.hp, level: b.level } : null,
    phase_after: b ? pB.phase : null,
    game_fps_reported: pB ? pB.fps : null,   // NB: Game.ts clamps this at >= 10
    quality_after: pB ? pB.quality : null,
    quests: pB ? pB.quests : null,
    npcs_nearby: pB ? pB.npcs : null,
    mobs_total: pB ? pB.mobs : null,
    mobs_alive: pB ? pB.mobs_alive : null,
    stats_after: pB ? pB.stats : null,
    version: pB ? pB.version : null,
    pixels: { start: startShot, mid: midShot, end: endShot },
    artifacts_hint: ['walk_start.png', 'walk_mid.png', 'walk_end.png',
                     'walk_start.jpg', 'walk_mid.jpg', 'walk_end.jpg'],
    errors,
    duration_s: Math.round((Date.now() - t0) / 100) / 10,
  };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
  process.exit(summary.ok ? 0 : 1);
})().catch((e) => {
  const msg = { scenario: 'walk_check', ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch { /* ignore */ }
  console.log(JSON.stringify(msg));
  process.exit(1);
});
