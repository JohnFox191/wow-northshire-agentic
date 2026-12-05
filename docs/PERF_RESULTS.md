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

<!-- CLOUD_PAIR_TABLE_PLACEHOLDER -->
