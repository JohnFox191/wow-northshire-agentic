#!/usr/bin/env node
'use strict';
// scene_map.cjs — dump the live scene graph as an attributed tree: every mesh / instanced mesh
// with its ancestor path, material name + transparency/blending flags, geometry bbox and
// per-instance base-vs-TERRAIN gap range. Investigation tooling for the grounding sweep: the
// sweep's subtree / material exclusion rules are written from what this prints.
// usage: node tools/qa/scene_map.cjs <url>
const { chromium } = require('playwright-core');
(async () => {
  const raw = (process.argv[2] || 'http://127.0.0.1:4179/').replace(/\/$/, '') + '/';
  const url = raw + (raw.includes('?') ? '&' : '?') + 'nosave=1';
  const b = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  // OPS (round 3 host hygiene): never leak a browser - if anything below throws, the chromium
  // process tree still goes down with this process instead of haunting the host.
  const __killBrowser = () => { try { b.process()?.kill('SIGKILL'); } catch { /* already gone */ } };
  process.on('exit', __killBrowser); process.on('SIGINT', __killBrowser); process.on('SIGTERM', __killBrowser);
  const page = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await page.goto(url + (url.includes('?') ? '&' : '?') + 'nosave=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.__WOW_DEBUG__?.teleport === 'function', null, { timeout: 180000 });
  for (let i = 0; i < 5; i++) await page.evaluate(() => new Promise((r) => setTimeout(r, 1500)));
  const out = await page.evaluate(() => {
    const g = window.__game; const root = g.scene; root.updateMatrixWorld(true);
    const hf = g.world.hf; const ter = (x, z) => hf.at(x, z);
    const f2 = (v) => (typeof v === 'number' && isFinite(v) ? +v.toFixed(2) : 'NA');
    const path = (o) => { const a = []; let p = o; while (p && p !== root) { a.unshift((p.name || p.type) + (p.isInstancedMesh ? '[I]' : '')); p = p.parent; } return a.join('/'); };
    const rows = []; let emptyGeo = 0; const broken = [];
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry || o.isPoints || o.isLine) return;
      const gp = o.geometry.attributes && o.geometry.attributes.position;
      if (!gp || !gp.count) { emptyGeo++; return; }
      let bb = o.geometry.boundingBox;
      try { if (!bb) { o.geometry.computeBoundingBox(); bb = o.geometry.boundingBox; } } catch (e) { bb = null; }
      if (!bb || !isFinite(bb.min.y) || !isFinite(bb.max.y)) { emptyGeo++; broken.push(path(o)); return; }
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      const rec = { path: path(o), inst: o.isInstancedMesh ? o.count : 1,
        mat: (mat && mat.name) || '', mtype: (mat && mat.type) || '', tr: !!(mat && mat.transparent),
        blend: mat ? mat.blending : 'none', geo_y: [f2(bb.min.y), f2(bb.max.y)],
        geo_xz: [f2(bb.max.x - bb.min.x), f2(bb.max.z - bb.min.z)], gap: '' };
      try {
        if (o.isInstancedMesh) {
          const im = o.instanceMatrix.array, m = o.matrixWorld.elements, gaps = [];
          for (let i = 0; i < o.count; i++) {
            const j = i * 16, sy = Math.hypot(im[j + 1], im[j + 5], im[j + 9]);
            const lx = im[j + 12], ly = im[j + 13], lz = im[j + 14];
            const x = m[0] * lx + m[4] * ly + m[8] * lz + m[12];
            const y = m[1] * lx + m[5] * ly + m[9] * lz + m[13];
            const z = m[2] * lx + m[6] * ly + m[10] * lz + m[14];
            gaps.push(y + bb.min.y * sy - ter(x, z));
          }
          gaps.sort((a, c) => a - c);
          rec.gap = f2(gaps[0]) + '..' + f2(gaps[gaps.length - 1]);
        } else {
          const w = bb.clone().applyMatrix4(o.matrixWorld);
          const cx = (w.min.x + w.max.x) / 2, cz = (w.min.z + w.max.z) / 2;
          rec.gap = '' + f2(w.min.y - ter(cx, cz));
          rec.wy = [f2(w.min.y), f2(w.max.y)];
        }
      } catch (e) { rec.gap = 'ERR ' + String(e).slice(0, 60); }
      rows.push(rec);
    });
    return { n: rows.length, emptyGeo, broken: broken.slice(0, 12), rows };
  });
  await b.close();
  console.log('meshes:', out.n, 'skipped_empty_or_broken_geometry:', out.emptyGeo, JSON.stringify(out.broken));
  for (const r of out.rows) console.log(JSON.stringify(r));
})().catch((e) => { console.error(e); process.exit(1); });
