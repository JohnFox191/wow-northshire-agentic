# PERF-2c — the Abbey's residual frame cost, decomposed by category (measurement only)

**Worker:** `perf-2c` (task_c768d9f99188) · **Date:** 2026-12-05 · **Author:** dispatched agent, Qwen3.8-Flash-Next-NVFP4 on 1×B300, Daytona SwiftShader.

## 0. What this task is, and what it is not

The lane's kill-or-cure ladder (published as **B42 = MEASURED = KILL**) established that removing
1–4 layers/px of invisible full-frame *dressing* moves the Abbey's fps by −0.3 … +0.1 (noise) at
both `renderScale` 0.55 and 0.45, while its last rung — **sky + river + dressing + forma props
together, ~80 draw calls and ~42 k triangles** — bought **+2.0 fps @ 0.45** (6.4 → 9.2).

That lane attributed the residual to *"the hero chunks themselves + terrain fill"*. **That sentence
was an inference, not a measurement**: the lane's ladder never hid the Abbey's own merged meshes and
never hid the terrain. This document measures the decomposition, so the README can carry a measured
sentence instead of an inferred one.

**Scope discipline honoured:** `src/**` — **zero edits** (verified below). Everything was driven from
the console through `window.__game`, toggling `Object3D.visible`, which is the identical experiment
without a code seam, so the concurrent `perf-render` lane could not be collided with. New files are
confined to `tools/perf/`, `tools/daytona/`, `docs/PERF_*`, `playtests/perf2c/`.

## 1. Rig, clock and provenance (read this before trusting any number below)

| item | value | how it is known |
|---|---|---|
<!--FILL:provenance_table-->

**Three provenance rules this harness enforces in code, because the project has been bitten by all
three:**

1. **`basis` is derived, not typed.** `tools/perf/ladder_2c.cjs` computes `build.env_kind` from
   runtime facts — `DAYTONA_SANDBOX_ID`, which `tools/daytona/fleet.py` now injects into every
   sandbox it creates, with a fallback on the pipeline's own upload path (`/app/scenario.cjs`).
   A host run therefore writes `basis: "LOCAL HOST — fps INADMISSIBLE as evidence"` and
   `admissible_for_fps: false` **by itself**. (My first smoke run of this script did carry a
   hard-coded `"Daytona SwiftShader"` string while running on the host — the coordinator caught it;
   it is now structurally impossible, and `mktable_2c.cjs` refuses to print an inadmissible
   artifact without a WARNING line.)
2. **The SHA is stamped where it is knowable.** `fleet.py` now runs `git rev-parse HEAD` /
   `git status --porcelain` on the source worktree **at tarball time** and injects
   `BUILD_SHA / BUILD_SHA_SHORT / BUILD_BRANCH / BUILD_DIRTY / BUILD_DIRTY_PATHS`. A hand-filled
   `BUILD_SHA` in a matrix file goes stale the moment anyone commits, which is why `sha=UNKNOWN`
   and wrong shas keep recurring in this project's artifacts.
3. **Every rung re-asserts what it claims to hold.** Before each measurement window the harness
   reads back `quality.tier`, `tierLock`, `camera.far`, `canvas.width×height`, `devicePixelRatio`
   and the **served bundle filename**, and *throws* on mismatch. Reason: an earlier smoke run of
   this script silently measured **another worktree's `vite preview`** that was squatting on the
   port I chose (different bundle, `tier: "full"`, `__PERF_CENSUS__` not even a function). Any
   number from that run would have been unattributable. Ports are now asserted, not assumed.

**Pixel budget:** `?tier=minimal` locks the governor (`tierLock` read back as `true`) and gives
`renderScale 0.55`; the task's `0.45` floor is applied with
`renderer.setSize(576, 324, false)` — byte-for-byte the same call `Game.applyViewport()` makes
internally, because this build (`main`) has **no `?scale` bench seam**; that seam lives only on the
`perf-render` lane branch. The framebuffer is re-locked and read back at **every** rung; the
measured buffer was `576×324 = 0.1866 Mpx` in all rungs of both replicas, which is the same
`effectiveMpx` fleet-1's `renderScale 0.45` sweep row reported.

## 2. Method — the ladder

Single page, single boot, `?tier=minimal&nosave=1`, pose `abbey_exterior`
(`teleport(0, 34)` + `aimAt(0, −10)`), wall-clock `rAF` clock, **2 samples × 10 s per rung**,
3.5 s settle after every toggle, and **two independent Daytona sandboxes running the identical
ladder** (`p2c-a1`, `p2c-b1`) so a one-sandbox fluke cannot become a finding.

Each rung hides **one category from the baseline** (the previous rung is fully restored first, and
`restoredFromPrevRung` is recorded), so rungs are individually attributable rather than confounded
by order — plus one **cumulative anchor rung** that replicates the lane's R5 shape so the
decomposition is anchored to a gain measured on *this* build and *this* clock.

Categories are addressed by **in-page selectors** (`name:formaProps`, `re:^abbey_\d+$`, …), never
by hard-coded mesh indices, and each rung reports how many objects it actually flipped, counted
under **both scene roots** — `game.scene` and `game.world.scene` are different objects
(`formaProps` is a sibling of the world group, not a member of it), so a traverse of the wrong root
would report 0 and a false null.

| rung | hides | why it is in the ladder |
|---|---|---|
| `R0` | nothing | baseline |
| `C_forma` | `formaProps` group | the forma-forge hero props, on the `game.scene` root |
| `C_river` | `river` group (water, falls, foam) | animated + transparent: the per-pixel suspect |
| `C_sky` | `skyDome` (1 mesh, 468 tris) | the "full-frame layer" of the original diagnosis |
| `C_banks` | `bankDressing_0/1` | named full-frame contributors in fleet-1's `coverage.top` |
| `C_dress` | `dressing` group (25 drawables, ~40 k tris) | the big geometry bucket of the lane's R5 |
| **`C_abbey`** | **every `abbey_*` merged mesh** | **decisive: the lane's "hero chunks" inference** |
| **`C_terrain`** | **the `terrain` ground mesh (28 800 tris)** | **decisive: the lane's "terrain fill" inference** |
| `N_small` | the single smallest `abbey_*` mesh (8 tris) | **negative control** — proves the rig measures work removed, not "hid something" |
| `R0b` | nothing, again | **drift control** — the noise band of this clock, measured not assumed |
| `C_allbg` | sky + river + dressing + formaProps | **anchor** — the lane's R5 replica on this build |

## 3. The ladder

<!--FILL:ladder_table-->

### 3.1 Marginal cost per category

<!--FILL:marginal_table-->

### 3.2 Reconciliation against the lane's published baseline

<!--FILL:reconciliation-->

## 4. The answer

> **<!--FILL:one_line-->**

### 4.1 Framing: this ladder is a diagnostic, not a shopping list

Every rung here deletes something the player can **see** from the hero pose, except possibly the
sky dome. The screenshots in §5 show which ones changed the picture. So a positive Δfps on a rung
is *not* automatically a shippable win — it is a statement about where the milliseconds live. The
cost-free half of the question ("delete what the player cannot see") was already answered by B42:
invisible full-frame dressing is worth −0.3 … +0.1 fps. This ladder answers the other half: how
much is even on the table if you delete things you *can* see.

### 4.2 The gate, tested against the decomposition

<!--FILL:gate_test-->

### 4.3 What this changes about the published sentence

<!--FILL:what_changes-->

### 4.4 What the falsifier says

The coordinator pre-registered the falsifier: *if the two decisive categories (Abbey chunks +
terrain) together explain **less than ~60 %** of the anchor's gain, the residual is distributed and
the "hero chunks + terrain fill" sentence must not ship.*

<!--FILL:falsifier-->

## 5. Screenshots

`playtests/perf2c/shots/` — `*_R0` (baseline), `*_C_abbey`, `*_C_terrain`, `*_C_allbg`, same pose,
same pixel budget, same boot.

<!--FILL:shots_note-->

## 6. `UNMEASURED`

<!--FILL:unmeasured-->

## 7. Cloud hygiene

<!--FILL:teardown-->

**The incident that cost a run, recorded because it is the kind of thing that must not be
repeated:** the first attempt (`p2c-a1` / `p2c-b1`, warm-booted at 20:48) was deleted **at t+66 s
by my own hygiene script**. `tools/daytona/reconcile_daytona_2c.py` was written to find stragglers
by name prefix and, as originally written, deleted what it found. An in-flight sandbox is
indistinguishable from a straggler on that test, so the sweep killed both live measurement
sandboxes mid-ladder and the first attempt produced no artifact. Consequences:

* no orphan was created by it — the two sandboxes were destroyed, and the final `v0.list()`
  reconcile below is clean;
* the script is now **report-only unless `--delete` is passed**, and the file itself carries the
  warning that it must never be run while a fleet is in flight;
* the retry was launched immediately and used the identical matrix, so the published table is a
  single clean attempt.

## 8. Reproduce

```sh
cd "$(git rev-parse --show-toplevel)"
node --check tools/perf/ladder_2c.cjs
source /root/.daytona_env
python3 tools/daytona/fleet.py \
  --matrix tools/daytona/matrix/perf2c_ladder.json \
  --out /tmp/opencode/perf2c \
  --warm-snapshot wow-pt-warm-08007833a9 --parallel 2 --budget 12m
node tools/perf/mktable_2c.cjs /tmp/opencode/perf2c/a1/artifacts/telemetry.json \
                              /tmp/opencode/perf2c/b1/artifacts/telemetry.json
bash tools/perf/montage_2c.sh playtests/perf2c/shots playtests/perf2c
python3 tools/daytona/reconcile_daytona_2c.py /tmp/opencode/perf2c/results.json   # report-only
```

One sandbox, one ladder, ~5 min. `EXPECTED_BUNDLE` is what stops a future run from measuring some
other worktree's preview server; `BUILD_SHA` is injected by the fleet from git, so it cannot go
stale.
