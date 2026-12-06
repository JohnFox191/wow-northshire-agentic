const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const url = process.argv[2], out = process.argv[3];
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-webgl','--ignore-gpu-blocklist'] });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    const errors = []; page.on('pageerror', e => errors.push(String(e)));
    await page.goto(url + '?nosave=1&tier=full', { waitUntil: 'networkidle' });
    const bundle = await page.evaluate(() => fetch('/').then(r=>r.text()).then(t=>(t.match(/assets\/index-[A-Za-z0-9_.-]+\.js/)||[null])[0]));
    await page.waitForTimeout(3000); await page.mouse.click(640, 360); await page.waitForTimeout(1200);
    await page.evaluate(() => { const d = window.__WOW_DEBUG__; d.teleport(0, 22); d.aimAt(0, -2); });
    await page.waitForTimeout(3000);
    await page.screenshot({ path: out + '_rest.jpg', type: 'jpeg', quality: 92 });
    const burstInfo = await page.evaluate(() => {
      const g = window.__game;
      g.bus.emit('levelup', { level: 2 });
      const l = g.scene.getObjectByName('vfx.levelup.light');
      return { visibleRightAfter: !!l.visible, selfVisible: !!l.visible };
    });
    // wait for sim time to advance a little so the pillar has grown, then shoot
    await page.waitForFunction(() => { const g = window.__game; const l = g.scene.getObjectByName('vfx.levelup.light'); return l && l.visible && l.intensity > 5; }, undefined, { timeout: 60000, polling: 100 }).catch(()=>null);
    const during = await page.evaluate(() => { const g = window.__game; const l = g.scene.getObjectByName('vfx.levelup.light');
      let vis=0; const chain=(o)=>{let n=o;while(n){if(!n.visible)return false;n=n.parent;}return true;}; g.scene.traverse(o=>{if(o.isLight&&chain(o))vis++;});
      return { lightsCounted: vis, goldVisible: !!l.visible, intensity: +l.intensity.toFixed(2) }; });
    await page.screenshot({ path: out + '_burst.jpg', type: 'jpeg', quality: 92 });
    console.log(JSON.stringify({ url, bundle, burstInfo, during, errors }));
  } finally { await browser.close(); }
})().catch(e => { console.error('FAIL', e); process.exit(1); });
