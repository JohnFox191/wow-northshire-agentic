const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const url = process.argv[2];
const combos = ['', '?text=off', '?gear=off', '?juice=off', '?text=off&gear=off&juice=off'];
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-webgl','--ignore-gpu-blocklist'] });
  const rows = [];
  try {
    for (const c of combos) {
      const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
      const errors = [];
      page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('pageerror', e => errors.push(String(e)));
      await page.goto(url + '?nosave=1&tier=low' + c.replace('?', '&'), { waitUntil: 'networkidle' });
      await page.waitForTimeout(2200);
      await page.mouse.click(640, 360);
      await page.waitForTimeout(900);
      const r = await page.evaluate(() => {
        const g = window.__game, f = window.__feel;
        const q0 = g.camera.quaternion.clone();
        g.bus.emit('fx.punch', { pitch: 50, yaw: -50, roll: 50 });
        const p0 = g.camera.position.clone();
        return new Promise(res => requestAnimationFrame(() => requestAnimationFrame(() => {
          const q1 = g.camera.quaternion.clone();
          const p1 = g.camera.position.clone();
          res({ phase: g.phase, stamp: window.__northshire.build, layersDown: f.layersDown,
            punchMaxDeg: f.punchMaxDeg, layersOn: { juice: f.juiceOn },
            camPosDelta: +p1.distanceTo(p0).toFixed(3),
            pool: document.querySelectorAll('#floaters > *').length });
        })));
      });
      rows.push({ combo: c || '(default)', ...r, errs: errors.length, errors: errors.slice(0,2) });
      await page.close();
    }
  } finally { await browser.close(); }
  console.log(JSON.stringify(rows, null, 1));
})().catch(e => { console.error('FAIL', e); process.exit(1); });
