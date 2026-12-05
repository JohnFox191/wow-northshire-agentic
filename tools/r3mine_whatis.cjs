#!/usr/bin/env node
/**
 * r3mine_whatis.cjs — names every mesh inside the mine's footprint that is thin horizontally and
 * tall (the candidate for the bright cyan strip seen in the drift), so a visual defect gets an
 * object name and a material instead of a guess.
 *   node tools/r3mine_whatis.cjs --url http://127.0.0.1:4315/
 */
const args = {};
for (let i = 2; i < process.argv.length; i++) { const a = process.argv[i]; if (a.startsWith('--')) { const k = a.slice(2); args[k] = process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[++i] : true; } }
const URL0 = args.url || 'http://127.0.0.1:4315/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const { launchBrowser } = require('./lib/browser.cjs');
  const { browser, page } = await launchBrowser({ outDir: '/tmp/opencode/whatis', log: () => {} });
  await page.goto(URL0, { waitUntil: 'load' });
  await page.waitForSelector('.boot-go', { timeout: 40000 });
  const b = await page.$('.boot-go'); if (b) await b.click();
  await page.waitForFunction(() => window.__game && window.__game.world, null, { timeout: 30000 });
  await sleep(2500);
  const out = await page.evaluate(() => {
    const g = window.__game, hits = [];
    g.scene.updateMatrixWorld(true);
    const v = g.camera.position.constructor;   // reuse THREE's Vector3 class
    g.scene.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      const bb = o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox);
      if (!bb) return;
      const sx = (bb.max.x - bb.min.x) * (o.scale.x || 1), sy = (bb.max.y - bb.min.y) * (o.scale.y || 1), sz = (bb.max.z - bb.min.z) * (o.scale.z || 1);
      const m = o.matrixWorld.elements, x = m[12], y = m[13], z = m[14];
      const mmP = o.material || {};
      const cP = mmP.color ? [mmP.color.r, mmP.color.g, mmP.color.b] : null;
      const blueP = cP && cP[2] > cP[0] + 0.06;
      // merged mine meshes sit at the group origin, so a region filter hides them; for the
      // blue-dominant/transparent candidates (the strip) scan the whole scene instead
      if (!(blueP || mmP.transparent || mmP.alphaTest) && !(x > -2 && x < 20 && z > -140 && z < -80)) return;
      if (!(x > -60 && x < 60 && z > -160 && z < 60)) return;
      const mm0 = o.material || {};
      const c0 = mm0.color ? [mm0.color.r, mm0.color.g, mm0.color.b] : null;
      // the strip in the drift reads light BLUE: keep anything whose material is blue-dominant,
      // or that is thin-and-tall, or that is transparent (quads/shafts), inside the footprint
      const bluish = c0 && c0[2] > c0[0] + 0.08 && c0[2] > 0.45;
      const thin = (Math.max(sx, sz) < 0.7 && sy > 1.6) || bluish || !!mm0.transparent || !!mm0.alphaTest || (mm0.emissive && mm0.emissive.b > 0.3);
      if (!thin) return;
      if (!(sx > 0.02 && sy > 0.02 && sz > 0.02)) return;
      const mm = o.material || {};
      const c = mm.color ? [mm.color.r, mm.color.g, mm.color.b].map((n) => +n.toFixed(2)) : null;
      hits.push({ name: o.name || '(anon)', parent: (o.parent && o.parent.name) || '', at: [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)],
        size: [+sx.toFixed(2), +sy.toFixed(2), +sz.toFixed(2)], color: c, transparent: !!mm.transparent, opacity: mm.opacity,
        blending: mm.blending === undefined ? null : mm.blending, emissive: mm.emissive ? [mm.emissive.r, mm.emissive.g, mm.emissive.b].map((n) => +n.toFixed(2)) : null });
    });
    return { camPos: [g.camera.position.x, g.camera.position.y, g.camera.position.z].map((n) => +n.toFixed(1)), hits };
  });
  const dom = await page.evaluate(() => {
    const hits = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (!(r.height > 120 && r.width > 2 && r.width < 40)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) continue;
      hits.push({ tag: el.tagName, cls: (el.className || '').toString().slice(0, 60), id: el.id || '',
        rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
        bg: cs.backgroundColor, bgImage: cs.backgroundImage.slice(0, 60), opacity: cs.opacity, zIndex: cs.zIndex });
    }
    return hits;
  });
  console.log(JSON.stringify({ meshes: out.hits, dom }, null, 1));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
