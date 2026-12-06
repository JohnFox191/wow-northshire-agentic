// Orchestrator's acceptance of the JUICE layer: drive a real auto-attack fight for a few sim
// seconds and read the layer's own counters, on both arms of ONE artifact (?juice=off vs default).
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const url = process.argv[2];
const OUT = process.argv[3];

async function arm(qs, shot) {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(url + qs, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2500);
    await page.mouse.click(640, 360);
    await page.waitForTimeout(1200);
    await page.evaluate(() => {
      const gm = window.__WOW_DEBUG__, g = window.__game;
      const m = gm.mobs().filter((x) => x.alive && x.kind.includes('kobold')).sort((a, b) => a.dist - b.dist)[0];
      window.__jid = m.id;
      gm.teleport(m.x - 1.6, m.z - 1.6);
      gm.aimAt(m.x, m.z);
      g.combat.setTarget(g.enemies.mobs.find((x) => x.id === window.__jid));
      window.__jt = g.time;
    });
    // let the real auto-attack + mob AI run for ~6 sim seconds, sampling the layer counters
    const samples = [];
    for (let i = 0; i < 6; i++) {
      await page.waitForFunction((t) => window.__game.time - window.__jt >= t, i + 1, { timeout: 60000, polling: 200 }).catch(() => null);
      samples.push(await page.evaluate(() => {
        const f = window.__feel || {};
        return { sim: +window.__game.time.toFixed(2), juiceOn: f.juiceOn, casts: f.casts, telegraphs: f.telegraphs,
          impacts: f.impacts, trailSamples: f.trailSamples, punches: f.punches, hitStops: f.hitStops,
          equips: f.equips, popups: f.popups, crits: f.crits, layersDown: f.layersDown };
      }));
    }
    await page.screenshot({ path: `${shot}`, type: 'jpeg', quality: 92 });
    const meta = await page.evaluate(() => ({ build: window.__northshire.build }));
    return { qs, samples, meta, errors };
  } finally { await browser.close(); }
}

(async () => {
  const off = await arm('?nosave=1&tier=low&juice=off', `${OUT}/juice_off_9849dc2.jpg`);
  const on = await arm('?nosave=1&tier=low', `${OUT}/juice_on_9849dc2.jpg`);
  console.log(JSON.stringify({ url, off, on }, null, 1));
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
