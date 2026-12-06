# garrickShack → the Forma hut on a cut stone terrace (L3 `forma-shack-swap`)

**Branch `forma-shack-swap-2`. The lane was rebased onto `origin/main` at `b2f86da` mid-flight (the base
it was authored against, `1c3c752`, was 375 commits behind), so this README describes the rebased tree:
the *before* arm is measured at the new merge base and the *after* arm at this branch's tip.**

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
    --format=cjs --outfile=/tmp/pc.cjs && node /tmp/pc.cjs         # → picket_clearance.txt (prints one honest FAIL, §4a)
$EB playtests/round3/world-landmarks-forma/shack-swap/stand_survey.ts --bundle --platform=node \
    --format=cjs --outfile=/tmp/ss.cjs && node /tmp/ss.cjs          # → stand_survey.txt
node playtests/round3/world-landmarks-forma/shack-swap/glb_hull.cjs public/models/landmarks/vineyards/garrick_shack_plinth.glb   # hull, from the .glb's own accessors
```

* `site_decision.{ts,txt}` — both options, with option 1's collateral and the scan reproduction.
* `shack_plinth.{ts,txt}` — the bank, the lift sweep, the terrace fit (76 outline samples), the grounding
  ceiling for all five bodies, the dressing, the clearances, and the vine-row exclusion (**0 of 325 trellis
  elements inside the hut plan**, nearest 16.56 m — the guard is a guard, not a workaround).
* `picket_clearance.{ts,txt}` — the anchor still exactly (112, 60), and **every Defias row is read from
  the shipping tables rather than typed in** (`SPAWNS`, plus the quest lane's two picket rows at
  `src/content/wolvesDefias.ts:110,112`, which live in that content module and not in `SPAWNS`).
  `home()` replicated from `Enemy.ts:250-256` reproduces the lore lane's published `dGarrick` **18.65 m**
  and **17.18 m**, so *as designed* both bounty pickets keep a near edge of **15.65 m** and **14.18 m** ≥
  the **14 m** singly-pullable gate, and no unpacked body's roam circle can reach Garrick's door (nearest
  edge 14.18 m against a 9 m sight). What it can no longer claim is that those designed homes are where
  the bodies end up — see §4a, which is the reason acceptance (c) is measured live.

## 4a · What main changed under this lane, and the one claim it invalidated

Rebasing onto `b2f86da` brought in a spawn-isolation fix that reads this site's data:

* the vineyards' `count: 5, radius: 15` thug lattice became **six single spawns** in a quincunx around
  `LANDMARKS.vineyard` (78, 52) ±13 m, and `Enemy.spawnMob` now **slides any unpacked sight-aggro spawn**
  out of any unpacked same-kind neighbour's eye shot — required separation `aggro 9 + ATTACK_RANGE 2.2 +
  SPAWN_CLEARANCE_MARGIN 7 = 18.2 m`, spiralled out to **16 m** from the designed centre
  (`Enemy.ts:166-191`).
* **Garrick's pack is untouched**: the filter is `!m.def.packId`, and both site bodies carry
  `packId: 'garrick'`. Their homes are still 111.6, 60.9 and 105.5, 63.9, which is what §2's lift-ceiling
  derivation and the doorway geometry depend on. The `heightAt` premise is also unchanged at the new tip
  (it still knows only tunnel floors, abbey floors and bridge decks).
* **The new quincunx is 20 m west of the terrace** and cannot reach it: nearest unpacked home 91.7, 64.3
  is 19.50 m from the hut hull and 20.27 m from the deck, so even at full 3 m leash it stays 17.27 m off
  the stone. The hut is clear of it either way.
* **What it did invalidate:** the quest lane's *lane picket*, whose designed home (99.0, 47.2) sits
  **11.43 m** from the quincunx's (91, 39) thug — under that 18.2 m threshold. So the placement code is
  entitled to move the very picket acceptance (c) measures, by up to 16 m, and 14 m is the entire margin.
  Where the spiral actually lands depends on walkability, the river, `isIndoors` parity and spawn ORDER,
  which a CPU file cannot reproduce. `picket_clearance.txt` therefore prints this as a **FAIL with an
  explanation** instead of quietly publishing a number about a home the game may not use.

So acceptance (c) moved from a model to a **measurement**: the Daytona scenario's phase **(A2) spawn
census** reads every `defias_thug` / `garrick_padfoot` the running page publishes — placed position,
distance to Garrick, roam near edge, and whether any body is inside the deck or the hull — plus the
game's own `spawnNudged` / `spawnSeparated` / `spawnCrowded` counters, of which **`spawnSeparated` is the
decisive one**: it only increments when placement code *moved* something. Gate
`j_pickets_singly_pullable_live` requires the nearest unpacked roam edge ≥ 14 m and no *outsider* inside
the deck or the hull, and it is part of `pass`. (The census is taken **immediately after boot** — before
`grantXp`, before any teleport. An earlier revision took it after the presence probe, and the probe's
teleport to (97, 62) is inside the 9 m sight of the thug at 105.5, 63.9, so the mob rows it recorded had
already been dragged across the valley: worthless for a placement claim.)

Garrick's own pack is **exempt** from that gate, deliberately: `garrick_stands_in_his_own_hull: true` is
recorded as a fact, because Garrick's home (111.6, 60.9) is inside the hut's hull by design — that is the
very fact §2's 0.44 m ceiling exists because of, and it is unchanged on this base (`packId: 'garrick'`,
so the slide never touches either site body).

## 4b · The regression this lane found in the shared data, with the bisect

**Acceptance (c) does not pass at `b2f86da`, and it is not this swap.** Measured in Daytona on both
arms, at true boot, and the two arms agree exactly:

| | `l3-shack-swap-b8` (base, no swap) | `l3-shack-swap-a8` (this branch) |
|---|---|---|
| `spawnSeparated` at boot | **2** | **2** |
| lane picket's designed home | 99.0, 47.2 | 99.0, 47.2 |
| lane picket's placed position | **105.7, 51.5** | **105.7, 51.5** |
| its roam near edge vs Garrick | **8.10 m** | **8.10 m** |

Identical numbers on a tree that contains none of this lane's code: the swap cannot be the cause. What
causes it, mechanically:

1. main's new quincunx put a vineyard thug (`V2`) whose home resolves to **(91.7, 38.3)**, **11.51 m** from
   the lane picket's designed home — inside the 18.2 m `tooClose` threshold;
2. the picket spawns last (the quest lane appends its rows), so *it* is the spawn the spiral moves;
3. the spiral searches a fixed angle pattern (`a = k/20·2π + r·0.7`) that knows nothing about Garrick, and
   its first legal point sits on the **8 m ring, north-east, toward Garrick's shack**: (105.7, 51.5).
   Re-running `Enemy.ts`'s spiral on the CPU lands the picket on the same 8 m ring at (106.7, 49.2) — the
   1 m difference is the `isWalkable` / `inRiver` / `isIndoors` filters the CPU model does not have.
4. so the picket's roam circle now closes to **8.10 m** of Garrick's home: below the contract's 14 m gate,
   below the lore lane's own published `dGarrick − r > 12` (it published **15.65 m** for this picket), and
   inside the 9 m sight radius itself.

**Observed consequence, in the same runs:** `Brotherhood of Thieves` still reaches `active`, Garrick is
still targetable and killable at the new site, and the loot and turn-in legs still close — but the bounty
fight is no longer a one-body fight. In `a11` a **level-6 volunteer on 210 hp died twice** against it
(both deaths within 1.8 m of Garrick with him on 51 hp; 36 swings for 3 `combat.hit` rows in 75.3 s), where
the same fight was a 59.2 s solo kill when the picket stood where it was designed. The run therefore needed
the disclosed `gm.killAll` fallback to reach the corpse. That is the isolation defect converting directly
into a difficulty defect, measured.

**The bisect:** `l3-shack-swap-b9`, the *same scenario file* run on `1c3c752` (the base this lane was
authored on, before main's isolation change). Gate `j_pickets_singly_pullable_live` is **true** there:
minimum outsider roam edge **24.07 m**, no relocation, Garrick at home, and its vineyard bucket census is
**6284** — the same number the swap's before-arm publishes, so the −120 camp figure is stable across 375
commits of unrelated changes. `b2f86da` has the quincunx and the counter and produces the slide. Full
record in `premain_spawn/artifacts/telemetry.json`. (Gates `f`/`g` are false in that row only because
before-mode skips the chain by design, not because of the old tree: the L6 grant worked there too.)

**Remedies, none of which this dispatch owns:** pull `V2`'s centre back so the pair clears 18.2 m (the
quincunx's own comment asks for 18.4 m of design separation and this pair gets 11.5 m); or exempt
quest-critical spawns from the slide; or give the spiral a preference for points away from other packs.
The first is one data row and is the vineyards lane's to make.
* `grid_probe.ts` — the ground grid the terrace's numbers were read off.
* `stand_survey.{ts,txt}` — where the playtest camera stands, against the same heightfield and the same
  spawn table: all four stands sit inside `Dressing.ts:19`'s 11 m forest keepout (so no dressed tree can
  block a picture) and 9.6-27.2 m from the nearest trellis element, and the file prints the reach model
  that shows no stand framing this hut can be outside the camp's aggro reach — plus the three stands that
  were rejected and why.
* `npx tsc --noEmit` → 0 errors, `npm run build` → green. (The bundle's basename is derived from the
  `BUILD_SHA` that `vite.config.ts` bakes in, so it moves with every commit; the current one and its
  sha256 are in `host_stamp.json`.)

## 5 · Live evidence (Daytona only — nothing here was measured on the host)

`drive_shack_swap.cjs` is the scenario. It is self-contained (the runner uploads exactly one file, so
every knob lives inside it), it **self-detects which side of the pair it is on**, and it rewrites
`telemetry.json` after every phase because `run_playtest.py` hard-caps the scenario exec at 240 s. The
identical file and the identical poses produced both arms.

| run | sandbox | tree | wall | verdict |
|---|---|---|---|---|
| **`after_run/`** | **`l3-shack-swap-a11`** (then `a10`, `a9`, `a8` — same tree family, same verdict) | this branch tip (`a776702`) | 178.9 s | gates **a,b,c,d,e,f,g,h,i all TRUE**; **`j` false** — the one failure, and §4b is the whole of it. The volunteer **died twice** in the fight, which is §4b's gameplay cost, measured |
| **`before_run/`** | **`l3-shack-swap-b8`** | merge base `b2f86da` | 118 s | pass; **same `spawnSeparated: 2` and the same slid picket at 105.7, 51.5** → §4b is not this swap |
| **`premain_spawn/`** | `l3-shack-swap-b9` | `1c3c752` (pre-isolation) | 117.9 s | **gate `j` TRUE**, min outsider edge 24.07 m, census 6284 → the §4b bisect |
| `base_1c3c752/` | `l3-shack-swap-a5` / `-b5` (and `-a4`/`-b4`, `-before`) | the pair this lane first shipped and that was **accepted** | 164.2 s / 117.8 s | **the full real-input chain with no gm fallback at all.** Archived here because these pixels and telemetry are the accepted close-out's, and the kill cannot be re-performed clean on the new base while §4b stands |
| `host_stamp.json` | — | both | — | the host-side anchor: both shas, the `git archive` sha256 of each tree (the exact bytes uploaded), the host build's bundle hash, and the host load average — which is why nothing was measured here |

The base-arm runs also carry the abbey `?noland=1` A/B measured on the **pre-swap** build, which is the
fair denominator for §5's ratio table. No playtest in this lane ran on the host.

**What the current-base after-run does still prove about the swap itself**, with zero page errors and
provenance `VERIFIED` (`8ca2d05b…`, the sha256 of the exact bytes that sandbox built and served):
the hut and terrace are in the scene (`a`), the Battered Chest is still there, the camp retired **as a
number** (vineyard bucket 6284 → 6164 = −120 triangles), all four sightlines were captured (`b`), zero
instanced trellis elements inside the hut or the terrace plan (`c`), the player walked to the site under
real input (`d`), and Garrick was found at the new site and targetable (`e`).

**The pictures** (`_before.jpg` / `_after.jpg` exist for every pose, same file, same stand, same aim;
the stands are chosen in `stand_survey.{ts,txt}`, all four inside the 11 m forest keepout so no dressed
tree can stand in front of the hut):

| file | stand → aim | what it should show |
|---|---|---|
| `site_lane_approach_*` | (102.5, 57.7) → (112.4, 60.9) | up the lane at the door: the terrace, the hut frontage, the fire apron, the Battered Chest |
| `site_three_quarter_*` | (105.0, 55.0) → (113.0, 61.2) | the retaining face, the five-riser stair, the hill banking the rear wall |
| `site_from_the_bank_*` | (120.5, 62.5) → (113.0, 60.3) | from 4 m above the ridge, looking back down the bank: the terrace edge that dies in the hill |
| `both_huts_wide_*` | (104.0, 66.5) → (106.5, 52.5) | §7's duplicate: this site and the vineyards lane's own `garrick_shack` row at (96, 51) |
| `garrick_targeted_after` | framed on Garrick | the bounty at the new site, target frame up |
| `willem_bounty_row_after`, `willem_turnin_panel_after` | Abbey gate | the real dialogue DOM: the bounty row, then the turn-in panel |
| `site_quiet_after_kill_after` | (102.5, 57.7) → (112.4, 60.9) | the same lane sightline with the bounty dead: the quiet architectural read |

**The chain, as measured in `l3-shack-swap-a5` on the pre-isolation base** — this is the record the
close-out accepted. All of it on real input; the two seams that are not real keystrokes are named in the
telemetry, and neither was needed. "Interactable" for a hostile is target-lock and the combat loop —
`CombatSystem.interactNearest` routes the E key to crates, corpses and NPCs only
(`Combat.ts:231-240`), and that is exactly how the head is taken off Garrick below:

```
mode after · pass true · gates a…i all true · console/page errors 0 · 164.2 s
prephoto            L1 → L5, hour 12 (posed; it never drifts), hp topped to 188/188 before every shutter
assets in scene     forma-garrick-shack 812 tris at x 111.16-115.78 × z 57.52-62.60, y 1.46-5.05
                    forma-shack-plinth  196 tris at x 111.00-115.90 × z 57.04-62.76, y 0.47-1.47
                    batteredChest        12 tris at (109.95, 62.35) — the fire apron
                    (the live hull is the predicted hull to 2 cm, and the hut's sole is the terrace
                     top 1.466 m to 4 mm: shack_plinth.ts's numbers, measured off the running scene)
plank camp, retired 6284 → 6164 triangles in the vineyard's merged bucket group: −120, which is the
                    camp's 10 Kit primitives × 12, exactly, and nothing else in the group moved
trellis in the hut's plan 0 instances · in the terrace's plan 0 instances (runtime, per InstancedMesh)
walk under W        4.16 m up the lane (100.5, 60.4 → 104.7, 60.3)
Garrick             at the site, level 5, targeted via Tab (the world-click fallback was never needed),
                    14 swings and 10 combat.hit rows over 59.2 s of real auto-attack → hp 0. No gm.killAll.
loot                E from 1.6 m stood the volunteer too near the Battered Chest (interactNearest tries
                    the crate first), so the loop stepped to 2.2 m and the corpse's window opened:
                    rows "1 Silver, 3 Copper | Garrick's Head", that tile clicked, `garricks_head x1`
                    on loot.acquired — and the quest counter moved with it
turn-in             Willem's dialogue DOM: row "?Bounty on Garrick Padfoot — Ready for turn-in" → 3
                    reward cells → the stone "Complete" button → status 'done'. gm.turnIn never used.
bundle              served basename == the basename this sandbox built, sha256
                    148f4c52… (byte-identical across three runs of this tree); page-side
                    window.__northshire.build == 'unknown', which is what an archive-built sandbox
                    bundle must say, and is the anti-stranger-server proof vite.config.ts:3-11 exists for
```

**What the pair costs at the sightline the perf fleet actually measures** (median rAF delta, abbey
plaza, `tier=low`). Seven independent measurements of one pose, five of them of a pre-swap build — the
spread, stated rather than a chosen number:

| build | run | with the packs | through `?noland=1` | ratio |
|---|---|---|---|---|
| before | the vineyards lane's own quote | 2.58 fps | 2.50 fps | 1.03 |
| before | `l3-shack-swap-before` | 2.40 fps | 2.50 fps | 0.96 |
| before | `l3-shack-swap-b4` | 2.50 fps | 2.50 fps | 1.00 |
| before | `l3-shack-swap-b5` | 2.73 fps | 2.50 fps | 1.09 |
| before | `l3-shack-swap-b7` (new base) | 2.61 fps | 3.16 fps | 0.83 |
| before | `l3-shack-swap-b8` (new base) | 2.61 fps | 2.61 fps | 1.00 |
| **after** | `l3-shack-swap-a4` / `a5` | 2.61 / 2.50 fps | 2.61 / 2.50 fps | 1.00 / 1.00 |
| **after** | `l3-shack-swap-a8` (new base) | 2.61 fps | 2.86 fps | 0.91 |
| **after** | `l3-shack-swap-a10` (new base) | 2.61 fps | 3.00 fps | 0.87 |
| **after** | `l3-shack-swap-a11` (new base) | 2.50 fps | 2.50 fps | **1.00** |

The pre-swap build's own spread on that identical pose is **0.83-1.09**; the swap's measurements are
0.87-1.00. The abbey sightline's fps is quantised by SwiftShader to a ~2.5-3.2 fps ladder, so every one
of these ratios is one frame-step wide and the swap sits inside that band, at or below the pre-swap
spread's low end: **the abbey is neutral**, and the margin of that claim is the 0.83-1.09 spread above,
not a single number. The absolute 10 fps gate is not met on this renderer by any lane and is not what is
claimed; the site sightline itself measures 4.61 fps at `tier=full` on this base (`a11`; 3.33 fps on the
old base).

**The chain on the current base** (`a11`) — the loot and turn-in legs still close on real input, and the
kill leg is where §4b's cost lands:

```
bounty            'active' on arrival · 6.24 m walked up the lane under real W
Garrick           at the site, level 5, 190 hp · targeted with Tab (world-click fallback unused)
fight             36 swings, 3 combat.hit rows over 75.3 s of real auto-attack — and TWO player deaths
                  (both at Garrick with him on 51 hp, at 1.8 m and 1.6 m, 42.3 s and 74.2 s in).
                  L6 on 210 hp cannot win the fight as a four-body pull; killAll fallback, disclosed.
loot              ONE E at 1.6 m opened the corpse's window → the "Garrick's Head" tile was CLICKED
                  → head in the bag, no gm.addBag needed (gate f TRUE)
turn-in           Willem's dialogue DOM → Complete → status 'done' (gate g TRUE)
quiet shot        taken from the stand, camera 7.8 m from the body, player at 102.5, 57.7 —
                  the chat tail reads "Garrick's Head completed. / Bounty on Garrick Padfoot: ready
                  for turn-in."
```

So acceptance (b)'s loot-and-turn-in half is reproduced on the new base, and its kill half is not, because
§4b turned a designed solo bounty into a four-body fight that kills a level-6 volunteer twice. The
no-fallback chain record is the archived `a5` run above.

One scenario defect the after arm found about *itself*, and it was the real reason the chain did not
close: **the volunteer was dying.** The chat line I first blamed — "The Light returns you to the abbey
gate." — is `CombatSystem`'s **spirit release** (`Combat.ts:586-597`), not a quest travel; it fires when
the player dies and clicks Release, and it puts the body at `LANDMARKS.spawn` ≈ (-12, 52). The fight loop
never read `st.p.dead`, so after the four-body fight §4b creates killed the volunteer it measured a 120 m
gap to the mob, teleported the freshly released body back next to Garrick, and burned its budget
ping-ponging a corpse across the valley. That is what produced 6 hits in 75 s, the `killAll` fallback, a
loot window that never opened, and two `site_quiet_after_kill_after.jpg` files that showed the abbey well
(`a8`, `a9` — both still in this directory's history as the misdiagnosis' evidence). Fixed: deaths are now
detected, counted (`player_deaths_during_fight`, one row each with metres-to-mob and the body's
coordinates) and recovered from; the quiet shot is taken **before** the trip to Willem; and the shutter
waits on `state().camera`, because the frame is drawn from `game.camera` (`PlayerAvatar.ts:310`), a spring
that travels to the body, so `state().player` was never a sufficient precondition for a picture. None of
this makes gate `f` pass by decree — if §4b's extra body still kills the volunteer, the run now says so
with a death count instead of a mystery.

## 6 · Known limits, stated rather than discovered by the reviewer

* A player **can** walk through the terrace's 0.49 m face and stand shin-deep in it, because no prop in
  this game has a collider (see §2). Measured at boot on both arms, **no body that must be pulled alone
  stands inside the stone** — the closest outsider is 8.53 m off the deck and 8.13 m off the hull. Garrick
  himself is the intended exception (his home is 0.35 m off the deck's west kerb, inside the hut's roof
  line), and his and his linked thug's 7 m / 6 m roam circles do overlap the small deck, so a body can
  clip 0.49 m of stone face while pacing the doorway — the same overlap the plank camp already had, and
  the thing a prop collider would fix. Only the free player can get properly inside it.
* **The lane picket no longer patrols where the quest lane designed him to.** He is placed at 105.7, 51.5
  instead of 99.0, 47.2 by main's placement slide (§4b), which puts him 8.1 m from Garrick. That is a
  shared-data regression, not a property of the terrace, and it is reported rather than patched here
  because the row that causes it belongs to the vineyards lane.
* The hut's rear is banked 1.05 m rather than freed. Freeing it requires the character-grounding seam in
  `World.ts`, which this task does not own.
* **The sightline pictures contain Garrick and his thugs, on purpose.** No stand that frames this hut
  sits outside the camp's reach — the reach model and the three rejected stands are in
  `stand_survey.{ts,txt}` — so the shots are taken with health topped and the overlay dismissed, and
  each one records `hp_for_shot`, `player_alive_for_shot` and `nearest_mob`. `both_huts_wide_after.jpg`
  and `site_quiet_after_kill_after.jpg` are the quiet reads.
* The dressing (fire, bedroll, sign, banner, chest) is exactly what was already there, re-homed; the
  swap does not change the prop census of any tier, so the terrace and hut are visible at every tier
  the retired camp was.

## 7 · One thing this task cannot fix inside its ownership — flagged, not fixed

`src/world/landmarks/Vineyards.ts:166` (frozen for this worker) still places its own `garrick_shack` row at
**(96, 51)** — the same mesh, the same `rotY`. After this swap the valley therefore contains **two copies
of `garrick_shack.glb`, 12.04 m hull-to-hull**. `both_huts_wide_after.jpg` records it and
`telemetry.json` carries `in_frame.sibling_hut…` per sightline. The one-line follow-up belongs to the
vineyards lane: retire that row (its own header offers exactly that choice), or re-point it at
`defias_raid_camp.glb`. Left alone, the vineyards lane's two-structure reading survives as
"pressing hut on the lane + terraced shelter up the bank", which is defensible but repetitive.

**Status as of this rebase:** the coordinator ruled this resolved lane-side and retired the (96, 51) row,
but that commit (`387fd8d`) is **not an ancestor of `origin/main`**, so the merge base this lane was
rebased onto still carries the twin — verified by grep at `b2f86da`, and it is why `both_huts_wide_*`
still shows two huts on this branch. Nothing to do here; whoever integrates the lane will see the twin go
when `387fd8d` lands.
