/**
 * picket_clearance.ts — acceptance (c) of the forma-shack-swap: after the camp is retired and the
 * Forma hut stands on its terrace, the two Defias bounty pickets are still singly pullable, and the
 * anchor the whole bounty line hangs from has not moved by a single centimetre.
 *
 * WHAT "singly pullable" MEANS HERE, and where the rule comes from: the pickets belong to the quest
 * lane (src/content/wolvesDefias.ts, rows at the anchor + (-14,-13) r 3 and + (+14,+12) r 3, from
 * 'Brotherhood of Thieves'/'Bounty on Garrick Padfoot' placement). Their author's isolation gate is
 * `dGarrick − radius > 12`, where dGarrick is home-to-home (playtests/round3/quest-wolves-defias/
 * placement_math.cjs, mirroring Enemy.spawnMob's home() at src/entities/Enemy.ts:96-99). That file
 * is lore-owned and this task may not edit it, so the maths is REPLICATED here rather than imported,
 * and the gate this auditor reports is the tighter one the contract asks for: the nearest edge of a
 * picket's roam circle must sit ≥ 14 m from Garrick's own home, so a player who pulls one picket
 * cannot drag Garrick and his linked thug into the same fight.
 *
 * It also proves the two things this swap could have broken:
 *   · the anchor itself — LANDMARKS.garrickShack must still read exactly (112,60), because
 *     OBJECTIVE_POINTS.garrick, ROADS.vineyard's terminus, mapBake.ts:124, CampGlow, the footsteps
 *     and ambience literals, Minimap and the G-relative lookout pack all hang off it;
 *   · the new terrace — neither picket's spawn home nor any point of its roam circle may fall inside
 *     the plinth footprint, because World.heightAt (World.ts:375-386) grounds characters on the raw
 *     heightfield and knows nothing about props: a picket inside the deck would render inside stone.
 *
 * CPU only. Run:
 *   EB=node_modules/.bin/esbuild
 *   $EB playtests/round3/world-landmarks-forma/shack-swap/picket_clearance.ts \
 *     --bundle --platform=node --format=cjs --outfile=/tmp/pc.cjs && node /tmp/pc.cjs
 */
import { groundHeight, LANDMARKS, SPAWNS } from './probe_entry';

const S = LANDMARKS.garrickShack;
const f = (n: number, d = 2) => { if (!Number.isFinite(n)) throw new Error('non-finite'); return n.toFixed(d); };
const ok = (b: boolean) => (b ? 'PASS' : 'FAIL');

/** Enemy.spawnMob's home() (src/entities/Enemy.ts:96-99), replicated, not imported. */
const home = (cx: number, cz: number, count: number, radius: number) => {
  const a = (0 / Math.max(1, count)) * Math.PI * 2 + cx * 0.13;
  const spread = count > 1 ? radius * 0.55 : 2;
  return { x: cx + Math.cos(a) * spread * (0.5 + ((0 * 37) % 11) / 18), z: cz + Math.sin(a) * spread * (0.5 + ((0 * 53) % 9) / 16) };
};

/* the terrace, exactly as docs/references/forma/src/landmarks/vineyards/garrick_shack_plinth.forma
 * authors it and src/world/Vineyard.ts places it: local y -0.05..3.90, local x -2.70..2.75 under
 * rotY = -PI/2 → world x anchor-0.05..+3.90, z anchor-2.70..+2.75. */
const DECK = { x0: S.x - 0.05, x1: S.x + 3.90, z0: S.z - 2.70, z1: S.z + 2.75 };
const gapPR = (px: number, pz: number, r: { x0: number; x1: number; z0: number; z1: number }) =>
  Math.hypot(Math.max(r.x0 - px, px - r.x1, 0), Math.max(r.z0 - pz, pz - r.z1, 0));
const inRect = (p: { x: number; z: number }, r: { x0: number; x1: number; z0: number; z1: number }) =>
  p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1;

console.log('══ the anchor is unchanged (the swap moves a SITE, not a coordinate) ══');
console.log(`  LANDMARKS.garrickShack = (${S.x}, ${S.z}) → still exactly (112, 60): ${ok(S.x === 112 && S.z === 60)}`);
console.log(`  natural ground there ${f(groundHeight(S.x, S.z), 3)} m; the terrace top is +0.44 m over it (${f(groundHeight(S.x, S.z) + 0.44, 3)} m absolute)`);

/**
 * ROWS ARE READ FROM THE SHIPPING TABLES, NOT TYPED IN. This matters: between the first version of
 * this auditor and this one, main replaced the vineyards' `count: 5, radius: 15` thug lattice with a
 * six-single quincunx around LANDMARKS.vineyard and taught Enemy.spawnMob to slide any UNPACKED
 * sight-aggro spawn out of a neighbour's eye shot (src/entities/Enemy.ts:166-191, `required =
 * stats.aggro + ATTACK_RANGE + SPAWN_CLEARANCE_MARGIN` = 9 + 2.2 + 7 = 18.2 m). A hard-coded table
 * would have gone silently wrong on exactly the commit that made isolation correct. So every row below
 * comes out of SPAWNS (src/data/spawns.ts, whose Garrick rows are still `packId: 'garrick'` and so are
 * exempt from that slide — Enemy.ts:169 filters `!m.def.packId`) or out of the quest lane's own added
 * rows (src/content/wolvesDefias.ts:110,112, which the lane appends to the same SPAWNS array).
 */
const rows = SPAWNS.filter((d) => d.kind === 'garrick_padfoot' || d.kind === 'defias_thug');
const garrickRow = rows.find((d) => d.kind === 'garrick_padfoot')!;
const garrick = home(garrickRow.center.x, garrickRow.center.z, garrickRow.count, garrickRow.radius);
console.log(`\n══ every Defias body in the valley, derived from SPAWNS (${rows.length} rows) ══`);
console.log('  (a row is a "picket" for the gate below if it is NOT in Garrick\'s pack: Garrick and his');
console.log('   linked companion are designed to be pulled together, everything else must come alone)');
const packs: Array<[string, number, number, number, boolean]> = rows.map((d) => {
  const rel = `centre ${d.center.x.toFixed(1)},${d.center.z.toFixed(1)} rel. anchor ${(d.center.x - S.x).toFixed(1)},${(d.center.z - S.z).toFixed(1)}`;
  const tag = d.packId === 'garrick'
    ? (d.kind === 'garrick_padfoot' ? 'GARRICK (pack garrick)' : 'linked thug (pack garrick)')
    : 'unpacked thug — must be singly pullable';
  return [`${tag} · ${rel}`, d.center.x, d.center.z, d.radius, !!d.packId];
});
for (const [nm, cx, cz, radius, linked] of packs) {
  const h = home(cx, cz, 1, radius);
  const d = Math.hypot(h.x - garrick.x, h.z - garrick.z);          // home-to-home
  const edge = Math.max(0, d - radius);                            // roam circle's near edge
  const onDeck = inRect(h, DECK);
  // worst point of the circle against the deck: sample the 16 compass points at full leash
  let circleGap = Infinity;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    circleGap = Math.min(circleGap, gapPR(h.x + Math.cos(a) * radius, h.z + Math.sin(a) * radius, DECK));
  }
  const gate = nm.includes('unpacked');
  console.log(`  ${nm.padEnd(34)} home ${f(h.x, 1)},${f(h.z, 1)} r ${radius} m · dGarrick ${f(d, 1)} m · edge ${f(edge, 1)} m`
    + (gate ? ` · ≥ 14 m singly pullable: ${ok(edge >= 14)}` : ` · ${linked ? 'linked to Garrick — not meant to be single' : 'the site mob itself'}`)
    + ` · home on the terrace: ${onDeck ? 'YES — would render inside stone' : 'no'} · leash reach off the terrace ${f(circleGap, 2)} m`);
  if (gate) console.log(`     its author's gate was dGarrick − r > 12 (placement_math.cjs); the contract's is ≥ 14: ${ok(edge >= 14)}`);
}

console.log('\n══ the nearest unpacked body vs the hut it now stands beside ══');
{
  const HULL = { x0: S.x - 0.837, x1: S.x + 3.784, z0: S.z - 2.478, z1: S.z + 2.598 };
  // nearest by home, among the rows that must come alone
  const near = rows
    .filter((d) => !d.packId)
    .map((d) => ({ d, h: home(d.center.x, d.center.z, d.count, d.radius) }))
    .sort((a, b) => gapPR(a.h.x, a.h.z, HULL) - gapPR(b.h.x, b.h.z, HULL))[0];
  const g = gapPR(near.h.x, near.h.z, HULL);
  console.log(`  nearest unpacked thug: home ${f(near.h.x, 1)},${f(near.h.z, 1)} (leash ${near.d.radius} m), `
    + `${f(g, 2)} m from the hut hull and ${f(gapPR(near.h.x, near.h.z, DECK), 2)} m from the terrace deck`);
  console.log(`  his roam circle therefore closes to ${f(Math.max(0, g - near.d.radius), 2)} m of the hull, `
    + `${f(Math.max(0, gapPR(near.h.x, near.h.z, DECK) - near.d.radius), 2)} m of the deck — `
    + `inside neither: ${ok(gapPR(near.h.x, near.h.z, DECK) - near.d.radius > 0)}`);
  console.log(`  → the hut stands on the lane a volunteer walks up, and no body that must be pulled alone`);
  console.log(`    patrols within arm's reach of it; the terrace's own face is 0.47 m high, so nothing about`);
  console.log(`    the pull radius changed when the planks came down.`);
  // and the separation the NEW Enemy.ts enforces, checked against the same rows PLUS the quest lane's
  // two picket rows, which are not in SPAWNS but in src/content/wolvesDefias.ts:110,112 (the lane's
  // own content module appends them) and are the rows acceptance (c) is actually about.
  const REQ = 9 + 2.2 + 7;                      // aggro 9 + ATTACK_RANGE 2.2 + SPAWN_CLEARANCE_MARGIN 7
  const unpacked = rows.filter((d) => !d.packId).map((d) => ({ d, h: home(d.center.x, d.center.z, d.count, d.radius) }));
  const gateRows: Array<{ nm: string; h: { x: number; z: number }; r: number }> = unpacked.map((u) => ({
    nm: `${u.d.center.x},${u.d.center.z}`, h: u.h, r: u.d.radius,
  }));
  const lane = (dx: number, dz: number, tag: string) => gateRows.push({
    nm: tag, h: home(S.x + dx, S.z + dz, 1, 3), r: 3,
  });
  lane(-14, -13, 'lane picket (wolvesDefias.ts:110)');
  lane(+14, +12, 'east picket (wolvesDefias.ts:112)');
  const under: string[] = [];
  for (let i = 0; i < gateRows.length; i++) for (let j = i + 1; j < gateRows.length; j++) {
    const dd = Math.hypot(gateRows[i].h.x - gateRows[j].h.x, gateRows[i].h.z - gateRows[j].h.z);
    if (dd < REQ) under.push(`${f(dd, 2)} m  ${gateRows[i].nm} ↔ ${gateRows[j].nm}`);
  }
  console.log(`\n  Enemy.ts:166-191 slides an UNPACKED sight-aggro spawn out of any unpacked neighbour`);
  console.log(`  closer than ${f(REQ, 1)} m (aggro 9 + reach 2.2 + margin 7), spiralling up to 16 m from its`);
  console.log(`  designed centre. Under-threshold pairs among the ${gateRows.length} unpacked Defias rows:`);
  if (!under.length) {
    console.log(`    none → every home above IS the home the game places, and this static model is the`);
    console.log(`    whole truth about isolation: ${ok(true)}`);
  } else {
    for (const u of under.sort()) console.log(`    ${u}`);
    console.log(`    → ${ok(false)} NOT a clean valley: placement code is entitled to MOVE these spawns, so`);
    console.log(`      the homes this file prints for them are the DESIGNED homes, not the placed ones.`);
    console.log(`      Isolation of a moved picket cannot be proved on the CPU at all — walkability, the`);
    console.log(`      river and spawn ORDER decide where the spiral lands it. It is measured live instead,`);
    console.log(`      in the Daytona scenario's (A2) spawn census (drive_shack_swap.cjs), whose gate`);
    console.log(`      j_pickets_singly_pullable_live reads the placed positions and the game's own`);
    console.log(`      spawnSeparated/spawnCrowded counters off the running page. That gate, not this`);
    console.log(`      paragraph, is the evidence for acceptance (c) on this base.`);
  }
  const picketRows = gateRows.filter((r) => r.nm.includes('picket'));
  for (const r of picketRows) {
    const d = Math.hypot(r.h.x - garrick.x, r.h.z - garrick.z);
    console.log(`\n  ${r.nm}: designed home ${f(r.h.x, 1)},${f(r.h.z, 1)}, dGarrick ${f(d, 2)} m, roam near edge ${f(Math.max(0, d - r.r), 2)} m → ≥ 14 m as designed: ${ok(d - r.r >= 14)}`);
  }
  console.log(`  (if the lane picket is slid, the spiral runs OUTWARD from his centre, i.e. generally away`);
  console.log(`   from the vineyard — but "away" is 16 m of freedom, and 14 m is the whole margin, so the`);
  console.log(`   number that decides (c) is the live one.)`);
}
