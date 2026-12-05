# PERF_WIRING_REQUEST — cross-lane draw-call work + a governance note

## 0. No `main.ts` / `state/types.ts` change is required for my work
The quality governor's new per-tier work (far-plane cull, dressing density, sway freeze,
dynamic internal resolution) is implemented entirely inside `src/core/Game.ts` +
`src/world/{World,Dressing,Sky}.ts` and reads **only fields already on the frozen
contract** (`game.quality.tier` / `.lowFx` / `.grass` and the `quality.tier` /
`quality.changed` bus events). The `?tier=full|low|minimal` bench hook is additive in
`Game.ts` (no shipped URL uses it; the `?tier`-less default path is unchanged). **Nothing
here needs `main.ts` or `state/types.ts`.**

## 1. HEADLINE: a large, load-bearing slice of per-frame draw calls is OUTSIDE world/**
The scene-graph census (`tools/perf/census.cjs` → `who_group.cjs`) shows `game.scene` has
**several unnamed top-level Groups besides the world group**, added by `main.ts` wiring:

| scene-graph group (top-level) | meshes/frame | owner |
|---|---|---|
| world group | ~129 (now optimised: abbey 19, vineyard 17, mine 11, dressing 25, river 33, sky 2, terrain 1) | perf-render (DONE) |
| **player avatar** | **~27** | `src/entities/PlayerAvatar.ts` + `builders/*` (gameplay-data, **B10**) |
| **NPC group** (many child Groups) | **~large** | `src/entities/Npc.ts` + `builders/Human.ts` (gameplay-data) |
| **enemy group** (many child Groups) | **~large** | `src/entities/Enemy.ts` + `builders/*` (gameplay-data) |
| **VFX group** | ~11+ | `src/vfx/VfxSystem.ts` |

At the abbey plaza (the hero shot) **25 NPCs cluster**, so NPC + avatar meshes are a
*dominant* draw-call contributor exactly where it matters. This is why world-side
merging alone (this lane) cannot alone reach 10 fps on the dense scenes, and it is the
single highest-value remaining lever.

## 2. Requested changes (gameplay-data + ui-vfx lanes — NOT perf-render files)

**A. NPC / enemy bodies → shared material + merge/instance (gameplay-data, pairs with B10).**
Each NPC/enemy is a multi-mesh Group (a builder with limbs/torso/head/props). Across ~25
NPCs + ~26 mobs that is on the order of a hundred draw calls/frame. Ask:
- Share ONE material per builder (not a fresh `lam()` per NPC) so all bodies of a type can
  merge or at least reuse a program; the perf-render lane shipped `Kit.flat()`/`flatMat()`
  (shared vertex-coloured lambert) — reuse it for the flat-colour body/limb parts.
- Consider a skinned/merged or `InstancedMesh`-per-recipe for static NPCs (vendors, guards
  that don't animate limbs), or drop per-NPC material variance to vertex colour.
- Distance/LOD-cull NPCs beyond ~40 m (they are ~1.7 m tall; they vanish into fog anyway).

**B. Player avatar (B10, gameplay-data).** ~27 draw calls for one character is very high.
Merge the limb/prop meshes that share a material into ≤ a handful, and reuse shared
materials. This also helps the B10 visual-fidelity fix.

**C. VFX (ui-vfx lane).** `VfxSystem.ts` already reads `quality.lowFx`; confirm its pooled
batches are instanced (one draw per effect type), not one mesh per particle, and that the
transient pool is freed off-screen. The perf lane can only touch `VfxSystem.ts` budget.

## 3. For the forma-forge lane (new `.glb` hero props)
Budget the **world** draw headroom created here (see `docs/PERF_RESULTS.md`). Net effect
after the exterior-fin merge: scene-graph objects **594 → 504** (~90 fewer), GPU geometries
**447 → 381**. The abbey, vineyard, mine and sky were flat-merged; the river was handed back
to the exterior-fin visuals, so a **river flat-merge follow-up (~+35 draws/frame)** is still
on the table — if you need that headroom before the 11 new props, take it. New props
that **reuse existing materials** (or `Kit.flat()`/`flatMat()` for flat colour, or an
`InstancedMesh`/merged `BufferGeometry` for repeated families — tents, carts, crates,
fences) cost ~0 extra draws. New props that each introduce a **new material** re-inflate
draws + shader programs (SwiftShader is draw/program-bound; each extra program also costs a
one-time shader-compile stall). Concrete budget: **11 new hero props should add ≤ ~11 draw
calls total** (≈ one each) if each reuses a material or shares a merged/instanced family —
prefer sharing over one-material-per-prop.

## 4. Recommended gate (data-backed) — see PERF_RESULTS.md
Because a material fraction of the fixed cost is off-limits entities, the realistic path
to `>=10 fps` on SwiftShader is (i) the entity merges above, **and** (ii) the minimal tier
at reduced internal resolution with compositor upscale. If the entity work doesn't land
this round, the recommended shipped gate is stated with measurements in `PERF_RESULTS.md`.

## 5. PERF-10 follow-up (patch request → entities lane): flatten NPC / Enemy / avatar rigs
Measured on a live build (branch `74cb1d4`, scene-total): the biggest remaining `Kit.flat`-able
pool is NOT world geometry — it is the **entity character rigs**, all untextured solid-lambert:

- NPC Group **90 draws**, Enemy Group **113 draws**, `player` **27 draws** = **230 draws**, every
  one `MeshLambertMaterial` with **no map** (SOLID_LAM class). Each rig is N separate meshes.

`Kit.flat()` / `flatMat()` merges untextured vertex-coloured solids into ONE geometry + one shared
white×vertex-colour material — pixel-identical to N solid `lam` meshes by construction (the W1c
result: −168 draws, triangles unchanged, zero look change). Applying the same pass per rig:

- **NPCs 90 → ~#npcs, Enemies 113 → ~#enemies, player 27 → 1**, i.e. ~230 → a few dozen draws.
- Caveat for the entities lane: a rig that ANIMATES per-limb (walk cycle via per-group transforms)
  cannot be flattened into a single static geometry without losing the limb animation — flatten the
  STATIC sub-assemblies (torso block, limbs that move together) or flatten per LOD, and keep the
  genuinely separately-animated joints as their own mesh. The avatar (27) is likely mostly one flat
  mesh already minus a few animated joints.

**Priority: LOW for the ≥10 fps cloud gate** (fill-rate-bound; structural draws are headroom for
holding `full`/`low` on real hardware — see PERF_RESULTS §9). Worth doing as Round-2 headroom if
entities has budget; it is the largest single structural win available anywhere in the scene.
