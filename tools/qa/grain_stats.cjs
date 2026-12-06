#!/usr/bin/env node
'use strict';
/* grain_stats.cjs — read back the CPU-measured grain statistics + the terrain material's own
 * numbers from the live page (why is the ground the brightness it is?). */
const { chromium } = require('playwright-core');
const URL0 = (process.argv[2] || 'http://127.0.0.1:4179/') + '';
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  // OPS (round 3 host hygiene): never leak a browser - if anything below throws, the chromium
  // process tree still goes down with this process instead of haunting the host.
  const __killBrowser = () => { try { b.process()?.kill('SIGKILL'); } catch { /* already gone */ } };
  process.on('exit', __killBrowser); process.on('SIGINT', __killBrowser); process.on('SIGTERM', __killBrowser);
  const p = await (await b.newContext({ viewport: { width: 800, height: 600 } })).newPage();
  await p.goto(URL0 + '?nosave=1', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => typeof window.__WOW_DEBUG__?.teleport === 'function', null, { timeout: 180000 });
  const out = await p.evaluate(() => {
    const w = window.__game.world;
    const m = w.mats && (w.mats.terrain || (w.terrainMesh && w.terrainMesh.material));
    const found = [];
    w.scene.traverse((o) => { if (o.isMesh && o.name === 'terrain') found.push(o); });
    const mesh = found[0];
    const mat = mesh && mesh.material;
    const stats = mat && mat.userData && mat.userData.grain;
    // measure the grass detail map's own channels the same way the shader sees them
    const meas = (tex) => {
      if (!tex || !tex.image) return null;
      const c = document.createElement('canvas'); c.width = 64; c.height = 64;
      const k = c.getContext('2d', { willReadFrequently: true });
      k.drawImage(tex.image, 0, 0, 64, 64);
      const d = k.getImageData(0, 0, 64, 64).data;
      let r = 0, g = 0, bl = 0, l = 0, l2 = 0, a = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) {
        r += d[i]; g += d[i + 1]; bl += d[i + 2]; a += d[i + 3];
        const L = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) / 255;
        l += L; l2 += L * L; n++;
      }
      const mean = l / n, sd = Math.sqrt(Math.max(0, l2 / n - mean * mean));
      return { rgb: [+(r / n).toFixed(1), +(g / n).toFixed(1), +(bl / n).toFixed(1)].join('/'), alpha: +(a / n).toFixed(1),
        lumaMean: +mean.toFixed(4), lumaSd: +sd.toFixed(4), rel: +(sd / mean).toFixed(4) };
    };
    const sh = mat && mat.userData && mat.userData.shaderU;
    return { terrainFound: !!mesh, grainStats: stats || null, shaderUniforms: sh || null,
      maps: mat && mat.map ? { terrainMap: meas(mat.map) } : null,
      keys: mat && mat.userData ? Object.keys(mat.userData) : null };
  });
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
