// round1_hook_example.cjs — STUB for a future Round-1 scenario driver.
// ---------------------------------------------------------------------------
// This is the template a reviewer replaces with the REAL 3D harness driver.
// It is uploaded into the sandbox and run by:
//     python3 tools/daytona/run_playtest.py --scenario script \
//         --script tools/daytona/scenarios/round1_hook_example.cjs ...
// Contract: it runs `node round1_hook_example.cjs <URL> /app/artifacts` with
// the cwd at /app, playwright-core in /app/node_modules, and /usr/bin/chromium.
// EVERYTHING it wants downloaded onto the host MUST be written under
// /app/artifacts (the pipeline downloads that tree). Finish by printing ONE
// JSON line describing the run.
//
// Drive gameplay ONLY through the game's debug surface (window.__WOW_DEBUG__)
// and real input events (page.keyboard / page.mouse) — never mutate game
// physics directly, so the recording reflects genuine play.
// ---------------------------------------------------------------------------
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle',
      '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(URL_, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(2500);
  await page.mouse.click(640, 360);
  await page.waitForTimeout(1000);

  // --- TODO (reviewer): replace this block with the real Round-1 harness ---
  // Example primitives you will wire up:
  //   await page.evaluate(() => window.__WOW_DEBUG__.teleport(x, z))
  //   await page.evaluate(() => window.__WOW_DEBUG__.targetNearestEnemy())
  //   await page.keyboard.press('KeyT');           // tab-target
  //   await page.keyboard.press('Digit1');          // Heroic Strike / Auto-Attack
  //   await page.keyboard.press('Digit2');          // Rend / Smite
  //   await page.keyboard.down('KeyW'); await page.waitForTimeout(800); await page.keyboard.up('KeyW');
  //   const dbg = await page.evaluate(() => window.__WOW_DEBUG__.snapshot());
  // For a video, enable the CDP screencast (see cdp-visual-evidence skill) and
  // write frames under OUT/frames, then let the pipeline zip/download them.
  // -------------------------------------------------------------------------

  await page.screenshot({ path: path.join(OUT, 'round1_final.png') });

  const dbg = await page.evaluate(() => {
    const d = window.__WOW_DEBUG__;
    return d && d.snapshot ? d.snapshot() : { present: !!d };
  });
  await browser.close();

  const summary = { scenario: 'round1_hook_example', ok: errors.length === 0, errors, dbg, duration_s: (Date.now() - t0) / 1000 };
  fs.writeFileSync(path.join(OUT, 'round1_summary.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
  process.exit(errors.length ? 1 : 0);
})().catch((e) => { console.log(JSON.stringify({ scenario: 'round1_hook_example', ok: false, error: String(e) })); process.exit(1); });
