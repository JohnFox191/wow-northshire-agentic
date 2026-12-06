// Contract: node tools/qa/presence_probe.cjs <URL> [kind] -> how many mobs join a fight when the player merely STANDS at melee of one, with a leash-break walk-off between targets so test 2 cannot inherit test 1's aggro.
// From the gameplay-data lane (P1 camp spacing, docs/GAMEPLAY_AUDIT.md 11l). Every number comes
// from the running game (__WOW_DEBUG__.state() and the live Mob objects), never re-derived here:
// a probe that recomputes the answer instead of asking the seam is how B38 was once closed falsely.
// Presence oracle for camp spacing: how many mobs join a fight when the player stands at MELEE of one?
// Contract: node tools/qa/presence_probe.cjs <URL> [kind] [standoff m] -> per-target engagement report.
//
// Why this instead of chain_probe's attack-a-single-mob pull: chain_probe needs Tab to acquire, and Tab is
// camera-cone gated, so at the vineyard it returned acquired:false and its "no neighbour engaged" verdict
// would have been vacuous -- an instrument that never fought is not allowed to conclude. For a kind with
// stats.aggro > 0 the question does not need a swing at all: aggro-on-sight is evaluated per mob against
// the PLAYER's position, so simply standing at ATTACK_RANGE of one thug is the whole stimulus, and what
// comes back is exactly what a player who "pulled one" is standing in the middle of.
//
// Between targets the player is teleported further than the kind's leash (stats.leash, read from the
// runtime) because aggro clears only on leash-break or death (docs/GAMEPLAY_AUDIT.md 11i) -- without the
// walk-off, test 2 would inherit test 1's aggro and every number after the first would be a lie.
// Disclosed tooling: if a stand kills the player, gm.setHp restores them so the sweep can finish;
// this instrument reports WHO ENGAGED, and no survivability claim is made from it.
const pw = (() => { try { return require('playwright-core'); }
  catch (e) { return require('/usr/local/lib/node_modules/playwright-core'); } })();
const { chromium } = pw;
const URL0 = process.argv[2] || 'http://127.0.0.1:4173/';
const U = URL0 + (/nosave=1/.test(URL0) ? '' : '?nosave=1');
const KIND = process.argv[3] || 'defias_thug';
let __browser;
(async () => {
  const ping = await fetch(URL0).then((r) => r.status).catch(() => 0);
  if (ping !== 200) { console.log(`ABORT: ${URL0} returned ${ping} - server is not up`); process.exit(2); }
  const b = __browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--headless','--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--remote-allow-origins=*'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await p.goto(U, { waitUntil: 'load' });
  await p.click('#boot-card .boot-go');
  await p.waitForFunction(() => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().phase === 'play', null, { timeout: 120000 });
  const out = await p.evaluate(async ([kind]) => {
    const S = () => window.__WOW_DEBUG__.state();
    const D = () => window.__WOW_DEBUG__;
    const sleep = (ms) => new Promise((r2) => setTimeout(r2, ms));
    const live = () => S().mobs.filter((m) => m.alive && m.kind === kind);
    // the kind's own numbers, from the live Mob objects rather than pasted from the data file
    const sys = window.__game.enemies || (window.__game.systems && window.__game.systems.enemies);
    const one = sys && sys.mobs && sys.mobs.find((m) => m.kind === kind);
    const stats = one ? one.stats : null;
    const out = { kind, stats: stats ? { aggro: stats.aggro, leash: stats.leash, level: stats.level, hp: stats.hp, dmg: stats.dmg } : null, tests: [] };
    if (!stats) { out.why = 'no live mob of that kind'; return out; }
    for (const t of live()) {
      const before = live().map((m) => `${m.id}:${m.state}`).join(' ');
      const dmgBefore = S().stats.damageTaken;
      // stand at melee: 2.2 m is ATTACK_RANGE, so this is where a player has to be to swing at all
      D().teleport(t.x + 2.0, t.z + 1.5);
      await sleep(3000);
      const s = S();
      const engaged = s.mobs.filter((m) => m.alive && m.kind === kind && (m.state === 'chase' || m.state === 'attack'));
      const mine = engaged.find((m) => m.id === t.id);
      const dmg = s.stats.damageTaken - dmgBefore;
      out.tests.push({ target: t.id, at: [t.x, t.z], engagedTotal: engaged.length,
        engagedIds: engaged.map((m) => `${m.id}(${m.state}:${m.hp})`),
        targetItselfEngaged: !!mine, playerHp: s.player.hp, playerHpMax: s.player.hpMax,
        damageTakenDuringTest: dmg, playerDead: s.player.dead, statesBefore: before });
      // walk the aggro off: aggro clears on leash-break (stats.leash) or death only
      D().teleport(t.x + (stats.leash + 25), t.z + (stats.leash + 25));
      for (let i = 0; i < 60 && live().some((m) => m.state !== 'idle' && m.state !== 'wander'); i++) await sleep(500);
      if (S().player.dead) { D().gm && D().gm.setHp && D().gm.setHp(S().player.hpMax); }
    }
    out.playerHpEnd = S().player.hp; out.damageTakenTotal = S().stats.damageTaken;
    return out;
  }, [KIND]);
  console.log(`kind ${out.kind}: aggro ${out.stats && out.stats.aggro} m, leash ${out.stats && out.stats.leash} m, level ${out.stats && out.stats.level}`);
  let chainTests = 0, worst = 0;
  for (const t of out.tests) {
    if (t.engagedTotal >= 2) chainTests++;
    worst = Math.max(worst, t.engagedTotal);
    console.log(`  stand at ${t.target}: ${t.engagedTotal} engaged ${t.engagedTotal >= 2 ? '<< CHAIN' : ''}  `
      + `dmg taken ${t.damageTakenDuringTest}  player hp ${t.playerHp}/${t.playerHpMax}${t.playerDead ? ' DEAD' : ''}`);
    if (t.engagedTotal >= 2) console.log(`      ${t.engagedIds.join(', ')}`);
  }
  console.log(`\ntargets tested: ${out.tests.length}   a single stand pulls 2+ mobs in ${chainTests} of them   worst single stand: ${worst} mobs`);
  console.log(`player end hp ${out.playerHpEnd}, total damage taken ${out.damageTakenTotal}`);
  console.log(`load: ${require('fs').readFileSync('/proc/loadavg', 'utf8').trim().split(' ').slice(0, 3).join(' ')}`);
})().catch((e) => { console.log('PROBE ERROR ' + e.message); process.exitCode = 1; })
  .finally(async () => { try { if (__browser) await __browser.close(); } catch (e) {} });
