// ground_probe.cjs — HUD-free ground-only captures for the B33 polka-dot finding.
// ---------------------------------------------------------------------------
// WHY A DEDICATED CAPTURE. dot_pattern.py measures periodicity, and the first bands I
// fed it (bottom strip of the Abbey hero shot) exceed threshold — but that strip contains
// the reopened B2 sign plane and the HUD, i.e. LETTERING, which is the exact statistic
// that already produced one false pass this round. So a ground verdict needs pixels that
// cannot contain lettering: the #game framebuffer read back directly (HUD is DOM, so it is
// excluded by construction) with the camera pitched DOWN at bare terrain.
//
// Stills and pixel statistics are admissible on the host (only RATES are inadmissible at
// load ~100), and this file reports no rate at all.
//
// Contract: node ground_probe.cjs <URL> <OUT_DIR> [label] -> PNGs + telemetry.json
// ---------------------------------------------------------------------------
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/tmp/opencode/qa-fleet-interim/ground';
const LABEL = process.argv[4] || 'run';
fs.mkdirSync(OUT, { recursive: true });

const W = 1280, H = 720;
const PITCH = parseFloat(process.env.GROUND_PITCH || '-0.62');   // radians, negative = down
// Bare-terrain framings: courtyard, cart yard, and the south road. Aim point is placed
// well past the player so the frame is filled with ground rather than sky.
const POSES = [
  { key: 'abbey_courtyard', at: [0, 22], aim: [0, 8], pitch: PITCH },
  { key: 'abbey_courtyard_far', at: [0, 26], aim: [0, 10], pitch: -0.34 },
  { key: 'mine_yard', at: [8, -91], aim: [8, -103], pitch: PITCH },
  { key: 'spawn_road', at: [-12, 56], aim: [-12, 42], pitch: PITCH },
];

const HELPERS = () => {
  window.__gFrames = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { window.__gFrames++; cb(t); });
  window.__setPitch = (p) => {
    const g = window.__game;
    if (!g || !g.player) return { ok: false, error: 'no __game.player' };
    const cam = g.player;
    cam.camPitch = p;
    return { ok: true, applied: cam.camPitch };
  };
  // Canvas-only readback: the HUD, chat and boot card are DOM and cannot appear here.
  window.__grabCanvas = () => {
    const cv = document.querySelector('#game');
    if (!cv) return { error: 'no #game' };
    try {
      const off = document.createElement('canvas');
      off.width = cv.width; off.height = cv.height;
      const o = off.getContext('2d', { willReadFrequently: true });
      o.drawImage(cv, 0, 0);
      return { ok: true, png: off.toDataURL('image/png').replace(/^data:image\/png;base64,/, ''),
               px: cv.width + 'x' + cv.height };
    } catch (e) { return { error: String((e && e.message) || e) }; }
  };
};

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle',
      '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(HELPERS);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto(URL_, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(2500);
  const phaseOf = () => page.evaluate(() => { try { return window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state ? window.__WOW_DEBUG__.state().phase : null; } catch (e) { return null; } }).catch(() => null);
  let phase = await phaseOf();
  for (let i = 0; i < 4 && phase !== 'play'; i++) {
    try { await page.locator('.boot-go').first().click({ timeout: 5000 }); } catch (e) { await page.mouse.click(640, 360); }
    await page.waitForTimeout(700); phase = await phaseOf();
  }
  const frames = async (n) => {
    const s = await page.evaluate(() => window.__gFrames || 0);
    const t = Date.now();
    for (;;) {
      await page.waitForTimeout(300);
      const f = await page.evaluate(() => window.__gFrames || 0);
      if (f - s >= n || Date.now() - t > 60000) return f - s;
    }
  };
  await frames(3);

  const shots = [];
  // Temporal mode: N captures separated by COUNTED frames at one pose, so a per-pixel
  // temporal-variance map can be built afterwards. If the B33 dots are a shimmer (mip or
  // specular aliasing) rather than a static lattice, no static periodicity test can ever
  // see them and this is the one that can.
  const REPEAT = parseInt(process.env.GROUND_REPEAT || '1', 10) || 1;
  for (const p of POSES) {
    await page.evaluate((a) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.teleport(a[0], a[1], { face: [a[2], a[3]] }), [p.at[0], p.at[1], p.aim[0], p.aim[1]]);
    await page.evaluate((a) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.aimAt(a[0], a[1]), p.aim);
    const pit = await page.evaluate((v) => window.__setPitch(v), p.pitch);
    await frames(4);                       // counted frames, not a sleep
    for (let i = 0; i < REPEAT; i++) {
      const g = await page.evaluate(() => window.__grabCanvas());
      const file = REPEAT > 1 ? `ground_${LABEL}_${p.key}_f${i + 1}.png` : `ground_${LABEL}_${p.key}.png`;
      if (g && g.ok) fs.writeFileSync(path.join(OUT, file), Buffer.from(g.png, 'base64'));
      if (i === 0) {
        const cam = await page.evaluate(() => { try { const s = window.__WOW_DEBUG__.state(); return { x: s.camera.x, y: s.camera.y, z: s.camera.z }; } catch (e) { return null; } }).catch(() => null);
        shots.push({ pose: p.key, at: p.at, aim: p.aim, pitch_requested: p.pitch, pitch_state: pit, file, written: fs.existsSync(path.join(OUT, file)), canvas_px: g && g.px, camera: cam, error: g && g.error, frames_captured: REPEAT });
      }
      if (i + 1 < REPEAT) await frames(3);
    }
  }
  await page.screenshot({ path: path.join(OUT, `context_${LABEL}.jpg`), type: 'jpeg', quality: 92 });

  const out = { scenario: 'ground_probe', label: LABEL, url: URL_, phase, shots, errors,
    note: 'canvas-only PNGs: HUD/chat/card are DOM and cannot appear in them, so a periodicity signal here cannot be lettering.',
    duration_s: Math.round((Date.now() - t0) / 100) / 10 };
  fs.writeFileSync(path.join(OUT, `ground_probe_${LABEL}.json`), JSON.stringify(out, null, 2));
  await browser.close();
  console.log(JSON.stringify(out));
  process.exit(shots.every((s) => s.written) ? 0 : 1);
})().catch((e) => { console.log(JSON.stringify({ scenario: 'ground_probe', ok: false, error: String((e && e.stack) || e) })); process.exit(1); });
