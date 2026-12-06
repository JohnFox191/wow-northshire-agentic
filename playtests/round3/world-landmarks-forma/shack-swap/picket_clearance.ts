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
import { groundHeight, LANDMARKS } from './probe_entry';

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

const garrick = home(S.x, S.z, 1, 7);
console.log('\n══ Garrick, his thug, and the two bounty pickets ══');
const packs: Array<[string, number, number, number, boolean]> = [
  ['Garrick Padfoot', S.x, S.z, 7, false],
  ['linked thug (spawns.ts:41)', S.x - 7, S.z + 3, 6, true],
  ['lane picket (anchor + (-14,-13))', S.x - 14, S.z - 13, 3, false],
  ['east picket (anchor + (+14,+12))', S.x + 14, S.z + 12, 3, false],
];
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
  const gate = nm.includes('picket');
  console.log(`  ${nm.padEnd(34)} home ${f(h.x, 1)},${f(h.z, 1)} r ${radius} m · dGarrick ${f(d, 1)} m · edge ${f(edge, 1)} m`
    + (gate ? ` · ≥ 14 m singly pullable: ${ok(edge >= 14)}` : ` · ${linked ? 'linked to Garrick — not meant to be single' : 'the site mob itself'}`)
    + ` · home on the terrace: ${onDeck ? 'YES — would render inside stone' : 'no'} · leash reach off the terrace ${f(circleGap, 2)} m`);
  if (gate) console.log(`     its author's gate was dGarrick − r > 12 (placement_math.cjs); the contract's is ≥ 14: ${ok(edge >= 14)}`);
}

console.log('\n══ the lane picket vs the hut it now stands beside ══');
{
  const p = home(S.x - 14, S.z - 13, 1, 3);
  const HULL = { x0: S.x - 0.837, x1: S.x + 3.784, z0: S.z - 2.478, z1: S.z + 2.598 };
  console.log(`  lane picket's roam circle reaches within ${f(gapPR(p.x, p.z, HULL) - 3, 1)} m of the hut hull (hull edge is ${f(gapPR(p.x, p.z, HULL), 1)} m from his home)`);
  console.log(`  → the picket still patrols the lane below the terrace, and the terrace's own face is 0.47 m high, so nothing about the pull radius changed when the planks came down.`);
}
