// Quick boot check: loads a URL, fails on console/page errors, verifies canvas is non-flat.
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const { execSync } = require('child_process');
(async () => {
  const url = process.argv[2] || 'http://127.0.0.1:4173/';
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  await page.mouse.click(640, 360); // gesture: boot card dismiss / audio gate
  await page.waitForTimeout(1500);
  await page.screenshot({ path: '/tmp/opencode/boot_raw.png' });
  const std = execSync(`convert /tmp/opencode/boot_raw.png -colorspace Gray -format "%[fx:standard_deviation]" info:`).toString().trim();
  const ready = await page.evaluate(() => !!(window).__game);
  await page.screenshot({ path: '/tmp/opencode/boot_check.jpg', type: 'jpeg', quality: 90 });
  await browser.close();
  console.log(JSON.stringify({ url, ready, std, errors }));
  // ImageMagick's fx:standard_deviation is normalized to 0..1 (a flat/black frame ≈ 0,
  // a rendered valley ≈ 0.3), so the old `< 2` threshold could never be satisfied.
  if (errors.length || !ready || +std < 0.02) process.exit(1);
})().catch((e) => { console.error('BOOT FAIL', e); process.exit(1); });
