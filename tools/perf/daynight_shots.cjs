#!/usr/bin/env node
// daynight_shots.cjs — B20 visual evidence: day/night range + golden-hour no-op pair.
// Teleports to a lit vista, then screenshots: boot (construction = golden hour), then
// setTimeOfDay(0.22) [must look identical to boot], 0.5 noon, 0.0 night, 0.78 golden again.
// Usage: node daynight_shots.cjs [URL] [OUT_DIR]
const { chromium, VP } = require('./lib.cjs');
(async () => {
  const url = process.argv[2] || 'http://127.0.0.1:4391/';
  const out = process.argv[3] || '/tmp/opencode/perf-render/b20_shots';
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'] });
  const page = await (await browser.newContext({ viewport: { width: VP.width, height: VP.height } })).newPage();
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__game && window.__game.world && window.__WOW_DEBUG__, null, { timeout: 60000 });
  // dismiss the "Click to begin" start overlay so the WebGL canvas is actually visible
  try { const btn = await page.$('#boot-card .boot-go'); if (btn) await btn.click({ timeout: 4000 }); }
  catch { await page.mouse.click(VP.width / 2, VP.height / 2); }
  await page.waitForFunction(() => { const c = document.getElementById('boot-card'); return !c || c.classList.contains('done'); }, null, { timeout: 15000 }).catch(() => {});
  await page.evaluate(() => window.__WOW_DEBUG__.teleport(-12, 52));   // spawn_vista, facing abbey
  await page.waitForTimeout(4000);
  await page.evaluate(() => { const g = window.__game; g.renderer.render(g.scene, g.camera); });
  await page.screenshot({ path: out + '/1_boot_golden.png' });        // construction (no call yet)
  const t = async (t, name) => {
    await page.evaluate((tt) => { const g = window.__game; g.world.setTimeOfDay(tt); g.renderer.render(g.scene, g.camera); }, t);
    await page.waitForTimeout(700);
    await page.evaluate(() => { const g = window.__game; g.renderer.render(g.scene, g.camera); });  // fresh composited frame past rAF throttle
    await page.screenshot({ path: out + '/' + name });
  };
  await t(0.22, '2_golden_call.png');   // must equal 1_boot_golden
  await t(0.5, '3_noon.png');
  await t(0.0, '4_night.png');
  await t(0.78, '5_golden_pm.png');     // golden again (afternoon)
  await browser.close();
  console.log('wrote 5 shots to ' + out);
})().catch((e) => { console.error(e); process.exit(2); });
