#!/usr/bin/env node
'use strict';
// inst_census.cjs — dump every InstancedMesh in the live scene with its ancestor path,
// count, geometry bbox and a per-instance base-vs-ground gap histogram. Investigation only.
const { chromium } = require('playwright-core');
(async () => {
  const url = (process.argv[2] || 'http://127.0.0.1:4179/').replace(/\/$/, '') + '/';
  const b = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await page.goto(url + '?nosave=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.__WOW_DEBUG__?.teleport === 'function', null, { timeout: 180000 });
  await page.waitForTimeout(3000);
  const out = await page.evaluate(() => {
    const g = window.__game; const root = g.scene; root.updateMatrixWorld(true);
    const hf = g.world.hf; const ground = (x, z) => hf ? hf.at(x, z) : g.world.heightAt(x, z);
    const path = (o) => { const a = []; let p = o; while (p && p !== root) { a.unshift(p.name || p.type); p = p.parent; } return a.join('/'); };
    const rows = [];
    root.traverse((o) => {
      if (!o.isInstancedMesh || !o.geometry || !o.count) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const bb = o.geometry.boundingBox; const im = o.instanceMatrix.array;
      const gaps = [];
      for (let i = 0; i < o.count; i++) {
        const o16 = i * 16;
        const sy = Math.hypot(im[o16 + 1], im[o16 + 5], im[o16 + 9]);
        const lx = im[o16 + 12], ly = im[o16 + 13], lz = im[o16 + 14];
        const m = o.matrixWorld.elements;
        const x = m[0] * lx + m[4] * ly + m[8] * lz + m[12];
        const y = m[1] * lx + m[5] * ly + m[9] * lz + m[13];
        const z = m[2] * lx + m[6] * ly + m[10] * lz + m[14];
        gaps.push(y + bb.min.y * sy - ground(x, z));
      }
      gaps.sort((a, c) => a - c);
      const q = (f) => +gaps[Math.min(gaps.length - 1, Math.floor(f * gaps.length))].toFixed(2);
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      rows.push({ path: path(o), type: o.type, count: o.count, geo_y: [ +bb.min.y.toFixed(2), +bb.max.y.toFixed(2) ],
        geo_xz: [ +(bb.max.x - bb.min.x).toFixed(1), +(bb.max.z - bb.min.z).toFixed(1) ],
        mat_type: mat && mat.type, alphaTest: mat && mat.alphaTest, map: mat && mat.map && mat.map.name,
        gap_min: q(0), gap_med: q(0.5), gap_p95: q(0.95), gap_max: q(1) });
    });
    return { n: rows.length, rows };
  });
  await b.close();
  for (const r of out.rows) console.log(JSON.stringify(r));
})().catch((e) => { console.error(e); process.exit(1); });
