"use strict";
/*
 * probe_scene.cjs — ONE probe that answers three questions I got wrong by guessing:
 *   1. where is the welcome board (found by GEOMETRY SIZE, since the mesh carries no name),
 *   2. where is the water, so a B8 pose can be proved to contain some,
 *   3. what element actually hosts nameplates at runtime (#nameplates is in index.html, yet a
 *      row reported it missing — either that report is wrong or something rebuilds the UI root).
 * Nothing is decided here. These numbers are inputs to the row poses, so a pose is derived from
 * the scene rather than guessed at, which is the mistake behind both B2 and B8.
 *
 *   node tools/qa/probe_scene.cjs http://127.0.0.1:4173/
 */
const { chromium } = require('playwright-core');

(async () => {
  const b = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const err = [];
  page.on('pageerror', (e) => err.push(String(e)));
  await page.goto(process.argv[2] + '?nosave=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.ready(), null, { timeout: 120000 }).catch(() => {});
  for (let i = 0; i < 45; i++) await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r()))).catch(() => {});

  const out = await page.evaluate(() => {
    const g = window.__WOW_DEBUG__.game || window.__game;
    const found = { sign_candidates: [], water: [], ui_children: [], systems: [] };
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      let bb = null;
      try { o.geometry.computeBoundingBox(); bb = o.geometry.boundingBox; } catch (e) {}
      if (bb) {
        const v = bb.max.clone().sub(bb.min);
        // Abbey.ts:303 makes the board a 3.6 x 1.5 x 0.12 box. Size is a better key than a name
        // that the builder never sets.
        if (Math.abs(v.x - 3.6) < 0.35 && Math.abs(v.y - 1.5) < 0.35 && v.z < 0.4) {
          const w = o.getWorldPosition(o.position.clone());
          found.sign_candidates.push({
            name: o.name || '(unnamed)', mat: (o.material && o.material.name) || null,
            has_map: !!(o.material && o.material.map),
            size: [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)],
            world: [+w.x.toFixed(2), +w.y.toFixed(2), +w.z.toFixed(2)], visible: o.visible,
          });
        }
      }
      const n = ((o.name || '') + ' ' + ((o.material && o.material.name) || '')).toLowerCase();
      if (/riverwater|\bwater\b|river/.test(n)) {
        let c = null;
        try {
          o.geometry.computeBoundingBox();
          const bb2 = o.geometry.boundingBox;
          const ctr = bb2.getCenter(o.position.clone());
          const w = o.localToWorld(ctr);
          c = [+w.x.toFixed(1), +w.y.toFixed(1), +w.z.toFixed(1)];
        } catch (e) { c = 'unavailable: ' + String(e).slice(0, 40); }
        found.water.push({ name: o.name || '(unnamed)', center: c, verts: ((o.geometry.attributes || {}).position || {}).count || 0 });
      }
    });
    const uir = document.querySelector('#ui-root');
    if (uir) for (const ch of uir.children) found.ui_children.push({ tag: ch.tagName, id: ch.id || '(none)', cls: String(ch.className || '').slice(0, 28), kids: ch.children.length });
    found.nameplates_by_id = !!document.querySelector('#nameplates');
    const sys = g.systems || [];
    for (const s of sys) found.systems.push(s && s.name);
    const np = sys.find((s) => s && s.name === 'nameplates');
    found.np_host_report = np && np.npHost
      ? { id: np.npHost.id || '(none)', cls: String(np.npHost.className || ''), is_the_by_id_element: np.npHost === document.querySelector('#nameplates') }
      : 'npHost not readable on the system object';
    found.loot_window_at_boot = !!document.querySelector('#loot-window');
    return found;
  }).catch((e) => ({ error: String(e) }));

  console.log(JSON.stringify({ out, errors: err.slice(0, 3) }, null, 1));
  await b.close();
})();
