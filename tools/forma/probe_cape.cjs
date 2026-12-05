/** probe_cape.cjs — one-shot geometry/material dump for the hero cape + shield. */
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const URL = process.argv[2] || 'http://127.0.0.1:4622/';
(async () => {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--disable-gpu-sandbox'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => !!(window.__WOW_DEBUG__ && window.__game && window.__game.player), null, { timeout: 60000 });
  await page.waitForTimeout(4500);
  const out = await page.evaluate(() => {
    const root = window.__game.player.object3d;
    const res = [];
    root.traverse((o) => {
      if (o.isMesh && /cape|shield|sword/.test(o.name)) {
        const g = o.geometry; g.computeBoundingBox();
        const b = g.boundingBox;
        const p = g.getAttribute('position');
        const m = o.material;
        res.push({
          name: o.name,
          bbox: [b.min, b.max].map((v) => [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)]),
          verts: p.count,
          userData: Object.keys(g.userData),
          rot: [+o.rotation.x.toFixed(3), +o.rotation.y.toFixed(3), +o.rotation.z.toFixed(3)],
          worldRot: (() => { const e = new o.rotation.constructor().setFromRotationMatrix(o.matrixWorld); return [+e.x.toFixed(2), +e.y.toFixed(2), +e.z.toFixed(2)]; })(),
          mat: { name: m.name, side: m.side, color: m.color ? m.color.getHexString() : null, vertexColors: m.vertexColors,
            transparent: m.transparent, opacity: m.opacity, emissive: m.emissive ? m.emissive.getHexString() : null, type: m.type },
          parentRot: o.parent ? [+o.parent.rotation.x.toFixed(3), +o.parent.rotation.y.toFixed(3), +o.parent.rotation.z.toFixed(3)] : null,
          parentName: o.parent ? o.parent.name : null,
        });
      }
    });
    return res;
  });
  console.log(JSON.stringify(out, null, 1));
  await browser.close();
})();
