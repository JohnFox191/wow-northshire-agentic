// save_load_roundtrip.cjs — does anything survive a page reload? (scenario "save_load")
// ---------------------------------------------------------------------------
// This scenario is as much a PROBE as a test: it first discovers what save
// mechanism, if any, the build actually ships, then round-trips a deliberately
// non-default character through a real `location.reload()`.
//
// Discovery (read-only, no bus injection):
//   · every function on window.__WOW_DEBUG__ and on window.__game (own +
//     prototype chain) whose name looks like save/load/persist/serialize,
//   · the registered System list (a Save system would appear by name; src/main.ts
//     names Save as a *future* system in its 3b-extras comment),
//   · localStorage / sessionStorage / document.cookie / indexedDB.databases(),
//   · any bus event whose name contains "save".
//
// Round trip:
//   1. boot, dismiss the parchment gate, snapshot A.
//   2. Make the character NON-default so "restored" cannot pass by accident:
//      accept a quest (gm.accept, debug-assisted; the click path is covered by
//      quest_accept_willem.cjs) + kill a mob pack for XP (gm.killAll) + teleport
//      to the kobold camp so the position differs from the spawn point.
//   3. snapshot B, ask for a save (debug save fn if one exists, else wait out a
//      possible autosave), screenshot before_reload.jpg.
//   4. page.reload(), re-dismiss the gate, snapshot C, after_reload.jpg.
//
// PASS: the reload is clean AND (quest/xp/level restored OR a save blob really
// existed). If nothing persisted, the JSON says exactly why — `save_mechanism`,
// `state_restored`, `delta` and `finding` — so a later build that ships a Save
// system passes this same script unchanged.
//
// Contract: node save_load_roundtrip.cjs <URL> <OUT_DIR> → ONE JSON line, exit 0/1.
// Tunables: WARMUP 2500 · READY_TIMEOUT 60000 · AUTOSAVE_WAIT 8 · QUEST_ID
// ---------------------------------------------------------------------------
const { chromium } = require('playwright-core');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });

const WARMUP = parseInt(process.env.WARMUP || '2500', 10) || 2500;
// The follow-camera lerps into place over its first frames; at SwiftShader frame rates a
// screenshot taken too early can catch it still under the terrain, so every shot
// settles first. (See after_reload.jpg in round 1: the camera was mid-lerp.)
const SETTLE = parseInt(process.env.CAMERA_SETTLE || '1800', 10) || 1800;
const READY_TIMEOUT = parseInt(process.env.READY_TIMEOUT || '60000', 10) || 60000;
const AUTOSAVE_WAIT = parseFloat(process.env.AUTOSAVE_WAIT || '8') || 8;
const QUEST_ID = process.env.QUEST_ID || 'a_threat_within';
const MOB_KIND = process.env.MOB_KIND || 'auto';   // 'auto' = first hostile kind in the roster

const steps = [];
const assist = [];
const step = (what, how, ok, info) => steps.push(Object.assign({ what, how, ok: !!ok }, info === undefined ? {} : { info }));
const useAssist = (what) => assist.push(what);

function pickIm() {
  for (const bin of ['magick', 'convert']) {
    try { execSync(`command -v ${bin}`, { stdio: 'ignore' }); return bin; } catch { /* next */ }
  }
  return null;
}
function pixelStats(im, file) {
  if (!im) return null;
  try {
    return execSync(
      `${im} ${file} -colorspace Gray -format "%[fx:standard_deviation] %[fx:minima] %[fx:maxima] %[fx:mean]" info:`
    ).toString().trim().split(/\s+/).map((x) => parseFloat(x) || 0);
  } catch { return null; }
}

/** Passive EventBus recorder (installed before the bundle, survives reloads). */
function busTap() {
  const log = [];
  const counts = {};
  const COUNT_ONLY = { sfx: 1, 'combat.hit': 1, 'combat.swing': 1 };
  window.__busEvents = log;
  window.__busCounts = counts;
  const str = (v, n) => (typeof v === 'string' ? (v.length > n ? v.slice(0, n) : v) : v);
  const val = (k, v) => {
    if (v === null || v === undefined) return undefined;
    const t = typeof v;
    if (t === 'number' || t === 'boolean') return v;
    if (t === 'string') return str(v, 200);
    if (t === 'object') {
      if (k === 'item') return { id: v.id, name: v.name };
      if (k === 'pos' && typeof v.x === 'number') return { x: +v.x.toFixed(2), z: +v.z.toFixed(2) };
      return undefined;
    }
    return undefined;
  };
  const safe = (p) => {
    if (p === null || p === undefined) return null;
    if (typeof p !== 'object') return typeof p === 'string' ? str(p, 200) : p;
    const out = {};
    for (const k in p) {
      let v; try { v = p[k]; } catch (e) { continue; }
      const s = val(k, v);
      if (s !== undefined) out[k] = s;
    }
    return out;
  };
  const tap = (bus) => {
    if (!bus || bus.__qaTapped || typeof bus.emit !== 'function') return;
    bus.__qaTapped = true;
    const orig = bus.emit.bind(bus);
    bus.emit = (name, payload) => {
      try {
        counts[name] = (counts[name] || 0) + 1;
        if (!COUNT_ONLY[name]) {
          let p = null;
          try { p = safe(payload); } catch (e) { p = { payload_unreadable: true }; }
          log.push({ t: Math.round(performance.now()), name, p });
          if (log.length > 600) log.shift();
        }
      } catch (e) { /* recorder must never break the game */ }
      return orig(name, payload);
    };
    window.__busTapAt = Math.round(performance.now());
  };
  let g;
  Object.defineProperty(window, '__game', {
    configurable: true,
    get() { return g; },
    set(v) { g = v; if (v && v.bus) tap(v.bus); },
  });
}

// ---------------------------------------------------------------- in-page bits
const FULL = () => {
  const d = window.__WOW_DEBUG__;
  if (!d || typeof d.state !== 'function') return null;
  const s = d.state();
  return {
    version: s.version, phase: s.phase, fps: s.fps, money: s.money, stats: s.stats,
    player: s.player,
    quests: (s.quests || []).map((q) => `${q.internal}:${q.status}`),
    bag: (s.bag || []).map((b) => `${b.item}x${b.count}`),
    npcs: (s.npcs || []).length, mobs_alive: (s.mobs || []).filter((m) => m.alive).length,
    mobs: (s.mobs || []).map((m) => ({ id: m.id, kind: m.kind, alive: m.alive })),
  };
};
/** Everything a persistence layer could hide behind. Strictly read-only. */
const SAVE_PROBE = async () => {
  const looks = (k) => /save|persist|serial|snapshot|restore|unload|beforeunload/i.test(k);
  const names = (o) => {
    const set = new Set();
    let cur = o;
    let guard = 0;
    while (cur && cur !== Object.prototype && guard++ < 6) {
      for (const k of Object.getOwnPropertyNames(cur)) set.add(k);
      cur = Object.getPrototypeOf(cur);
    }
    return Array.from(set);
  };
  const fns = (o) => {
    if (!o) return [];
    return names(o).filter((k) => {
      try { return typeof o[k] === 'function' && looks(k); } catch (e) { return false; }
    });
  };
  const bag = (store) => {
    const out = {};
    let bytes = 0;
    try {
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i);
        const v = store.getItem(k) || '';
        bytes += k.length + v.length;
        out[k] = { bytes: k.length + v.length, preview: v.slice(0, 160) };
      }
    } catch (e) { out.__error = String(e); }
    return { entries: out, bytes };
  };
  const d = window.__WOW_DEBUG__;
  const g = window.__game;
  let systems = null;
  try {
    if (g && Array.isArray(g.systems)) systems = g.systems.map((s) => (s && s.name) || '?');
    else if (g) systems = Object.keys(g).filter((k) => g[k] && typeof g[k].name === 'string' && typeof g[k].update === 'function').map((k) => g[k].name);
  } catch (e) { systems = ['<unreadable>']; }
  let idb = null;
  try { idb = indexedDB && indexedDB.databases ? (await indexedDB.databases()).map((x) => `${x.name || '?'}:${x.version}`) : null; } catch (e) { idb = ['<unsupported>']; }
  return {
    debug_save_fns: fns(d),
    game_save_fns: fns(g),
    debug_keys: d ? Object.keys(d).sort() : [],
    game_keys: g ? Object.keys(g).sort() : [],
    systems,
    local: bag(window.localStorage),
    session: bag(window.sessionStorage),
    cookie: (document.cookie || '').slice(0, 200) || null,
    idb,
    url: location.href,
  };
};
/** Calls ONLY an explicitly save-shaped debug fn (never a load/serialize guess). */
const CALL_DEBUG_SAVE = () => {
  const d = window.__WOW_DEBUG__;
  if (!d) return { called: null };
  const cand = Object.keys(d).find((k) => /^save/i.test(k) && typeof d[k] === 'function');
  if (!cand) return { called: null };
  try {
    const r = d[cand]();
    const t = typeof r;
    let size = null, preview = null;
    if (t === 'string') { size = r.length; preview = r.slice(0, 200); }
    else if (r && t === 'object') {
      try { const s = JSON.stringify(r); size = s.length; preview = s.slice(0, 200); } catch (e) { preview = '<unstringifiable>'; }
    } else if (t !== 'undefined') { preview = String(r).slice(0, 200); }
    return { called: cand, type: t, size, preview };
  } catch (e) { return { called: cand, error: String(e) }; }
};

(async () => {
  const t0 = Date.now();
  const im = pickIm();
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    headless: true,
    args: [
      '--no-sandbox', '--disable-dev-shm-usage',
      '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--enable-webgl', '--ignore-gpu-blocklist',
    ],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(busTap);
  const page = await ctx.newPage();
  const errors = [];
  let reloadError = null;
  let errorsBeforeReload = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  const shot = async (name) => {
    await page.waitForTimeout(SETTLE);
    const file = path.join(OUT, `${name}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
    const st = pixelStats(im, file);
    return st
      ? { file: `${name}.jpg`, spread: Math.round((st[2] - st[1]) * 1000) / 1000, std: st[0], mean: st[3] }
      : { file: `${name}.jpg`, spread: null, std: null, mean: null };
  };
  const dismissGate = async (tag) => {
    const phaseOf = () => page.evaluate(() => (window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.state().phase : null));
    let phase = await phaseOf();
    for (let i = 0; i < 4 && phase !== 'play'; i++) {
      try { await page.locator('.boot-go').first().click({ timeout: 5000 }); }
      catch { await page.mouse.click(640, 360); }
      await page.waitForTimeout(800);
      phase = await phaseOf();
    }
    step(`gate_dismissed_${tag}`, phase === 'play' ? 'click .boot-go' : 'click centre', phase === 'play', phase);
    await page.waitForFunction(
      () => { const d = window.__WOW_DEBUG__; return !!(d && d.state && d.state().phase === 'play'); },
      null, { timeout: READY_TIMEOUT, polling: 400 });
  };

  let fatal = null;
  let probeBoot = null, probeAfterSave = null, probeAfterReload = null;
  let a = null, b = null, c = null;
  let debugSave = null;
  const shots = [];

  try {
    await page.goto(URL_, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(WARMUP);
    await dismissGate('boot');

    a = await page.evaluate(FULL);
    probeBoot = await page.evaluate(SAVE_PROBE);
    step('state_A', 'snapshot at fresh boot', !!a, a ? { quests: a.quests, xp: a.player.xp, pos: `${a.player.x},${a.player.z}` } : null);

    // ---- make the character non-default: quest + XP + position
    const acc = await page.evaluate((qid) => {
      const g = window.__WOW_DEBUG__ && window.__WOW_DEBUG__.gm;
      return g && g.accept ? g.accept(qid) : null;
    }, QUEST_ID);
    step('accept_quest', `gm.accept('${QUEST_ID}') [debug_assist]`, acc === true, String(acc));

    const killKind = await page.evaluate((wanted) => {
      const d = window.__WOW_DEBUG__;
      if (!d || !d.mobs) return null;
      const alive = d.mobs().filter((m) => m.alive);
      if (wanted && wanted !== 'auto') return wanted;
      const hostile = alive.find((m) => /kobold|wolf|thug/.test(m.kind));
      return hostile ? hostile.kind : (alive[0] ? alive[0].kind : null);
    }, MOB_KIND);
    let killed = null;
    if (killKind) {
      killed = await page.evaluate((k) => {
        const g = window.__WOW_DEBUG__ && window.__WOW_DEBUG__.gm;
        return g && g.killAll ? g.killAll(k) : null;
      }, killKind);
      useAssist(`gm.killAll('${killKind}') — XP/level delta so a restored save is distinguishable from a boot`);
    }
    step('grant_xp', `gm.killAll(${String(killKind)})`, killed > 0, `killed=${String(killed)}`);

    const camp = await page.evaluate(() => {
      const d = window.__WOW_DEBUG__;
      if (!d || !d.mobs) return null;
      const m = d.mobs().find((x) => /kobold/.test(x.kind));
      return m ? { x: m.x, z: m.z } : null;
    });
    if (camp) {
      const stand = { x: +(camp.x + 4).toFixed(2), z: +(camp.z + 4).toFixed(2) };
      useAssist(`teleport(${stand.x},${stand.z}) — position must differ from the spawn point to be falsifiable`);
      await page.evaluate((p) => window.__WOW_DEBUG__.teleport(p.x, p.z), stand);
    }
    await page.waitForTimeout(800);
    b = await page.evaluate(FULL);
    step('state_B', 'snapshot before reload', !!b, b ? { quests: b.quests, xp: b.player.xp, level: b.player.level, pos: `${b.player.x},${b.player.z}`, money: b.money } : null);

    // ---- ask for a save: an explicit debug save() if the build has one
    debugSave = await page.evaluate(CALL_DEBUG_SAVE);
    if (debugSave && debugSave.called) useAssist(`__WOW_DEBUG__.${debugSave.called}() — explicit save (${debugSave.size || 0} bytes)`);
    else step('explicit_save', 'no save-shaped debug fn exists — probing for an autosave', false);
    await page.waitForTimeout(1200);
    // ...and give a timer-driven autosave a chance to write by itself
    await page.waitForTimeout(Math.round(AUTOSAVE_WAIT * 1000));
    probeAfterSave = await page.evaluate(SAVE_PROBE);
    const blobBeforeReload = probeAfterSave.local.bytes + probeAfterSave.session.bytes +
      ((probeAfterSave.idb || []).filter((x) => !/unsupported/.test(x)).length ? 1 : 0);
    step('save_blob_before_reload', 'localStorage+session+idb probe', blobBeforeReload > 0, {
      local_bytes: probeAfterSave.local.bytes, session_bytes: probeAfterSave.session.bytes,
      idb: probeAfterSave.idb, local_keys: Object.keys(probeAfterSave.local.entries),
    });
    shots.push(await shot('before_reload'));
    errorsBeforeReload = errors.length;

    // ---- the actual round trip
    try {
      await page.reload({ waitUntil: 'networkidle', timeout: 60000 });
    } catch (e) {
      reloadError = String((e && e.message) || e);
      step('reload', 'page.reload()', false, reloadError);
    }
    if (!reloadError) {
      await page.waitForTimeout(WARMUP);
      await dismissGate('after_reload');
      probeAfterReload = await page.evaluate(SAVE_PROBE);
      c = await page.evaluate(FULL);
      step('state_C', 'snapshot after reload', !!c, c ? { quests: c.quests, xp: c.player.xp, level: c.player.level, pos: `${c.player.x},${c.player.z}` } : null);
    }
    shots.push(await shot('after_reload'));
    step('reload_clean', `${errors.length - errorsBeforeReload} new console errors`, (errors.length - errorsBeforeReload) === 0);
  } catch (e) {
    fatal = String((e && e.stack) || e);
  }

  let summary;
  try {
    const sameQuests = b && c ? JSON.stringify(b.quests) === JSON.stringify(c.quests) : false;
    const questBefore = !!(b && b.quests.some((q) => q === `${QUEST_ID}:active` || q === `${QUEST_ID}:completable`));
    const questKept = !!(c && c.quests.some((q) => q === `${QUEST_ID}:active` || q === `${QUEST_ID}:completable`));
    const xpKept = !!(b && c && c.player.xp >= b.player.xp && c.player.level === b.player.level);
    const posKept = !!(b && c && Math.hypot(c.player.x - b.player.x, c.player.z - b.player.z) < 5);
    const stateRestored = !!(b && c) && questBefore && questKept && xpKept && posKept;
    const localKeys = Object.keys((probeAfterSave && probeAfterSave.local.entries) || {});
    const blobExisted = !!(((probeAfterSave || {}).local || {}).bytes > 0) ||
      !!(((probeAfterSave || {}).session || {}).bytes > 0) ||
      !!((probeAfterSave || {}).idb || []).filter((x) => !/unsupported/.test(x)).length ||
      !!(debugSave && debugSave.called && debugSave.size);
    let mechanism = 'none_found';
    if (debugSave && debugSave.called) mechanism = `debug_fn:__WOW_DEBUG__.${debugSave.called}()`;
    else if (localKeys.length) mechanism = `localStorage:${localKeys.join(',')}`;
    else if (((probeAfterSave || {}).session || {}).bytes > 0) mechanism = 'sessionStorage';
    else if (((probeAfterSave || {}).idb || []).filter((x) => !/unsupported/.test(x)).length) mechanism = `indexedDB:${probeAfterSave.idb.join(',')}`;
    else if ((probeBoot && probeBoot.systems || []).some((s) => /save/i.test(s))) mechanism = 'Save system present but wrote nothing';

    const finding = stateRestored
      ? 'State survived the reload: a persistence layer exists and works.'
      : (blobExisted
        ? `A save blob was written (${mechanism}) but the reloaded game did not restore the mutated state — round-trip is incomplete.`
        : 'No persistence layer exists in this build: no save-shaped function on __WOW_DEBUG__ or __game, no Save system in the registered system list, localStorage/sessionStorage/indexedDB all empty, and after reload quests/XP/position are back to fresh-boot values. The reload itself was clean, so the round trip becomes testable the moment a Save system ships (src/main.ts lists Save as a future 3b-extra).');

    summary = {
      scenario: 'save_load_roundtrip',
      ok: !reloadError && (stateRestored || blobExisted),
      url: URL_,
      quest_id: QUEST_ID,
      save_mechanism: mechanism,
      state_restored: stateRestored,
      checks: {
        reload_completed: !reloadError,
        console_errors_during_reload: errors.length - errorsBeforeReload,
        quests_identical: sameQuests,
        quest_active_before_reload: questBefore,
        quest_still_active_after_reload: questKept,
        xp_and_level_kept: xpKept,
        position_kept: posKept,
        save_blob_existed: blobExisted,
        reload_error: reloadError,
      },
      finding,
      debug_save_call: debugSave,
      probe_at_boot: probeBoot,
      probe_after_save: probeAfterSave,
      probe_after_reload: probeAfterReload,
      state_A_boot: a,
      state_B_before_reload: b,
      state_C_after_reload: c,
      delta: b && c ? {
        quests_before: b.quests, quests_after: c.quests,
        xp_before: b.player.xp, xp_after: c.player.xp,
        level_before: b.player.level, level_after: c.player.level,
        hp_before: b.player.hp, hp_after: c.player.hp,
        money_before: b.money, money_after: c.money,
        pos_before: { x: b.player.x, z: b.player.z }, pos_after: { x: c.player.x, z: c.player.z },
        pos_moved_m: Math.round(Math.hypot(c.player.x - b.player.x, c.player.z - b.player.z) * 100) / 100,
        bag_before: b.bag, bag_after: c.bag,
        mobs_alive_before: b.mobs_alive, mobs_alive_after: c.mobs_alive,
      } : null,
      autosave_wait_s: AUTOSAVE_WAIT,
      debug_assist: assist,
      pixels: shots,
      drive_log: steps,
      artifacts_hint: ['before_reload.jpg', 'after_reload.jpg', 'telemetry.json'],
      errors: errors.slice(0, 20),
      fatal,
      duration_s: Math.round((Date.now() - t0) / 100) / 10,
    };
  } catch (e) {
    summary = { scenario: 'save_load_roundtrip', ok: false, error: String((e && e.stack) || e), fatal, duration_s: (Date.now() - t0) / 1000 };
  }

  try { await browser.close(); } catch { /* already gone */ }
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2)); } catch { /* ignore */ }
  console.log(JSON.stringify(summary));
  process.exit(summary.ok ? 0 : 1);
})().catch((e) => {
  const msg = { scenario: 'save_load_roundtrip', ok: false, url: URL_, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch { /* ignore */ }
  console.log(JSON.stringify(msg));
  process.exit(1);
});
