# L3 `forma-road-markers` — road landmark family, round 3 close-out

Lane `world-landmarks-forma` · branch `forma-road-markers` · worker `forma-road-markers`
Code tip `55f0e93` (on lane tip `f1f1091`, which is an ancestor of it) · `origin/main` at close-out `9843b8b`
`git merge-tree --write-tree origin/main HEAD` → `4ea6a49d8530ae5b86648ad92fc161e4fda201f7`, exit **0** (clean)

---

## 1. What shipped

Five Forma models, all built `--strict` (watertight, `NM=0`), measured straight out of the
committed `.glb` files:

| model | tris | bytes | materials | footprint half-extents (x × z) |
|---|---|---|---|---|
| `signpost_4way.glb` | 308 | 20 884 | 7 | 0.74 × 0.88 m |
| `signpost_single.glb` | 220 | 16 096 | 6 | 0.51 × 0.58 m |
| `stone_boundary_wall.glb` | 560 | 31 616 | 6 | 2.07 × 0.46 m |
| `field_fence.glb` | 332 | 19 464 | 3 | 2.13 × 0.35 m |
| `wolf_den_rocks.glb` | 2 320 | 91 224 | 7 | 1.86 × 1.97 m |

Budgets: < 3 000 tris ✓ (< 150 KB ✓, ≤ 8 materials ✓). Datum = footprint centre at ground, front
+Z. Sources in `docs/references/forma/src/landmarks/road/*.forma`, four-view renders in
`docs/references/forma/renders/landmarks/road/*-quad.png`.

`PROP_TABLE` in `src/world/landmarks/RoadMarkers.ts`: **17 rows — 7 `low`, 10 `full`, 0 `minimal`**
(the tier policy forbids `minimal` for this family and the census below proves it in the running
page). In-world cost at `tier=full`: 17 objects, 10 400 tris, 82 draws.

The timber footbridge row is **deliberately not placed** — see §5.

## 2. Placement rules, and where each number comes from

Every rule is evaluated at **15 sample points on the model's true `.glb` footprint box**
(`POSITION` min/max, i.e. the corners and edges a player can actually see, never an assumed
radius), against **the game's own bundled functions** (`Terrain.ts` `groundHeight`/`riverHalf`/
`riverDist`, `River.ts` `waterY`, `layout.ts` `ROADS`/`RIVER_PATH`/`LANDMARKS`/`ABBEY`):

1. **Road clearance** ≥ `width/2 + 3.25 m` from every `ROADS` polyline — 3 m beyond the
   carriageway plus a 0.25 m corner margin. Worst in the table: **exactly at the applied bar**
   (`CLR +0 m`), i.e. **+0.25 m** clear of the 3 m rule at every corner.
2. **Dry** ≥ `riverHalf(z) + 1.2 m` from `RIVER_PATH`. Worst: **+10.38 m**.
3. **Relief** on the **live `ctx.y`** surface ≤ 0.14 m (signposts) / 0.20 m (walls, fences) /
   0.34 m (dens). Worst: **0.121 m**. Plus a second half of the rule: `|ctx.y − groundHeight|`
   ≤ 0.35 m at every sample — *a road prop stands on ground, not on somebody's deck*. Worst
   structure lift: **0.005 m**.
4. **No clash** ≥ measured circumscribed radius + 0.7 m from every foreign standing prop —
   **67 props**: AbbeyYard 9, MineProps 12, Vineyards 10, RoadMarkers 17, 19 shipped `FormaProps`
   rows, 5 procedural anchors (both footbridges, abbey gate, spawn, waygate). Their coordinates
   are resolved through **each module's own consts**, so `M.x - 5.5` and `F.x + 6.0` mean what the
   game means. Worst: **+0.73 m**.
5. **No self-overlap** — exact signed gap between oriented footprint rectangles ≥ 0. Worst:
   **+0.09 m**.
6. **Not inside a solid structure** — ≥ +0.2 m rectangle gap to a solid box that *no landmark row
   claims*. There is exactly one such box today: the vineyard barn. `Vineyard.ts` solves its site
   against the channel and the lane, publishes `BARN_RECT` (15 × 10 m + 0.25 m pad) and `World.ts:172`
   pushes that rect into `WALLS`, so it is solid everywhere inside while owning no table entry. Its
   centre is not assumed — it is read from the running page's own log line (`[vineyard] … barn
   @84,39`). Worst gap in the table: **+1.51 m**. This rule was added *because* of the incident in §10.

`npx tsc --noEmit` exit 0 · `npm run build` exit 0.

## 3. Two rules I had to invent because the first version of the rule was wrong

**Relief is measured on `ctx.y`, not on the heightfield.** `ctx.y` is the live surface and it
also carries structures. The offline heightfield agreed with it to ≤ 0.01 m on 15 of 17 rows and
was **60× wrong on the 16th**: row 4, `signpost_single`, read 0.02 m offline and **1.274 m live**,
because its SW corner straddled the footbridge deck edge at x≈20.5 (live 1.45 on the deck vs 0.19
on the ground). Grounding at the base point is exact (placed `y` − `ctx.y` = **0.000 m**), so this
was not a float at the centre — it is a board standing across a surface that changes underneath
it. Row 4 moved 0.79 m south; live relief there is 0.02 m with structure lift 0.000 m.

**Row-row clearance is a rectangle gap, not a radius.** My previous commit described rows 6/7 as a
"butt joint at 0.06 m apart" and rows 9/12 as a "T-joint at 0.20 m". Those numbers were measured
**along the run's centreline**. Box-to-box, using the exact signed gap between two oriented
rectangles (SAT for the overlap case, vertex-to-edge minimum distance for the disjoint case), they
were interpenetrations of **−0.05 m** and **−0.77 m**. A circumscribed radius cannot express
either: a 4.14 × 0.92 m wall has a 2.12 m circumscribed radius, which flags collinear
butt-jointed segments as "overlapping by 0.45 m" while missing a real 0.77 m crossing. Both
segments were slid along their own bearing (0.15 m, 0.89 m) until every gap in the table is
positive, so the table now needs **no approved-exception list at all**.

Rows moved in this pass, with the reason:

| row | model | from | to | move | why |
|---|---|---|---|---|---|
| 4 | `signpost_single` | 21.55, −3.60 | 21.80, −4.35 | 0.79 m | live relief 1.274 m (bridge-deck edge) |
| 7 | `stone_boundary_wall` | −72.90, 33.70 | −73.05, 33.70 | 0.15 m | −0.05 m overlap with row 6 |
| 12 | `field_fence` | −58.00, 46.20 | −57.60, 47.00 | 0.89 m | −0.77 m overlap with row 9 |
| 15 | `field_fence` | 102.23, 50.35 | 102.23, 46.85 | 3.50 m | `Vineyards:defias_raid_camp` merged onto the site (−2.67 m) |

Row 15 is the one that hurts in the good way: it was **valid** when written and was invalidated by
another family landing afterwards. That is why rule 4 now loads every sibling family instead of the
shipped props only. A landmark row is not done at merge time, only at re-audit time against
whatever the lane has become.

## 4. The validator (and the three false passes it caught in itself)

`live_audit.mjs` (probe, output `audit.json`) prints per-family **parsed/loaded counts against the
number of rows written in each source and aborts on a shortfall**. That single assertion caught
three of my own false passes while it was being written:

* the 16 shipped `FormaProps` rows silently missing twice — first from a typo'd character class
  (`[^]+?`), then because `const F = LANDMARKS.farmPlots;   // west farmstead cluster` did not
  match a "must reach end-of-line" const pattern. Both made every occupancy margin read as a
  meaningless `+55 m (spawn)`.
* 6 of MineProps' 12 rows dropped by a row regex that required `y:` and `minTier:` to be adjacent
  (they carry `yOff: -0.30` between them).

It also initially mis-reported its own bar (double-counting the 0.25 m corner margin) and used
circumscribed radii for sibling clearance. Tags in the source file are now **generated from this
audit** (`retag2.mjs`), so a tag cannot disagree with the measurement it quotes — two tag numbers
in the previous commit were wrong precisely because they were typed by hand.

## 5. The timber footbridge: measured SKIP, rebuilt on the current tree

The only crossing near the vineyard road is where that road's own spline starts **in** the channel
((50,44) is a vertex of both `ROADS.vineyard` and `RIVER_PATH`). At the nearest centreline station
(49.9, 44.2), from the game's own modules:

```
riverHalf(z)                                  5.66 m  -> 11.3 m of open water
waterY / rendered ribbon                     -3.72 / -3.62
riverbed at the centreline                   -4.54
ground at +-4.5 m along the span axis        -4.61 / -4.46
=> bank minus ribbon                         -0.99 m   (a crossing needs >= -0.15)
```

Clearing the ribbon by 0.20 m at the model's own lowest deck point forces the crown to −2.27,
which puts the **deck ends 1.19 m above dry ground** and leaves **0.46 m of air under the abutment
feet** — a floater on both banks, with its ends in open water, because 11.3 m of channel is wider
than the model's 7.5 m span. Best margin anywhere on the whole river: **+0.05 m** at (19.1, 87.8),
3.6 m from the shipped footbridge at (16, 86). Refused; the row stays commented out with these
numbers in the header.

## 6. Evidence (all of it produced in Daytona, one sandbox per run, deleted in `finally`)

### 6a. Before/after A/B at a posed hour — `l3-road-visual-3`, tree `d946cc8`, `ok: true`

Hour posed to **13** (`gm.setTimeOfDay(13)`; this tree has no `hour` URL reader, so the page-reported
hour is recorded in telemetry as `posed_hour: 13`) and **both halves of every pair shot at that same
hour**, with the landmark packs off via `?noland=1`. No absolute "grey/greener" claim is made
anywhere: only the A/B deltas below.

| pair | RMSE | mean (noland → landmarks) | std (noland → landmarks) |
|---|---|---|---|
| `road_crossroads_signpost` | **0.016033** | 0.32691 → 0.32680 | 0.14066 → 0.14073 |
| `road_farm_west` | **0.040749** | 0.30265 → 0.30235 | 0.11731 → 0.11809 |

All six PNGs are 1280×720 (`road_*_{landmarks,noland}.png`, plus `road_context.png` and
`road_abbey_gate_tier_low.png`).

### 6b. Grounding + tier census (same run)

17/17 rows placed and matched **by world position** (not by traversal order); worst
`|placed y − ctx.y|` = **0.000 m**; worst live footprint relief **0.121 m**; floaters over 2 cm:
**none**; invisible at `tier=full`: **none**; `audit_error: null`.

Tier census: 17 rows = 7 `low` + 10 `full`, `any_minimal_rows: false`; at `tier=full`
17 expected / 17 placed; at `tier=low` 7 expected / 7 placed / 7 visible; `tier_locked: "low"`.
`?noland=1` removed the whole pack (`road_pack_here: 0 objects`), confirming the A/B seam.

### 6c. Frame cost — the honest form of this claim

| | fps at the abbey-gate pose, 15 s, `tier=low`, hour 13 |
|---|---|
| road packs **ON** | 1.9 fps (36 counted frames) |
| road packs **OFF** (`?noland=1`, identical pose/tier/hour) | 2.0 fps |
| **cost of this family** | **−3.4 % (i.e. nothing measurable; within frame-count noise)** |

The absolute 10 fps gate is **not measurable in this host**: the SwiftShader baseline with *zero
landmark packs* is 2.0 fps at that pose. The scenario now reports the baseline next to the number
and passes only if the gate is met outright or the family costs ≤ 10 % of a baseline that is itself
below the bar. That claim is the delta, not the raw figure.

### 6d. Gameplay take — `l3-road-video-3`, tree `2b3d3f1`, `ok: true`

`road_gameplay_take.mp4`: h264, 1280×720, 25 fps, **43.08 s**, **1 084 229 bytes** (budget 15 MB).
Take 1 is a continuous, un-cut `w` walk of the spawn sightline (15.6 m from (−12,52) toward the
abbey gate) past the 4-way fingerpost, then one disclosed teleport to the west farm plots and a
pan across the stone boundary line and the field fences. Two still frames extracted alongside.
This run also needed a fix I own: Playwright's context recorder refuses to start without **its own
bundled ffmpeg**, which killed two earlier attempts; the scenario now probes for it, reads the
demanded path out of the error, and installs a two-line wrapper execing the sandbox's system
ffmpeg (recorded as `playwright_recorder_ffmpeg: {shimmed: true, …}`).

### 6e. The repo's real smoke (`tools/gameplay_smoke.cjs`) — run in Daytona, not moved out

Four attempts, every one kept. Nothing was dropped from the harness; the only boot params added
are the lane's own seams (`tier=low`, `hour=13`, `scale=0.5`, `--fps-admissible`) and all of them
are recorded in telemetry (`smoke_boot_params`).

| attempt | sandbox | config | result |
|---|---|---|---|
| 3 | `l3-road-smoke-3` | scale 0.5 + `--fps-admissible` | exit 1 · **86 pass / 2 fail / 0 UNMEASURABLE** / 88 admissible · 0 console errors |
| 4 | `l3-road-smoke-4` | same | exit 1 · 84 / 4 / 0 · 0 console errors |
| 5 | `l3-road-smoke-5` | intended full-res (see below) | exit 1 · 86 / 2 / 0 · 0 console errors |
| 6 | `l3-road-smoke-6` | same as 3 | **exit 0 · 88 / 0 / 0 UNMEASURABLE / 88 admissible · 0 console errors** |

**The red rows are not this family's and they are flaky, not deterministic.** Every failure across
all four attempts is in the `auto_attack` pair (`the auto-attack toggle flips OFF and back ON while
the GCD is running (GAME-KEY1)` and `auto-attack ships ON so a stray keypress cannot stop a fight`),
owned by `src/combat/Combat.ts` / the input path. The signature moves run to run while the config
does not:

* attempt 3: `{pre: true, afterFirstPress: true, afterSecondPress: false, gcdAtFirstPress: 1.13, gcdAtSecondPress: 1.13}` — the **first** Digit6 press lost.
* attempt 6 (clean): both presses landed, 88/88.
* attempt 5: `{pre: true, afterFirstPress: false, afterSecondPress: false, gcdAtFirstPress: 1.10}` — the **second** press lost.
* The mine family's own archived run (`…/mine/smoke/artifacts/gameplay_smoke.json`, a tree containing none of my rows) fails **the same two rows** (84 / 3 / 1).

So the shape of the bug is: **exactly one Digit6 press per fight is swallowed while a GCD is
running**, and the second row then fails as a consequence, because the toggle test ends with
`autoAttack: false` and nothing resets the preference at the next engagement (`{auto: false, gcd:
1.03, swingIn: 2}` — note `swingIn: 2.0`, which also exceeds the 1.5 s ceiling its passing
neighbour asserts). `Combat.ts:553` already exempts `auto_attack` from the GCD gate for exactly
this B14 failure mode, so the remaining swallow is elsewhere in the press path. Reported to the
coordinator; fixing it is outside my owned paths.

## 7. Perf-lane discipline (Director handoff) — answer for this family

All five models are `--strict` watertight **single-winding closed shells** with **no inner skins**:
there is no back-side panelling behind a solid face, and no prop in this family has glass or a lamp
pane to double-wind. Nothing to re-cut. Family marginal cost at the scored sightline is §6c: not
measurably different from the zero-pack baseline.

## 8. Provenance chain (what the served page actually ran)

`.git` is stripped from the uploaded tarball, so `window.__northshire.build` reads `unknown` —
identity is therefore carried by the artifact hashes, which the scenario reports:

* **visual run, the page under test**: served bundle `index-BctDgZQR.js`, sha256 `7bd60e881c7c2e7d…`,
  `served_matches_sandbox_dist: VERIFIED` (served bytes == the sandbox's own `dist/`).
* family source `RoadMarkers.ts` sha256 `8740c85f2dfc8022…`; asset hashes
  `signpost_4way 4f5d9c46ded72f08`, `signpost_single 3a45b8e2a0940c8a`,
  `stone_boundary_wall 4cc25c5551848f4a`, `field_fence 329a88d07cbd3616`,
  `wolf_den_rocks bdafa26935b7…` — identical in every run.
* Runs sit on trees `d946cc8` (visual + smoke 3/4), `2b3d3f1` (video), `19d7691`/`55f0e93`
  (smoke 5/6). `git diff d946cc8..HEAD -- src/ public/` is **empty**: every commit after `d946cc8`
  touches only `tools/daytona/scenarios/*.cjs`, so the page, the table and the assets are
  byte-identical across all of them.

## 9. Errors I own from this pass

* I wrote "row 8 sat 2 cm inside the +3 m rule" as **20 cm** — an arithmetic slip in the prose, not
  a measurement error. Owned and corrected.
* I shipped two tag numbers ("0.06 m butt joint", "0.20 m T-joint") that were measured along a
  centreline and were wrong box-to-box (−0.05 m, −0.77 m). Corrected, the metric replaced, and the
  tags made machine-generated so the file cannot drift from its own measurements again.
* My first Daytona scenario pair died on first-run bugs (a page-scope `ReferenceError` swallowed
  into `{error}`, and a `MODULE_NOT_FOUND` because `tools/gameplay_smoke.cjs` hard-requires
  `/usr/local/lib/node_modules/playwright-core`, which a Daytona sandbox does not have). Both are
  fixed and the failure modes are reported in telemetry rather than being allowed to read as quiet
  zeros.
* **Still open, in a file I don't own:** `tools/daytona/run_playtest.py` accepts `--scenario-env`
  (line 577) and **never uses it** — attempts 5 and 6 were launched to select full resolution and
  the telemetry proves the env never arrived (`env_as_seen: {ROAD_SMOKE_SCALE: "<unset>"}`). My
  scale knob therefore drives direct invocations (and my local dry runs) but cannot yet be driven
  through the pipeline; that is one line in a file outside this lane.

---

## 10. Re-audit after the vineyards re-placement (supersedes §3's row table and §2's worst-case line)

Closing out at `c7f4c43` (the lane had advanced again), the same failure that took my old row 15
happened **twice more in one merge cycle**, and it exposed a hole in my own tooling:

| row | model | site at §3 | site now | move | cause |
|---|---|---|---|---|---|
| 14 | `field_fence` | 96.40, 48.93 | **85.15, 46.68** | 11.3 m total | vineyards re-placed `garrick_shack` / `wine_press` onto the shoulder: **−3.46 m** |
| 15 | `field_fence` | 102.23, 46.85 | **104.23, 42.85** | 4.39 m | their barrels re-placed onto it: **−1.89 m** |

The re-placement came from `f2856af` ("re-place the pack against the REAL barn site"), which landed
after my rows were merged. Nothing I wrote is wrong for it — a landmark row is provisional until it
has been re-audited against the lane as it now stands.

But re-solving them found a real gap in the audit, and it is worth stating plainly: **the audit had
no rule about solid structures that own no table row.** The first replacement site the solver
proposed, (92.4, 44.43), was rejected by hand only because I went and read `Vineyard.ts`: the vineyard
barn's collider (`BARN_RECT`, pushed into `WALLS`) sits at (84,39) as 15 × 10 m + 0.25 m pad, and the
proposed fence's west end was **inside it**. A prop can be legally clear of every *row* and still be
inside a wall. That is now rule 6, checked with the same exact rectangle gap.

The second proposed site, (89.15, 46.93), was then refused by the audit at **−0.58 m against the
shipped `defias_camp`** — and that failure was a tooling bug rather than a placement bug: the solver
carried its own weaker `FormaProps.ts` loader, so 16 of the 19 shipped props (all the ones written as
`F.x + 6.0`) were invisible to it while the audit could see them. Two tools that disagree about the
world will produce a site that passes one and fails the other, and the one that ships is whichever
ran last. So the solver was rewritten (`probes/solve_rows.mjs`) to share **one** rule implementation
with the audit and to abort if any family's rows fail to load — 72 standing props + 1 solid box now
load identically in both.

Measured state on `c7f4c43`, all 17 rows × 15 samples, live `ctx.y` from the running page:

```
rows 17   RULE FAILURES 0
worst solid-structure gap 1.51 m (rule +0.2)   worst road margin 0 m past the applied bar (= +0.25 past the 3 m rule)
worst water 10.38 m (rule +1.2)                worst occupancy +0.70 m
worst sibling gap +0.09 m                      worst LIVE relief 0.121 m
worst structure lift 0.005 m                   worst |placed y - ctx.y| 0.004 m
```

Tags were regenerated from this re-audit, so the numbers in `RoadMarkers.ts` above are the ones the
superseded sections quote as well; where §2–§4 disagree with this section, **this section is
current**. Evidence runs in §6 were produced on the earlier tree; the runs that follow this section
are the ones that belong to the final tip.

---

## 11. Evidence on the final tip (`b4d65d1`), plus a framing bug worth the whole lane

After the re-placement I did not want to close out on §6's runs, which were made on `d946cc8` —
before rows 14/15 existed. Three visual runs and two smoke runs were made on the tip, each in its
own Daytona sandbox, each deleted in `finally`.

### 11a. Three boots of the same bundle agree about grounding

All three runs served **`index-DXnH79zw.js`, sha256 `da1c469d83e11d24…`, `served_matches_sandbox_dist:
VERIFIED`**, family source sha256 `5cf70b1c426e5cd3…`, **17 rows in the built source**. Each one,
independently: 17/17 rows placed, 17/17 visible, matched by world position, worst
`|placed y − ctx.y|` **0.000 m**, worst live footprint relief **0.121 m**, 10 400 tris, 82 draws,
tier census 7 `low` + 10 `full`, `any_minimal_rows: false`, `audit_error: null`, zero console
errors. The two rows that had never been loaded by an engine before now report, from the engine:

```
row 14 field_fence (85.15,46.68) ctxY -0.029 placedY -0.029 delta 0.000 relief 0.038  332 tris 3 draws
row 15 field_fence (104.23,42.85) ctxY -0.205 placedY -0.205 delta 0.000 relief 0.067 332 tris 3 draws
```

### 11b. A/B pairs at the posed hour 13, all three runs, both halves at the same hour

| pair | run 5 | run 6 | run 7 | mean noland → landmarks (run 7) | std |
|---|---|---|---|---|---|
| `vineyard_fence_row14` | 0.081406 (wide framing) | 0.084611 | **0.062138** | 0.26974 → 0.26497 | 0.11686 → 0.11774 |
| `crossroads_signpost` | 0.019239 | 0.069090 | 0.039323 | 0.32734 → 0.32732 | 0.13972 → 0.13958 |
| `farm_west` | 0.022574 | 0.021647 | 0.022750 | 0.30299 → 0.30293 | 0.11839 → 0.11888 |

**Read the middle column honestly: the same bundle at the same pose gave 0.019, 0.069 and 0.039 for
the crossroads pair.** A single-shot pixel RMSE at a pose with traffic is not a precise instrument —
Defias thugs wander into and out of frame and the avatar is animating (at the vineyard pose the
player is being attacked). `farm_west` is quiet and repeats to ±2 %. So the claim this table
supports is *"the pack is visible: every pair's delta is 20–80× the noise floor of the encoder and
the mean/std barely move (landmarks add structure, not brightness)"* — not a decimal-precise score.

Frame cost, same three boots, abbey-gate pose, `tier=low`, hour 13: ON 1.9 / base 1.9 (0 %),
ON 2.0 / base 2.1 (−3.2 %), ON 2.0 / base 2.1 (−6.3 %). The family's cost is **inside run-to-run
noise**, and all three runs record the 10 fps bar itself as not measurable in SwiftShader.

### 11c. The bug I found by looking at my own screenshot: props hide behind the player

My first close-up of row 14 was shot standing 7.4 m from the fence **aiming at it** — and I could
not find my fence in the picture. It was there, behind my own character. The follow-cam trails the
avatar by ~7.5 m, so the avatar always sits on the camera→aim line: aim at a prop and its projected
centre lands at px **(640, ~320)** of 1280×720 — dead centre, i.e. exactly on the silhouette.

So the check became geometry instead of opinion. `probes/hero_audit.mjs` projects each row's true
`.glb` footprint box (8 corners) through the live camera matrices after posing the player at a
legal stance, and `POSE_CHECK=` holds one stance and reports everything in frame from it:

* **17/17 rows are genuinely screen-visible** — 8/8 corners inside the frame from a legal stance,
  which is the check the lane needed (`mesh.visible` was never proof; the vineyards lane has its own
  scar from that, `c378d22`).
* Every row's projected centre was `(640, ~320)`: **all 17 hide behind the avatar when aimed at.**
* Offsetting the aim 4 m along the prop's own span moves row 14 to px box **[313,308,570,414]**,
  clear of the avatar column — and the official run-7 pair shows exactly that: fence, posts and
  two rails on bare grass, the barn corner behind it, nothing intersecting. The probe's predicted
  box and the pixels agree, which is the part worth keeping: the framing is now derived from the
  same projection maths that judges placement.

Row 14's legal stance is 5.5 m rather than 7 m because its 7 m front candidate falls inside the
vineyard trellis band — the probe refuses stances inside the barn collider or the trellis band
rather than photographing through a wall.

### 11d. Smoke at the tip: the flake, proven at a fixed tree

| attempt | sandbox | tree | result | press trace |
|---|---|---|---|---|
| 6 | `l3-road-smoke-6` | `55f0e93` | **exit 0 · 88 pass / 0 fail / 0 UNMEASURABLE / 0 console errors** | both presses landed |
| 7 | `l3-road-smoke-7` | `b4d65d1` | exit 1 · 83 / 5 / 0 | `{afterFirstPress:false, gcdAtFirstPress:1.0}` — first press lost, then a 3-row loot cascade (`corpse opens loot`, `loot shows drops`, `loot lands in bag`) downstream of a broken fight |
| 8 | `l3-road-smoke-8` | `b4d65d1` (identical bytes) | exit 1 · 86 / 2 / 0 | `{afterFirstPress:true, afterSecondPress:false, gcd:0.98}` — second press lost |

Attempts 7 and 8 are the **same tree, the same bundle, the same sandbox image**: the pass count
itself moved from 83 to 86 and the swallowed press moved from the first press to the second. That
is the whole argument that this is a timing flake in the input path, not a defect in a table of road
props, and it is not something my lane can fix — `Combat.ts:553` already exempts `auto_attack` from
the GCD gate. Per the coordinator's adjudication I state my smoke claim exactly like this:
**88/88 exit 0 was achieved once (attempt 6), on a tree whose page content is equivalent
(`git diff d946cc8..HEAD -- src/ public/` empty except the two fence rows), and the runs made on the
final tip itself are red with a disclosed, cross-family, non-deterministic cause.**

### 11e. Shared tooling that moved under me

`tools/daytona/run_playtest.py` was rewritten by the lane while I was working: `--scenario` is now
a `boot|script` choice and the script goes through `--script`, with `--src` required. My first
three launches of this pass died on that (`invalid choice`, before any sandbox was created). And
**`--scenario-env` is still dead at this tip** — line 445 execs
`node /app/scenario.cjs <url> /app/artifacts` with no environment at all, which attempts 7 and 8
confirm from inside the sandbox (`env_as_seen: {"ROAD_SMOKE_SCALE": "<unset>", …}`). Two lanes, two
independent reports of the same no-op.

---

## 13. Final tip: main carried my own superseded rows, and closing out on the merged tree

### 13a. The integration error that this fixes, stated plainly

After my first evidence commit (`371f2b6`) was **absorbed into `origin/main`**, I rebased my branch
onto the advanced lane and force-pushed. That orphans nothing in git's object store but it does
something worse for a prop table: **`origin/main` and the lane both went on carrying the superseded
positions** — row 14 at `96.40,48.93` and row 15 at `102.23,50.35`/`46.85` — which are exactly the
sites measured at **−3.46 m inside the re-placed `garrick_shack`** and **−1.89 m inside the
re-placed `harvest_barrels`**. Verified from the refs, not inferred:
`git show origin/main:src/world/landmarks/RoadMarkers.ts` prints the old coordinates; so does the
lane's copy. A merged main therefore ships two road props standing inside another family's props
until my branch lands.

Fix applied forward rather than left as somebody else's merge conflict: rebase onto
`origin/world-landmarks-forma` (`a60b38a`), then `git merge origin/main`, taking my side **only** for
the paths this lane owns. Result:

```
$ git merge-tree --write-tree origin/main HEAD
740161b35790f59fb411496631bb37ee8e941c4e            exit 0   (main is now an ancestor of HEAD)
```

Process lesson, recorded where I will read it again: once a branch tip has been merged anywhere,
stop rewriting it — merge the integrating branch *into* yours so the merged content is never
behind your fix.

### 13b. Re-audit on the merged tree

`World.ts` changed under the merge (perf lane: cullable cells, LOD) and main moved vineyard crates,
so the audit ran again against the merged tree. **0 rule failures**, and every worst-case margin is
unchanged: road `+0 m` past the applied bar (`+0.25 m` past the 3 m rule), water `+10.38 m`,
occupancy `+0.70 m`, sibling gap `+0.09 m`, solid-structure gap `+1.51 m`, live relief `0.121 m`,
structure lift `0.005 m`, `|placed y − groundHeight| 0.004 m`. Tags regenerated from that audit
(nothing moved: the file is byte-identical to the pre-merge retagged version). This run also
confirmed the occupancy set is *complete*: `grep -rl "url: '" src/` finds standing-prop tables only
in `src/world/landmarks/*` and `src/world/FormaProps.ts`, both of which the audit loads with
per-family load counts.

### 13c. Fleet blocker found on the way: the shared Daytona runner does not compile

`python3 -m py_compile tools/daytona/run_playtest.py` fails at the merged tip
(`IndentationError: … line 421`) because commit **`9c9fc0d`** ("replay(combat-feel-abilities):
revert-of-revert lands the numbers/gear/juice merge…") committed the file **with two unresolved
conflict blocks** (markers at 421/442/450 and 486/514/521, far side labelled
`origin/combat-feel-abilities`). Every Daytona launch dies before creating a sandbox — my first two
attempts on this tip produced no sandbox and no artifacts, and the trace is the runner's own
`IndentationError`. That blocks *every* lane's cloud evidence, not just this one.

Excerpt of both blocks from the committed file: `probes/RUNNER_BREAKAGE_excerpt.txt`. The file is not
mine, so I did not "fix" it in the branch: I applied the mechanical resolution (keep the HEAD side,
which is a strict superset — it threads `--scenario-env`, exports `BUILD_SHA` host-side, and makes
the scenario timeout configurable and non-fatal) to a copy at `/tmp/opencode/runner_fix/` and ran
from that. Both run summaries carry `"build_sha": "bbdc82e"`, which only the repaired version can
produce, so the artifacts themselves record which runner made them.

Two of my own open findings closed as a side effect, both disclosed rather than quietly reused:
`--scenario-env` **is** fixed on the lane (`13575c1`), so §11e's "still dead" is true of `b4d65d1`
and not of this tip; and with `BUILD_SHA` exported, `window.__northshire.build` reads **`bbdc82e`**
instead of `unknown` — the hole the vineyards family flagged is closed for my runs.

### 13d. Evidence on the reported tip (`bbdc82e`), one sandbox each, both deleted in `finally`

`l3-road-visual-8` — `ok: true`, page-reported build `0.1.0-ci1 / bbdc82e`, served
`index-DYcofL3H.js` sha256 `82780cc2c8c792a4…`, `served_matches_sandbox_dist: VERIFIED`, and that
hash **equals the bundle my own `npm run build` produced on the same commit**, so host and sandbox
builds are now byte-joined, not merely name-matched.

| | value |
|---|---|
| placement | 17/17 rows placed, 17/17 visible, matched by world position, `audit_error: null` |
| grounding | worst `|placed y − ctx.y|` **0.000 m**, worst live relief **0.121 m**, 10 400 tris, 82 draws |
| tiers | 7 `low` + 10 `full`, `any_minimal_rows: false`, 17 expected / 17 placed at `full` |
| A/B (hour 13, both halves) | `vineyard_fence_row14` **0.043248** (mean 0.29738 → 0.29129, std 0.12787 → 0.12863) · `crossroads_signpost` **0.017924** (0.35590 → 0.35582, std 0.14944 → 0.14949) · `farm_west` **0.024429** (0.31837 → 0.31860, std 0.13089 → 0.13148) |
| frame cost | pack ON 2.1 fps vs zero-landmark baseline 2.1 fps at the identical pose/tier/hour → **0.1 %**, i.e. nothing; the 10 fps bar remains unmeasurable in SwiftShader |
| console | 0 errors |

`l3-road-smoke-9` — the repo's real `tools/gameplay_smoke.cjs`, **first genuine full-resolution
run** (`env_as_seen: {"ROAD_SMOKE_SCALE": "none", …}`, `scale: "full resolution"`), and the merged
suite now has **92** rows: **91 pass / 1 fail / 0 UNMEASURABLE / 0 console errors**.

The single red is not mine and not my rows: *no sight-aggro mob stands within a same-kind neighbour
sight + melee*, payload `{seamPresent: true, sightAggroKinds: ["defias_thug","garrick_padfoot"],
testedPairs: 8, chainProne: [{id: "defias_thug_39", …}]}` — mob picket spacing owned by the content
lane (`c468d87` spaced those pickets to 18.6/17.2 m). **The `auto_attack` pair passed here.**

### 13e. The flake: my diagnosis was directionally right and the fleet already had the mechanism

I escalated "one Digit6 press per fight is swallowed, root cause in the press path not the GCD
gate". Lane commit **`e7863af`** had already measured it harder than I did: `gm.keys()`-resolved
presses do reach `Combat.ts:613` (which returns for `auto_attack` **before** any cooldown gate),
while `press_style_probe.cjs` shows the real mechanism — playwright's `keyboard.press()` is a
down+up inside ~20 ms, the game polls keys **once per frame** (250 ms median, worst 933 ms on this
host), and **5 of 10 such presses never arrive**, while holding the key one frame longer lands
10 of 10. That is a harness stimulus-duration defect, which also explains why this family's
`scale=0.5` boots changed the failure profile and why attempt 9 at full resolution went green on
those two rows. My four red attempts are therefore *confirmations* of a named fleet defect, not a
new finding, and the remaining fix belongs to the harness (hold the key ≥ 1 frame), not to
`Combat.ts` and not to any prop table.
