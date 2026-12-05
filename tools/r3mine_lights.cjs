#!/usr/bin/env node
/** r3mine_lights.cjs — list every PointLight in the served scene (world position + range). */
const { launchBrowser } = require('./lib/browser.cjs');
const URL0 = process.argv[2] || 'http://127.0.0.1:4312/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const { browser, page } = await launchBrowser({ outDir: '/tmp/opencode/lights', log: () => {} });
  await page.goto(URL0, { waitUntil: 'load' });
  await page.waitForSelector('.boot-go', { timeout: 40000 });
  const b = await page.$('.boot-go'); if (b) await b.click();
  await page.waitForFunction(() => window.__game && window.__game.scene, null, { timeout: 30000 });
  await sleep(2500);
  const out = await page.evaluate(() => {
    const list = [];
    window.__game.scene.updateMatrixWorld(true);
    window.__game.scene.traverse((o) => {
      if (!o.isLight) return;
      const m = o.matrixWorld.elements;              // world position straight off the matrix, no THREE needed
      list.push({ kind: o.isPointLight ? 'point' : o.isDirectionalLight ? 'dir' : o.isHemisphereLight ? 'hemi' : o.isAmbientLight ? 'amb' : 'other',
        x: +m[12].toFixed(2), y: +m[13].toFixed(2), z: +m[14].toFixed(2), parent: (o.parent && o.parent.name) || '',
        intensity: +o.intensity.toFixed(2), distance: o.distance === undefined ? null : o.distance });
    });
    return list;
  });
  console.log(JSON.stringify(out, null, 1));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
