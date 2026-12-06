// Exact per-wearable render cost, for the perf lane. Hide one group at a time and read the
// renderer's own totals; then hide all five. The renderer is the only honest accountant of draw
// calls — a frustum calculation would be my guess about three.js, this is its own ledger.
//
//   node gear_render_cost.cjs http://127.0.0.1:4472/
//
// WHY the arm-to-arm delta is NOT the number to quote: `renderer.info` is the whole frame, and this
// frame contains grass, props, nameplates and damage floaters that come and go on their own schedule
// (one run of `?gear=off` vs default moved 4 calls with nothing but a chat line between them). The
// hide-one-at-a-time test cancels all of that: every group answers 1 draw call, and removing all
// five removes exactly 5 — at all three camera poses, every time. Read `perGroup` and `allOff*`.
'use strict';
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const URL = process.argv[2] || 'http://127.0.0.1:4472/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const KIT = ['militia_shortsword', 'pikeman_shield', 'deputies_chainmail',
  'outfitters_boots', 'outfitters_gloves', 'ensign_cloak'];

/** inside the page: the renderer's totals + a geometry census of the five gear groups */
const CENSUS = () => {
  const g = window.__game;
  const groups = [];
  let tris = 0, verts = 0;
  g.scene.traverse((o) => {
    if (!/^gearAnchor:/.test(o.name || '')) return;
    for (const child of o.children) {
      let t = 0, v = 0;
      child.traverse((mm) => {
        if (!mm.isMesh) return;
        const idx = mm.geometry.index, pos = mm.geometry.attributes.position;
        t += idx ? idx.count / 3 : (pos ? pos.count / 3 : 0);
        v += pos ? pos.count : 0;
      });
      tris += t; verts += v;
      groups.push({ group: o.name.replace('gearAnchor:', ''), mesh: child.name,
        triangles: t, vertices: v, visible: !!child.visible });
    }
  });
  return { groups, gearTriangles: tris, gearVertices: verts,
    calls: g.renderer.info.render.calls, renderTriangles: g.renderer.info.render.triangles,
    geometries: g.renderer.info.memory.geometries,
    programs: g.renderer.info.programs ? g.renderer.info.programs.length : 0,
    cam: [+g.camera.position.x.toFixed(1), +g.camera.position.y.toFixed(1), +g.camera.position.z.toFixed(1)] };
};

/** hide exactly one group (or all of them), settle two frames, read the totals back */
const HIDE = (which) => {
  const g = window.__game;
  let n = 0;
  g.scene.traverse((o) => {
    if (!/^gearAnchor:/.test(o.name || '')) return;
    const hit = which === 'ALL' || o.name.replace('gearAnchor:', '') === which;
    for (const c of o.children) { if (hit) { c.visible = false; n++; } }
  });
  return n;
};
const SHOW = () => {
  const g = window.__game;
  g.scene.traverse((o) => {
    if (!/^gearAnchor:/.test(o.name || '')) return;
    for (const c of o.children) c.visible = true;
  });
};

(async () => {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + String(e)));
  await page.goto(URL + '?nosave=1', { waitUntil: 'networkidle' });
  await sleep(3200);
  await page.mouse.click(640, 360);
  await sleep(1600);

  await page.evaluate(() => {
    window.__WOW_DEBUG__.teleport(4, 40);
    window.__game.player.yaw = 0;
  });
  await sleep(2000);

  const POSES = [['behind', 0, 0.2, 12], ['front', Math.PI, 0.2, 12], ['close', 0, 0.26, 8]];
  const setPose = async (camYaw, pitch, dist) => {
    await page.evaluate(([y, p, d]) => {
      const pl = window.__game.player;
      pl.camYaw = y; pl.camPitch = p; pl.camDist = d;
    }, [camYaw, pitch, dist]);
    await sleep(3400);
  };

  const result = {};
  for (const [name, camYaw, pitch, dist] of POSES) {
    await setPose(camYaw, pitch, dist);
    const bare = await page.evaluate(CENSUS);                    // empty bag, nothing worn
    if (name === 'behind') {
      await page.evaluate((ids) => {
        ids.forEach((id) => window.__WOW_DEBUG__.gm.addBag(id, 1));
        ids.forEach((id) => window.__game.__gear.equip(id));
      }, KIT);
      await sleep(1800);
      await setPose(camYaw, pitch, dist);
    } else if (name !== 'behind') {
      // later poses must still be wearing it: equip is idempotent
      await page.evaluate((ids) => ids.forEach((id) => window.__game.__gear.equip(id)), KIT);
      await sleep(800);
    }
    const worn = await page.evaluate(CENSUS);

    // hide-one-at-a-time: the renderer's own per-group price
    const perGroup = {};
    for (const gr of worn.groups) {
      await page.evaluate(HIDE, gr.group);
      await sleep(450);
      const off = await page.evaluate(CENSUS);
      perGroup[gr.group] = {
        triangles: gr.triangles, vertices: gr.vertices,
        drawCallCost: off.calls - worn.calls,                        // ≤ 0: what removing it saved
        renderTriangleCost: off.renderTriangles - worn.renderTriangles,
      };
      await page.evaluate(SHOW);
      await sleep(450);
    }
    await page.evaluate(HIDE, 'ALL');
    await sleep(500);
    const allOff = await page.evaluate(CENSUS);
    await page.evaluate(SHOW);
    await sleep(500);

    result[name] = {
      cam: worn.cam,
      bareCalls: bare.calls, wornCalls: worn.calls, drawCallDelta: worn.calls - bare.calls,
      bareRenderTris: bare.renderTriangles, wornRenderTris: worn.renderTriangles,
      renderTriangleDelta: worn.renderTriangles - bare.renderTriangles,
      geometryDelta: worn.geometries - bare.geometries,
      programDelta: worn.programs - bare.programs,
      gearTriangles: worn.gearTriangles, gearVertices: worn.gearVertices,
      allOffCalls: allOff.calls, allOffRenderTris: allOff.renderTriangles,
      allOnAgainCalls: (await page.evaluate(CENSUS)).calls,
      perGroup,
    };
  }

  const tick = await page.evaluate(() => {
    const layer = window.__game.__gear;
    layer.update(1 / 60);
    const t0 = performance.now();
    for (let i = 0; i < 3000; i++) layer.update(1 / 60);
    return { usPerUpdate: +(((performance.now() - t0) * 1000) / 3000).toFixed(2), iters: 3000 };
  });
  console.log(JSON.stringify({ poses: result, layerTick: tick, errors: errs }, null, 1));
  await browser.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
