# B37 / post-gate item 1 — `VfxSystem` wired, boot-proved, and it costs two draw calls

**Applied verbatim** from `docs/references/hud_before_after/vfx_main_ts_patch_proposal.md` (lane E cannot touch
`main.ts`) per `src/vfx/NOTES_INTEGRATION.md` §1: one import, `new VfxSystem(game, { cameraShake: true })`,
`registerSystem(vfx)` **as the last system** immediately before `game.start()`, the four set-dressing flames
**after** `game.start()`, and the `__vfx` debug one-liner. 25 added lines, nothing removed.

`npx tsc --noEmit` = **0**; `vite build` green; bundle `dist/assets/index-u6WzKqYD.js` **1,001.34 kB**
(964.32 → 1,001.34, +37 kB of effect code). Local host admissible: nothing here measures a frame rate.

## Acceptance — run twice, identical results

| check | result |
|---|---|
| **Boot integrity (the P0 class)** | ✅ `phase: play`, `window.__game` assigned, **0 page + 0 console errors** |
| Registration order is real, not assumed | ✅ last entry of `game.systems` is **`VfxSystem`** — read off the live array, because `{ cameraShake: true }` is only correct if it runs after the camera system |
| Flames attached | ✅ **4 instances in ONE `InstancedMesh`** named `vfx.flames` |
| **VFX cost** | ✅ **`debugInfo().drawCalls = 2`** with 4 flames + 6 motes live (`freeSlots: 214`, `lowFx: true`) |
| Forma props, no regression | ✅ **98 meshes / 13,498 tris** still in `game.scene` | *(tier-conditional: measured on a build that booted at `full`; the shipped policy boots at `low`, where a default session places 80 meshes / 11,680 tris — see `docs/BASELINE_DIRECTOR_CHECK.md`)*
| Scene census after wiring | `lastFrameCalls` **461** vs `SCENE_TOTAL.draws` **602** (781 objects; `formaProps` = 98 of the 602) |
| Visual proof | `playtests/integration/vfx_wired_gate_torches.jpg` — both gate torches lit either side of the gateway under the NORTHSHIRE board |

**The number that changes a decision:** the recurring worry this round was that VFX would be expensive enough
to matter for the perf gate. It is **2 draw calls** in a 461-call frame. That closes the argument with a
measurement instead of a reassurance, and it is why `lowFx` capping the flame count was declined as a gate
lever.

## The two things in the proposal I want kept, because they are evidence of a lane verifying itself

1. **The flames go after `game.start()`**, for the same reason my forma-props P0 post-mortem states: `init()`
   runs inside `start()`, and `attachFlameAt` queries `game.world.heightAt`. The proposal got the ordering right
   *before* I applied it, which is why there was no second black screen.
2. **The fourth flame's position was corrected by live verification.** The planning list's "bell-tower brazier
   (1.6, −1.2)" **failed live verification — that point is the Abbey cloister with no bowl and no tower.** A
   phantom coordinate from a planning document was caught by a reviewer who went and looked. It is now the east
   river bridge, a real landmark arch. A landmark invented in a spec and rendered anyway is exactly how this
   project produced B29, and this is the first time I have seen that class caught *before* it reached `main`.

Probe: `/tmp/opencode/vfx_wired_probe.cjs`. Batch status: items **1, 3, 5, 7** are now landed and verified;
**2 (`gm.keys()`), 4 (smoke `--fps-unmeasurable`), 6 (`FormaProps` docstring)** remain.

---

### Provenance and re-coverage (Director)

Re-measured **live on the current shipped bundle `index-CL1HlZJF.js`**, not carried forward on trust:
`vfxWired` **PASS**, flames **PASS (4 in one InstancedMesh)**, forma props **PASS — no regression (98 meshes /
13,498 tris / 19 placed children)**, boot `phase: play`, **0 page + 0 console errors**.

**One instrument note, because the probe that produced the first version of this record was wrong.** My
`merged_boot_probe.cjs` traversed `game.world.scene` looking for `formaProps` — which `main.ts` attaches to
**`game.scene`** — found nothing, and reported `formaProps: FAIL`. That is the same
`game.scene !== game.world.scene` trap that had already generated a bogus forma-props P0 earlier in this round,
committed a **second** time by me, in a second probe, *after* I had written the rule down. Prose rules do not hold;
the probe is now structural: it walks **every** root and **prints which root the hit came from**
(`PASS (root: game.scene)`). *A rule you intend to follow will be broken; a rule encoded in the instrument cannot
be.*
