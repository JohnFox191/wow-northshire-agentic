// B38: an IN-BOUNDS corpse click and whether loot actually opens.
// ---------------------------------------------------------------------------
// B38 (P1) has a true-but-insufficient explanation attached to it already: the off-viewport click artefact is real but predicts only one of three symptoms. So this row verifies bounds per click, taps window and canvas in capture phase, and reads the game's own pick ray.
//
// Shared discipline (identical in every Round-2 scenario, generated from one prelude):
//   * every wait is on COUNTED rAF frames, never a blind sleep — headless SwiftShader here
//     runs ~4 fps, so a sleep captures a stale frame and a stale frame looks like a result;
//   * bundle provenance is asserted from inside the page: the bundle the page EXECUTED must
//     be a file this sandbox built. fleet.py used to hand every row of a mixed-SHA wave the
//     same tarball (FLEET-7), and a labelled row measuring another SHA's bytes is worthless;
//   * an absent field is reported as absent, never coerced into a pass;
//   * timings name their clock: `wall` (Date.now), `sim` (game.time), `frames`.
// Fleet rule honoured: the URL the fleet hands us already carries ?nosave=1.
// Contract: node b38_loot.cjs <URL> <OUT_DIR> -> artifacts + telemetry.json, exit 0/1
// ---------------------------------------------------------------------------
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function req(cands) { for (const m of cands) { try { return require(m); } catch (e) { /* next */ } }
  throw new Error('none of ' + cands.join(', ') + ' resolvable'); }
const { chromium } = req(['playwright-core', '/usr/local/lib/node_modules/playwright-core',
  '/app/node_modules/playwright-core', 'node_modules/playwright-core']);

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
const W = 1280, H = 720;
fs.mkdirSync(OUT, { recursive: true });

const INIT = () => {
  window.__rFrames = 0; window.__rDeltas = []; window.__rLast = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => {
    if (window.__rLast) window.__rDeltas.push(t - window.__rLast);
    if (window.__rDeltas.length > 4000) window.__rDeltas.splice(0, 1000);
    window.__rLast = t; window.__rFrames++; cb(t);
  });
};

const HELPERS = () => {
  const g = () => window.__game;
  window.__st = () => { try { return window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.state() : null; } catch (e) { return { threw: String(e) }; } };
  window.__simTime = () => { try { return g() ? g().time : null; } catch (e) { return null; } };
  window.__frames = () => window.__rFrames || 0;
  window.__deltas = (cap) => (window.__rDeltas || []).slice(-(cap || 600));
  window.__canvasInfo = () => {
    const c = document.querySelector('#game');
    if (!c) return null;
    return { canvas_px: c.width + 'x' + c.height, css_px: window.innerWidth + 'x' + window.innerHeight,
      render_scale: window.innerWidth ? Math.round((c.width / window.innerWidth) * 100) / 100 : null,
      effective_mpix: Math.round((c.width * c.height / 1e6) * 100) / 100 };
  };
  window.__tierLock = () => { try { const x = g().tierLock; return x === undefined ? 'undefined' : (x === null ? null : !!x); } catch (e) { return 'unreadable'; } };
  window.__quality = () => { try { const q = g().quality; return { tier: q.tier, fps: q.fps, grass: q.grass, lowFx: q.lowFx }; } catch (e) { return null; } };
  window.__snap = (label) => { try { const s = g().scene; const out = { meshes: 0, visibleMeshes: 0, groups: [] };
    s.traverse((o) => { if (o.isMesh) { out.meshes++; if (o.visible) out.visibleMeshes++; } });
    s.traverse((o) => { if (o.isGroup && o.name) out.groups.push(o.name); });
    return out; } catch (e) { return { error: String(e) }; } };
  window.__groupStats = (name) => {
    try {
      const root = g().scene; let grp = null;
      root.traverse((o) => { if (!grp && o.name === name) grp = o; });
      if (!grp) return { present: false };
      let meshes = 0, visible = 0, tris = 0, children = 0;
      grp.traverse((o) => { if (o.isMesh) { meshes++; if (o.visible) visible++;
        const geo = o.geometry; if (geo) { const idx = geo.index ? geo.index.count : (geo.attributes && geo.attributes.position ? geo.attributes.position.count : 0);
          tris += Math.floor(idx / 3); } } });
      children = grp.children.length;
      return { present: true, children, meshes, visibleMeshes: visible, triangles: tris };
    } catch (e) { return { present: null, error: String(e) }; }
  };
  window.__census = () => { try { const c = window.__PERF_CENSUS__; return c ? (typeof c === 'function' ? c() : c) : 'ABSENT at this SHA'; } catch (e) { return { error: String(e) }; } };
  window.__proj = (x, y, z) => { try { return window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.worldPos ? window.__WOW_DEBUG__.worldPos(x, y, z) : null : null; } catch (e) { return null; } };
};

let CROP_PROBE_SCALE = null;

function pct(arr, q) { if (!arr || !arr.length) return null; const s = arr.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))]; }

function pacingFrom(deltas) {
  const all = (deltas || []).filter((x) => Number.isFinite(x) && x > 0 && x < 5000);
  if (all.length < 10) return null;
  const over = all.filter((x) => x > 250).length;
  const r = (x) => (x == null ? null : Math.round(x));
  return { frames_sampled: all.length, p50_ms: r(pct(all, 0.5)), p95_ms: r(pct(all, 0.95)),
    worst_ms: r(Math.max.apply(null, all)), over_250ms: over,
    pct_frames_over_250ms: Math.round((over / all.length) * 1000) / 10,
    // Gate (Director, REVIEW_ROUND_1 §7): no more than 5% of frames over 250 ms, so an
    // average cannot hide a strobe. Threshold is stated in the row, not assumed.
    pacing_gate_max_pct: 5, pacing_ok: (over / all.length) * 100 <= 5 };
}

function jpgStats(file) {
  const im = ['magick', 'convert'].find((c) => { try { execSync(c + ' -version', { stdio: 'ignore' }); return true; } catch (e) { return false; } });
  if (!im || !fs.existsSync(file)) return null;
  try {
    const out = execSync(im + ' ' + file + ' -colorspace Gray -format "%[fx:standard_deviation] %[fx:mean] %[fx:minima] %[fx:maxima]" info:',
      { encoding: 'utf8' }).trim().split(/\s+/).map(Number);
    return { std: out[0], mean: out[1], min: out[2], max: out[3] };
  } catch (e) { return { error: String(e) }; }
}

function rgbStats(file) {
  const im = ['magick', 'convert'].find((c) => { try { execSync(c + ' -version', { stdio: 'ignore' }); return true; } catch (e) { return false; } });
  if (!im || !fs.existsSync(file)) return null;
  const fx = (ch) => execSync(im + ' ' + file + ' -channel ' + ch + " -separate +channel -format '%[fx:mean]' info:", { encoding: 'utf8' }).trim();
  try { return { r: +Number(fx('R')).toFixed(4), g: +Number(fx('G')).toFixed(4), b: +Number(fx('B')).toFixed(4) }; }
  catch (e) { return { error: String(e) }; }
}

function cropStats(file, box, tag) {
  const im = ['magick', 'convert'].find((c) => { try { execSync(c + ' -version', { stdio: 'ignore' }); return true; } catch (e) { return false; } });
  if (!im || !fs.existsSync(file)) return null;
  const x0 = box[0], y0 = box[1], w = box[2] - box[0], h = box[3] - box[1];
  // PROBE-SCALE LABEL (the Director's framing guard, and a fair one): a number measured on a crop
  // is valid AS a probe-scale measurement and must never be quoted as "what a player at 1280 sees".
  // So the crop names itself, next to the number, in every scenario that uses this helper.
  CROP_PROBE_SCALE = (w + 'x' + h + ' crop at +' + x0 + '+' + y0 + ' of a 1280x720 still — probe-scale, not a presentation-scale claim');
  const tmp = path.join(OUT, '_crop_' + tag + '.png');
  try {
    execSync(im + ' ' + file + ' -crop ' + w + 'x' + h + '+' + x0 + '+' + y0 + ' +repage ' + tmp);
    const ch = (c) => +Number(execSync(im + ' ' + tmp + ' -channel ' + c + " -separate +channel -format '%[fx:mean]' info:", { encoding: 'utf8' }).trim()).toFixed(4);
    const gray = execSync(im + ' ' + tmp + ' -colorspace Gray -format "%[fx:standard_deviation]" info:', { encoding: 'utf8' }).trim();
    const r = ch('R'), g = ch('G'), b = ch('B');
    return { box: box.join(','), r, g, b, blue_minus_green: +(b - g).toFixed(4), std: +Number(gray).toFixed(4) };
  } catch (e) { return { error: String(e) }; }
  finally { try { fs.existsSync(tmp) && fs.unlinkSync(tmp); } catch (e) {} }
}

async function assertFreshBoot(page) {
  // B13: a run must not inherit a save. Reads/writes counted by the game's own spy.
  let reads = null, writes = null, key = null, prompt = null;
  try {
    const spy = await page.evaluate(() => {
      try {
        const g = window.__game;
        const s = g && g.save ? g.save : null;
        const peek = s && typeof s.peek === 'function' ? s.peek() : null;
        return { peek: peek, has_save: !!s, storage: (() => { try { return Object.keys(localStorage); } catch (e) { return null; } })() };
      } catch (e) { return { error: String(e) }; }
    }).catch((e) => ({ error: String(e) }));
    if (spy && spy.peek) { reads = spy.peek.reads != null ? spy.peek.reads : null; writes = spy.peek.writes != null ? spy.peek.writes : null; }
    key = spy && spy.storage ? spy.storage.indexOf('northshire.save.v1') >= 0 : null;
    prompt = await page.evaluate(() => !!document.querySelector('#save-prompt'));
    const untouched = (!key) && (!prompt) && (writes === 0 || writes === null);
    const enforced = untouched && (reads === 0 || reads === null);
    return { saveIsolation: enforced ? 'enforced' : 'NOT-enforced', reads, writes, save_key_present: key, save_prompt_shown: prompt,
      detail: 'reads ' + reads + ', writes ' + writes + ', key ' + (key ? 'present' : 'absent') + ', #save-prompt ' + (prompt ? 'shown' : 'absent') };
  } catch (e) { return { saveIsolation: 'NOT-ENFORCEABLE', reason: String(e) }; }
}

async function drainSentinels(page) {
  let rows = [];
  try {
    rows = await page.evaluate(() => {
      try { const s = window.__WOW_DEBUG__ && window.__WOW_DEBUG__.sentinels; if (!s) return null;
        const a = typeof s.drain === 'function' ? s.drain() : (Array.isArray(s) ? s.slice() : null);
        return a; } catch (e) { return { error: String(e) }; }
    });
  } catch (e) { rows = { error: String(e) }; }
  if (rows === null) return { sentinels: 'ABSENT (no __WOW_DEBUG__.sentinels at this SHA)', sentinel_rows: [] };
  if (rows && rows.error) return { sentinels: 'drain-failed', sentinel_rows: [], sentinel_error: rows.error };
  const arr = Array.isArray(rows) ? rows : [];
  const bad = arr.filter((r) => r && r.ok === false);
  return { sentinels: arr.length === 0 ? 'present-and-empty' : (bad.length ? bad.length + ' UNHANDLED SEAM(S)' : 'present, all seams handled'),
    sentinel_rows: arr.slice(-40) };
}

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(INIT);
  await ctx.addInitScript(HELPERS);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(URL_, { waitUntil: 'networkidle', timeout: 90000 });
  // rule 1 of this round: dismiss the boot card, then DRIVE frames. A shot taken after a
  // sleep can be the card; a shot taken after N counted frames cannot.
  for (let i = 0; i < 6; i++) {
    const ph = await page.evaluate(() => { const s = window.__st(); return s && s.phase; }).catch(() => null);
    if (ph === 'play') break;
    try { await page.locator('#boot-card .boot-go').first().click({ timeout: 4000 }); }
    catch (e) { try { await page.mouse.click(640, 360); } catch (e2) {} }
    await page.waitForTimeout(500);
  }
  const frames = async (n, capMs) => {
    const s = await page.evaluate(() => window.__frames()); const t = Date.now();
    for (;;) { await page.waitForTimeout(250);
      const f = await page.evaluate(() => window.__frames()).catch(() => s);
      if (f - s >= n) return { got: f - s, ms: Date.now() - t, timed_out: false };
      if (Date.now() - t > (capMs || 90000)) return { got: f - s, ms: Date.now() - t, timed_out: true }; }
  };
  const st = () => page.evaluate(() => window.__st()).catch(() => null);
  const phase = (await st()) ? (await st()).phase : null;
  const bootIso = await assertFreshBoot(page);
  const errorsAtBoot = errors.length;
  const gameErrors = errors.slice(0, errorsAtBoot);

  // provenance: WHICH BYTES am I measuring? (FLEET-7)
  let provenance = null;
  try {
    const html = await page.content();
    const served = Array.from(new Set((html.match(/assets\/index-[A-Za-z0-9_-]+\.js/g) || []).map((m) => m.split('/').pop())));
    let own = []; try { own = fs.readdirSync('/app/dist/assets').filter((f) => /^index-.*\.js$/.test(f)).sort(); } catch (e) {}
    let stamp = null; try { stamp = JSON.parse(fs.readFileSync('/app/SRC_STAMP.json', 'utf8')); } catch (e) {}
    provenance = { served_bundle: served, own_dist_bundle: own,
      served_matches_own_dist: own.length === 0 ? 'unknown (no /app/dist here)'
        : (served.length && served.every((f) => own.indexOf(f) >= 0) ? 'VERIFIED' : 'MISMATCH'),
      src_stamp: stamp, clock: 'presence, clock-independent' };
  } catch (e) { provenance = { error: String(e) }; }

  let RESULT = null;   // each body assigns exactly one verdict object

  // ── B38 (Director, added mid-round). Clicking a corpse at an IN-BOUNDS projected point
  //    does not open the loot window. The trap: the off-window artefact (x=2634 on a 1280
  //    viewport routed to <html>) is real and true, but it explains only ONE of three
  //    symptoms, so it must not be recycled as "the" explanation. This row therefore proves
  //    in-bounds-ness per click and captures the three attributions the Director named:
  //      (1) document.elementFromPoint(x,y) owner, (2) capture-phase taps on window AND the
  //      canvas proving the canvas received it, (3) what the GAME's OWN pick ray returned at
  //      that exact point. (3) is readable: Combat.pick(nx,ny) is TS-private, which is erased
  //      at runtime, and it is a pure raycast against RT.pickables — I call it to READ the
  //      game's verdict, I never inject state.
  //    A fourth possibility the source shows me, which would make the "defect" correct
  //    behaviour: Loot.openLoot() early-returns with a chat 'Empty.' when the corpse is
  //    looted && copper<=0 && drops.length===0. So each attempt records drops/copper/looted/
  //    vanished and the chat log, and the attribution is chosen from evidence, not preference.
  const CV = '#game';
  await page.evaluate(() => {
    // capture-phase taps: nothing in the game can swallow these, and they are removed after.
    window.__tap = { window: [], canvas: [] };
    const rec = (where) => (e) => window.__tap[where].push({
      type: e.type, phase: 'capture', target: (e.target && (e.target.id || e.target.tagName)) || null,
      x: e.clientX, y: e.clientY, isTrusted: !!e.isTrusted, at_wall_ms: Date.now() });
    window.__tapOff = () => {};
    const cvEl = document.querySelector('#game');
    window.addEventListener('pointerdown', rec('window'), true);
    window.addEventListener('click', rec('window'), true);
    if (cvEl) { cvEl.addEventListener('pointerdown', rec('canvas'), true); cvEl.addEventListener('click', rec('canvas'), true); }
  });

  // ── MECHANISM, not just symptom. `corpseAt(id)` has NO distance filter (it only requires
  //    !alive && !vanished), so "the corpse was too far" is refuted by the source and I am not
  //    going to recycle "stale projection" either — this row clicks a point that has demonstrably
  //    stopped moving. What is left is the chain itself: does the click reach Combat's queue,
  //    does handleClicks reach openLoot, does the window open and then get closed? So each link
  //    is wrapped to RECORD and then calls straight through — behaviour unchanged, observability
  //    added, and disclosed here because a wrapped method is a probe on the game's internals.
  const traceInstalled = await page.evaluate(() => {
    window.__trace = [];
    const g = window.__game, out = { loot: false, clicks: false, dom: false };
    try {
      const L = g.loot;
      if (L) {
        const o = L.openLoot.bind(L), c = L.closeLoot ? L.closeLoot.bind(L) : null;
        L.openLoot = (m) => { window.__trace.push({ link: 'openLoot', at: Date.now(), mob: m && m.id,
          drops: m && (m.drops || []).length, copper: m && m.copper, looted: m && m.looted }); return o(m); };
        if (c) L.closeLoot = () => { window.__trace.push({ link: 'closeLoot', at: Date.now() }); return c(); };
        out.loot = true;
      }
    } catch (e) { out.loot_error = String(e); }
    try {
      const C = g.combat;
      if (C && typeof C.handleClicks === 'function') {
        const h = C.handleClicks.bind(C);
        C.handleClicks = () => { const n = (C.ownClicks || []).length;
          if (n) window.__trace.push({ link: 'handleClicks', at: Date.now(), queued_clicks: n });
          return h(); };
        out.clicks = true;
      }
    } catch (e) { out.clicks_error = String(e); }
    try {
      const w = document.querySelector('#loot-window');
      if (w && window.MutationObserver) {
        new MutationObserver(() => window.__trace.push({ link: 'window-class', at: Date.now(), cls: w.className }))
          .observe(w, { attributes: true, attributeFilter: ['class'] });
        out.dom = true;
      }
    } catch (e) { out.dom_error = String(e); }
    return out;
  }).catch((e) => ({ error: String(e) }));

  // A corpse is needed. Real combat first (honest kill), GM kill as a DISCLOSED fallback:
  // this row is about click -> pick -> loot window, not about the kill, but the reader has to
  // know which produced the corpse, so it is recorded per attempt.
  async function acquireCorpse(wanted) {
    const alive = (await st()) || {};
    const mobs = ((alive.mobs || []).filter((m) => m.alive && /kobold|defias|wolf/i.test(m.name || m.kind || '')));
    if (!mobs.length) return null;
    const m = mobs[0];
    await page.evaluate((a) => { window.__WOW_DEBUG__.teleport(a.x + 2.2, a.z + 2.2, { face: [a.x, a.z] }); window.__WOW_DEBUG__.aimAt(a.x, a.z); },
      { x: m.x, z: m.z });
    await frames(3);
    // real combat: click to target, then the SHIPPED keymap (B36: Digit2 = Heroic Strike).
    const sp = await page.evaluate((id) => window.__WOW_DEBUG__.enemyScreenPos(id), m.id).catch(() => null);
    if (sp && sp.x != null && sp.x > 4 && sp.x < W - 4) {
      await page.mouse.click(Math.round(sp.x), Math.round(sp.y));
      await frames(2);
    }
    const t0 = Date.now();
    let dead = false;
    while (Date.now() - t0 < 45000) {
      await page.keyboard.press('Digit2').catch(() => {});      // Heroic Strike, per the shipped map
      await frames(2, 15000);
      const now = (await st()) || {};
      const me = (now.mobs || []).find((x) => x.id === m.id);
      if (!me || me.alive === false) { dead = true; break; }
    }
    let corpse = dead ? m : null;
    if (!corpse) {
      const n = await page.evaluate(() => window.__WOW_DEBUG__.gm.killAll('any')).catch(() => null);
      await frames(4);
      const after = (await st()) || {};
      const c = (after.mobs || []).find((x) => x.alive === false);
      corpse = c || null;
      if (corpse) corpse.gm_assisted = 'gm.killAll returned ' + JSON.stringify(n) + ' (real combat did not produce a corpse in 45 wall-s)';
    }
    return corpse;
  }

  const attempts = [];
  const corpses = [];
  for (let k = 0; k < 3; k++) {
    const c = await acquireCorpse(k);
    if (c) corpses.push(c);
    if (corpses.length >= 2) break;
  }
  // ── POSE SEARCH, because my first pose proved the harness was the problem, not the game.
  //    Standing 2.2 m off a corpse (the kill stance) puts the torso at screen y ≈ 761-850 on a
  //    720-high viewport: it is BELOW the frame, and every one of my attempts was off-bounds for
  //    that reason alone. A corpse at your feet is not clickable and that is not a defect. So I
  //    search stand-off distances until the torso projects into the frame with a 40 px margin,
  //    and only then click — and I record that no in-bounds pose exists if none does.
  const MARGIN = 40;
  const project = (pos, dy) => page.evaluate((a) => {
    const g = window.__game; const v = g.camera.position.clone();
    v.set(a.x, a.y + a.dy, a.z); v.project(g.camera);
    const sx = (v.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-v.y * 0.5 + 0.5) * window.innerHeight;
    const el = document.elementFromPoint(Math.round(sx), Math.round(sy));
    // MARGIN is passed IN, not closed over: page.evaluate serialises the function source, so a
    // host-side const is undefined inside the page and every projection came back null. My first
    // pose-search run "found no in-bounds pose" for exactly this reason — a harness bug dressed
    // up as a finding about the corpse.
    const M = (a && a.margin != null) ? a.margin : 40;
    const inb = sx >= M && sx <= window.innerWidth - M && sy >= M && sy <= window.innerHeight - M;
    const cp = g.camera.position;   // B38: if the follow camera is still lerping, THIS is why
    return { sx: +sx.toFixed(1), sy: +sy.toFixed(1), viewport: window.innerWidth + 'x' + window.innerHeight,
      in_bounds: inb, ndc_y: +v.y.toFixed(3),
      camera: { x: +cp.x.toFixed(3), y: +cp.y.toFixed(3), z: +cp.z.toFixed(3) },
      element_owner: el ? ((el.id ? '#' + el.id : '') + '<' + el.tagName.toLowerCase() + '>') : null,
      owns_is_canvas: !!(el && el.id === 'game') };
  }, { x: pos.x, y: pos.y, z: pos.z, dy, margin: MARGIN }).catch((e) => ({ error: String(e) }));

  // B38 MECHANISM (gameplay-data, and my own first pose confirmed it from the other side):
  //   a projection reads the LIVE camera, but after a teleport the follow camera is still
  //   lerping, so the pixel you computed does not belong to the frame the click is processed
  //   against. Driving N counted frames does not fix it — N frames can all happen mid-lerp.
  //   So: never click a moving point. Resample until the point has stopped (Δ <= 3 px). This
  //   changes no threshold and no expected value: a game that really cannot open a window
  //   still fails this row, it just fails for a reason that is not my own race.
  async function settledProject(pos, dy, maxDelta, tries) {
    maxDelta = maxDelta == null ? 3 : maxDelta; tries = tries || 10;
    const samples = [];
    let prev = await project(pos, dy);
    for (let i = 0; i < tries; i++) {
      await page.waitForTimeout(350);
      const cur = await project(pos, dy);
      const d = (prev.sx != null && cur.sx != null) ? Math.hypot(cur.sx - prev.sx, cur.sy - prev.sy) : null;
      const camD = (prev.camera && cur.camera) ? Math.hypot(cur.camera.x - prev.camera.x, cur.camera.z - prev.camera.z) : null;
      samples.push({ sx: cur.sx, sy: cur.sy, delta_px: d == null ? null : +d.toFixed(2),
        camera_drift_m: camD == null ? null : +camD.toFixed(3), camera_y: cur.camera ? cur.camera.y : null });
      if (d != null && d <= maxDelta) return { settled: true, proj: cur, samples };
      prev = cur;
    }
    return { settled: false, proj: prev, samples };
  }

  for (const c of corpses) {
    // The mob record the GAME uses, so drops/copper/looted/vanished are the real values.
    const info = await page.evaluate((id) => {
      const E = window.__game.enemies; const m = E && typeof E.find === 'function' ? E.find(id) : null;
      if (!m) return { found: false };
      const p = m.pos || (m.object3d && m.object3d.position) || null;
      return { found: true, id: m.id, name: m.name, alive: !!m.alive, state: m.state,
        pos: p ? { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) } : null,
        drops: (m.drops || []).length, copper: m.copper || 0, looted: !!m.looted, vanished: !!m.vanished,
        corpseT: m.corpseT != null ? +Number(m.corpseT).toFixed(1) : null };
    }, c.id).catch((e) => ({ found: false, error: String(e) }));
    if (!info.found || !info.pos) { attempts.push({ corpse_id: c.id, attribution: 'UNMEASURED: corpse record not readable' }); continue; }

    let placed = null;
    const posesTried = [];
    for (const d of [6, 8, 4.5, 10, 12]) {
      for (const ang of [0, 90, 180, 270]) {
        const px = +(info.pos.x + d * Math.cos(ang * Math.PI / 180)).toFixed(2);
        const pz = +(info.pos.z + d * Math.sin(ang * Math.PI / 180)).toFixed(2);
        await page.evaluate((a) => { window.__WOW_DEBUG__.teleport(a.px, a.pz, { face: [a.tx, a.tz] }); window.__WOW_DEBUG__.aimAt(a.tx, a.tz); },
          { px, pz, tx: info.pos.x, tz: info.pos.z });
        await frames(2);
        const pr = await project(info.pos, 0.25);
        posesTried.push({ stand_off_m: d, approach_deg: ang, screen: [pr.sx, pr.sy], in_bounds: !!pr.in_bounds,
          error: pr.error || (pr.sx == null ? 'projection returned no coordinates' : null) });
        if (pr.in_bounds) { placed = { stand_off_m: d, approach_deg: ang, proj: pr }; break; }
      }
      if (placed) break;
    }
    if (!placed) {
      attempts.push({ corpse_id: c.id, corpse: info, attribution: (posesTried.some((x) => x.error)
          ? 'HARNESS: the projection itself failed (' + (posesTried.find((x) => x.error) || {}).error + '), so bounds are unknown'
          : 'NO IN-BOUNDS POSE EXISTS from 4.5-12 m (recorded, not clicked): '
        + 'this corpse never projects into the viewport, so a click cannot be verified in-bounds'),
        poses_tried: posesTried });
      continue;
    }

    // REPEATS, because this row has now produced BOTH answers on the same build from the same
    // driver: one run failed to open the window on a verified in-bounds click, the next opened it.
    // That makes B38 intermittent, and an intermittent defect has to be reported as a RATE, not as
    // whichever run I happened to quote. So each corpse gets several independent clicks, each with
    // its own settle, bounds check, pick read and chain trace.
    // DESIGNED EXPERIMENT, not just a rate. The Director's code read: Combat.ts:326 builds the
    // pick sphere at m.pos.y, and Enemy.ts:206 pins that to terrain height — i.e. the corpse's
    // pick sphere is centred at the FEET with a 0.35 m radius, while my row was aiming at the
    // torso. That predicts something falsifiable: a click aimed at ground height should hit the
    // sphere and open the window far more reliably than one aimed 0.6 m above it. So the three
    // clicks per corpse are deliberately at three heights, and the rate is published PER HEIGHT.
    // If the near-ground height succeeds and the torso height fails, the defect is the sphere's
    // centre, the fix is one line, and "intermittent, cause unknown" becomes a located bug.
    const DY_HEIGHTS = [
      { dy: 0.25, label: 'torso, 0.25 m above the corpse ground point' },
      { dy: 0.6,  label: 'head / high torso, 0.6 m above the ground point' },
      { dy: 0.02, label: 'ground level, 0.02 m — where Combat.ts:326 centres the pick sphere' },
    ];
    for (const T of DY_HEIGHTS) {
      const torso = T.dy;
      const raw = torso === 0.25 ? placed.proj : await project(info.pos, torso);
      const settledRes = await settledProject(info.pos, torso, 3, 10);
      const proj = settledRes.proj || raw;
      if (!proj || proj.error || !proj.in_bounds) { attempts.push({ corpse_id: c.id, torso_dy: torso, screen: [proj && proj.sx, proj && proj.sy],
        attribution: 'OFF-BOUNDS at this torso height (not counted as evidence either way)' }); continue; }
      if (!settledRes.settled) {
        attempts.push({ corpse_id: c.id, corpse: info, torso_dy: torso, screen: [proj.sx, proj.sy],
          settle_samples: settledRes.samples,
          attribution: 'HARNESS (B38 race, not clickable): the projection never settled — the point moved more '
            + 'than 3 px across 10 resamples 350 ms apart, so any click here would be the stale-projection bug' });
        continue;
      }

      // what does the GAME's own pick ray say about this exact point? same conversion as handleClicks
      const gamePick = await page.evaluate((p) => {
        const c = window.__game.combat;
        if (!c || typeof c.pick !== 'function') return { readable: false, note: 'Combat.pick not callable at runtime' };
        const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
        const nx = (p.sx / w) * 2 - 1, ny = -((p.sy / h) * 2 - 1);
        try { const r = c.pick(nx, ny); return { readable: true, nx: +nx.toFixed(4), ny: +ny.toFixed(4), hit: r || null }; }
        catch (e) { return { readable: false, note: 'threw: ' + String(e) }; }
      }, proj).catch((e) => ({ readable: false, note: String(e) }));

      await page.evaluate(() => { window.__tap.window.length = 0; window.__tap.canvas.length = 0; window.__trace.length = 0; });
      const chatBefore = await page.evaluate(() => (document.querySelector('#chat-log') || {}).childElementCount || 0);
      await page.mouse.click(Math.round(proj.sx), Math.round(proj.sy));
      await frames(4);                                   // clicks are QUEUED and drained next frame
      const after = await page.evaluate((cb) => {
        const win = document.querySelector('#loot-window');
        const lines = Array.from(document.querySelectorAll('#chat-log .chat-line, .chat-line')).slice(-6)
          .map((e) => (e.textContent || '').trim().slice(0, 60));
        const s = window.__st();
        return { loot_window_present: !!win, loot_window_visible: !!(win && !win.classList.contains('hidden')),
          loot_window_rows: win ? win.querySelectorAll('.loot-tile').length : 0,
          taps_window: window.__tap.window, taps_canvas: window.__tap.canvas,
          chat_lines_after: lines, chat_grew: ((document.querySelector('#chat-log') || {}).childElementCount || 0) > cb,
          target: s && s.target ? { id: s.target.id, kind: s.target.kind } : null };
      }, chatBefore).catch((e) => ({ error: String(e) }));

      const tr = await page.evaluate(() => (window.__trace || []).slice(-14)).catch(() => []);
      await page.evaluate(() => { const w = document.querySelector('#loot-window'); if (w && !w.classList.contains('hidden')) { try { window.__game.loot.closeLoot(); } catch (e) { w.classList.add('hidden'); } } });
      // The chain, link by link. Exactly one link is the first one that fails, and the row names
      // it instead of calling the whole thing "loot is broken".
      const sawQueue = tr.some((x) => x.link === 'handleClicks');
      const sawOpen = tr.find((x) => x.link === 'openLoot');
      const sawClose = tr.find((x) => x.link === 'closeLoot');
      const classFlips = tr.filter((x) => x.link === 'window-class');
      let mechanism;
      if (!traceInstalled || (!traceInstalled.clicks && !traceInstalled.loot)) mechanism = 'trace not installable at this SHA — chain unobserved (' + JSON.stringify(traceInstalled) + ')';
      else if (!sawQueue) mechanism = 'LINK 1 FAILS: the canvas received the event but Combat.handleClicks never saw a queued click (isCleanClick / queue boundary)';
      else if (!sawOpen) mechanism = 'LINK 2 FAILS: the click was queued and pick returned the corpse, but openLoot was never called';
      else if (sawClose || classFlips.some((x) => /hidden/.test(x.cls || ''))) mechanism = 'LINK 3 FAILS: openLoot ran and something closed/hid the window again (' + JSON.stringify(classFlips.slice(-2)) + ')';
      else mechanism = 'openLoot ran and the window stayed as-is — inspect class trace';

      // attribution — exactly one branch may fire, and the evidence for each is in this row
      let attribution;
      const gotCanvasTap = !!(after.taps_canvas && after.taps_canvas.length);
      if (!gotCanvasTap) attribution = 'HARNESS: the canvas received no event at a point elementFromPoint says it owns';
      else if (!gamePick.readable) attribution = 'PARTIALLY MEASURED: click landed, loot window ' + (after.loot_window_visible ? 'OPENED' : 'did not open') + ', but the game-side pick is unreadable';
      else if (!gamePick.hit) attribution = 'GAME: pick ray returns NOTHING at an in-bounds, canvas-owned point (no candidate within its pick radius)';
      else if (gamePick.hit.type !== 'corpse') attribution = 'GAME: pick resolves to ' + gamePick.hit.type + ' instead of the corpse (pick priority/radius)';
      else if (after.loot_window_visible) attribution = 'PASS: in-bounds click on a corpse opens the loot window';
      else if ((after.chat_lines_after || []).some((t) => /empty/i.test(t))) attribution = 'BY DESIGN: pick hit the corpse, openLoot() refused because it is looted && copper 0 && drops 0 — chat says "Empty."';
      else attribution = 'GAME DEFECT: pick hit the corpse, canvas got the click, window did not open and no "Empty." was said';

      attempts.push({ corpse_id: c.id, corpse: info, stand_off_m: placed.stand_off_m, approach_deg: placed.approach_deg,
        torso_dy: torso, screen: [proj.sx, proj.sy], in_bounds: proj.in_bounds, element_owner: proj.element_owner,
        canvas_owns_point: proj.owns_is_canvas, game_pick: gamePick,
        window_after: { present: after.loot_window_present, visible: after.loot_window_visible, tiles: after.loot_window_rows },
        projection_settled: settledRes.settled, settle_samples: settledRes.samples.slice(-4),
        chain_trace: tr, failing_link: mechanism,
        canvas_received_click: gotCanvasTap, canvas_taps_n: (after.taps_canvas || []).length,
        window_taps_n: (after.taps_window || []).length, chat_after: (after.chat_lines_after || []).slice(-3),
        target_after: after.target, attribution });
      attempts[attempts.length - 1].aimed_at = T.label;
      // deliberately NO break here: the first run of this row answered PASS and the run before it
      // answered GAME DEFECT on the same build, so a rate is the only honest output and a rate
      // needs every click, not the first one that agrees with me.
    }
    await frames(2);
  }

  // CONTROL: the E-interact path (Combat.interactNearest -> nearestCorpse(3.4) -> openLoot).
  // If E opens the window and a verified in-bounds click does not, the click->pick path is
  // the suspect, and that distinction is the whole point of the row.
  let control = null;
  if (corpses.length) {
    const c = corpses[0];
    const cp = await page.evaluate((id) => {
      const E = window.__game.enemies; const m = E && typeof E.find === 'function' ? E.find(id) : null;
      const p = m && (m.pos || (m.object3d && m.object3d.position));
      return p ? { x: +p.x.toFixed(2), z: +p.z.toFixed(2) } : null;
    }, c.id).catch(() => null);
    if (cp) {
      await page.evaluate((a) => { window.__WOW_DEBUG__.teleport(a.x + 1.2, a.z + 1.2, { face: [a.x, a.z] }); window.__WOW_DEBUG__.aimAt(a.x, a.z); }, cp);
    }
    await frames(3);
    await page.keyboard.press('KeyE');
    await frames(4);
    control = await page.evaluate((cpos) => {
      const win = document.querySelector('#loot-window');
      const lines = Array.from(document.querySelectorAll('#chat-log .chat-line, .chat-line')).slice(-4)
        .map((e) => (e.textContent || '').trim().slice(0, 60));
      const p = window.__game.player;
      const d = (p && cpos) ? Math.hypot(p.position.x - cpos.x, p.position.z - cpos.z) : null;
      return { key: 'KeyE (Combat.interactNearest -> nearestCorpse(3.4) -> openLoot)',
        player_to_corpse_m: d == null ? null : +d.toFixed(2),
        within_the_3_4m_seam_radius: d == null ? null : d <= 3.4,
        window_visible: !!(win && !win.classList.contains('hidden')), chat: lines };
    }, cp).catch((e) => ({ error: String(e) }));
    if (!cp) control = { unmeasurable: 'corpse position unreadable, so the E control has no pose' };
  }

  // The headline sentence is derived from the counts by one function, so it cannot drift out of
  // agreement with them (an earlier draft of this block was a nested ternary I could not balance).
  const firstFailure = (kind) => (attempts.find((x) => String(x.attribution).indexOf(kind) === 0) || {});
  function readingOf(evid, passN, defectN, harnessN) {
    const link = firstFailure('GAME DEFECT').failing_link || firstFailure('GAME').failing_link || 'unnamed';
    if (passN > 0 && defectN > 0) return 'INTERMITTENT DEFECT CONFIRMED: ' + defectN + ' failure(s) and '
      + passN + ' success(es) on clicks that are all in-bounds, canvas-owned, settled and pick-confirmed. '
      + 'Reported as a rate. Failing link on the failures: ' + link;
    if (defectN > 0) return 'LIVE DEFECT reproduced on a verified in-bounds, canvas-owned, pick-confirmed point; failing link: ' + link;
    if (passN > 0) return 'in-bounds click OPENS the window on every verified click in this sandbox';
    if (harnessN > 0) return 'UNMEASURABLE, attribution=harness';
    if (evid.length === 0) return 'PARTIALLY MEASURED — no verified in-bounds click obtained, see per-attempt fields';
    return 'PARTIALLY MEASURED — see per-attribution fields';
  }

  const evid = attempts.filter((a) => a.in_bounds && a.attribution);
  const passN = evid.filter((a) => /^PASS/.test(a.attribution)).length;
  const defectN = evid.filter((a) => /^GAME/.test(a.attribution)).length;
  const harnessN = evid.filter((a) => /^HARNESS/.test(a.attribution)).length;
  RESULT = {
    ok: !!(provenance && provenance.served_matches_own_dist !== 'MISMATCH' && gameErrors.length === 0),
    verdict_class: 'b38_corpse_loot',
    gate: {
      statement: 'an in-bounds click on a corpse opens the loot window',
      in_bounds_attempts: evid.length, opened_window: passN, game_side_failures: defectN, harness_failures: harnessN,
      rate_by_aim_height: (function () {
        const by = {};
        for (const a of evid) {
          const k = a.aimed_at || 'unlabelled';
          by[k] = by[k] || { verified_clicks: 0, opened: 0, failed: 0 };
          by[k].verified_clicks++;
          if (/^PASS/.test(String(a.attribution))) by[k].opened++;
          else if (/^GAME/.test(String(a.attribution))) by[k].failed++;
        }
        return by;
      })(),
      mechanism_test: (function () {
        const okAt = (dy) => evid.some((a) => a.torso_dy === dy && /^PASS/.test(String(a.attribution)));
        const badAt = (dy) => evid.some((a) => a.torso_dy === dy && /^GAME/.test(String(a.attribution)));
        if (okAt(0.02) && badAt(0.6)) return 'CONFIRMED: the ground-level aim (where the pick sphere is centred) opens the window while a torso/head aim fails — the sphere centre is the defect, and the fix is to centre it on the corpse or widen it, not to keep clicking lower.';
        if (badAt(0.02) && okAt(0.6)) return 'REFUTED, and inverted: ground level fails where torso succeeds.';
        if (badAt(0.02) && badAt(0.6) && !okAt(0.25)) return 'fails at every height for this corpse — not a sphere-height effect';
        return 'inconclusive in this sandbox: heights do not separate cleanly, the other sandboxes carry the rate';
      })(),
      rate: evid.length ? (passN + '/' + evid.length + ' verified in-bounds clicks opened the window') : 'no verified in-bounds click obtained',
      intermittency: (passN > 0 && defectN > 0)
        ? 'INTERMITTENT: the same verified click both opened and failed to open the window on the same build. '
          + 'Reported as a rate; a single run of either sign is not a verdict.'
        : (evid.length >= 2 ? 'consistent across ' + evid.length + ' verified clicks in this sandbox (see the other sandbox for the fleet-level rate)' : 'single sample'),
      // The Director's own instruction: not PASS while the trio still fails, not a game FAIL
      // without a click verified inside the viewport. So the row says "partially measured"
      // whenever the three attributions are not all present.
      fully_attributed: evid.length > 0 && evid.every((a) => a.element_owner && a.canvas_received_click && a.game_pick && a.game_pick.readable),
      reading: readingOf(evid, passN, defectN, harnessN),

    },
    attempts, control_e_interact: control,
    refuted_suspects_not_retested: ['DOM occlusion (canvas owns 4747/4800 sampled px, #ui-root pointer-events:none)',
      'forma props intercepting the ray (registerPickable only from Npc/Enemy/Loot)',
      'crate-over-corpse pick priority', 'off-viewport click routing (true, but explains one symptom only)'],
    method_note: 'Combat.pick is TS-private, erased at runtime, and a pure raycast against RT.pickables: '
      + 'called to READ the game\'s verdict at the identical nx/ny handleClicks would use. No state was injected.',
  };

  await page.screenshot({ path: path.join(OUT, 'context.jpg'), type: 'jpeg', quality: 90 });
  const sent = await drainSentinels(page);
  const out = Object.assign({ scenario: 'b38_loot', url: URL_, phase, provenance,
    save_isolation: bootIso.saveIsolation, save_isolation_detail: bootIso.detail || bootIso.reason || null,
    canvas: await page.evaluate(() => window.__canvasInfo()),
    clock_legend: { wall: 'Date.now ms', sim: 'game.time', frames: 'counted rAF frames' },
    errors_from_game_before_qa: gameErrors, errors_all: errors.slice(0, 40),
    duration_s_wall: Math.round((Date.now() - t0) / 100) / 10 }, sent, RESULT);
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(out, null, 2));
  await browser.close();
  console.log(JSON.stringify(out).slice(0, 20000));
  process.exit(RESULT && RESULT.ok ? 0 : 1);
})().catch((e) => {
  const msg = { scenario: 'b38_loot', ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch (x) {}
  console.log(JSON.stringify(msg)); process.exit(1);
});
