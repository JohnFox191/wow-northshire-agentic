// draw_census.cjs — independent draw-call census at fixed poses, for before/after SHAs.
// ---------------------------------------------------------------------------
// WHY THIS EXISTS AS SEPARATE TOOLING
// The smoke wave's headline question is whether W1c's −168 world draws "converted
// into fps or just into a smaller census". Draw counts are the other half of that
// sentence, and they are CLOCK-INDEPENDENT — so unlike fps they may legally be
// measured on the host (container rule: only RATES are inadmissible at load ~100).
// window.__PERF_CENSUS__ (totalDraws/byTopLevel) only exists from 81d41e6 onward,
// so at ffd78fc and df5088e this probe reads three.js's own renderer.info after a
// FORCED render, which exists at every SHA and is what the census object wraps.
//
// It never reports a rate. Anything that looks like fps here is out of scope.
//
// Contract: node draw_census.cjs <URL> <OUT_DIR> [label] -> ONE JSON line + telemetry.json
// ---------------------------------------------------------------------------
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/tmp/opencode/qa-fleet-interim/census';
const LABEL = process.argv[4] || 'run';
fs.mkdirSync(OUT, { recursive: true });

const W = 1280, H = 720;
// Same framings the hero shots use, so a draw count can be attached to a picture.
const POSES = [
  { key: 'spawn_vista', at: null, aim: null },
  { key: 'abbey_plaza', at: [0, 22], aim: [0, -2], face: [0, -2] },
  { key: 'mine_road', at: [8, -70], aim: [8, -97], face: [8, -97] },
  { key: 'mine_yard', at: [8, -91], aim: [8, -97], face: [8, -97] },
  // The chamber itself: W1c's own commit message claims "mine 282->258", and the yard
  // viewpoint cannot see that (the chamber is behind the portal). Measuring inside is
  // the only way to say whether the flat pass reached the rendered frame there.
  { key: 'mine_chamber', at: [8, -125], aim: [6.5, -129.6], face: [6.5, -129.6] },
];

const HELPERS = () => {
  window.__cFrames = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { window.__cFrames++; cb(t); });
  // Force a render and read three.js's own counters. renderer.info autoResets per
  // render() call, so reading straight after MY call is the only correct order.
  window.__census = (reps) => {
    const g = window.__game;
    if (!g || !g.renderer || !g.scene || !g.camera) return { ok: false, error: 'no __game.renderer/scene/camera' };
    const info = g.renderer.info;
    const out = { ok: true, reps: 0, calls: [], tris: [], geo: [], tex: [] };
    for (let i = 0; i < (reps || 3); i++) {
      try {
        g.renderer.render(g.scene, g.camera);
        out.calls.push(info.render.calls);
        out.tris.push(info.render.triangles);
        out.geo.push(info.memory.geometries);
        out.tex.push(info.memory.textures);
        out.reps++;
      } catch (e) { out.error = String((e && e.message) || e); break; }
    }
    const med = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
    out.median_calls = med(out.calls); out.min_calls = Math.min.apply(null, out.calls); out.max_calls = Math.max.apply(null, out.calls);
    out.median_triangles = med(out.tris);
    out.tier = g.quality ? g.quality.tier : null;
    const cv = document.querySelector('#game');
    out.canvas_px = cv ? cv.width + 'x' + cv.height : null;
    out.effective_mpix = cv ? Math.round(cv.width * cv.height / 1e4) / 100 : null;
    // PERF-3 census object: present only from 81d41e6. Recorded as absent, never assumed.
    out.perf_census = (typeof window.__PERF_CENSUS__ === 'object' && window.__PERF_CENSUS__) ? window.__PERF_CENSUS__ : 'ABSENT at this SHA';
    try { out.shadow_map_enabled = !!g.renderer.shadowMap.enabled; out.shadow_type = String(g.renderer.shadowMap.type); } catch (e) { /* ignore */ }
    try { out.pixel_ratio = g.renderer.getPixelRatio(); } catch (e) { /* ignore */ }
    return out;
  };
};

const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle',
      '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(HELPERS);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto(URL_, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(2500);
  const phaseOf = () => page.evaluate(() => { try { return window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state ? window.__WOW_DEBUG__.state().phase : null; } catch (e) { return null; } }).catch(() => null);
  let phase = await phaseOf();
  for (let i = 0; i < 4 && phase !== 'play'; i++) {
    try { await page.locator('.boot-go').first().click({ timeout: 5000 }); } catch (e) { await page.mouse.click(640, 360); }
    await page.waitForTimeout(700); phase = await phaseOf();
  }
  const frames = async (n) => {
    const s = await page.evaluate(() => window.__cFrames || 0);
    const t = Date.now();
    for (;;) {
      await page.waitForTimeout(300);
      const f = await page.evaluate(() => window.__cFrames || 0);
      if (f - s >= n || Date.now() - t > 60000) return f - s;
    }
  };
  await frames(3);

  const save = await page.evaluate(() => {
    const d = window.__WOW_DEBUG__;
    if (!d || !d.save || typeof d.save.peek !== 'function') return { save_isolation: 'NOT-ENFORCEABLE' };
    let p = null; try { p = d.save.peek(); } catch (e) { /* ignore */ }
    return { save_isolation: p && p.ignored === true ? 'enforced' : 'violated', reads: p ? p.reads : null, ignored: p ? p.ignored : null };
  }).catch(() => ({ save_isolation: 'harvest-failed' }));

  const rows = [];
  for (const p of POSES) {
    if (p.at) {
      await page.evaluate((a) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.teleport(a[0], a[1], { face: a[2] ? [a[2][0], a[2][1]] : undefined }), [p.at[0], p.at[1], p.face]);
      await page.evaluate((a) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.aimAt(a[0], a[1]), p.aim);
      await frames(4);   // rule 1: counted frames, not a blind sleep
    }
    const c = await page.evaluate(() => window.__census(3)).catch((e) => ({ ok: false, error: String(e) }));
    const cam = await page.evaluate(() => {
      try { const s = window.__WOW_DEBUG__.state(); return { x: s.camera.x, y: s.camera.y, z: s.camera.z }; } catch (e) { return null; }
    }).catch(() => null);
    rows.push({ pose: p.key, at: p.at, camera: cam, ...c });
  }

  const out = {
    label: LABEL, url: URL_, phase, save_isolation: save,
    measured_on: 'host (counts only — this file never reports a rate, so the load-average rule does not apply)',
    poses: rows,
    world_total_calls: rows.length ? rows.map((r) => r.median_calls) : [],
    errors, duration_s: Math.round((Date.now() - t0) / 100) / 10,
  };
  fs.writeFileSync(path.join(OUT, `draw_census_${LABEL}.json`), JSON.stringify(out, null, 2));
  await browser.close();
  console.log(JSON.stringify(out));
  process.exit(rows.every((r) => r.ok) ? 0 : 1);
})().catch((e) => {
  console.log(JSON.stringify({ label: LABEL, ok: false, error: String((e && e.stack) || e) }));
  process.exit(1);
});
