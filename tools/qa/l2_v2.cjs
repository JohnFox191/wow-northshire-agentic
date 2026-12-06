// Contract: node tools/qa/l2_v2.cjs <URL> [args] -> plays the L1->L2 chain on real XP with the shipped kit and streams per-pull survivability evidence.
// From the gameplay-data lane (H-10 / HOOK-SNAP / spawn-band work, docs/GAMEPLAY_AUDIT.md 11i-11j).
// Reads the game through window.__WOW_DEBUG__ and, for spatial questions, window.__game.world
// (the shipped predicates) -- these never re-derive geometry, because a probe that recomputes
// the answer instead of asking the seam is how B38 was once closed falsely.
/**
 * L2 SURVIVABILITY (v2) — the row the Director retired from his own claim and handed to this lane.
 *
 * His "the camp is survivable but hot, 4/4 survived" was measured on runs that were level-1 at the start AND
 * level-1 at the end, so `kobold_camp_cleanup` (minLevel 2, requiresLevel 2) was never accepted and never ran.
 * This plays the real chain to Level 2 on REAL XP (xpNext = 400 at L1, measured) and then plays the camp.
 *
 * Kit discipline: NO gm.grantXp, NO gm.addBag, NO gm.setHp, NO gm.damagePlayer, NO gm.forceStatus. Combat is
 * the player's own: hotbar slots clicked BY ABILITY ID from the live ability table (no keycodes - HOOK-KEYS),
 * targeting through the game's own Tab handler, camera through the shipped aimAt seam. The only non-player
 * seams are `teleport` for TRAVEL, counted and reported per jump so travel is visibly not part of the verdict,
 * and `gm.accept` as a DISCLOSED fallback if the dialogue path does not offer the quest at Level 2.
 *
 * v1's mistake, recorded because it is the same class of error as the rest of this lane: it drove the fight
 * from Node, ~14 page round trips per pull against a 2.4 kB snapshot, at 11 fps on a loaded box. One run blew
 * past a 1700 s ceiling and printed nothing. v2 drives the whole grind and the whole camp INSIDE the page and
 * streams each pull out through the page console, so the number of round trips per run is a handful, and the
 * evidence appears in the log file pull by pull instead of all-or-nothing at the end.
 *
 * Data facts this is built on (read from src/data and the live build, not assumed):
 *   xpNext at L1 = 400 (live build). Wolves ~40-45 xp, Kobold Vermin 35 xp (spawns.ts).
 *   kobold_vermin: hp 65, dmg [4,6], swingTime 2, aggro 0, assistRadius 0, leash 45 (spawns.ts:76-83)
 *   Bandage id 'healing_aid': heals 30 + level*6 (42 at L2), maxCharges 2, cd 12 s (Combat.ts:37)
 *   charges are refilled ONLY in release(), i.e. after a death (Combat.ts:518-524)
 *   player hp/hpMax = 100/100 at boot (Combat.ts:85); hpMax at L2 is measured, not assumed
 *   quest 7 kobold_camp_cleanup: kill:kobold_vermin x 8, xp 170, giver/turnIn mcbride (quests.ts:33-48)
 *   Tab is camera-cone gated: EnemySystem.candidates() rejects anything outside ~+-45 deg of camYaw unless
 *   aggroed, so every pull here aimsAt() the target before tapping Tab, and a pull that cannot be acquired is
 *   reported as skipped, never counted as a kill.
 *
 * Usage: node l2_v2.cjs <url> [runs]
 */
const fs = require('fs');
// Resolved with a fallback so the probe runs both where playwright-core is a local dependency (the fleet
// sandboxes) and where it is only installed globally (this dev host): the bare specifier matches the
// convention of tools/qa/probe_surface.cjs, the absolute path matches tools/gameplay_smoke.cjs.
const pw = (() => { try { return require('playwright-core'); }
  catch (e) { return require('/usr/local/lib/node_modules/playwright-core'); } })();
const { chromium } = pw;
let __browser;   // OPS hygiene: the browser is closed in a finally on EVERY path
const RAW = process.argv[2] || 'http://127.0.0.1:4173/';
const RUNS = Number(process.argv[3] || 3);
const URL0 = RAW + (RAW.includes('?') ? '&' : '?') + 'nosave=1';
const OUT = process.env.L2_OUT || '/tmp/opencode/gameplay-data/l2_evidence.jsonl';
// H-10b (approach lethality). Two knobs added because the campaign's OWN pace turned out to be a variable
// worth measuring rather than a constant worth trusting: L2_TRAVEL_MS is the simulated walk between one
// kill and the next (0 = the original back-to-back teleport pace, which denies the player the game's only
// recovery channel, out-of-combat regen, entirely), and L2_APPROACH_ONLY stops the run at Level 2 so the
// grind can be sampled at n=8 without re-playing a camp that is already measured survivable.
const TRAVEL_MS = Number(process.env.L2_TRAVEL_MS || 0);
const APPROACH_ONLY = process.env.L2_APPROACH_ONLY === '1';
// L2_PLAY_LOOP makes the character play the game's own recovery economy (loot, buy bread, eat, retreat).
// A PASS from this arm is a statement about playability, NOT a mechanics fix: it drives smarter than an
// average player. It exists so that a tuning change is not credited with what a shop trip was doing.
const PLAY_LOOP = process.env.L2_PLAY_LOOP === '1';
const ARGS = ['--headless', '--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--remote-allow-origins=*'];

/**
 * Everything in this function runs in the page. It reports progress by calling console.log with a
 * `L2EV <json>` line, which Node-side `page.on('console')` appends straight to the evidence file - so the
 * record survives a kill, and no measurement costs a round trip.
 */
async function driveInPage(opts) {
  const D = () => window.__WOW_DEBUG__;
  const S = () => window.__WOW_DEBUG__.state();
  const ev = (o) => console.log('L2EV ' + JSON.stringify(o));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const simNow = () => (window.__game && window.__game.time) || 0;
  const wall = () => Date.now();
  const clickSlot = (abilityId) => {
    const el = document.querySelector(`#action-bars .slot[data-ability="${abilityId}"]`);
    if (!el || el.classList.contains('disabled')) return false;
    el.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true }));
    return true;
  };
  const tab = () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Tab', key: 'Tab', bubbles: true }));
  const me = () => { const p = S().player; return { hp: p.hp, hpMax: p.hpMax, level: p.level, xp: p.xp, xpNext: p.xpNext, dead: p.dead }; };

  const out = { teleports: [], skips: [], pulls: [], deaths: 0, phases: {} };
  const tp = async (x, z, why) => {
    const p = S().player;
    const d = Math.hypot(x - p.x, z - p.z);
    D().teleport(x, z);
    out.teleports.push({ why, m: Math.round(d) });
    await sleep(420);
  };

  /** one engagement: aim, acquire, fight with the shipped kit, report. Returns null if never acquired. */
  async function pull(kind, x, z, id, budgetWallMs) {
    await tp(x + 2.0, z + 1.5, 'travel:' + kind);
    D().aimAt(x, z);
    await sleep(420);
    let got = null;
    for (let tap = 0; tap < 3 && !got; tap++) {
      tab(); await sleep(320);
      const t = S().target;
      if (t && t.id === id) got = t;
    }
    if (!got) {
      const t = S().target; const m = S().mobs.find((q) => q.id === id);
      ev({ type: 'skip', id, kind, why: 'Tab did not acquire', targetNow: t ? t.id : null,
        mobState: m ? m.state : 'gone', mobDist: m ? m.dist : null, mobHp: m ? m.hp : null,
        playerFacing: +S().player.yaw.toFixed(2) });
      return null;
    }
    const p0 = me(); const s0 = S().stats; const c0 = S().combat.charges; const t0 = simNow(); const w0 = wall();
    // Pace and combat state AT THE START of the pull. Both belong here rather than in the record at the end:
    // read at the end they describe the wrong moment, which is exactly how my first draft of this field
    // reported "peaceSimBefore" as the interval ending at the pull's close (i.e. including the fight).
    const peaceSimBefore = opts._lastPullEndSim === undefined ? null : +(t0 - opts._lastPullEndSim).toFixed(1);
    const inCombatAtStart = S().combat.fighting;
    // WHO CAN HIT ME AT THE MOMENT THE FIGHT BEGINS. `meleeAttackersMax` below is a maximum over the whole
    // pull, so it cannot tell a pair that spawns on top of you from a pair that converges in 3.5 s -- and
    // that difference is the entire H-10b change. The first sample is the honest one.
    const meleeAtStart = S().mobs.filter((q) => q.alive && q.dist <= 3.5 && (q.state === 'chase' || q.state === 'attack')).length;
    let hpMin = p0.hp, chargesUsed = 0, guard = 0;
    // Chain accounting. A vermin is hp 65, dmg [4,6], swingTime 2 (spawns.ts:76-83) and ATTACK_RANGE is
    // 2.2 m (Enemy.ts:44), so a 6-s single-target pull can receive at most ~3 swings = 18 damage. Batch A
    // of this same probe recorded a 73-damage pull, which one mob cannot deal; but a same-kind chain is
    // exactly what Enemy.ts:325-340 says was REMOVED (assistRadius 0 for kobolds, packId only for the wolf
    // pair), so the tail is either a second attacker or something else entirely. Count engaged mobs per
    // tick (state chase|attack) and attribute the tail instead of asserting it.
    let chainOthersMax = 0, attackersEnd = 0, chainDetail = '', chainWasDamaged = null;
    let meleeOthersMax = 0, meleeDetail = '';
    const MELEE_BAND = 3.5; // ATTACK_RANGE is 2.2 (Enemy.ts:45); 3.5 is a swing's worth of slack
    const engagedOthers = () => S().mobs.filter((q) => q.alive && q.id !== id && (q.state === 'chase' || q.state === 'attack')).length;
    for (;;) {
      const s = S(); const p = s.player;
      hpMin = Math.min(hpMin, p.hp);
      // kinds + distances, because "5 others engaged" means a chained camp only if they are VERMIN; if
      // they are wolves they are an escort I dragged across the map from the Level-1 grind, which is a
      // different finding entirely (my driver's travel, not the camp's tuning).
      const engList = s.mobs.filter((q) => q.alive && q.id !== id && (q.state === 'chase' || q.state === 'attack'));
      const eng = engList.length;
      // H-10b attribution: "2 others engaged" is only a cost if they can actually reach me. A wolf answering
      // a pack call from 90 m is on its way but deals nothing; one standing in melee does. Count the ones
      // inside striking distance (mobs[].dist is distance to the player) so a far-away escort is not
      // silently billed to the fight, and keep the far count too so the difference stays visible.
      const meleeList = s.mobs.filter((q) => q.alive && q.dist <= MELEE_BAND && (q.state === 'chase' || q.state === 'attack'));
      if (meleeList.length > meleeOthersMax) {
        meleeOthersMax = meleeList.length;
        meleeDetail = meleeList.map((q) => q.kind + '@' + Math.round(q.dist) + 'm').join(',');
      }
      // hp tells me WHICH code path can put a vermin in attack state at all: aggro-on-sight is impossible
      // (Enemy.ts:175 requires stats.aggro > 0 and kobold_vermin has aggro 0, spawns.ts:78), the pack/touch
      // chain is disabled for vermin (assistRadius 0, no packId, Enemy.ts:336-341), so the only remaining
      // route is damage-taken aggro. hpPct 100 means a fresh untouched mob -> a real defect; hpPct < 100
      // means it is a leftover from one of MY earlier pulls whose aggro never cleared (my teleports stay
      // inside its 45 m leash), i.e. my driver, not the game.
      if (eng > chainOthersMax) {
        chainOthersMax = eng;
        // raw hp, because the snapshot's mobs entry exposes hp but NOT maxHp (Runtime.ts:596-600), so a
        // percentage cannot be computed in here. Judge it offline against the shipped 65 (spawns.ts:77).
        chainDetail = engList.map((q) => q.kind + '@' + Math.round(q.dist) + 'm,hp' + q.hp).join(',');
      }
      if (p.dead) break;
      if (p.hp / p.hpMax < opts.healAt && s.combat.charges > 0) { if (clickSlot(opts.aidId)) chargesUsed++; }
      // `auto_attack` is a TOGGLE that ships ON (B14) - Combat.ts:38 "Toggle auto-attack on your current
      // target", snapshot exposes combat.autoAttack. Clicking it unconditionally, as the first version of
      // this driver did every 240 ms, turns it OFF again and the pull stalls with no rage for Heroic Strike.
      // So: read the state, click only to fix a mismatch. That is the same rule this lane asked of the
      // game's own keybinds (resolve from the table, don't press on faith).
      if (s.combat.autoAttack === false) clickSlot('auto_attack');
      clickSlot('heroic_strike');
      await sleep(240);
      const m = S().mobs.find((q) => q.id === id);
      if (!m || !m.alive) break;
      if (++guard > 220 || wall() - w0 > budgetWallMs) break;
    }
    const p1 = me(); const s1 = S();
    const rec = {
      kind, id, level: p0.level, simSeconds: +(simNow() - t0).toFixed(1),
      wallSeconds: +((wall() - w0) / 1000).toFixed(1),
      // s0 was captured as S().stats (already the sub-object) and s1 as the whole snapshot, so the deltas
      // are s1.stats.x - s0.x. My first version wrote s0.stats.x and threw TypeError on every pull.
      hpBefore: p0.hp, hpAfter: p1.hp, hpMin, damageTaken: s1.stats.damageTaken - s0.damageTaken,
      damageDealt: s1.stats.damageDealt - s0.damageDealt, chargesUsed, dead: p1.dead,
      xpAfter: p1.xp, xpNext: p1.xpNext,
      chainOthersMax, attackersEnd: engagedOthers(), chainDetail,
      // H-10b: the pace the instrument itself imposed, and who could really hit me during this pull.
      meleeAttackersMax: meleeOthersMax, meleeDetail, inCombatAtStart, peaceSimBefore, meleeAtStart,
      // what one mob could have done in this window, at the shipped statline: floor(sim/swing)*dmgMax
      // approximate: a mob whose swingT is already charged at pull start lands one extra swing, hence ceil
      singleMobCeiling: Math.ceil(Math.max(0, simNow() - t0) / 2) * 6,
    };
    opts._lastPullEndSim = simNow();
    ev({ type: 'pull', ...rec });
    return rec;
  }

  async function releaseSpirit() {
    // The overlay element always exists - it carries class "death-overlay hidden" when you are alive. A
    // selector on the class alone therefore finds a HIDDEN button and clicks it, so require it to be shown.
    const ov = document.querySelector('.death-overlay');
    if (!ov || ov.classList.contains('hidden')) return false;
    const b = ov.querySelector('.stone-btn, button.release, button') || document.querySelector('#death .stone-btn, button.release');
    if (!b) return false;
    b.click(); await sleep(1400); out.deaths++; ev({ type: 'death_resumed' }); return true;
  }

  // ── H-10b Arm B: play the recovery loop the SHIPPED game already offers ───────────────────────────
  // Why this exists: the campaign's own BEFORE numbers show `inCombatAtStart: true` and
  // `peaceSimBefore` of 0.5-1.2 SIM seconds on essentially every grind pull, so the out-of-combat regen
  // (Combat.ts:191, measured live at 3.2 HP per sim second) never opens, and the character never eats,
  // never sells, never walks to a vendor and never retreats. Before concluding the game needs a tuning
  // change, the game's OWN answer has to be tested: loot the copper, buy Brother Danil's bread
  // (25c -> 20 health now + 5/s for 15 s, src/content/vendorTrainer.ts:189), eat it from the shipped
  // Provisions tray, and break off to heal when broke. Every step goes through a shipped affordance:
  // E on a corpse, clicks on #trade-window .trade-row[data-item], clicks on #provisions-tray cells,
  // and the driver's own disclosed teleport travel. Nothing writes HP or money.
  async function recover() {
    const anchor = opts.campAnchor;
    const rec = { hp: me().hp, hpPct: +(me().hp / me().hpMax).toFixed(2), money: S().money, ate: 0, bought: 0, retreated: 0 };
    // 1. LOOT the kill. Copper is the whole economy under test, and it is picked up, not automatic.
    const win = () => document.querySelector('.loot-window');
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', key: 'e', bubbles: true }));
    await sleep(700);
    if (win() && !win().classList.contains('hidden')) {
      for (let i = 0; i < 8; i++) {
        const t = document.querySelector('.loot-window .loot-tile');
        if (!t) break;
        t.click(); await sleep(220);
      }
      rec.looted = true;
    }
    // 2. EAT if hurt and carrying food (the shipped tray click, the same affordance a player uses).
    const heldProv = () => Array.from(document.querySelectorAll('#provisions-tray [data-provision]'));
    if (me().hp / me().hpMax < opts.loopEatAt && heldProv().length) {
      const before = me().hp;
      heldProv()[0].click();
      await sleep(1500);
      rec.ate = 1; rec.healFromEat = me().hp - before;
    }
    // 3. SHOP if hurt, broke on food, and able to afford it. Danil's coordinates come from the snapshot.
    const broke = !heldProv().length;
    if (me().hp / me().hpMax < opts.loopShopAt && broke && S().money >= opts.breadCost) {
      const dan = S().npcs.find((n) => n.id === 'danil');
      if (dan && anchor) {
        await tp(dan.x + 1.7, dan.z + 1.7, 'loop:to-danil');
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', key: 'e', bubbles: true }));
        let t = wall();
        while (wall() - t < 6000) { const w0 = document.getElementById('trade-window'); if (w0 && !w0.classList.contains('hidden')) break; await sleep(200); }
        const moneyBefore = S().money;
        const row = document.querySelector('#trade-window .trade-row[data-item="' + opts.breadId + '"]');
        if (row) { row.click(); await sleep(700); rec.bought = S().money < moneyBefore ? 1 : 0; }
        rec.rowFound = !!row; rec.moneyBefore = moneyBefore; rec.moneyAfter = S().money;
        const cl = document.querySelector('#trade-window .win-close, #trade-window .close, #trade-window button');
        if (cl) cl.click();
        await sleep(400);
        // eat what was just bought if still hurt, then walk back to the wolves
        if (me().hp / me().hpMax < opts.loopEatAt) {
          const p = heldProv(); if (p.length) { const b4 = me().hp; p[0].click(); await sleep(1500); rec.ate++; rec.healFromEat = (rec.healFromEat || 0) + (me().hp - b4); }
        }
        await tp(anchor.x, anchor.z, 'loop:back-to-wolves');
      } else rec.noDanil = 'danil=' + !!dan + ' anchor=' + !!anchor;
    }
    // 4. RETREAT when it is hopeless: no food, no money. Sprinting away is a player option (RUN_SPEED 9.0
    // vs a wolf's chase 5.1-5.4, PlayerAvatar.ts:19-20), so this mirrors "run, wait, come back"; the wait
    // is wall-clock and is NOT inside any pull's simSeconds.
    if (me().hp / me().hpMax < opts.loopRetreatAt && !heldProv().length) {
      await tp((anchor ? anchor.x : S().player.x) + 60, (anchor ? anchor.z : S().player.z) + 60, 'loop:retreat');
      const t = wall();
      while (wall() - t < 30000 && me().hp < me().hpMax) await sleep(500);
      rec.retreated = 1; rec.retreatWallSec = +((wall() - t) / 1000).toFixed(1);
      await tp(anchor ? anchor.x : S().player.x, anchor ? anchor.z : S().player.z, 'loop:return');
    }
    rec.hpAfter = me().hp; rec.moneyAfter2 = S().money;
    if (rec.ate || rec.bought || rec.retreated || rec.looted) ev({ type: 'loop', ...rec });
    return rec;
  }

  /** nearest live mob of a predicate, as the player's own list gives it */
  const nearest = (pred) => {
    const ms = S().mobs.filter((m) => m.alive && (pred ? pred(m) : true));
    ms.sort((a, b) => a.dist - b.dist);
    return ms[0] || null;
  };

  // everything below is inside the serialized function, so all error reporting must happen here too
  const guarded = async (where, fn) => {
    try { return await fn(); }
    catch (e) { console.log('L2EV ' + JSON.stringify({ type: 'instr', where, msg: String(e && e.message || e), stack: String(e && e.stack || '').slice(0, 400) })); throw e; }
  };
  // ── boot card + phase 1: A Threat Within through the real dialogue ──────────────────────────
  document.querySelector('#boot-card .boot-go').click();
  const t0 = wall();
  while (S().phase !== 'play' && wall() - t0 < 90000) await sleep(200);
  const w = S().npcs.find((n) => n.id === 'willem');
  await tp(w.x + 1.6, w.z + 1.6, 'travel:to-willem');
  // Interact goes through the game's own key handler (dispatched, not CDP-typed, purely to keep the run to a
  // handful of round trips). Nothing here sends a keycode for an ABILITY: abilities are clicked by id.
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', key: 'e', bubbles: true }));
  await sleep(1300);
  const dlg1 = Array.from(document.querySelectorAll('#dialogue .dq-title')).map((e) => e.textContent);
  const rows1 = Array.from(document.querySelectorAll('#dialogue .dq'));
  if (rows1[0]) rows1[0].click();
  await sleep(400);
  const acc1 = document.querySelector('#dialogue .stone-btn.accept');
  if (acc1) acc1.click();
  await sleep(700);
  const q1 = S().quests.find((q) => q.title === 'A Threat Within');
  out.phases.threatWithin = { dialogueOffered: dlg1, status: q1 && q1.status };
  ev({ type: 'phase', phase: 'threat_within', ...out.phases.threatWithin });

  const dlgShown = async (ms) => { const t = wall(); while (wall() - t < ms) { const d = document.getElementById('dialogue'); if (d && !d.classList.contains('hidden')) return true; await sleep(150); } return false; };
  const mac = S().npcs.find((n) => n.id === 'mcbride');
  await tp(mac.x + 1.7, mac.z + 1.7, 'travel:to-mcbride-1');
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', key: 'e', bubbles: true }));
  await dlgShown(5000);
  // The turn-in needs the quest ROW selected first — that is the shipped harness's own sequence
  // (gameplay_smoke.cjs:412-419: click '#dialogue .dq', wait, THEN '.stone-btn.complete'). Clicking
  // complete against an unselected row looks like it worked and does nothing: my first version lost
  // 'A Threat Within' this way, which is what made gm.accept('kobold_camp_cleanup') refuse at Level 2.
  const rowA = document.querySelector('#dialogue .dq'); if (rowA) rowA.click();
  await sleep(400);
  const cb = document.querySelector('#dialogue .stone-btn.complete');
  const ab = document.querySelector('#dialogue .stone-btn.accept');
  const clickedSel = cb ? 'complete' : (ab ? 'accept' : 'none');
  (cb || ab)?.click();
  await sleep(900);
  const qA = S().quests.find((q) => q.internal === 'a_threat_within');
  out.phases.turnIn1 = { clicked: clickedSel, threatWithinStatus: qA && qA.status,
    activeNow: S().quests.filter((q) => q.status === 'active').map((q) => q.title) };
  ev({ type: 'phase', phase: 'turnin_1', ...out.phases.turnIn1 });

  // ── phase 2: reach Level 2 on real XP ──────────────────────────────────────────────────────
  const g0 = simNow(); const w2 = wall(); const k0 = S().stats.kills;
  const grind = [];
  out.travelPausesMs = 0; out.loopActions = [];
  ev({ type: 'instr', where: 'grind entry', level: me().level, xp: me().xp, dead: me().dead,
    hp: me().hp, kills: S().stats.kills, mobsLive: S().mobs.filter((m) => m.alive).length,
    wolves: S().mobs.filter((m) => m.alive && /Wolf/i.test(m.name)).length,
    overlay: !!document.querySelector('.death-overlay'), overlayHTML: (document.querySelector('.death-overlay') || {}).className || '' });
  let iter = 0;
  while (me().level < 2 && wall() - w2 < opts.grindCeilingMs) {
    if (iter % 25 === 0) ev({ type: 'iter', n: iter, level: me().level, xp: me().xp, hp: me().hp, dead: me().dead });
    if (me().dead) { const ok = await releaseSpirit(); if (!ok) { ev({ type: 'instr', where: 'dead but no release button', iter }); await sleep(1500); } continue; }
    const m = nearest((x) => /Wolf/i.test(x.name)) || nearest();
    if (!m) { out.skips.push('no live mob for the grind'); break; }
    // My own previous patch deleted this call and left `let r; if (!r) continue;`, i.e. an await-free
    // infinite loop that never fought anything: 544,620 iterations, level 1, hp 100, zero pulls. Recorded
    // here because the instrument (the loop heartbeat) is what found it, not reading the diff.
    // where the fight is, so the recovery loop can walk back to it after shopping (in-page truth, not a
    // coordinate copied into Node)
    opts.campAnchor = { x: Math.round(S().player.x), z: Math.round(S().player.z) };
    const r = await guarded('grind pull ' + m.kind, () => pull('grind:' + m.kind, m.x, m.z, m.id, 40000));
    if (!r) { out.skips.push('acquire failed ' + m.id); continue; }
    grind.push(r);
    if (r.dead) await releaseSpirit();
    // H-10b: the disclosed walk to the next wolf. A real player covers the gap between two wolf spots on
    // foot; this driver teleports, and a teleport is instant, so the original version never once let the
    // 6-second out-of-combat window (Combat.ts:808) open. The pause is wall-clock, it is counted in
    // out.travelPausesMs, and it is NOT counted in any pull's simSeconds, so it cannot inflate a
    // survivability number by pretending the player healed during a fight.
    if (opts.travelMs > 0) { await sleep(opts.travelMs); out.travelPausesMs += opts.travelMs; }
    if (opts.playLoop) { const rc = await guarded('recovery loop after ' + r.id, recover); out.loopActions.push(rc); }
  }
  out.phases.toLevel2 = {
    level: me().level, kills: S().stats.kills - k0, simSeconds: +(simNow() - g0).toFixed(1),
    wallSeconds: +((wall() - w2) / 1000).toFixed(1), pulls: grind.length,
    hpMaxAtL2: me().hpMax, deaths: grind.filter((p) => p.dead).length,
    medSim: grind.length ? grind.map((p) => p.simSeconds).sort((a, b) => a - b)[Math.floor(grind.length / 2)] : null,
    hpLow: grind.length ? Math.min(...grind.map((p) => p.hpMin)) : null,
    xpAtEnd: me().xp,
  };
  ev({ type: 'phase', phase: 'to_level_2', ...out.phases.toLevel2 });
  if (me().level < 2) { ev({ type: 'verdict', ok: false, why: 'never reached Level 2 - camp unmeasurable' }); return out; }
  if (opts.approachOnly) {
    // The approach verdict on its own: the camp is separately measured (11i: survivable, 0 deaths), and
    // replaying it would only make each sample of the grind slower and the host hotter.
    ev({ type: 'verdict', ok: true, approachOnly: true, deaths: grind.filter((p) => p.dead).length,
      pulls: grind.length, hpLow: out.phases.toLevel2.hpLow, travelPausesMs: out.travelPausesMs });
    return out;
  }

  // ── phase 3: accept the camp AT LEVEL 2, dialogue first, fallback disclosed ────────────────
  await tp(mac.x + 1.7, mac.z + 1.7, 'travel:to-mcbride-2');
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', key: 'e', bubbles: true }));
  await dlgShown(6000);
  const dlg2 = Array.from(document.querySelectorAll('#dialogue .dq-title')).map((e) => e.textContent);
  const rows2 = Array.from(document.querySelectorAll('#dialogue .dq'));
  const campRow = rows2.find((r) => /Kobold Camp/i.test(r.textContent || ''));
  if (campRow) campRow.click();
  await sleep(400);
  const acc2 = document.querySelector('#dialogue .stone-btn.accept');
  if (acc2) acc2.click();
  await sleep(800);
  let camp = S().quests.find((q) => q.internal === 'kobold_camp_cleanup');
  let via = 'dialogue';
  if (!camp || camp.status !== 'active') {
    via = 'gm.accept(fallback,disclosed)';
    const ok = D().gm.accept('kobold_camp_cleanup') === true;
    camp = S().quests.find((q) => q.internal === 'kobold_camp_cleanup');
    if (!ok || !camp || camp.status !== 'active') {
      ev({ type: 'verdict', ok: false, why: 'camp not active at L2', dialogueOffered: dlg2, via }); return out;
    }
  }
  out.phases.accept = { via, dialogueOffered: dlg2, objectives: camp.objectives };
  ev({ type: 'phase', phase: 'accept_camp', ...out.phases.accept });

  // ── phase 4: THE CAMP - 8 Kobold Vermin with the shipped kit ───────────────────────────────
  const c0 = simNow(); const w4 = wall(); const campPulls = []; let lastHave = null;
  while (campPulls.length < 8 && wall() - w4 < opts.campCeilingMs) {
    if (me().dead) { const ok = await releaseSpirit(); if (!ok) { ev({ type: 'instr', where: 'camp: dead, no release button' }); await sleep(1500); } continue; }
    const obj = (S().quests.find((q) => q.internal === 'kobold_camp_cleanup') || { objectives: [] }).objectives;
    // quests[].objectives[] are display STRINGS ("Kobold Vermin slain (0/8)"), not {text,have,need}.
    // The first version read obj[0].have, got undefined, and so this gate was inert: the loop ended on my
    // own pull count instead of the game's counter. Parse the shipped string rather than assume a shape.
    const mm = /(\d+)\s*\/\s*(\d+)/.exec((obj[0] || '') + '');
    if (mm && Number(mm[1]) >= Number(mm[2])) break;
    const m = nearest((x) => x.kind === 'kobold_vermin');
    if (!m) { out.skips.push('no live kobold_vermin'); break; }
    const r = await guarded('camp pull ' + m.kind, () => pull('vermin', m.x, m.z, m.id, 45000));
    if (!r) { out.skips.push('acquire failed ' + m.id); continue; }
    const obj2 = (S().quests.find((q) => q.internal === 'kobold_camp_cleanup') || { objectives: [] }).objectives;
    const mm2 = /(\d+)\s*\/\s*(\d+)/.exec((obj2[0] || '') + '');
    r.objectiveBefore = obj[0] || null; r.objective = obj2[0] || null; r.have = mm2 ? Number(mm2[1]) : null;
    campPulls.push(r);
    if (mm2 && lastHave !== null && Number(mm2[1]) === lastHave && r.damageDealt > 0 && !r.dead) {
      out.skips.push('kill counter did not advance after vermin kill #' + campPulls.length + ': ' + obj2[0]);
    }
    lastHave = mm2 ? Number(mm2[1]) : null;
    if (r.dead) await releaseSpirit();
  }
  const campQuest = S().quests.find((q) => q.internal === 'kobold_camp_cleanup');
  out.phases.camp = {
    pulls: campPulls.length, simSeconds: +(simNow() - c0).toFixed(1),
    wallSeconds: +((wall() - w4) / 1000).toFixed(1),
    lowWaterHP: campPulls.length ? Math.min(...campPulls.map((p) => p.hpMin)) : null,
    deaths: campPulls.filter((p) => p.dead).length,
    chargesUsed: campPulls.reduce((a, p) => a + p.chargesUsed, 0),
    totalDamageTaken: campPulls.reduce((a, p) => a + p.damageTaken, 0),
    maxDamagePull: campPulls.length ? Math.max(...campPulls.map((p) => p.damageTaken)) : null,
    medSim: campPulls.length ? campPulls.map((p) => p.simSeconds).sort((a, b) => a - b)[Math.floor(campPulls.length / 2)] : null,
    maxSim: campPulls.length ? Math.max(...campPulls.map((p) => p.simSeconds)) : null,
    objective: campQuest ? campQuest.objectives[0] : null, status: campQuest && campQuest.status,
  };
  ev({ type: 'phase', phase: 'camp', ...out.phases.camp });

  // ── phase 5: turn in at McBride, real dialogue ─────────────────────────────────────────────
  await tp(mac.x + 1.7, mac.z + 1.7, 'travel:turnin');
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', key: 'e', bubbles: true }));
  await dlgShown(6000);
  // Same lesson as phase 1, applied where I had not applied it: '#dialogue .dq' must be SELECTED before
  // '.stone-btn.complete' is offered. The first version reported completeButtonFound:false on runs that had
  // reached "Kobold Vermin slain (8/8)" / status "completable" - a phantom game defect caused entirely by
  // my driver, i.e. exactly the Director's "a red row that tests a fiction is worse than a green one that
  // tests nothing". The shipped harness's own turn-in selects the row first (gameplay_smoke.cjs:412-419).
  const rowsT = Array.from(document.querySelectorAll('#dialogue .dq'));
  const rowT = rowsT.find((r) => /Kobold Camp/i.test(r.textContent || '')) || rowsT[0];
  if (rowT) rowT.click();
  await sleep(500);
  const doneBtn = document.querySelector('#dialogue .stone-btn.complete');
  const turnedIn = !!doneBtn; if (doneBtn) doneBtn.click();
  await sleep(1200);
  const after = S().quests.find((q) => q.internal === 'kobold_camp_cleanup');
  out.phases.turnIn2 = { completeButtonFound: turnedIn, status: after && after.status, level: me().level, xp: me().xp };
  ev({ type: 'phase', phase: 'turnin_2', ...out.phases.turnIn2 });

  out.teleportTotalM = out.teleports.reduce((a, b) => a + b.m, 0);
  out.verdict = {
    campRan: campPulls.length === 8, survivedAll: campPulls.every((p) => !p.dead),
    lowWaterHP: out.phases.camp.lowWaterHP, chargesUsed: out.phases.camp.chargesUsed,
    deaths: out.phases.camp.deaths + grind.filter((p) => p.dead).length,
  };
  ev({ type: 'verdict', ok: out.verdict.campRan, ...out.verdict });
  return out;
}

(async () => {
  const browser = __browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ARGS });
  const all = [];
  for (let i = 0; i < RUNS; i++) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    const errs = [];
    page.on('console', (m) => {
      const t = m.text();
      if (t.startsWith('L2EV ')) { fs.appendFileSync(OUT, JSON.stringify({ run: i + 1, ...JSON.parse(t.slice(5)) }) + '\n'); return; }
      if (m.type() === 'error') errs.push(t.slice(0, 160));
    });
    page.on('pageerror', (e) => errs.push('pageerror ' + String(e).slice(0, 160)));
    let r;
    try {
      await page.goto(URL0, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__WOW_DEBUG__ && window.__game, null, { timeout: 90000 });
      // NOTE the constraint I tripped over: page.evaluate serialises the FUNCTION SOURCE, so the callee
      // cannot be a Node-scope identifier referenced from inside a new arrow. Pass driveInPage itself and
      // do the error handling inside it (the per-pull try/catch below emits L2EV instr lines with stacks).
      r = await page.evaluate(driveInPage, {
        healAt: 0.45, aidId: 'healing_aid', grindCeilingMs: 240000, campCeilingMs: 240000,
        travelMs: TRAVEL_MS, approachOnly: APPROACH_ONLY, playLoop: PLAY_LOOP,
        loopEatAt: 0.55, loopShopAt: 0.6, loopRetreatAt: 0.25,
        breadId: 'tough_hunk_of_bread', breadCost: 25,
        // the anchor is where the last fight happened, which only the page knows; set in-page below
        campAnchor: null,
      });
    } catch (e) { r = { error: String(e).slice(0, 200) }; }
    r.errs = errs.slice(0, 4);
    if (r.__thrown) r.error = 'IN-PAGE: ' + r.__thrown + ' | ' + r.stack;
    all.push(r);
    fs.appendFileSync(OUT, JSON.stringify({ run: i + 1, type: 'run_end', phases: r.phases, teleports: (r.teleports || []).length, teleportTotalM: r.teleportTotalM, errs: r.errs }) + '\n');
    const c = r.phases && r.phases.camp;
    console.log(`\n── run${i + 1} ── toL2=${JSON.stringify(r.phases && r.phases.toLevel2)}`);
    console.log(`   accept=${(r.phases && r.phases.accept) && (r.phases.accept.via)} camp=${JSON.stringify(c)}`);
    console.log(`   travel: ${(r.teleports || []).length} jumps / ${r.teleportTotalM || 0} m (excluded from combat time)`);
    console.log(`   skips=${JSON.stringify(r.skips || [])} errs=${JSON.stringify(r.errs)}`);
    if (r.error) console.log(`   ERROR: ${r.error}`);
    await ctx.close();
  }
  const ran = all.filter((r) => r.verdict && r.verdict.campRan);
  const died = all.filter((r) => r.verdict && r.verdict.deaths > 0);
  console.log('\n══ L2 SURVIVABILITY, n=' + all.length + ' (shipped kit, real XP, no grantXp) ══');
  console.log('  camp ran 8/8        : ' + ran.length + '/' + all.length);
  console.log('  runs with a death   : ' + died.length + '/' + all.length);
  console.log('  low-water HP        : ' + JSON.stringify(all.map((r) => r.phases && r.phases.camp && r.phases.camp.lowWaterHP)));
  console.log('  bandage charges use : ' + JSON.stringify(all.map((r) => r.phases && r.phases.camp && r.phases.camp.chargesUsed)));
  console.log('  camp sim-seconds    : ' + JSON.stringify(all.map((r) => r.phases && r.phases.camp && r.phases.camp.simSeconds)));
  console.log('  evidence: ' + OUT);
})().catch((e) => { console.log('PROBE ERROR ' + e.message); process.exitCode = 1; }).finally(async () => { try { if (__browser) await __browser.close(); } catch (e) {} });
