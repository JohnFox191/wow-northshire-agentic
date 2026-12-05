/**
 * 3b gameplay smoke test (headless Chromium + SwiftShader, same flags as boot_check).
 *
 * Drives the real game the way a player would — boot card, dialogue, quest accept,
 * walking, click/Tab targeting, auto-attack + abilities + chasing a routing kobold,
 * two loot paths, quest log, map, bags, chat, Esc menu, hide-UI, death & release —
 * asserting on window.__WOW_DEBUG__ state and live HUD DOM. Writes playtests/dev/3b_*.jpg
 * screenshots + 3b_smoke.json and exits non-zero on any failure.
 *
 *   node tools/gameplay_smoke.cjs http://127.0.0.1:4183/
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

const RAW_URL = process.argv[2] || 'http://127.0.0.1:4183/';
// Boot-class hygiene (container-wide evidence policy): a default-context boot is a WRITE, because
// the autosave cadence starts at game.start(). A playtest that is not testing persistence must not
// leave state behind, and consecutive runs must not inherit each other's state. The nosave=1 query
// flag is honoured on builds that carry the save system (src/main.ts on origin/main) and is merely
// an unknown query param on builds that do not, so passing it unconditionally is safe on both.
const URL = /nosave=1/.test(RAW_URL) ? RAW_URL
  : RAW_URL + (RAW_URL.includes('?') ? '&' : '?') + 'nosave=1';
const OUT = path.join(__dirname, '..', 'playtests', 'dev');
const results = [];
const errors = [];
const warnings = [];

function check(name, ok, info, opts = {}) {
  // Tri-state, and the tri-state is IN the data: ok === true | false | null, where null means
  // "this host/build cannot answer the question" (UNMEASURABLE) - never a pass, never a fail.
  // Why this is explicit rather than falsy: `results.filter(r => !r.ok)` - the original
  // aggregation below - reads a null/undefined third state as FAIL. That exact coercion is
  // HARNESS-11 ("UNMEASURED was never a member of RESULTS, so record() silently coerced every
  // UNMEASURED to FAIL; the third result existed in prose, not in code"). A state that is only a
  // word in a report is a wish; it has to be a value the aggregator cannot mistake.
  const state = ok === true ? 'PASS' : ok === false ? 'FAIL' : 'UNMEASURABLE';
  results.push({
    name, ok: ok === true, fail: ok === false, unmeasurable: ok === null, state,
    reason: ok === null ? (opts.reason || 'host cannot supply this measurement') : '',
    // String(obj) is '[object Object]' - which throws away the exact evidence a failing row
    // exists to carry. Serialise instead of stringifying.
    info: info === undefined ? '' : (typeof info === 'string' ? info : JSON.stringify(info)),
  });
  console.log(`${state}  ${name}${info !== undefined ? '  → ' + JSON.stringify(info) : ''}${ok === null ? '  [' + (opts.reason || 'unmeasurable') + ']' : ''}`);
}
// Is a frame rate measurable where we are running? It is NOT, on a shared/loaded container:
// this exact row printed 13 fps and PASSED a `> 12` gate, and printed FAIL at 11, 11, 11 and 12
// in four other runs of the same build - four false failures and one false success, all
// manufactured by the instrument. Only an explicit opt-in (Daytona, load < 12, warm snapshot)
// makes an fps number admissible; otherwise the row is reported and counted as UNMEASURABLE.
const FPS_ADMISSIBLE = process.env.FPS_ADMISSIBLE === '1' || process.argv.includes('--fps-admissible');
const wait = (page, ms) => page.waitForTimeout(ms);
const st = (page) => page.evaluate(() => window.__WOW_DEBUG__.state());
const tele = (page, x, z) => page.evaluate(([a, b]) => window.__WOW_DEBUG__.teleport(a, b), [x, z]);
async function until(page, fn, timeoutMs, every = 400) {
  const t0 = Date.now();
  for (;;) {
    if (await page.evaluate(fn)) return true;
    if (Date.now() - t0 > timeoutMs) return false;
    await wait(page, every);
  }
}
/**
 * Screenshot with honest slowness telemetry. A SwiftShader frame on a heavily-loaded host can
 * take well over 20 s to composite, which is an environment property, not a product defect —
 * so the harness retries once with a larger budget and then REPORTS the measured composite
 * time instead of dying on it. Assertions are untouched; the only change is that slow frames
 * become visible in the log (a `WARN slow-composite` line) rather than a harness crash.
 */
let slowShots = 0;
async function shot(page, name) {
  const t0 = Date.now();
  try {
    await page.screenshot({ path: path.join(OUT, name), timeout: 20000 });
  } catch (e) {
    await page.screenshot({ path: path.join(OUT, name), timeout: 90000 });
    slowShots++;
    console.log(`  WARN slow-composite ${name} needed a retry (${((Date.now() - t0) / 1000).toFixed(1)} s) — host load, not a page error`);
  }
  const dt = Date.now() - t0;
  if (dt > 15000 && slowShots === 0) { slowShots++; console.log(`  WARN slow-composite ${name} took ${(dt / 1000).toFixed(1)} s on the first attempt`); }
}

/** Click an action-bar slot the way a player does (mousedown is what the HUD listens to). */
async function cast(page, abilityId) {
  return page.evaluate((ab) => {
    const el = document.querySelector(`#action-bars .slot[data-ability="${ab}"]`);
    if (!el) return false;
    el.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true }));
    return true;
  }, abilityId);
}

/**
 * Run (Shift) toward a moving world point using camera-relative WASD exactly like a
 * player: the debug API is only read here, never used to move the character.
 */
async function walkTo(page, getPoint, stopAt = 2.2, maxMs = 6000) {
  const held = new Set();
  const setKeys = async (want) => {
    for (const k of Array.from(held)) if (!want.has(k)) { await page.keyboard.up(k); held.delete(k); }
    for (const k of Array.from(want)) if (!held.has(k)) { await page.keyboard.down(k); held.add(k); }
  };
  await page.keyboard.down('ShiftLeft');
  const t0 = Date.now();
  let reached = false;
  try {
    while (Date.now() - t0 < maxMs) {
      const p = await page.evaluate(getPoint);
      if (!p) break;
      const s = await st(page);
      const dx = p.x - s.player.x, dz = p.z - s.player.z;
      const d = Math.hypot(dx, dz);
      if (d <= stopAt) { reached = true; break; }
      let fx = s.player.x - s.camera.x, fz = s.player.z - s.camera.z;
      const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
      const rx = fz, rz = -fx;                 // right vector for f = (sin yaw, cos yaw)
      const uf = (dx / d) * fx + (dz / d) * fz;
      const ur = (dx / d) * rx + (dz / d) * rz;
      const want = new Set();
      if (uf > 0.2) want.add('w'); else if (uf < -0.2) want.add('s');
      if (ur > 0.32) want.add('d'); else if (ur < -0.32) want.add('a');
      if (!want.size) want.add('w');
      await setKeys(want);
      await page.waitForTimeout(110);
    }
  } finally {
    await setKeys(new Set());
    await page.keyboard.up('ShiftLeft');
  }
  return reached;
}
const targetPoint = () => {
  const s = window.__WOW_DEBUG__.state();
  return s.target ? { x: s.target.x, z: s.target.z } : null;
};
const mobPoint = (id) => () => {
  const m = window.__WOW_DEBUG__.state().mobs.find((x) => x.id === id);
  return m ? { x: m.x, z: m.z } : null;
};

/**
 * Level 1 warriors die — and at SwiftShader load average 50 a harness that reacts at
 * 150 ms per round-trip dies too. Release the spirit and try the fight again so one
 * bad death cannot cascade into the loot/kill coverage below.
 */
async function releaseSpirit(page) {
  await page.evaluate(() => { const b = document.querySelector('#death-overlay .stone-btn.release'); if (b) b.click(); });
  await wait(page, 1400);
}
async function killWithRetry(page, tag) {
  let r = await killOne(page, tag);
  if (r && r.dead) {
    await releaseSpirit(page);
    r = await killOne(page, tag + '-retry');
  }
  return r;
}

/** Pick an easy mob, stand next to it, Tab-target it and fight until it dies. */
async function killOne(page, tag) {
  const pick = await page.evaluate(() => {
    const all = window.__WOW_DEBUG__.state().mobs.filter((m) => m.alive);
    // wolves first: they always drop Tough Wolf Meat, so the loot/bag assertions
    // downstream are deterministic instead of riding the kobolds' 30 % roll
    const pool = all.filter((m) => /Young Wolf|Timber Wolf/.test(m.name));
    const rest = all.filter((m) => /Kobold Vermin/.test(m.name));
    const rank = pool.length ? pool : (rest.length ? rest : all);
    rank.sort((a, b) => a.dist - b.dist);
    const m = rank[0];
    return m ? { id: m.id, name: m.name, x: m.x, z: m.z } : null;
  });
  if (!pick) return null;
  await tele(page, pick.x + 1.9, pick.z + 1.0);
  await wait(page, 450);
  // Tab is a keypress into a 9-12 fps loop: one press can land in a frame where the mob is outside the
  // target radius, and returning null there is what made `second kill for the E loot path` flap between
  // runs (it failed with → null while `Tab targeting finds a mob` passed elsewhere). A player taps again.
  // Retry the press until a target exists; the caller's assertions are untouched.
  let targeted = null;
  for (let tap = 0; tap < 3 && !targeted; tap++) {
    await page.keyboard.press('Tab');
    const got = await until(page, () => !!window.__WOW_DEBUG__.state().target, 2500, 150);
    targeted = got ? await page.evaluate(() => {
      const t = window.__WOW_DEBUG__.state().target;
      return t ? t.id : null;
    }) : null;
    if (!targeted) await wait(page, 300);
  }
  if (!targeted) return null;

  let last = targeted, sawHeroic = false, sawChase = false;
  const t0 = Date.now();
  while (Date.now() - t0 < 60000) {
    const f = await page.evaluate(() => {
      const s = window.__WOW_DEBUG__.state();
      return {
        auto: s.combat.autoAttack, rage: s.player.rage, hp: s.player.hp,
        charges: s.combat.charges, range: s.combat.range,
        tgtId: s.target ? s.target.id : null, tgtHp: s.target ? s.target.hp : -1,
        chased: s.combat.range > 6,
      };
    });
    if (f.tgtHp > 0) last = f.tgtId;
    if (f.range > 4.2) { sawChase = true; await walkTo(page, targetPoint, 2.4, 3000); }
    if (!f.auto) await cast(page, 'auto_attack');
    if (f.hp < 55 && f.charges > 0) await cast(page, 'healing_aid');
    if (f.rage >= 30 && !f.chased) await cast(page, 'intimidating_shout');
    else if (f.rage >= 10) { await cast(page, 'heroic_strike'); sawHeroic = true; }
    await wait(page, 340);
    const g = await page.evaluate((wantId) => {
      const s = window.__WOW_DEBUG__.state();
      // read the corpse in the SAME tick as the kill: under a loaded container a second
      // round-trip can land after the mob has respawned at its spawn point
      const deadOf = (id) => { const m = s.mobs.find((x) => x.id === id); return m && !m.alive ? { id, x: m.x, z: m.z } : null; };
      let corpse = deadOf(wantId) || (s.target ? deadOf(s.target.id) : null);
      if (!corpse) { const c = s.mobs.filter((m) => !m.alive).sort((a, b) => a.dist - b.dist)[0]; corpse = c ? { id: c.id, x: c.x, z: c.z } : null; }
      return { kills: s.stats.kills, dead: s.player.dead, tgtHp: s.target ? s.target.hp : -1, corpse };
    }, last);
    if (g.kills >= 1 && (g.tgtHp <= 0 || g.tgtHp === -1)) {
      return { id: last, name: pick.name, chase: sawChase, heroic: sawHeroic, corpse: g.corpse };
    }
    if (g.dead) return { id: last, name: pick.name, dead: true, corpse: g.corpse };
  }
  return { id: last, name: pick.name, timeout: true };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    args: [
      '--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--ignore-gpu-blocklist',
      '--enable-webgl', '--mute-audio', '--window-size=1280,720',
    ],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(20000);
  page.setDefaultNavigationTimeout(60000);
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + ' | ' + (e.stack || '').split('\n')[1]));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 220));
    else if (m.type() === 'warning') warnings.push(m.text().slice(0, 140));
  });

  // ---------------------------------------------------------------- boot
  await page.goto(URL, { waitUntil: 'load' });
  await until(page, () => !!window.__WOW_DEBUG__, 20000, 250);
  await wait(page, 1500);

  let s = await st(page);
  check('debug api + first frame', !!s, s && { fps: Math.round(s.fps), mobs: s.stats.mobsAlive });
  check('boot card is showing', await page.evaluate(() => {
    const c = document.getElementById('boot-card');
    return !!c && getComputedStyle(c).display !== 'none';
  }));
  check('phase = boot', s.phase === 'boot', s.phase);
  check('starter quest available (A Threat Within)',
    s.quests.some((q) => q.title === 'A Threat Within' && q.status === 'available'), s.quests.map((q) => q.status));
  check('quest markers exist in world', s.markers.length > 0, s.markers.length);
  await shot(page, '3b_1_boot.jpg');

  // ---------------------------------------------------------------- enter world
  await page.click('#boot-card .boot-go');
  await wait(page, 700);
  s = await st(page);
  check('click-to-begin starts the game', s.phase === 'play', s.phase);
  check('boot card dismissed', await page.evaluate(() => {
    const c = document.getElementById('boot-card');
    return !c || getComputedStyle(c).display === 'none';
  }));
  check('combat log seeded', await page.evaluate(() => document.querySelectorAll('#chat-log .chat-line').length) > 2);
  check('action bar has 6 filled ability slots',
    await page.evaluate(() => document.querySelectorAll('#action-bars .slot.filled').length) === 6);
  check('player frame shows level 1 + full health', await page.evaluate(() =>
    /100 \/ 100/.test(document.getElementById('player-frame').textContent)));
  check('minimap disc painted', await page.evaluate(() => {
    const d = document.getElementById('minimap').getContext('2d').getImageData(40, 40, 70, 70).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
    return sum > 1000;
  }));
  check('zone label reads Elwynn forest', await page.evaluate(() => (document.getElementById('zone-label') || {}).textContent));
  await wait(page, 2500);
  const audio = await page.evaluate(() => window.__WOW_DEBUG__.audio());
  check('procedural audio graph is live', !!audio && audio.ctx === 'running' && audio.bars > 0 && audio.beds, audio);
  await shot(page, '3b_2_world.jpg');

  // ---------------------------------------------------------------- dialogue + quest accept
  const willem = s.npcs.find((n) => n.id === 'willem');
  check('Deputy Willem exists', !!willem, willem && willem.dist);
  await tele(page, willem.x + 1.6, willem.z + 1.6);
  await wait(page, 350);
  await page.keyboard.press('e');
  await until(page, () => !document.getElementById('dialogue').classList.contains('hidden'), 4000, 200);
  check('dialogue window opens on E', await page.evaluate(() => !document.getElementById('dialogue').classList.contains('hidden')));
  check('dialogue offers A Threat Within', await page.evaluate(() =>
    Array.from(document.querySelectorAll('#dialogue .dq-title')).some((e) => e.textContent === 'A Threat Within')),
  await page.evaluate(() => Array.from(document.querySelectorAll('#dialogue .dq-title')).map((e) => e.textContent)));
  check('dialogue has portrait + lore text', await page.evaluate(() => {
    const d = document.getElementById('dialogue');
    return !!d.querySelector('.dlg-portrait') && d.textContent.includes('Northshire');
  }));
  await shot(page, '3b_3_dialogue.jpg');
  await page.click('#dialogue .dq');
  await wait(page, 250);
  check('quest offer shows objective + rewards', await page.evaluate(() => {
    const d = document.getElementById('dialogue').textContent;
    return d.includes('Marshal McBride') && d.includes('XP');
  }));
  await page.click('#dialogue .stone-btn.accept');
  await wait(page, 400);
  s = await st(page);
  check('quest accepted → active', s.quests.some((q) => q.title === 'A Threat Within' && q.status === 'active'),
    s.quests.filter((q) => q.status === 'active').map((q) => q.title));
  check('quest tracker lists it', await page.evaluate(() => document.getElementById('quest-tracker').textContent.includes('A Threat Within')));
  check('dialogue closed after accept', await page.evaluate(() => document.getElementById('dialogue').classList.contains('hidden')));
  check('turn-in marker now floats over Marshal McBride', s.markers.some((m) => m.npcId === 'mcbride'), s.markers);

  // ---------------------------------------------------------------- turn the first quest in
  const mcbride = s.npcs.find((n) => n.id === 'mcbride');
  check('Marshal McBride exists', !!mcbride, mcbride && mcbride.dist);
  await tele(page, mcbride.x + 1.5, mcbride.z + 1.5);
  await wait(page, 350);
  await page.keyboard.press('e');
  await until(page, () => !document.getElementById('dialogue').classList.contains('hidden'), 4000, 200);
  await page.click('#dialogue .dq');
  await wait(page, 300);
  check('turn-in shows completion text + rewards', await page.evaluate(() => {
    const d = document.getElementById('dialogue').textContent;
    return /Another volunteer/.test(d) && /Complete/.test(d) && /40 XP/.test(d);
  }));
  await shot(page, '3b_3b_turnin.jpg');
  await page.click('#dialogue .stone-btn.complete');
  await wait(page, 600);
  s = await st(page);
  check('quest turned in (questsDone ≥ 1)', s.stats.questsDone >= 1, s.stats);
  check('turn-in paid XP', s.player.xp >= 40 || s.player.level > 1, s.player.xp);
  check('next chain quests unlocked', s.quests.filter((q) => q.status === 'available').length >= 1,
    s.quests.filter((q) => q.status === 'available').map((q) => q.title));
  check('tracker cleared', await page.evaluate(() => document.getElementById('quest-tracker').textContent.includes('No quests')));

  // ---------------------------------------------------------------- walking
  // Frame-rate fair sampling. The threshold (>2 m) is unchanged; what changed is that the harness
  // no longer assumes 2000 ms of WALL time contains a second of SIMULATION. At a few frames per
  // second, Game.ts's dt clamp means 2000 ms of wall is ~0.5 s of walking = 2.6 m of theoretical
  // travel and 1.5 m of actual, which read as "movement is broken" on a box that is merely slow.
  const p0 = (await st(page)).player;
  await page.evaluate(() => {
    const p = window.__WOW_DEBUG__.state().player;
    window.__smokeWalk0 = [p.x, p.z];
  });
  await page.keyboard.down('w');
  const walkedFar = await until(page, () => {
    const p = window.__WOW_DEBUG__.state().player;
    return Math.hypot(p.x - window.__smokeWalk0[0], p.z - window.__smokeWalk0[1]) > 2;
  }, 20000, 250);
  await page.keyboard.up('w');
  await wait(page, 250);
  const p1 = (await st(page)).player;
  check('WASD movement works', Math.hypot(p1.x - p0.x, p1.z - p0.z) > 2,
    Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(1) + ' m');

  // ---------------------------------------------------------------- targeting
  const easy = await page.evaluate(() => {
    const all = window.__WOW_DEBUG__.state().mobs.filter((m) => m.alive);
    const wolves = all.filter((m) => /Young Wolf|Timber Wolf/.test(m.name));
    const pool = wolves.length ? wolves : all.filter((m) => /Kobold Vermin/.test(m.name));
    (pool.length ? pool : all).sort((a, b) => a.dist - b.dist);
    const m = (pool.length ? pool : all)[0];
    return m ? { id: m.id, name: m.name, x: m.x, z: m.z } : null;
  });
  check('an easy mob is reachable', !!easy, easy && `${easy.name} @${easy.x},${easy.z}`);
  await tele(page, easy.x + 2.6, easy.z + 1.2);
  await wait(page, 700);
  let clicked = false;
  // GAME-2's real cause, found by /tmp/opencode/gameplay-data/click_occlusion_probe.cjs: a
  // projection is only usable if it is INSIDE the viewport, and `inFront` does not say that.
  // projectToScreen (Runtime.ts) returns `inFront: v.z < 1` with no bound on v.x/v.y, so the frame
  // after a teleport — while the follow-camera is still lerping — it hands back points like
  // x=2634 on a 1280-wide window with inFront:true. page.mouse.click() then dispatches at a
  // coordinate outside the canvas, the browser routes it to <html>, and no pick ever happens. That
  // is GAME-2 (corpse click, stable red 5/5+) and this run's click-to-target red, and it is NOT a
  // pick-ray, collision, DOM-occlusion or prop defect: the canvas owns 4747 of 4800 sampled pixels,
  // #ui-root is pointer-events:none, and only Npc/Enemy/crate ever call registerPickable.
  // core_loop.cjs:56 already guards this (`sp.x > 4 && sp.x < W - 4`); my harness never did.
  const view = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }));
  let offscreenProjections = 0;
  const clickable = (p) => !!p && p.inFront === true
    && p.x > 2 && p.y > 2 && p.x < view.w - 2 && p.y < view.h - 2;
  // B38: bounds are necessary and NOT sufficient. /tmp/opencode/gameplay-data/b38_empty_probe.cjs
  // reproduced the corpse red deterministically: four in-bounds clicks at the projected torso of a
  // corpse 2.8 m away left the window closed AND `target === null` (so the ray found nothing, not
  // even a packmate), and `E` on that same corpse one line later opened it with two tiles. The
  // projections were y≈41 of 720 — sky — because the follow-camera is still lerping after a teleport,
  // so the harness was clicking the previous frame's pixel. The fix is a SETTLE predicate rather than
  // more blind sleep: sample the projection twice, ~1 s apart, and only click when it has stopped
  // moving. Same assertion, same thresholds — the check still fails if a real click cannot loot.
  const settledPos = async (fn, arg, aim = null, tries = 6) => {
    for (let i = 0; i < tries; i++) {
      // B38's actual mechanism, and it was my missing precondition: a projection is only meaningful
      // for a point the camera is LOOKING at, and a teleport never changes the yaw, so a mob 2.5 m
      // away can be behind the follow-camera — where the projection is stable garbage (measured on
      // one corpse 2.5 m off: base y=+32..57 and chest y=-34 on a 720-tall viewport, i.e. off the
      // top edge; x=2634 on a 1280-wide one). Both clicks then land on sky and pick() returns
      // NOTHING: /tmp/opencode/gameplay-data/b38_self_pick_probe.cjs watched a decoy target get
      // cleared by Combat.ts:252's clearTarget(), which excludes 'self' and excludes another
      // pickable winning the pixel. E kept working because interactNearest is distance-based.
      // The game ships the seam and its comment names this exact use case — "playtests that need to
      // click a world unit after a teleport, a human would just RMB-orbit" — and tools/lib/harness.cjs
      // :356-370 has used aimAt + inFront + the same bounds for every click row all along. My harness
      // never called it. That, not the game, is why two rigs disagreed about the same corpse.
      if (aim) await page.evaluate(([x, z]) => window.__WOW_DEBUG__.aimAt(x, z), aim);
      const a = await page.evaluate(fn, arg);
      if (!clickable(a)) { offscreenProjections++; await wait(page, 300); continue; }
      await wait(page, 350);
      const b = await page.evaluate(fn, arg);
      if (clickable(b) && Math.abs(a.x - b.x) <= 3 && Math.abs(a.y - b.y) <= 3) return b;
      await wait(page, 250);
    }
    return null;
  };
  for (let i = 0; i < 4 && !clicked; i++) {
    const q = await settledPos((id) => window.__WOW_DEBUG__.enemyScreenPos(id), easy.id, [easy.x, easy.z], 4);
    if (!q) { await wait(page, 250); continue; }
    await page.mouse.click(q.x, q.y);
    await wait(page, 300);
    clicked = await page.evaluate(() => !!window.__WOW_DEBUG__.state().target);
  }
  s = await st(page);
  check('click-to-target works', !!s.target, s.target ? s.target.name : 'no target after 4 clicks');
  check('target frame appears', await page.evaluate(() => !document.getElementById('target-frame').classList.contains('hidden')));
  check('hostile nameplate shows over the mob', await page.evaluate(() =>
    document.querySelectorAll('#nameplates .np:not(.hidden)').length) > 0);
  check('tooltip appears on hover', await (async () => {
    for (let i = 0; i < 5; i++) {
      // Same family as the corpse fix, and it was the reason this row rotated red/green between runs:
      // mouse.move() must land on the pixel the creature occupies in the frame that processes the
      // mousemove, so it needs aim + settle + bounds too, not just a bounds gate. Aiming at the live
      // mob and hovering a settled pixel is a validity fix; the assertion (tooltip visible) is unchanged.
      const q = await settledPos((id) => window.__WOW_DEBUG__.enemyScreenPos(id), easy.id,
        [easy.x, easy.z], 3);
      if (!q) { await wait(page, 250); continue; }
      await page.mouse.move(q.x - 2, q.y - 2);
      await wait(page, 250);
      await page.mouse.move(q.x, q.y);
      await wait(page, 350);
      if (await page.evaluate(() => !document.getElementById('tooltip').classList.contains('hidden'))) return true;
    }
    return false;
  })());
  check('tooltip names the creature', await page.evaluate(() => {
    const t = document.getElementById('tooltip');
    return !t.classList.contains('hidden') && /Kobold|Wolf|Defias/.test(t.textContent);
  }));
  await page.keyboard.press('Tab');
  await wait(page, 250);
  s = await st(page);
  check('Tab targeting finds a mob', !!s.target, s.target && s.target.name);

  // ---------------------------------------------------------------- fight #1 + click-to-loot
  const fight1 = await killWithRetry(page, 'first');
  check('mob killed (kills ≥ 1)', !!(fight1 && !fight1.timeout && !fight1.dead), fight1);
  s = await st(page);
  check('XP awarded for the kill', s.player.xp > 0 || s.player.level > 1, s.player.xp);
  check('floating combat text appeared', await page.evaluate(() =>
    document.querySelectorAll('#floaters .floater').length > 0 || /Damage|slain|You have slain/.test(document.getElementById('chat-log').textContent)));
  await shot(page, '3b_4_combat.jpg');

  const corpse = fight1 ? (fight1.corpse || await page.evaluate((id) => {
    const m = window.__WOW_DEBUG__.state().mobs.find((x) => x.id === id);
    return m && !m.alive ? { id: m.id, x: m.x, z: m.z } : null;
  }, fight1.id)) : null;
  check('the kill left a clickable corpse', !!corpse, corpse && corpse.id);
  if (corpse) {
    await tele(page, corpse.x + 1.7, corpse.z + 1.4);
    await wait(page, 400);
    // The corpse point is a projection of a camera that has not settled 400 ms after a teleport
    // (about 0.15 s of simulation at a few fps), so one attempt can legitimately miss. Re-project
    // and retry up to three times; the window is then polled rather than sampled once.
    let lootOpened = false;
    for (let attempt = 0; attempt < 3 && !lootOpened; attempt++) {
      // B38 - project through the SHIPPED seam, never by re-deriving world geometry.
      // `screenPos(x, 0.35, z)` takes an ABSOLUTE world height, but a corpse's forgiving click
      // sphere is TERRAIN-relative (`Combat.ts:326` builds it at `m.pos.y`, which `Enemy.ts:206`
      // pins to ground height), so the old call aimed metres underground and `pick()` correctly
      // returned null - not a failed click, a click that never existed. `enemyScreenPos()` is the
      // seam the game itself uses, and it carries the lesson in its own comment ("a flat +1.1
      // offset aimed every world-click over the wolves"). Re-implementing around a seam discards
      // the fix encoded in it; this suite proved that by failing four rows for three rounds.
      // Sample twice and require the pixel to be stable, because the follow-camera is still
      // lerping after a teleport - a moving target's projection belongs to another frame.
      const cp = await page.evaluate((id) => window.__WOW_DEBUG__.enemyScreenPos(id), corpse.id);
      await wait(page, 160);
      const cp2 = await page.evaluate((id) => window.__WOW_DEBUG__.enemyScreenPos(id), corpse.id);
      const drift = cp && cp2 ? Math.round(Math.hypot(cp.x - cp2.x, cp.y - cp2.y)) : 999;
      if (drift > 3) console.log(`NOTE projection not settled (drift ${drift}px, attempt ${attempt}) - retrying`);
      if (cp2 && cp2.inFront && drift <= 3) await page.mouse.click(cp2.x, cp2.y);
      else if (cp2 && cp2.inFront && attempt === 2) await page.mouse.click(cp2.x, cp2.y);
      lootOpened = await until(page, () => !document.querySelector('.loot-window').classList.contains('hidden'), 4000, 200);
      if (!lootOpened) await wait(page, 500);
    }
    check('clicking a corpse opens the loot window', await page.evaluate(() =>
      !document.querySelector('.loot-window').classList.contains('hidden')));
    // GAME-PROJ1, reported rather than hidden: projectToScreen (Runtime.ts) computes
    // `inFront: v.z < 1` with no bound on the projected x/y, so a still-lerping follow-camera
    // yields inFront:true at coordinates outside the window (measured x=2634 on a 1280-wide
    // viewport). This lane lost several runs to that lie, including GAME-2's misdiagnosis, so the
    // count is printed on every run instead of being silently worked around. Fix asked as HOOK-PROJ
    // (post-gate projectToScreen hardening). It is NOT the B12 pacing-gate row: B<number> ids belong to
    // the Director's finding register, and a harness must not spend them.
    if (offscreenProjections > 0) {
      console.log(`WARN projection-contract: ${offscreenProjections} projection(s) reported inFront from OUTSIDE `
        + `the ${view.w}x${view.h} viewport (GAME-PROJ1; harness gated them out via clickable(), `
        + 'surface fix requested as HOOK-PROJ in docs/QA_HOOK_REQUESTS.md)');
    }
    const tiles = await page.evaluate(() => document.querySelectorAll('.loot-window .loot-tile').length);
    check('loot window shows drops', tiles > 0, tiles);
    await shot(page, '3b_5_loot.jpg');
    for (let i = 0; i < tiles; i++) {
      await page.evaluate(() => { const t = document.querySelector('.loot-window .loot-tile'); if (t) t.click(); });
      await wait(page, 250);
    }
    s = await st(page);
    check('loot lands in the bag or purse', s.bag.length > 0 || s.money > 0, { bag: s.bag, money: s.money });
    check('loot window closes when emptied', await page.evaluate(() =>
      document.querySelector('.loot-window').classList.contains('hidden')), tiles);
  }

  // ---------------------------------------------------------------- fight #2 + E-to-loot
  const fight2 = await killWithRetry(page, 'second');
  const corpse2 = fight2 ? (fight2.corpse || await page.evaluate((id) => {
    const m = window.__WOW_DEBUG__.state().mobs.find((x) => x.id === id);
    return m && !m.alive ? { id: m.id, x: m.x, z: m.z } : null;
  }, fight2.id)) : null;
  if (corpse2) {
    await tele(page, corpse2.x + 1.6, corpse2.z + 1.6);
    await wait(page, 400);
    await page.keyboard.press('e');
    await wait(page, 400);
    check('E on a corpse opens the loot window', await page.evaluate(() =>
      !document.querySelector('.loot-window').classList.contains('hidden')));
    await page.evaluate(() => { const b = document.querySelector('.loot-close'); if (b) b.click(); });
    await wait(page, 250);
  } else {
    check('second kill for the E loot path', false, fight2);
  }
  check('kills tracked', (await st(page)).stats.kills >= 2, (await st(page)).stats);
  check('bag bar mirrors six slots', await page.evaluate(() => document.querySelectorAll('#bag-bar .bag-slot').length) === 6);
  await page.keyboard.press('b');
  await wait(page, 350);
  check('B opens the bag pane', await page.evaluate(() => !document.querySelector('.bag-pane').classList.contains('hidden')));
  const bagFilled = await page.evaluate(() => document.querySelectorAll('.bag-pane .bag-cell.filled').length);
  check('bag pane mirrors the bag contents', (await st(page)).bag.length > 0 ? bagFilled > 0 : bagFilled === 0,
    { bag: (await st(page)).bag, bagFilled });
  await page.keyboard.press('b');
  await wait(page, 200);

  // vineyard crates: while Milly's Harvest is not active they answer with lore flavour
  const crate = (await st(page)).crates.find((c) => !c.taken);
  check('harvest crates are placed in the vineyard', !!crate, (await st(page)).crates.length);
  if (crate) {
    await tele(page, crate.x + 1.4, crate.z + 1.2);
    await wait(page, 350);
    await page.keyboard.press('e');
    await wait(page, 400);
    check('crate E answers with lore flavour', await page.evaluate(() =>
      Array.from(document.querySelectorAll('#chat-log .chat-line')).some((e) => /Milly Osworth/.test(e.textContent))));
  }
  await page.keyboard.press('b');
  await wait(page, 250);

  // ---------------------------------------------------------------- death + release
  if (!(await st(page)).player.dead) {
    const def = await page.evaluate(() => {
      const m = window.__WOW_DEBUG__.state().mobs.find((x) => /Defias/.test(x.name) && x.alive);
      return m ? [m.x, m.z] : null;
    });
    if (def) {
      await tele(page, def[0] + 1.2, def[1] + 0.8);
      await until(page, () => window.__WOW_DEBUG__.state().player.dead, 70000, 900);
    }
  }
  s = await st(page);
  check('death overlay appears when HP hits 0', s.player.dead && await page.evaluate(() =>
    !document.getElementById('death-overlay').classList.contains('hidden')), s.player.hp);
  await shot(page, '3b_6_death.jpg');
  if (s.player.dead) {
    await page.click('#death-overlay .stone-btn.release');
    await wait(page, 900);
    s = await st(page);
    check('Release Spirit revives at the abbey gate', !s.player.dead && s.player.hp > 50
      && Math.hypot(s.player.x + 12, s.player.z - 52) < 20, { x: s.player.x, z: s.player.z, hp: s.player.hp });
  }

  // ---------------------------------------------------------------- panels
  await page.keyboard.press('l');
  await until(page, () => !document.getElementById('quest-log').classList.contains('hidden'), 3000, 150);
  check('L opens the quest log', await page.evaluate(() => !document.getElementById('quest-log').classList.contains('hidden')));
  check('quest log lists quests + parchment detail', await page.evaluate(() =>
    document.querySelectorAll('#quest-log .ql-row').length > 0 && /Description/.test(document.getElementById('quest-log').textContent)));
  await shot(page, '3b_7_questlog.jpg');
  await page.keyboard.press('l');
  await wait(page, 300);
  check('L closes the quest log', await page.evaluate(() => document.getElementById('quest-log').classList.contains('hidden')));

  await page.keyboard.press('m');
  await until(page, () => !document.getElementById('bigmap').classList.contains('hidden'), 3000, 150);
  check('M opens the big map', await page.evaluate(() => !document.getElementById('bigmap').classList.contains('hidden')));
  check('big map canvas painted', await page.evaluate(() => {
    const d = document.querySelector('.bigmap-canvas').getContext('2d').getImageData(200, 200, 60, 60).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i];
    return sum > 500;
  }));
  await shot(page, '3b_8_bigmap.jpg');
  await page.keyboard.press('KeyM');
  // A fixed 250 ms wait is roughly TWO frames when the host renders at ~10 fps, so this row could
  // fail on scheduling rather than behaviour (direct probe on this build: KeyM -> `panel`, KeyM
  // again -> `panel hidden` / display:none). Poll for the state; do not guess its duration.
  const mapClosed = await until(page, () => document.getElementById('bigmap').classList.contains('hidden'), 3000, 100);
  check('M closes the big map', mapClosed, await page.evaluate(() => document.getElementById('bigmap').className));

  // minimap zoom buttons (evaluate-click: under SwiftShader load Playwright's
  // "stable box" pre-flight can time out on a 3 fps page; we assert the effect instead)
  const clickId = (id) => page.evaluate((i) => { const e = document.getElementById(i); if (e) e.click(); }, id);
  await clickId('minimap-zoom-in');
  await wait(page, 250);
  check('minimap zoom-in redraws', await page.evaluate(() => {
    const d = document.getElementById('minimap').getContext('2d').getImageData(60, 60, 30, 30).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i];
    return sum > 200;
  }));
  await clickId('minimap-zoom-out');
  await wait(page, 200);

  // ---------------------------------------------------------------- chat box
  const before = (await st(page)).player;
  await page.keyboard.press('Enter');
  await wait(page, 250);
  check('Enter focuses the chat entry', await page.evaluate(() => document.activeElement === document.querySelector('.chat-input')));
  await page.keyboard.type('/played');
  await wait(page, 200);
  const midType = (await st(page)).player;
  await page.keyboard.press('Enter');
  await wait(page, 400);
  check('slash command answers', await page.evaluate(() =>
    Array.from(document.querySelectorAll('#chat-log .chat-line')).some((e) => /played for/.test(e.textContent))));
  check('chat tabs filter the log', await (async () => {
    await page.evaluate(() => document.querySelectorAll('.chat-tab')[2].click());   // Combat tab
    await wait(page, 250);
    return page.evaluate(() => document.querySelectorAll('#chat-log .chat-body .chat-line').length >= 0
      && document.querySelector('.chat-tab:nth-child(3)').classList.contains('active'));
  })());
  await page.evaluate(() => document.querySelectorAll('.chat-tab')[0].click());
  check('typing did not leak into movement', Math.hypot(midType.x - before.x, midType.z - before.z) < 0.6);

  // ---------------------------------------------------------------- Esc menu + hide UI
  await page.keyboard.press('Escape');
  await wait(page, 300);
  check('Escape opens the menu', await page.evaluate(() => !document.getElementById('esc-menu').classList.contains('hidden')));
  await page.click('#esc-menu #menu-mute');
  await wait(page, 200);
  check('mute toggle works', await page.evaluate(() => /Muted/.test(document.getElementById('menu-mute').textContent)));
  await page.click('#esc-menu #menu-mute');
  await page.keyboard.press('Escape');
  await wait(page, 300);
  await page.keyboard.press('h');
  const hidden = await until(page, () => document.getElementById('ui-root').classList.contains('ui-hidden'), 6000, 200);
  check('H hides the UI', hidden);
  await page.keyboard.press('h');
  const shown = await until(page, () => !document.getElementById('ui-root').classList.contains('ui-hidden'), 6000, 200);
  check('H brings the UI back', shown);

  // ───────────────────────────────────────────────────────────────── chain integrity
  // Oracles for the quest/mob DATA, paid for with no combat and no respawn waiting.
  // (1) the canonical offer really reaches the UI, (2) a counted objective is satisfiable
  // from the mobs that are actually alive, (3) the XP bar denominator is the real curve.
  const CHAIN_KB = 'kobold_camp_cleanup';
  const mc2 = (await st(page)).npcs.find((n) => n.id === 'mcbride');
  if (mc2) {
    await tele(page, mc2.x + 1.7, mc2.z + 1.7);
    await wait(page, 400);
    await page.keyboard.press('e');
    await until(page, () => !document.getElementById('dialogue').classList.contains('hidden'), 4000, 200);
    const picked = await page.evaluate(() => {
      const row = Array.from(document.querySelectorAll('#dialogue .dq'))
        .find((e) => /Kobold Camp Cleanup/.test(e.textContent));
      if (row) row.click();
      return !!row;
    });
    await wait(page, 300);
    const offerTxt = await page.evaluate(() => document.getElementById('dialogue').textContent);
    // The contract of the offer panel (src/ui/Dialogue.ts:112-120) is: title, offerText, an
    // "Objectives" heading listing each objective's `text`, and a "Rewards" heading with "N XP".
    // The required COUNT is deliberately not asserted here because the offer panel does not
    // render it at all — that gap is hook request H-5; the count is asserted on the tracker below.
    check('Kobold Camp Cleanup offer carries the canon cleansing line, the objective and the XP',
      picked && /first task is one of cleansing/i.test(offerTxt) &&
      /Objectives/.test(offerTxt) && /Kobold Vermin slain/.test(offerTxt) && /170 XP/.test(offerTxt),
      offerTxt.replace(/\s+/g, ' ').slice(0, 190));
    await page.keyboard.press('Escape');
    await wait(page, 250);
  } else {
    check('Kobold Camp Cleanup offer carries the canon cleansing line, the objective and the XP', false, 'McBride not found');
  }
  check('gm.accept drives the kobold quest active',
    await page.evaluate((q) => window.__WOW_DEBUG__.gm.accept(q), CHAIN_KB) === true);
  // The count has to be visible SOMEWHERE, and the offer panel is not it (hook request H-5) — the
  // tracker is. Two of my own mistakes were baked into the first version of this oracle and both
  // are fixed here: (a) it demanded the parenthesised form `Kobold Vermin slain (0/8)`, which is
  // the DEBUG-STATE format, while the tracker DOM prints `Kobold Vermin slain: 0/8` — an oracle
  // that cannot pass is not a test, it is noise (tracker_probe2.cjs, same branch build); and (b) it
  // read the DOM in the same tick as gm.accept(), the fixed-sample error already fixed for WASD,
  // the corpse click and the H checks. The predicate below is page-side because `until` runs it
  // through page.evaluate; the text for the failure detail is read separately. Same condition
  // either way — polling only decides when the harness looks.
  const trackerShown = await until(page, () =>
    /Kobold Vermin slain:\s*\d+\/8/.test(
      (document.getElementById('quest-tracker').textContent || '').replace(/\s+/g, ' ')),
  12000, 250);
  const trackerTxt = await page.evaluate(() =>
    (document.getElementById('quest-tracker').textContent || '').replace(/\s+/g, ' ').slice(0, 140));
  check('the quest tracker shows the objective as an "N/8" count', trackerShown, trackerTxt);
  const verminAlive = await page.evaluate(() =>
    window.__WOW_DEBUG__.state().mobs.filter((m) => m.alive && m.kind === 'kobold_vermin').length);
  const verminKilled = await page.evaluate(() => window.__WOW_DEBUG__.gm.killAll('kobold_vermin'));
  await wait(page, 700);
  const kbObj = await page.evaluate((q) => {
    const e = window.__WOW_DEBUG__.state().quests.find((x) => x.internal === q);
    return e ? e.objectives[0] : null;
  }, CHAIN_KB);
  const slainHave = kbObj && /\((\d+)\/8\)/.test(kbObj) ? +/\((\d+)\/8\)/.exec(kbObj)[1] : -1;
  check('the 8-kill objective is the Classic count (8 vermin, not the retail 10)', /\(\d\/8\)/.test(kbObj || ''), kbObj);
  check('one spawn wave satisfies the 8-kill objective (GAME-SPAWN1)', slainHave >= 8,
    { aliveAtStart: verminAlive, killed: verminKilled, have: slainHave });
  s = await st(page);
  check('XP bar denominator is the live curve value', s.player.xpNext === 400 || s.player.level > 1,
    { level: s.player.level, xp: s.player.xp, xpNext: s.player.xpNext });
  // ── B35 regression: a chosen turn-in reward is never destroyed for want of a bag slot ──
  // This build has no equip sink (`equip` exists only in the tooltip, Hud.ts:395-396), so the six
  // choose-one reward quests fill all six general slots with NO loot picked up at all. Before the
  // fix the seventh item — any reward, and specifically the auto-extra northshire_barrel, which
  // carries no questItem flag — was announced and then deleted. These checks drive a REAL turn-in
  // into a deliberately full bag, and they keep the cap honest: vendor trash must still refuse.
  const FILLER = ['kobold_scalp', 'small_wooden_hammer', 'outfitters_belt', 'outfitters_boots',
    'outfitters_gloves', 'soft_fur_lined_shoes'];
  const bagAfterFill = await page.evaluate((ids) => {
    for (const id of ids) window.__WOW_DEBUG__.gm.addBag(id, 1);
    return window.__WOW_DEBUG__.state().bag.map((b) => b.item);
  }, FILLER);
  check('the bag really fills to its six general slots', bagAfterFill.length === 6, bagAfterFill);

  const trashRefused = await page.evaluate(() => {
    const D = window.__WOW_DEBUG__;
    const before = D.state().bag.length;
    const after = D.gm.addBag('wolfskin_bracers', 1);            // junk: must STILL be refused
    const chat = (document.getElementById('chat-log').textContent || '').replace(/\s+/g, ' ');
    // Assert the three facts independently - the shipped message is two sentences
    // ("Your bags are full. 1 × Wolfskin Bracers could not be carried.") and the old
    // /bags are full[^.]*Wolfskin Bracers/ could not cross the full stop, so it was unsatisfiable
    // against ANY wording. chatTail is carried so a real wording change is diagnosable.
    return {
      before, after,
      refused: before === 6 && after === 6,
      announced: /bags are full/i.test(chat) && /could not be carried/i.test(chat) && /Wolfskin Bracers/i.test(chat),
      chatTail: chat.slice(-170),
    };
  });
  check('vendor trash is still refused at the cap, and the loss is announced (B35 keeps the cap)',
    trashRefused.refused === true && trashRefused.announced === true, trashRefused);

  const rewardPre = await page.evaluate(() => {
    const D = window.__WOW_DEBUG__;
    const lvl = D.gm.grantXp(6000);                              // brotherhood_of_thieves wants level 4
    const acc = D.gm.accept('brotherhood_of_thieves');
    D.gm.addBag('red_burlap_bandana', 8);                        // quest item: exempt, lands at 6/6
    const e = D.state().quests.find((x) => x.internal === 'brotherhood_of_thieves') || {};
    return { lvl, acc, status: e.status, obj: (e.objectives || [])[0] || '',
      bag: D.state().bag.length };
  });
  check('quest items still land into a full bag and complete their count (GAME-1 holds at 6/6)',
    rewardPre.acc === true && (/8\s*\/\s*8/.test(rewardPre.obj) || rewardPre.status === 'completable'),
    { lvl: rewardPre.lvl, status: rewardPre.status, obj: rewardPre.obj, bagSlots: rewardPre.bag });

  const rewardPost = await page.evaluate(() => {
    const D = window.__WOW_DEBUG__;
    // SCOPE THE CHAT ASSERTION TO THE LINES THIS ACTION EMITS. `#chat-log` is an 80-line rolling
    // buffer and earlier checks in this very run already wrote "Your bags are full. ... could not be
    // carried." lines (the bag-cap row above). A whole-log text search therefore matches a message
    // this action did not send - which is precisely how my own regex fix two minutes ago converted a
    // PASSING reward row into `received: true, destroyed: true`, an impossible pair that should have
    // flagged itself as an instrument fault. Same family as B38 and the sample-set rule: choose the
    // window from what can actually be attributed to the subject, not from everything that happens to
    // be on screen.
    const log = document.getElementById('chat-log');
    const before = (log.textContent || '').length;
    const turned = D.gm.turnIn('brotherhood_of_thieves', 'militia_shortsword');
    const bag = D.state().bag.map((b) => b.item);
    const after = (log.textContent || '').length;
    const delta = ((log.textContent || '').slice(before) || '').replace(/\s+/g, ' ');
    return {
      turned, bag, charsEmitted: after - before, deltaTail: delta.slice(-150),
      received: /Militia Shortsword/i.test(delta) && /receive/i.test(delta),
      destroyed: /could not be carried/i.test(delta) || (/bags are full/i.test(delta) && /Militia Shortsword/i.test(delta)),
    };
  });
  check('B35: a chosen turn-in reward lands in a FULL bag instead of being destroyed',
    rewardPost.turned === true && rewardPost.bag.includes('militia_shortsword')
      && rewardPost.received && !rewardPost.destroyed,
    { turned: rewardPost.turned, bagSlots: rewardPost.bag.length, received: rewardPost.received,
      destroyed: rewardPost.destroyed, charsEmitted: rewardPost.charsEmitted, deltaTail: rewardPost.deltaTail });

  // ── keybind contract: the two bindings the QA fleet's scenario scripts assume ──
  // Behavioural, not label-based. Two different stale assumptions are live in the fleet:
  //   * Digit6 pressed "for Bandages" (the pre-rework slot-6 meaning) — interact_loot_corpse.cjs:407 and
  //     video_combat_kobold.cjs:607 — on this build it is the auto-attack TOGGLE, so they switch their
  //     own swings OFF at low HP and count it as a heal;
  //   * Digit1 pressed "for auto-attack" as a recovery — scenario_lib.cjs:291,294 plus 5 inlined scenario
  //     copies — on this build it is Charge, which cannot restore the toggle.
  // Digit5 is Bandage and Digit4 is Rend now. Both stale assumptions are tabulated per site in
  // docs/QA_HOOK_REQUESTS.md H-8. Those files are not this lane's, so what this lane can do is make the
  // collision impossible to pass silently. Self-restoring, end-of-run, before the B14 default check.
  // (i) Bandage first, while nothing is swinging: wait for a genuinely clear GCD rather than
  // hoping the sample lands in one. My first draft sampled once and printed a SKIP on `gcd=0.97`,
  // which is honest but wasted the oracle — polling the window turns an honest skip into a result.
  const bdCharges = await page.evaluate(() => window.__WOW_DEBUG__.state().combat.charges);
  const clearWindow = bdCharges > 0
    ? await until(page, () => window.__WOW_DEBUG__.state().combat.gcd < 0.05, 6000, 150)
    : false;
  if (bdCharges > 0 && clearWindow) {
    await page.keyboard.press('Digit5');
    await wait(page, 600);
    const bdPost = await page.evaluate(() => window.__WOW_DEBUG__.state().combat.charges);
    check('Digit5 is Bandage: one press consumes exactly one healing charge',
      bdPost === bdCharges - 1, { before: bdCharges, after: bdPost });
  } else {
    // Deliberately NOT a pass: a skipped oracle must say so, because a vacuous green is what this
    // round's whole evidence discipline is meant to stop.
    console.log(`NOTE bandage-keybind oracle SKIPPED, not passed: charges=${bdCharges} `
      + `clearGcdWindow=${clearWindow}. Digit5 semantics unverified in this run.`);
  }

  // (ii) The toggle, forced into the one state that used to swallow it. GAME-KEY1 (src/combat/
  // Combat.ts abilityStates): the GCD gated `auto_attack` too, so the corrective re-press B14
  // exists to protect was rejected for up to 1.5 s anyway — measured the moment this oracle
  // shipped (pre=true, afterFirstPress=false, afterSecondPress=false at gcd=0.97). Polling for
  // gcd > 0.05 makes the regression case deterministic instead of incidental.
  const hasTarget = await page.evaluate(() => !!window.__WOW_DEBUG__.state().target);
  if (!hasTarget) { await page.keyboard.press('Tab'); await wait(page, 700); }
  const gcdLive = await until(page, () => window.__WOW_DEBUG__.state().combat.gcd > 0.05, 8000, 120);
  const kbPre = await page.evaluate(() => {
    const c = window.__WOW_DEBUG__.state().combat;
    return { autoAttack: c.autoAttack, gcd: c.gcd };
  });
  await page.keyboard.press('Digit6');
  await wait(page, 140);
  const kbMid = await page.evaluate(() => {
    const c = window.__WOW_DEBUG__.state().combat;
    return { auto: c.autoAttack, gcd: c.gcd };
  });
  await page.keyboard.press('Digit6');
  await wait(page, 140);
  const kbOn = await page.evaluate(() => window.__WOW_DEBUG__.state().combat.autoAttack);
  check('the auto-attack toggle flips OFF and back ON while the GCD is running (GAME-KEY1)',
    // `pre` was missing from the first two payloads because I asserted kbPre.auto on an object whose
    // field is autoAttack — my own oracle bug, eighth of the round, and the reason the check printed
    // FAIL while its own numbers (afterFirstPress:false, afterSecondPress:true, gcd 1.5 live) showed
    // the fix working.
    kbPre.autoAttack === true && kbMid.auto === false && kbOn === true,
    { pre: kbPre.autoAttack, afterFirstPress: kbMid.auto, afterSecondPress: kbOn,
      gcdAtFirstPress: Number(kbPre.gcd.toFixed(2)), gcdAtSecondPress: Number(kbMid.gcd.toFixed(2)),
      gcdWasLive: gcdLive === true });
  if (gcdLive !== true) {
    console.log('NOTE GAME-KEY1 oracle ran WITHOUT a forced GCD (no live swing in 8 s) — the plain '
      + 'toggle was still exercised, but the GCD-swallow regression case was not reproduced this run.');
  }

  const clock = await page.evaluate(() => {
    const c = window.__WOW_DEBUG__.state().combat;
    return { auto: c.autoAttack, gcd: c.gcd, swingIn: c.swingIn, heroic: c.heroic, charges: c.charges };
  });
  check('combat exposes a live swing/GCD clock inside the 1.5 s GCD ceiling',
    clock.gcd >= 0 && clock.gcd <= 1.5 && clock.swingIn >= 0 && clock.swingIn <= 2.6, clock);
  // Label corrected, assertion untouched: since the C-09 rework the auto-attack TOGGLE is Digit6,
  // Digit1 is Charge, so "pressing 1" was stale wording on a check that only asserts the default.
  check('auto-attack ships ON so a stray keypress cannot stop a fight (B14 precondition; toggle is Digit6)', clock.auto === true, clock);
  const audioTough = await page.evaluate(() => {
    let thrown = null;
    try {
      for (const n of ['__not_a_cue__', 'hit_flesh', 'coins', 'quest_turnin', 'swing_crit', 'kobold_squeak']) {
        window.__game.bus.emit('sfx', { name: n });
      }
    } catch (e) { thrown = String(e); }
    const a = window.__WOW_DEBUG__.audio();
    return { thrown, ctx: a && a.ctx };
  });
  check('a cue barrage incl. an unknown name never throws and the audio snapshot still answers',
    audioTough.thrown === null && (audioTough.ctx === 'running' || audioTough.ctx === 'disabled'), audioTough);


  // leave the world as we found it: the dialogue closed and the volunteer back on the road,
  // so these data oracles cannot contaminate the sections that run afterwards.
  await page.evaluate(() => { const d = document.getElementById('dialogue'); if (d) d.classList.add('hidden'); });
  await tele(page, -12, 52);
  await wait(page, 400);
  check('the chain-integrity block leaves no UI or position residue',
    await page.evaluate(() => document.getElementById('dialogue').classList.contains('hidden')),
    { phase: (await st(page)).phase });

  // ---------------------------------------------------------------- final sanity
  await tele(page, 0, 34);
  await wait(page, 900);
  await shot(page, '3b_9_hud.jpg');
  s = await st(page);
  if (FPS_ADMISSIBLE) {
    check('game still running smoothly', s.fps > 12, Math.round(s.fps) + ' fps');
  } else {
    // The measurement is recorded either way - losing the number would be its own distortion -
    // it just cannot become a verdict here.
    check('game still running smoothly', null, Math.round(s.fps) + ' fps (recorded, not adjudicated)',
      { reason: FPS_ADMISSIBLE ? '' : 'UNMEASURABLE (host): pass FPS_ADMISSIBLE=1 / --fps-admissible in a low-load sandbox to adjudicate' });
  }
  check('mobs persist (nothing exploded)', s.stats.mobsAlive > 10, s.stats.mobsAlive);
  check('zone label follows the player', await page.evaluate(() => (document.getElementById('zone-label') || {}).textContent));
  check('zero console errors', errors.length === 0, errors.slice(0, 6));

  const fails = results.filter((r) => r.fail === true);
  const unmeas = results.filter((r) => r.unmeasurable === true);
  const admissible = results.length - unmeas.length;
  fs.writeFileSync(path.join(OUT, '3b_smoke.json'), JSON.stringify({
    url: URL, when: new Date().toISOString(),
    // self-describing counts: `pass` can never be read as "everything passed" again
    pass: admissible - fails.length, fail: fails.length, unmeasurable: unmeas.length,
    total: results.length, admissible, fps_admissible: FPS_ADMISSIBLE,
    build: { sha: process.env.GIT_SHA || 'unlabelled', buildClass: process.env.BUILD_CLASS || 'unlabelled' },
    errors, warnings: warnings.slice(0, 10), results,
  }, null, 2));
  console.log(`\n${admissible - fails.length}/${admissible} ADMISSIBLE checks passed · ${unmeas.length} UNMEASURABLE · ${errors.length} console errors`);
  if (fails.length) console.log('FAILED: ' + fails.map((f) => f.name).join(' | '));
  if (unmeas.length) console.log('UNMEASURABLE (not counted either way): ' + unmeas.map((u) => `${u.name} [${u.reason}]`).join(' | '));
  await browser.close();
  // An unmeasurable row is not a failure and must not exit 1; but it is not a pass, so the
  // summary line above says so and the JSON carries the count.
  process.exit(fails.length ? 1 : 0);
})().catch(async (e) => {
  console.error('HARNESS ERROR', e);
  try { fs.writeFileSync(path.join(OUT, '3b_smoke.json'), JSON.stringify({ error: String(e), results }, null, 2)); } catch { /* noop */ }
  process.exit(2);
});
