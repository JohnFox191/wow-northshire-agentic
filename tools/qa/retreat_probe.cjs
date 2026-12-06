// STATUS, READ BEFORE TRUSTING A GREEN: this instrument does NOT complete yet, and the reason is a seam,
// not a bug in it. It exits with { error: 'could not target the wolf (aim/Tab seam)' } because Tab will not
// acquire a mob beyond roughly 2.5 m even when the mob is dead-centre on screen (enemyScreenPos -> x 639,
// y 271, inFront true at 16 m). Fleeing therefore cannot be set up from outside the fight, and a driver has
// to stand inside melee to start the very fight it wants to escape, which biases the question. The fix
// requested is HOOK-TARGET (docs/QA_HOOK_REQUESTS.md Part J): __WOW_DEBUG__.target(id), or a tabRange
// number on the snapshot. Everything below is written and self-checked; it is waiting on that seam, and it
// is committed in this state deliberately so the next seat does not re-derive the wall.
//
// Contract: node tools/qa/retreat_probe.cjs <URL> -> can a Level-1 player who breaks off a wolf fight
// ACTUALLY BREAK IT OFF, and does the recovery channel the game already has ever start paying?
// From the gameplay-data lane (H-10b, docs/GAMEPLAY_AUDIT.md 11n). This exists because my own first
// measurement of this question (recovery_probe.cjs C2) was shaped wrong: it told the player to "break off
// and stand still", and a stationary target is caught by any pursuer, so it could never show whether
// retreat is a move. Fleeing is measured here by holding the shipped forward key while aiming away, and
// the claim asked is the one that matters to a player: does distance become permanent, does the combat
// flag clear, and does regen begin?
// Every number is read from __WOW_DEBUG__.state() (player position, hp, combat.fighting, mobs[].state /
// dist). Keys are real keydown/keyup events on the shipped listeners; no HP, position or aggro is written
// by hand. sim clock = window.__game.time in seconds; wall = Date.now, both reported.
let __browser = null;
let pw = null;
try { pw = require('playwright-core'); }
catch (e) { pw = require('/usr/local/lib/node_modules/playwright-core'); }
const { chromium } = pw;
const ARGS = ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'];
const RAW = process.argv[2] || 'http://127.0.0.1:4358/';
const URL0 = RAW + (RAW.includes('?') ? '&' : '?') + 'nosave=1';
const FLEE_WALL_MS = Number(process.argv[3] || 40000);

(async () => {
  const browser = __browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ARGS });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 140)); });
  page.on('pageerror', (e) => errs.push('pageerror ' + String(e).slice(0, 140)));
  await page.goto(URL0, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__WOW_DEBUG__ && window.__game, null, { timeout: 90000 });
  const build = await page.evaluate(() => window.__WOW_DEBUG__.build);
  await page.evaluate(() => { if (document.querySelector('#title-actions button')) window.__WOW_DEBUG__.skipTitle(); });

  const out = await page.evaluate(async ([fleeMs]) => {
    const D = window.__WOW_DEBUG__, G = window.__game;
    const S = () => D.state();
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', {
      code, key: down ? 'Down' : 'Up', bubbles: true, cancelable: true,
    }));
    const press = async (code, ms = 120) => { key(code, true); await sleep(ms); key(code, false); await sleep(80); };
    // exactly the shape tools/qa/l2_v2.cjs uses (and the reason my first attempt failed): the shipped Tab
    // handler wants a keydown whose `key` is 'Tab' and never sees a keyup
    const tab = () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Tab', key: 'Tab', bubbles: true }));

    // ── set up an ordinary, honest fight: walk into a wolf's clearing, target it, swing at it ─────────
    const one = S().mobs.find((m) => m.alive && m.kind === 'timber_wolf');
    if (!one) return { error: 'no live timber wolf' };
    // Tab has a short range (the campaign driver stands ~2.5 m off before it taps), so the approach here
    // is: get to the clearing, then step into contact the way a player walking in does.
    D.teleport((one.homeX ?? one.x) - 14, (one.homeZ ?? one.z) - 14);
    await sleep(600);
    const live = S().mobs.find((m) => m.id === one.id);
    if (!live || !live.alive) return { error: 'wolf died or vanished before the approach' };
    D.teleport(live.x + 2.0, live.z + 1.5);
    D.aimAt(live.x, live.z);
    await sleep(600);
    let targeted = null;
    for (let tap = 0; tap < 3 && !targeted; tap++) { tab(); await sleep(350); targeted = S().target; }
    if (!targeted) return { error: 'could not target the wolf (aim/Tab seam)', near: one.id };

    // one swing to start the fight the way a player does: the shipped attack slot, then stop fighting
    const slot = document.querySelector('#action-bars .slot[data-ability="attack"]')
      || document.querySelector('#action-bars .slot');
    const swing = (el) => { ['mousedown', 'mouseup'].forEach((t) => el.dispatchEvent(new MouseEvent(t, {
      bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: 60, clientY: 60, view: window }))); };
    if (slot) swing(slot);
    await sleep(2500);                                           // let the pack answer the call

    const engagedAtStart = S().mobs.filter((m) => m.alive && (m.state === 'chase' || m.state === 'attack'));
    const hpAtBreak = Math.round(S().player.hp);
    // ── and now run away: aim directly away from the nearest hunter, hold the shipped forward key ─────
    const hunters = engagedAtStart.length ? engagedAtStart : S().mobs.filter((m) => m.alive && m.dist < 20);
    const h = hunters[0];
    const px = S().player.x, pz = S().player.z;
    const ax = px + (px - (h ? h.x : px)) * 4, az = pz + (pz - (h ? h.z : pz)) * 4;
    D.aimAt(ax, az);
    await sleep(300);
    key('KeyW', true);
    const t0 = G.time, w0 = Date.now();
    const samples = [];
    let brokeAwaySimSec = null, combatClearedSimSec = null, regenStartSimSec = null, hpAtFlagClear = null;
    let minGap = 999, minGapSim = null, peaceSimSec = null;
    while (Date.now() - w0 < fleeMs && G.time - t0 < 60) {
      await sleep(500);
      const s = S();
      const chaser = s.mobs.filter((m) => m.alive && (m.state === 'chase' || m.state === 'attack'))
        .sort((a, b) => a.dist - b.dist)[0];
      const gap = chaser ? chaser.dist : null;
      const t = +(G.time - t0).toFixed(1);
      if (gap !== null) { minGap = Math.min(minGap, gap); if (gap < 900 && minGapSim === null) minGapSim = t; }
      if (brokeAwaySimSec === null && (gap === null || gap > 14)) brokeAwaySimSec = t;
      if (combatClearedSimSec === null && !s.combat.fighting && (gap === null || gap > 14)) {
        combatClearedSimSec = t; hpAtFlagClear = Math.round(s.player.hp);
      }
      if (regenStartSimSec === null && hpAtFlagClear !== null && s.player.hp > hpAtFlagClear) {
        regenStartSimSec = t;
      }
      if (peaceSimSec === null && !s.combat.fighting && (gap === null || gap > 14)) peaceSimSec = t;
      samples.push([t, Math.round(s.player.hp), gap === null ? null : gap, s.combat.fighting ? 1 : 0,
        chaser ? chaser.kind + '@' + Math.round(chaser.dist) + 'm' : 'none']);
    }
    key('KeyW', false);
    const s = S();
    const chaser = s.mobs.filter((m) => m.alive && (m.state === 'chase' || m.state === 'attack')).sort((a, b) => a.dist - b.dist)[0];
    return {
      test: 'R1_flee_works', build, targeted: targeted.name + '@' + targeted.kind,
      engagedWhenFleeBegan: engagedAtStart.map((m) => m.kind + '@' + Math.round(m.dist) + 'm'),
      hpAtBreak, fledForSimSec: +(G.time - t0).toFixed(1), wallMs: Date.now() - w0,
      nearestHunterGapAtEnd: chaser ? chaser.dist : null,
      closestHunterGapDuring: minGap === 999 ? null : minGap,
      brokeAwaySimSec, combatClearedSimSec, regenStartSimSec, hpEnd: Math.round(s.player.hp),
      hpGainAfterFlagClear: hpAtFlagClear === null ? null : Math.round(s.player.hp) - hpAtFlagClear,
      survived: !s.combat.dead, stillBeingHunted: !!chaser,
      firstSamples: samples.slice(0, 6), lastSamples: samples.slice(-6),
    };
  }, [FLEE_WALL_MS]);
  console.log(JSON.stringify(out, null, 1));
  console.log('load: ' + require('fs').readFileSync('/proc/loadavg', 'utf8').trim());
  console.log('console errors: ' + JSON.stringify(errs.slice(0, 4)));
  await ctx.close();
})().catch((e) => { console.log('PROBE ERROR ' + e.message); process.exitCode = 1; })
  .finally(async () => { try { if (__browser) await __browser.close(); } catch (e) {} });
