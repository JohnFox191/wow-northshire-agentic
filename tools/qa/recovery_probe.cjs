// Contract: node tools/qa/recovery_probe.cjs <URL> -> what the game's HP recovery channels actually deliver,
// measured in sim seconds: the out-of-combat regen's delay and slope, whether a still-hunting mob denies it,
// and what one bandage actually heals.
// From the gameplay-data lane (H-10b, docs/GAMEPLAY_AUDIT.md 11n). The mechanism is read from the shipped
// code (Combat.ts:191 regen, Combat.ts:808 setCombat hold) but every NUMBER here is sampled from the live
// page, because a comment is not a measurement.
//
// Disclosed tooling. This probe uses gm.setHp to establish a known low HP (the same seam the shipped smoke
// suite uses to isolate a subsystem) and gm.damagePlayer/heroic-strike clicks to start a fight. It makes NO
// survivability claim: it measures the recovery channel, and survivability is the campaign driver's job.
const fs = require('fs');
const path = require('path');
let __browser = null;
let pw = null;
try { pw = require('playwright-core'); }
catch (e) { pw = require('/usr/local/lib/node_modules/playwright-core'); }
const { chromium } = pw;
const ARGS = ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'];
const URL0 = (process.argv[2] || 'http://127.0.0.1:4358/') + ((process.argv[2] || '').includes('?') ? '&' : '?') + 'nosave=1';

(async () => {
  const browser = __browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ARGS });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const errs = [];
  // RPV lines are the evidence: they are printed from inside the page, so without this forwarder the probe
  // runs to completion and prints nothing but a load average -- which is exactly what the first run did.
  page.on('console', (m) => {
    const t = m.text();
    if (t.startsWith('RPV ')) { console.log(t.slice(4)); return; }
    if (m.type() === 'error') errs.push(t.slice(0, 140));
  });
  page.on('pageerror', (e) => errs.push('pageerror ' + String(e).slice(0, 140)));
  await page.goto(URL0, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__WOW_DEBUG__ && window.__game, null, { timeout: 90000 });

  const out = await page.evaluate(async () => {
    const D = window.__WOW_DEBUG__;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const S = () => D.state();
    const sim = () => (typeof window.__game.time === 'number' ? window.__game.time : 0); // the shipped clock is the number itself (l2_v2.cjs:70)
    const lines = [];
    const log = (o) => { lines.push(o); console.log('RPV ' + JSON.stringify(o)); };
    document.querySelector('#boot-card .boot-go').click();
    let t = Date.now(); while (S().phase !== 'play' && Date.now() - t < 90000) await sleep(200);

    // ── A. the regen channel in peace: how long until HP moves, and how fast once it does ──────────────
    // No mob is anywhere near: the wolves are at wolfSpot1 (-44,-55) / wolfSpot2 (38,-42), and the start
    // area is the valley, so this measures the channel with the 6-second combat hold already expired.
    D.gm.setHp(40);
    await sleep(300);
    const series = [];
    for (let i = 0; i < 100; i++) {
      const s = S();
      series.push([+sim().toFixed(2), s.player.hp, s.combat.fighting ? 1 : 0]);
      await sleep(300);
    }
    const startHp = series[0][1], endHp = series[series.length - 1][1];
    const t0 = series[0][0], tN = series[series.length - 1][0];
    let riseAt = null;
    for (let i = 1; i < series.length; i++) if (series[i][1] > series[0][1]) { riseAt = +(series[i][0] - series[0][0]).toFixed(2); break; }
    log({ test: 'A_out_of_combat_regen', startHp, endHp, riseAtSimSec: riseAt,
      hpPerSecOverWindow: +((endHp - startHp) / Math.max(0.001, tN - t0)).toFixed(3),
      hpPerSecAfterRise: riseAt === null ? null : +((endHp - startHp) / Math.max(0.001, tN - (series[0][0] + riseAt))).toFixed(3),
      hpMax: S().player.hpMax, simWindowSec: +(tN - t0).toFixed(1), fightingEver: series.some((r) => r[2] === 1) });

    // ── B. one bandage: click the real hotbar slot by ability id (no gm heal) ──────────────────────────
    D.gm.setHp(40);
    await sleep(200);
    const before = S().player.hp, chBefore = S().combat.charges;
    // the shipped hotbar selector and event, copied from the campaign driver's clickSlot: the slots listen
    // for mousedown, so a .click() on the node would have reported "no heal" and I would have measured my
    // own selector instead of the game.
    const clickSlot = (id) => {
      const el = document.querySelector(`#action-bars .slot[data-ability="${id}"]`);
      if (!el || el.classList.contains('disabled')) return false;
      el.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true }));
      return true;
    };
    const slot = clickSlot('healing_aid');
    await sleep(1200);
    log({ test: 'B_bandage', clicked: slot, chargesBefore: chBefore, chargesAfter: S().combat.charges,
      hpBefore: before, hpAfter: S().player.hp, healed: S().player.hp - before });

    // ── C. THE H-10b QUESTIONS, in one player-faithful fight ─────────────────────────────────────────
    // C1: when ONE wolf is engaged the way a player engages it, who else answers, and how far away are
    //     they? C2: once I break off and stand still, does a mob still hunting me hold my regen hostage?
    // Stimulus discipline, learned the hard way twice here: heroic_strike's slot is DISABLED at 0 rage
    // (the first version clicked a dead slot, aggroed nothing, and printed "0 mobs hunting" as an answer),
    // and gm.aggroAll(kind) aggros EVERY live mob of that kind (Runtime.ts:502-509), so calling the seam
    // reported "11 engaged at 2-100 m" -- a measurement of the seam's loop, not of the pack rule. So:
    // Tab-target one wolf and let the player's own auto-attack do the damaging.
    const tab = () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Tab', key: 'Tab', bubbles: true }));
    const w = S().mobs.filter((m) => m.alive && /Wolf/i.test(m.name)).sort((a, b) => a.dist - b.dist)[0];
    if (!w) return { lines, error: 'no live wolf to test C against' };
    D.teleport(w.x + 1.8, w.z + 1.4);
    D.aimAt(w.x, w.z);
    await sleep(500);
    tab(); await sleep(350);
    const tgt = S().target;
    if (S().combat.autoAttack === false) clickSlot('auto_attack');
    const hpC0 = S().player.hp;
    for (let i = 0; i < 24; i++) {          // ~6 s of white damage: enough to aggro, no abilities at all
      if (S().combat.autoAttack === false) clickSlot('auto_attack');
      await sleep(260);
      const mm = S().mobs.find((q) => q.id === w.id);
      if (!mm || !mm.alive) break;
    }
    const answering = S().mobs.filter((m) => m.alive && (m.state === 'chase' || m.state === 'attack'));
    log({ test: 'C1_pack_answer', targeted: tgt ? tgt.id : null, targetKind: w.kind,
      engagedNow: answering.length, engagedList: answering.map((m) => m.kind + '@' + Math.round(m.dist) + 'm'),
      damageTakenSoFar: S().stats.damageTaken, hpBefore: hpC0, hpNow: S().player.hp,
      note: 'one wolf targeted and auto-attacked; anyone else in engagedList answered the pack rule' });

    const fightingDuring = S().combat.fighting;
    // break off: step 29 m away, then stand completely still (no input at all) and sample
    D.teleport(w.x + 29, w.z + 1.5);
    D.gm.setHp(45);
    const watch = [];
    for (let i = 0; i < 60; i++) {
      const s = S();
      const hunting = s.mobs.filter((m) => m.alive && (m.state === 'chase' || m.state === 'attack'))
        .map((m) => m.kind + '@' + Math.round(m.dist) + 'm');
      watch.push([sim().toFixed(2), s.player.hp, s.combat.fighting ? 1 : 0, hunting.length, hunting.join('|')]);
      await sleep(300);
    }
    const w0 = watch[0], wN = watch[watch.length - 1];
    const stillHunting = watch.filter((r) => r[3] > 0).length;
    const fightBlocks = watch.filter((r) => r[2] === 1).length;
    // first sample where HP starts climbing AFTER the break-off, in sim seconds: that is the real delay a
    // wounded player waits through, and it is the number the "walk is too short" argument lives or dies on
    let riseAfter = null;
    for (let i = 1; i < watch.length; i++) if (watch[i][1] > w0[1]) { riseAfter = +(watch[i][0] - w0[0]).toFixed(2); break; }
    log({ test: 'C2_regen_while_hunted', fightingRightAfterBreakingOff: fightingDuring,
      samplesWithAMobStillHunting: stillHunting + '/' + watch.length, samplesStillFlaggedInCombat: fightBlocks + '/' + watch.length,
      hpStart: w0[1], hpEnd: wN[1], recoveredWhileHunted: wN[1] - w0[1],
      simSecWindow: +(wN[0] - w0[0]).toFixed(1), hpPerSimSecWhileHunted: +((wN[1] - w0[1]) / Math.max(0.001, wN[0] - w0[0])).toFixed(2),
      riseAfterBreakOffSimSec: riseAfter, firstSamples: watch.slice(0, 12), lastSamples: watch.slice(-4) });

    // ── D. the arithmetic the tuning has to live inside: cost of a kill vs what a walk buys ────────────
    log({ test: 'D_channels', regenRateFormula: 'maxHp*0.02 + 1.2 per sim second (Combat.ts:191)',
      atThisHpMax: +(S().player.hpMax * 0.02 + 1.2).toFixed(2), combatHoldSec: 6, hpMaxNow: S().player.hpMax,
      note: 'cost of a kill and the travel gap come from the campaign driver, not from here' });
    return { lines, error: null };
  });

  console.log('\nload: ' + fs.readFileSync('/proc/loadavg', 'utf8').trim());
  if (out.error) console.log('probe note: ' + out.error);
  console.log('console errors: ' + JSON.stringify(errs.slice(0, 4)));
  await ctx.close();
})().catch((e) => { console.log('PROBE ERROR ' + e.message); process.exitCode = 1; })
  .finally(async () => { try { if (__browser) await __browser.close(); } catch (e) {} });
