// lib.cjs — shared SwiftShader bench primitives for tools/perf/*.
// ---------------------------------------------------------------------------
// Uses the SAME Chromium + WebGL2/SwiftShader flags as the Daytona fleet
// (tools/daytona/scenarios/fps_bench.cjs) so a local number is directly
// comparable to the cloud merge-gate number. No GPU on this box: SwiftShader
// is a software rasteriser, which is exactly the worst case the gate is about.
//
// It also carries the honest frame-time measurement: window.requestAnimationFrame
// is patched in an INIT SCRIPT before any page script runs, so every game frame is
// counted AND timestamped with the raw (UNCLAMPED) rAF timestamp. fps = frames/dt,
// and the p50/p95/worst distribution is derived from consecutive raw timestamps —
// never from Game.ts's clamped 1/dt, which can never report below 10.
// ---------------------------------------------------------------------------
const path = require('path');
// playwright-core is baked globally on this box (and under /app/node_modules in Daytona).
let chromium;
try { ({ chromium } = require('playwright-core')); }
catch { ({ chromium } = require('/usr/local/lib/node_modules/playwright-core')); }

// Identical launch flags to the Daytona fleet (verified in fps_bench.cjs).
const SWIFTSHADER_ARGS = [
  '--no-sandbox', '--disable-dev-shm-usage',
  '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--enable-webgl', '--ignore-gpu-blocklist',
];

const VP = { width: 1280, height: 720 };

// --- The 6 gate scenes, driven purely by __WOW_DEBUG__.teleport(x, z) --------
// Coords are the canonical Northshire landmarks (src/data/layout.ts):
//   spawn (-12,52) · ABBEY center (0,0), nave z∈[-15,19], gate (0,28) ·
//   vineyard (78,52) · mineEntrance (8,-95) · kobold field center (2,-52).
// `look` is the world point the follow-camera is swung to face (aimAt) so the
// money shot of each scene actually fills the frame during the sample window.
// `aggro` (if set) makes every mob of that kind pursue the player before sampling.
const SCENES = [
  { name: 'spawn_vista',    x: -12, z: 52,  look: [0, 0],    note: 'spawn, facing the abbey down the lane' },
  { name: 'abbey_exterior', x: 0,   z: 34,  look: [0, -6],   note: 'plaza/gate, cream facade + rose window' },
  { name: 'abbey_interior', x: 0,   z: 6,   look: [0, -12],  note: 'inside the nave, looking to the altar' },
  { name: 'vineyard',       x: 78,  z: 52,  look: [68, 42],  note: 'trellis rows + maroon/cream barn' },
  { name: 'echo_ridge_mine',x: 8,   z: -95, look: [8, -82],  note: 'Echo Ridge timbered mine portal' },
  { name: 'open_field_aggro', x: 2, z: -44, look: [2, -54],  note: 'open field, kobolds aggroed and chasing', aggro: 'kobold' },
];

const SCENE_BY_NAME = Object.fromEntries(SCENES.map((s) => [s.name, s]));

function withQuery(base, key, val) {
  const join = base.includes('?') ? '&' : '?';
  return `${base}${join}${key}=${val}`;
}

// The rAF patch + a cheap position probe, both injected before page scripts.
const INIT_SCRIPT = () => {
  window.__fpsTimes = [];
  window.__fpsFrames = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) =>
    raf((t) => {
      window.__fpsFrames++;
      if (window.__fpsTimes.length < 100000) window.__fpsTimes.push(t);
      cb(t);
    });
  // Read renderer.info without touching any game module: main.ts exposes window.__game.
  window.__rendererInfo = () => {
    const g = window.__game;
    const r = g && g.renderer;
    if (!r) return null;
    const i = r.info;
    const programs = i.programs ? i.programs.length : null;
    return {
      calls: i.render.calls,
      triangles: i.render.triangles,
      points: i.render.points,
      lines: i.render.lines,
      frame: i.render.frame,
      geometries: i.memory.geometries,
      textures: i.memory.textures,
      programs,
      tiers: g.quality ? { tier: g.quality.tier, grass: g.quality.grass, lowFx: g.quality.lowFx, fps: g.quality.fps } : null,
      pixelRatio: r.getPixelRatio ? r.getPixelRatio() : null,
      size: r.domElement ? { w: r.domElement.width, h: r.domElement.height } : null,
    };
  };
  // Live scene-graph census (deep): per-material draw groups + instance counts.
  window.__sceneCensus = () => {
    const g = window.__game;
    if (!g || !g.scene) return null;
    const byMaterial = new Map();
    const meshes = [];
    let objects = 0, instanced = 0, instanceTotal = 0, visible = 0;
    g.scene.traverse((o) => {
      objects++;
      if (!o.visible) return;
      visible++;
      const isInst = o.isInstancedMesh === true;
      const isMesh = !!(o.isMesh || isInst);
      if (!isMesh) return;
      const geo = o.geometry;
      const pos = geo && geo.getAttribute ? geo.getAttribute('position') : null;
      const verts = pos ? pos.count : 0;
      const idx = geo && geo.getIndex ? geo.getIndex() : null;
      const tris = idx ? idx.count / 3 : verts / 3;
      const count = isInst ? o.count : 1;
      instanced += isInst ? 1 : 0;
      instanceTotal += isInst ? count : 0;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        const key = (m && (m.name || m.type)) || 'anon';
        const e = byMaterial.get(key) || { material: key, draws: 0, tris: 0, instances: 0, verts: 0, transparent: false, alphaTest: 0 };
        e.draws++;
        e.tris += tris * count;
        e.verts += verts * count;
        e.instances += count;
        if (m && (m.transparent || m.alphaTest)) { e.transparent = true; e.alphaTest = Math.max(e.alphaTest, (m.alphaTest || 0)); }
        byMaterial.set(key, e);
      }
      if (tris * count > 8000) meshes.push({ name: o.name || '(unnamed)', tris: Math.round(tris * count), instances: count, material: (mats[0] && mats[0].name) || (mats[0] && mats[0].type) || 'anon' });
    });
    const groups = [...byMaterial.values()].sort((a, b) => b.tris - a.tris);
    meshes.sort((a, b) => b.tris - a.tris);
    // Attribute draw calls to the TOP-LEVEL scene child that owns them: this is how we
    // tell world props apart from entities (off-limits) and vfx. game.scene.children are
    // the world group + every System's own group added by main.ts.
    const byTopLevel = [];
    for (const child of g.scene.children) {
      let draws = 0, tris = 0, objs = 0, inst = 0;
      const mats = new Set();
      child.traverse((o) => {
        if (o === child) objs++; else objs++;
        const isM = o.isMesh === true || o.isInstancedMesh === true || o.isPoints === true || o.isLine === true;
        if (!isM || !o.visible) return;
        const count = o.isInstancedMesh ? o.count : 1;
        const gp = o.geometry && o.geometry.getAttribute ? o.geometry.getAttribute('position') : null;
        const idx = o.geometry && o.geometry.getIndex ? o.geometry.getIndex() : null;
        const tri = (idx ? idx.count / 3 : (gp ? gp.count / 3 : 0)) * count;
        draws += Array.isArray(o.material) ? o.material.length : 1;
        tris += tri; inst += count;
        const mm = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mm) mats.add(m && (m.name || m.type));
      });
      if (draws || tris) byTopLevel.push({ child: child.name || child.type, draws, tris: Math.round(tris), objects: objs, instances: inst, materials: [...mats].slice(0, 6) });
    }
    byTopLevel.sort((a, b) => b.draws - a.draws);
    // Top-10 most expensive objects by draw contribution (merged meshes report their own).
    return { objects, visible, instancedMeshes: instanced, instancesTotal: instanceTotal, materialGroups: groups, bigMeshes: meshes.slice(0, 12), byTopLevel: byTopLevel.slice(0, 16) };
  };
};

async function launch() {
  return chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: SWIFTSHADER_ARGS });
}

// Measures one scene under one URL condition. Returns the honest frame profile
// plus the renderer.info census and the position-movement proof.
async function sampleScene(browser, url, scene, opts = {}) {
  const sec = opts.sec || 20;
  const settle = opts.settle == null ? 2500 : opts.settle;
  const warmup = opts.warmup == null ? 2500 : opts.warmup;
  const ctx = await browser.newContext({ viewport: { width: VP.width, height: VP.height } });
  const errors = [];
  await ctx.addInitScript(INIT_SCRIPT);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(warmup);
  await page.mouse.click(VP.width / 2, VP.height / 2); // dismiss parchment boot card (audio gate)
  await page.waitForTimeout(600);

  // Drive position purely through the shipped debug API and PROVE it landed.
  const before = await page.evaluate(() => {
    const d = window.__WOW_DEBUG__;
    try { const p = d.player(); return { x: p.x, z: p.z }; } catch { return null; }
  });
  await page.evaluate(([x, z]) => window.__WOW_DEBUG__.teleport(x, z), [scene.x, scene.z]);
  if (scene.look) await page.evaluate(([x, z]) => window.__WOW_DEBUG__.aimAt(x, z), scene.look);
  if (scene.aggro) await page.evaluate((k) => window.__WOW_DEBUG__.gm.aggroAll(k), scene.aggro);
  await page.waitForTimeout(settle); // let the follow-camera swing behind + mobs start chasing
  const mid = await page.evaluate(() => {
    const d = window.__WOW_DEBUG__;
    try { const p = d.player(); return { x: p.x, z: p.z, moving: !!p.moving, anim: p.anim || '' }; } catch { return null; }
  });

  // Sample window: raw rAF timestamps + renderer.info census.
  const a = await page.evaluate(() => ({ f: window.__fpsFrames, t: performance.now() }));
  const infoA = await page.evaluate(() => window.__rendererInfo());
  await page.waitForTimeout(Math.round(sec * 1000));
  const b = await page.evaluate(() => ({ f: window.__fpsFrames, t: performance.now() }));
  const infoB = await page.evaluate(() => window.__rendererInfo());
  const end = await page.evaluate(() => {
    const d = window.__WOW_DEBUG__;
    try { const p = d.player(); return { x: p.x, z: p.z }; } catch { return null; }
  });

  const pcts = await page.evaluate(([t0ms, t1ms]) => {
    const T = (window.__fpsTimes || []).filter((t) => t >= t0ms && t <= t1ms);
    const d = [];
    for (let i = 1; i < T.length; i++) d.push(Math.max(0, T[i] - T[i - 1]));
    d.sort((x, y) => x - y);
    const at = (p) => (d.length ? d[Math.min(d.length - 1, Math.floor(p * (d.length - 1)))] : null);
    return { p50: at(0.5), p95: at(0.95), p99: at(0.99), worst: d.length ? d[d.length - 1] : null };
  }, [a.t, b.t]).catch(() => ({ p50: null, p95: null, p99: null, worst: null }));

  const dt = (b.t - a.t) / 1000;
  const frames = b.f - a.f;
  const fps = dt > 0 ? frames / dt : 0;
  const mpix = (VP.width * VP.height) / 1e6;

  await page.screenshot({ path: path.join(opts.outDir, `perf_${opts.tag}__${scene.name}.png`) });
  const census = opts.census ? await page.evaluate(() => window.__sceneCensus()).catch(() => null) : null;

  // GPU identity — prove this really is SwiftShader, not the host GL.
  const gpu = await page.evaluate(() => {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return { webgl: false };
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    return { webgl: true, version: gl.getParameter(gl.VERSION), renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) };
  }).catch(() => ({ webgl: null }));

  await ctx.close();

  const r5 = (v) => (v == null ? null : Math.round(v * 10) / 10);
  const moved = (mid && before) ? Math.hypot(mid.x - before.x, mid.z - before.z) : null;
  // Position-driving proof: the shipped teleport actually landed the avatar on the
  // requested coordinates (the debug probe confirms it tracked the move). This is the
  // honest signal for a scene bench — the spawn scene legitimately doesn't move (it IS
  // the spawn), so "moved > 1 m" would false-flag it; "reached the target" is correct.
  const atTarget = (mid) ? Math.hypot(mid.x - scene.x, mid.z - scene.z) : null;
  const positionReached = atTarget != null && atTarget < 2.5;
  return {
    scene: scene.name, tag: opts.tag, url, note: scene.note,
    viewport: `${VP.width}x${VP.height}`, megapixels: Math.round(mpix * 100) / 100,
    fps: r5(fps),
    fps_per_mpix: fps > 0 ? Math.round(fps / mpix * 10) / 10 : 0,
    frames, seconds: Math.round(dt * 100) / 100,
    frame_ms: { p50: r5(pcts.p50), p95: r5(pcts.p95), p99: r5(pcts.p99), worst: r5(pcts.worst) },
    renderer_info: infoB || infoA,
    tier_at_sample: infoB && infoB.tiers ? infoB.tiers : null,
    teleported_to: [scene.x, scene.z],
    reached_target_m: atTarget == null ? null : Math.round(atTarget * 10) / 10,
    position_reached: positionReached,
    moved_m: moved == null ? null : Math.round(moved * 10) / 10,
    player_anim: mid ? mid.anim : null,
    gpu,
    census,
    load_s: Math.round((Date.now() - t0) / 100) / 10,
    errors,
  };
}

module.exports = { chromium, launch, SCENES, SCENE_BY_NAME, withQuery, sampleScene, VP, SWIFTSHADER_ARGS };
