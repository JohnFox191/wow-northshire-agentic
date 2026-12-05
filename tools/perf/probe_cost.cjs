#!/usr/bin/env node
// probe_cost.cjs — attribute the ~215 ms FIXED per-frame cost the Daytona FLEET
// measured. It answers the one question that decides the whole fix:
//   is the fixed cost SwiftShader RENDERING (raster/vertex), or JS (systems/DOM),
//   and which scene contents own it?
//
// Method (a genuine A/B, not a guess): in one live page, sample fps over the same
// window under a sequence of toggles, each isolating one cost bucket:
//   asis      : the game as running (baseline)
//   norender  : renderer.render() replaced by a no-op → everything EXCEPT the GPU
//               draw. The delta asis→norender = the renderer's share.
//   nodressing: the dressing group hidden → the foliage/props raster share
//   nograss   : grass InstancedMesh hidden → grass-card raster share specifically
//   noterrain : terrain mesh hidden → ground fill share
//   nosky     : sky + clouds hidden → sky/vege skyshare
//   norender_nodressing: render off AND dressing off → residual JS/systems/DOM floor
//
// Same SwiftShader flags + UNCLAMPED rAF delta measurement as the fleet bench.
// Usage: node probe_cost.cjs [URL] [OUT] ; env PROBE_SCENE, PROBE_SECONDS
const path = require('path');
const fs = require('fs');
const { launch, SCENE_BY_NAME, VP } = require('./lib.cjs');

const URL_ = process.argv[2] || 'http://127.0.0.1:4380/';
const OUT = process.argv[3] || '/tmp/opencode/perf-render/probe';
fs.mkdirSync(OUT, { recursive: true });
const SEC = parseFloat(process.env.PROBE_SECONDS || '6') || 6;
const SCENE = SCENE_BY_NAME[process.env.PROBE_SCENE || 'spawn_vista'];

// Each step RESETS every flag, then applies exactly ONE isolation, so each delta is
// a clean single-factor read. The original render fn is captured on first use.
const STEPS = [
  { name: 'asis', iso: 'none' },
  { name: 'norender', iso: 'render' },
  { name: 'nograss', iso: 'grass' },
  { name: 'nodressing', iso: 'dressing' },
  { name: 'nosky', iso: 'sky' },
  { name: 'noterrain', iso: 'terrain' },
  { name: 'terrain_only', iso: 'terrain_only' },
  { name: 'empty_scene', iso: 'empty' },
];

// In-page: capture the original render fn once, then define apply(iso) that fully
// RESETS every flag back to the shipped state and applies exactly ONE isolation.
async function fpsOf(page, sec) {
  const a = await page.evaluate(() => ({ f: window.__fpsFrames, t: performance.now() }));
  await page.waitForTimeout(Math.round(sec * 1000));
  const b = await page.evaluate(() => ({ f: window.__fpsFrames, t: performance.now() }));
  const dt = (b.t - a.t) / 1000;
  return dt > 0 ? Math.round((b.f - a.f) / dt * 10) / 10 : 0;
}

(async () => {
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: VP.width, height: VP.height } });
  await ctx.addInitScript(() => {
    window.__fpsFrames = 0; window.__fpsTimes = [];
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => raf((t) => { window.__fpsFrames++; if (window.__fpsTimes.length < 100000) window.__fpsTimes.push(t); cb(t); });
  });
  const page = await ctx.newPage();
  await page.goto(URL_, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(3000);
  await page.mouse.click(VP.width / 2, VP.height / 2);
  await page.waitForTimeout(600);
  await page.evaluate(([x, z]) => window.__WOW_DEBUG__.teleport(x, z), [SCENE.x, SCENE.z]);
  if (SCENE.look) await page.evaluate(([x, z]) => window.__WOW_DEBUG__.aimAt(x, z), SCENE.look);
  await page.waitForTimeout(2500);

  // install reset+isolate helper + capture original render
  await page.evaluate(() => {
    window.__origRender = window.__game.renderer.render.bind(window.__game.renderer);
    window.__apply = (iso) => {
      const g = window.__game; const w = g.world; const r = g.renderer;
      // RESET
      r.render = window.__origRender;
      if (w) { w.scene.visible = true; if (w.dressing) { w.dressing.group.visible = true; w.dressing.grass.visible = g.quality.grass; }
               if (w.sky) w.sky.group.visible = true; if (w.ctx && w.ctx.clouds) w.ctx.clouds.visible = true;
               if (w.terrain) w.terrain.visible = true; }
      // ISOLATE
      if (iso === 'render') r.render = function () {};
      else if (iso === 'grass' && w.dressing) w.dressing.grass.visible = false;
      else if (iso === 'dressing' && w.dressing) w.dressing.group.visible = false;
      else if (iso === 'sky') { if (w.sky) w.sky.group.visible = false; if (w.ctx && w.ctx.clouds) w.ctx.clouds.visible = false; }
      else if (iso === 'terrain' && w.terrain) w.terrain.visible = false;
      else if (iso === 'terrain_only') { if (w.dressing) w.dressing.group.visible = false; if (w.sky) w.sky.group.visible = false; if (w.ctx && w.ctx.clouds) w.ctx.clouds.visible = false; }
      else if (iso === 'empty' && w) w.scene.visible = false;
    };
  });

  const out = { scene: SCENE.name, seconds: SEC, steps: [] };
  for (const s of STEPS) {
    await page.evaluate((iso) => window.__apply(iso), s.iso);
    await page.waitForTimeout(700); // let the toggle take a frame or two
    const fps = await fpsOf(page, SEC);
    out.steps.push({ step: s.name, iso: s.iso, fps });
    process.stdout.write(`  ${s.name.padEnd(16)} fps=${fps}\n`);
    fs.writeFileSync(path.join(OUT, 'probe_cost.json'), JSON.stringify(out, null, 2));
  }
  // attribution roll-up vs the first asis sample
  const base = out.steps[0].fps || 1;
  out.attribution = {};
  for (const s of out.steps) {
    if (s.step === 'asis') continue;
    const freedMs = s.fps > 0 ? (1000 / base - 1000 / s.fps) : null;
    out.attribution[s.step] = { fps: s.fps, fps_gain: Math.round((s.fps - base) * 10) / 10, ms_freed_per_frame: freedMs == null ? null : Math.round(freedMs) };
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'probe_cost.json'), JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out.attribution, null, 2));
})().catch((e) => { console.error(String((e && e.stack) || e)); process.exit(1); });
