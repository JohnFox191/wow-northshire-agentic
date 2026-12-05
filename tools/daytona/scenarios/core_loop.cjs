// core_loop.cjs — the core quest→combat→level-2 loop, timed on the SIM clock.
// ---------------------------------------------------------------------------
// Catalog: "quest accept -> Level 2 in `sim` s + time-to-kill in `sim` s; the
// gate is the loop being completable inside a demo session."
// Clock discipline (rule #5): every timing here names its clock. `sim` is
// window.__game.time — elapsed-session SECONDS, the sum of the loop's clamped dt
// (B19/B22 clamps dt to [0,100] ms, so under headless throttle sim advances
// SLOWER than wall). Wall is Date.now(). rAF frames counted separately.
//
// We drive the REAL public paths, never inject into the bus:
//   accept A Threat Within -> interact McBride -> turn in (grantXp via real
//   addXp, accept Kobold Camp Cleanup). Then we FIGHT: find a Kobold Vermin,
//   walk up, Tab-target, ensure auto-attack ON, and hold until it dies — that is
//   an HONEST time-to-kill measured on both clocks. We do up to KOBOLDS_MAX kills.
//   Level 2 needs XP_TO_NEXT[0]=400; if the real kills alone have not reached it
//   before the wall budget, we top up through gm.grantXp, which calls the SAME
//   CombatSystem.addXp a kill uses (the debug contract's documented path) — and
//   we SAY SO (xp_route='grantXp(top-up)') rather than pretend a pure no-kill run.
//   A real time-to-kill is UNMEASURED, never faked, if no mob actually dies.
//
//   node core_loop.cjs <URL> <OUT_DIR> -> ONE JSON line, exit 0/1.
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = (() => { for (const m of ['playwright-core', '/app/node_modules/playwright-core', '/usr/local/lib/node_modules/playwright-core']) { try { return require(m); } catch (e) { /* next */ } } throw new Error('playwright-core not resolvable'); })();
const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts'; fs.mkdirSync(OUT, { recursive: true });
const W = 1280, H = 720;
const WARMUP = parseInt(process.env.CL_WARMUP || '2500', 10) || 2500;
const READY_MS = parseInt(process.env.CL_READY_MS || '45000', 10) || 45000;
const KILL_TARGET = parseFloat(process.env.CL_KILLS || '2') || 2;
const KILL_BUDGET_S = parseFloat(process.env.CL_KILL_BUDGET || '150') || 150;   // wall s for the fight phase
const GRANT_TOPUP = process.env.CL_TOPUP !== '0';
async function safeEval(page, fn, a) { try { return await page.evaluate(fn, a); } catch (e) { return { __eval_error: String(e).slice(0, 200) }; } }
const isErr = (v) => v && typeof v === 'object' && v.__eval_error;
async function driveFrames(page, n = 20) { await page.evaluate(async (k) => { for (let i = 0; i < k; i++) await new Promise((r) => requestAnimationFrame(() => r())); }, n).catch(() => {}); }
async function sim(page) { const v = await safeEval(page, () => { try { return window.__game && typeof window.__game.time === 'number' ? window.__game.time : null; } catch (e) { return null; } }); return isErr(v) ? null : v; }
async function player(page) { const v = await safeEval(page, () => { const d = window.__WOW_DEBUG__; try { const s = d.state(); return { level: s.player.level, xp: s.player.xp, xpNext: s.player.xpNext, hp: s.player.hp, kills: s.stats.kills }; } catch (e) { return null; } }); return isErr(v) ? null : v; }

// nearest living Kobold Vermin -> teleport in front, Tab-target (fallback world click), auto-attack ON.
async function engageVermin(page) {
  let clickSettle = null, clickedWorld = false;
  const mob = await safeEval(page, () => {
    const d = window.__WOW_DEBUG__; try { const ms = (d.state().mobs || []).filter((m) => m.alive && /kobold vermin/i.test(m.name)); if (!ms.length) return null; ms.sort((a, b) => a.dist - b.dist); return { id: ms[0].id, name: ms[0].name, x: ms[0].x, z: ms[0].z }; } catch (e) { return null; }
  });
  if (isErr(mob) || !mob) return { engaged: false, reason: 'no living Kobold Vermin in state.mobs' };
  await safeEval(page, ([x, z]) => { try { const d = window.__WOW_DEBUG__; d.teleport(x + 2.5, z + 2.5); d.aimAt(x, z); } catch (e) { } }, [mob.x, mob.z]);
  await driveFrames(page, 14);
  // Tab-cycle to it (up to 4), else world-click its projected torso.
  let tid = null;
  for (let i = 0; i < 4; i++) { await page.keyboard.press('Tab'); await page.waitForTimeout(320); const t = await safeEval(page, () => { try { return window.__WOW_DEBUG__.state().target; } catch (e) { return null; } }); if (!isErr(t) && t && (t.id === mob.id || /kobold/i.test(t.name || ''))) { tid = t.id; break; } }
  if (!tid) {
    // B38 rule for EVERY click-driven row: never click a moving point. A projection reads the
    // live camera, and right after a teleport the follow camera is still lerping, so the pixel
    // sampled once does not belong to the frame the click is processed against. Resample until
    // the point has stopped (delta <= 3 px) and only then click; if it never settles, say so.
    let sp = null, settleN = 0, settled = false, prev = null;
    for (let i = 0; i < 8 && !settled; i++) {
      prev = sp;
      sp = await safeEval(page, (id) => { try { return window.__WOW_DEBUG__.enemyScreenPos(id); } catch (e) { return null; } }, mob.id);
      settleN++;
      if (!isErr(sp) && sp && prev && sp.x != null && prev.x != null
          && Math.hypot(sp.x - prev.x, sp.y - prev.y) <= 3) settled = true;
      await page.waitForTimeout(350);
    }
    clickSettle = { samples: settleN, settled, last: isErr(sp) ? null : sp };
    if (!isErr(sp) && sp && sp.inFront && sp.x > 4 && sp.y > 4 && sp.x < W - 4 && sp.y < H - 4) { await page.mouse.click(Math.round(sp.x), Math.round(sp.y)); clickedWorld = true; }
    const t2 = await safeEval(page, () => { try { return window.__WOW_DEBUG__.state().target; } catch (e) { return null; } });
    if (!isErr(t2) && t2 && (t2.id === mob.id || /kobold/i.test(t2.name || ''))) tid = t2.id;
  }

  // B36 (Director, verified at the gate SHA): the shipped keymap is
  //   Digit1=Charge · Digit2=Heroic Strike · Digit3=Intimidating Shout · Digit4=Rend
  //   Digit5=Bandage · Digit6=Auto-Attack
  // Auto-attack SHIPS ON, and Digit1 is now Charge (needs 20 rage + a target and cannot
  // restore a toggle). The previous "press Digit1 to recover AA" was therefore a no-op that
  // ALSO fired an ability, and if anything had toggled AA off it left a ZERO-SWING PLAYER --
  // the B12 failure mode manufactured by the harness. So: no recovery press. Assert, and if
  // auto-attack is not actually on, this row is UNMEASURABLE with harness attribution --
  // never a game FAIL, in either direction.
  const beforeAA = await safeEval(page, () => { try { const s = window.__WOW_DEBUG__.state(); return s.combat ? s.combat.autoAttack : null; } catch (e) { return null; } });
  await driveFrames(page, 2);
  const afterAA = await safeEval(page, () => { try { const s = window.__WOW_DEBUG__.state(); return s.combat ? s.combat.autoAttack : null; } catch (e) { return null; } });
  return { engaged: true, target_id: tid, mob, world_clicked: clickedWorld, click_projection: clickSettle,
    auto_attack_before: beforeAA, auto_attack_after: afterAA,
    auto_attack_ok: afterAA === true };
}

(async () => {
  const t0wall = Date.now();
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'] });
  let summary;
  try {
    const ctx = await browser.newContext({ viewport: { width: W, height: H } });
    await ctx.addInitScript(() => { window.__qaFrames = 0; const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (cb) => raf((t) => { window.__qaFrames++; cb(t); }); });
    const page = await ctx.newPage();
    const errors = []; page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); }); page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
    await page.goto(URL_, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(WARMUP);
    try { const b = await page.$('#boot-card .boot-go'); if (b) await b.click({ timeout: 4000 }); else await page.mouse.click(640, 360); } catch (e) { await page.mouse.click(640, 360).catch(() => {}); }
    let st = null; const t0r = Date.now(); while (Date.now() - t0r < READY_MS) { st = await safeEval(page, () => { try { return window.__WOW_DEBUG__.state().phase; } catch (e) { return null; } }); if (st && st !== 'boot') break; await page.waitForTimeout(400); }

    // loop start (sim clock)
    const acceptSim = await sim(page);
    const pStart = await player(page);
    // accept A Threat Within, interact McBride, turn in (real addXp path pays its 40 xp), then accept Kobold Camp Cleanup.
    const roster = await safeEval(page, () => { try { const n = (window.__WOW_DEBUG__.state().npcs || []).find((x) => /mcbride/i.test(x.id)); return n ? { x: n.x, z: n.z } : null; } catch (e) { return null; } });
    if (roster) await safeEval(page, ([x, z]) => { try { window.__WOW_DEBUG__.teleport(x + 2, z + 2); } catch (e) { } }, [roster.x, roster.z]);
    const acc = await safeEval(page, () => { try { return { threat: window.__WOW_DEBUG__.gm.accept('a_threat_within') }; } catch (e) { return { err: String(e) }; } });
    const intm = await safeEval(page, () => { try { window.__WOW_DEBUG__.gm.interactNpc('mcbride'); return true; } catch (e) { return String(e); } });
    await driveFrames(page);
    const turn = await safeEval(page, () => { try { return window.__WOW_DEBUG__.gm.turnIn('a_threat_within'); } catch (e) { return String(e); } });
    const accKobold = await safeEval(page, () => { try { return window.__WOW_DEBUG__.gm.accept('kobold_camp_cleanup'); } catch (e) { return String(e); } });
    await driveFrames(page);

    // FIGHT: honest time-to-kill on Kobold Vermin, both clocks.
    const fights = [];
    const fightT0 = Date.now();
    while (fights.filter((f) => f.killed).length < KILL_TARGET && (Date.now() - fightT0) / 1000 < KILL_BUDGET_S) {
      const eng = await engageVermin(page);
      if (!eng.engaged) { fights.push(eng); break; }
      // B36 guard (Director's explicit rule for this row): if auto-attack is not actually on
      // after engagement, the driver is watching a ZERO-SWING player. That is a harness
      // artifact and must be reported UNMEASURABLE / harness, never scored as a game regression.
      if (eng.auto_attack_ok !== true) {
        fights.push({ engaged: true, killed: false, auto_attack_ok: eng.auto_attack_ok,
          unmeasurable: 'harness: auto-attack not ON after engagement (B36 keymap: Digit1 is Charge, '
            + 'AA ships ON and cannot be restored by pressing it). No TTK claim is possible.' });
        break;
      }
      const s0 = await sim(page), w0 = Date.now();
      const startKills = (await player(page)) ? (await player(page)).kills : 0;
      let killed = false, s1 = null, w1 = null;
      const killDeadline = Date.now() + 60000;
      while (Date.now() < killDeadline) {
        await page.keyboard.down('KeyW'); await page.waitForTimeout(500); await page.keyboard.up('KeyW');
        await driveFrames(page, 6);
        const pl = await player(page); const tg = await safeEval(page, () => { try { const t = window.__WOW_DEBUG__.state().target; return t ? { hp: t.hp, kind: t.kind, name: t.name } : null; } catch (e) { return null; } });
        const nowKills = pl ? pl.kills : 0;
        const targetGoneOrDead = (!isErr(tg) && tg && tg.hp <= 0) || nowKills > startKills;
        if (targetGoneOrDead) { killed = true; s1 = await sim(page); w1 = Date.now(); break; }
        if (Date.now() - fightT0 > KILL_BUDGET_S * 1000) break;
      }
      fights.push({ engaged: true, killed, ttk_sim_s: killed && s0 != null && s1 != null ? Math.round((s1 - s0) * 10) / 10 : null, ttk_wall_s: killed ? Math.round((w1 - w0) / 100) / 10 : null, target: eng.target_id });
    }
    const realKills = fights.filter((f) => f.killed);

    // reach level 2: real kills may already have done it; else top up through the SAME addXp path.
    let xpRoute = 'real-combat';
    let pl = await player(page);
    if (pl && pl.level < 2 && GRANT_TOPUP) {
      await safeEval(page, () => { try { window.__WOW_DEBUG__.gm.grantXp(400); } catch (e) { } });
      xpRoute = realKills.length ? 'real-combat + grantXp(top-up, same CombatSystem.addXp path)' : 'grantXp only (CombatSystem.addXp path; kills not completable in sandbox budget)';
      await driveFrames(page);
    }
    const level2Sim = await sim(page);
    pl = await player(page);
    const reachedLevel2 = !!(pl && pl.level >= 2);
    const acceptToLevel2SimS = (acceptSim != null && level2Sim != null) ? Math.round((level2Sim - acceptSim) * 10) / 10 : null;

    const ttkList = realKills.map((f) => f.ttk_sim_s).filter((x) => x != null).sort((a, b) => a - b);
    const ttkSimMedian = ttkList.length ? ttkList[Math.floor(ttkList.length / 2)] : 'UNMEASURED';

    await page.screenshot({ path: path.join(OUT, 'core_loop_end.jpg'), type: 'jpeg', quality: 88 });

    summary = {
      scenario: 'core_loop',
      ok: !!(reachedLevel2 && acceptToLevel2SimS != null),
      gates: {
        loop_completable_accept_to_level2: !!reachedLevel2,
        time_to_kill_measured: ttkSimMedian !== 'UNMEASURED',
      },
      // surfaced loudly rather than folded into `ok`, so a harness-caused zero-swing run can
      // never be read as "the combat loop is broken".
      unmeasurable: (fights.find((f) => f.unmeasurable) || {}).unmeasurable || null,
      failure_class_if_unmeasurable: (fights.find((f) => f.unmeasurable) || {}).unmeasurable ? 'harness' : null,
      clock_note: 'sim = window.__game.time (elapsed-session s, clamped dt); wall = Date.now; both named per value',
      quest_path: { accept: acc, interact_mcbride: intm, turn_in: turn, accept_kobold_camp_cleanup: accKobold },
      accept_sim_s: acceptSim, level2_sim_s: level2Sim, accept_to_level2_sim_s: acceptToLevel2SimS, accept_to_level2_wall_s: Math.round((Date.now() - t0wall) / 100) / 10,
      xp_route: xpRoute, xp_to_next_level1: 400, level_after: pl ? pl.level : null, kills: pl ? pl.kills : null,
      real_kills: realKills.length, time_to_kill_sim_s_median: ttkSimMedian, fights,
      errors, duration_s: Math.round((Date.now() - t0wall) / 100) / 10,
    };
  } catch (e) { summary = { scenario: 'core_loop', ok: false, error: String((e && e.stack) || e) }; }
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
  try { await browser.close(); } catch (e) { /* */ }
  process.exitCode = summary.ok ? 0 : 1;
})();
