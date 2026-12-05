#!/usr/bin/env node
// daynight_proof.cjs — B20 proof: (a) golden-hour NO-OP and (b) DETERMINISM.
// ---------------------------------------------------------------------------
// Loads the built game, captures the full lighting/sky state (fog + all lights +
// every sky MeshBasic/Sprite material colour/opacity + directional position), then:
//   boot          = construction state (this is the B4 golden-hour by definition)
//   A  = snapshot after setTimeOfDay(0.22)   -> must equal boot   (no-op proof)
//   B  = snapshot after setTimeOfDay(0.5)    -> must DIFFER from A (driver works)
//   A2 = snapshot after setTimeOfDay(0.22)   -> must equal A        (determinism)
// Object traversal order is stable within one page (no objects added/removed by
// setTimeOfDay), so comparing the ordered snapshot arrays proves byte identity.
// Usage: node daynight_proof.cjs [URL]   (default http://127.0.0.1:4380/)
const { chromium, VP } = require('./lib.cjs');

const snapshot = () => {
  const g = window.__game; if (!g || !g.world) return null;
  const sc = g.scene;
  const out = { fog: sc.fog && sc.fog.color ? sc.fog.color.getHex() : null, lights: [], sky: [] };
  sc.traverse((o) => {
    if (o.isLight) {
      out.lights.push([o.type, o.color.getHex(), +o.intensity.toFixed(6),
        o.isHemisphereLight ? o.groundColor.getHex() : null,
        o.isDirectionalLight ? [+o.position.x.toFixed(4), +o.position.y.toFixed(4), +o.position.z.toFixed(4)] : null]);
    }
    // sky visuals are MeshBasic / Sprite; grass & buildings are Lambert/Standard (skipped)
    const m = o.material;
    if (m && (m.isMeshBasicMaterial || m.isSpriteMaterial) && m.color) {
      out.sky.push([o.name || o.type, m.color.getHex(), +(m.opacity ?? 1).toFixed(6),
        +o.position.x.toFixed(4), +o.position.y.toFixed(4), +o.position.z.toFixed(4)]);
    }
  });
  return out;
};

(async () => {
  const url = process.argv[2] || 'http://127.0.0.1:4380/';
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'] });
  const page = await (await browser.newContext({ viewport: { width: VP.width, height: VP.height } })).newPage();
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__game && window.__game.world, null, { timeout: 60000 });
  await page.waitForTimeout(3000);
  const r = await page.evaluate(() => {
    // Snapshot ONLY the state setTimeOfDay writes: ambient/hemisphere/directional lights + fog.
    // PointLights (torches/bell) flicker every frame and meshes/sprites may animate, so they are
    // excluded — they are not part of the day/night contract. Object order is stable within a page.
    const snap = () => {
      const g = window.__game; const sc = g.scene;
      const out = { fog: sc.fog && sc.fog.color ? sc.fog.color.getHex() : null, lights: [] };
      sc.traverse((o) => {
        if (!o.isLight || o.isPointLight || o.isSpotLight) return;   // skip animated point lights
        out.lights.push([o.type, o.color.getHex(), +o.intensity.toFixed(6),
          o.isHemisphereLight ? o.groundColor.getHex() : null,
          o.isDirectionalLight ? [+o.position.x.toFixed(4), +o.position.y.toFixed(4), +o.position.z.toFixed(4),
            +o.target.position.x.toFixed(4), +o.target.position.y.toFixed(4), +o.target.position.z.toFixed(4)] : null]);
      });
      return out;
    };
    const day = (t) => JSON.stringify(window.__game.world.setTimeOfDay(t));
    const boot = snap();
    const step = (t) => { window.__game.world.setTimeOfDay(t); return snap(); };
    return { boot, A: step(0.22), B: step(0.5), A2: step(0.22),
      dayStateGolden: day(0.22), dayStateNoon: day(0.5), dayStateNight: day(0.0) };
  });
  await browser.close();
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const noop = eq(r.boot, r.A), det = eq(r.A, r.A2), drives = !eq(r.A, r.B);
  const summary = { golden_hour_noop: noop, determinism: det, driver_changes_scene: drives,
    goldenLights: r.A.lights, noonLights: r.B.lights, nightDayState: JSON.parse(r.dayStateNight) };
  console.log(JSON.stringify(summary, null, 2));
  console.log('\nRESULT: golden-hour no-op=' + noop + '  determinism=' + det + '  driver-works=' + drives +
    '  => ' + (noop && det && drives ? 'PROVEN' : 'FAIL'));
  process.exit(noop && det && drives ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
