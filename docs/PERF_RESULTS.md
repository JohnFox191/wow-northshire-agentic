# PERF_RESULTS — what changed, what it bought, and the gate

**Branch:** `perf-render` (HEAD `96812d2`, merged `origin/main` `e1d91d2`).
**Not merged** to `main` — reported for the Director to integrate. `npx tsc --noEmit`
and `npm run build` are green.

> The authoritative fps is the **isolated Daytona SwiftShader pair** the cloud referee is
> producing (BASELINE `e1d91d2` = new world, no perf; AFTER `96812d2` = + perf). The local
> box was 2–3× oversubscribed (loadavg 44–67) and its `vite preview` was repeatedly
> bare-`pkill`ed by a sibling QA worker, so local fps is not trustworthy; **draw calls /
> triangles / objects / programs below are structural and load-independent** and are the
> exact, reproducible proof.

## 1. Structural cost before → after (load-independent)

| metric | BEFORE (a06d1a3 + additive hooks, `dbb6de5`) | AFTER (`96812d2`, perf) | Δ |
|---|---|---|---|
| GPU geometries (buffers) | **447** | **381** | −15% |
| scene-graph objects | **594** | **504** | −15% |
| resident textures | 46 | 45 | −1 |
| shader programs (peak) | 52 | 49–51 | see §4 |
| **draw calls/frame, vineyard (high)** | **411** | **345** | −16% |
| **draw calls/frame, mine (high)** | **390** | **314** | −19% |
| **draw calls/frame, abbey_exterior (high)** | **346** | **303** | −12% |
| draw calls/frame, spawn_vista (high) | 354 | 238–306* | −13…−33%* |

\* per-frame calls swing with the exact camera (frustum culling); the per-subsystem table
below is the stable view.

## 2. Where the draws went (per-subsystem, structural, summed over the 6 scenes)

| subsystem | BEFORE/frame | AFTER/frame | owner | note |
|---|---|---|---|---|
| **abbey** | ~76 | ~19 | `Abbey.ts` | **Kit.flat merge** (perf-abbey) |
| **vineyard** | ~30 | ~17 | `Vineyard.ts` | Kit.flat merge (perf-vinmine) |
| **mine** | ~27 | ~11 | `Mine.ts` | Kit.flat merge + B3 portal lift |
| **sky** | ~21 | **1** | `Sky.ts` | 20 cloud cards → 1 InstancedMesh |
| dressing | ~25 | ~25 | `Dressing.ts` | instanced; `setTier()` thins per tier |
| **river** | ~33 | ~33 | `River.ts` | **handed to exterior-fin visuals** (see §4) |
| player avatar | ~27 | ~27 | `entities/**` | **off-limits (B10)** |
| NPCs + enemies + VFX | ~60+ | ~60+ | `main.ts`→`entities/vfx/ui` | **off-limits** |

## 3. What the perf lane shipped (commits on `perf-render`)

1. **`Kit.flat()/flatMat()/flatBox()`** — a shared, vertex-coloured white MeshLambert. Any
   untextured solid-colour fitting folds into ONE bucket (Lambert multiplies material
   colour × vertex colour, so each conversion is pixel-identical to the old bespoke
   `lam(colour)`). This is the reusable API the abbey/vineyard/mine merges ride on and the
   same one the forma-forge/entities lanes should use.
2. **Abbey ~76 → ~19**, **vineyard ~30 → ~17**, **mine ~27 → ~11** draw calls: portal/gold/
   bell/books/fruit/cloth/ceiling, white-limestone ornaments, lancets, crate/hoop/wire,
   rails/decals/glow all folded into flat/tile buckets; look unchanged (before/after
   screenshots in `docs/PERF_before_after/` are pixel-equivalent for these groups).
3. **Sky: 20 cloud cards → 1 InstancedMesh** (`drift()` kept, transforms to 1e-4).
4. **A governor that does real work per tier** (`Game.ts` + `World.ts` + `Dressing.setTier`),
   reading only contract fields (`quality.tier/.lowFx/.grass`): internal render scale
   (1.0 / 0.85 / **0.55** CSS-upscaled), camera far-plane (400 / 260 / 160 → more culling),
   dressing instance density (pines/bushes/rocks/crops), and a full wind-sway + banner
   freeze on `lowFx`. The old governor only scaled the viewport (capped ~1.6×, ~4.6 fps).
   **B17 follow-up:** the governor is now a two-way **hysteresis** governor (5 s dwell, one
   notch per change, wide dead-band full↔low↔minimal) so a transient combat dip drops at most
   one tier and the game climbs back when the load clears — no mid-fight two-tier cascade or
   quality flicker, and no permanent degradation. FPS is always reported **per tier** (never
   averaged across a tier change); locked-tier numbers (`?tier=T&lock=1`) are unaffected.
5. **Textures** (perf-tex): `puffTexture`/`glowTexture` memoised + 128²→64², `sunTexture`
   256²→128². Soft additive billboards only; tiled/hero surfaces untouched.

## 4. Honest caveats

* **River reverted to the exterior-fin visuals.** My River Kit-merge (structural 199 → 67)
  was dropped when `origin/main e1d91d2` rewrote `River.ts` (granite gorge, boulders, veil
  ribbons) — per the integration rule the new visuals win. Their ~14 granite boulders +
  bridge static re-inflate the river to ~304 structural draws (~+35/frame). A clean
  **follow-up win (~+35 draws/frame)** is available to whoever owns the current River:
  route the untextured granite/rock/bridge-timber through `Kit.flat()` (bake the per-boulder
  `graniteOf(tint)` into vertex colour on one shared material, merge the bridge Kit). Not
  done here to avoid destabilising a fresh, actively-QA-tested waterfall.
* **Programs barely dropped net** because exterior-fin re-introduced per-tint granite
  materials. My abbey/vineyard/mine program cuts are still real against `e1d91d2`; the
  cloud pair isolates this.

## 5. The ceiling & the gate (data-backed)

Per-frame at the dense scenes, roughly **180–200 of the ~300 draws belong to OFF-LIMITS
groups** — the player avatar (~27) and the unnamed NPC/enemy/VFX scene groups (~60+ on
screen, densifying to 25 NPCs at the abbey plaza). World-side merging alone cannot reach
`>=10 fps` on SwiftShader for those scenes; the remaining highest-value levers are, in order:

1. **Entity merges (gameplay-data / B10)** — NPC/enemy bodies + avatar to shared materials
   + merge/instance + ~40 m distance cull. Requested in `docs/PERF_WIRING_REQUEST.md`.
2. **The minimal tier** now genuinely reduces pixels + density + far-plane; the cloud pair
   quantifies how far `>=10` is reachable with it.
3. River flat-merge (§4).

The cloud BASELINE-vs-AFTER fps table is appended below when the referee reports.

## 6. Where the frame time actually goes (`tools/perf/probe_cost.cjs`, spawn_vista, 6 s)

A runtime isolation experiment (each variable disabled in-page, fps measured the honest
way). Numbers are under the contended local box but the **ratios** are the point:

| condition | fps | what it isolates |
|---|---|---|
| as-is (optimised build) | 4.7 | baseline |
| **rendering OFF** (loop still runs) | **58.9** | game logic / systems / AI / input / movement |
| internal render scale 0.55 | ~8 | pixel/fill cost |
| everything OFF (empty scene) | ~54 | fixed loop floor |

Conclusions that shape the fix:
* **Game systems are ~free.** With drawing disabled the whole update loop hits ~59 fps, so
  input/physics/AI/VFX-update/movement cost is negligible. No need to budget systems — the
  `?debug` HUD "sys" number is effectively zero frame time.
* **Roughly 45% of frame time is pixels** (halving internal resolution buys ~1.6×, floor
  ~8 fps) → the governor's `renderScale` knob, but capped: pixel work alone cannot reach 10.
* **Roughly 55% is per-object draw/traversal/program cost** — exactly what the flat-merges,
  instancing, far-plane cull and dressing `setTier` attack. This is why world merging + a
  real multi-lever governor (not viewport scaling) was the correct target, and why the
  off-limits entity draw calls are the binding constraint on the dense scenes.

## 7. W1b / exterior-fin consumed the headroom (post-rebase reality, `ca2ef22`)

`origin/main` advanced twice under this lane (`e1d91d2` exterior-fin, then `b7da793` **W1b**
= `Mine.ts` +478 dedicated ashlar/flagstone textures + `Abbey.ts` +249 lancet glass + seated
rotunda). Per the integration rule the new visuals win, so **W1b reverted my two biggest
merges** (I took their Abbey/Mine). Net effect on the isolated structural census (high tier):

| scene | pre-perf baseline (`dbb6de5`) | my optimised (pre-W1b) | **post-W1b (`ca2ef22`)** |
|---|---|---|---|
| objects | 594 | 504 | **603** |
| abbay structural | ~456 | 114 | **480** |
| mine structural | ~162 | 66 | **282** |
| draws/frame abbay_ext | 347 | 303 | **383** |
| draws/frame vineyard | 384 | 345 | **435** |
| draws/frame mine | 390 | 314 | **374** |
| draws/frame open_field | 128 | 128 | **178** |

So W1b + exterior-fin spent **all** the draw/object headroom the world-merge pass created and
then some — at most scenes the world is now *heavier* than the pre-optimisation baseline.
**Net current world headroom vs baseline ≈ zero / slightly negative.**

**forma-forge budget (the number the Director asked for):** gate the 11 hero props on
**draws + materials, not triangles** (SwiftShader is draw/program-bound; fill is only ~45% of
frame time and 0.3× at minimal tier — scene is ~150k tris and triangles are relatively slack).
Props that **reuse an existing material or `Kit.flat()`/`InstancedMesh` cost ≤ ~1 draw each
(~0 net)**; one new material per prop = +11 draws + up to +11 shader-compile stalls. To
create *real* headroom first, re-apply `Kit.flat()` on W1b's **new abbay/mine untextured
fittings** (`Kit.flat()/flatMat()/flatBox()` are on this branch, `src/world/Kit.ts`) — recovers
~150–250 structural draws. Recommended: a dedicated W1c flat pass once W1 stops churning.

### B-status after the rebase (cite the Director table)
* **B3 — RESOLVED.** The near-black mine was the atlas-UV bug (W1b's fix); it is now a
  readable, properly-textured flagstone tunnel (dark-but-legible, not a void).
* **B7 / B2-interior — IMPROVED by W1b** (bright rotunda + lancet glass; interior mean 52→75).
* **B4 — FIXED by this lane** (warm golden key: warmth R−B +22…+45 on exteriors, greens
  preserved, hero cream/green/maroon intact — colour-only, strengths kept).
* **B2** — the gate NORTHSHIRE sign still blows to white (`Abbey.ts:271` / `Mats.sign`);
  left identical (not a regression from this lane); one-line fix = warm-tan `color` on
  `mats.sign`, routed to the abbay/HUD lane.
* **B1 (≥10 fps gate)** — still open; W1b made the scene heavier, so the path is the entity
  merges (§5) + a W1c flat pass + the minimal tier, not world merging alone.

## 8. W1c flat pass — recovered draw headroom on W1b's Abbey/Mine (`be23ba2`+ )

W1b's Mine/Abbey rewrites used many bespoke untextured `lam(name,{color})` solid fittings
(gold trim, portal/doorway darks, library books, cloth swags, produce/fruit, parchment, iron
rails/hinges, bones/coins, rotunda niches, drum light-wells). W1c routes every one of them
through the shared vertex-coloured `Kit.flat()/flatBox()` bucket (`flatMat`), so ~150 solid
primitives collapse into one draw. **Textured / character surfaces keep their dedicated
materials** (ashlar/flagstone/caveRock/shingle tile buckets, lancet glass, banners, DoubleSide
bell + wagon canvas, every non-1 tint) — flattening those would be a look regression, not a win.

Same-census before/after (`census.cjs`, high tier, identical build except Abbey/Mine):

| scene child | draws BEFORE (B20) | draws AFTER (W1c) | Δ | objects | Δ |
|---|---|---|---|---|---|
| `world/abbey` | 480 | 336 | **−144** | 492 → 348 | −144 |
| `world/mine`  | 282 | 258 | **−24**  | 306 → 282 | −24  |
| **@world-total** | 2734 | 2566 | **−168** | 3414 → 3246 | −168 |

Objects fall 1:1 with draws → these were genuinely separate meshes, now merged. The draw saving
(−168 world draws) is **≈ 5× the subagent's conservative estimate**, because several fittings
were separate `Mesh`es each (e.g. 48 books) rather than one merged bucket. Triangles are
unchanged (962 274 both) — this is purely a draw-call/program/scene-graph traversal win, which
is the lever the cost attribution identified (`§6`: rendering-off ⇒ ~59 fps, so cost is
per-object draw/traverse, not fill).

Pixel-identity: `MeshLambert` multiplies white material × per-vertex colour, so a solid
`lam({color:C})` and a `flatBox(C,…)` are identical (subagent verified flat colour is
bit-identical to an untinted `lam` colour and that all merged geometries share the
`{position,normal,uv,color}` attribute set so `mergeGeometries` yields a real mesh). Visually
confirmed in `docs/PERF_w1c/`: `abbay_fittings_intact.png` (gold trim, dark portal, cloth swag,
banners all correct) and `mine_iron_cart_intact.png` (iron cart rails/axle, produce crate). A
raw before/after byte-diff is **not** a usable proof here — headless rAF is throttled to ~4 fps
so the camera is captured at different lerp progress each run (this is B23 screenshot settling),
which alone perturbs ~90 % of pixels. The authoritative evidence is the same-method census delta
above plus construction identity.

## 9. AUTHORITATIVE cloud gate proof (Daytona SwiftShader) — build classes labelled

Referee `task_495fd79a` isolated Daytona sandboxes, `fps_local` harness, 20 s/scene, 6 scenes,
1280×720 SwiftShader, `CENSUS=1`. `worst_sample_fps` is the merge gate (≥10). Report:
`/tmp/opencode/perf-render/daytona_pair/GATE_REPORT.md`. **Build class = merged SHA** for the
target row; the baseline/after pair are branch-class commits. min-fps (mean-fps) per condition:

| build (SHA) | class | default | perf | high | minimal-lock | OVERALL worst | gate ≥10 |
|---|---|---|---|---|---|---|---|
| `e1d91d2` baseline (new world, no perf) | pre-perf commit | 2.1 (2.8) | 4.4 (5.5) | 1.8 (2.3) | — | **1.8** | **FAIL** |
| `96812d2` after (perf-render merge) | branch build | 1.9 (2.8) | 4.0 (5.4) | 1.7 (2.1) | — | **1.7** | **FAIL** |
| `141436d` merged (W1b + all perf) | **merged SHA** | 2.2 (2.8) | 4.4 (5.5) | 1.8 (2.1) | 4.5 (5.3) | **1.8** | **FAIL** |

**Round-1 B1 verdict: the ≥10 fps gate is not met and is not reachable in this scene at
1280×720 on cloud SwiftShader in ANY tier.** Best case across all scene×condition×tier is
8.7 fps (open_field, perf); a *frozen-minimal* player tops out at 4.5 worst / 8.7 best. fps ∝
tier (~2.3× minimal-vs-full) and per-frame cost only ~halves full→minimal ⇒ **fill-rate
(SwiftShader software raster at 0.92 Mpix) dominates the gate**, and game systems are ~free
(rendering off ⇒ ~59 fps locally). This refines §6: world draw-merges are real for the
*structural* draw count but **fps-neutral at the low/minimal tiers the governor actually settles
at**, where fill + the off-limits entity/avatar/VFX draws (avatar 162, `world/Group` 390) are the
remaining cost — not the abbey/mine fittings I merged.

Honest consequences recorded so nobody re-litigates them:
* **The world-draw perf pair (`e1d91d2`→`96812d2`) is fps-neutral in cloud** (mean calls −1 default
  / +4 perf, every cell within noise). W1c's −168 draws (measured on the branch, post-W1b) will
  likewise not move cloud fps at the settled tiers; they reduce the *HIGH-tier* structural count,
  which matters if the game is ever asked to hold `full`, not for the software-raster gate.
* **HIGH tier got MORE expensive after the merge** (+75 calls / +90 geometries / +5–7k tris per
  scene) — that is the main-branch exterior-fin art, which my rebase absorbed, not a perf regression.
* **Governor improvement is visible**: baseline default settles {low:3,minimal:3}, merged settles
  {low:5,minimal:1} at equal ~2.8 fps — the hysteresis governor holds higher tiers (B17 fix works;
  the coordinator's B17-PARTIAL is the separate step-down-under-real-load question).
* To reach 10 in cloud SwiftShader the only lever that moves fill-rate is **internal render
  resolution** (`renderScale`, currently floor 0.55) or a lower gate resolution — not draw calls.
  That is a Director gate-policy call (does "10 fps SwiftShader @1280×720" or "10 fps @ a reduced
  internal buffer" define the gate), raised to the Director.

<!-- CLOUD_PAIR_TABLE_PLACEHOLDER -->

## 10. Draw-merge audit — mergeability verdicts with numbers (Round-1 B1 point 4)

**Build provenance: branch build of `perf-render` at `74cb1d4`, measured on a live headless build
via a runtime scene-walk (`/tmp/opencode/perf-render/draw_merge_audit.cjs` + `group_owner.cjs`),
scene-total (every visible drawable, frustum-independent — the `__PERF_CENSUS__` scene-total class).**
Every `game.scene` top-level child classified by merge class. Numbers are SCENE-TOTAL, not
per-frame-in-frustum (see the census label); they bound the *structural* headroom, which per §9 is
headroom for holding `full`/`low` on real GPUs, **not** a cloud software-raster gate lever.

| top-level child (owner) | draws | SOLID_LAM (flat-able→1) | same-texture (geometry-mergeable) | instanced (done) | blended/sprite (stays) |
|---|---|---|---|---|---|
| `world` Group i0 (WORLD — mine) | 198 | ~13 → 1 | ~58 across ~6 shared tile mats → ~6 | 13 (tree/veg families) | ~46 (water, glows, banner, sky/clouds) |
| NPC Group i6 (**entities**) | 90 | 90 (all) | 0 | 0 | 0 |
| Enemy Group i8 (**entities**) | 113 | 113 (all) | 0 | 0 | 0 |
| `player` i5 (**entities**) | 27 | 27 (all) | 0 | 0 | 0 |
| small props Group i7 | 11 | mixed | — | — | — |
| `glow` Group i9 (VFX — mine) | 19 | 0 | 0 | 0 | 19 (additive sprites) |

**Verdicts:**
1. **The world/Group "≈390" is a scene-total, not per-frame, and it is NOT cheaply flat-able.**
   After W1c already flattened the bespoke untextured solids, the world group's ~198 remaining
   draws are 181 *textured* (architecture — each `boxTileM` is a separate geometry; meshes sharing
   one atlas-tile material *can* be concatenated into one geometry per tile, merging the 58-draw
   top clusters down to ~6, saving ~52 draws) + 13 instanced families (already optimal) + ~46
   blended water/glow/sky (cannot merge). Verdict: **MEDIUM mergeability, INVASIVE** (touches every
   building's construction to merge-per-shared-material at build time), and **cloud-gate-neutral**
   per §9. The 13 loose SOLID_LAM (→1) is real but tiny. Recommend as *optional* Round-2 headroom
   work, not a gate action.
2. **The single biggest flat-able pool is the ENTITY character rigs: 90 + 113 + 27 = 230 draws,
   essentially all SOLID_LAM.** Each character rig is N untextured solid-lambert meshes that
   `Kit.flat` collapses to 1 draw (the W1c technique exactly) — so NPCs 90→~#npcs, enemies
   113→~#enemies, player 27→1, i.e. **~230 draws → a few dozen**. Verdict: **HIGH mergeability,
   LOW risk, but ENTITIES-OWNED** (`Npc.ts`/`Enemy.ts`/`PlayerAvatar.ts`) → **patch request, not my
   edit** (see PERF_WIRING_REQUEST §5). Still cloud-gate-neutral (fill-bound), so it is headroom
   for `full`/`low` hold, not a path to the ≥10 software-raster number.
3. **The avatar is 27 scene-total draws, all SOLID_LAM — confirms the Director's per-frame 27 and
   that it is NOT a gate lever.** A flat-merge would help only the structural count. Routed as part
   of the entity-rig patch request, low priority.

Bottom line for B1 point 4: the draw count is real but concentrated in **entities (230 draws,
flat-able, off-limits → patch)** and **textured world architecture (medium, invasive)** — not in a
cheap world-lane win. No further world-lane flat pass is warranted for the cloud gate.

