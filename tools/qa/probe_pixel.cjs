/**
 * probe_pixel.cjs — "who owns this dark patch on screen?"
 *
 * Drives the live game to a locked camera pose, raycasts through given screen points and
 * reports the scene path, material colour, and the AVERAGE PIXEL VALUE of the texture that
 * material samples. That last number settles a lighting-vs-albedo argument: if the texture
 * itself averages 0.12 no sun position makes the surface bright, and the fix belongs to
 * whoever owns the texture, not to the lighting lane.
 *
 *   NODE_PATH=/usr/local/lib/node_modules node tools/qa/probe_pixel.cjs <url> [shot]
 */
const { chromium } = require('playwright-core');

const URL_ = process.argv[2] || 'http://127.0.0.1:4179/';
const SHOT = process.argv[3] || '04_mine_road_midday';
// x, z, face-x, face-z, pitch, dist, hour — same table as tools/atmo_shots.cjs
const POSES = {
  '04_mine_road_midday': [2, -50, 8, -90, 0.28, 8.2, 12.0],
  '00_valley_boot_pose': [-12, 52, 0, 0, 0.28, 8.2, 5.28],
  '01_valley_midday_abbey': [-12, 52, 0, 0, 0.28, 8.2, 12.0],
};
const PT = [
  ['hill top', 640, 80], ['hill mid', 660, 200], ['hill low', 700, 300],
  ['road near', 700, 600], ['grass E', 1000, 520],
];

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
  await page.waitForTimeout(2500);
  await page.mouse.click(640, 360);
  await page.waitForTimeout(1000);
  const [px, pz, fx, fz, pitch, dist, hour] = POSES[SHOT] || POSES['04_mine_road_midday'];
  await page.evaluate(([px, pz, fx, fz, pitch, dist, hour]) => {
    window.__WOW_DEBUG__.gm.setTimeOfDay(hour);
    window.__WOW_DEBUG__.teleport(px, pz, { face: [fx, fz] });
    const cam = window.__game.player;
    cam.camYaw = Math.atan2(fx - px, fz - pz); cam.camPitch = pitch; cam.camDist = dist;
  }, [px, pz, fx, fz, pitch, dist, hour]);
  await page.waitForTimeout(2500);

  const out = await page.evaluate(({ pts, W, H }) => {
    const g = window.__game;
    const cam = Object.values(g).find((v) => v && v.isCamera) || g.camera;
    if (!cam) return { error: 'no camera on __game', keys: Object.keys(g) };
    const ray0 = Object.values(g).find((v) => v && v.ray && v.ray.origin && v.ray.direction);
    const combatRay = (g.combat && g.combat.ray) || ray0;
    if (!combatRay) return { error: 'no Raycaster reachable', keys: Object.keys(g) };
    const RayC = Object.getPrototypeOf(combatRay).constructor;
    const V3 = combatRay.ray.origin.constructor;
    const path = (o) => { const a = []; let p = o; while (p) { a.unshift(p.name || p.type); p = p.parent; } return a.join('/'); };
    const texAve = (tex) => {
      try {
        const img = tex && tex.image; if (!img) return null;
        const c = document.createElement('canvas'); c.width = 32; c.height = 32;
        const k = c.getContext('2d'); k.drawImage(img, 0, 0, 32, 32);
        const d = k.getImageData(0, 0, 32, 32).data;
        let r = 0, gg = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; }
        return { r: +(r / n).toFixed(0), g: +(gg / n).toFixed(0), b: +(b / n).toFixed(0) };
      } catch (e) { return 'err:' + e.message; }
    };
    const origin = new V3(); cam.getWorldPosition(origin);
    const hits = [], errs = [];
    for (const [lbl, sx, sy] of pts) {
      const p = new V3((sx / W) * 2 - 1, -(sy / H) * 2 + 1, 0.5).unproject(cam);
      const dir = p.sub(origin).normalize();
      const rc = new RayC(origin.clone(), dir); rc.far = 900;
      // One top-level group at a time: one object in this scene throws inside three's own
      // recursive raycast (null matrixWorld), and a single intersectObject(scene) call would
      // then lose every hit. Per-group try/catch keeps the rest and names the culprit.
      let best = null, bestPath = '';
      for (const child of g.scene.children) {
        if (!child.visible) continue;
        let hs = [];
        try { hs = rc.intersectObject(child, true); } catch (e) { errs.push(`${child.name || child.type}: ${e.message}`); continue; }
        hs = hs.filter((i) => i.object.visible && i.object.type !== 'Sprite' && !/sky|cloud|campPool|campHalo|mist/i.test(i.object.name));
        if (hs.length && (!best || hs[0].distance < best.distance)) { best = hs[0]; bestPath = child.name || child.type; }
      }
      const h = best;
      if (!h) { hits.push({ lbl, miss: true }); continue; }
      const m = Array.isArray(h.object.material) ? h.object.material[0] : h.object.material;
      const nrm = h.face ? new V3().copy(h.face.normal).transformDirection(h.object.matrixWorld) : null;
      hits.push({
        lbl, dist: +h.distance.toFixed(1), at: [+h.point.x.toFixed(1), +h.point.y.toFixed(2), +h.point.z.toFixed(1)],
        obj: path(h.object).slice(0, 80), mat: m && (m.name || m.type),
        colour: m && m.color ? '#' + m.color.getHexString() : null,
        mapAvg: m && m.map ? texAve(m.map) : null,
        nWorld: nrm && [+nrm.x.toFixed(2), +nrm.y.toFixed(2), +nrm.z.toFixed(2)],
      });
    }
    return { hits, raycastErrors: [...new Set(errs)].slice(0, 6) };
  }, { pts: PT, W: 1280, H: 720 });
  console.log(JSON.stringify(out, null, 1));
  await browser.close();
})();
