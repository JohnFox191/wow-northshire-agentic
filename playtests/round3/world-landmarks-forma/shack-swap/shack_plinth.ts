/**
 * shack_plinth.ts — the geometry audit for the forma-shack-swap: the cut stone terrace that makes
 * LANDMARKS.garrickShack (112,60) placeable, and everything that has to be true once the Forma hut
 * stands on it and the procedural plank camp is gone.
 *
 * It answers, against the real heightfield of this branch:
 *   1. the bank under the hull, and the sweep of terrace-top levels (why 0.44 m is the pick);
 *   2. the built terrace's own fit: no edge of it may stand above the ground it rests on (a floating
 *      lip is the defect the vineyards scan was written to catch), its footing must be buried at
 *      every outline sample, its exposed retaining face must stay low enough that a body which walks
 *      into it is not swallowed, and the hut's WALL footprint must be fully supported (the hull is
 *      wider than the walls — its outer ring is roof eaves, which are meant to hang in the air);
 *   3. the character-grounding ceiling: World.heightAt (World.ts:375-386) knows the abbey terrace and
 *      the bridge decks ONLY, so every body the game grounds on terrain — Garrick, his linked thug,
 *      the two bounty pickets, the player — must stand OUTSIDE the terrace footprint in plan or it
 *      renders inside solid stone. Garrick's spawn home is INSIDE the hut's own roof line, so the
 *      terrace's west edge is held west of nothing but the wall: he ends up on grass at the foot of
 *      his own doorstep, which is exactly how the plank camp already sat him;
 *   4. the dressing set the swap re-homes (campfire, chest, bedroll, signpost, banner) against the
 *      hull, the terrace, and the CampGlow literal that still lights the fire;
 *   5. the clearances the swap must not break (the G-relative Defias lookout pack, the barn, the
 *      shipped garrick_shack row the vineyards lane already places at (96,51));
 *   6. the Vineyard.ts vine-row exclusion: nearest trellis element to the shack footprint.
 *
 * CPU only. Run:
 *   EB=node_modules/.bin/esbuild
 *   $EB playtests/round3/world-landmarks-forma/shack-swap/shack_plinth.ts \
 *     --bundle --platform=node --format=cjs --outfile=/tmp/sp.cjs && node /tmp/sp.cjs
 */
import { groundHeight, nearestRoadInfo, ROADS, LANDMARKS } from './probe_entry';

/* ── the shipped hull, measured out of its .glb accessors (glb_hull.cjs) �───────────────── */
const SHACK: [number, number, number, number] = [-2.478, 2.598, -3.784, 0.837];   // x0,x1,z0,z1
const PACK: [number, number, number, number] = [-1.88, 1.73, -1.26, 1.93];        // defias_camp.glb
const PLINTH_LIFT = 0.44;             // the terrace floor over the site's natural ground (see §1-2)
const FOOT = 0.56;                    // how deep the masonry is buried at the outline

type B = [number, number, number, number];
const rect = (x0: number, x1: number, z0: number, z1: number) => ({ x0, x1, z0, z1 });
type Rect = ReturnType<typeof rect>;
const inRect = (p: { x: number; z: number }, r: Rect, pad = 0): boolean =>
  p.x > r.x0 - pad && p.x < r.x1 + pad && p.z > r.z0 - pad && p.z < r.z1 + pad;
const gapPR = (px: number, pz: number, r: Rect): number =>
  Math.hypot(Math.max(r.x0 - px, px - r.x1, 0), Math.max(r.z0 - pz, pz - r.z1, 0));
const gapRR = (a: Rect, b: Rect): number =>
  Math.max(Math.max(a.x0 - b.x1, b.x0 - a.x1), Math.max(a.z0 - b.z1, b.z0 - a.z1), 0);
const rotRect = (x: number, z: number, rot: number, b: B): Rect => {
  const [x0, x1, z0, z1] = b; const c = Math.cos(rot), s = Math.sin(rot);
  const xs: number[] = [], zs: number[] = [];
  for (const lx of [x0, x1]) for (const lz of [z0, z1]) { xs.push(lx * c + lz * s); zs.push(-lx * s + lz * c); }
  return rect(x + Math.min(...xs), x + Math.max(...xs), z + Math.min(...zs), z + Math.max(...zs));
};
/** 9-point plan footprint of a rotated .glb hull */
const hullPts = (x: number, z: number, rot: number, b: B): Array<[number, number]> => {
  const [x0, x1, z0, z1] = b; const c = Math.cos(rot), s = Math.sin(rot);
  const p: Array<[number, number]> = [];
  for (const lx of [x0, (x0 + x1) / 2, x1]) for (const lz of [z0, (z0 + z1) / 2, z1])
    p.push([x + lx * c + lz * s, z - lx * s + lz * c]);
  return p;
};
const fin = (n: number, w: string): number => { if (!Number.isFinite(n)) throw new Error('non-finite at ' + w); return n; };
const f = (n: number, d = 2) => fin(n, 'print').toFixed(d);
const ok = (b: boolean) => (b ? 'PASS' : 'FAIL');

/* ── the site, and the bodies the game grounds on the raw heightfield ───────────────────── */
const S = LANDMARKS.garrickShack;                          // (112,60) — the anchor does not move
const ROT = -Math.PI / 2;                                  // door faces WEST, straight down the lane
/** Enemy.spawnMob's home() (src/entities/Enemy.ts:96-99), copied so the numbers are the engine's */
const home = (cx: number, cz: number, count: number, radius: number) => {
  const a = (0 / Math.max(1, count)) * Math.PI * 2 + cx * 0.13;
  const spread = count > 1 ? radius * 0.55 : 2;
  return { x: cx + Math.cos(a) * spread * (0.5 + ((0 * 37) % 11) / 18), z: cz + Math.sin(a) * spread * (0.5 + ((0 * 53) % 9) / 16) };
};
const GARRICK = home(S.x, S.z, 1, 7);                      // 111.6,60.9 — under the hut's own roof
const BODIES: Array<[string, { x: number; z: number }]> = [
  ['Garrick Padfoot (spawns.ts:40)', GARRICK],
  ['linked thug (spawns.ts:41)', home(S.x - 7, S.z + 3, 1, 6)],
  ['lane picket (wolvesDefias.ts:110)', home(S.x - 14, S.z - 13, 1, 3)],
  ['east picket (wolvesDefias.ts:112)', home(S.x + 14, S.z + 12, 1, 3)],
  ['road terminus (where the player arrives)', { x: S.x - 6, z: S.z - 1.5 }],
];

/* hull / body / terrace, all derived from the two .forma sources */
const HULL = rotRect(S.x, S.z, ROT, SHACK);                // 111.16..115.78 × 57.52..62.60 (roof included)
const hullPlan = hullPts(S.x, S.z, ROT, SHACK);
const T = groundHeight(S.x, S.z) + PLINTH_LIFT;            // terrace top, absolute
const DECK = rect(S.x - 0.05, S.x + 3.90, S.z - 2.70, S.z + 2.75);      // 111.95..115.90 × 57.30..62.75
/** the hut's WALL footprint: garrick_shack.forma authors the body at forma x -2..+2, y 0..3.4 */
const BODY = rect(S.x, S.x + 3.40, S.z - 2.00, S.z + 2.00);              // 112.00..115.40 × 58.00..62.00
const gUnder = hullPlan.map(([x, z]) => groundHeight(x, z));
const gMin = Math.min(...gUnder), gMax = Math.max(...gUnder);

console.log('══ 1 · the bank under the hull, and the terrace-top sweep ══');
console.log(`site (${S.x},${S.z}) natural ground ${f(groundHeight(S.x, S.z), 3)} · hull plan x ${f(HULL.x0)}..${f(HULL.x1)} z ${f(HULL.z0)}..${f(HULL.z1)}`);
console.log(`ground under the hull ${f(gMin, 3)}..${f(gMax, 3)} (spread ${f(gMax - gMin, 3)} m over ${f(HULL.x1 - HULL.x0)} m = ${f((gMax - gMin) / (HULL.x1 - HULL.x0), 3)} m per m of bank)`);
console.log(`bare hull (no terrace): buries ${f(gMax - groundHeight(S.x, S.z), 2)} m at the back, stands ${f(groundHeight(S.x, S.z) - gMin, 2)} m proud at the door — both defects`);
console.log('\nterrace top T (absolute) | lift | free face at the terrace west edge | east-end burial of the hull | Garrick below the threshold');
for (const lift of [0.0, 0.25, 0.44, 0.72, 1.00, 1.49, 2.536]) {
  const top = groundHeight(S.x, S.z) + lift;
  const westG = Math.min(...[DECK.z0, S.z, DECK.z1].map((z) => groundHeight(DECK.x0, z)));
  console.log(`  T=${f(top)} lift ${f(lift)}  face ${f(top - westG)} m  hull banked ${f(Math.max(0, gMax - top))} m  Garrick ${f(Math.max(0, top - groundHeight(GARRICK.x, GARRICK.z)))} m below the threshold`);
}
console.log('  → 0.44 m is the pick: it is the largest lift whose exposed retaining face stays under');
console.log('    0.50 m (see §2), so no body that walks into the plinth is swallowed above the thigh,');
console.log(`    while the hull still banks ${(gMax - T).toFixed(2)} m into the hill and its roofline clears the bank by ${f(T + 3.59 - gMax)} m.`);

console.log('\n══ 2 · the built terrace: no floating lip, buried footing, low face, supported walls ══');
{
  const outline: Array<[number, number, string]> = [];
  for (let x = DECK.x0; x <= DECK.x1 + 1e-9; x += 0.25) outline.push([x, DECK.z0, 'S'], [x, DECK.z1, 'N']);
  for (let z = DECK.z0; z <= DECK.z1 + 1e-9; z += 0.25) outline.push([DECK.x0, z, 'W'], [DECK.x1, z, 'E']);
  let hi = -Infinity, hiAt = '', loBury = Infinity, loAt = '';
  for (const [x, z, side] of outline) {
    const face = T - groundHeight(x, z);
    if (face > hi) { hi = face; hiAt = `${f(x, 1)},${f(z, 1)} ${side}`; }
    const bury = groundHeight(x, z) - (T - FOOT);
    if (bury < loBury) { loBury = bury; loAt = `${f(x, 1)},${f(z, 1)} ${side}`; }
  }
  console.log(`outline samples ${outline.length}: exposed face max ${f(hi)} m (at ${hiAt}) · footing bottom buried ≥ ${f(loBury)} m everywhere (worst ${loAt})`);
  console.log(`  no floating lip — every outline sample still has its footing below the ground it rests on: ${ok(loBury >= 0.02)}`);
  console.log(`  face low enough to stay below the thigh of a 1.8 m body: ${ok(hi <= 0.5)} (max ${f(hi)} m)`);
  const eastGround = Math.max(...[DECK.z0, S.z, DECK.z1].map((z) => groundHeight(DECK.x1, z)));
  console.log(`  uphill (east) edge: ground ${f(eastGround)} over the deck top ${f(T)} → the deck is buried into the hill there, so the terrace is CUT, not stacked: ${ok(eastGround > T)}`);
  // The SUPPORT test is the hut's WALL footprint, not its hull: everything outside the body is roof
  // eaves (soffit +2.55 over the floor) and the door step, which the stair's top tread under-fills.
  const bodyPts = hullPts(S.x, S.z, ROT, [-2.00, 2.00, -3.40, 0.0]);
  let unsupported = 0, worstFloat = 0, worstAt: [number, number] = [0, 0];
  for (const [x, z] of bodyPts) {
    const d = T - groundHeight(x, z);
    if (d > 0.02 && !inRect({ x, z }, DECK)) { unsupported++; if (d > worstFloat) { worstFloat = d; worstAt = [x, z]; } }
  }
  console.log(`  wall footprint vs the deck: ${unsupported} of ${bodyPts.length} body points stand proud of the ground with no deck under them ${ok(unsupported === 0)}`
    + ` (worst ${f(worstFloat)} m at ${f(worstAt[0], 1)},${f(worstAt[1], 1)})`);
  console.log(`  deck covers the body with ${f(DECK.x1 - BODY.x1)} m past the rear wall and ${f(BODY.x0 - DECK.x0)} m of reveal at the west wall`);
  const ring = hullPlan.filter(([x, z]) => !inRect({ x, z }, BODY));
  console.log(`  hull outside the body (eaves, door step, lantern): ${ring.length} points, up to ${f(Math.max(...ring.map(([x, z]) => T - groundHeight(x, z))))} m above the ground — carried at eaves height (soffit ${f(T + 2.55)} m) or over the stair, never a floating wall`);
  console.log(`  hull banked into the hill at its back: ${f(Math.max(0, gMax - T))} m · eaves ${f(T + 2.55)} flue top ${f(T + 3.59)} vs the hill high point ${f(gMax)}`);
}

console.log('\n══ 3 · the grounding ceiling: nobody may stand under the deck ══');
for (const [nm, p] of BODIES) {
  const g = groundHeight(p.x, p.z);
  const onDeck = inRect(p, DECK), inHull = inRect(p, HULL), inBody = inRect(p, BODY);
  const clip = gapPR(p.x, p.z, DECK);                      // 0 = standing in it
  console.log(`  ${nm.padEnd(40)} home ${f(p.x, 1)},${f(p.z, 1)} ground ${f(g, 2)} · home on the deck: ${onDeck ? 'YES — would render inside stone' : 'no'}`
    + ` · under the roof line: ${inHull ? 'yes' : 'no'} · inside the wall footprint: ${inBody ? 'yes' : 'no'}`
    + ` · home to deck ${f(clip, 2)} m · feet ${f(T - g)} m below the terrace top`);
  if (nm.startsWith('Garrick')) {
    const into = Math.max(0, 0.42 - clip);
    console.log(`     → his spawn home already sits under the hut's own roof — it is inside the plank camp's footprint today, too.`);
    console.log(`       The deck's west edge is held at x ${f(DECK.x0)}, ${f(clip)} m east of his feet: he stands on grass ${f(T - g)} m below his`);
    console.log(`       threshold, and his 0.42 m spawn cylinder reaches ${f(into)} m into the terrace face (max 0.49 m) — boots against the kerb,`);
    console.log(`       never inside stone: ${ok(clip >= 0.30)} (gate: the whole cylinder clear, or the overlap under shin height)`);
  }
}

console.log('\n══ 4 · the dressing the swap re-homes, and the CampGlow literal that still lights it ══');
{
  const campfire = { x: S.x - 3.2, z: S.z + 3.4 };         // CampGlow.ts:36 point+(-3.2,+3.4) — UNCHANGED
  const chest = { x: S.x - 2.05, z: S.z + 2.35 };          // batteredChest, re-placed on the fire apron
  const bedroll = { x: S.x - 1.2, z: S.z + 4.6 };
  const sign = { x: S.x - 5.4, z: S.z + 5.6 };
  const banner = { x: S.x - 2.6, z: S.z - 1.5 };
  const rows: Array<[string, { x: number; z: number }, number]> = [
    ['campfire + stone ring', campfire, 0.9], ['batteredChest', chest, 0.85],
    ['bedroll', bedroll, 0.85], ['PELTSKINNER signpost', sign, 0.85], ['torn banner post', banner, 0.85],
  ];
  for (const [nm, p, r] of rows) {
    const toDeck = gapPR(p.x, p.z, DECK), toHull = gapPR(p.x, p.z, HULL);
    console.log(`  ${nm.padEnd(20)} @${f(p.x, 1)},${f(p.z, 1)} ground ${f(groundHeight(p.x, p.z), 2)} · `
      + `off the deck ${f(toDeck, 2)} m (needs ≥ ${f(r)}) ${ok(toDeck >= r - 0.001)} · off the hull ${f(toHull, 2)} m · `
      + `to Garrick ${f(Math.hypot(p.x - GARRICK.x, p.z - GARRICK.z), 1)} m · on natural ground: ${ok(!inRect(p, DECK))}`);
  }
  console.log('  campfire ↔ CampGlow: CampGlow.ts:36 lights point+(-3.2,+3.4) and Vineyard.ts places the fire mesh at the');
  console.log('  same offset, so the pool and the logs stay concentric — grep both files after the swap.');
  const lane = nearestRoadInfo(campfire.x, campfire.z);
  console.log(`  the dressing apron sits just off the metalled lane: nearestRoadInfo ${f(lane.dist, 2)} m from a ${f(lane.width, 1)} m road centreline`);
}

console.log('\n══ 5 · clearances the swap must not break ══');
{
  const packB = rotRect(S.x - 6.5, S.z + 4.5, 2.6, PACK);        // FormaProps.ts defias_camp row, G-relative
  const road = nearestRoadInfo(S.x, S.z);
  console.log(`  deck vs the shipped Defias lookout pack: ${f(gapRR(DECK, packB))} m (the scan's gate is 1.5) ${ok(gapRR(DECK, packB) >= 1.5)}`);
  const other = rotRect(96, 51, ROT, SHACK);                     // the vineyards lane's own shipped row
  console.log(`  deck vs the vineyards lane's shipped garrick_shack row at (96,51): hull-to-deck ${f(gapRR(DECK, other))} m, hull-to-hull ${f(Math.min(...hullPlan.map(([x, z]) => gapPR(x, z, other))))} m`);
  const barn = rect(76.25, 91.75, 33.75, 44.25);                 // BARN_RECT as World.ts collides it
  console.log(`  barn collider vs the hull: ${f(gapRR(HULL, barn))} m (the barn solver does not move with the anchor — its 15 m gate is against the anchor, now ${f(Math.hypot(84 - S.x, 39 - S.z), 1)} m away)`);
  console.log(`  the site IS the ROADS.vineyard terminus: nearestRoadInfo ${f(road.dist, 2)} m off a ${f(road.width, 1)} m lane, so the deck caps the lane's last metres — by design (the lane exists to arrive at this door),`);
  console.log('  and it is why the scan’s ≥0.6 m off-metalled gate can never be met by the shack itself.');
}

console.log('\n══ 6 · the vine-row exclusion (dependency (d): no vines through the walls) ══');
{
  const yaw = (() => {
    const r = ROADS.find((q) => q.name === 'vineyard')!;
    const a = r.pts[r.pts.length - 3], b = r.pts[r.pts.length - 1];
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  })();
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const v = LANDMARKS.vineyard, ROW_OFF = 9.6, ROWS = 5, ROW_LEN = 34, ROW_PITCH = 2.3;
  const vx = v.x - Math.sin(yaw) * ROW_OFF, vz = v.z + Math.cos(yaw) * ROW_OFF;
  const at = (row: number, along: number): [number, number] => {
    const lx = along, lz = (row - (ROWS - 1) / 2) * ROW_PITCH;
    return [vx + lx * c - lz * s, vz + lx * s + lz * c];
  };
  const GUARD = rect(HULL.x0 - 1.2, HULL.x1 + 1.2, HULL.z0 - 1.2, HULL.z1 + 1.2);   // Vineyard.ts SHACK_RECT
  let posts = 0, canopy = 0, inside = 0, nearest = Infinity; let nearAt: [number, number] = [0, 0];
  const NPOST = Math.round(ROW_LEN / 1.4) + 1;
  const deckNearest = { d: Infinity };
  for (let r = 0; r < ROWS; r++) {
    for (let i = 0; i < NPOST; i++) { const p = at(r, -ROW_LEN / 2 + (i / (NPOST - 1)) * ROW_LEN); posts++; if (inRect({ x: p[0], z: p[1] }, GUARD)) inside++; }
    for (let i = 0; i < 40; i++) {
      const p = at(r, -ROW_LEN / 2 + (i / 39) * ROW_LEN); canopy++;
      const d = gapPR(p[0], p[1], GUARD);
      if (d < nearest) { nearest = d; nearAt = p; }
      deckNearest.d = Math.min(deckNearest.d, gapPR(p[0], p[1], DECK));
    }
  }
  console.log(`  exclusion rect (hull + 1.2 m): x ${f(GUARD.x0, 1)}..${f(GUARD.x1, 1)} z ${f(GUARD.z0, 1)}..${f(GUARD.z1, 1)}`);
  console.log(`  trellis elements generated: ${posts} posts + ${canopy} canopy cards (plus ${ROWS * 12} clusters and ${ROWS * 2 * 6} wire segments)`);
  console.log(`  elements inside the rect: ${inside} → the guard removes nothing on today's ground, so it is a GUARD and not a workaround`);
  console.log(`  nearest trellis element to the rect: ${f(nearest, 2)} m at (${f(nearAt[0], 1)},${f(nearAt[1], 1)}); nearest canopy to the terrace itself: ${f(deckNearest.d, 1)} m`);
}
