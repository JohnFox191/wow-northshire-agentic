// Contract: node tools/qa/chain_probe.cjs <URL> [args] -> attacks ONE vermin in the tightest camp and asks whether any untouched neighbour engages.
// From the gameplay-data lane (H-10 / HOOK-SNAP / spawn-band work, docs/GAMEPLAY_AUDIT.md 11i-11j).
// Reads the game through window.__WOW_DEBUG__ and, for spatial questions, window.__game.world
// (the shipped predicates) -- these never re-derive geometry, because a probe that recomputes
// the answer instead of asking the seam is how B38 was once closed falsely.
/**
 * CHAIN MECHANISM PROBE — one question, asked directly.
 *
 * Observed in l2_survivability runs: while fighting one Kobold Vermin, a second (sometimes 5) vermin stand
 * at 1-2 m in state 'attack' and the extra damage is what kills the player (dt 21/22/32 with 1 other, 44
 * with 2, 48 with 5 -> death at 7/8 kills).
 *
 * The shipped code says that should not happen:
 *   Enemy.ts:175  aggro-on-sight requires m.stats.aggro > 0; kobold_vermin has aggro: 0  (spawns.ts:78)
 *   Enemy.ts:336  the pack/touch chain requires a shared packId OR dist < stats.assistRadius; vermin have
 *                 assistRadius 0 and no packId, so neither term can fire
 *   the state machine only reaches 'chase'/'attack' from doChase/doAttack, and nothing sets those states for
 *                 an unaggroed mob except via aggro()
 * So an extra attacker must have been DAMAGED. Two readings, and they are different findings:
 *   (A) the extra vermin's hp is below its max (65, spawns.ts:77)  -> it took damage from me earlier, so the
 *       tail is my driver's own leftover aggro (my teleports stay inside its 45 m leash), not a game defect
 *   (B) the extra vermin's hp is EXACTLY 65 and it is in chase/attack -> a mob attacked me without ever being
 *       seen by aggro-on-sight or damaged. That is a genuine defect (GAME-CHAIN1) and the L2 camp is then
 *       over-tuned by construction, not by my positioning.
 *
 * Method: no quests, no grind. Teleport next to a live vermin, attack ONLY it (auto-attack + Heroic Strike by
 * ability id, no keycodes), and every 250 ms record every live vermin's (id, hp, state, dist). A neighbour
 * that enters chase/attack while still at hp 65 is reading (B); report both counts.
 *
 * Usage: node chain_probe.cjs <url>
 */
// Resolved with a fallback so the probe runs both where playwright-core is a local dependency (the fleet
// sandboxes) and where it is only installed globally (this dev host): the bare specifier matches the
// convention of tools/qa/probe_surface.cjs, the absolute path matches tools/gameplay_smoke.cjs.
const pw = (() => { try { return require('playwright-core'); }
  catch (e) { return require('/usr/local/lib/node_modules/playwright-core'); } })();
const { chromium } = pw;
let __browser;   // OPS hygiene: the browser is closed in a finally on EVERY path
const RAW = process.argv[2] || 'http://127.0.0.1:4173/';
const URL0 = RAW + (RAW.includes('?') ? '&' : '?') + 'nosave=1';
// The kind under test is an argument now (written for the kobold vermin; the same question had to be
// asked of the vineyard thugs): node tools/qa/chain_probe.cjs <URL> [kind]
const KIND_ARG = process.argv[3] || 'kobold_vermin';
// no hardcoded full hp any more: the snapshot carries maxHp per mob since HOOK-SNAP, which is exactly the
// coupling this instrument used to carry as `const VERMIN_FULL_HP = 65`.
const FULL_HP_FALLBACK = 65;
(async () => {
  // fail fast: never spend minutes discovering a dead server through an empty artifact
  const ping = await fetch(RAW).then((r) => r.status).catch(() => 0);
  if (ping !== 200) { console.log(`ABORT: ${RAW} returned ${ping} - server is not up`); process.exit(2); }
  const browser = __browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--headless', '--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--remote-allow-origins=*'] });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await page.goto(URL0, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__WOW_DEBUG__ && window.__game, null, { timeout: 90000 });
  const r = await page.evaluate(async ([__KIND, __FALLBACK]) => {
    const S = () => window.__WOW_DEBUG__.state();
    const sleep = (ms) => new Promise((x) => setTimeout(x, ms));
    const wall = () => Date.now();
    document.querySelector('#boot-card .boot-go').click();
    let t = wall(); while (S().phase !== 'play' && wall() - t < 90000) await sleep(200);
    // must be declared IN here: page.evaluate ships only the function source, so Node-scope constants
    // (my first attempt referenced VERMIN_FULL_HP from outside and threw ReferenceError)
    const KIND = __KIND;
    const fullHpOf = (m) => (m && m.maxHp ? m.maxHp : __FALLBACK);
    const out = { samples: 0, untouchedEngaged: [], damagedEngaged: [], targetKilled: false, log: [] };
    const clickSlot = (id) => { const el = document.querySelector(`#action-bars .slot[data-ability="${id}"]`); if (!el || el.classList.contains('disabled')) return false; el.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true })); return true; };
    const tab = () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Tab', key: 'Tab', bubbles: true }));
    // pick the live vermin with the most vermin neighbours within 6 m: the tightest cluster in the camp
    const vs = S().mobs.filter((m) => m.alive && m.kind === KIND);
    const score = (a) => vs.filter((b) => b !== a && Math.hypot(a.x - b.x, a.z - b.z) < 6).length;
    const ordered = vs.slice().sort((a, b) => score(b) - score(a));
    const cluster = ordered[0];
    if (!cluster) { out.why = 'no live ' + KIND; return out; }
    out.clusterNeighbours6m = score(cluster);
    out.kind = KIND;
    // the physical chain radius, read from the runtime: sight + melee. What a single pull can actually
    // drag in, and therefore what spacing has to beat.
    const chainR = (cluster.aggro || 0) + 2.2;
    out.chainRadius = +chainR.toFixed(2);
    out.clusterNeighboursChain = vs.filter((b) => b !== cluster && Math.hypot(cluster.x - b.x, cluster.z - b.z) < chainR).length;
    out.roster = vs.map((m) => ({ id: m.id, hp: m.hp, x: m.x, z: m.z })).slice(0, 14);
    out.hpValuesSeenAtRest = [...new Set(vs.map((m) => m.hp))];
    // Take whatever Tab actually acquires. Pinning a chosen id and refusing anything else is what made the
    // first two versions of this probe bail with acquired:false inside a 4-mob cluster (Tab returns the
    // NEAREST mob in the cone, which in a tight camp is not the one I picked) - and their "no neighbour
    // engaged" verdict was vacuous, because the probe never attacked anything. An instrument has to fight
    // before it is allowed to conclude.
    window.__WOW_DEBUG__.teleport(cluster.x + 2.0, cluster.z + 1.5);
    await sleep(500);
    window.__WOW_DEBUG__.aimAt(cluster.x, cluster.z);
    await sleep(500);
    let targetId = null;
    for (let tap = 0; tap < 5 && !targetId; tap++) {
      tab(); await sleep(320);
      const tg = S().target;
      // accept ANY target and record its kind: the three kind vocabularies in this codebase are not the same
      // string (snapshot mobs[].kind = 'kobold_vermin', Mob.stats.kind = 'kobold', and target.kind is a third
      // reading), so gating on a guessed literal just makes the instrument report "nothing acquired".
      if (tg) { targetId = tg.id; out.targetKind = tg.kind; }
    }
    out.acquired = !!targetId; out.acquiredTarget = targetId;
    if (!targetId) return out;
    out.untouchedAtStart = S().mobs.filter((m) => m.alive && m.kind === KIND && m.id !== targetId).map((m) => m.id + ':' + m.hp);
    const t0 = wall();
    let minHpSeenForOthers = {};
    while (wall() - t0 < 30000) {
      const s = S();
      if (s.player.dead) { out.playerDied = true; break; }
      if (s.player.hp / s.player.hpMax < 0.35 && s.combat.charges > 0) clickSlot('healing_aid');
      if (s.combat.autoAttack === false) clickSlot('auto_attack');
      clickSlot('heroic_strike');
      const others = s.mobs.filter((m) => m.alive && m.kind === KIND && m.id !== targetId && (m.state === 'chase' || m.state === 'attack'));
      for (const q of others) {
        if (minHpSeenForOthers[q.id] === undefined || q.hp < minHpSeenForOthers[q.id]) minHpSeenForOthers[q.id] = q.hp;
      }
      // an engaged neighbour still at full shipped HP has never been touched by anyone
      for (const q of others) {
        const rec = { id: q.id, hp: q.hp, state: q.state, dist: q.dist };
        if (q.hp >= fullHpOf(q)) { if (!out.untouchedEngaged.some((x) => x.id === q.id)) out.untouchedEngaged.push(rec); }
        else { if (!out.damagedEngaged.some((x) => x.id === q.id)) out.damagedEngaged.push(rec); }
      }
      const tgt = s.mobs.find((m) => m.id === targetId);
      if (!tgt || !tgt.alive) { out.targetKilled = true; out.targetKilledAtSample = out.samples; break; }
      if (out.samples % 8 === 0) out.log.push({ n: out.samples, php: s.player.hp, tgtHp: tgt.hp, engaged: others.map((q) => q.id + ':' + q.hp + ':' + q.state) });
      out.samples++;
      await sleep(250);
    }
    out.minHpSeenPerEngagedNeighbour = minHpSeenForOthers;
    out.playerHpEnd = S().player.hp; out.playerHpMax = S().player.hpMax;
    out.damageTakenTotal = S().stats.damageTaken;
    return out;
  }, [KIND_ARG, FULL_HP_FALLBACK]);
  console.log(JSON.stringify(r, null, 1));
  const v = r.untouchedEngaged && r.untouchedEngaged.length
    ? 'READING (B): a ' + (r.kind || 'mob') + ' at full shipped HP engaged -> GAME-CHAIN1 is real, the camp chains by construction'
    : (r.damagedEngaged && r.damagedEngaged.length
      ? 'READING (A): every engaged neighbour had already taken damage -> the tail is leftover aggro from my own earlier attacks, not a camp defect'
      : 'NO NEIGHBOUR ENGAGED in this sample -> the tail needs my own prior damage to appear; a clean single-mob pull is available');
  console.log('\n' + v);
})().catch((e) => { console.log('PROBE ERROR ' + e.message); process.exitCode = 1; }).finally(async () => { try { if (__browser) await __browser.close(); } catch (e) {} });
