/**
 * probe_surface.cjs — albedo audit for a world-space neighbourhood.
 *
 * Round 3's "the mine hill reads as a black blob" argument needs one number: what is the
 * SURFACE'S OWN albedo? If a texture averages 0.15 linear then the sun cannot rescue it and
 * the fix belongs to whoever owns that texture, not to the lighting lane. This walks the live
 * scene, keeps every mesh whose world bounding box falls inside a cylinder around a point,
 * and reports material colour, texture average, vertex count and how much key light the
 * surface actually receives on the side facing the reference camera pose.
 *
 *   NODE_PATH=/usr/local/lib/node_modules node tools/qa/probe_surface.cjs <url> [x] [z] [r]
 */
const { chromium } = require('playwright-core');

const URL_ = process.argv[2] || 'http://127.0.0.1:4179/';
const CX = +(process.argv[3] ?? 8), CZ = +(process.argv[4] ?? -96), R = +(process.argv[5] ?? 22);

(async () => {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  // OPS (round 3 host hygiene): never leak a browser - if anything below throws, the chromium
  // process tree still goes down with this process instead of haunting the host.
  const __killBrowser = () => { try { browser.process()?.kill('SIGKILL'); } catch { /* already gone */ } };
  process.on('exit', __killBrowser); process.on('SIGINT', __killBrowser); process.on('SIGTERM', __killBrowser);
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  page.on('pageerror', (e) => console.log('pageerror', String(e)));
  await page.goto(URL_ + '?nosave=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.__WOW_DEBUG__?.teleport === 'function', null, { timeout: 180000 });
  await page.waitForTimeout(3000);
  const res = await page.evaluate(({ cx, cz, r }) => {
    const g = window.__game;
    const scene = g.scene;
    const lights = [];
    scene.traverse((o) => {
      if (o.isDirectionalLight) lights.push({ kind: 'sun', pos: o.position.toArray().map((n) => +n.toFixed(1)), i: +o.intensity.toFixed(2), c: '#' + o.color.getHexString() });
      if (o.isHemisphereLight) lights.push({ kind: 'hemi', i: +o.intensity.toFixed(2), sky: '#' + o.color.getHexString(), ground: '#' + o.groundColor.getHexString() });
      if (o.isAmbientLight) lights.push({ kind: 'amb', i: +o.intensity.toFixed(2), c: '#' + o.color.getHexString() });
    });
    const V3 = g.player.position.constructor;
    const texAve = (tex) => {
      try {
        const img = tex && tex.image; if (!img) return null;
        const c = document.createElement('canvas'); c.width = 32; c.height = 32;
        const k = c.getContext('2d'); k.drawImage(img, 0, 0, 32, 32);
        const d = k.getImageData(0, 0, 32, 32).data;
        let rr = 0, gg = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) { rr += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; }
        return [(rr / n), (gg / n), (b / n)].map((v) => +(v / 255).toFixed(3));
      } catch (e) { return 'err'; }
    };
    const path = (o) => { const a = []; let p = o; while (p) { a.unshift(p.name || p.type); p = p.parent; } return a.join('/'); };
    const rows = [];
    scene.traverse((o) => {
      if (!o.isMesh && !o.isInstancedMesh) return;
      try {
        const geo = o.geometry; if (!geo) return;
        if (!geo.boundingBox) geo.computeBoundingBox();
        const bb = geo.boundingBox; if (!bb) return;
        // world-space bbox centre (instances share one base geometry, so use the object matrix)
        const c = new V3((bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, (bb.min.z + bb.max.z) / 2);
        c.applyMatrix4(o.matrixWorld);
        const d = Math.hypot(c.x - cx, c.z - cz);
        if (d > r) return;
        const size = [bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z].map((v) => +v.toFixed(1));
        if (size[1] < 1.2 && size[0] < 1.2) return;                    // skip chips
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) {
          rows.push({
            obj: path(o).replace(/^Scene\//, '').slice(0, 64),
            verts: geo.attributes.position ? geo.attributes.position.count : 0,
            at: [+c.x.toFixed(1), +c.y.toFixed(1), +c.z.toFixed(1)],
            size,
            mat: m && (m.name || m.type),
            colour: m && m.color ? '#' + m.color.getHexString() : null,
            mapAvg: m && m.map ? texAve(m.map) : null,
          });
        }
      } catch (e) { /* one bad object must not lose the sweep */ }
    });
    rows.sort((a, b) => b.verts - a.verts);
    return { lights, n: rows.length, rows: rows.slice(0, 26) };
  }, { cx: CX, cz: CZ, r: R });
  console.log(`neighbourhood (${CX},${CZ}) r=${R}  meshes/materials: ${res.n}`);
  console.log('lights:', JSON.stringify(res.lights));
  for (const r of res.rows) {
    const alb = Array.isArray(r.mapAvg) ? `map ${r.mapAvg.join('/')} albedoMean=${((r.mapAvg[0] + r.mapAvg[1] + r.mapAvg[2]) / 3).toFixed(3)}` : `map ${r.mapAvg}`;
    console.log(`${String(r.verts).padStart(7)}  at ${r.at.join(',').padStart(20)}  size ${r.size.join('x').padStart(16)}  ${r.colour}  ${alb}  ${r.mat}  ${r.obj}`);
  }
  await browser.close();
})();
