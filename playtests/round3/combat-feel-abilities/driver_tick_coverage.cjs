// Does the "wearable" tick actually reach every bag cell? (the child's f075990 fix claims a 2.5 Hz
// poll lost the class more often than it drew it: 1 of 6). Counts cells carrying the tick across two
// polls' worth of time, and reports the item each ticked cell holds.
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const url = process.argv[2];
const ITEMS = ['militia_shortsword', 'militia_hammer', 'layered_tunic', 'tapered_pants', 'wolfskin_bracers', 'outfitters_boots'];

(async () => {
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
    await page.goto(url + '?nosave=1&tier=low', { waitUntil: 'networkidle' });
    await page.waitForTimeout(2500);
    await page.mouse.click(640, 360);
    await page.waitForTimeout(1200);
    await page.evaluate(async (items) => {
      const gm = window.__WOW_DEBUG__;
      for (const it of items) gm.gm.addBag(it, 1);
    }, ITEMS);
    // sample the bag bar over ~4 s (well past one 2.5 Hz poll and past a Hud.renderBagSlots wipe)
    const samples = [];
    for (let i = 0; i < 8; i++) {
      samples.push(await page.evaluate(() => {
        const cells = [...document.querySelectorAll('.bag-slot[data-item]')];
        const ticked = cells.filter((c) => c.classList.contains('wearable') || c.classList.contains('gearable'));
        return { cells: cells.length, ticked: ticked.length,
          items: ticked.map((c) => c.getAttribute('data-item')) };
      }));
      await page.waitForTimeout(500);
    }
    const build = await page.evaluate(() => window.__northshire.build);
    console.log(JSON.stringify({ url, build, errors, samples }, null, 1));
  } finally { await browser.close(); }
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
