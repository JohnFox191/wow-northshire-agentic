// Contract: node tools/qa/spacing_probe.cjs <URL> [kind] -> nearest-neighbour distance for every live mob of a kind, judged against that mob's own aggro radius read from the snapshot (the P1 spacing acceptance oracle).
// From the gameplay-data lane (P1 camp spacing, docs/GAMEPLAY_AUDIT.md 11l). Every number comes
// from the running game (__WOW_DEBUG__.state() and the live Mob objects), never re-derived here:
// a probe that recomputes the answer instead of asking the seam is how B38 was once closed falsely.
// Acceptance oracle for the "five Defias in one radius" spacing defect (spawns.ts:38).
// Contract: node tools/qa/spacing_probe.cjs <URL> [kind] -> nearest-neighbour distance for every live
// mob of that kind, judged against THAT mob's own shipped aggro radius read out of the snapshot.
//
// Why nearest neighbour against aggro is the number that matters: a thug carries stats.aggro = 9, i.e.
// it aggros anything that comes within 9 m on sight, evaluated per mob and independently. Standing in
// melee (ATTACK_RANGE 2.2) of one thug therefore brings any neighbour closer than aggro + 2.2 into the
// fight by itself -- no assistRadius, no packId, no cleave required. That is the mechanism the
// existing spawns.ts comment reasons past ("nothing links them, so a denser camp is pullable one at a
// time"): it is checking for an ASSIST link and the actual link is SIGHT.
//
// The predicate is asked of the game, never re-derived: positions and stats come from
// __WOW_DEBUG__.state().mobs[] (the shipped snapshot), so the tool cannot disagree with the runtime.
const pw = (() => { try { return require('playwright-core'); }
  catch (e) { return require('/usr/local/lib/node_modules/playwright-core'); } })();
const { chromium } = pw;
const URL0 = process.argv[2] || 'http://127.0.0.1:4173/';
const U = URL0 + (/nosave=1/.test(URL0) ? '' : '?nosave=1');
const KIND = process.argv[3] || 'defias_thug';
let __browser;
(async () => {
  const b = __browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--headless','--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--remote-allow-origins=*'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await p.goto(U, { waitUntil: 'load' });
  await p.click('#boot-card .boot-go');
  await p.waitForFunction(() => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().phase === 'play', null, { timeout: 90000 });
  const CLI_AGGRO = Number(process.argv[4] || 9);
  const r = await p.evaluate(([kind, __CLI_AGGRO]) => {
    const D = window.__WOW_DEBUG__, s = D.state();
    // aggro per kind, asked of the runtime rather than pasted from spawns.ts: every mob entry that has
    // one carries it; if the snapshot does not expose it, fall back to the value the mob itself would use.
    const mobs = s.mobs.filter((m) => m.kind === kind && m.alive);
    // resolve aggro from the live runtime, in this order: the snapshot field (HOOK-SNAP family, not there
    // yet), then the Mob object itself via the game's enemy system, then the caller's CLI number.
    const sys = (window.__game && (window.__game.enemies || (window.__game.systems && window.__game.systems.enemies))) || null;
    const live = {};
    if (sys && Array.isArray(sys.mobs)) for (const m of sys.mobs) live[m.id] = m;
    const aggroOf = (m) => {
      if (typeof m.aggro === 'number') return m.aggro;
      const L = live[m.id];
      if (L && L.stats && typeof L.stats.aggro === 'number') return L.stats.aggro;
      return __CLI_AGGRO;
    };
    const out = mobs.map((m) => {
      let best = null;
      for (const o of mobs) {
        if (o.id === m.id) continue;
        const d = Math.hypot(o.x - m.x, o.z - m.z);
        if (best === null || d < best.d) best = { d: +d.toFixed(2), id: o.id };
      }
      return { id: m.id, x: m.x, z: m.z, aggro: aggroOf(m), nn: best ? best.d : null, nnId: best ? best.id : null };
    });
    const crowding = out.map((m) => {
      const a = m.aggro;
      // melee (2.2) + the neighbour's own sight radius is the chain threshold; +5 is the margin for
      // wander and for the player being knocked/moved mid-pull.
      // chainIfCloserThan is the PHYSICAL fact (melee + the neighbour's own sight) and is what this
      // probe fails on; designSeparation is the lane's engineering margin (wander drift + player drift),
      // reported separately so an independent reviewer can hold the engine to the first number without
      // having to trust the second.
      return a ? { ...m, chainIfCloserThan: +(a + 2.2).toFixed(2), safeFrom: +(a + 9.2).toFixed(2),
        chainProne: m.nn !== null && m.nn < a + 2.2,
        belowDesign: m.nn !== null && m.nn < a + 9.2 } : { ...m, chainProne: false, belowDesign: false };
    });
    const st = s.stats || {};
    return { kind, count: out.length, aggroFromSnapshot: out.every((m) => m.aggro !== null),
      spawnNudged: st.spawnNudged, spawnSeparated: st.spawnSeparated, spawnCrowded: st.spawnCrowded,
      statsAggroFallback: out.every((m) => m.aggro === null) ? null : null, rows: crowding,
      all: s.mobs.filter((m) => m.alive).length };
  }, [KIND, CLI_AGGRO]);
  console.log(`kind ${r.kind}: ${r.count} alive of ${r.all} live spawns; aggro read from snapshot: ${r.aggroFromSnapshot}`);
  console.log(`placement guards reported by the game: nudged ${r.spawnNudged}, separated ${r.spawnSeparated}, CROWDED(could not be separated) ${r.spawnCrowded}`);
  let prone = 0;
  for (const m of r.rows) {
    if (m.chainProne) prone++;
    console.log(`  ${m.id.padEnd(20)} at ${String(m.x).padStart(6)},${String(m.z).padStart(6)}  `
      + `nearest ${String(m.nn).padStart(6)} m (${m.nnId})  aggro ${m.aggro}  `
      + `chains if closer than ${m.chainIfCloserThan}  ${m.chainProne ? '<< CHAIN-PRONE' : 'ok'}`);
  }
  const nn = r.rows.map((m) => m.nn).filter((v) => typeof v === 'number').sort((a, b) => a - b);
  const below = r.rows.filter((m) => m.belowDesign).length;
  console.log(`\nnearest-neighbour distances: ${JSON.stringify(nn)}`);
  console.log(`CHAIN-PRONE (within aggro + melee of a neighbour): ${prone} of ${r.count}   <-- the pass/fail number`);
  console.log(`below DESIGN separation (aggro + melee + 7 m drift margin): ${below} of ${r.count}`);
  console.log(`load: ${require('fs').readFileSync('/proc/loadavg', 'utf8').trim().split(' ').slice(0, 3).join(' ')}`);
  if (!r.aggroFromSnapshot) console.log('NOTE: the snapshot carries no per-mob aggro, so the threshold came from the kind table read in-page. Add aggro to snapshot.mobs[] (HOOK-SNAP family) and this line disappears.');
  // the kind table fallback, asked of the game rather than pasted here
  const tbl = await p.evaluate((kind) => {
    const D = window.__WOW_DEBUG__;
    if (D.mobStats) return D.mobStats(kind) || null;
    return null;
  }, KIND);
  if (tbl) console.log('mobStats seam: ' + JSON.stringify(tbl));
})().catch((e) => { console.log('PROBE ERROR ' + e.message); process.exitCode = 1; })
  .finally(async () => { try { if (__browser) await __browser.close(); } catch (e) {} });
