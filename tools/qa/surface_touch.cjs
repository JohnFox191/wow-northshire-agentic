#!/usr/bin/env node
'use strict';
/*
 * surface_touch.cjs — for a named set of single meshes, print the terrain surface under them on
 * a grid, so a "floating" verdict can be checked against the ground the body ACTUALLY touches.
 * A wide body on a slope or half-embedded in a cut (the waterfall gorge, a hillside rockery) has
 * a bounding-box CENTRE well below its base while its rim sits in rock: centre-only measurement
 * calls that a floater. This probe prints centre / inner-core / rim terrain against the base so
 * the sweep's rule for single meshes can be written from numbers.
 * usage: node tools/qa/surface_touch.cjs <url> [nameFilterSubstr]
 */
const { chromium } = require('playwright-core');
(async () => {
  const url = (process.argv[2] || 'http://127.0.0.1:4188/').replace(/\/$/, '') + '/';
  const filt = process.argv[3] || '';
  const b = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  // OPS (round 3 host hygiene): never leak a browser - if anything below throws, the chromium
  // process tree still goes down with this process instead of haunting the host.
  const __killBrowser = () => { try { b.process()?.kill('SIGKILL'); } catch { /* already gone */ } };
  process.on('exit', __killBrowser); process.on('SIGINT', __killBrowser); process.on('SIGTERM', __killBrowser);
  const page = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await page.goto(url + (url.includes('?') ? '&' : '?') + 'nosave=1&tier=full', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.__WOW_DEBUG__?.teleport === 'function', null, { timeout: 180000 });
  for (let i = 0; i < 5; i++) await page.evaluate(() => new Promise((r) => setTimeout(r, 1500)));
  const out = await page.evaluate((filt) => {
    const g = window.__game; const root = g.scene; root.updateMatrixWorld(true);
    const hf = g.world.hf; const ter = (x, z) => hf.at(x, z);
    const path = (o) => { const a = []; let p = o; while (p && p !== root) { a.unshift(p.name || p.type); p = p.parent; } return a.join('/'); };
    const rows = [];
    root.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || !o.geometry) return;
      const pp = path(o);
      if (filt && !pp.includes(filt)) return;
      const gb = o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox);
      if (!gb || !isFinite(gb.min.y)) return;
      const mm = Array.isArray(o.material) ? o.material[0] : o.material;
      const tr = !!(mm && mm.transparent) || (mm && (mm.alphaTest || 0) > 0) || (mm && mm.type === 'ShaderMaterial');
      const b = gb.clone().applyMatrix4(o.matrixWorld);
      const fx = b.max.x - b.min.x, fz = b.max.z - b.min.z;
      if (fx < 0.8 || fz < 0.8) return;
      const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
      const grid = (fx2, fz2) => {
        let mn = Infinity, mx = -Infinity;
        for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) {
          const x = cx + ((i / 6) * 2 - 1) * fx2, z = cz + ((j / 6) * 2 - 1) * fz2;
          const t = ter(x, z); mn = Math.min(mn, t); mx = Math.max(mx, t);
        }
        return [+mn.toFixed(2), +mx.toFixed(2)];
      };
      const core = grid(fx * 0.3, fz * 0.3), rim = grid(fx * 0.5, fz * 0.5);
      rows.push({ pp, card: tr, base: +b.min.y.toFixed(2), top: +b.max.y.toFixed(2),
        size: [+fx.toFixed(1), +(b.max.y - b.min.y).toFixed(1), +fz.toFixed(1)],
        centre: +ter(cx, cz).toFixed(2), core_minmax: core, rim_minmax: rim,
        gap_centre: +(b.min.y - ter(cx, cz)).toFixed(2),
        gap_core: +(b.min.y - core[1]).toFixed(2), gap_rim: +(b.min.y - rim[1]).toFixed(2) });
    });
    return rows.sort((a, c) => c.gap_centre - a.gap_centre);
  }, filt);
  await b.close();
  for (const r of out) console.log(JSON.stringify(r));
})().catch((e) => { console.error(e); process.exit(1); });
