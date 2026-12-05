// W1b before/after evidence shots: drives window.__WOW_DEBUG__ teleport/aimAt through
// a fixed list of interior/exterior vantages and writes 1280x720 JPEGs.
// usage: node tools/w1b_shots.cjs <url> <outDir>
const fs = require('fs');
const path = require('path');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

const VIEWS = [
  // label,            player x,  z,     aim x,   aim z
  ['nave_south', 0, 8, 0, -6],         // inside nave facing N: rotunda + altar
  ['nave_north', 0, -1, 0, 15],         // inside nave facing S: portal + trainees
  ['cellar', -3, 13, -4.6, 16.8],       // undercroft doorway stub
  ['library', 1.5, 11, -4.5, 9],        // west-wall library nook: bookcases + lectern
  ['gable_north', 0, -46, 0, -12],      // north gable + door from outside (pulled back)
  ['side_wall_w', -14, 12, -8, -4],     // west nave wall + lancets from terrace
  ['mine_mouth', 8, -84, 8, -96],        // approach straight at the portal
  ['mine_mouth_wide', -3, -85, 8, -95],  // from the kobold camp side
  ['mine_drift', 8, -99.5, 7, -106],     // just inside the mouth, looking down the drift
  ['mine_chamber', 8, -121.5, 8, -129],  // laborer chamber, S end facing N
  ['mine_drift_mid', 8, -104, 6.5, -96.5], // mid-drift looking back to the mouth light
];

(async () => {
  const url = process.argv[2] || 'http://127.0.0.1:4173/';
  const out = process.argv[3] || '/tmp/opencode/w1b_shots';
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('requestfailed', (r) => errors.push('reqfail ' + r.url()));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(3500);
  await page.mouse.click(640, 360); // dismiss boot card / audio gate
  await page.waitForTimeout(1500);
  const ok = await page.evaluate(() => typeof window.__WOW_DEBUG__?.teleport === 'function');
  if (!ok) { console.error('NO __WOW_DEBUG__.teleport'); await browser.close(); process.exit(1); }
  const teleports = [];
  for (const [label, px, pz, ax, az] of VIEWS) {
    await page.evaluate(([px, pz, ax, az]) => {
      window.__WOW_DEBUG__.teleport(px, pz);
      window.__WOW_DEBUG__.aimAt(ax, az);
    }, [px, pz, ax, az]);
    await page.waitForTimeout(3400); // SwiftShader: let the follow-camera settle
    const p = await page.evaluate(() => { const s = window.__WOW_DEBUG__.player(); return { x: s.x, y: s.y, z: s.z, fps: window.__WOW_DEBUG__.state().fps }; });
    teleports.push({ label, ...p });
    await page.screenshot({ path: path.join(out, `${label}.jpg`), type: 'jpeg', quality: 90 });
  }
  await browser.close();
  fs.writeFileSync(path.join(out, 'shots_telemetry.json'), JSON.stringify({ url, teleports, errors }, null, 1));
  console.log(JSON.stringify({ ok: true, shots: VIEWS.length, errors: errors.length, teleports }, null, 1));
})().catch((e) => { console.error('SHOTS FAIL', e); process.exit(1); });
