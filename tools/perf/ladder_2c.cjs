// ladder_2c.cjs — PERF-2c: decompose the Abbey's residual frame cost BY CATEGORY, no src edits.
// ---------------------------------------------------------------------------
// THE REMAINING QUESTION (coordinator msg_351220744615, 2026-12-05):
//   The lane's dressing ladder (published as B42 = MEASURED = KILL) showed that removing 1-4
//   layers/px of invisible full-frame DRESSING moves fps by -0.3..+0.1 (noise) at both 0.55 and
//   0.45, while its last rung — sky + river + dressing + forma props TOGETHER, ~80 calls and
//   ~42k triangles — bought +2.0 fps @0.45 (6.4 -> 9.2). Its attribution to "the hero chunks
//   themselves + terrain fill" is an INFERENCE: that ladder never hid the Abbey's own meshes and
//   never hid the terrain. This measures the decomposition directly.
//
// METHOD — why each control is here:
//   * ONE category hidden per rung, always FROM THE BASELINE (the previous rung is fully restored
//     first), so rungs are additive-comparable rather than confounded by order.
//   * plus a replica of the lane's cumulative "all background" rung, so this table's anchor gain
//     is measured on THIS build and the decomposition is self-contained.
//   * per-rung `objects hidden` counted under BOTH scene roots (game.scene and game.world.scene
//     are different objects; formaProps hangs off game.scene, the world off world.scene) — a rung
//     that flips 0 objects is NOT-ENFORCEABLE, not a 0 % result.
//   * lastFrameCalls / lastFrameTris per rung = the REAL per-frame work the rasteriser paid
//     (renderer.info snapshot), which is what attributes a gain to a category.
//   * coverageTotal is the fleet-1 bounding-sphere proxy, kept for continuity ONLY: for merged
//     meshes it is an upper bound, so a kit spanning the valley reports "1 layer" without painting
//     every pixel. It is not the causal evidence here.
//   * NEGATIVE control (one small mesh) proves the rig measures work removed, not "hid something".
//   * framebuffer readback + bundle-hash + tier readback asserted EVERY rung: an earlier smoke run
//     of this script accidentally measured ANOTHER worktree's preview server on a busy port and
//     reported tier=full. Never trust, always read back.
//
//   node ladder_2c.cjs <URL> <OUT_DIR>
// env: FLOOR (0.45), TIER (minimal), POSE (abbey_exterior), SAMPLES (2), SEC (10), SETTLE (3500),
//      RUNGS csv, SHOTS csv, BUILD_SHA, BUILD_CLASS, SNAPSHOT_ID, EXPECTED_BUNDLE, LABEL.
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });

const FLOOR = parseFloat(process.env.FLOOR || '0.45') || 0.45;
const TIER = (process.env.TIER || 'minimal').toLowerCase();
const SAMPLES = parseInt(process.env.SAMPLES || '2', 10) || 2;
const SEC = parseFloat(process.env.SEC || '10') || 10;
const WARMUP = parseInt(process.env.WARMUP || '4500', 10) || 4500;
const SETTLE = parseInt(process.env.SETTLE || '3500', 10) || 3500;
const VP = { width: 1280, height: 720 };
const LABEL = process.env.LABEL || `f${FLOOR}`;
const EXPECTED_BUNDLE = process.env.EXPECTED_BUNDLE || null;

const POSES = {
  abbey_exterior: { x: 0, z: 34, look: [0, -10] },
  open_field: { x: 2, z: -44, look: [2, -64] },
  mine_chamber: { x: 8, z: -124, look: [8, -130] },
};
const POSE_NAME = POSES[process.env.POSE] ? process.env.POSE : 'abbey_exterior';
const POSE = POSES[POSE_NAME];

// Categories, expressed as in-page SELECTORS (never hard-coded mesh indices):
//   name:X        hide the object(s) named exactly X (a Group hides its whole subtree)
//   re:REGEX      hide every drawable whose name matches REGEX
//   small:REGEX   hide the single LOWEST-triangle drawable matching REGEX (negative control)
const RUNGS = [
  { id: 'R0', kind: 'baseline', label: 'baseline (nothing hidden)', sel: [] },
  { id: 'C_forma', kind: 'category', label: '- formaProps (whole group, game.scene root)', sel: ['name:formaProps'] },
  { id: 'C_river', kind: 'category', label: '- river/water (whole group)', sel: ['name:river'] },
  { id: 'C_sky', kind: 'category', label: '- skyDome (one mesh)', sel: ['name:skyDome'] },
  { id: 'C_banks', kind: 'category', label: '- bankDressing_*', sel: ['re:^bankDressing_'] },
  { id: 'C_dress', kind: 'category', label: '- dressing (whole group: trees/rocks/cards)', sel: ['name:dressing'] },
  { id: 'C_abbey', kind: 'decisive', label: 'DECISIVE: -abbey_* hero chunks', sel: ['re:^abbey_\\d+$'] },
  { id: 'C_terrain', kind: 'decisive', label: 'DECISIVE: -terrain (ground mesh)', sel: ['name:terrain'] },
  { id: 'N_small', kind: 'negative', label: 'NEGATIVE control: -one smallest abbey_* mesh', sel: ['small:re:^abbey_\\d+$'] },
  { id: 'R0b', kind: 'baseline', label: 'baseline REPEAT (drift control)', sel: [] },
  { id: 'C_allbg', kind: 'anchor', label: 'ANCHOR: -sky -river -dressing -formaProps (lane R5 replica)', sel: ['name:skyDome', 'name:river', 'name:dressing', 'name:formaProps'] },
  // The ceiling rung: EVERYTHING this ladder can name, hero geometry included. This is the only
  // honest answer to "is >=10 fps reachable at the Abbey by deleting geometry?" — anything less is
  // an extrapolation from marginals. It deletes the ground and the Abbey, so it ships nothing; it
  // bounds what shipping anything else could ever achieve.
  { id: 'C_all6', kind: 'ceiling', label: 'CEILING: -every category (dressing+forma+river+sky+banks+abbey+terrain)', sel: ['name:dressing', 'name:formaProps', 'name:river', 'name:skyDome', 're:^bankDressing_', 're:^abbey_\\d+$', 'name:terrain'] },
];
const WANT = process.env.RUNGS ? process.env.RUNGS.split(',').map((s) => s.trim()) : RUNGS.map((r) => r.id);
const ACTIVE = RUNGS.filter((r) => WANT.includes(r.id));
const SHOTS = (process.env.SHOTS || 'R0,C_abbey,C_terrain,C_allbg').split(',').map((s) => s.trim());

const withQuery = (b, k, v) => `${b}${b.includes('?') ? '&' : '?'}${k}=${v}`;
// ── WHERE did this run? Derived from runtime facts, never from a hard-coded string.
// A published table may only contain rows whose clock is a cloud clock; a local row is legal for
// debugging and ILLEGAL as evidence. The discriminators, in order of trust:
//   DAYTONA_SANDBOX_ID  injected by tools/daytona/fleet.py for every sandbox it creates
//   __filename === /app/scenario.cjs  the pipeline always uploads the script to that exact path
const SANDBOX_ID = process.env.DAYTONA_SANDBOX_ID || null;
const RUNS_IN_SANDBOX_PATH = require('path').resolve(process.argv[1] || '').startsWith('/app/');
const ENV_KIND = SANDBOX_ID ? 'daytona' : (RUNS_IN_SANDBOX_PATH ? 'daytona-unlabelled' : 'local-host');
const BUILD = {
  sha: process.env.BUILD_SHA || 'UNKNOWN',
  sha_source: 'BUILD_SHA env, set by tools/daytona/matrix/perf2c_ladder.json from `git rev-parse HEAD` at tarball time (git is stripped from the sandbox tarball, so the tarball IS this SHA)',
  class: process.env.BUILD_CLASS || ((process.env.BUILD_DIRTY === 'no' ? 'clean worktree' : 'DIRTY worktree') + ' @ ' + (process.env.BUILD_BRANCH || 'unknown-branch')),
  branch: process.env.BUILD_BRANCH || 'unknown', worktree_dirty: process.env.BUILD_DIRTY || 'unknown', dirty_paths: process.env.BUILD_DIRTY_PATHS || '',
  snapshot_id: process.env.SNAPSHOT_ID || 'unknown',
  sandbox_id: SANDBOX_ID || (RUNS_IN_SANDBOX_PATH ? 'created-by-fleet-but-not-injected' : 'none (local host)'),
  env_kind: ENV_KIND,
  expected_bundle: EXPECTED_BUNDLE, label: LABEL,
  clock: 'wall-clock rAF timestamps (performance.now) around the game loop; the harness adds no render loop of its own',
  run_utc: new Date().toISOString(),
};

// ── in-page instrumentation (addInitScript: runs before the bundle; zero src edits) ───────
const INIT_SCRIPT = () => {
  window.__fpsTimes = []; window.__fpsFrames = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => {
    window.__fpsFrames++; if (window.__fpsTimes.length < 200000) window.__fpsTimes.push(t); cb(t);
  });
  window.__dist = ([t0, t1]) => {
    const T = (window.__fpsTimes || []).filter((t) => t >= t0 && t <= t1);
    const d = []; for (let i = 1; i < T.length; i++) d.push(Math.max(0, T[i] - T[i - 1]));
    const s = d.slice().sort((a, b) => a - b);
    const at = (p) => (s.length ? s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))] : null);
    const over = d.filter((x) => x > 250).length;
    return { n: d.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), worst: s.length ? s[s.length - 1] : null, pctOver: d.length ? over / d.length * 100 : null };
  };

  // ---- BOTH scene roots. game.scene is the THREE.Scene; game.world.scene is a Group added INTO
  // it by World.init(); formaProps is a SIBLING of that Group. Not the same object.
  window.__roots = () => {
    const g = window.__game; if (!g) return [];
    const out = [];
    if (g.scene) out.push(['game.scene', g.scene]);
    if (g.world && g.world.scene && g.world.scene !== g.scene) out.push(['game.world.scene', g.world.scene]);
    return out;
  };
  const DRAWABLE = (o) => o.isMesh === true || o.isInstancedMesh === true || o.isPoints === true || o.isLine === true || o.isSprite === true;
  const tris = (o) => {
    const gp = o.geometry && o.geometry.getAttribute ? o.geometry.getAttribute('position') : null;
    const ix = o.geometry && o.geometry.getIndex ? o.geometry.getIndex() : null;
    const t = ix ? ix.count / 3 : (gp ? gp.count / 3 : 0);
    return Math.round(t * (o.isInstancedMesh ? (o.count || 1) : 1));
  };
  const MATCHES = (o, s) => {
    const rest = s.startsWith('small:') ? s.slice(6) : s;
    if (rest.startsWith('name:')) return o.name === rest.slice(5);
    if (rest.startsWith('re:')) return DRAWABLE(o) && new RegExp(rest.slice(3)).test(o.name || '');
    return false;
  };
  window.__collect = (sel) => {
    const hits = new Map(); const notes = [];
    for (const [rk, root] of window.__roots()) {
      root.traverse((o) => {
        for (const s of sel) {
          if (!MATCHES(o, s)) continue;
          if (!hits.has(o)) hits.set(o, []);
          if (!hits.get(o).includes(rk)) hits.get(o).push(rk);
          notes.push(s + '->' + (o.name || o.type));
        }
      });
    }
    // 'small:X' -> keep only the LOWEST-triangle drawable matched by X (the negative control)
    let list = Array.from(hits.keys());
    for (const s of sel.filter((x) => x.startsWith('small:'))) {
      const cands = list.filter((o) => MATCHES(o, s));
      cands.sort((a, b) => tris(a) - tris(b));
      list = cands.slice(0, 1);
    }
    const perRoot = {};
    for (const [o, rks] of Array.from(hits)) if (!list.includes(o)) hits.delete(o);
    for (const [o, rks] of hits) for (const rk of rks) perRoot[rk] = (perRoot[rk] || 0) + 1;
    return { list, perRoot, notes: notes.slice(0, 40) };
  };
  // flip visible=false, recording what was flipped + its structural cost
  window.__apply = (sel) => {
    const { list, perRoot, notes } = window.__collect(sel);
    window.__hidden = [];
    let flipped = 0, already = 0, trisRemoved = 0, drawables = 0; const detail = [];
    for (const o of list) {
      const d = DRAWABLE(o);
      const t = d ? tris(o) : (() => { let s = 0; o.traverse((c) => { if (DRAWABLE(c)) s += tris(c); }); return s; })();
      const objs = (() => { let n = 0; o.traverse((c) => { if (DRAWABLE(c)) n++; }); return n; })();
      if (o.visible === false) { already++; continue; }
      window.__hidden.push(o); o.visible = false; flipped++;
      trisRemoved += t; drawables += objs;
      detail.push({ name: o.name || o.type, drawables: objs, tris: t });
    }
    detail.sort((a, b) => b.tris - a.tris);
    return { matched: list.length, perRoot, flipped, alreadyHiddenByGame: already, drawablesHidden: drawables, trisRemovedStructural: trisRemoved, detail: detail.slice(0, 10), notes };
  };
  window.__reset = () => { const h = window.__hidden || []; for (const o of h) o.visible = true; window.__hidden = []; return h.length; };

  window.__probe = () => {
    const g = window.__game; if (!g || !g.renderer) return { err: 'no game/renderer' };
    const de = g.renderer.domElement;
    let cen = null, cenErr = null;
    try { cen = typeof window.__PERF_CENSUS__ === 'function' ? window.__PERF_CENSUS__() : null; } catch (e) { cenErr = String(e).slice(0, 120); }
    const info = g.renderer.info.render;
    const sc = document.querySelector('script[src*="assets"]');
    const D = window.__WOW_DEBUG__;
    let pl = null; try { pl = D && D.player ? D.player() : null; } catch (e) { pl = null; }
    const cam = g.camera ? g.camera.position : null;
    return {
      tier: g.quality ? g.quality.tier : null, tierLock: g.tierLock, renderScaleField: g.renderScale, cameraFar: g.camera ? g.camera.far : null,
      bufW: de.width, bufH: de.height, cssW: window.innerWidth, cssH: window.innerHeight, pixelRatio: g.renderer.getPixelRatio(),
      lastFrameCalls: cen && cen.lastFrameCalls != null ? cen.lastFrameCalls : info.calls,
      lastFrameTris: cen && cen.lastFrameTris != null ? cen.lastFrameTris : info.triangles,
      censusKind: typeof window.__PERF_CENSUS__, cenErr,
      bundle: sc ? (sc.getAttribute('src') || '').split('/').pop() : null,
      player: pl ? { x: +(pl.x || 0).toFixed(2), y: +(pl.y || 0).toFixed(2), z: +(pl.z || 0).toFixed(2) } : null,
      cam: cam ? { x: +cam.x.toFixed(2), y: +cam.y.toFixed(2), z: +cam.z.toFixed(2) } : null,
      gpuTimerExt: (() => { try { const gl = g.renderer.getContext(); return !!(gl && gl.getExtension('EXT_disjoint_timer_query_webgl2')); } catch { return null; } })(),
      hiddenNow: (window.__hidden || []).length,
    };
  };
  // lock the render buffer to FLOOR exactly like Game.applyViewport does (setSize(w,h,false));
  // returns whether a re-application was needed. Called before EVERY rung, so a mid-run resize or
  // tier step cannot silently change the pixel budget.
  window.__lockBuffer = (floor) => {
    const g = window.__game, de = g.renderer.domElement;
    const want = [Math.round(window.innerWidth * floor), Math.round(window.innerHeight * floor)];
    if (de.width === want[0] && de.height === want[1]) return { reapplied: false, want, got: [de.width, de.height] };
    g.renderer.setSize(want[0], want[1], false);
    return { reapplied: true, want, got: [de.width, de.height] };
  };
  // frustum-aware screen-area coverage — IDENTICAL probe to fleet-1 overdraw_2b.cjs (upper bound
  // for merged meshes; kept for continuity, not for causality).
  window.__coverage = (instCap) => {
    const g = window.__game, cam = g.camera, de = g.renderer.domElement;
    const W = de.width, H = de.height, fb = W * H, tanHalf = Math.tan((cam.fov * Math.PI / 180) / 2);
    g.scene.updateMatrixWorld();
    const V = cam.matrixWorldInverse.elements, P = cam.projectionMatrix.elements;
    const mp = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14], m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]];
    const area = (e, r) => {
      const cw = P[3] * e[0] + P[7] * e[1] + P[11] * e[2] + P[15]; if (cw <= 0) return 0;
      const nx = (P[0] * e[0] + P[4] * e[1] + P[8] * e[2] + P[12]) / cw, ny = (P[1] * e[0] + P[5] * e[1] + P[9] * e[2] + P[13]) / cw;
      if (nx < -1.35 || nx > 1.35 || ny < -1.35 || ny > 1.35) return 0;
      const d = Math.max(0.02, -e[2]); const rpx = (r / (d * tanHalf)) * (H / 2);
      let a = Math.PI * rpx * rpx; if (!(a >= 0) || !isFinite(a)) return 0; return a > fb ? fb : a;
    };
    let covMesh = 0, covInst = 0, nMesh = 0, nInst = 0, instTotal = 0, culled = 0; const top = [];
    const walk = (o) => {
      if (o.visible === false) return;
      const isInst = o.isInstancedMesh === true;
      const drawable = o.isMesh || isInst || o.isPoints || o.isLine;
      if (drawable && o.geometry) {
        const geo = o.geometry; if (!geo.boundingSphere) { try { geo.computeBoundingSphere(); } catch { /* ignore */ } }
        const bs = geo.boundingSphere;
        if (bs && bs.radius > 0) {
          const name = o.name || o.type;
          if (isInst) {
            const cnt = o.count || 1; instTotal += cnt; nInst++;
            const im = o.instanceMatrix && o.instanceMatrix.array;
            if (im) {
              const step = Math.max(1, Math.floor(cnt / (instCap || 1200))); let sampled = 0, acc = 0;
              for (let i = 0; i < cnt; i += step) {
                const i0 = i * 16;
                const ix = im[i0] * bs.center.x + im[i0 + 4] * bs.center.y + im[i0 + 8] * bs.center.z + im[i0 + 12];
                const iy = im[i0 + 1] * bs.center.x + im[i0 + 5] * bs.center.y + im[i0 + 9] * bs.center.z + im[i0 + 13];
                const iz = im[i0 + 2] * bs.center.x + im[i0 + 6] * bs.center.y + im[i0 + 10] * bs.center.z + im[i0 + 14];
                const w = mp(o.matrixWorld.elements, [ix, iy, iz]); acc += area(mp(V, [w[0], w[1], w[2]]), bs.radius); sampled++;
              }
              if (sampled) covInst += (acc / sampled) * cnt;
            }
          } else {
            nMesh++;
            const w = mp(o.matrixWorld.elements, [bs.center.x, bs.center.y, bs.center.z]);
            const a = area(mp(V, [w[0], w[1], w[2]]), bs.radius);
            if (a === 0) culled++; else { covMesh += a; top.push({ name, layers: +(a / fb).toFixed(3) }); }
          }
        }
      }
      for (const c of o.children) walk(c);
    };
    for (const child of g.scene.children) walk(child);
    top.sort((a, b) => b.layers - a.layers);
    return { coverageMeshes: +(covMesh / fb).toFixed(3), coverageInstanced: +(covInst / fb).toFixed(3), coverageTotal: +((covMesh + covInst) / fb).toFixed(3), meshCount: nMesh, culled, instMeshes: nInst, instTotal, top: top.slice(0, 8), fb };
  };
  // structural census of the named categories: how many drawables + triangles each owns
  window.__catCensus = (names) => {
    const out = []; const seen = new Set();
    for (const [rk, root] of window.__roots()) {
      root.traverse((o) => {
        if (!names.includes(o.name) || seen.has(o)) return;
        seen.add(o);
        let d = 0, t = 0; o.traverse((c) => { if (DRAWABLE(c)) { d++; t += tris(c); } });
        if (DRAWABLE(o) && o === o) { /* group-vs-mesh handled by traverse above */ }
        out.push({ root: rk, name: o.name, isGroup: !DRAWABLE(o), drawables: d, tris: t, visible: o.visible });
      });
    }
    out.sort((a, b) => b.tris - a.tris);
    return out;
  };
};

const sleep = (page, ms) => page.waitForTimeout(ms);

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const r5 = (v) => (v == null ? null : Math.round(v * 10) / 10);
  const url = withQuery(URL_, 'tier', TIER) + '&nosave=1';
  const rungs = []; let gpu = null; const errors = []; const asserts = [];

  const ctx = await browser.newContext({ viewport: VP });
  await ctx.addInitScript(INIT_SCRIPT);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await sleep(page, WARMUP);
  await page.mouse.click(VP.width / 2, VP.height / 2);
  await sleep(page, 800);
  gpu = await page.evaluate(() => { const c = document.createElement('canvas'); const gl = c.getContext('webgl2') || c.getContext('webgl'); if (!gl) return null; const d = gl.getExtension('WEBGL_debug_renderer_info'); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); }).catch(() => null);

  // ── ASSERT the build, the tier lock and the pixel budget before a single measurement.
  const poseLock = async (tag) => {
    const lb = await page.evaluate((f) => window.__lockBuffer(f), FLOOR).catch((e) => ({ err: String(e) }));
    const p = await page.evaluate(() => window.__probe()).catch(() => null);
    const okTier = p && p.tier === TIER;
    const want = [Math.round(VP.width * FLOOR), Math.round(VP.height * FLOOR)];
    const okBuf = p && Math.abs(p.bufW - want[0]) <= 1 && Math.abs(p.bufH - want[1]) <= 1;
    const okBundle = !EXPECTED_BUNDLE || !p || !p.bundle || p.bundle === EXPECTED_BUNDLE;
    asserts.push({ tag, tier: p ? p.tier : null, tierOk: !!okTier, buf: p ? [p.bufW, p.bufH] : null, bufOk: !!okBuf, want, bundle: p ? p.bundle : null, bundleOk: !!okBundle, reapplied: lb ? lb.reapplied : null, pixelRatio: p ? p.pixelRatio : null, censusKind: p ? p.censusKind : null });
    if (!okTier || !okBuf || !okBundle) throw new Error(`ASSERT FAILED at ${tag}: tier=${p && p.tier} buf=${p && p.bufW}x${p && p.bufH} (want ${want}) bundle=${p && p.bundle} (want ${EXPECTED_BUNDLE})`);
    return p;
  };
  const p0 = await poseLock('boot');

  // ── POSE once; asserted per rung so a "win" can never be a turned head.
  await page.evaluate(([x, z]) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.teleport(x, z), [POSE.x, POSE.z]).catch((e) => errors.push('teleport: ' + String(e)));
  await sleep(page, 1500);
  await page.evaluate(([x, z]) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.aimAt(x, z), POSE.look).catch((e) => errors.push('aimAt: ' + String(e)));
  await sleep(page, SETTLE + 2500);       // texture uploads + program compiles stay out of windows
  await poseLock('posed');

  const catCensus = await page.evaluate((n) => window.__catCensus(n), ['formaProps', 'river', 'skyDome', 'dressing', 'terrain', 'abbey', 'sky']).catch((e) => ({ err: String(e) }));

  const writeOut = (extra) => {
    const summary = {
      scenario: 'ladder_2c', build: BUILD,
      ok: rungs.length === ACTIVE.length && asserts.every((a) => a.tierOk && a.bufOk && a.bundleOk),
      // DERIVED (see ENV_KIND above): the string can no longer claim Daytona on a host run.
      basis: `${ENV_KIND === 'daytona' ? 'Daytona SwiftShader (sandbox ' + SANDBOX_ID + ')' : ENV_KIND === 'daytona-unlabelled' ? 'Daytona SwiftShader (sandbox id NOT injected — treat as unlabelled)' : 'LOCAL HOST — fps INADMISSIBLE as evidence'}; ?tier=${TIER} LOCKED (tierLock read back every rung), render buffer LOCKED at scale ${FLOOR} via renderer.setSize(w,h,false) and re-asserted every rung, CSS ${VP.width}x${VP.height}, pose ${POSE_NAME}, wall-clock rAF clock`,
      admissible_for_fps: ENV_KIND === 'daytona' && SAMPLES >= 2 && rungs.length === ACTIVE.length && asserts.every((a) => a.tierOk && a.bufOk && a.bundleOk),
      inadmissible_reason: ENV_KIND === 'daytona' ? null : `env_kind=${ENV_KIND} — host clocks in this container read 9-30 fps on the same build within minutes; keep out of every table`,
      pose: { name: POSE_NAME, ...POSE }, tier: TIER, floor_locked: FLOOR, gpu,
      asserts, category_census: catCensus, rungs, errors: errors.slice(0, 12),
      coverage_probe_note: 'coverageTotal is the fleet-1 bounding-SPHERE screen-area proxy (an upper bound for merged meshes); the causal columns are lastFrameCalls/lastFrameTris and fps.',
      duration_s: Math.round((Date.now() - t0) / 100) / 10, ...(extra || {}),
    };
    fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
    return summary;
  };
  writeOut({ partial: true, boot: p0 });

  for (const rung of ACTIVE) {
    const restored = await page.evaluate(() => window.__reset()).catch(() => null);
    const applied = await page.evaluate((sel) => window.__apply(sel), rung.sel).catch((e) => ({ err: String(e) }));
    await sleep(page, SETTLE);
    const probe = await poseLock(rung.id + ':pre');
    const cov = await page.evaluate((cap) => window.__coverage(cap), 1200).catch((e) => ({ err: String(e) }));
    const samples = [];
    for (let s = 0; s < SAMPLES; s++) {
      const a = await page.evaluate(() => ({ f: window.__fpsFrames, t: performance.now() }));
      await sleep(page, Math.round(SEC * 1000));
      const b = await page.evaluate(() => ({ f: window.__fpsFrames, t: performance.now() }));
      const dist = await page.evaluate(([x0, x1]) => window.__dist([x0, x1]), [a.t, b.t]).catch(() => null);
      const post = await page.evaluate(() => window.__probe()).catch(() => null);
      samples.push({
        sample: s + 1, fps: r5((b.f - a.f) / ((b.t - a.t) / 1000)),
        frame_ms: dist ? { n: dist.n, p50: r5(dist.p50), p95: r5(dist.p95), p99: r5(dist.p99), worst: r5(dist.worst), pctOver250: r5(dist.pctOver) } : null,
        lastFrameCalls: post ? post.lastFrameCalls : null, lastFrameTris: post ? post.lastFrameTris : null,
        effectiveMpx: post ? +(post.bufW * post.bufH / 1e6).toFixed(4) : null,
      });
    }
    const post = await page.evaluate(() => window.__probe()).catch(() => null);
    const fpsList = samples.map((s) => s.fps).filter((x) => x != null);
    const med = (arr) => { const a = arr.filter((x) => x != null).sort((x, y) => x - y); return a.length ? a[Math.floor((a.length - 1) / 2)] : null; };
    const shotFile = SHOTS.includes(rung.id) ? `shots/${LABEL}_${rung.id}.png` : null;
    if (shotFile) await page.screenshot({ path: path.join(OUT, shotFile) }).catch((e) => errors.push('shot: ' + String(e)));

    rungs.push({
      id: rung.id, kind: rung.kind, label: rung.label, selectors: rung.sel,
      hidden: { matchedRoots: applied.matched ?? null, perRoot: applied.perRoot ?? null, flippedGroupsOrMeshes: applied.flipped ?? null, drawablesHidden: applied.drawablesHidden ?? null, alreadyHiddenByGame: applied.alreadyHiddenByGame ?? null, trisRemovedStructural: applied.trisRemovedStructural ?? null, detail: applied.detail || null, notes: applied.notes || null },
      enforceable: (applied.flipped ?? 0) > 0 && (applied.drawablesHidden ?? 0) > 0,
      restoredFromPrevRung: restored,
      fps_samples: fpsList,
      fps_mean: fpsList.length ? +(fpsList.reduce((a, b) => a + b, 0) / fpsList.length).toFixed(2) : null,
      fps_max: fpsList.length ? Math.max(...fpsList) : null, fps_min: fpsList.length ? Math.min(...fpsList) : null,
      frame_ms: { p50: r5(med(samples.map((s) => s.frame_ms && s.frame_ms.p50))), p95: r5(med(samples.map((s) => s.frame_ms && s.frame_ms.p95))), worst: r5(med(samples.map((s) => s.frame_ms && s.frame_ms.worst))), pctOver250_max: samples.length ? Math.max(...samples.map((s) => (s.frame_ms ? s.frame_ms.pctOver250 : 0) || 0)) : null },
      lastFrameCalls: post ? post.lastFrameCalls : (probe ? probe.lastFrameCalls : null),
      lastFrameTris: post ? post.lastFrameTris : (probe ? probe.lastFrameTris : null),
      effectiveMpx: post ? +(post.bufW * post.bufH / 1e6).toFixed(4) : null,
      coverage: cov, pose_check: post ? { player: post.player, cam: post.cam } : null,
      tier_readback: post ? post.tier : null, renderScaleField: post ? post.renderScaleField : null, cameraFar: post ? post.cameraFar : null,
      gpuTimerExt: post ? post.gpuTimerExt : null, screenshot: shotFile,
    });
    const r = rungs[rungs.length - 1];
    console.error(`[ladder] ${rung.id} :: fps=${r.fps_mean} ${JSON.stringify(r.fps_samples)} calls=${r.lastFrameCalls} tris=${r.lastFrameTris} layers=${cov && cov.coverageTotal} hiddenObj=${r.hidden.flippedGroupsOrMeshes} drawables=${r.hidden.drawablesHidden} trisRemoved=${r.hidden.trisRemovedStructural} mpx=${r.effectiveMpx}`);
    writeOut({ partial: true, boot: p0 });
  }

  // ── decomposition maths, against THIS build's own baseline
  const base = rungs.find((r) => r.kind === 'baseline') || rungs[0];
  const anchor = rungs.find((r) => r.id === 'C_allbg');
  const D = (a, b) => (a == null || b == null ? null : +(a - b).toFixed(2));
  const rank = rungs.map((r) => ({
    id: r.id, kind: r.kind, label: r.label, enforceable: r.enforceable,
    hiddenDrawables: r.hidden.drawablesHidden, hiddenTrisStructural: r.hidden.trisRemovedStructural,
    fps: r.fps_mean, fps_samples: r.fps_samples,
    calls: r.lastFrameCalls, tris: r.lastFrameTris, layers: r.coverage ? r.coverage.coverageTotal : null,
    p95_ms: r.frame_ms.p95, pctOver250: r.frame_ms.pctOver250_max,
    d_fps_vs_base: D(r.fps_mean, base.fps_mean),
    pct_fps_vs_base: base.fps_mean ? +(((r.fps_mean || 0) / base.fps_mean - 1) * 100).toFixed(1) : null,
    d_calls_vs_base: r.lastFrameCalls != null && base.lastFrameCalls != null ? r.lastFrameCalls - base.lastFrameCalls : null,
    d_tris_vs_base: r.lastFrameTris != null && base.lastFrameTris != null ? r.lastFrameTris - base.lastFrameTris : null,
    d_layers_vs_base: r.coverage && base.coverage ? +(r.coverage.coverageTotal - base.coverage.coverageTotal).toFixed(2) : null,
    share_of_anchor_fps: anchor && anchor.fps_mean != null && base.fps_mean != null && Math.abs(anchor.fps_mean - base.fps_mean) >= 0.5 ? +((r.fps_mean - base.fps_mean) / (anchor.fps_mean - base.fps_mean) * 100).toFixed(0) : null,
    share_of_anchor_calls: anchor && anchor.lastFrameCalls != null && base.lastFrameCalls != null && Math.abs(base.lastFrameCalls - anchor.lastFrameCalls) >= 10 ? +(((base.lastFrameCalls - r.lastFrameCalls) / (base.lastFrameCalls - anchor.lastFrameCalls)) * 100).toFixed(0) : null,
    share_of_anchor_tris: anchor && anchor.lastFrameTris != null && base.lastFrameTris != null && Math.abs(base.lastFrameTris - anchor.lastFrameTris) >= 2000 ? +(((base.lastFrameTris - r.lastFrameTris) / (base.lastFrameTris - anchor.lastFrameTris)) * 100).toFixed(0) : null,
  }));
  const cats = rank.filter((x) => (x.kind === 'category' || x.kind === 'decisive') && x.enforceable);
  const winner = cats.slice().sort((a, b) => (b.d_fps_vs_base || -99) - (a.d_fps_vs_base || -99))[0] || null;
  const decisive = rank.filter((x) => x.kind === 'decisive');
  const sumDecisive = decisive.reduce((s, x) => s + (x.d_fps_vs_base || 0), 0);
  const summary = writeOut({
    boot: p0, rank,
    decomposition: {
      baseline_fps: base.fps_mean, baseline_calls: base.lastFrameCalls, baseline_tris: base.lastFrameTris, baseline_layers: base.coverage ? base.coverage.coverageTotal : null,
      anchor_all_background: anchor ? { fps: anchor.fps_mean, d_fps: D(anchor.fps_mean, base.fps_mean), d_calls: anchor.lastFrameCalls != null && base.lastFrameCalls != null ? anchor.lastFrameCalls - base.lastFrameCalls : null, d_tris: anchor.lastFrameTris != null && base.lastFrameTris != null ? anchor.lastFrameTris - base.lastFrameTris : null } : null,
      biggest_single_category: winner ? { id: winner.id, label: winner.label, d_fps: winner.d_fps_vs_base, d_calls: winner.d_calls_vs_base, d_tris: winner.d_tris_vs_base, share_of_anchor_fps: winner.share_of_anchor_fps } : null,
      decisive_pair_fps_sum: +sumDecisive.toFixed(2),
      decisive_share_of_anchor_pct: anchor && base.fps_mean != null && anchor.fps_mean != null && Math.abs(anchor.fps_mean - base.fps_mean) >= 0.5 ? +(sumDecisive / (anchor.fps_mean - base.fps_mean) * 100).toFixed(0) : null,
      fps_noise_band_from_repeat_rung: (() => { const rep = rungs.filter((r) => r.kind === 'baseline'); const all = rep.flatMap((r) => r.fps_samples || []); return all.length ? { min: Math.min(...all), max: Math.max(...all), spread: +(Math.max(...all) - Math.min(...all)).toFixed(1) } : null; })(),
      one_line: (() => {
        if (!anchor || base.fps_mean == null || anchor.fps_mean == null) return 'insufficient data';
        const sgn = (v) => (v >= 0 ? '+' : '') + v;
        const gain = D(anchor.fps_mean, base.fps_mean);
        if (Math.abs(gain) < 0.5) return `On THIS build the anchor rung (sky+river+dressing+forma) moved only ${sgn(gain)} fps @${FLOOR}, i.e. inside the noise band — there is no R5-sized gain here to decompose; report the per-category deltas as absolute numbers instead.`;
        if (!winner) return 'insufficient data';
        return `Most of the anchor's ${sgn(gain)} fps @${FLOOR} comes from ${winner.label} (${sgn(winner.d_fps_vs_base)} fps, ${sgn(winner.d_calls_vs_base)} calls, ${sgn(winner.d_tris_vs_base)} tris), ~${winner.share_of_anchor_fps}% of it; the two decisive categories (abbey chunks + terrain) together account for ~${decisive_share_placeholder()}% .`;
        function decisive_share_placeholder() { return Math.abs(gain) >= 0.5 ? +(sumDecisive / gain * 100).toFixed(0) : 'n/a'; }
      })(),
    },
  });
  await ctx.close();
  await browser.close();
  console.log(JSON.stringify(summary));
  process.exit(summary.ok ? 0 : 1);

})().catch((e) => {
  const msg = { scenario: 'ladder_2c', build: BUILD, ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch { /* ignore */ }
  console.log(JSON.stringify(msg)); process.exit(1);
});
