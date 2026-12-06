// loot_sweep.cjs — fleet-zones lane (QA Round 3): the B38 15-click corpse-loot sweep.
// ---------------------------------------------------------------------------
// b38_loot.cjs proved the CHAIN (click -> queue -> pick -> openLoot -> window) on 2-3
// corpses with 3 aim heights. This row asks the fleet question at n=15: kill >=15 kobolds
// at koboldCampA, then for each corpse do a REAL in-bounds click and, if nothing opens,
// the real E key — classify every attempt OPENED | EMPTY-MESSAGE | SILENT and publish the
// tally. The bar is opens + empties == 15; every SILENT names its click viewport coords,
// the player->corpse distance and the game's own pick-ray result at that exact point.
//
// Shared prelude discipline (copied from b38_loot.cjs — read it first):
//   * waits on COUNTED rAF frames, never blind sleeps (~4 fps under SwiftShader);
//   * never click a moving point: resample the projection until it settles (Δ <= 3 px),
//     after any teleport — the follow camera lerps and a stale projection IS the B38 bug;
//   * the pose search stands off 4.5-10 m until the corpse torso projects in-bounds with
//     a 40 px margin AND document.elementFromPoint says the canvas owns that pixel;
//   * capture-phase taps prove the canvas received the click; wrapped openLoot/closeLoot/
//     handleClicks RECORD the chain then call straight through (a disclosed probe, not an
//     injected state);
//   * Combat.pick(nx, ny) is read at the identical nx/ny handleClicks would use — READ
//     only, TS-private is erased at runtime, nothing is injected;
//   * real combat first (target world-click + shipped keymap Digit1 auto-attack /
//     Digit2 Heroic Strike). gm.killAll / gm.setHp are DISCLOSED fallbacks recorded per
//     corpse / per rescue — this row is about the loot click, not about the kill.
// Contract: node loot_sweep.cjs <URL> <OUT_DIR> -> ONE JSON line + telemetry.json
// Tunables: BR · TARGET_N 15 · CAMP_X/CAMP_Z -14/-72 · REAL_KILL_CAP_S 30
//           RESCUE_HP_PCT 0.22 · SWEEP_WALL_BUDGET_S 330
// ---------------------------------------------------------------------------
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function req(cands) { for (const m of cands) { try { return require(m); } catch (e) { /* next */ } }
  throw new Error('none of ' + cands.join(', ') + ' resolvable'); }
const { chromium } = req(['playwright-core', '/app/node_modules/playwright-core',
  '/usr/local/lib/node_modules/playwright-core', 'node_modules/playwright-core']);

let URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
// ccaf-numbers seam (Director gate, 2026-12-06): ?text=off disables the whole floating-
// numbers layer at init. On builds without the seam it is a harmless unknown param.
if (process.env.TEXTOFF === '1') URL_ += (URL_.indexOf('?') >= 0 ? '&' : '?') + 'text=off';
const OUT = process.argv[3] || '/app/artifacts';
const W = 1280, H = 720;
fs.mkdirSync(OUT, { recursive: true });

const BR = (process.env.BR || 'build').replace(/[^A-Za-z0-9_-]/g, '');
const TARGET_N = parseInt(process.env.TARGET_N || '15', 10);
const CAMP = [parseFloat(process.env.CAMP_X || '-14'), parseFloat(process.env.CAMP_Z || '-72')];
const REAL_KILL_CAP_S = parseFloat(process.env.REAL_KILL_CAP_S || '30');
const RESCUE_HP_PCT = parseFloat(process.env.RESCUE_HP_PCT || '0.22');
const SWEEP_WALL_BUDGET_S = parseFloat(process.env.SWEEP_WALL_BUDGET_S || '540');
const MARGIN = 40;   // in-bounds margin, same as b38

const INIT = () => {
  window.__rFrames = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { window.__rFrames++; cb(t); });
  // Director ask (msg_65fb), corrected mid-wave (msg_2f13): the naive child count is a
  // FALSE PASS — the layer pre-creates a 40-node pool that is permanently present with
  // display:none (main: class 'floater' always; combat-feel head: idle 'f-slot', live
  // 'floater <kind>'). Count VISIBLE nodes only, and carry two self-describing fields so
  // nobody re-makes this mistake: pool_children (expect 40) + idle_class.
  window.__fl = () => {
    const nodes = Array.from(document.querySelectorAll('#floaters > *'));
    const vis = nodes.filter((n) => (n.style.display || getComputedStyle(n).display) !== 'none').length;
    let idleClass = null;
    for (const n of nodes) { const d = (n.style.display || getComputedStyle(n).display);
      if (d === 'none') { idleClass = n.className; break; } }
    return { visible: vis, children: nodes.length, idleClass };
  };
};
const HELPERS = () => {
  window.__st = () => { try { return window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.state() : null; }
    catch (e) { return { probe_error: String(e) }; } };
  window.__frames = () => window.__rFrames || 0;
};

function jpgStats(file) {
  const im = ['magick', 'convert'].find((c) => { try { execSync(c + ' -version', { stdio: 'ignore' }); return true; } catch (e) { return false; } });
  if (!im || !fs.existsSync(file)) return null;
  try {
    const out = execSync(im + ' ' + file + ' -colorspace Gray -format "%[fx:standard_deviation] %[fx:minima] %[fx:maxima] %[fx:mean]" info:',
      { encoding: 'utf8' }).trim().split(/\s+/).map(Number);
    return { std: out[0], min: out[1], max: out[2], mean: out[3] };
  } catch (e) { return { error: String(e) }; }
}

(async () => {
  const t0 = Date.now();
  const wallStop = t0 + SWEEP_WALL_BUDGET_S * 1000;   // leave room for teardown of the row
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
  const frames = async (n, capMs) => {
    const s = await page.evaluate(() => window.__frames()); const t = Date.now();
    for (;;) { await page.waitForTimeout(250);
      const f = await page.evaluate(() => window.__frames()).catch(() => s);
      if (f - s >= n) return { got: f - s, ms: Date.now() - t };
      if (Date.now() - t > (capMs || 60000)) return { got: f - s, ms: Date.now() - t, timed_out: true }; }
  };
  for (let i = 0; i < 8; i++) {
    const ph = await page.evaluate(() => { const s = window.__st(); return s && s.phase; }).catch(() => null);
    if (ph === 'play') break;
    try { await page.locator('#boot-card .boot-go').first().click({ timeout: 4000 }); }
    catch (e) { try { await page.mouse.click(640, 360); } catch (e2) {} }
    await frames(2, 10000);
  }
  const st = () => page.evaluate(() => window.__st()).catch(() => null);
  const phase = (await st()) ? (await st()).phase : null;
  // Director msg_3057: three fields that adjudicate the GAME-KEY1/B14 smoke rows — read the
  // combat surface at spawn and again once a swing has landed. autoAttack true AT SPAWN is
  // the B14 precondition read directly; gcd says whether a toggle press sat inside a GCD
  // window (what GAME-KEY1 is about); rage + damageDealt separate "resource gate" from
  // "toggle off" for the f658ba7 zero-damage observation.
  const combatState = async () => {
    const s = await st();
    if (!s) return null;
    return { autoAttack: s.combat ? s.combat.autoAttack : null,
      fighting: s.combat ? s.combat.fighting : null,
      gcd: s.combat ? s.combat.gcd : null,
      charges: s.combat ? s.combat.charges : null,
      rage: s.player ? s.player.rage : null,
      damageDealt: s.stats ? s.stats.damageDealt : null,
      damageTaken: s.stats ? s.stats.damageTaken : null };
  };
  const combatAtSpawn = await combatState();
  let combatAfterSwing = null;

  let provenance = null;
  try {
    const html = await page.content();
    const served = Array.from(new Set((html.match(/assets\/index-[A-Za-z0-9_-]+\.js/g) || []).map((m) => m.split('/').pop())));
    let own = []; try { own = fs.readdirSync('/app/dist/assets').filter((f) => /^index-.*\.js$/.test(f)).sort(); } catch (e) {}
    provenance = { served_bundle: served, own_dist_bundle: own,
      served_matches_own_dist: own.length === 0 ? 'unknown (no /app/dist here)'
        : (served.length && served.every((f) => own.indexOf(f) >= 0) ? 'VERIFIED' : 'MISMATCH') };
  } catch (e) { provenance = { error: String(e) }; }

  // capture-phase taps + chain trace (b38 discipline: record, then call straight through)
  await page.evaluate(() => {
    window.__tap = { window: [], canvas: [] };
    const rec = (where) => (e) => window.__tap[where].push({
      type: e.type, x: e.clientX, y: e.clientY, isTrusted: !!e.isTrusted });
    const cvEl = document.querySelector('#game');
    window.addEventListener('pointerdown', rec('window'), true);
    window.addEventListener('click', rec('window'), true);
    if (cvEl) { cvEl.addEventListener('pointerdown', rec('canvas'), true); cvEl.addEventListener('click', rec('canvas'), true); }
  });
  const traceInstalled = await page.evaluate(() => {
    window.__trace = [];
    const g = window.__game, out = { loot: false, clicks: false, dom: false };
    try {
      const L = g.loot;
      if (L) {
        const o = L.openLoot.bind(L), c = L.closeLoot ? L.closeLoot.bind(L) : null;
        L.openLoot = (m) => { window.__trace.push({ link: 'openLoot', mob: m && m.id }); return o(m); };
        if (c) L.closeLoot = () => { window.__trace.push({ link: 'closeLoot' }); return c(); };
        out.loot = true;
      }
    } catch (e) { out.loot_error = String(e); }
    try {
      const C = g.combat;
      if (C && typeof C.handleClicks === 'function') {
        const h = C.handleClicks.bind(C);
        C.handleClicks = () => { const n = (C.ownClicks || []).length;
          if (n) window.__trace.push({ link: 'handleClicks', queued_clicks: n });
          return h(); };
        out.clicks = true;
      }
    } catch (e) { out.clicks_error = String(e); }
    try {
      const w = document.querySelector('#loot-window');
      if (w && window.MutationObserver) {
        new MutationObserver(() => window.__trace.push({ link: 'window-class', cls: w.className }))
          .observe(w, { attributes: true, attributeFilter: ['class'] });
        out.dom = true;
      }
    } catch (e) { out.dom_error = String(e); }
    return out;
  }).catch((e) => ({ error: String(e) }));

  const project = (pos, dy) => page.evaluate((a) => {
    const g = window.__game; const v = g.camera.position.clone();
    v.set(a.x, a.y + a.dy, a.z); v.project(g.camera);
    const sx = (v.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-v.y * 0.5 + 0.5) * window.innerHeight;
    const el = document.elementFromPoint(Math.round(sx), Math.round(sy));
    const M = a.margin;
    const inb = sx >= M && sx <= window.innerWidth - M && sy >= M && sy <= window.innerHeight - M;
    return { sx: +sx.toFixed(1), sy: +sy.toFixed(1), in_bounds: inb,
      element_owner: el ? ((el.id ? '#' + el.id : '') + '<' + el.tagName.toLowerCase() + '>') : null,
      owns_is_canvas: !!(el && el.id === 'game') };
  }, { x: pos.x, y: pos.y, z: pos.z, dy, margin: MARGIN }).catch((e) => ({ error: String(e) }));

  async function settledProject(pos, dy, maxDelta, tries) {
    maxDelta = maxDelta == null ? 3 : maxDelta; tries = tries || 10;
    let prev = await project(pos, dy);
    for (let i = 0; i < tries; i++) {
      await page.waitForTimeout(350);
      const cur = await project(pos, dy);
      const d = (prev.sx != null && cur.sx != null) ? Math.hypot(cur.sx - prev.sx, cur.sy - prev.sy) : null;
      if (d != null && d <= maxDelta) return { settled: true, proj: cur };
      prev = cur;
    }
    return { settled: false, proj: prev };
  }

  // v3.6: settle on the SAME anchor the trio and the click will use — enemyScreenPos is
  // the entity's live screen point; the ground projection sits 23-39 px below it (height
  // semantics, proven arithmetically on 54f8c2e wave-4 telemetry). Settling the ground and
  // checking drift against the live anchor measures the anchor delta, not camera motion:
  // that instrument-vs-semantics artifact is what made rule-18 refuse all four poses.
  async function settledLiveAnchor(id, maxDelta, tries) {
    const read = () => page.evaluate((a) => {
      const p = window.__WOW_DEBUG__.enemyScreenPos(a.i);
      if (!p || p.x == null) return null;
      return { x: p.x, y: p.y,
        in_bounds: p.x >= a.m && p.x <= window.innerWidth - a.m
          && p.y >= a.m && p.y <= window.innerHeight - a.m };
    }, { i: id, m: MARGIN }).catch(() => null);
    let prev = await read();
    for (let i = 0; i < tries; i++) {
      await page.waitForTimeout(350);
      const cur = await read();
      const d = (prev && cur && cur.x != null) ? Math.hypot(cur.x - prev.x, cur.y - prev.y) : null;
      if (d != null && d <= maxDelta) {
        return { settled: true, anchor: 'enemyScreenPos',
          proj: { sx: cur.x, sy: cur.y, in_bounds: cur.in_bounds } };
      }
      prev = cur;
    }
    return { settled: false, anchor: 'enemyScreenPos', proj: prev ? { sx: prev.x, sy: prev.y } : {} };
  }

  const assist = [];
  let rescues = 0, gmKills = 0;
  let playerDeath = null;
  const usedIds = new Set();   // corpses already attempted — never re-targeted (an OPENED
                               // corpse is not auto-looted: the window must be emptied first,
                               // and re-clicking one corpse 15 times is not a 15-click sweep)
  const ensureAutoAttack = async () => {
    const s = await st();
    if (s && s.combat && s.combat.autoAttack === true) return;
    assist.push('autoAttack read ' + (s && s.combat ? s.combat.autoAttack : 'unreadable') +
      ' at first combat need — pressing shipped Digit1 toggle (B14 read; state recorded at spawn separately)');
    await page.keyboard.press('Digit1'); await frames(2, 12000);
    const s2 = await st();
    if (s2 && s2.combat && s2.combat.autoAttack === false) await page.keyboard.press('Digit1');
  };

  // ── kill + loot interleaved (corpses despawn; b38 killed all up front and watched one
  //    vanish). Each loop iteration: loot one fresh corpse if any, else kill one more mob.
  const attempts = [];        // per valid loot attempt — the 15-click record
  const invalids = [];        // pose/settle failures, never counted in the tally
  const kills = [];           // kill_method per corpse id
  const byId = new Map();     // id -> last known corpse info
  let exhausted = false;

  const mobKobolds = async () => {
    const s = await st();
    return ((s && s.mobs) || []).filter((m) => /kobold/i.test((m.kind || '') + ' ' + (m.name || '')));
  };

  const corpseInfo = (id) => page.evaluate((mid) => {
    const E = window.__game.enemies; const m = E && typeof E.find === 'function' ? E.find(mid) : null;
    if (!m) return { found: false };
    const p = m.pos || (m.object3d && m.object3d.position) || null;
    return { found: true, id: m.id, name: m.name, alive: !!m.alive, state: m.state,
      pos: p ? { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) } : null,
      drops: (m.drops || []).length, copper: m.copper || 0, looted: !!m.looted, vanished: !!m.vanished,
      corpseT: m.corpseT != null ? +Number(m.corpseT).toFixed(1) : null };
  }, id).catch(() => ({ found: false }));

  async function survivalCheck() {
    const s = await st();
    if (!s || !s.player) return;
    if (s.player.dead) { playerDeath = 'player dead at hp ' + Math.round(s.player.hp) + ' — sweep stops and says so';
      assist.push(playerDeath + ' (gm.setHp cannot clear a death state; reported, not hidden)'); return; }
    const frac = s.player.hp / (s.player.hpMax || 1);
    if (frac <= RESCUE_HP_PCT) {
      await page.evaluate(() => { try { return window.__WOW_DEBUG__.gm.setHp(9e9); } catch (e) { return String(e); } });
      rescues++;
      assist.push('gm.setHp rescue at hp ' + Math.round(s.player.hp) + '/' + s.player.hpMax +
        ' (playtest-only setter, disclosed; B38 row is about the loot click, not survival)');
    }
  }

  // ── floaters instrumentation (Director gate msg_65fb/msg_69ba): max #floaters children
  //    over COUNTED frames during (a) the player's own swings and (b) a disclosed aggro
  //    probe where a kobold hits the PLAYER, so the layer is exercised even where swings
  //    never connect. floaters_seen=0 while the probe lands hits = B12, by name.
  let floatMaxSwing = 0, floatMaxHit = 0, swingSamples = 0, hitSamples = 0;
  let poolChildren = null, idleClass = null, floatUnreadable = false;
  let floatShotTaken = false, anchorEvidence = null;
  const sampleFloaters = async (where) => {
    const f = await page.evaluate(() => window.__fl()).catch(() => null);
    if (!f) return null;
    if (poolChildren === null) { poolChildren = f.children; idleClass = f.idleClass; }
    // UNMEASURABLE instrument rules (Director msg_2f13): pool absent (children 0) or
    // every child visible (a layer that never hides = the constant-visible failure mode).
    if (f.children === 0 || f.visible === f.children && f.children > 1) floatUnreadable = true;
    const n = f.visible;
    if (where === 'swing') { swingSamples++; if (n > floatMaxSwing) floatMaxSwing = n; }
    else { hitSamples++; if (n > floatMaxHit) floatMaxHit = n; }
    // v3.4 / ccaf anchor expectation, same synchronous turn (rule-18 class): count + the
    // visible floaters' rects + the mob's projected pixel + camYaw, read with NO gap, so
    // "did a number draw at the anchor (x=56 clamp, +11/+24) over the target" is answered
    // at one camera state. The COUNT itself is DOM-visibility: position-independent.
    if (n >= 1 && where === 'swing' && anchorEvidence === null) {
      anchorEvidence = await page.evaluate(() => {
        const g = window.__game || {};
        let camYaw = null;
        try { camYaw = (g.camera && g.camera.yaw) ?? (g.cam && g.cam.yaw) ?? null; } catch (e) {}
        const vis = Array.from(document.querySelectorAll('#floaters > *'))
          .filter((x) => (x.style.display || getComputedStyle(x).display) !== 'none')
          .map((x) => { const r = x.getBoundingClientRect();
            return { cls: x.className, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width) }; });
        let tgt = null;
        try { const t = (g.state && g.state().target) || null;
          if (t && t.id) tgt = window.__WOW_DEBUG__.enemyScreenPos(t.id); } catch (e) {}
        return { at: 'first swing frame with n>=1', visible: vis, camYaw, target_screen: tgt };
      }).catch((e) => ({ error: String(e) }));
    }
    if (n >= 1 && !floatShotTaken) {
      floatShotTaken = true;
      try {
        const ff = path.join(OUT, `kobold_hit_numbers_${(process.env.SHA || BR).slice(0, 9)}.jpg`);
        await page.screenshot({ path: ff, type: 'jpeg', quality: 90 });
      } catch (e) { /* the still is best-effort; the count is the measurement */ }
    }
    return n;
  };

  async function killOne() {
    const mobs = (await mobKobolds()).filter((m) => m.alive);
    if (!mobs.length) { exhausted = true; return false; }
    mobs.sort((a, b) => a.dist - b.dist);
    const m = mobs[0];
    await page.evaluate((a) => { window.__WOW_DEBUG__.teleport(a.x + 2.2, a.z + 2.2, { face: [a.x, a.z] });
      window.__WOW_DEBUG__.aimAt(a.x, a.z); }, { x: m.x, z: m.z });
    await frames(3, 15000);
    await survivalCheck();
    await ensureAutoAttack();
    const sp = await page.evaluate((id) => window.__WOW_DEBUG__.enemyScreenPos(id), m.id).catch(() => null);
    if (sp && sp.x != null && sp.x > 4 && sp.x < W - 4 && sp.y > 4 && sp.y < H - 4) {
      await page.mouse.click(Math.round(sp.x), Math.round(sp.y));   // real target click
      await frames(2, 12000);
    }
    // v2: VERIFY the lock the way a player notices it — state().target. If the world-click
    // did not lock THIS mob, press the shipped Tab key once (disclosed) and re-check.
    let sT = (await st()) || {};
    let locked = !!(sT.target && sT.target.id === m.id);
    let targetMethod = locked ? 'world_click' : 'click-did-not-lock';
    if (!locked) {
      await page.keyboard.press('Tab'); await frames(2, 12000);
      sT = (await st()) || {};
      locked = !!(sT.target && sT.target.id === m.id);
      targetMethod = locked ? 'world_click_then_Tab'
        : (sT.target ? 'Tab_locked_other:' + sT.target.id : 'never_locked');
      if (!locked) assist.push('target never locked on ' + m.id + ' (' + targetMethod + ') — swings may whistle');
    }
    const tk = Date.now();
    let dead = false;
    while (Date.now() - tk < REAL_KILL_CAP_S * 1000 && Date.now() < wallStop - 40000) {
      await page.keyboard.press('Digit2').catch(() => {});           // Heroic Strike, shipped map
      await frames(2, 15000);
      await sampleFloaters('swing');
      await survivalCheck();
      const now = (await st()) || {};
      if (combatAfterSwing === null && now.stats && now.stats.damageDealt > 0) {
        combatAfterSwing = await combatState();
        if (combatAfterSwing) combatAfterSwing.target_id = now.target ? now.target.id : null;
      }
      const me = (now.mobs || []).find((x) => x.id === m.id);
      if (!me || me.alive === false) { dead = true; break; }
    }
    if (dead) { kills.push({ id: m.id, kind: m.kind, kill_method: 'real_combat', target_method: targetMethod }); return true; }
    const n = await page.evaluate((k) => { try { return window.__WOW_DEBUG__.gm.killAll(k); }
      catch (e) { return 'threw: ' + String(e); } }, m.kind);
    gmKills++;
    assist.push('gm.killAll("' + m.kind + '") returned ' + JSON.stringify(n) +
      ' after real combat missed ' + m.id + ' within ' + REAL_KILL_CAP_S + ' s (disclosed fallback)');
    await frames(4, 20000);
    kills.push({ id: m.id, kind: m.kind, kill_method: 'gm_killAll', target_method: targetMethod });
    return true;
  }

  // ── CENTRE mode (Director msg_c68, deterministic B38 instrument): the claimed cause is
  //    Combat.pick() testing the HERO's own torso sphere first — from a third-person follow
  //    camera the hero is nearer along the ray than anything in front of him, so a click on
  //    a corpse ~2.9 m ahead can resolve to {type:'self'} and do nothing. This mode kills
  //    one kobold, then at stand-offs [2.9, 4.5, 2.9-after-tab] reads the game's OWN router
  //    answer at the corpse pixel AND at the dead centre (640,360), does the real click at
  //    the settled corpse pixel, classifies it, and reports the router type inline.
  async function centreProbe() {
    const mobList = (await mobKobolds()).filter((m) => m.alive);
    if (!mobList.length) return { skipped: 'no live kobold to make a corpse' };
    const m = mobList[0];
    await page.evaluate((a) => { window.__WOW_DEBUG__.teleport(a.x + 2.2, a.z + 2.2, { face: [a.x, a.z] });
      window.__WOW_DEBUG__.aimAt(a.x, a.z); }, { x: m.x, z: m.z });
    await frames(3, 15000);
    await ensureAutoAttack();
    const n = await page.evaluate((k) => { try { return window.__WOW_DEBUG__.gm.killAll(k); }
      catch (e) { return 'threw: ' + String(e); } }, m.kind);
    assist.push('centre mode: gm.killAll("' + m.kind + '") -> ' + JSON.stringify(n) +
      ' to produce the corpse (this row is the router instrument, not the kill)');
    await frames(4, 20000);
    const dead = ((await st()) || {}).mobs ? (await st()).mobs.filter((x) => !x.alive) : [];
    let corpse = null;
    for (const d of dead) { const info = await corpseInfo(d.id);
      if (info.found && info.pos && !info.vanished) { corpse = info; break; } }
    if (!corpse) return { skipped: 'no readable corpse after killAll' };
    const rows = [];
    // [2.9 self-band claim, 4.5 control, 2.9 repeat, 10.0 too-far-message check (msg_c68)]
    for (const distM of [2.9, 4.5, 2.9, 10.0]) {
      const px = +(corpse.pos.x - distM * 0.7071).toFixed(2);
      const pz = +(corpse.pos.z - distM * 0.7071).toFixed(2);
      await page.evaluate((a) => { window.__WOW_DEBUG__.teleport(a.px, a.pz, { face: [a.tx, a.tz] });
        window.__WOW_DEBUG__.aimAt(a.tx, a.tz); }, { px, pz, tx: corpse.pos.x, tz: corpse.pos.z });
      await frames(4, 20000);
      let settledRes = await settledLiveAnchor(corpse.id, 2, 16);
      const proj = settledRes.proj || {};
      // v3.3 / fleet rule 18 FULL: final projection read + Combat.pick read-backs happen
      // inside ONE synchronous page.evaluate — on a single-threaded runtime rAF cannot move
      // the camera mid-turn, so the pixel and the router answer are guaranteed same-camera.
      // camYaw is sampled in the same turn (defensively: whichever handle the tree exposes).
      const sameTurn = await page.evaluate((p) => {
        const g = window.__game || {};
        let camYaw = null;
        try { camYaw = (g.camera && g.camera.yaw) ?? (g.cam && g.cam.yaw) ?? (g.thirdPerson && g.thirdPerson.yaw) ?? null; }
        catch (e) { camYaw = null; }
        let cur = null;
        try { cur = window.__WOW_DEBUG__.enemyScreenPos(p.id) || null; } catch (e) { cur = null; }
        const drift = (cur && cur.x != null && p.sx != null) ? Math.hypot(cur.x - p.sx, cur.y - p.sy) : null;
        const c = g.combat;
        const read = (sx, sy) => {
          const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
          const nx = (sx / w) * 2 - 1, ny = -((sy / h) * 2 - 1);
          try { return { at: [Math.round(sx), Math.round(sy)], nx: +nx.toFixed(4), ny: +ny.toFixed(4),
            hit: c.pick(nx, ny) || null }; }
          catch (e) { return { at: [Math.round(sx), Math.round(sy)], threw: String(e) }; }
        };
        const use = (cur && cur.x != null) ? cur : { x: p.sx, y: p.sy };
        return { camYaw, proj_now: use, drift_px: drift,
          corpse_px: read(use.x, use.y), centre_px: read(window.innerWidth / 2, window.innerHeight / 2) };
      }, { id: corpse.id, sx: proj.sx, sy: proj.sy }).catch((e) => ({ error: String(e) }));
      const router = sameTurn;
      let sameTurnFresh = sameTurn && !sameTurn.error && sameTurn.drift_px != null && sameTurn.drift_px <= 3;
      if (!sameTurnFresh) {   // v3.5: one re-settle + one re-read before refusing the pose
        settledRes = await settledLiveAnchor(corpse.id, 2, 16);
        const again = await page.evaluate((p) => {
          const g = window.__game || {};
          let camYaw = null; try { camYaw = (g.camera && g.camera.yaw) ?? (g.cam && g.cam.yaw) ?? null; } catch (e) {}
          let cur = null; try { cur = window.__WOW_DEBUG__.enemyScreenPos(p.id) || null; } catch (e) {}
          const drift = (cur && cur.x != null && p.sx != null) ? Math.hypot(cur.x - p.sx, cur.y - p.sy) : null;
          const cc = g.combat;
          const read = (sx2, sy2) => { const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
            const nx = (sx2 / w) * 2 - 1, ny = -((sy2 / h) * 2 - 1);
            try { return { at: [Math.round(sx2), Math.round(sy2)], nx: +nx.toFixed(4), ny: +ny.toFixed(4), hit: cc.pick(nx, ny) || null }; }
            catch (e2) { return { at: [Math.round(sx2), Math.round(sy2)], threw: String(e2) }; } };
          const use = (cur && cur.x != null) ? cur : { x: p.sx, y: p.sy };
          return { camYaw, proj_now: use, drift_px: drift, corpse_px: read(use.x, use.y),
            centre_px: read(window.innerWidth / 2, window.innerHeight / 2) };
        }, { id: corpse.id, sx: settledRes.proj && settledRes.proj.sx, sy: settledRes.proj && settledRes.proj.sy }).catch((e) => ({ error: String(e) }));
        if (again && !again.error && again.drift_px != null && again.drift_px <= 3) {
          sameTurnFresh = true; Object.assign(sameTurn, again, { retried: true });
        }
      }
      let click = null;
      if (settledRes.settled && proj.in_bounds && sameTurnFresh) {
        await page.evaluate(() => { window.__tap.window.length = 0; window.__trace.length = 0; });
        const cb = await page.evaluate(() => (document.querySelector('#chat-log') || {}).childElementCount || 0);
        await page.mouse.click(Math.round(sameTurn.proj_now.x), Math.round(sameTurn.proj_now.y));
        await frames(4, 20000);
        click = await page.evaluate((c) => {
          const win = document.querySelector('#loot-window');
          const lines = Array.from(document.querySelectorAll('#chat-log .chat-line, .chat-line')).slice(-4)
            .map((e) => (e.textContent || '').trim().slice(0, 70));
          return { viewport: [Math.round(window.innerWidth / 2), Math.round(window.innerHeight / 2)],
            win_visible: !!(win && !win.classList.contains('hidden')),
            chat: lines, chat_grew: ((document.querySelector('#chat-log') || {}).childElementCount || 0) > c,
            canvas_taps: window.__tap.canvas.length, trace: (window.__trace || []).slice(-8) };
        }, cb).catch((e) => ({ error: String(e) }));
        await page.evaluate(() => { try { if (window.__game.loot) window.__game.loot.closeLoot(); } catch (e) {} });
        await frames(2, 12000);
      }
      const saidMsg = click && (click.chat || []).some((x) => /empty|looted|nothing|too far/i.test(x));
      rows.push({ stand_off_m: distM, corpse: { id: corpse.id, drops: corpse.drops, copper: corpse.copper },
        settled: settledRes.settled, corpse_px: [proj.sx, proj.sy], in_bounds: !!proj.in_bounds,
        rule18: 'v3.6 live-anchor settle + pick trio in ONE synchronous turn; drift = camera motion only; click at the same-turn live pixel',
        same_turn_fresh: !!sameTurnFresh, camYaw: sameTurn ? sameTurn.camYaw : null,
        same_turn_drift_px: sameTurn ? (sameTurn.drift_px != null ? +sameTurn.drift_px.toFixed(2) : null) : null,
        click_pixel: click ? [Math.round(sameTurn.proj_now.x), Math.round(sameTurn.proj_now.y)] : null,
        router_at_corpse_px: (router || {}).corpse_px, router_at_centre_px: (router || {}).centre_px,
        click_result: !click ? (sameTurnFresh ? 'not-clicked' : 'not-clicked: same-turn drift >3px (camera moving)')
          : (click.win_visible ? 'OPENED' : (saidMsg ? 'EMPTY-MESSAGE' : 'SILENT')),
        click_chat_tail: click ? (click.chat || []).slice(-2) : null, chain_trace: click ? click.trace : null });
    }
    try {
      const f = path.join(OUT, `centre_probe_${(process.env.SHA || BR).slice(0, 9)}.jpg`);
      await page.screenshot({ path: f, type: 'jpeg', quality: 90 });
    } catch (e) { /* best effort */ }
    return { corpse_id: corpse.id, rows };
  }

  // Disclosed damage-feedback probe: aggro the camp and stand and TAKE hits — the floaters
  // layer renders on the player-hit path too, so a zero here while hits land is the layer
  // being gone (B12), not a swing that failed to connect.
  async function floaterAggroProbe() {
    const alive = (await mobKobolds()).filter((m) => m.alive);
    if (!alive.length) return { skipped: 'no live kobolds to aggro' };
    const m = alive[0];
    await page.evaluate((a) => { window.__WOW_DEBUG__.teleport(a.x + 2.0, a.z + 2.0, { face: [a.x, a.z] });
      window.__WOW_DEBUG__.aimAt(a.x, a.z); }, { x: m.x, z: m.z });
    const s0 = (await st()) || {};
    const dt0 = s0.stats ? s0.stats.damageTaken : null;
    await page.evaluate(() => { try { return window.__WOW_DEBUG__.gm.aggroAll('kobold'); }
      catch (e) { return String(e); } });
    assist.push('gm.aggroAll("kobold") for the floaters damage-feedback probe (disclosed)');
    let hitsTaken = 0;
    for (let i = 0; i < 14; i++) {
      await frames(3, 20000);
      await sampleFloaters('hit');
      await survivalCheck();
      const s = (await st()) || {};
      const dt = s.stats ? s.stats.damageTaken : null;
      if (dt0 != null && dt != null && dt > dt0) hitsTaken = dt - dt0;
      if (playerDeath) break;
      if (hitsTaken >= 2 && floatMaxHit >= 1) break;
    }
    const s1 = (await st()) || {};
    const dt1 = s1.stats ? s1.stats.damageTaken : null;
    try {
      const f = path.join(OUT, `kobold_hit_context_${(process.env.SHA || BR).slice(0, 9)}.jpg`);
      await page.screenshot({ path: f, type: 'jpeg', quality: 90 });
    } catch (e) { /* best effort */ }
    return { method: 'gm.aggroAll + stand 14x3 counted frames under hits',
      player_injury_path: 'REAL mob melee only — never gm.damagePlayer (msg_6bbb seam trap: '
        + 'Runtime.ts:470 calls onPlayerHit directly, the cfa numbers layer hangs off the '
        + 'combat.playerHit event that only Enemy.ts emits; and gm.setHp rescue prints no '
        + 'number by design — health.changed, not a heal)',
      damage_taken_delta: (dt0 != null && dt1 != null) ? dt1 - dt0 : null,
      samples: hitSamples, player_death_midprobe: !!playerDeath };
  }

  async function lootOneAttempt() {
    // find a fresh, unlooted, non-vanished dead corpse we know about
    let target = null;
    const s = await st();
    const dead = ((s && s.mobs) || []).filter((m) => !m.alive);
    for (const d of dead) {
      if (usedIds.has(d.id)) continue;
      const info = await corpseInfo(d.id);
      if (info.found && info.pos && !info.looted && !info.vanished) { target = info; break; }
    }
    if (!target) return false;   // nothing fresh to loot — caller goes to killOne()
    usedIds.add(target.id);
    byId.set(target.id, target);
    // GLIMMER=1 (fix-loot-quests-mine asks): a still of the gold glimmer over loitable
    // corpses in range — from a dedicated 2.5 m IN-RANGE pose, BEFORE the pose search moves
    // anyone (taking it later would invalidate the settled projection — stale-frame trap).
    if (process.env.GLIMMER === '1' && attempts.length === 0) {
      try {
        await page.evaluate((a) => { window.__WOW_DEBUG__.teleport(a.px, a.pz, { face: [a.tx, a.tz] });
          window.__WOW_DEBUG__.aimAt(a.tx, a.tz); },
          { px: +(target.pos.x + 1.77).toFixed(2), pz: +(target.pos.z + 1.77).toFixed(2),
            tx: target.pos.x, tz: target.pos.z });
        await frames(4, 20000);
        await page.screenshot({ path: path.join(OUT,
          `loot_glimmer_${(process.env.SHA || BR).slice(0, 9)}.jpg`), type: 'jpeg', quality: 90 });
      } catch (e) { /* best effort */ }
    }

    // pose search: stand 4.5-10 m off, face the corpse, torso must project in-bounds
    let placed = null; const posesTried = [];
    for (const d of [6, 8, 4.5, 10]) {
      for (const ang of [0, 90, 180, 270]) {
        const px = +(target.pos.x + d * Math.cos(ang * Math.PI / 180)).toFixed(2);
        const pz = +(target.pos.z + d * Math.sin(ang * Math.PI / 180)).toFixed(2);
        await page.evaluate((a) => { window.__WOW_DEBUG__.teleport(a.px, a.pz, { face: [a.tx, a.tz] });
          window.__WOW_DEBUG__.aimAt(a.tx, a.tz); }, { px, pz, tx: target.pos.x, tz: target.pos.z });
        await frames(2, 12000);
        const pr = await project(target.pos, 0.25);
        posesTried.push({ d, ang, sx: pr.sx, sy: pr.sy, in_bounds: !!pr.in_bounds, error: pr.error || null });
        if (pr.in_bounds && pr.owns_is_canvas) { placed = { d, ang, proj: pr }; break; }
      }
      if (placed) break;
    }
    if (!placed) { invalids.push({ corpse_id: target.id, why: 'no in-bounds canvas-owned pose', posesTried }); return true; }
    const settledRes = await settledProject(target.pos, 0.25, 3, 10);
    if (!settledRes.settled) { invalids.push({ corpse_id: target.id, why: 'projection never settled (camera lerp)',
      pose: { d: placed.d, ang: placed.ang } }); return true; }
    const proj = settledRes.proj;

    const gamePick = await page.evaluate((p) => {
      const c = window.__game.combat;
      if (!c || typeof c.pick !== 'function') return { readable: false, note: 'Combat.pick not callable' };
      const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
      const nx = (p.sx / w) * 2 - 1, ny = -((p.sy / h) * 2 - 1);
      try { return { readable: true, nx: +nx.toFixed(4), ny: +ny.toFixed(4), hit: c.pick(nx, ny) || null }; }
      catch (e) { return { readable: false, note: 'threw: ' + String(e) }; }
    }, proj).catch((e) => ({ readable: false, note: String(e) }));

    await page.evaluate(() => { window.__tap.window.length = 0; window.__tap.canvas.length = 0; window.__trace.length = 0; });
    const chatBefore = await page.evaluate(() => (document.querySelector('#chat-log') || {}).childElementCount || 0);
    const ppos = await page.evaluate(() => { const s = window.__st();
      return s && s.player ? { x: s.player.x, z: s.player.z } : null; });
    await page.mouse.click(Math.round(proj.sx), Math.round(proj.sy));   // THE REAL CLICK
    await frames(4, 20000);                                             // clicks are QUEUED
    const after = await page.evaluate((cb) => {
      const win = document.querySelector('#loot-window');
      const lines = Array.from(document.querySelectorAll('#chat-log .chat-line, .chat-line')).slice(-6)
        .map((e) => (e.textContent || '').trim().slice(0, 80));
      const s = window.__st();
      return { win_visible: !!(win && !win.classList.contains('hidden')),
        tiles: win ? win.querySelectorAll('.loot-tile').length : 0,
        canvas_taps: window.__tap.canvas.length, window_taps: window.__tap.window.length,
        chat: lines, chat_grew: ((document.querySelector('#chat-log') || {}).childElementCount || 0) > cb,
        target_after: s && s.target ? { id: s.target.id, kind: s.target.kind } : null };
    }, chatBefore).catch(() => ({ win_visible: false, tiles: 0, canvas_taps: 0, window_taps: 0, chat: [], chat_grew: false, target_after: null }));
    const tr = await page.evaluate(() => (window.__trace || []).slice(-10)).catch(() => []);

    const saidEmpty = (after.chat || []).some((t) => /empty|looted|nothing|too far/i.test(t));
    const result = after.win_visible ? 'OPENED' : (saidEmpty ? 'EMPTY-MESSAGE' : 'SILENT');
    const killMethod = (kills.find((k) => k.id === target.id) || {}).kill_method || 'unknown';
    const att = { n: attempts.length + 1, corpse_id: target.id, name: target.name, kill_method: killMethod,
      drops: target.drops, copper: target.copper, result,
      page_said: (after.chat || []).slice(-2).join(' | ') || '(nothing new in chat)',
      click_viewport: [Math.round(proj.sx), Math.round(proj.sy)],
      distance_to_corpse_m: ppos ? +Math.hypot(ppos.x - target.pos.x, ppos.z - target.pos.z).toFixed(2) : null,
      game_pick: gamePick, canvas_received_click: after.canvas_taps > 0,
      target_after: after.target_after,
      chain_trace: tr, window_tiles: after.tiles };
    if (result === 'OPENED') {
      await page.evaluate(() => { const w = document.querySelector('#loot-window');
        try { window.__game.loot.closeLoot(); } catch (e) { if (w) w.classList.add('hidden'); } });
      await frames(2, 12000);
    }
    if (result === 'SILENT') {
      // the task's second act: the real E key, in range this time (disclosed re-pose to 2.2 m)
      await page.evaluate((a) => { window.__WOW_DEBUG__.teleport(a.x + 2.2, a.z + 2.2, { face: [a.x, a.z] });
        window.__WOW_DEBUG__.aimAt(a.x, a.z); }, target.pos);
      await frames(3, 15000);
      await page.keyboard.press('KeyE');
      await frames(4, 20000);
      const eAfter = await page.evaluate(() => { const win = document.querySelector('#loot-window');
        const lines = Array.from(document.querySelectorAll('#chat-log .chat-line, .chat-line')).slice(-3)
          .map((e) => (e.textContent || '').trim().slice(0, 80));
        return { win_visible: !!(win && !win.classList.contains('hidden')), chat: lines }; }).catch(() => null);
      att.e_followup = { method: 'teleport 2.2 m (disclosed) + real KeyE (3.4 m seam)',
        opened: !!(eAfter && eAfter.win_visible), chat: eAfter ? eAfter.chat.slice(-1) : [] };
      if (att.e_followup.opened) await page.evaluate(() => { try { window.__game.loot.closeLoot(); }
        catch (e) { const w = document.querySelector('#loot-window'); if (w) w.classList.add('hidden'); } });
    }
    attempts.push(att);
    return true;
  }

  // main loop: interleave so corpses are looted while fresh
  await page.evaluate((a) => window.__WOW_DEBUG__.teleport(a.x, a.z, { face: [a.x + 4, a.z - 4] }),
    { x: CAMP[0] + 8, z: CAMP[1] + 10 });
  await frames(4, 20000);
  let centreProbeResult = null, floatProbe = { skipped: 'CENTRE mode — router instrument only' };
  if (process.env.CENTRE === '1') {
    centreProbeResult = await centreProbe();
  } else {
  floatProbe = await floaterAggroProbe();   // v2: exercise the floaters layer early
  let idleLoops = 0;
  while (attempts.length < TARGET_N && Date.now() < wallStop && !playerDeath) {
    const did = await lootOneAttempt();
    if (did) { idleLoops = 0; continue; }
    const killed = await killOne();
    if (!killed) { idleLoops++; if (idleLoops > 2) break; }
  }
  }   // end non-CENTRE sweep body

  const tally = {
    n: attempts.length,
    opens: attempts.filter((a) => a.result === 'OPENED').length,
    empties: attempts.filter((a) => a.result === 'EMPTY-MESSAGE').length,
    silents: attempts.filter((a) => a.result === 'SILENT').length,
    invalid_pose_or_settle: invalids.length,
    gate: 'opens + empties == 15 (a SILENT click is the B38 defect)',
    kill_methods: { real_combat: kills.filter((k) => k.kill_method === 'real_combat').length,
      gm_killAll: gmKills },
    kills_recorded: kills.length, pool_exhausted: exhausted,
    e_rescued_silents: attempts.filter((a) => a.result === 'SILENT' && a.e_followup && a.e_followup.opened).length,
    gm_sethp_rescues: rescues,
  };

  const endState = await st();
  let context = null; try {
    const f = path.join(OUT, `loot_context_${BR}.jpg`);
    await page.screenshot({ path: f, type: 'jpeg', quality: 90 });
    context = { file: path.basename(f), pixels: jpgStats(f) };
  } catch (e) { context = { error: String(e) }; }

  const isCentre = process.env.CENTRE === '1';
  const centreRows = (centreProbeResult && centreProbeResult.rows) || [];
  const routerSelfAt = (r) => ((r.router_at_corpse_px || {}).hit || {}).type === 'self';
  const centreSilentSelf = centreRows.filter((r) => r.click_result === 'SILENT' && routerSelfAt(r));
  const refusedAll = centreRows.length > 0 && centreRows.every((r) => String(r.click_result).startsWith('not-clicked'));
  const centreReading = !centreProbeResult || centreProbeResult.skipped
    ? 'INSTRUMENT FAILED: ' + JSON.stringify(centreProbeResult || {})
    : (refusedAll
      ? 'INSTRUMENT REFUSED (harness): the rule-18 gate rejected every pose (drifts ' +
        centreRows.map((r) => r.same_turn_drift_px).join('/') + ' px, fresh ' +
        centreRows.map((r) => r.same_turn_fresh).join('/') + ', in_bounds ' +
        centreRows.map((r) => r.in_bounds).join('/') + '). Router read-backs are still valid '
        + '(same-turn): ' + (centreRows.some(routerSelfAt) ? 'a self answer WAS seen' : 'NO self answer at any pose')
      : (centreSilentSelf.length
      ? 'CONFIRMED (B38 root cause, deterministic): at ' +
        centreSilentSelf.map((r) => r.stand_off_m + ' m').join('/') +
        ' the game\'s router answers the corpse pixel with {type:"self"} and the real click goes SILENT — ' +
        'the hero\'s own torso sphere is first in Combat.pick()'
      : (centreRows.some((r) => routerSelfAt(r))
        ? 'router answers self at some poses but no click went SILENT there — self-band present, click still resolved'
        : 'NO self answer and NO silent at the clicked poses — self-band not manifesting on these bytes')));
  const gates = isCentre ? {
    four_poses_measured: centreRows.length === 4 &&
      centreRows.every((r) => !String(r.click_result).startsWith('not-clicked')),
    page_errors_zero: errors.length === 0,
  } : {
    n_attempts_15: tally.n >= TARGET_N,
    no_silent_clicks: tally.silents === 0,
    all_valid_clicks_canvas_received: attempts.length > 0 && attempts.every((a) => a.canvas_received_click),
    page_errors_zero: errors.length === 0,
  };
  const harnessShort = isCentre
    ? (!gates.four_poses_measured || !!playerDeath)
    : (!gates.n_attempts_15 || gates.all_valid_clicks_canvas_received === false || !!playerDeath);
  const inPageStamp = await page.evaluate(() => {
    try { return window.__northshire || null; } catch (e) { return null; }
  }).catch(() => null);
  const summary = {
    scenario: 'loot_sweep', v: 3.7, centre: isCentre,
    in_page_stamp: inPageStamp,
    anchor_evidence: anchorEvidence,
    floaters: {
      seen_swing_max: floatMaxSwing, seen_player_hit_max: floatMaxHit,
      swing_samples: swingSamples, hit_samples: hitSamples,
      pool_children: poolChildren, idle_class: idleClass, floaters_unreadable: floatUnreadable,
      probe: floatProbe,
      b12_note: floatUnreadable
        ? 'UNMEASURABLE instrument: pool_children=' + poolChildren + ' idle_class=' + idleClass +
          ' — do not read a B12 verdict from this row'
        : (floatProbe && floatProbe.damage_taken_delta > 0 && floatMaxHit === 0)
          ? 'floaters_seen=0 WHILE hits landed on the player — B12 damage-feedback regression, by name'
          : 'floaters layer exercised; see maxima + samples',
    },
    centre_probe: isCentre ? { reading: centreReading, result: centreProbeResult } : undefined,
    ok: isCentre ? (gates.four_poses_measured && gates.page_errors_zero)
      : (gates.n_attempts_15 && gates.no_silent_clicks && gates.all_valid_clicks_canvas_received && gates.page_errors_zero),
    unmeasurable: harnessShort
      ? ('only ' + tally.n + '/' + TARGET_N + ' valid attempts were producible (pool_exhausted=' + exhausted +
         ', playerDeath=' + (playerDeath || 'none') + ', wall_s=' + Math.round((Date.now() - t0) / 100) / 10 +
         ') — harness-side, do not read a game verdict from this row') : undefined,
    url: URL_, text_off: process.env.TEXTOFF === '1', branch_short: BR, phase, provenance, trace_installed: traceInstalled,
    combat_state: { at_spawn: combatAtSpawn, after_first_damage: combatAfterSwing,
      reading: combatAtSpawn && combatAtSpawn.autoAttack === false
        ? 'auto-attack ships OFF at spawn (B14 precondition violated on these bytes)' : undefined },
    gates,
    clock_legend: { wall: 'Date.now s', frames: 'counted rAF frames', click: 'viewport px at the settled projection' },
    camp: CAMP, target_n: TARGET_N,
    loot_tally: tally,
    silents_detail: attempts.filter((a) => a.result === 'SILENT'),
    attempts, invalid_attempts: invalids, kills, debug_assist: assist,
    stats_end: endState ? endState.stats : null,
    player_end: endState && endState.player ? { level: endState.player.level, xp: endState.player.xp, hp: endState.player.hp } : null,
    bag_end: endState ? (endState.bag || []).length : null,
    context_still: context, errors, duration_s: Math.round((Date.now() - t0) / 100) / 10,
  };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  await browser.close();
  console.log(JSON.stringify(summary));
  process.exit(summary.ok ? 0 : 1);
})().catch((e) => {
  const msg = { scenario: 'loot_sweep', ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch (x) {}
  console.log(JSON.stringify(msg)); process.exit(1);
});
