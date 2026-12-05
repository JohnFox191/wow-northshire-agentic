# QA Round 3 — lane report: `art-forma-characters` (Forma character silhouettes)

Player-visible outcome: the hero is no longer a flat red/blue block, the two named officers and
every guard are distinguishable by silhouette, and both bestiary cues the round asked for (kobolds
with candles, Defias with bandanas) are now visible at gameplay distance. All assets are Forma-
authored `.glb` loaded through the existing `ModelLibrary` path.

## What ships

**Hero kit** (6 assets, merged from `hero-forma-kit`): `hero_leg` `hero_torso` `hero_arm`
`hero_head` `hero_sword` `hero_shield` — 4 084 drawn tris, 195 KB of `.glb` total, one vertex-
coloured Lambert for the whole body, ~10 draw calls. Mounted on the joints the procedural rig
already animates (`src/entities/builders/Human.ts` → `outfitHero`), each part switching its
procedural twin off **only once its geometry has landed** (`hideOnLoad`), so a missing asset
degrades to the box body and never to an invisible hero.

**NPC / mob gear** (`src/entities/CharacterGear.ts` is the single place that decides who wears
what): McBride = crested helm + pauldrons + spear + baldric, Willem = red-crested helm + spear +
baldric, guards = pauldrons (they keep their own procedural helm — two helms on one head is worse
than one), `human_m_mail` militia = pauldrons + spear + baldric, every Defias = bandana + hood,
every kobold = the candle-crown with its own emissive flame. Kobold flame anchor is stamped by the
asset so `EnemySystem`'s three pooled candle lights move with it instead of lighting the old blob.

## Numbers worth arguing about

| part | shipped datum | mounted at (rig-local) | result |
|---|---|---|---|
| leg | hip joint, sole −0.900 | hip pivot y 0.90 | sole exactly on the ground line |
| torso | waist/belt line | torso pivot y 0.91 | spans 0.63 … 1.65 |
| head | neck pivot | head pivot 1.52 **+0.07** | chin clears the 1.69 gorget, eyes 1.78 |
| arm | shoulder joint | arm pivot (±0.28, 1.46) | spans 0.88 … 1.55, pauldron ±0.194 |
| sword | grip | hand group | hilt 0.79, tip 1.66 |
| shield | back centre | armL-local (0, −0.34, +0.10), yaw −0.52 | 0.86 … 1.65, face to the front-left |

`mountForma`'s fit mode **defaults to `'origin'`** now (honour the crafter's datum). The default
used to be `'bottom'`, which lifts a mesh until its bbox min sits on the pivot — correct for a
floor prop, catastrophic for a limb: the legs walked up through the torso, the arms became two
grey domes on the shoulders and the tall mail gorget swallowed the head, so the hero read as
headless. Found with `tools/forma/probe_rig.cjs`, which dumps every node's visibility, world y
span and triangle count from the live page.

**The cape bug this lane owned**: `buildHeroCape` allocated `new Float32Array(gridX.length)` for a
3-float-per-vertex attribute, so a 63-point grid became a 21-vertex buffer while its indices still
referenced up to 62. WebGL read past the buffer and drew a ~3 m black slab off the hero's back —
the single worst thing in the round-3 after-pass, and it is gone.

## Evidence

`playtests/round3/art-forma-characters/before|after/` — twelve 1280×720 frames each, same poses,
`shots_meta.json` per directory. Both sets assert the served bundle equals the locally built
`dist/index.html` bundle before measuring (`ARTIFACT MISMATCH` exits 2 rather than photographing a
peer's server on a lucky port). 0 console errors in the after run. Unit portraits hide the hero
mesh and say so in the meta — with the hero in the foreground, Deputy Willem was entirely behind
his own sign post.

## Noted, not fixed (next round)

1. **The crossing rotunda reads as scaffolding from inside** (`after/abbey_rotunda.jpg`,
   `after/abbey_chancel.jpg`): eight shafts + eight capitals + a ring course + a drum, all in the
   same limestone tone, stack visually into platforms-on-posts, and the knotwork plinth with its
   gilt ring is a stack of stepped boards in the middle of the nave floor. Needs an interior
   sightline pass (tone separation, and the plinth is not where the player walks), not a tweak.
2. The altar frontal is fixed (it is now under the mensa and flush with it), but the chancel still
   has no reredos/dais/runner — the interior `.glb` kit this lane commissioned did not ship, so
   the furnishing pass could not be done.
3. The head's beard block sits slightly proud of the jaw in three-quarter close-up.
