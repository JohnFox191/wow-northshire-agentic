# garrickShack → the Forma hut on a cut stone terrace (L3 `forma-shack-swap`)

**Branch `forma-shack-swap-2` · after sha `7c363729b35ec451ad49f11fbc03830ddf087a1d` · before sha
`1c3c752cdb11ec15165d5ff1e16a4010131cc123` (one commit apart — the pair differs by this swap only).**

The procedural plank camp that `src/world/Vineyard.ts` built at `LANDMARKS.garrickShack` is retired and
the shipped `garrick_shack.glb` stands there instead, on **one new Forma asset**: a cut stone terrace
with a five-riser stair off the vineyard lane. **The anchor does not move.** `LANDMARKS.garrickShack`
still reads exactly `(112, 60)`, and so do `ROADS.vineyard`'s terminus and `OBJECTIVE_POINTS.garrick`.

---

## 1 · Which site, and why (the scan tooling decided, not taste)

`site_decision.ts` → `site_decision.txt` re-runs the vineyards lane's own admissibility scan against
this branch's heightfield. The shipped hut's hull, at its site rotY `-PI/2`, buries **1.490 m** at the
back and stands **0.281 m** proud at the door on the bare anchor; the bank rises **0.383 m per metre**.
That is why the vineyards scan found **0 of its 103 admissible cells within 17 m of the anchor** (closest
passing cell 17.2 m, at (96.5, 52.5)) — and why that lane left the remedy in writing in
`src/world/landmarks/Vineyards.ts:162-165`:

> *DECISION FOR THE LANE OWNER: retire the procedural camp in Vineyard.ts — the hut then wants the anchor
> plus a terraced foundation (a small second `garrick_shack` variant with a stone plinth, since no
> un-terraced cell on that bank is flat enough) — or keep the two-structure reading as shipped.*

**Option 2 (anchor + terraced plinth) is the pick, and option 1 is measurably worse.** Moving the anchor
to the scan-winning cell near (96, 51) requires the two `layout.ts` literals the contract names, and each
one has collateral that lands in files this task may not edit (`site_decision.txt` prints all of it):

| moving the anchor to the scan winner | measured |
|---|---|
| `ROADS.vineyard` terminus moves → the row yaw that `Vineyard.ts roadYaw()` derives | `0.2311 → -0.0555` rad — **the whole vineyard rotates 16.4°**; rows, fence, canopy and the arbors' `rotY 0.2311` (which `Vineyards.ts` documents as "EXACTLY on the row direction") all go 16.4° off |
| arbor #1's local `a` in the fenced block | `23.2 → 19.8` — it moves **inside** the `±21` fence the vineyards lane audited |
| the lore lane's lane picket (anchor + (−14, −13)) | lands **inside the barn collider** `BARN_RECT` |
| the `G`-relative `defias_camp` lookout pack (`FormaProps.ts:95`) | ends up **0.98 m** off a trellis row line (its own scan gate is 1.5 m) |
| Garrick + his thug | spawn in/among the hut and the vines |
| the barn solver | does **not** move with the anchor (it solves against the row block); stays (84, 39) |

## 2 · Why the terrace is 0.44 m high and not high enough to free the hull

`World.heightAt` (`src/world/World.ts:375-386`) knows the abbey floors and the bridge decks **only** — a
raised deck is invisible to every body the game grounds on terrain, and there is **no prop-collider seam**
(`WALLS` is module-private; only `BARN_RECT` is pushed at `World.ts:172`), so no collider is possible for
the hut or the terrace without editing `World.ts`. That matches the shipped-prop precedent (the wine
press, the arbors, the camp packs are all non-colliding) and it caps the lift: `Enemy.spawnMob` gives
Garrick home **111.6, 60.9**, which is *inside the hut's own roof line* (it is inside the plank camp's
footprint today too). `shack_plinth.ts` §1 sweeps every candidate lift against that ceiling:

```
lift 0.00  face 0.05 m  hull banked 1.49 m  Garrick 0.14 m below the threshold
lift 0.44  face 0.49 m  hull banked 1.05 m  Garrick 0.58 m below the threshold   ← the pick
lift 1.49  face 1.54 m  hull banked 0.00 m  Garrick 1.63 m below the threshold   ← would put him inside stone
```

0.44 m is the tallest terrace whose **exposed retaining face stays under 0.50 m** (76 outline samples,
max **0.49 m**), whose **footing is buried at every sample** (≥ 0.07 m), under which **no wall base
floats** (the deck covers the hut's whole *body* footprint, 0.50 m past the rear wall, 0.05 m of reveal
at the west wall — the hull's outer ring is roof eaves, carried at a 4.02 m soffit), and whose rear is
**banked 1.05 m into the hill it is cut into** with the flue top at 5.06 m over a 2.52 m hill. The read
is a hut dug into the slope with a stone-paved, kerbed door terrace and a stair up to it — not a hut
buried, and not a hut floating.

## 3 · What changed in code (every line the contract owns)

| file | change |
|---|---|
| `src/world/Vineyard.ts` | the plank shack is **gone** — 10 Kit primitives (2 roof slabs + 1 wall slab + 5 plank uprights + a doorway slab + a window slab), i.e. **120 triangles**, which is exactly what the live census of the vineyard's merged bucket group loses (6284 → 6164, measured in the two sandboxes); the hut + terrace are placed with `ModelLibrary.place(url, pos, rotY, 1, undefined, {merge:true})` as `forma-garrick-shack` (at `groundHeight + 0.44`) and `forma-shack-plinth` (at `groundHeight`); the torn banner moves off the new hull to the door's SW cheek; the Battered Chest moves 3 m onto the fire apron; a `SHACK_RECT` guard (the hull + 1.2 m, derived from the measured `.glb` extents) skips any trellis **post / wire / canopy card / cluster** inside the hut's plan |
| `docs/references/forma/src/landmarks/vineyards/garrick_shack_plinth.forma` + `public/models/landmarks/vineyards/garrick_shack_plinth.glb` | ONE new asset: 12 boxes, 4 watertight parts (`WT=ok NM=0`), 3 materials, **13.2 KB**, 4-view render at `docs/references/forma/renders/landmarks/vineyards/garrick_shack_plinth-quad.png` |
| dressing left where it stood | campfire + 8-stone ring at `(-3.2, +3.4)` — **the offset `CampGlow.ts:36` lights** —, bedroll `(-1.2, +4.6)`, signpost `(-5.4, +5.6)`: all on natural ground, all ≥ 2.0 m off the terrace |
| **nothing else** | `layout.ts` (both literals and the anchor), `tools/lib/layout.cjs`, `world/landmarks/Vineyards.ts`, `world/landmarks/PropTable.ts`, `World.ts`, `spawns.ts`, `CampGlow.ts`, `AudioEngine.ts`, `Minimap.ts`, `mapBake.ts`, `Dressing.ts`, `FormaProps.ts` — **unmodified** |

**Consumers, re-read after the change** (all symbol-derived from the anchor, which is why they need no
edit; each is a grep-able line):

* `src/data/layout.ts:42` `garrickShack: v(112, 60)` — unchanged, verified byte-identical.
* `src/data/layout.ts:71` `ROADS.vineyard` terminus `[112, 60]` — unchanged; the terrace caps the lane's last metres on purpose.
* `src/data/layout.ts:80` `OBJECTIVE_POINTS.garrick: v(112, 60)` — unchanged; the tracker arrow still points at the door.
* `src/world/CampGlow.ts:36` + its `sh + (-3.2, +3.4)` pool — unchanged, and still concentric with the fire mesh in `Vineyard.ts`.
* `src/data/spawns.ts:40-41` Garrick (`r 7`, `packId 'garrick'`) and his linked thug at `G + (-7, +3)` — unchanged; homes 111.6, 60.9 and 105.5, 63.9, both off the terrace.
* `src/audio/AudioEngine.ts:383` the nearer-of-vineyard-or-shack ambience radius — unchanged.
* `src/ui/Minimap.ts:17` / `src/ui/mapBake.ts:124` the "Garrick's Shack" zone label + bake — unchanged.
* `src/world/Dressing.ts:19` the `r 11` tree keepout — unchanged, and it now keeps forest off the terrace.
* `src/world/FormaProps.ts:95` the `G`-relative Defias lookout pack — unchanged, **3.84 m** off the new terrace (the scan's gate is 1.5 m).

## 4 · Auditors (CPU, committed, re-runnable)

```
EB=node_modules/.bin/esbuild
$EB playtests/round3/world-landmarks-forma/shack-swap/shack_plinth.ts --bundle --platform=node \
    --format=cjs --outfile=/tmp/sp.cjs && node /tmp/sp.cjs        # → shack_plinth.txt, 0 FAILs
$EB playtests/round3/world-landmarks-forma/shack-swap/picket_clearance.ts --bundle --platform=node \
    --format=cjs --outfile=/tmp/pc.cjs && node /tmp/pc.cjs         # → picket_clearance.txt, 0 FAILs
node playtests/round3/world-landmarks-forma/shack-swap/glb_hull.cjs  # hull of either .glb, from its accessors
```

* `site_decision.{ts,txt}` — both options, with option 1's collateral and the scan reproduction.
* `shack_plinth.{ts,txt}` — the bank, the lift sweep, the terrace fit (76 outline samples), the grounding
  ceiling for all five bodies, the dressing, the clearances, and the vine-row exclusion (**0 of 325 trellis
  elements inside the hut plan**, nearest 16.56 m — the guard is a guard, not a workaround).
* `picket_clearance.{ts,txt}` — the anchor still exactly (112, 60); `home()` replicated from
  `Enemy.ts:96-99` reproduces the lore lane's published `dGarrick` **18.6 m** and **17.2 m** exactly, so
  both bounty pickets keep a near edge of **15.6 m** and **14.2 m** ≥ the **14 m** singly-pullable gate.
  (`src/content/wolvesDefias.ts` does not exist on this base, so their maths is replicated here rather than
  imported — and the reproduction matching their numbers to 0.1 m is what shows the replication is faithful.)
* `grid_probe.ts` — the ground grid the terrace's numbers were read off.
* `npx tsc --noEmit` → 0, `npm run build` → green (`dist/assets/index-COOx0GOo.js`).

## 5 · Live evidence (Daytona only — nothing here was measured on the host)

`drive_shack_swap.cjs` is the scenario; it is self-contained (the runner uploads one file) and carries its
own knobs. It **self-detects** which side of the pair it is on, so the identical file and the identical
poses produced both arms:

* `after_run/` — sandbox `l3-shack-swap-after`, built from the after sha.
* `before_run/` — sandbox `l3-shack-swap-before`, built from the before sha.
* `host_stamp.json` — the host-side anchor of the provenance chain: both shas, the `git archive` sha256 of
  each tree, the host build's bundle sha256, and the host load average at the time (which is why nothing
  was measured here).

| file | what it proves |
|---|---|
| `site_lane_approach_{before,after}.jpg` | same pose (106.5, 60.6 → 112.6, 60.9): plank camp vs hut-on-terrace, chest on the fire apron |
| `site_three_quarter_{before,after}.jpg` | same pose (107.5, 56.0 → 113.0, 61.5): the retaining face, the stair, the hill banking the rear |
| `site_from_the_bank_{before,after}.jpg` | same pose (117.5, 63.5 → 113.0, 60.5): the terrace edge that dies in the hill |
| `both_huts_wide_after.jpg` | the duplicate-hut record (§7) |
| `garrick_targeted_after.jpg` | Garrick at the new site, targeted, with the HUD target frame |
| `willem_bounty_row_after.jpg`, `willem_turnin_panel_after.jpg` | the real dialogue DOM: the bounty row, then the turn-in panel |
| `telemetry.json` (in each run dir) | scene-graph presence with triangle counts and the wait each asset took, the instanced-trellis-in-rect measurement, the walk distance under real `W` input, the fight's `combat.hit` count and key presses, the loot rows, the quest statuses, the fps windows, the abbey `?noland=1` A/B, and the bundle provenance |

## 6 · Known limits, stated rather than discovered by the reviewer

* A player **can** walk through the terrace's 0.49 m face and stand shin-deep in it, because no prop in
  this game has a collider (see §2). Garrick, his thug and both pickets are outside it; only the free
  player can get inside it.
* The hut's rear is banked 1.05 m rather than freed. Freeing it requires the character-grounding seam in
  `World.ts`, which this task does not own.
* The terrace is at `tier`-independent visibility (always on) because the retired camp was always on: the
  swap must not change the prop census of any tier.

## 7 · One thing this task cannot fix inside its ownership — flagged, not fixed

`src/world/landmarks/Vineyards.ts:166` (frozen for this worker) still places its own `garrick_shack` row at
**(96, 51)** — the same mesh, the same `rotY`. After this swap the valley therefore contains **two copies
of `garrick_shack.glb`, 12.04 m hull-to-hull**. `both_huts_wide_after.jpg` records it and
`telemetry.json` carries `in_frame.sibling_hut…` per sightline. The one-line follow-up belongs to the
vineyards lane: retire that row (its own header offers exactly that choice), or re-point it at
`defias_raid_camp.glb`. Left alone, the vineyards lane's two-structure reading survives as
"pressing hut on the lane + terraced shelter up the bank", which is defensible but repetitive.
