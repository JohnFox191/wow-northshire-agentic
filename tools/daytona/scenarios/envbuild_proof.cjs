// envbuild_proof.cjs — falsifiable proof for Director defects A+B (2026-12-06).
// SELF-CONTAINED by constraint C (single-file upload; no sibling requires).
// Contract: node envbuild_proof.cjs <URL> <OUT_DIR> -> telemetry.json + 1 summary line.
//   * proves B: process.env.LANDMARK_TEST reaches the scenario through the runner's
//     export discipline and is echoed AS SEEN (never assumed);
//   * proves A: window.__northshire.build read from the EXECUTED page equals the
//     sha the runner stamped the build with (compare against summary build_sha).
const fs = require('fs');
const path = require('path');
function req(cands) { for (const m of cands) { try { return require(m); } catch (e) {} }
  throw new Error('playwright-core unresolvable: ' + cands.join(',')); }
const { chromium } = req(['playwright-core', '/usr/local/lib/node_modules/playwright-core',
  '/app/node_modules/playwright-core', 'node_modules/playwright-core']);

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
           '--enable-unsafe-swiftshader', '--disable-gpu-sandbox'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  let pageBuild = null, version = null, err = null;
  try {
    await page.goto(URL_, { waitUntil: 'load', timeout: 90000 });
    // wait for the game object to exist at all; 40s ceiling, no blind single sleep
    for (let i = 0; i < 40; i++) {
      const got = await page.evaluate(() => !!(window.__northshire && window.__northshire.build));
      if (got) break;
      await page.waitForTimeout(1000);
    }
    ({ build: pageBuild, version } = await page.evaluate(() => ({
      build: (window.__northshire || {}).build || null,
      version: (window.__northshire || {}).version || null })));
  } catch (e) { err = String(e).slice(0, 200); }
  const out = {
    what: 'env+build passthrough proof (Director A/B)',
    env_LANDMARK_TEST: process.env.LANDMARK_TEST || null,   // B: what I SAW, not what was set
    page_build: pageBuild, page_version: version,           // A: identity of the EXECUTED page
    url: URL_, error: err, clock: 'wall',
  };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(out));
  console.log(JSON.stringify({ ok: !err && out.env_LANDMARK_TEST === '1' &&
    out.page_build && out.page_build !== 'unknown', ...out }));
  await browser.close();
  process.exit(!err && out.env_LANDMARK_TEST === '1' && out.page_build &&
    out.page_build !== 'unknown' ? 0 : 1);
})().catch((e) => { console.log(JSON.stringify({ ok: false, fatal: String(e).slice(0, 200) })); process.exit(1); });
