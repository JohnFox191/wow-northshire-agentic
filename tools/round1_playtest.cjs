#!/usr/bin/env node
'use strict';
/**
 * round1_playtest.cjs — Round-1 ACCEPTANCE evidence driver (docs/TEST_PLAN_ROUND1.md).
 *
 * It owns a vite server + a headless SwiftShader Chromium, installs the TEST_PLAN S1 recorder and
 * the read-only probe BEFORE navigation, then plays the scripted walkthrough
 *     boot → soak → Willem → accept → McBride turn-in → kobold camp kill loop → loot →
 *     turn-in #2 → Level 2 → quest log → world shots → south gate → reload
 * while taking the plan's named screenshots, streaming a CDP screencast, and evaluating every §A–§G
 * oracle. Output = playtest.mp4 (<10 MB, real capture fps) + contact_sheet.jpg + ≥5 named shots +
 * telemetry.json + report.md (Appendix-1 YAML findings).
 *
 * Every assertion is feature-missing tolerant: a stub build records findings and still ships the
 * complete artifact set. Missing features never crash the run.
 *
 * Usage
 *   node tools/round1_playtest.cjs --out playtests/round1
 *        [--server-cmd "npm run preview -- --port 4173 --strictPort"] [--url http://host:port/]
 *        [--root /path/to/checkout] [--dry-run] [--teleport] [--no-server] [--no-screencast]
 *        [--time-scale 0.45] [--soak 60] [--max-frames N] [--baseline playtests/roundN/report.md]
 * Exit codes: 0 accepted · 1 tests failed · 2 harness/evidence degraded · 3 fatal (see README)
 */
const path = require('node:path');
const U = require('./lib/util.cjs');
const probe = require('./lib/probe.cjs');
const rec = require('./lib/record.cjs');
const { Harness, exitCode } = require('./lib/harness.cjs');
const { runTest, CATALOG, minimapAnalysis, zoomDelta } = require('./lib/tests_round1.cjs');
const { WORLD, SHOTS, KEYS, TRAVEL } = require('./lib/layout.cjs');

const HELP = `round1_playtest.cjs — Round-1 acceptance evidence driver

  --out DIR          artifact directory              (default <root>/playtests/round1)
  --root DIR         checkout to serve + measure     (default the harness repo root)
  --server-cmd CMD   server command                  (default npm run preview/dev -- --port 4173)
  --url URL          attach to an already-running server (skips spawning)
  --no-server        alias for --url http://127.0.0.1:4173/
  --dry-run          scaled time budgets (proves the harness survives a stub build)
  --time-scale F     explicit time scaling (dry-run default 0.45)
  --soak SECONDS     T-G1 AFK soak length (default 60, scaled in dry-run)
  --teleport         allow ONE explicit, reported state warp when walking is impossible
  --no-screencast    skip the video (plumbing checks only; T-C10 will fail)
  --max-frames N     screencast frame cap            (default 1600 / 900 dry-run)
  --baseline PATH    diff this run against an earlier report.md
  --audio-off        append ?headless=1 to the URL
`;

async function main() {
  const argv = U.parseArgs(process.argv.slice(2));
  if (argv.help || argv.h) {
    console.log(HELP);
    return 0;
  }
  const h = new Harness({ ...argv, round: Number(argv.round) || 1 });
  const ctx = {};
  let hRef = h;
  process.on('unhandledRejection', (e) => {
    hRef.log(`UNHANDLED REJECTION (recorded, not fatal): ${String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')}`);
    hRef.findings.add('P1', 'harness-unhandled-rejection', 'Harness produced an unhandled promise rejection', String((e && e.message) || e).slice(0, 400));
  });

  try {
    await h.setup();
  } catch (e) {
    await h.crash(e);
    return h.telemetry && typeof h.telemetry.exitCode === 'number' ? h.telemetry.exitCode : 3;
  }

  // B26 boot precondition — prove we can MEASURE before walking a single catalog row. If it fails we
  // emit UNMEASURABLE (report.md + telemetry.json + results.json + proof screenshot with the four
  // checks and measured values) and exit; the catalog is never run, so a telemetry-less build can no
  // longer produce a verdict. `--sabotage-tap` intentionally breaks the bus tap to prove the guard.
  try {
    const pc = await h.precondition();
    if (!pc.pass) {
      const t = await h.finalizeUnmeasurable(pc);
      return t && typeof t.exitCode === 'number' ? t.exitCode : 2;
    }
    h.log(`precondition: PASS (events=${pc.eventCount} rAF2s=${pc.rafFrames} tap=${pc.tapAttached} save=${pc.saveIsolation}) — proceeding to catalog`);
  } catch (e) {
    await h.crash(e);
    return h.telemetry && typeof h.telemetry.exitCode === 'number' ? h.telemetry.exitCode : 3;
  }

  if (h.sabotageDeath) {
    // HARNESS-15 NEGATIVE TEST: keep the player permanently dead through the shipped damage seam.
    // The death-state capture gate MUST flag every graded frame; if it never trips, main() adds a
    // P0 — a guard that cannot be proven to fire is a wish, not a precondition.
    await h.ctx.page.evaluate(() => {
      const d = window.__WOW_DEBUG__;
      try { d.gm.damagePlayer(999999); } catch (e) {}
      window.__sabotageDeath = setInterval(() => { try { const g = window.__WOW_DEBUG__; g && g.gm && g.gm.damagePlayer(999999); } catch (e) {} }, 400);
    }).catch(() => {});
    h.log('sabotage-death: re-kill loop installed — every graded capture must be flagged deadState (HARNESS-15 negative test)');
  }

  // ---------------------------------------------------------------- §A boot + environment
  await h.phase('A-boot', async () => {
    await h.click(640, 360); // gesture: boot-card dismissal / audio gate (SKILL §6)
    await U.sleep(1200);
    await h.mark('boot-clicked');
    ctx.spawnPos = await h.playerPos();
    const snap = await h.snapshot('spawn');
    ctx.spawnCamera = snap && snap.camera;
    const shot = await h.shot(SHOTS.spawn, { phase: 'spawn', colors: ['terracotta', 'cobble', 'stone'] });
    if (shot) await h.measureShot(shot, ['terracotta', 'cobble', 'stone']);
    ctx.markersBeforeAccept = await h.markers();
    await runTest(h, 'T-A1', ctx);
    await runTest(h, 'T-A2', { ...ctx, checkpoint: 'after boot' });
    await runTest(h, 'T-A5', ctx);
    await runTest(h, 'T-A4', ctx);
    await runTest(h, 'T-B1', ctx);
    await runTest(h, 'T-C1', ctx);
    await runTest(h, 'T-A7', ctx); // HARNESS-15: the recovery path the capture gate drives, as a first-class mechanic
    await runTest(h, 'T-F1', ctx);
    await runTest(h, 'T-F2', ctx);
    await runTest(h, 'T-F5', ctx);
  }, { timeoutSec: 90 });

  // ---------------------------------------------------------------- §G1 AFK soak (idle FPS window)
  await h.phase('G1-soak', async () => {
    const before = h.errorSnapshot();
    await h.sampleMemory('soak-start');
    const secs = h.budget(h.flags.soak);
    h.log(`soak: ${secs}s of zero input (T-G1)`);
    const t0 = Date.now();
    await U.sleep(secs * 1000);
    await h.sampleMemory('soak-end');
    await h.mark('idleEnd');
    const after = h.errorSnapshot();
    const evs = (await h.recEvents(['death.released'])) || [];
    const alive = await h.page.evaluate(() => !!(window.__game && window.__game.time !== undefined)).catch(() => false);
    const fps = await h.page.evaluate(() => (window.__game && window.__game.quality ? window.__game.quality.fps : null)).catch(() => null);
    ctx.soak = { seconds: secs, newErrors: [...after.console.slice(before.console.length), ...after.page.slice(before.page.length), ...after.network.slice(before.network.length)], alive, deathReleased: evs.length > 0, fpsAfter: fps };
    await runTest(h, 'T-G1', ctx);
  }, { timeoutSec: 95, note: 'zero input, idle FPS window for T-A3' });

  // ---------------------------------------------------------------- §C2/C3 movement + camera feel
  await h.phase('C2-camera', async () => {
    await h.mark('play-start');
    const p0 = await h.playerPos();
    const basis = await h.walker.calibrate({ label: 'spawn calibration' });
    ctx.calibration = basis;
    if (!p0 || p0.x == null) {
      ctx.c2 = { noPosition: true };
      ctx.c3 = { noPosition: true };
    } else {
      const zStart = p0.z;
      await h.walk(5000, 'KeyW', true); // TEST_PLAN S2: hold Shift+W north (5 s window at SwiftShader fps; bar stays ≥20 m)
      const p1 = await h.playerPos();
      const moving = ((await h.recEvents(['player.moved'])) || []).filter((e) => e.moving === true).length;
      await h.key('KeyA');
      await h.walk(400, 'KeyA', false);
      const p2 = await h.playerPos();
      ctx.c2 = {
        zDelta: p1 && p1.x != null ? zStart - p1.z : 0,
        movingEvents: moving,
        xDelta: p1 && p2 && p2.x != null ? Math.abs(p2.x - p1.x) : 0,
        from: p0,
        to: p2,
      };
      // T-C3 — real RMB orbit + wheel zoom
      const cam0 = await cameraInfo(h);
      await h.page.mouse.move(640, 300);
      await h.page.mouse.down({ button: 'right' });
      for (let i = 1; i <= 10; i++) await h.page.mouse.move(640 + i * 20, 300);
      await h.page.mouse.up({ button: 'right' });
      await U.sleep(400);
      await h.page.mouse.wheel(0, -240);
      await U.sleep(500);
      const cam1 = await cameraInfo(h);
      ctx.c3 = cam0 && cam1 && cam0.camYaw != null && cam1.camYaw != null
        ? { yawDeltaDeg: Math.abs(((cam1.camYaw - cam0.camYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * 57.29578, distBefore: +cam0.dist.toFixed(2), distAfter: +cam1.dist.toFixed(2), distDelta: Math.abs(cam1.dist - cam0.dist) }
        : { noPosition: true };
      await h.walker.trail('after-C2');
    }
    await runTest(h, 'T-C2', ctx);
    await runTest(h, 'T-C3', ctx);
  }, { timeoutSec: 70 });

  // ---------------------------------------------------------------- §B HUD + world shots (no quest state needed)
  await h.phase('B-hud-world', async () => {
    ctx.minimap = await minimapAnalysis(h);
    const zoom = await zoomAttempts(h);
    ctx.minimapAfterZoom = { ...(await minimapAnalysis(h)), ...zoom };
    // Safe pre-combat HUD legibility snapshot (HUD fully rendered, page healthy) so the T-V2
    // legibility oracle always has a reading even if combat later degrades the browser.
    ctx.legibilityHud = await probe.hudLegibility(h.ctx).catch(() => null);
    const mmShot = await h.shot(SHOTS.minimap, { phase: 'hud', colors: ['green'] });
    if (mmShot) await h.measureShot(mmShot, ['green']);
    await runTest(h, 'T-B3', ctx);
    await runTest(h, 'T-F4', ctx);

    // river + bridge east of the gate (T-B2): orbit east, travel a little, shoot
    await h.walker.orbitToHeading(Math.PI / 2);
    const r = await h.walker.towards(WORLD.riverBridgeE.x, WORLD.riverBridgeE.z, { maxSec: h.budget(30), arrive: 26, label: 'river-east', orbit: true });
    await h.walker.face(WORLD.riverBridgeE.x, WORLD.riverBridgeE.z);
    await U.sleep(900);
    const rw = await h.shot(SHOTS.riverEast, { phase: 'river', colors: ['water'] });
    if (rw) await h.measureShot(rw, ['water']);
    ctx.riverWalk = r;
    await runTest(h, 'T-B2', ctx);

    // abbey facade from the plaza (T-B4)
    await h.walker.towards(WORLD.plaza.x, WORLD.plaza.z, { maxSec: h.budget(24), arrive: 4, label: 'plaza' });
    await h.walker.face(WORLD.abbeyCenter.x, WORLD.abbeyCenter.z - 14);
    await U.sleep(900);
    const af = await h.shot(SHOTS.abbeyFacade, { phase: 'abbey', colors: ['terracotta', 'stone'] });
    if (af) await h.measureShot(af, ['terracotta', 'stone']);
    await runTest(h, 'T-B4', ctx);
  }, { timeoutSec: 130 });

  // ---------------------------------------------------------------- §C4/C5 Willem + accept
  await h.phase('C4-willem', async () => {
    const willem = await h.findNpc('willem');
    const walk = willem
      ? await h.walker.towards(willem.x, willem.z, { maxSec: h.budget(30), arrive: 4, label: 'willem', towards: [willem.x, willem.z] })
      : { ok: false, reason: 'npc-not-found' };
    if (!walk.ok && willem) await h.walker.scripted(TRAVEL.toWillem, 'willem-fallback');
    if (willem) await h.walker.face(willem.x, willem.z);
    ctx.markersBeforeAccept = await h.markers();
    const interact = await h.interactWith(willem, { label: 'willem' });
    // enter the OFFER view (click the quest row) so the flavour line + objectives + Accept render
    const dialoguePanel = await openDialogueQuest(h, willem, { kind: 'offer', label: 'willem' });
    ctx.c4 = {
      interactEvent: (await h.waitForBus(['interact.npc'], (e) => /willem/i.test(String(e.npcId || '')), { timeoutMs: 2500 })),
      dialoguePanel,
      markerFound: ctx.markersBeforeAccept.some((m) => (m.text || '').trim() === '!' && (m.npcId ? /willem/i.test(m.npcId) : true)),
      tried: interact.tried,
      walk,
    };
    // gate check (T-E1 P2 half): low level must not offer high-level quests
    if (dialoguePanel && dialoguePanel.visible) {
      const t = dialoguePanel.text || '';
      const leaks = ['Brotherhood', 'Milly', 'Garrick', 'Skirmish', 'Report to Goldshire'].filter((w) => new RegExp(w, 'i').test(t));
      ctx.gateCheck = { ok: leaks.length === 0, detail: leaks.length ? `L1 dialogue offers ${leaks.join(', ')}` : 'no L4/L5 offers at low level', text: t.slice(0, 160) };
    } else {
      ctx.gateCheck = { ok: true, detail: 'dialogue never opened, so nothing leaked', text: '' };
    }
    const sh = await h.shot(SHOTS.dialogueWillem, { phase: 'willem-dialogue', colors: ['terracotta'] });
    if (sh) await h.measureShot(sh, ['terracotta']);
    await runTest(h, 'T-C4', ctx);
    await runTest(h, 'T-B5', ctx);
    // T-F7 needs the '?' over McBride AFTER 8 kills → deferred to the C9 phase (see there)
  }, { timeoutSec: 110 });

  await h.phase('C5-accept', async () => {
    const willem = await h.findNpc('willem');
    const clicked = await clickDialogueAction(h, willem, 'accept', { label: 'willem' });
    const acceptEvent = await h.waitForBus(['quest.accepted'], null, { timeoutMs: 3500 });
    await U.sleep(700);
    const dom = await h.domState();
    ctx.c5 = {
      how: clicked.how,
      acceptEvent,
      trackerText: (dom && dom.trackerText) || '',
      chatQuestLine: chatLineMatching(h, dom, /accept|quest/i),
    };
    // T-C6 — quest log opens/closes with L
    await h.key(KEYS.questLog);
    await U.sleep(900);
    const opened = await panelOrEmpty(h, 'questlog');
    const qlShot = await h.shot(SHOTS.questLog, { phase: 'quest-log', colors: ['terracotta'] });
    if (qlShot) await h.measureShot(qlShot, ['terracotta']);
    await h.key(KEYS.questLog);
    await U.sleep(700);
    const closed = await panelOrEmpty(h, 'questlog');
    const toggles = (await h.recEvents(['ui.toggle'])) || [];
    ctx.c6 = { opened: opened.visible, closed: closed.visible === false, text: opened.text || '', toggleEvents: toggles.length };
    await runTest(h, 'T-C5', ctx);
    await runTest(h, 'T-C6', ctx);
    await runTest(h, 'T-B6', ctx);
  }, { timeoutSec: 60 });

  // ---------------------------------------------------------------- §C7 McBride turn-in + branch
  await h.phase('C7-mcbride', async () => {
    const mc = await h.findNpc('mcbride');
    const walk = mc ? await h.walker.towards(mc.x, mc.z, { maxSec: h.budget(30), arrive: 4, label: 'mcbride', towards: [mc.x, mc.z] }) : { ok: false };
    if (!walk.ok && mc) await h.walker.scripted(TRAVEL.toMcbride, 'mcbride-fallback');
    if (mc) await h.walker.face(mc.x, mc.z);
    await h.interactWith(mc, { label: 'mcbride' });
    const panel = await openDialogueQuest(h, mc, { kind: 'turnin', label: 'mcbride' });
    const complete = await clickDialogueAction(h, mc, 'complete', { label: 'mcbride' });
    await U.sleep(1200);
    const turnIn = (await h.recEvents(['quest.turnedIn'])) || [];
    // kobold branch: the dialogue closes on Complete → reopen, select the fresh offer row, Accept
    let branchClick = await clickDialogueAction(h, mc, 'accept', { label: 'mcbride' });
    if (!branchClick.ok) {
      await h.interactWith(mc, { label: 'mcbride-reopen' });
      branchClick = await clickDialogueAction(h, mc, 'accept', { label: 'mcbride' });
    }
    await U.sleep(900);
    const accepts2 = (await h.recEvents(['quest.accepted'])) || [];
    const sfx = (await h.recEvents(['sfx', 'chat'])) || [];
    ctx.markersNearMcBride = await h.markers();
    const sh = await h.shot(SHOTS.mcbrideTurnin, { phase: 'mcbride-turnin', colors: ['terracotta'] });
    if (sh) await h.measureShot(sh, ['terracotta']);
    ctx.c7 = {
      how: complete.how,
      turnInEvent: turnIn[0] || null,
      branchAccept: accepts2[1] || accepts2[0] || null,
      dialogueText: panel.text || '',
      sfxEvents: sfx.filter((e) => e.n === 'sfx' || /chime|harp|coin/i.test(String(e.text || ''))).length,
      summary: { turnIns: turnIn.length, accepts: accepts2.length, walk },
    };
    await runTest(h, 'T-C7', ctx);
  }, { timeoutSec: 110 });

  // ---------------------------------------------------------------- §C8/D combat spine
  await h.phase('C8-combat', async () => {
    const combat = await runCombatLoop(h, ctx);
    ctx.combat = combat;
    await runTest(h, 'T-C8', ctx);
    await runTest(h, 'T-D1', { ...ctx, swingStats: combat.swingStats, rageOverflow: combat.rageOverflow });
    await runTest(h, 'T-D2', ctx);
    await runTest(h, 'T-D3', { ...ctx, floatersProbe: combat.floatersProbe });
    await runTest(h, 'T-D6', { ...ctx, hotkeys: combat.hotkeys });
    await runTest(h, 'T-F6', { ...ctx, targetSnapshot: combat.targetSnapshot });
    await runTest(h, 'T-B7', ctx);
  }, { timeoutSec: 170, note: 'target → swing → kill → loot' });

  // ---------------------------------------------------------------- §C9 turn-in #2 → Level 2
  await h.phase('C9-levelup', async () => {
    const levelupsBefore = (await h.recEvents(['levelup'])) || [];
    const mc = await h.findNpc('mcbride');
    if (mc) {
      const walk = await h.walker.towards(mc.x, mc.z, { maxSec: h.budget(40), arrive: 5, label: 'mcbride-return', towards: [mc.x, mc.z] });
      if (!walk.ok) await h.walker.scripted(TRAVEL.south, 'mcbride-return-south-fallback');
      await h.walker.face(mc.x, mc.z);
    }
    // capture markers HERE: 8 kobold kills are done, so McBride now carries the '?' turn-in marker
    ctx.markersNearMcBride = await h.markers();
    const mcTarget = mc || { id: 'mcbride' };
    await h.interactWith(mcTarget, { label: 'mcbride-turnin2' });
    const levelFx = watchLevelUpFx(h, { timeoutMs: h.budget(25) * 1000, expect: levelupsBefore.length });
    await openDialogueQuest(h, mcTarget, { kind: 'turnin', label: 'mcbride-turnin2' });
    await clickDialogueAction(h, mcTarget, 'complete', { label: 'mcbride-turnin2' });
    await U.sleep(1500);
    // Investigate Echo Ridge is now offered; the dialogue closed on Complete → reopen + accept
    let c9accept = await clickDialogueAction(h, mcTarget, 'accept', { label: 'mcbride-turnin2' });
    if (!c9accept.ok) { await h.interactWith(mcTarget, { label: 'mcbride-reopen2' }); c9accept = await clickDialogueAction(h, mcTarget, 'accept', { label: 'mcbride-turnin2' }); }
    const fx = await levelFx;
    const sh = await h.shot(SHOTS.levelup, { phase: 'levelup', colors: ['gold'] });
    if (sh) await h.measureShot(sh, ['gold']);
    const progress = (await h.recEvents(['quest.progress', 'quest.completable', 'quest.turnedIn', 'levelup'])) || [];
    const dom = await h.domState();
    ctx.levelReached = Math.max(ctx.levelReached || 0, fx.level || 0);
    ctx.levelFx = fx;
    ctx.levelUpToast = findToast(dom);
    ctx.c9 = {
      progressDone: progress.some((e) => e.n === 'quest.progress' && e.need > 0 && e.have >= e.need),
      lastProgress: lastOf(progress.filter((e) => e.n === 'quest.progress'), (e) => `${e.counter} ${e.have}/${e.need}`),
      completable: progress.some((e) => e.n === 'quest.completable'),
      turnIn2: progress.find((e) => e.n === 'quest.turnedIn' && e.xp !== 40) || null,
      level: fx.level || 0,
      fxShown: fx.visibleMs != null && fx.visibleMs >= 500,
      summary: { levelupEvents: progress.filter((e) => e.n === 'levelup').length, fx },
    };
    await runTest(h, 'T-C9', ctx);
    await runTest(h, 'T-D4', ctx);
    await runTest(h, 'T-B8', ctx);
    await runTest(h, 'T-F3', ctx);
    await runTest(h, 'T-F7', ctx);
    await runTest(h, 'T-E1', ctx);
  }, { timeoutSec: 150 });

  // ---------------------------------------------------------------- §B9/B10 + §G3 long content
  // ---------------------------------------------------------------- §H pose-rule stills (Director 2026-12-05)
  // B3 + B30/B31/B32 alive, state-asserted stills and the L2 survivability measurement, under the
  // three-part pose rule that came out of the death-overlay mess: NAME the pose, PROVE it reachable
  // FOR THE CAMERA (player ± camDist — the player is not the camera), ASSERT game state (alive, no
  // #death-overlay). A pose that fails a precondition yields UNMEASURABLE — not FAIL, not a
  // measurement — and if a pose is unreachable the artifact says whether for camera or avatar.
  await h.phase('H-poses', async () => {
    // ---- Pose H1: ALIVE mine entrance (B3). Both historical "near-black mine" frames (harness_b2,
    // harness_b3) were death screens; nobody has ever measured this pose alive.
    try {
      await h.walker.teleport(WORLD.mineEntrance.x, WORLD.mineEntrance.z + 11, 'named pose H1 mine-portal-view: teleport(8,-84)+face(8,-95) — camera ~7.4 m behind player on open ground, timbered portal in frame (reachable for camera: no occluder between)');
      await h.walker.face(WORLD.mineEntrance.x, WORLD.mineEntrance.z);
      await U.sleep(1000);
      const r = await h.shot(SHOTS.mineAlive, { phase: 'b3-mine-alive', colors: ['voidblack', 'stone'] });
      if (r) await h.measureShot(r, ['voidblack', 'stone']);
    } catch (e) { h.findings.add('P2', 'b3-alive-still-failed', 'Alive mine-entrance still (B3) could not be captured', String((e && e.message) || e)); }

    // ---- Pose H2: mine CHAMBER (B30 checkerboard / B31 void cube / B32 floating marker).
    // debug.teleport is NOT admissible here: it places via world.heightAt = the SURFACE above the
    // buried drift (Runtime.ts teleport), which would pose the camera on the hill, not in the
    // chamber. Only genuine portal traversal can stand here — so walk it, and report honestly.
    const ch = { poseName: 'H2 mine-chamber-stand: drift walk from portal (8,-95) toward (8,-125); camera-reachability judged from the captured uiState.camera', arrived: false, closestM: null, walkSec: 0, uiState: null, deadState: false, markers: [] };
    try {
      await h.walker.teleport(WORLD.mineEntrance.x, WORLD.mineEntrance.z, 'named pose H2a mine portal threshold: heightAt at the portal plane = adit floor, so teleport IS honest here (unlike mid-chamber)');
      await h.walker.face(WORLD.mineEntrance.x, WORLD.mineEntrance.z - 5);
      let arrived = false; let closest = Infinity; const t0 = Date.now();
      await h.page.keyboard.down('Shift'); await h.page.keyboard.down('KeyW');
      for (let k = 0; k < 12 && !arrived; k++) {
        await U.sleep(2500);
        const p = await h.playerPos();
        if (p && p.x != null) { const dd = Math.hypot(p.x - WORLD.mineInterior.x, p.z - WORLD.mineInterior.z); closest = Math.min(closest, dd); if (dd < 8) arrived = true; }
      }
      await h.page.keyboard.up('KeyW'); await h.page.keyboard.up('Shift');
      ch.walkSec = Math.round((Date.now() - t0) / 1000); ch.arrived = arrived; ch.closestM = closest === Infinity ? null : closest;
      if (arrived) {
        await h.walker.face(WORLD.mineInterior.x, WORLD.mineInterior.z - 3);
        await U.sleep(800);
        const g = await h.ensureAlive('chamber pose (B30-32)', { quiet: true });
        ch.uiState = g.uiState; ch.deadState = g.deadState;
        await h.settleFrames(2);
        // gate:false — ensureAlive just ran; this records the SAME state it certified.
        const r = await h.shot(SHOTS.mineChamber, { phase: 'b30-32-chamber', gate: false, colors: ['voidblack', 'gold'] });
        if (r) { await h.measureShot(r, ['voidblack', 'gold']); if (r.uiState) ch.uiState = r.uiState; }
        const s = await h.snapshot('chamber');
        ch.markers = (s && s.markers) || [];
      } else {
        h.findings.add('P2', 'chamber-pose-unreachable', 'Mine chamber pose unreachable FOR THE AVATAR this run', `drift walk stopped ${closest === Infinity ? '?' : closest.toFixed(1)} m from (8,-125) after ${Math.round((Date.now() - t0) / 1000)} s; debug.teleport cannot substitute (places via heightAt = surface over the buried drift). B30/B31/B32 stay UNMEASURABLE — named, not silent.`);
      }
    } catch (e) { h.findings.add('P2', 'chamber-scenario-failed', 'Mine-chamber pose scenario threw', String((e && e.message) || e)); }
    ctx.mineChamber = ch;

    // ---- Pose H3: L2 survivability (hp DELTA over 20 wall-seconds vs aggroed kobolds; clock named).
    try {
      await h.ensureAlive('H3 start');
      const s0 = await h.snapshot('d7-pre');
      const lvl = (s0 && s0.player && s0.player.level) || (ctx && ctx.levelReached) || 0;
      const hp0 = s0 && s0.combat ? s0.combat.hp : null;
      const t0g = s0 && s0.time && s0.time.t != null ? s0.time.t : null;
      const d7 = { level: lvl, hpStart: hp0, hpEnd: null, hpMin: null, wallSec: 20, gameSec: null, aggroed: 0 };
      if (lvl >= 2) {
        const mobs = (s0 && s0.mobs || []).filter((m) => /kobold/.test(m.kind || m.name || '') && m.alive !== false);
        const near = mobs.sort((a, b) => (a.dist != null ? a.dist : 999) - (b.dist != null ? b.dist : 999))[0];
        if (near) {
          await h.walker.teleport(near.x + 1.6, near.z, `named pose H3 kobold-melee: teleport beside ${near.kind || 'kobold'} (${near.x},${near.z}) — open ground, camera reachable`);
          await h.walker.face(near.x, near.z);
          d7.aggroed = await h.ctx.page.evaluate(() => {
            const g = window.__game; window.__d7hp = [];
            try { g.bus.on('health.changed', (p) => { if (p && typeof p.hp === 'number') window.__d7hp.push(p.hp); }); } catch (e) {}
            try { return window.__WOW_DEBUG__.gm.aggroAll('kobold_vermin') || 0; } catch (e) { return -1; }
          });
          await U.sleep(20000); // WALL-CLOCK 20 s, player held still (no input — survivability, not play)
          const s1 = await h.snapshot('d7-post');
          const arr = await h.ctx.page.evaluate(() => window.__d7hp || []).catch(() => []);
          d7.hpEnd = s1 && s1.combat ? s1.combat.hp : null;
          d7.hpMin = arr.length ? Math.min(...arr, d7.hpEnd != null ? d7.hpEnd : Infinity) : d7.hpEnd;
          const t1g = s1 && s1.time && s1.time.t != null ? s1.time.t : null;
          d7.gameSec = t0g != null && t1g != null ? +(t1g - t0g).toFixed(2) : null;
        } else d7.reason = 'no live kobold found in snapshot to engage';
      } else d7.reason = `chain at L${lvl}`;
      ctx.d7 = d7;
      await h.ensureAlive('H3 end');
    } catch (e) { h.findings.add('P2', 'd7-scenario-failed', 'L2 survivability scenario threw', String((e && e.message) || e)); }

    await runTest(h, 'T-V4', ctx);
    await runTest(h, 'T-V5', ctx);
    await runTest(h, 'T-V6', ctx);
    await runTest(h, 'T-V7', ctx);
    await runTest(h, 'T-D7', ctx);
  }, { timeoutSec: 240 });

  await h.phase('G3-longpath', async () => {
    const startErrors = h.errorSnapshot();
    const mine = await h.walker.towards(WORLD.mineEntrance.x, WORLD.mineEntrance.z, { maxSec: h.budget(90), arrive: 12, label: 'mine' });
    const mineBest = bestDistance(h, WORLD.mineEntrance.x, WORLD.mineEntrance.z);
    // Named mine-entrance shot for the near-black exposure oracle (Director B3: the mine portal
    // renders near-black). The walker cannot cross the river by foot, so with the endorsed --teleport
    // nav fallback we warp ONTO the portal first (logged as a teleport finding) — otherwise the shot
    // is a distant dark cliff, not the entrance. The pixels judged are whatever is really on screen.
    if (h.flags.teleport) {
      await h.walker.teleport(WORLD.mineEntrance.x, WORLD.mineEntrance.z, 'reach Echo Ridge mine portal for the exposure shot (walker cannot cross the river)').catch(() => {});
    }
    await h.walker.face(WORLD.mineInterior.x, WORLD.mineInterior.z);
    await U.sleep(900);
    const mineShot = await h.shot(SHOTS.mine, { phase: 'mine-entrance', colors: ['stone'] });
    if (mineShot) await h.measureShot(mineShot, ['stone']);
    const gate = await h.walker.towards(WORLD.southGate.x, WORLD.southGate.z, { maxSec: h.budget(120), arrive: 15, label: 'south-gate' });
    const gateBest = bestDistance(h, WORLD.southGate.x, WORLD.southGate.z);
    const snap = await h.snapshot('south-gate');
    const guardFound = guardCensus(snap);
    const endSnap = await h.recEvents(['game.phase']);
    ctx.gamePhase = lastOf(endSnap || [], (e) => e.phase);
    ctx.endCardText = (await panelText(h, 'endCard')) || '';
    ctx.levelReached = Math.max(ctx.levelReached || 0, (await levelFromBus(h)) || 0);
    const sh = await h.shot(SHOTS.endcard, { phase: 'south-gate', colors: ['terracotta'] });
    if (sh) await h.measureShot(sh, ['terracotta']);
    const errors = h.errorSnapshot();
    ctx.longPath = {
      mineReached: mine.ok, mineBest: mine.ok ? 0 : mineBest, mineSec: mine.seconds,
      gateReached: gate.ok, gateBest: gate.ok ? 0 : gateBest, gateSec: gate.seconds,
      errors: [...errors.console.slice(startErrors.console.length), ...errors.page.slice(startErrors.page.length), ...errors.network.slice(startErrors.network.length)],
      guardFound,
      trailLength: h.walker.trailLog.length,
    };
    await runTest(h, 'T-G3', ctx);
    await runTest(h, 'T-B10', ctx);
  }, { timeoutSec: 240, note: 'spawn → Echo Ridge mine → south gate, no softlock' });

  await h.phase('B9-vineyards', async () => {
    const level = ctx.levelReached || 0;
    const census = await probe.regionCensus(h.ctx, WORLD.vineyard.x, WORLD.vineyard.z, 26).catch(() => null);
    ctx.vineyardCensus = census;
    ctx.defiasCensus = await probe.regionCensus(h.ctx, WORLD.defias.x, WORLD.defias.z, 26).catch(() => null);
    if (level >= 4) {
      const v = await h.walker.towards(WORLD.vineyard.x, WORLD.vineyard.z, { maxSec: h.budget(70), arrive: 20, label: 'vineyard' });
      ctx.vineyardWalk = v;
      const sh = await h.shot(SHOTS.vineyards, { phase: 'vineyards', colors: ['barnRed', 'water'] });
      if (sh) await h.measureShot(sh, ['barnRed', 'water']);
    }
    await runTest(h, 'T-B9', ctx);
  }, { timeoutSec: 120 });

  // ---------------------------------------------------------------- §G4 reload + wrap-up oracles
  await h.phase('G4-reload', async () => {
    const before = h.errorSnapshot();
    const t0 = Date.now();
    await h.page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
    await U.sleep(1500);
    const booted = await h.page.evaluate(() => !!window.__game).catch(() => false);
    const ready = !!(await h.recEvents(['game.ready'])) || booted;
    await h.click(640, 360);
    const after = h.errorSnapshot();
    ctx.reload = {
      booted,
      readyEvent: ready,
      ms: Date.now() - t0,
      newErrors: [...after.console.slice(before.console.length), ...after.page.slice(before.page.length), ...after.network.slice(before.network.length)],
    };
    ctx.memoryDrift = h.memoryDrift;
    await runTest(h, 'T-G4', ctx);
  }, { timeoutSec: 70 });

  await h.phase('Z-wrapup', async () => {
    await h.mark('play-end');
    ctx.fpsWindows = await h.fpsWindows({ idleSeconds: h.flags.soak });
    ctx.memoryDrift = h.memoryDrift;
    await runTest(h, 'T-A3', ctx);
    await runTest(h, 'T-A6', ctx);
    await runTest(h, 'T-A2', { ...ctx, checkpoint: 'end of run' });
    await runTest(h, 'T-D5', ctx);
    await runTest(h, 'T-F8', ctx);
    await runTest(h, 'T-F9', ctx);
    await runTest(h, 'T-G2', ctx);
    // Director B2 repro pose history: the ORIGINAL hero viewpoint teleport(0,22) parks the FOLLOW
    // CAMERA (camDist 7.4) at z≈29.25 — 0.83 m past the gate board, i.e. inside the sign (B40: the
    // camera has no collision). Per the Director's ruling the CAPTURE RIG moves to the 14 m
    // approach so hero imagery is honest; the sign is NOT touched (3.6×1.5 m on a 7 m gateway is
    // correct) and T-V3 still measures the B2 band pose itself — the row goes green only when the
    // camera-occlusion fix lands, by itself.
    try {
      await h.walker.teleport(0, 34, 'hero-vista capture rig at the 14 m approach (B40: old pose (0,22) put the follow-camera inside the gate sign)');
      await h.walker.face(0, 20);
      await U.sleep(1100);
      const hv = await h.shot(SHOTS.heroVista, { phase: 'hero-vista', colors: ['terracotta', 'stone'] });
      if (hv) await h.measureShot(hv, ['terracotta', 'stone']);
      // B2 geometry observation AT THIS EXACT CAMERA (T-V3 primary source): the hero vista IS the
      // graded frame, so the sign-plane probe must run against the same camera state, not a
      // re-teleported approximation. Same signature + thresholds as the oracle's own pose pass.
      const sp0 = await probe.signPlane(h.ctx, { towerWorld: { x: 0, y: 12, z: -2 } });
      if (sp0 && sp0.ok) {
        ctx.b2HeroObservation = { at: 'hero-vista capture pose', pose: 'teleport(0,34)+face(0,20) — 14 m approach (B40 capture-rig move)', sp: sp0 };
        h.log(`b2-geometry@hero: player=${sp0.player && `${sp0.player.x},${sp0.player.z}`} camDist=${sp0.camDist} cam=${sp0.camera && `${sp0.camera.x},${sp0.camera.z}`}, ` + JSON.stringify((sp0.planes || []).map((p) => `${p.id.split('/')[0]}@${p.center.join(',')} scr=${Math.round(p.screenAreaFrac * 100)}% lt=${Math.round(p.lowerThirdFrac * 100)}% front=${p.inFrontOfTower}`)));
      }
    } catch (e) {
      h.findings.add('P2', 'hero-vista-failed', 'Hero vista (B2) shot could not be captured', String(e && e.message));
    }
    await runTest(h, 'T-V1', ctx);
    await runTest(h, 'T-V2', ctx);
    await runTest(h, 'T-V3', ctx);
    const blocked = h.results.expectAll(CATALOG.map(([id, severity, title]) => ({ id, severity, title })));
    if (blocked) h.log(`wrap-up: ${blocked} catalog row(s) never executed were recorded as BLOCKED`);
  }, { timeoutSec: 80 });

  // T-C10 (video + contact sheet) is asserted inside finalize, once the encode exists
  h.postEvidence = async ({ video, sheet }) => {
    ctx.video = video.ok ? { ...video, probe: U.ffprobe(path.join(h.outDir, 'playtest.mp4')) } : video;
    ctx.contactSheetOk = !!sheet.ok;
    await runTest(h, 'T-C10', ctx);
  };

  if (h.sabotageDeath) {
    const tripped = h.findings.items.some((f) => String(f.id).startsWith('death-state-capture'));
    h.log(`sabotage-death: capture gate ${tripped ? 'TRIPPED — negative test passing (the guard fires on a forced death state)' : 'MISSED — the guard never fired (HARNESS-15 regression: it is dead code)'}`);
    if (!tripped) h.findings.add('P0', 'death-state-gate-not-firing', 'HARNESS-15 negative test failed: the death-state capture gate missed a forced death', '--sabotage-death kept the player dead for the whole run and no shot was flagged deadState: the precondition exists in prose only.');
  }

  const telemetry = await h.finalize('ok');
  const code = typeof telemetry.exitCode === 'number' ? telemetry.exitCode : exitCode({ exitIntent: telemetry.exitIntent, evidenceOk: false, envFailure: 'unknown' });
  console.log(`\nRound ${telemetry.round} → ${telemetry.exitIntent} (exit ${code}) · ${h.outDir}`);
  return code;
}

// ------------------------------------------------------------------ shared step helpers
/** T-F4: click the minimap zoom controls (DOM buttons, else the canvas edge) twice. */
async function zoomAttempts(h) {
  const before = await minimapAnalysis(h);
  const targets = await probe.findText(h.ctx, '\\+|−|-|zoom', { within: '#minimap-wrap', max: 4 }).catch(() => []);
  const spots = targets.length
    ? targets.slice(0, 2).map((t) => ({ x: t.x, y: t.y, how: `button:${t.text}` }))
    : [{ x: (before.x || 1110) + (before.cssW || 150) - 8, y: (before.y || 10) + 14, how: 'canvas-edge-top' }, { x: (before.x || 1110) + (before.cssW || 150) - 8, y: (before.y || 10) + 34, how: 'canvas-edge-bottom' }];
  for (const sp of spots) {
    await h.click(sp.x, sp.y);
    await U.sleep(700);
  }
  const after = await minimapAnalysis(h);
  return { ...zoomDelta(before, after), attempts: spots.map((s) => s.how) };
}

async function cameraInfo(h) {
  // playerPos (walker hot-path) omits camera distance; the full snapshot computes real
  // camera→player dist + yaw from camera.position. T-C3 needs both.
  const s = await h.snapshot('camera-info');
  const c = s && s.camera;
  const p = s && s.player;
  return c && c.camYaw != null && c.dist != null ? { camYaw: c.camYaw, dist: c.dist, x: p && p.x, z: p && p.z } : null;
}

/**
 * Enter a dialogue's OFFER or TURN-IN view. Classic/the game open on a quest-list "gossip" page
 * (src/ui/Dialogue.ts): the offer body — the flavour line the oracles assert on, objectives,
 * rewards and the Accept/Complete button — only renders AFTER a quest row (button.dq) is clicked.
 * So "click Accept" on a freshly-opened dialogue hits nothing. This opens the panel (if needed) and
 * clicks the matching row, then returns the now offer/turnin-mode panel state.
 */
async function openDialogueQuest(h, npc, { kind = 'offer', label = 'npc' } = {}) {
  let st = await panelOrEmpty(h, 'dialogue');
  if (!st.visible) {
    await h.interactWith(npc, { label: `${label}:open` });
    st = await panelOrEmpty(h, 'dialogue');
  }
  const btnCls = kind === 'turnin' ? 'complete' : 'accept';
  const already = await h.page.$(`#dialogue .${btnCls}`).catch(() => null);
  if (!already && st.exists) {
    let row = await h.page.$(kind === 'turnin' ? '#dialogue button.dq.turnin' : '#dialogue button.dq.offer').catch(() => null);
    if (!row) row = await h.page.$('#dialogue button.dq').catch(() => null);
    if (row) { await row.click().catch(() => {}); await U.sleep(600); }
  }
  return await panelOrEmpty(h, 'dialogue');
}

/**
 * Click the dialogue's Accept or Complete button, driving the quest row first if it isn't rendered
 * yet (see openDialogueQuest). Reopens the dialogue via `npc` if it was closed. Returns {ok, how}.
 */
async function clickDialogueAction(h, npc, kind, { label = 'npc' } = {}) {
  const cls = kind === 'complete' ? 'complete' : 'accept';
  let btn = await h.page.$(`#dialogue .${cls}`).catch(() => null);
  if (!btn) {
    await openDialogueQuest(h, npc, { kind: kind === 'complete' ? 'turnin' : 'offer', label });
    btn = await h.page.$(`#dialogue .${cls}`).catch(() => null);
  }
  if (!btn) return { ok: false, how: `no #dialogue .${cls} button` };
  await btn.click().catch(() => {});
  return { ok: true, how: `click #dialogue .${cls}` };
}

async function panelOrEmpty(h, key) {
  const st = await h.domState();
  const p = st && st.panels && st.panels[key];
  return p || { exists: false, visible: false, text: '', textLen: 0, rect: { w: 0, h: 0 } };
}

async function panelText(h, key) {
  const st = await h.domState();
  const p = st && st.panels && st.panels[key];
  return p && p.exists ? p.text : '';
}

function chatLineMatching(h, dom, rx) {
  const lines = (dom && dom.chatLines) || [];
  return lines.find((l) => rx.test(l)) || null;
}

function lastOf(arr, pick) {
  for (let i = arr.length - 1; i >= 0; i--) {
    const v = pick(arr[i]);
    if (v != null && v !== '') return v;
  }
  return null;
}

function findToast(dom) {
  const text = [dom && dom.panels && dom.panels.levelup && dom.panels.levelup.text, (dom && dom.chatTail) || ''].filter(Boolean).join(' | ');
  const m = /Level\s+(\d+)/i.exec(text);
  return m ? m[0] : null;
}

async function levelFromBus(h) {
  const evs = (await h.recEvents(['levelup'])) || [];
  return evs.reduce((best, e) => Math.max(best, typeof e.level === 'number' ? e.level : 0), 0);
}

function bestDistance(h, x, z) {
  let best = Infinity;
  for (const s of h.walker.trailLog || []) if (typeof s.x === 'number') best = Math.min(best, Math.hypot(s.x - x, s.z - z));
  return Number.isFinite(best) ? +best.toFixed(1) : null;
}

function guardCensus(snap) {
  const npcs = (snap && snap.npcs) || [];
  return npcs.some((n) => /guard|sentinel|captain/i.test(`${n.id || ''} ${n.name || ''} ${n.role || ''}`));
}

/** Polls #levelup-fx from the moment a NEW levelup event appears; reports visible duration. */
function watchLevelUpFx(h, { timeoutMs = 25000, expect = 0 }) {
  const started = Date.now();
  const poll = async () => {
    let level = 0;
    let seenAt = null;
    while (Date.now() - started < timeoutMs && seenAt == null) {
      const evs = (await h.recEvents(['levelup'])) || [];
      if (evs.length > expect) {
        seenAt = Date.now();
        level = evs[evs.length - 1].level || evs.length;
      } else {
        await U.sleep(300);
      }
    }
    if (seenAt == null) return { levelupSeen: false, elementExists: await levelFxExists(h), visibleMs: null, level: 0 };
    let visibleStart = null;
    let visibleMs = 0;
    while (Date.now() - seenAt < 4000) {
      const st = await levelFxState(h);
      if (st.visible) {
        if (visibleStart == null) visibleStart = Date.now();
        visibleMs = Date.now() - visibleStart;
      } else if (visibleStart != null) break;
      await U.sleep(200);
    }
    const st = await levelFxState(h);
    return { levelupSeen: true, elementExists: st.exists, visibleMs: visibleStart == null ? null : visibleMs, level, latencyMs: visibleStart ? visibleStart - seenAt : null };
  };
  return poll();
}

async function levelFxExists(h) {
  const st = await h.domState();
  return !!(st && st.panels && st.panels.levelup && st.panels.levelup.exists);
}
async function levelFxState(h) {
  const st = await h.domState();
  const p = st && st.panels && st.panels.levelup;
  return { exists: !!(p && p.exists), visible: !!(p && p.visible), cls: (p && p.cls) || '' };
}

/**
 * T-C8 driving script, verbatim from the plan: walk to the camp, Tab-target, close to ≤4 m,
 * press 1 (Heroic Strike fallback 3), repeat until 8 kills or the budget runs out; poll floating
 * text; then right-click corpses for loot. Records swings/aggro/flee/rage/hotkey reactions.
 */
async function runCombatLoop(h, ctx) {
  const out = { swings: 0, hitsPositive: 0, kills: 0, lootEvents: 0, targeted: false, targetSnapshot: null, swingStats: null, rageOverflow: 0, floatersProbe: null, hotkeys: null, summary: {} };
  const campA = await nearestMobOrLore(h, ['kobold'], WORLD.koboldCampA);
  const walk = await h.walker.towards(campA.x, campA.z, { maxSec: h.budget(45), arrive: 14, label: 'kobold-camp' });
  out.walk = { ok: walk.ok, seconds: walk.seconds };
  const budgetMs = h.budget(h.flags.combatBudget) * 1000;
  const t0 = Date.now();
  const flo0 = (await probe.floaters(h.ctx)) || {};
  const floaters = { exists: !!flo0.exists, maxChildren: 0, firstHitGapMs: null, playerDmgColor: null, samples: 0, hostChildren: flo0.childCount || 0 };
  const hotkeys = { results: [] };
  let floaterTimer = null;
  let firstHitAt = null;
  // The kobold camps sit SOUTH of the Northshire River and the walker cannot cross open water,
  // so a walk-only approach stalls on the north bank and Tab never reaches melee range. With the
  // endorsed --teleport nav fallback we warp ONTO the camp (and beside a mob) to fight; the actual
  // swings/damage/kills/loot remain 100% real gameplay. Every warp is logged as a P2 finding.
  const canTp = !!(h.flags && h.flags.teleport);
  let tpCount = 0;
  await h.mark('combat-start');

  while (Date.now() - t0 < budgetMs) {
    let light = await h.light();
    // Only (re)acquire a target when we have none / it's dead. Tab cycles to the NEXT hostile,
    // so re-pressing it every frame ping-pongs between kobolds and no single one ever absorbs the
    // ~7 auto-swings it takes to die — one reason run-2 saw zero kills.
    if (!light || !light.target || light.target.hp <= 0) {
      await h.key(KEYS.target); // Tab: nearest hostile in front
      await U.sleep(350);
      light = await h.light();
    }
    if (!light || !light.target || light.target.hp <= 0) {
      const near = await h.walker.towards(campA.x, campA.z, { maxSec: 6, arrive: 8, label: 'camp-crawl', orbit: true });
      // river-blocked and still far from the camp → warp onto the camp once (flagged nav fallback)
      if (canTp && near && near.dist != null && near.dist > 10 && tpCount < 2) {
        tpCount++;
        await h.walker.teleport(campA.x, campA.z, 'cross river to kobold camp (walker cannot swim)');
        await h.key(KEYS.target);
        await U.sleep(300);
      }
      if (!near.ok && near.reason === 'no-player-position') break;
      continue;
    }
    out.targeted = true;
    out.targetSnapshot = light.target;
    // Capture the HUD/nameplate legibility snapshot NOW, while a live target populates the target
    // frame (Director B9 acceptance test at 1280×720). Read-only; taken once per run.
    if (!out.legibilityTargeted && light.target.hp > 0) {
      out.legibilityTargeted = await probe.hudLegibility(h.ctx).catch(() => null);
    }
    if (light.target.dist > 5 && light.target.x != null) {
      await h.walker.towards(light.target.x, light.target.z, { maxSec: 8, arrive: 4, label: 'to-mob', orbit: true });
      light = await h.light();
      // still outside melee after the walk (river/geometry) → warp right beside the mob
      if (canTp && light && light.target && light.target.dist > 6 && light.target.x != null && tpCount < 12) {
        tpCount++;
        await h.walker.teleport(light.target.x + 1.6, light.target.z, 'close to melee range of kobold (river-blocked walk)');
        await h.key(KEYS.target);
        await U.sleep(300);
        light = await h.light();
      }
    }
    if (light && light.target && light.target.screen && light.target.screen.onScreen) await h.walker.face(light.target.x, light.target.z);
    floaterTimer = setInterval(() => {
      probe.floaters(h.ctx).then((f) => {
        floaters.samples++;
        floaters.maxChildren = Math.max(floaters.maxChildren, f.childCount || 0);
        if (f.children && f.children.length && !floaters.playerDmgColor) {
          const c = f.children.find((x) => /\d/.test(x.text)) || f.children[0];
          floaters.playerDmgColor = c.color;
        }
        if (firstHitAt && floaters.firstHitGapMs == null && (f.childCount || 0) > 0) floaters.firstHitGapMs = Date.now() - firstHitAt;
      }).catch(() => {});
    }, 250);

    // Digit1 is a TOGGLE ('auto_attack': autoAttack = !autoAttack) and it's ON by default, so the
    // old loop's unconditional press switched auto-attack OFF every other frame → zero swings, the
    // exact run-2 failure. Only press it if auto-attack is somehow off; then let the passive
    // auto-swings land (Combat swings every SWING_TIME while a live target is within AUTO_RANGE).
    const aaOn = await h.page.evaluate(() => { try { return window.__WOW_DEBUG__.state().combat.autoAttack === true; } catch (e) { return true; } });
    if (!aaOn) { await h.key(KEYS.attack); await U.sleep(250); }
    // Hold on THIS target until it dies (or leash) so the kill actually completes before re-Tabbing.
    let swings = await h.swings();
    let hold = 0;
    while (Date.now() - t0 < budgetMs && hold++ < 26) {
      await U.sleep(600);
      const t = await h.light();
      if (!t || !t.target || t.target.hp <= 0) break;
      if (canTp && t.target.dist != null && t.target.dist > 6 && t.target.x != null && tpCount < 12) {
        tpCount++;
        await h.walker.teleport(t.target.x + 1.4, t.target.z, 're-close melee on kobold');
        await U.sleep(250);
      }
      const sw = await h.swings();
      swings = sw;
      if (sw && sw.available && sw.swings > 0 && firstHitAt == null) firstHitAt = Date.now();
    }
    if (firstHitAt == null) {
      const hits = (await h.recEvents(['combat.hit'])) || [];
      if (hits.length) firstHitAt = Date.now();
    }
    if (out.hotkeysProbed !== true && (await inCombat(h))) {
      out.hotkeysProbed = true;
      const hk = await probeHotkeys(h);
      hotkeys.results = (hk && Array.isArray(hk.results) ? hk.results : []);
    }
    await U.sleep(600);
    const counts = (await h.recCounts()) || {};
    out.kills = counts['mob.died'] || 0;
    out.swings = (swings && swings.swings) || 0;
    if (clearIntervalSafe(floaterTimer)) floaterTimer = null;
    if (out.kills >= 8) break;
    await U.sleep(200);
  }
  if (floaterTimer) clearInterval(floaterTimer);

  const counts = (await h.recCounts()) || {};
  out.kills = counts['mob.died'] || out.kills;
  const hits = (await h.recEvents(['combat.hit'])) || [];
  out.hitsPositive = hits.filter((e) => typeof e.amount === 'number' && e.amount > 0).length;
  out.swingStats = await h.swings();
  const rages = (await h.recEvents(['rage.changed'])) || [];
  out.rageOverflow = rages.filter((e) => typeof e.rage === 'number' && typeof e.max === 'number' && e.rage > e.max).length;
  floatersProbeFinalise(floaters, firstHitAt);
  out.floatersProbe = floaters;
  out.hotkeys = hotkeys;

  // corpse loot: right-click the projected corpse positions (T-C8 [MANUAL-FALLBACK] note in the oracle)
  const snap = await h.snapshot('post-combat');
  const corpses = ((snap && snap.mobs) || []).filter((m) => !m.alive && m.screen && m.screen.onScreen).slice(0, 3);
  for (const c of corpses) {
    await h.click(c.screen.x, c.screen.y, { button: 'right' });
    await U.sleep(700);
    const loot = await h.waitForBus(['loot.acquired', 'money.gained'], null, { timeoutMs: 1200 });
    if (loot) {
      out.lootEvents++;
      break;
    }
  }
  out.lootEvents += ((await h.recCounts()) || {})['loot.acquired'] ? 1 : 0;
  out.corpsesSeen = ((snap && snap.mobs) || []).filter((m) => !m.alive).length;
  out.summary = { kills: out.kills, swings: out.swings, hits: out.hitsPositive, corpses: out.corpsesSeen, loot: out.lootEvents };
  await h.mark('combat-end');
  const sh = await h.shot(SHOTS.combat, { phase: 'combat', colors: ['candle'] });
  if (sh) await h.measureShot(sh, ['candle']);
  ctx.combatShotTaken = !!sh;
  return out;
}

async function nearestMobOrLore(h, kinds, lore) {
  const snap = await h.snapshot('mobs-before-combat');
  const mobs = ((snap && snap.mobs) || []).filter((m) => m.alive && (!kinds.length || kinds.some((k) => String(m.kind || m.name || '').includes(k))));
  if (mobs.length) {
    const best = mobs.slice().sort((a, b) => (a.dist || 1e9) - (b.dist || 1e9))[0];
    return { x: best.x, z: best.z, kind: best.kind, fromLore: false };
  }
  h.findings.add('P1', 'mob-missing-combat', 'No live kobold mobs were found in the scene graph', `no mob matching ${kinds.join('/')} among ${(snap && snap.mobs || []).length} mobs — driving to the lore camp coordinates instead`, { lore });
  return { x: lore.x, z: lore.z, kind: kinds[0], fromLore: true };
}

async function inCombat(h) {
  const evs = (await h.recEvents(['combat.fight'])) || [];
  const last = evs[evs.length - 1];
  if (last) return !!last.inCombat;
  const l = await h.light();
  return !!(l && l.combat && l.combat.inCombat);
}

/** T-D6: each ability key must produce a swing/hit or a chat response within 1 s. */
async function probeHotkeys(h) {
  const keys = [KEYS.ability2, KEYS.ability3, KEYS.ability5];
  const results = [];
  for (const k of keys) {
    const before = ((await h.recCounts()) || {});
    const beforeTotal = Object.values(before).reduce((a, b) => a + b, 0);
    const beforeChat = before['chat'] || 0;
    const beforeErr = h.errorSnapshot().page.length;
    await h.key(k);
    await U.sleep(1000);
    const after = ((await h.recCounts()) || {});
    const afterTotal = Object.values(after).reduce((a, b) => a + b, 0);
    const newChat = (after['chat'] || 0) - beforeChat;
    const newErr = h.errorSnapshot().page.length - beforeErr;
    results.push({
      key: k,
      react: (afterTotal > beforeTotal || newChat > 0) && newErr === 0,
      how: newErr ? 'pageerror' : afterTotal > beforeTotal ? `+${afterTotal - beforeTotal} bus events` : newChat > 0 ? 'chat reply' : 'silent',
    });
  }
  return { results };
}

function floatersProbeFinalise(f, firstHitAt) {
  f.hitSeen = !!firstHitAt;
  return f;
}

function clearIntervalSafe(t) {
  try {
    if (t) clearInterval(t);
    return !!t;
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------ entry point
main()
  .then((code) => process.exit(code))
  .catch((e) => {
    console.error('ROUND1 HARNESS FATAL:', (e && e.stack) || e);
    process.exit(3);
  });
