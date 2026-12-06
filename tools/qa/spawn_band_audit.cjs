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
  // ── quest-interactable overlap (lore-lane add-on): does a mob standing in an interactable's pixels
  // steal it from the player? The claim to test is not "a mob is nearby" but the USER OUTCOME, so this
  // parks the player at a legal spot beside the crate, points the real mouse at the crate's projected
  // pixel, reads the shipped #tooltip, and then presses E and asks whether the crate was harvested.
  // Distance alone would let a mob 1.5 m away look like a blocker when it is not, and hide one that is.
  // Premise 4 on this section, and the one that matters: the crates are QUEST-GATED BY DESIGN.
  // Loot.harvestCrate refuses unless quests.counterActive('loot:millys_harvest') (src/combat/Loot.ts:132-138),
  // so on a fresh Level-1 page E refuses every crate and the honest verdict is "not testable", not "defect".
  // So: level the test character to the quest's own minLevel through the debug seam (disclosed: this probe
  // is measuring an interactable, not pacing), accept the quest, and only call an E failure a defect when
  // the gate is genuinely open.
  const gate = await page.evaluate(async () => {
    const D = window.__WOW_DEBUG__, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 12 && D.state().player.level < 5; i++) {
      D.gm.grantXp(D.state().player.xpNext + 1);
      await sleep(250);
    }
    const accepted = D.gm.accept('millys_harvest');
    await sleep(400);
    const q = (D.state().quests || []).find((x) => x.internal === 'millys_harvest');
    return { level: D.state().player.level, accepted, status: q ? q.status : null };
  });
  console.log(`\nquest-interactable gate: level ${gate.level}, Milly's Harvest accept -> ${gate.accepted} (status ${gate.status})`
    + `\n  Loot.harvestCrate refuses outside the quest BY DESIGN, so E is only judged when status is active.`);
  // AT REST, before anything in this section moves the player: the placement truth. Every "nearest mob"
  // number printed after this point is contaminated by design -- parking the player beside a crate makes
  // a sight-aggro thug CHASE to where the player is standing, which is how a probe can manufacture the
  // very overlap it set out to find.
  const atRest = await page.evaluate(() => {
    const s = window.__WOW_DEBUG__.state();
    return (s.crates || []).filter((c) => !c.taken).map((c) => {
      const ms = s.mobs.filter((m) => m.alive).map((m) => ({ id: m.id, d: +Math.hypot(m.x - c.x, m.z - c.z).toFixed(2) })).sort((a, b) => a.d - b.d);
      return { id: c.id, x: c.x, z: c.z, nearest: ms[0] || null };
    });
  });
  console.log(`\nquest interactables AT REST (nothing has moved the player yet) -- placement truth:`);
  for (const c of atRest) console.log(`  ${c.id} at ${c.x},${c.z}: nearest mob ${c.nearest ? c.nearest.id + ' ' + c.nearest.d + ' m' : 'none'}`
    + `${c.nearest && c.nearest.d < 2.5 ? '  << SPAWNED IN THE APRON' : ''}`);
  const crates = atRest.filter((c) => !c.taken).slice(0, 4).map((c) => ({ id: c.id, x: c.x, z: c.z }));
  let stolen = 0, blocked = 0;
  console.log(`\nquest interactables: who wins the hover raycast, and does E still harvest?`);
  for (const c of crates) {
    const park = await page.evaluate(([cx, cz]) => {
      const w = window.__game.world, D = window.__WOW_DEBUG__;
      // E-harvest is distance-based: Combat.interactNearest asks nearestCrate(x, z, 3.4). The first version
      // of this parked at the diagonal offsets below ([3,3] = 4.24 m) and dutifully reported "E did not
      // harvest" four times out of four -- a measurement of the probe's own arithmetic, not of the game.
      // Parking INSIDE the shipped 3.4 m is what makes the E column mean anything.
      for (const d of [[2, 2], [-2, 2], [2, -2], [-2, -2], [3, 0], [-3, 0], [0, 3], [0, -3]]) {
        if (w.isWalkable(cx + d[0], cz + d[1]) && !w.inRiver(cx + d[0], cz + d[1])) { D.teleport(cx + d[0], cz + d[1]); return [cx + d[0], cz + d[1]]; }
      }
      return null;
    }, [c.x, c.z]);
    if (!park) { console.log(`  ${c.id} at ${c.x},${c.z}: no walkable parking spot within 4 m -- cannot test`); continue; }
    await page.waitForTimeout(800);
    const sp = await page.evaluate(([x, z]) => window.__WOW_DEBUG__.screenPos(x, 0.9, z), [c.x, c.z]);
    if (!sp || !sp.inFront) { console.log(`  ${c.id}: not on screen from that spot -- skipped, not a pass`); continue; }
    await page.mouse.move(sp.x, sp.y);
    await page.waitForTimeout(650);
    const tip = await page.evaluate(() => {
      const t = document.getElementById('tooltip');
      return t && !t.classList.contains('hidden') ? (t.textContent || '').replace(/\s+/g, ' ').slice(0, 56) : null;
    });
    const near = await page.evaluate(([cx, cz]) => window.__WOW_DEBUG__.state().mobs
      .filter((m) => m.alive).map((m) => ({ id: m.id, d: +Math.hypot(m.x - cx, m.z - cz).toFixed(2) }))
      .sort((a, b) => a.d - b.d).slice(0, 2), [c.x, c.z]);
    // E is polled by the same input layer the 11k finding is about, so hold it a frame -- a 20 ms tap
    // can be lost and would be read as "the crate is blocked" when it is only a lost keystroke.
    // Hold E by the MEASURED frame gap, not by a number I like. The first version held 300 ms and
    // reported "E did not harvest" on every crate -- which was 11k all over again, self-inflicted: the
    // game polls keys once a frame, the gap here runs 250-900 ms under load, so 300 ms is a coin flip.
    // Third premise check on this one section, and the one I should not have needed twice: does the
    // teleport actually put the player where I asked? Report the real distance to the crate and only call
    // E a failure when it was inside the shipped 3.4 m interact range. (Premise 1 was parking at 4.24 m,
    // premise 2 was a 300 ms hold; both were measurements of the probe.)
    const where = await page.evaluate(([cx, cz]) => {
      const p = window.__WOW_DEBUG__.state().player;
      return { x: p.x ?? p.pos?.x ?? null, z: p.z ?? p.pos?.z ?? null, d: p.x != null ? +Math.hypot(p.x - cx, p.z - cz).toFixed(2) : null };
    }, [c.x, c.z]);
    const gap = await page.evaluate(() => new Promise((res) => {
      const ds = []; let last = performance.now(), n = 0;
      const step = (t) => { ds.push(t - last); last = t; if (++n < 20) requestAnimationFrame(step); else { ds.sort((a, b) => a - b); res(+ds[Math.floor(ds.length / 2)].toFixed(1)); } };
      requestAnimationFrame((t) => { last = t; requestAnimationFrame(step); });
    }));
    const holdMs = Math.min(1200, Math.max(500, Math.round(gap * 2 + 150)));
    await page.keyboard.down('KeyE'); await page.waitForTimeout(holdMs); await page.keyboard.up('KeyE');
    await page.waitForTimeout(900);
    const taken = await page.evaluate((id) => { const q = window.__WOW_DEBUG__.state().crates.find((x) => x.id === id); return q ? q.taken : null; }, c.id);
    const isMob = !!tip && /Defias|Wolf|Kobold|Thug|Garrick|Padfoot|Bandit/i.test(tip);
    if (isMob) stolen++;
    if (taken === false && where.d !== null && where.d <= 3.4 && gate.status === 'active') blocked++;
    console.log(`  ${c.id} at ${c.x},${c.z}: tooltip "${tip}"  nearest ${JSON.stringify(near)}  parked real pos ${JSON.stringify(where)}  E(${holdMs}ms hold, gap ${gap}ms) harvested: ${taken}`
      + `${isMob ? '  << TOOLTIP STOLEN BY A MOB' : ''}${(taken === false && where.d !== null && where.d <= 3.4 && gate.status === 'active') ? '  << E FAILED with the gate open (real defect)' : taken === false ? '  (gate closed or out of range -- by design, not a defect)' : ''}`);
  }
  console.log(`mob-winning tooltips: ${stolen} of ${crates.length} tested   E-failures: ${blocked} of ${crates.length}`);

  console.log('\nfull: ' + JSON.stringify({ bandCount: r.bandCount, npcs: r.npcs }));
})().catch((e) => { console.log('PROBE ERROR ' + e.message); process.exitCode = 1; }).finally(async () => { try { if (__browser) await __browser.close(); } catch (e) {} });
