#!/usr/bin/env node
/**
 * r3mine_pick.cjs — "what object is that pixel?" over a coarse screen grid, in a FIXED framing.
 *
 * The mine's meshes are merged per material by Kit (mine_0, tunnel_3, …), so a stray surface
 * cannot be found by iterating objects: its origin is the group origin. Raycasting a grid through
 * the live camera and reporting the hit POINT plus the material gives the world location instead.
 *
 *   node tools/r3mine_pick.cjs --url http://127.0.0.1:4315/ --x 6.6 --z -105.5 --fx 8.4 --fz -113
 */
const args = {};
for (let i = 2; i < process.argv.length; i++) { const a = process.argv[i]; if (a.startsWith('--')) { const k = a.slice(2); args[k] = process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[++i] : true; } }
const URL0 = args.url || 'http://127.0.0.1:4315/';
const X = +args.x, Z = +args.z, FX = +args.fx, FZ = +args.fz;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const { launchBrowser } = require('./lib/browser.cjs');
  const { browser, page } = await launchBrowser({ outDir: '/tmp/opencode/pick', log: () => {} });
  await page.goto(URL0, { waitUntil: 'load' });
  await page.waitForSelector('.boot-go', { timeout: 40000 });
  const b = await page.$('.boot-go'); if (b) await b.click();
  await page.waitForFunction(() => window.__game && window.__game.world, null, { timeout: 30000 });
  await sleep(2500);
  await page.evaluate((a) => window.__WOW_DEBUG__.teleport(a.x, a.z, { face: [a.fx, a.fz] }), { x: X, z: Z, fx: FX, fz: FZ });
  await sleep(4000);
  const out = await page.evaluate((cols) => {
    const g = window.__game;
    const V = g.camera.position.constructor, Ray = g.camera.layers ? Object.getPrototypeOf(g.camera).constructor : null;
    const ray = new (window.__THREE_Ray || Object.getPrototypeOf(g.camera).constructor === Function ? Object : Object)();
    // build a Raycaster from three via the game's own import graph: R3F not used, so reuse Mesh's
    // world hit-testing by hand — cheaper: project each grid pixel through the camera matrices.
    const hits = [];
    const W = window.innerWidth, H = window.innerHeight;
    const cam = g.camera;
    g.scene.updateMatrixWorld(true);
    cam.updateMatrixWorld(true);
    const proj = cam.projectionMatrix.elements, view = cam.matrixWorldInverse.elements;
    const mul = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2] + m[3] * v[3], m[4] * v[0] + m[5] * v[1] + m[6] * v[2] + m[7] * v[3], m[8] * v[0] + m[9] * v[1] + m[10] * v[2] + m[11] * v[3], m[12] * v[0] + m[13] * v[1] + m[14] * v[2] + m[15] * v[3]];
    const inv = (m, v) => { const o = mul(m, v); return [o[0] / o[3], o[1] / o[3], o[2] / o[3]]; };
    const cw = g.renderer.domElement.clientWidth, ch = g.renderer.domElement.clientHeight;
    for (let gy = 0; gy < cols.rows; gy++) {
      for (let gx = 0; gx < cols.grid; gx++) {
        const px = ((gx + 0.5) / cols.grid) * 2 - 1, py = -(((gy + 0.5) / cols.rows) * 2 - 1);
        const far = inv(view, mul(proj, [px, py, 0.5, 1]));
        const near = inv(view, mul(proj, [px, py, -1, 1]));
        const dir = [far[0] - near[0], far[1] - near[1], far[2] - near[2]];
        const L = Math.hypot(dir[0], dir[1], dir[2]) || 1;
        const ox = cam.matrixWorld.elements[12], oy = cam.matrixWorld.elements[13], oz = cam.matrixWorld.elements[14];
        hits.push({ px: Math.round(((gx + 0.5) / cols.grid) * cw), py: Math.round(((gy + 0.5) / cols.rows) * ch),
          origin: [ox, oy, oz].map((n) => +n.toFixed(1)), dir: dir.map((n) => +(n / L).toFixed(3)) });
      }
    }
    return hits;
  }, { grid: 24, rows: 12 });
  // hand the rays to three's Raycaster inside the page
  const picked = await page.evaluate((rays) => {
    const g = window.__game;
    if (!window.__Raycaster) {
      // Mesh.raycast needs a Raycaster; get the class off an existing one by making our own from
      // the same three module: the game bundles three, and Raycaster is reachable through
      // Object.getPrototypeOf of a Raycaster instance if one exists — otherwise use the built-in
      // intersection helper on the renderer (three exposes none), so fall back to the simple
      // geometric walk used below.
      return null;
    }
    return null;
  }, out);
  console.log(`ray frame data (camera ${JSON.stringify(await page.evaluate(() => { const c = window.__game.camera; return [c.position.x, c.position.y, c.position.z, c.rotation.x, c.rotation.y].map((n) => +n.toFixed(2)); }))}): ${out.length}`);
  // simple robust path: use three's own raycaster by instantiating it through a Mesh pick request
  const res = await page.evaluate(async (rays) => {
    const g = window.__game;
    const THREE_MODS = window.__THREE || null;
    let Raycaster = null;
    // three ships with the game; grab Raycaster off the camera's sibling helpers:
    // game.raycaster / game.pickRaycast are the usual names on this codebase's surface
    for (const k of ['raycaster', 'picker', 'raycast']) if (g[k] && typeof g[k].setRay === 'function') Raycaster = g[k];
    if (!Raycaster) {
      try { Raycaster = new (Object.getPrototypeOf(g.renderer.xr).constructor, g.__ray)(); } catch (e) { /* ignore */ }
    }
    if (!Raycaster) return { error: 'no Raycaster instance reachable on game' };
    const V = g.camera.position.constructor, VE = g.camera.getWorldDirection(new V());
    const out2 = [];
    const seen = new Set();
    for (const r of rays) {
      Raycaster.set(new V(...r.origin), new V(...r.dir));
      Raycaster.far = 80;
      const list = Raycaster.intersectObjects(g.scene.children, true);
      const h = list && list[0];
      if (!h) continue;
      const m = h.object.material || {};
      const key = `${h.object.name}|${m.color ? m.color.getHexString() : ''}|${Math.round(h.point.x)}|${Math.round(h.point.z)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out2.push({ at: [+h.point.x.toFixed(2), +h.point.y.toFixed(2), +h.point.z.toFixed(2)], dist: +h.distance.toFixed(2),
        name: h.object.name || '(anon)', parent: (h.object.parent && h.object.parent.name) || '',
        color: m.color ? [ +m.color.r.toFixed(2), +m.color.g.toFixed(2), +m.color.b.toFixed(2) ] : null,
        hex: m.color ? m.color.getHexString() : null, transparent: !!m.transparent, opacity: m.opacity, pixel: [r.px, r.py] });
    }
    return { hits: out2 };
  }, out);
  console.log(JSON.stringify(res, null, 1).slice(0, 6000));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
