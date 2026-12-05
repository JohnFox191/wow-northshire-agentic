// scenario_lib.cjs — shared helpers for the Daytona QA scenario fleet (combat/mob/flee).
// ---------------------------------------------------------------------------
// THE RULE THIS FILE EXISTS FOR: do not copy the launch/boot/bus plumbing five
// times. The rule it has to live with: run_playtest.py uploads ONLY the single
// scenario file, renamed to /app/scenario.cjs, so a scenario can never
// `require('./scenario_lib.cjs')` and expect it to exist in the sandbox.
//
// So this module is the CANONICAL copy (importable from the host repo, e.g. by
// tools/qa/*.cjs drivers and future scenarios that run in-tree), and each
// sandbox scenario embeds the same code as a compact "inline helpers" block.
// The block is deliberately small (~110 lines) and byte-identical in behaviour;
// change it here AND there, or the fleet silently diverges.
//
// What lives here (all tolerant: a missing debug surface is DATA, not a crash):
//   launch()             chromium + SwiftShader + rAF frame counter + error taps
//   waitReady(page)      waits for window.__game (bus) and __WOW_DEBUG__.state
//   dismissCard(page)    #boot-card .boot-go, falling back to a canvas click
//   waitForPlay(page)    __WOW_DEBUG__.state().phase === 'play'
//   busTap(page, evs)    subscribes to the real game bus, records sanitized rows
//   readBus(page)        pulls the recorded rows back out to node
//   stateOf(page)        __WOW_DEBUG__.state() (subset-safe)
//   findMob(page, spec)  nearest alive mob by kind / name regex
//   targetMob(page, id)  Tab-cycle, then projected world-click fallback
//   ensureAutoAttack()   Digit1 toggles, so only press when it is OFF
//   fpsMark / fpsFromSegments   honest rAF fps that excludes screenshot stalls
//   floaterCount / chatLines    DOM evidence (damage floaters, chat log)
//   snap(page, name)     jpg screenshot + ImageMagick pixel stats
//   median / finish      telemetry.json + the ONE JSON line + exit code
// ---------------------------------------------------------------------------
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// playwright-core lives in /app/node_modules in the sandbox, globally on the host.
function loadPlaywright() {
  for (const m of ['playwright-core', '/app/node_modules/playwright-core', '/usr/local/lib/node_modules/playwright-core']) {
    try { return require(m); } catch (e) { /* next candidate */ }
  }
  throw new Error('playwright-core not resolvable (tried /app/node_modules and global)');
}
const { chromium } = loadPlaywright();

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
const ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'];

const num = (v) => (typeof v === 'number' && isFinite(v) ? Math.round(v * 100) / 100 : null);
const median = (a) => {
  const v = (a || []).filter((x) => typeof x === 'number' && isFinite(x)).sort((x, y) => x - y);
  if (!v.length) return null;
  const h = v.length >> 1;
  return v.length % 2 ? v[h] : Math.round(((v[h - 1] + v[h]) / 2) * 100) / 100;
};

/** chromium + SwiftShader (CPU WebGL2), rAF counter installed BEFORE the game scripts run. */
async function launch() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true, args: ARGS,
  });
  const W = parseInt(process.env.VIEWPORT_W || '1280', 10) || 1280;
  const H = parseInt(process.env.VIEWPORT_H || '720', 10) || 720;
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(() => {
    window.__qaFrames = 0;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => raf((t) => { window.__qaFrames++; cb(t); });
  });
  const page = await ctx.newPage();
  const errors = collectConsoleErrors(page);
  return { browser, page, errors };
}

/** True once the game (bus) and the playtest surface are both up. Records what is missing. */
async function waitReady(page, timeout = parseInt(process.env.GAME_WAIT_MS || '45000', 10) || 45000) {
  const r = { game: false, bus: false, debug: false, version: null, waited_ms: 0 };
  const t0 = Date.now();
  try {
    await page.waitForFunction(() => !!(window.__game && window.__game.bus), null, { timeout });
    r.game = true; r.bus = true;
  } catch (e) { r.game_error = String(e).slice(0, 160); }
  try {
    await page.waitForFunction(() => !!(window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state), null, { timeout: Math.min(timeout, 15000) });
    r.debug = true;
  } catch (e) { r.debug_error = String(e).slice(0, 160); }
  r.version = await safeEval(page, () => (window.__northshire && window.__northshire.version) || null);
  r.debug_keys = await safeEval(page, () => Object.keys(window.__WOW_DEBUG__ || {}));
  r.waited_ms = Date.now() - t0;
  return r;
}

/** The parchment gate: click the real button, fall back to a raw canvas click. */
async function dismissCard(page) {
  const r = { present: null, method: null };
  r.present = await safeEval(page, () => {
    const c = document.getElementById('boot-card');
    return !!c && !c.classList.contains('done');
  });
  try {
    const btn = await page.$('#boot-card .boot-go');
    if (btn) { await btn.click({ timeout: 4000 }); r.method = 'boot-go'; }
  } catch (e) { r.boot_go_error = String(e).slice(0, 160); }
  if (!r.method) { await page.mouse.click(640, 360); r.method = 'canvas-center'; }
  return r;
}

/** phase flips to 'play' when the card is dismissed; a missing surface is tolerated. */
async function waitForPlay(page, timeout = 15000) {
  const r = { phase: null, play: false };
  try {
    await page.waitForFunction(() => {
      const d = window.__WOW_DEBUG__;
      if (!d || !d.state) return true;           // no surface → nothing to wait on
      const s = d.state();
      return !!s && s.phase !== 'boot';
    }, null, { timeout });
    r.play = true;
  } catch (e) { r.phase_error = String(e).slice(0, 160); }
  const s = await safeEval(page, () => (window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().phase) || null);
  if (isErr(s) || !s) r.no_surface = true;            // nothing to read: say so, don't fake 'play'
  else r.phase = s;
  return r;
}

/** Subscribe to the REAL bus. Rows are reduced to primitives on the page side —
 *  payloads carry THREE.Vector3 / MobHandle refs that would never survive serialization. */
async function busTap(page, events) {
  return page.evaluate((evs) => {
    const g = window.__game;
    if (!g || !g.bus || typeof g.bus.on !== 'function') return false;
    if (window.__qaBusTap) return true;
    const rec = { t0: performance.now(), counts: {}, rows: {} };
    const n = (v) => (typeof v === 'number' && isFinite(v) ? Math.round(v * 100) / 100 : null);
    const sane = (name, p) => {
      const o = { t: Math.round(performance.now() - rec.t0) };
      if (!p || typeof p !== 'object') return o;
      const put = (k) => { const v = p[k]; if (typeof v === 'number' || typeof v === 'boolean') o[k] = typeof v === 'number' ? n(v) : v; else if (typeof v === 'string') o[k] = v.slice(0, 160); };
      put('source'); put('hit'); put('crit'); put('overkill'); put('amount'); put('total');
      put('level'); put('count'); put('copper'); put('inCombat'); put('kind'); put('npcId');
      put('channel'); put('line'); put('text'); put('reason');
      if (p.pos && typeof p.pos.x === 'number') { o.x = n(p.pos.x); o.z = n(p.pos.z); }
      if (p.target && typeof p.target === 'object') {
        o.target = { id: p.target.id, kind: p.target.kind, name: p.target.name, hp: n(p.target.hp), maxHp: n(p.target.maxHp) };
      }
      if (p.item && typeof p.item === 'object') { o.item = p.item.id || p.item.name; o.item_name = p.item.name; }
      return o;
    };
    for (const name of evs) {
      g.bus.on(name, (p) => {
        rec.counts[name] = (rec.counts[name] || 0) + 1;
        const rows = rec.rows[name] || (rec.rows[name] = []);
        if (rows.length < 500) rows.push(sane(name, p));
      });
    }
    window.__qaBus = rec; window.__qaBusTap = true;
    return true;
  }, events);
}

async function readBus(page) {
  return safeEval(page, () => (window.__qaBus
    ? { counts: window.__qaBus.counts, rows: window.__qaBus.rows, ms: Math.round(performance.now() - window.__qaBus.t0) }
    : null));
}

/** Cheap in-loop poll: counts only (rows can run to 500 entries per event). */
const busCounts = (page) => safeEval(page, () => (window.__qaBus && window.__qaBus.counts) || null);

/** evaluate that never throws — a missing debug surface is recorded, not fatal. */
async function safeEval(page, fn, arg) {
  try { return await page.evaluate(fn, arg); } catch (e) { return { __eval_error: String(e).slice(0, 200) }; }
}

const isErr = (v) => v && typeof v === 'object' && v.__eval_error;

/** __WOW_DEBUG__.state() trimmed to what a scenario actually reports on. */
async function stateOf(page) {
  return safeEval(page, () => {
    const d = window.__WOW_DEBUG__;
    if (!d || !d.state) return null;
    const s = d.state();
    return {
      version: s.version, phase: s.phase, fps: s.fps, quality: s.quality,
      player: s.player, combat: s.combat, target: s.target, stats: s.stats,
      money: s.money, quests: (s.quests || []).map((q) => `${q.internal}:${q.status}`),
      bag: (s.bag || []).length, npcs: (s.npcs || []).length, mobs: (s.mobs || []).length,
      mobs_alive: (s.mobs || []).filter((m) => m.alive).length,
    };
  });
}

/** Nearest alive mob matching {kinds:[MobKind], name:/re/i}; optionally biased to a landmark. */
async function findMob(page, spec) {
  const v = await safeEval(page, (s) => {
    const d = window.__WOW_DEBUG__;
    if (!d || !d.mobs) return null;
    const kinds = s.kinds || [];
    const re = s.name_re ? new RegExp(s.name_re, 'i') : null;
    let ms = (d.mobs() || []).filter((m) => m.alive && (kinds.indexOf(m.kind) >= 0 || (re && re.test(m.name))));
    if (!ms.length) return null;
    if (typeof s.bias_x === 'number') {
      ms = ms.slice().sort((a, b) => Math.hypot(a.x - s.bias_x, a.z - s.bias_z) - Math.hypot(b.x - s.bias_x, b.z - s.bias_z));
    } else {
      ms = ms.slice().sort((a, b) => a.dist - b.dist);
    }
    const out = ms[0];
    out.n_matching = ms.length;
    return out;
  }, { kinds: spec.kinds || [], name_re: spec.name_re || null, bias_x: spec.bias_x, bias_z: spec.bias_z });
  return isErr(v) ? { search_error: v.__eval_error } : (v || null);
}

/** nearestList cross-check (the surface's `kind` field is the MOB STATE, so match on name). */
async function nearestList(page, radius, nameRe) {
  const v = await safeEval(page, ([r, re]) => {
    const d = window.__WOW_DEBUG__;
    if (!d || !d.nearestList) return null;
    const rx = new RegExp(re, 'i');
    return (d.nearestList(r) || []).filter((e) => rx.test(e.name) || rx.test(e.kind)).slice(0, 8);
  }, [radius, nameRe]);
  return isErr(v) ? null : v;
}

/** Stand `gap` metres from (x,z) on the far side from `from`, and face the mob. */
async function stepUpTo(page, mob, from, gap) {
  const v = await safeEval(page, ([m, f, g]) => {
    const d = window.__WOW_DEBUG__;
    if (!d || !d.teleport) return null;
    let dx = (f && typeof f.x === 'number' ? f.x : m.x + 1) - m.x;
    let dz = (f && typeof f.z === 'number' ? f.z : m.z + 1) - m.z;
    const len = Math.hypot(dx, dz) || 1;
    const px = m.x + (dx / len) * g, pz = m.z + (dz / len) * g;
    d.teleport(px, pz);
    if (d.aimAt) d.aimAt(m.x, m.z);
    const st = d.state ? d.state().player : null;
    return { teleported_to: { x: Math.round(px * 10) / 10, z: Math.round(pz * 10) / 10 }, player: st ? { x: st.x, z: st.z } : null };
  }, [mob, from || null, gap]);
  return isErr(v) ? { teleport_error: v.__eval_error } : v;
}

/** Tab-cycle onto the mob; if Tab lands elsewhere, world-click its projected torso. */
async function targetMob(page, want, tries) {
  const vp = page.viewportSize() || { width: 1280, height: 720 };
  const out = { method: null, tabs: 0, target: null, click: null };
  for (let i = 0; i < (tries || 4); i++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(260);
    out.tabs++;
    const t = await safeEval(page, () => {
      const d = window.__WOW_DEBUG__;
      return d && d.state ? d.state().target : null;
    });
    if (isErr(t)) break;
    out.target = t;
    if (t && (t.id === want.id || t.kind === want.kind)) { out.method = 'Tab'; return out; }
  }
  const sp = await safeEval(page, (id) => {
    const d = window.__WOW_DEBUG__;
    return d && d.enemyScreenPos ? d.enemyScreenPos(id) : null;
  }, want.id);
  if (!isErr(sp) && sp && sp.inFront && sp.x > 4 && sp.y > 4 && sp.x < vp.width - 4 && sp.y < vp.height - 4) {
    await page.mouse.click(Math.round(sp.x), Math.round(sp.y));
    await page.waitForTimeout(320);
    out.click = { x: Math.round(sp.x), y: Math.round(sp.y) };
    const t = await safeEval(page, () => {
      const d = window.__WOW_DEBUG__;
      return d && d.state ? d.state().target : null;
    });
    if (!isErr(t)) out.target = t;
    if (out.target && (out.target.id === want.id || out.target.kind === want.kind)) out.method = 'world-click';
    else if (out.target && !out.method) out.method = 'world-click(wrong-target)';
  }
  return out;
}

/** '1' TOGGLES auto-attack and it ships ON, so pressing it unconditionally turns combat off. */
async function ensureAutoAttack(page) {
  const read = async () => {
    const v = await safeEval(page, () => {
      const d = window.__WOW_DEBUG__;
      if (!d || !d.state) return null;
      const s = d.state();
      return { combat: s.combat, target: s.target };
    });
    return isErr(v) ? null : v;
  };
  const before = await read();
  let presses = 0;
  const autoBefore = before && before.combat ? before.combat.autoAttack : null;
  if (autoBefore !== true) { await page.keyboard.press('Digit1'); presses++; }
  await page.waitForTimeout(220);
  let after = await read();
  if (after && after.combat && after.combat.autoAttack === false) { await page.keyboard.press('Digit1'); presses++; await page.waitForTimeout(220); after = await read(); }
  return {
    digit1_presses: presses,
    auto_attack_before: autoBefore,
    auto_attack_after: after && after.combat ? after.combat.autoAttack : null,
    fighting_after: after && after.combat ? after.combat.fighting : null,
    combat_after: after ? after.combat : null,
    target_after: after ? after.target : null,
  };
}

/** Make sure the mob is actually IN the frame before an evidence shot. aimAt only
 *  sets yaw, so after a teleport onto steep ground the follow-cam can be staring at
 *  empty sky (measured at koboldCampA: the whole camp frame came back sky). RMB drag
 *  IS the game's orbit control, so orbit it like a player would, up to 3 times, and
 *  record what the camera did — an unframed shot is reported, never quietly shipped. */
async function frameTarget(page, want) {
  const vp = page.viewportSize() || { width: 1280, height: 720 };
  const read = () => safeEval(page, (id) => {
    const d = window.__WOW_DEBUG__;
    return d && d.enemyScreenPos ? d.enemyScreenPos(id) : null;
  }, want.id);
  const framed = (s) => !isErr(s) && !!s && s.inFront && s.x > vp.width * 0.12 && s.x < vp.width * 0.88
    && s.y > vp.height * 0.15 && s.y < vp.height * 0.85;
  const first = await read();
  let sp = first;
  const trail = [];
  for (let k = 0; k < 3 && !framed(sp); k++) {
    await page.mouse.move(Math.round(vp.width / 2), Math.round(vp.height / 2));
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(Math.round(vp.width / 2), Math.round(vp.height / 2 + (k % 2 ? -110 : 110)), { steps: 8 });
    await page.mouse.up({ button: 'right' });
    await page.waitForTimeout(700);
    sp = await read();
    trail.push(isErr(sp) ? 'eval_error' : { orbit: k + 1, x: sp && sp.x, y: sp && sp.y, inFront: !!(sp && sp.inFront) });
  }
  return { initial: isErr(first) ? null : first, framed: framed(sp),
    final: isErr(sp) ? null : sp, orbits: trail.length, trail };
}
const fpsMark = (page) => safeEval(page, () => ({ f: window.__qaFrames || 0, t: performance.now() }));
/** Sum of non-screenshot segments — a SwiftShader screenshot costs ~1 s of wall time. */
function fpsFromSegments(segs) {
  let f = 0, s = 0;
  for (const [a, b] of segs) {
    if (!a || !b || isErr(a) || isErr(b)) continue;
    const dt = (b.t - a.t) / 1000, df = b.f - a.f;
    if (dt > 0.05 && df >= 0) { f += df; s += dt; }
  }
  return s > 0.2 ? { fps: Math.round((f / s) * 10) / 10, measured_s: Math.round(s * 10) / 10, frames: f } : { fps: null, measured_s: Math.round(s * 10) / 10, frames: f };
}

const floaterCount = (page) => safeEval(page, () => document.querySelectorAll('#floaters .floater, .floater').length);
const chatLines = (page) => safeEval(page, () => Array.from(document.querySelectorAll('#chat-log .chat-line')).slice(-12).map((e) => String(e.textContent || '').slice(0, 160)));

function pickIm() {
  for (const bin of ['magick', 'convert']) {
    try { execSync(`command -v ${bin}`, { stdio: 'ignore' }); return bin; } catch (e) { /* next */ }
  }
  return null;
}
function pixelStats(im, file) {
  if (!im) return null;
  try {
    const r = execSync(`${im} ${file} -colorspace Gray -format "%[fx:standard_deviation] %[fx:minima] %[fx:maxima] %[fx:mean]" info:`)
      .toString().trim().split(/\s+/).map((x) => parseFloat(x) || 0);
    return { std: r[0], min: r[1], max: r[2], mean: r[3], spread: Math.round((r[2] - r[1]) * 1000) / 1000 };
  } catch (e) { return { stats_error: String(e).slice(0, 120) }; }
}

/** ONE jpg evidence frame + its pixel stats (evidence a human reviewer can open). */
async function snap(page, name) {
  const file = path.join(OUT, `${name}.jpg`);
  const r = { file: `${name}.jpg`, exists: false };
  try {
    await page.screenshot({ path: file, type: 'jpeg', quality: 88 });
    r.exists = fs.existsSync(file);
    if (r.exists) r.bytes = fs.statSync(file).size;
    r.pixels = pixelStats(pickIm(), file);
  } catch (e) { r.error = String(e).slice(0, 200); }
  return r;
}

/** telemetry.json + the single JSON line the pipeline parses + the exit code. */
function finish(summary, code) {
  try {
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  } catch (e) { /* artifacts are best-effort; the line still has to print */ }
  console.log(JSON.stringify(summary));
  process.exit(code === undefined ? (summary.ok ? 0 : 1) : code);
}

function bail(err, scenario) {
  const msg = { scenario, ok: false, error: String((err && err.stack) || err) };
  try { finish(msg, 1); } catch (e) { console.log(JSON.stringify(msg)); process.exit(1); }
}

/** The driver every sandbox scenario embeds: run the body, retry ONCE if the
 *  browser itself dies, never retry an honest ok:false (that is a result, not a flake). */
async function runWithRetry(runBody, scenario) {
  const attempts = parseInt(process.env.ATTEMPTS || '2', 10) || 2;
  const t0 = Date.now();
  const dead = [];
  let summary = null;
  for (let a = 1; a <= attempts; a++) {
    const { browser, page, errors } = await launch();
    try {
      summary = await runBody(browser, page, errors, a);
      break;
    } catch (e) {
      dead.push({ attempt: a, error: String((e && e.stack) || e).split('\n').slice(0, 3).join(' | '), at_ms: Date.now() - t0 });
      if (a < attempts) await new Promise((r) => setTimeout(r, 2500));
    } finally {
      try { await browser.close(); } catch (e) { /* already gone */ }
    }
  }
  if (!summary) summary = { scenario, ok: false, error: `all ${attempts} attempts died`, attempts: dead };
  else if (dead.length) summary.attempts_before = dead;
  summary.total_wall_s = Math.round((Date.now() - t0) / 100) / 10;
  finish(summary);
}

/** Clean rAF fps window of `ms` — the simple form. When a screenshot sits INSIDE the
 *  window (its ~1 s SwiftShader stall would dilute the number), use fpsMark +
 *  fpsFromSegments over segments instead; that is what the combat scenarios do. */
async function sampleFps(page, ms = 10000) {
  const a = await fpsMark(page);
  await page.waitForTimeout(ms);
  const b = await fpsMark(page);
  return fpsFromSegments([[a, b]]);
}

/** writeTelemetry(OUT, obj) — telemetry.json without printing/exiting (finish() does both). */
function writeTelemetry(dir, obj) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'telemetry.json'), JSON.stringify(obj, null, 2));
    return true;
  } catch (e) { return false; }
}

/** Attach the error taps BEFORE navigating; returns the sink the scenario reports. */
function collectConsoleErrors(page, sink) {
  const errors = sink || { page: [], console: [] };
  page.on('pageerror', (e) => errors.page.push(String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')));
  page.on('console', (m) => { if (m.type() === 'error') errors.console.push(String(m.text()).slice(0, 300)); });
  page.on('crash', () => errors.page.push('PAGE CRASH (renderer died)'));
  return errors;
}

/* ── Boot isolation (B13 save system) ─────────────────────────────────────────
   assertFreshBoot is the verbatim helper authored by `ui-vfx-contract` and
   relayed by the Director in docs/QA_BOOT_HELPER.md (spec: docs/SAVE_WIRING_REQUEST.md
   §4). Kept here as the canonical shared copy for this lane; copied without edits so
   the fleet and tools/lib can never drift on what "isolated boot" means.
   saveIsolation is THREE-VALUED: 'enforced' | 'NOT-ENFORCEABLE' | 'violated'.
   'violated' is a real failure; 'NOT-ENFORCEABLE' means the build predates B13 and
   must never be rolled up as a pass. */
async function assertFreshBoot(page, { saveScenario = false } = {}) {
  const p = await page.evaluate(() => {
    const dbg = window.__WOW_DEBUG__;
    const has = !!(dbg && dbg.save && typeof dbg.save.peek === 'function');
    if (!has) return { has: false };
    let ignored = null, err = null;
    try { ignored = dbg.save.peek().ignored; } catch (e) { err = String((e && e.message) || e); }
    return { has: true, ignored, err, prompt: document.querySelector('#save-prompt') !== null };
  });
  if (!p.has) {
    return saveScenario
      ? { ok: false, reason: 'save scenario needs the save surface; __WOW_DEBUG__.save.peek missing (pre-B13 build)', saveIsolation: 'NOT-ENFORCEABLE' }
      : { ok: true, reason: 'save-isolation: NOT-ENFORCEABLE (pre-B13 build)', saveIsolation: 'NOT-ENFORCEABLE' };
  }
  if (p.err) return { ok: false, reason: 'save.peek() threw: ' + p.err, saveIsolation: 'violated' };
  if (typeof p.ignored !== 'boolean') return { ok: false, reason: 'peek().ignored not a strict boolean: ' + JSON.stringify(p.ignored), saveIsolation: 'violated' };
  if (saveScenario) {
    return p.ignored === false
      ? { ok: true, reason: 'persistence armed; prompt ownership with SavePrompt', saveIsolation: 'enforced' }
      : { ok: false, reason: 'save scenario booted but peek().ignored === true', saveIsolation: 'violated' };
  }
  const ok = p.ignored === true && !p.prompt;
  return ok
    ? { ok: true, reason: 'nosave=1 honoured: ignored===true, no #save-prompt node', saveIsolation: 'enforced' }
    : { ok: false, reason: 'boot isolation broken: ignored=' + JSON.stringify(p.ignored) + ', #save-prompt present=' + p.prompt, saveIsolation: 'violated' };
}

/** Append boot params to a base URL without ever producing `?a=1?b=2`. */
function withQuery(base, qs) {
  if (!qs) return base;
  return base + (base.includes('?') ? '&' : '?') + qs;
}
/** The non-save boot URL: fleet rule is that every scenario but the save one uses it. */
const freshBootUrl = (base) => withQuery(base, 'nosave=1');


// drainSentinels — reads the ui-vfx-contract gm-seam sentinel ring at teardown and
// classifies it WITHOUT letting it change the scenario verdict: a scenario that passed
// while seams were missing passed against a smaller game than intended, and that belongs
// in the artifact as data (same force-present discipline as save_isolation).
// NOT-ENFORCEABLE means the ring itself does not exist at this SHA, which is different
// from "present and empty" and different again from "a seam was missing".
async function drainSentinels(page) {
  try {
    const r = await page.evaluate(() => {
      const d = window.__WOW_DEBUG__;
      if (!d || !Array.isArray(d.sentinels)) return { present: false, rows: [] };
      return { present: true, rows: d.sentinels.map((s) => ({ ok: !!(s && s.ok), reason: s && s.reason, seam: s && s.seam, fellBackTo: s && s.fellBackTo || null })) };
    });
    if (!r.present) return { sentinels: 'NOT-ENFORCEABLE (no __WOW_DEBUG__.sentinels at this SHA)', sentinel_rows: [] };
    const bad = (r.rows || []).filter((x) => x && (!x.ok || x.reason === 'seam-missing' || x.reason === 'seam-threw'));
    return {
      sentinels: bad.length ? 'GAPS (' + bad.length + ' of ' + r.rows.length + ')' : (r.rows.length ? 'clean' : 'present-and-empty'),
      sentinel_rows: r.rows, sentinel_gaps: bad,
    };
  } catch (e) { return { sentinels: 'harvest-failed: ' + String((e && e.message) || e).slice(0, 120), sentinel_rows: [] }; }
}


/* ── FLEET-7 provenance check ───────────────────────────────────────────────
   fleet.py used to hand every row of a mixed-SHA wave the SAME source tarball
   (build_tarball wrote a fixed filename into one shared temp dir), so a sandbox
   could build and serve some other SHA while the row still carried its own label.
   Nothing detected it because no phase asks the sandbox which bytes it received.
   This closes the loop from the browser's side, where the measurement actually
   happens: the bundle the PAGE LOADED must be a file that exists in this sandbox's
   own /app/dist. If it is not, this run measured something else and says so.
   Returns a block to put in telemetry; call `provenanceGate()` to turn it into a
   hard failure.
--------------------------------------------------------------------------- */
async function bundleProvenance(page) {
  const fs = require('fs');
  let served = null, pageError = null;
  try {
    const html = await page.content();
    served = Array.from(new Set((html.match(/assets\/index-[A-Za-z0-9_-]+\.js/g) || [])
      .map((m) => m.split('/').pop())));
  } catch (e) { pageError = String((e && e.message) || e); }
  let ownDist = [];
  try {
    ownDist = fs.readdirSync('/app/dist/assets').filter((f) => /^index-.*\.js$/.test(f)).sort();
  } catch (e) { /* not running under the fleet layout (e.g. local served_run) */ }
  let stamp = null;
  try { stamp = JSON.parse(fs.readFileSync('/app/SRC_STAMP.json', 'utf8')); } catch (e) { /* optional */ }
  // BASENAMES compared, deliberately: an earlier hand-written check of mine compared
  // "assets/index-x.js" against "index-x.js" and printed a meaningless match=NO.
  const match = ownDist.length === 0 ? 'unknown (no /app/dist here)'
    : (served.length > 0 && served.every((f) => ownDist.indexOf(f) >= 0) ? 'VERIFIED' : 'MISMATCH');
  return { served_bundle: served, own_dist_bundle: ownDist, served_matches_own_dist: match,
    src_stamp: stamp, page_read_error: pageError,
    note: 'served bundle is the file the page actually executed; own_dist is what THIS sandbox built' };
}

function provenanceGate(prov) {
  return !(prov && prov.served_matches_own_dist === 'MISMATCH');
}

module.exports = {
  URL_, OUT, ARGS, loadPlaywright, launch, waitReady, dismissCard, waitForPlay, busTap, readBus,
  busCounts, safeEval, isErr, stateOf, findMob, nearestList, stepUpTo, targetMob, ensureAutoAttack,
  fpsMark, fpsFromSegments, sampleFps, frameTarget, floaterCount, chatLines, pickIm, pixelStats,
  snap, finish, bail, writeTelemetry, collectConsoleErrors,
  assertFreshBoot, withQuery, freshBootUrl, drainSentinels,
  bundleProvenance, provenanceGate,
  num, median, runWithRetry,
};
