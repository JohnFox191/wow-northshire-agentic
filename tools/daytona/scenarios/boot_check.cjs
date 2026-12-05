// Sandbox boot check (DAYTONA port of tools/boot_check.cjs).
// Runs INSIDE a Daytona sandbox against the vite-preview server, captures a
// real WebGL screenshot + telemetry, and proves the canvas renders "real pixels".
//
//   node boot_check.cjs [URL] [OUT_DIR]
//
//   URL      default http://127.0.0.1:4173/
//   OUT_DIR  default /app/artifacts  (written to disk so run_playtest.py can download it)
//
// Playwright-core is resolved from /app/node_modules (installed by the pipeline
// with --no-save); Chromium binary is the apt-installed /usr/bin/chromium driven
// with SwiftShader so it works on a headless CPU-only sandbox.
const { chromium } = require('playwright-core');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });

function pickIm() {
  for (const bin of ['magick', 'convert']) {
    try { execSync(`command -v ${bin}`, { stdio: 'ignore' }); return bin; } catch { /* next */ }
  }
  return null;
}

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    headless: true,
    args: [
      '--no-sandbox', '--disable-dev-shm-usage',
      '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--enable-webgl', '--ignore-gpu-blocklist',
    ],
  });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(URL_, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(2500);
  await page.mouse.click(640, 360); // gesture: dismiss boot card / audio gate
  await page.waitForTimeout(1500);

  const rawPath = path.join(OUT, 'boot.png');
  await page.screenshot({ path: rawPath });

  // Grayscale stats from the screenshot. A blank/black or white canvas has a
  // tiny spread (max-min ~ 0); a rendered frame — even flat-shaded placeholder
  // sky+ground art — has a wide spread. We gate on SPREAD, not std, so a
  // legitimately flat stylized scene isn't a false negative.
  let std = 0, minv = 0, maxv = 0, mean = 0;
  const im = pickIm();
  if (im) {
    try {
      const stats = execSync(
        `${im} ${rawPath} -colorspace Gray -format "%[fx:standard_deviation] %[fx:minima] %[fx:maxima] %[fx:mean]" info:`
      ).toString().trim().split(/\s+/).map(parseFloat);
      [std, minv, maxv, mean] = stats.map((x) => x || 0);
    } catch (e) { errors.push('image stats failed: ' + String(e)); }
  } else {
    errors.push('no imagemagick (magick/convert) available to measure pixels');
  }
  const spread = Math.round((maxv - minv) * 1000) / 1000;
  // "Real pixels" = not an all-black / all-white frame and has contrast.
  const rendered = (spread >= 0.25 || std >= 2) && mean >= 0.02 && mean <= 0.98;

  // Inspect the live game/debug surface, if the build exposes it.
  // v0.1 exposes __WOW_DEBUG__.state()/player() (older builds had fps()/position())
  // — probe both so the boot report always carries a real position + fps.
  const inspect = await page.evaluate(() => {
    const d = window.__WOW_DEBUG__;
    let st = null, pl = null;
    try { if (d && d.state) st = d.state(); } catch (e) { /* partial surface */ }
    try { if (d && d.player) pl = d.player(); } catch (e) { /* partial surface */ }
    return {
      ready: !!(window).__game,
      debug: !!d,
      hasCanvas: !!document.querySelector('canvas#game'),
      title: document.title,
      version: (window).__northshire ? (window).__northshire.version : null,
      debug_version: st ? st.version : null,
      phase: st ? st.phase : null,
      fps: st ? st.fps : (d && d.fps ? d.fps() : null),
      fps_note: 'state().fps is the game 60-frame average and Game.ts clamps dt at 0.1s, so it can never read below 10 — trust fps_bench rAF counts',
      pos: pl ? { x: pl.x, z: pl.z, anim: pl.anim, moving: pl.moving }
              : (d && d.position ? d.position() : null),
      hp: pl ? pl.hp : null, level: pl ? pl.level : null,
      quests: st && st.quests ? st.quests.map((q) => `${q.internal}:${q.status}`) : null,
      npcs: st && st.npcs ? st.npcs.length : null,
      mobs: st && st.mobs ? st.mobs.length : null,
    };
  });

  await page.screenshot({ path: path.join(OUT, 'boot.jpg'), type: 'jpeg', quality: 90 });
  await browser.close();

  const summary = {
    url: URL_,
    ok: errors.length === 0 && rendered,
    ready: inspect.ready,
    rendered,
    std: Math.round(std * 1000) / 1000,
    spread,
    mean: Math.round(mean * 1000) / 1000,
    inspect,
    errors,
    duration_s: Math.round((Date.now() - t0) / 100) / 10,
  };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  // Single machine-readable line for the orchestrator.
  console.log(JSON.stringify(summary));
  process.exit(summary.ok ? 0 : 1);
})().catch((e) => {
  const msg = { url: URL_, ok: false, error: String(e && e.stack || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch {}
  console.log(JSON.stringify(msg));
  process.exit(1);
});
