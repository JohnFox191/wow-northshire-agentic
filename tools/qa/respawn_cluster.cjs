// Contract: node tools/qa/respawn_cluster.cjs <URL> [waves] -> discriminates the two P1-FLAKE hypotheses on
// the running game: does a respawn wave re-cluster the vineyard Defias (hypothesis b, player-visible), and
// can a mob the player is dragging make a LIVE-position spacing claim go red while placement stays clean
// (hypothesis a, the row measuring the wrong object).
// From the gameplay-data lane (P1-FLAKE, docs/GAMEPLAY_AUDIT.md 11o). Every distance comes from
// __WOW_DEBUG__.state(); nothing is re-derived here, because a probe that recomputes the answer instead of
// asking the seam is how B38 was once closed falsely.
//
// Disclosed tooling: gm.killAll(kind) (Runtime.ts exposes it precisely so a respawn cycle can be sampled
// without 40 minutes of fighting) and D.teleport for travel. No HP, position, or RNG of the *game* is
// written by hand: kills go through the game's own death/respawn path.
let __browser = null;
let pw = null;
try { pw = require('playwright-core'); }
catch (e) { pw = require('/usr/local/lib/node_modules/playwright-core'); }
const { chromium } = pw;
const ARGS = ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'];
const RAW = process.argv[2] || 'http://127.0.0.1:4358/';
const URL0 = RAW + (RAW.includes('?') ? '&' : '?') + 'nosave=1';
const WAVES = Number(process.argv[3] || 3);
const KIND = 'defias_thug';
const NEED = 9 + 2.2; // the physical chain threshold: sight 9 m + ATTACK_RANGE 2.2 m (Enemy.ts:45)

(async () => {
  const browser = __browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ARGS });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 140)); });
  page.on('pageerror', (e) => errs.push('pageerror ' + String(e).slice(0, 140)));
  await page.goto(URL0, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__WOW_DEBUG__ && window.__game, null, { timeout: 90000 });

  // one in-page sampler, used by every step: the three distance families side by side, plus what the OLD
  // (pre-P1-FLAKE) predicate would have said about the same instant
  await page.evaluate(() => {
    window.__probe = {
      sample(kind, need) {
        const s = window.__WOW_DEBUG__.state();
        const ms = s.mobs.filter((m) => m.alive && m.kind === kind);
        const eng = (m) => m.state === 'chase' || m.state === 'attack' || m.aggroed;
        const nn = (key) => ms.map((m) => {
          let best = null;
          for (const o of ms) { if (o.id === m.id) continue;
            const d = Math.hypot((o[key + 'X'] ?? o.x) - (m[key + 'X'] ?? m.x), (o[key + 'Z'] ?? o.z) - (m[key + 'Z'] ?? m.z));
            if (!best || d < best.d) best = { d, id: o.id }; }
          return best ? { id: m.id, d: +best.d.toFixed(2), other: best.id, engaged: eng(m) } : null;
        }).filter(Boolean);
        const live = nn('');
        const home = nn('home');
        // the LIVE-unengaged term: neither mob may be engaged, which is the whole point of the fix
        const liveUneng = [];
        for (const m of ms) { if (eng(m)) continue;
          let best = null;
          for (const o of ms) { if (o.id === m.id || eng(o)) continue;
            const d = Math.hypot(o.x - m.x, o.z - m.z); if (!best || d < best.d) best = { d, id: o.id }; }
          if (best) liveUneng.push({ id: m.id, d: +best.d.toFixed(2), other: best.id }); }
        const st = s.stats || {};
        return {
          alive: ms.length,
          nnLive: live.map((r) => r.d).sort((a, b) => a - b),
          nnHome: home.map((r) => r.d).sort((a, b) => a - b),
          nnLiveUnengaged: liveUneng.map((r) => r.d).sort((a, b) => a - b),
          oldPredicateRed: live.some((r) => r.d < need),          // what the row USED to assert
          homePredicateRed: home.some((r) => r.d < need),
          liveUnengagedRed: liveUneng.some((r) => r.d < need),
          engaged: ms.filter(eng).map((m) => m.id + ':' + m.state),
          crowded: st.spawnCrowded, separated: st.spawnSeparated, nudged: st.spawnNudged,
        };
      },
    };
  });

  const fmt = (r) => `alive ${r.alive} | nnHome [${r.nnHome.slice(0, 3).join(', ')}] | nnLive [${r.nnLive.slice(0, 3).join(', ')}] | nnLiveUneng [${r.nnLiveUnengaged.slice(0, 3).join(', ')}] | OLD-row-red ${r.oldPredicateRed} | home-red ${r.homePredicateRed} | liveUneng-red ${r.liveUnengagedRed} | guards n${r.nudged}/s${r.separated}/c${r.crowded}`;

  const atRest = await page.evaluate(([k, n]) => window.__probe.sample(k, n), [KIND, NEED]);
  console.log('AT REST (boot placement)      : ' + fmt(atRest));

  // ── hypothesis (b): does a respawn wave re-cluster? kill all, wait the shipped cycle, re-measure ─────
  for (let w = 1; w <= WAVES; w++) {
    const killed = await page.evaluate((k) => {
      const D = window.__WOW_DEBUG__;
      // step well away first: killing at melee would leave the player inside the camp for the next sample
      const one = D.state().mobs.find((m) => m.alive && m.kind === k);
      if (one) D.teleport(one.homeX ?? one.x, (one.homeZ ?? one.z) + 60);
      return D.gm.killAll(k);
    }, KIND);
    console.log(`\nwave ${w}: gm.killAll('${KIND}') -> ${killed} killed; waiting the shipped cycle (respawn 30 s, corpse 25 s)`);
    await page.waitForTimeout(37000);
    const after = await page.evaluate(([k, n]) => window.__probe.sample(k, n), [KIND, NEED]);
    console.log(`wave ${w} at t+37 s           : ` + fmt(after));
    if (after.alive < atRest.alive) console.log(`  note: ${after.alive} of ${atRest.alive} alive at the sample -- a partial wave cannot create a new close pair, and the row is asked of whoever IS alive`);
  }

  // ── hypothesis (a): drag one thug next to a neighbour and ask both predicates about the same instant ─
  const drag = await page.evaluate(async ([k, need]) => {
    const D = window.__WOW_DEBUG__, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const s0 = D.state(), ms = s0.mobs.filter((m) => m.alive && m.kind === k);
    // pick the pair whose HOMES are closest: that is where a drag is most able to look like a violation
    let pair = null;
    for (const m of ms) for (const o of ms) {
      if (o.id === m.id) continue;
      const d = Math.hypot((o.homeX ?? o.x) - (m.homeX ?? m.x), (o.homeZ ?? o.z) - (m.homeZ ?? m.z));
      if (!pair || d < pair.d) pair = { a: m, b: o, d };
    }
    if (!pair) return { error: 'no two live mobs of that kind' };
    // stand in the open beside B, inside A's sight: A (aggro-on-sight, chase 4.6) walks toward the player,
    // and the player is standing next to B. This is ordinary play -- harvesting grapes, looting, walking a
    // leash -- not a contrivance: it is what the suite's own loot and quest rows do.
    D.teleport(pair.b.homeX ?? pair.b.x, (pair.b.homeZ ?? pair.b.z) + 6);
    await sleep(3500);
    const r = window.__probe.sample(k, need);
    const nowA = D.state().mobs.find((m) => m.id === pair.a.id);
    const distAB = nowA && nowA.alive ? +Math.hypot(nowA.x - (pair.b.homeX ?? pair.b.x), nowA.z - (pair.b.homeZ ?? pair.b.z)).toFixed(2) : null;
    // walk A's aggro off: the leash is 45 m (spawns.ts), so 70 m and a wait returns it home (documented
    // convention of this lane's probes: never let test 2 inherit test 1's aggro)
    D.teleport((pair.a.homeX ?? pair.a.x) - 70, pair.a.homeZ ?? pair.a.z);
    await sleep(12000);
    const settled = window.__probe.sample(k, need);
    return { pair: { a: pair.a.id, b: pair.b.id, homeDistance: +pair.d.toFixed(2) }, draggedTo: distAB, during: r, settled };
  }, [KIND, NEED]);

  if (drag.error) console.log('\nDRAG test: ' + drag.error);
  else {
    console.log(`\nDRAG: homes of ${drag.pair.a} and ${drag.pair.b} are ${drag.pair.homeDistance} m apart; the player stands beside ${drag.pair.b} and ${drag.pair.a} walks in (chase 4.6 m/s). Live A-to-B gap while dragged: ${drag.draggedTo} m`);
    console.log('  while the drag is in flight : ' + fmt(drag.during));
    console.log('  after the leash break + wait: ' + fmt(drag.settled));
    console.log(`\nVERDICT: the OLD live-position predicate reads RED on a correct chase (${drag.during.oldPredicateRed ? 'reproduced' : 'NOT reproduced -- report that honestly'}) while the placement/home claim stays clean (${drag.during.homePredicateRed ? 'HOME ALSO RED, so the claim is real, not the row' : 'clean'}).`);
  }
  console.log('\nload: ' + require('fs').readFileSync('/proc/loadavg', 'utf8').trim());
  console.log('console errors: ' + JSON.stringify(errs.slice(0, 4)));
  await ctx.close();
})().catch((e) => { console.log('PROBE ERROR ' + e.message); process.exitCode = 1; })
  .finally(async () => { try { if (__browser) await __browser.close(); } catch (e) {} });
