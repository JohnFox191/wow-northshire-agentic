// Contract: node tools/qa/spawn_band_audit.cjs <URL> [args] -> asks world.isWalkable about every NPC spawn + every live mob spawn (the solid-band guard).
// From the gameplay-data lane (H-10 / HOOK-SNAP / spawn-band work, docs/GAMEPLAY_AUDIT.md 11i-11j).
// Reads the game through window.__WOW_DEBUG__ and, for spatial questions, window.__game.world
// (the shipped predicates) -- these never re-derive geometry, because a probe that recomputes
// the answer instead of asking the seam is how B38 was once closed falsely.
/**
 * SPAWN-BAND AUDIT — every NPC spawn point, asked of the game's own walkability seam.
 *
 * Why: fix-camera-collision-ui made the terrace garden walls / south parapet / gate posts SOLID in
 * World.isWalkable (src/world/World.ts:368-382: fine `solidBands` test in front of the coarse 2 m nav grid,
 * because "the 2 m nav grid cannot express a 0.7 m wall"), and reported NPC trainee1 sitting in the nave-wall
 * nav cell — unwalkable on baseline too. Anything that made a band solid can strand an NPC whose spawn was
 * placed before the band existed, and an NPC inside an unwalkable cell is a quest that cannot be reached.
 *
 * Discipline: the probe asks `window.__game.world.isWalkable(x, z)` — the SAME predicate PlayerAvatar, Npc
 * and EnemySystem use (PlayerAvatar.ts:208-209, Npc.ts:140, Enemy.ts:295-302). It does NOT re-implement the
 * bands or the nav grid. This lane's standing rule: a test that recomputes the geometry instead of calling
 * the seam can pass while the game is broken, which is exactly how B38 was falsely closed once.
 *
 * For each NPC it reports: is its own point walkable; how many of 8 ring probes at 1.0/1.5/2.0 m are
 * walkable (an NPC can only be interacted with if the player can stand near it); the distance to the nearest
 * walkable ring point; and for a stranded NPC the smallest nudge (dx, dz, distance) that lands on solid
 * ground, so the data fix is a number rather than a guess.
 *
 * Usage: node spawn_band_audit.cjs <url>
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
(async () => {
  const ping = await fetch(RAW).then((r) => r.status).catch(() => 0);
  if (ping !== 200) { console.log(`ABORT: ${RAW} returned ${ping} - server is not up`); process.exit(2); }
  const browser = __browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--headless', '--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--remote-allow-origins=*'] });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await page.goto(URL0, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__WOW_DEBUG__ && window.__game && window.__game.world, null, { timeout: 90000 });
  const r = await page.evaluate(async () => {
    const S = () => window.__WOW_DEBUG__.state();
    const W = () => window.__game.world;
    const sleep = (ms) => new Promise((x) => setTimeout(x, ms));
    const wall = () => Date.now();
    document.querySelector('#boot-card .boot-go').click();
    let t = wall(); while (S().phase !== 'play' && wall() - t < 90000) await sleep(200);
    const out = { seam: 'window.__game.world.isWalkable', bandCount: (W().solidBands || []).length, npcs: [], mobs: { checked: 0, stranded: [] } };
    const walk = (x, z) => { try { return W().isWalkable(x, z) === true; } catch (e) { return null; } };
    // 8 directions x 3 radii; a player must be able to STAND somewhere near an NPC to talk to it
    const ring = (x, z) => {
      const hits = []; let open = 0;
      for (const rad of [1.0, 1.5, 2.0]) for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const ok = walk(x + Math.cos(a) * rad, z + Math.sin(a) * rad);
        if (ok) { open++; hits.push(rad.toFixed(1)); }
      }
      return { open, of: 24, nearestOpenRing: hits.length ? Math.min(...hits.map(Number)) : null };
    };
    // smallest nudge onto walkable ground, searched on a 0.5 m lattice out to 6 m
    const nudge = (x, z) => {
      let best = null;
      for (let dx = -6; dx <= 6; dx += 0.5) for (let dz = -6; dz <= 6; dz += 0.5) {
        if (!walk(x + dx, z + dz)) continue;
        const d = Math.hypot(dx, dz);
        if (!best || d < best.d) best = { d: +d.toFixed(2), dx, dz, x: +(x + dx).toFixed(2), z: +(z + dz).toFixed(2) };
      }
      return best;
    };
    for (const n of S().npcs) {
      const own = walk(n.x, n.z);
      const rg = ring(n.x, n.z);
      const rec = { id: n.id, name: n.name, x: n.x, z: n.z, spawnWalkable: own, ringOpen: rg.open, ringOf: rg.of, nearestStandable: rg.nearestOpenRing };
      if (!own) rec.fix = nudge(n.x, n.z);
      out.npcs.push(rec);
    }
    // mobs get the same question, cheaply: a spawn inside a solid band can never be reached or leashed
    for (const m of S().mobs) {
      if (!m.alive) continue;
      out.mobs.checked++;
      if (!walk(m.x, m.z)) out.mobs.stranded.push({ id: m.id, kind: m.kind, x: m.x, z: m.z });
    }
    out.mobs.stranded = out.mobs.stranded.slice(0, 12);
    return out;
  });
  const bad = r.npcs.filter((n) => !n.spawnWalkable);
  const tight = r.npcs.filter((n) => n.spawnWalkable && n.ringOpen <= 2);
  console.log(`seam: ${r.seam}  solidBands: ${r.bandCount}  npcs: ${r.npcs.length}  mobs checked: ${r.mobs.checked}`);
  console.log(`\nNPCs whose OWN spawn point is unwalkable: ${bad.length}`);
  for (const n of bad) console.log(`  ${n.id} (${n.name}) at ${n.x},${n.z}  ring open ${n.ringOpen}/${n.ringOf}  smallest nudge: ${JSON.stringify(n.fix)}`);
  console.log(`\nNPCs standing on walkable ground but with <=2 of 24 ring probes open (hard to reach): ${tight.length}`);
  for (const n of tight) console.log(`  ${n.id} (${n.name}) at ${n.x},${n.z} ring ${n.ringOpen}/24 nearestStandable ${n.nearestStandable}`);
  console.log(`\nmob spawns inside a solid band / off-nav: ${r.mobs.stranded.length} of ${r.mobs.checked}`);
  for (const m of r.mobs.stranded) console.log(`  ${m.id} (${m.kind}) at ${m.x},${m.z}`);
  console.log('\nfull: ' + JSON.stringify({ bandCount: r.bandCount, npcs: r.npcs }));
})().catch((e) => { console.log('PROBE ERROR ' + e.message); process.exitCode = 1; }).finally(async () => { try { if (__browser) await __browser.close(); } catch (e) {} });
