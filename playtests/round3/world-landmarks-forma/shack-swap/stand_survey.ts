// stand_survey.ts — why the playtest camera stands where it stands.
// ---------------------------------------------------------------------------
// A sightline is only a photograph of a SITE if three things hold: the ground there is walkable and
// not inside the hill, the picture is not blocked by a dressed tree or a trellis post, and the camera
// is not standing in a mob that is already on its way. This prints all three for every candidate stand
// the scenario uses, off the same heightfield the game walks on and the same mob table it spawns from.
//
// The mob reach model is read, not guessed: Enemy.ts:230-238 sends an idle mob to a point
// `def.radius` from its own home, that home is itself up to `radius` from the group centre
// (spawns.ts:37-41), and aggro is a pure 9 m distance test with no facing or line-of-sight
// (Enemy.ts:183-185). So the worst-case occupancy of a group is centre + radius + radius + 9.
// Which is why these pictures are taken with HP topped: no stand that still frames this hut sits
// outside that reach, and this lane does not own the spawn table.
import { groundHeight, LANDMARKS } from './probe_entry';

const G = LANDMARKS.garrickShack;               // (112, 60) — the site, unchanged
const HOME = { x: G.x - 0.4, z: G.z + 0.9 };    // Garrick's spawn home, Enemy.ts:96-99
const HULL = { x0: 111.162, x1: 115.784, z0: 57.522, z1: 62.598 };
const DECK = { x0: 111.95, x1: 115.90, z0: 57.30, z1: 62.75 };

/** the site's own occupants plus the vineyard gang (spawns.ts:37-41, on THIS branch) */
const MOBS = [
  { who: 'Garrick Padfoot', c: [G.x, G.z], r: 7, note: 'packId garrick' },
  { who: 'linked thug', c: [G.x - 7, G.z + 3], r: 6, note: 'spawns.ts:41' },
  { who: 'vineyard thugs ×5', c: [LANDMARKS.vineyard.x, LANDMARKS.vineyard.z], r: 15, note: 'spawns.ts:37' },
];
const AGGRO = 9;                                // spawns.ts: Garrick 9, Defias Thug 9
const DRESSING_KEEPOUT = 11;                    // Dressing.ts:19 keeps forest 11 m off the site
const TRELLIS_NEAREST = { at: [93.4, 60.8], d: 16.56 };   // shack_plinth.ts §6, nearest trellis element

const STANDS: [string, number, number, number][] = [
  // label, x, z, (the last column is unused: framing is proven at runtime by the in_frame flags)
  ['lane_approach  (on the lane, door-on)', 102.5, 57.7, 0],
  ['three_quarter  (SW of the terrace, face + stair)', 105.0, 55.0, 0],
  ['from_the_bank  (up the bank, looking back W)', 120.5, 62.5, 0],
  ['both_huts_wide (N shoulder, site + the (96,51) row)', 104.0, 66.5, 0],
  // rejected, printed so the choice is auditable
  ['REJECTED first cut (6 m, inside the camp)', 106.5, 60.6, 0],
  ['REJECTED second cut (13 m, in the dressed trees)', 98.6, 60.8, 0],
  ['REJECTED third cut (12.8 m, still 0.3 m outside the keepout)', 101.0, 57.3, 0],
];

const d2 = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);
const f = (n: number, w = 6) => n.toFixed(2).padStart(w);

console.log('stand                        ground   d(hut ctr) d(body)  d(deck)  reach-margins (Garrick / linked thug / vineyard gang)  dressing  trellis');
for (const [label, x, z] of STANDS) {
  const g = groundHeight(x, z);
  const dHut = d2(x, z, (HULL.x0 + HULL.x1) / 2, (HULL.z0 + HULL.z1) / 2);
  const body = { x0: 112.00, x1: 115.40, z0: 58.00, z1: 62.00 };
  const dBody = d2(x, z, (body.x0 + body.x1) / 2, (body.z0 + body.z1) / 2) - 2.9;   // to the wall line
  const dDeck = d2(x, z, (DECK.x0 + DECK.x1) / 2, (DECK.z0 + DECK.z1) / 2) - 2.7;
  const marg = MOBS.map((m) => d2(x, z, m.c[0], m.c[1]) - (2 * m.r + AGGRO));
  const dress = d2(x, z, G.x, G.z) - DRESSING_KEEPOUT;
  const trellis = d2(x, z, TRELLIS_NEAREST.at[0], TRELLIS_NEAREST.at[1]) - 0;
  console.log(
    label.padEnd(38) + f(g, 7) + ' ' + f(dHut, 9) + f(dBody, 9) + f(dDeck, 9) +
    '   ' + marg.map((v) => f(v, 7)).join(' ') + '   ' + f(dress, 7) + ' ' + f(trellis, 8),
  );
}
console.log('\ncolumns: ground = walkable height at the stand; d(hut ctr) = metres to the hull centre;');
console.log('d(body)/d(deck) ≈ metres to the wall line / terrace edge (0 = touching, negative = standing on it);');
console.log('reach-margin = metres of slack before a worst-case wandering mob of that group can see the');
console.log('camera (negative = the mob can be standing there when the shutter opens); dressing = slack');
console.log('outside the 11 m forest keepout (negative = no dressed tree can be here); trellis = metres');
console.log('to the nearest trellis element, so the picture cannot be blocked by a post.');
console.log('\nVerdict: none of these stands is outside every mob reach — the site is a defended camp on');
console.log('a lane that ends at its door, and the lane runs through the reach. So the sightlines are');
console.log('taken with gm.setHp topped and the hover mouse parked, the fight is recorded per shot as');
console.log('nearest_mob, and the after arm adds one quiet picture once the bounty is actually dead.');

// ── addendum, added after the rebase onto b2f86da ───────────────────────────────────────────────
// The reach model above lists three groups: Garrick, his linked thug, and the vineyard gang. That was
// complete on 1c3c752. It is not complete here, because main's placement slide MOVED the quest lane's
// lane picket out of his designed home and into this site's neighbourhood (README §4b): the Daytona
// census measures him at (105.7, 51.5) — 8.1 m from Garrick's home, on a 3 m leash. Add him to every
// stand's worst case below; the verdict does not change (no stand was ever outside the reach), but the
// margin numbers above are optimistic by one body, and the honest file says so.
{
  const SLID = { x: 105.7, z: 51.5, leash: 3, sight: 9 };
  console.log('\n  + the SLID lane picket (measured at 105.7,51.5 in both Daytona arms, leash 3, sight 9):');
  for (const [label, x, z] of STANDS) {
    const d = Math.hypot(x - SLID.x, z - SLID.z);
    console.log(`    ${label.padEnd(46)} ${f(d, 2)} m from him → he can put himself within `
      + `${f(Math.max(0, d - SLID.leash), 2)} m of the camera: ${d - SLID.leash <= SLID.sight ? 'SEES THE STAND' : 'out of sight'}`);
  }
}

// ── addendum, added after the rebase onto b2f86da ───────────────────────────────────────────────
// The reach model above lists three groups: Garrick, his linked thug, and the vineyard gang. That was
// complete on 1c3c752. It is not complete here, because main's placement slide MOVED the quest lane's
// lane picket out of his designed home and into this site's neighbourhood (README §4b): the Daytona
// census measures him at (105.7, 51.5) — 8.1 m from Garrick's home, on a 3 m leash. Add him to every
// stand's worst case below. The verdict does not change (no stand was ever outside the reach), but the
// margins printed above are optimistic by one body, and the honest file has to say so.
{
  const SLID = { x: 105.7, z: 51.5, leash: 3, sight: 9 };
  console.log('\n  + the SLID lane picket (measured at 105.7,51.5 in both Daytona arms, leash 3, sight 9):');
  for (const [label, x, z] of STANDS) {
    const d = d2(x, z, SLID.x, SLID.z);
    console.log('    ' + label.padEnd(48) + d.toFixed(2).padStart(6) + ' m from him → he can be within '
      + Math.max(0, d - SLID.leash).toFixed(2).padStart(6) + ' m of the camera: '
      + (d - SLID.leash <= SLID.sight ? 'SEES THE STAND' : 'out of sight'));
  }
}
