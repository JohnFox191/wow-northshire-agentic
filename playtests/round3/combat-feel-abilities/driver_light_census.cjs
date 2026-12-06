// Light census + burst cost for the LevelUpFx phantom light, at the fleet's Abbey plaza pose
// (teleport 0,22 / aim 0,-2, the same coords tools/daytona/scenarios/abbey_plaza.cjs uses).
// Counts lights the way three.js does — VISIBLE, not present — and prices the burst: the frame
// time and shader-program count around a real `levelup` bus event.
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const url = process.argv[2];
const TAG = process.argv[3] || 'run';

(async () => {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(url + '?nosave=1&tier=full', { waitUntil: 'networkidle' });
    await page.waitForTimeout(3000);
    await page.mouse.click(640, 360);
    await page.waitForTimeout(1200);
    await page.evaluate(() => { const d = window.__WOW_DEBUG__; d.teleport(0, 22); d.aimAt(0, -2); });
    // settle predicate covers camYaw too (fleet rule 18)
    await page.waitForFunction(() => {
      const g = window.__game, p = g.player;
      const k = window.__ls || { x: p.position.x, z: p.position.z, y: g.camera.position.y, yaw: p.camYaw };
      const still = Math.abs(k.x - p.position.x) < 0.002 && Math.abs(k.z - p.position.z) < 0.002
        && Math.abs(k.y - g.camera.position.y) < 0.005 && Math.abs((k.yaw ?? 0) - (p.camYaw ?? 0)) < 0.0005;
      window.__ls = { x: p.position.x, z: p.position.z, y: g.camera.position.y, yaw: p.camYaw };
      return still;
    }, undefined, { timeout: 60000, polling: 200 }).catch(() => null);

    const census = await page.evaluate(() => {
      const g = window.__game;
      const chainVisible = (o) => { let n = o; while (n) { if (!n.visible) return false; n = n.parent; } return true; };
      const all = [], vis = [];
      g.scene.traverse((o) => {
        if (!o.isLight) return;
        const rec = { name: o.name || o.type, type: o.type, intensity: +o.intensity.toFixed(2),
          selfVisible: !!o.visible, counted: chainVisible(o) };
        all.push(rec);
        if (chainVisible(o)) vis.push(rec);
      });
      const phantom = all.find((r) => r.name === 'vfx.levelup.light') || null;
      const gold = vis.filter((r) => r.name === 'vfx.levelup.light').length;
      return {
        build: window.__northshire.build, tier: g.quality.tier, lowFx: g.quality.lowFx,
        lights_total: all.length, lights_counted: vis.length, gold_phantom_counted_at_rest: gold,
        phantom, byType: vis.reduce((a, r) => (a[r.type] = (a[r.type] || 0) + 1, a), {}),
        draws: g.renderer.info.render.calls, programs: g.renderer.info.programs.length,
      };
    });

    // Trigger a real level-up and price the burst over the next ~1.2 s of frames.
    const burst = await page.evaluate(() => new Promise((res) => {
      const g = window.__game;
      const chainVisible = (o) => { let n = o; while (n) { if (!n.visible) return false; n = n.parent; } return true; };
      const light = g.scene.getObjectByName('vfx.levelup.light');
      const dts = [], progs = [], draws = [], counts = [];
      let last = performance.now();
      const t0 = performance.now();
      let peak = 0, goldSeen = 0;
      g.bus.emit('levelup', { level: 2 });
      const tick = () => {
        const now = performance.now();
        const dt = now - last; last = now;
        dts.push(+dt.toFixed(1));
        peak = Math.max(peak, dt);
        const counted = (() => { let n = 0; g.scene.traverse((o) => { if (o.isLight && chainVisible(o)) n++; }); return n; })();
        counts.push(counted);
        goldSeen = Math.max(goldSeen, light && chainVisible(light) ? 1 : 0);
        progs.push(g.renderer.info.programs.length);
        draws.push(g.renderer.info.render.calls);
        if (now - t0 < 1200) requestAnimationFrame(tick);
        else res({
          frames: dts.length, worstFrameMs: +peak.toFixed(1), medianFrameMs: dts.slice().sort((a, b) => a - b)[Math.floor(dts.length / 2)],
          firstFramesMs: dts.slice(0, 6), goldVisibleDuringBurst: goldSeen,
          lightsCountedDuringBurstMax: Math.max(...counts),
          programsBefore: progs[0], programsAfter: progs[progs.length - 1], programsMax: Math.max(...progs),
          phantomIntensityPeak: (() => { const l = g.scene.getObjectByName('vfx.levelup.light'); return l ? +l.intensity.toFixed(2) : null; })(),
        });
      };
      requestAnimationFrame(tick);
    }));

    // Wait on STATE, not on the wall clock. The loop clamps the sim step (`dt = Math.min(0.1, raw)`,
    // src/core/Game.ts:198), so a 2.3 s effect needs ~23 FRAMES — and this box draws one frame every
    // 1-3.6 s under SwiftShader, so 2.3 seconds of game time is dozens of seconds of wall time. The
    // first version of this row sampled the instant the burst promise resolved (t ~ 1.2 s wall,
    // mid-pulse) and printed gold_phantom_counted_settled: 1 / intensity 16.76; the second version
    // waited a fixed 2.8 s and still caught the pulse at intensity 3.22, decaying but alive. Both are
    // the same mistake, and it is the one this fleet has already paid for once: a settle is a PREDICATE
    // on state, never a timeout. If the predicate is not met inside the budget the row says so instead
    // of asserting a settled scene it never observed.
    const READ = () => {
      const g = window.__game;
      const chainVisible = (o) => { let n = o; while (n) { if (!n.visible) return false; n = n.parent; } return true; };
      let vis = 0; g.scene.traverse((o) => { if (o.isLight && chainVisible(o)) vis++; });
      const phantom = g.scene.getObjectByName('vfx.levelup.light');
      return { lights_counted: vis, gold_phantom_counted: phantom && chainVisible(phantom) ? 1 : 0,
        phantomSelfVisible: phantom ? !!phantom.visible : null, phantomIntensity: phantom ? +phantom.intensity.toFixed(2) : null,
        draws: g.renderer.info.render.calls, programs: g.renderer.info.programs.length };
    };
    const during = await page.evaluate(READ);            // ~1.2 s wall in: still inside the effect
    const t0 = Date.now();
    let predicateMet = true;
    try {
      await page.waitForFunction(() => {
        const g = window.__game;
        const l = g && g.scene && g.scene.getObjectByName('vfx.levelup.light');
        return !!l && l.visible === false;
      }, undefined, { timeout: 90000, polling: 500 });
    } catch (e) { predicateMet = false; }
    const settleWallMs = Date.now() - t0;
    const after = await page.evaluate(READ);             // settled, or the honest failure to settle

    console.log(JSON.stringify({ tag: TAG, url, census, burst, during,
      after: Object.assign({ settledByPredicate: predicateMet, settleWallMs }, after), errors }, null, 1));
  } finally { await browser.close(); }
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
