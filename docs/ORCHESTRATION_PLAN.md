# Orchestration Plan — Level-1 Director #2 (Orca run `run_439bbe2330d6`)

> Written to `int-world` (not `main`) because a second Director session was already committing
> Phase-3 merges to `main` (eb9c93a contract-int/CI1 + P0 governor, 1cb95c5 HR1 harness tooling).
> All work below happens in isolated child worktrees; the Director merges into `main` with
> fetch-then-rebase and never force-pushes.

## Ownership map (no two agents edit the same files)

| Lane | Worker / branch | Owns | Deliverable |
|---|---|---|---|
| Director (me) | `int-world` | `src/world/Vineyard.ts`, `ProceduralTextures.ts`, world hooks; all merges into `main` | P0 harvest ports, integration, gates |
| World & Forma 3D | `forma-forge` | `public/models/**`, `src/models/**`, `src/world/FormaProps.ts`, `docs/FORMA_*` | 11 new Forma `.glb` hero props + loader + placement doc |
| QA & Daytona Fleet | `qa-daytona` | `tools/daytona/**`, `tools/qa/**`, `playtests/**`, `docs/QA_*` | `matrix/round1_full.yaml` (10 scenarios), warm-snapshot fleet, video+contact-sheet pipeline, FPS table |
| Gameplay/Quest/Combat/Audio | `gameplay-data` | `src/data/**`, `src/entities/**`, `src/combat/**`, `src/quests/**`, `src/audio/**` | `docs/GAMEPLAY_AUDIT.md` + in-scope fixes + `docs/QA_HOOK_REQUESTS.md` |
| HUD/VFX/Icons/Save | `ui-vfx-contract` | `src/ui/**`, `src/ui.css`, `src/vfx/**`, `src/art/paint/**`, `src/state/save.ts` | painted icon suite, save system port + selftest, HUD/VFX audit + fixes |

## Agent + sandbox budget (delegated, per the user's self-assembly directive)

Global capacity: 32 B300 decode slots → **45-48 target concurrent agents** (1.5×), plus
**20-30 concurrent Daytona sandboxes**. Depth is deliberately NOT micromanaged: each Lead
self-assembles its own L3/L4 hierarchy and may sub-delegate part of its budget to an L3 sub-lead.

| Lane | Dispatch | Agent budget | Daytona budget |
|---|---|---|---|
| `forma-forge` | `ctx_8583df89b355` | 10 | 0 |
| `qa-daytona` | `ctx_a60c7025546c` | 10 | **24** (may request up to 30) |
| `gameplay-data` | `ctx_77f1a700fbb8` | 8 | 0 |
| `ui-vfx-contract` | `ctx_aeec8667a024` | 9 | 0 |
| `perf-render` | `ctx_b9f42b94ebbf` | 10 | 4 (namespaced `perf-*`) |
| `harness-hardening` | `ctx_1e20626d593c` | 4 | 0 |
| Director (`int-world`) | — | 1 + reallocation reserve | — |

Allocated: 51 agents (deliberately ~1.5% oversubscribed because ramp-up is staggered; Leads must
ask before exceeding). Every sandbox must be namespaced per lane, created with
`auto_stop_interval=30..60`, torn down in `try/finally`, and reconciled against a per-lane ledger —
no lane may delete a sandbox it does not own. The Director reallocates spare capacity as lanes close.

## Round-1 FPS measurement protocol (from `perf-render`, mandatory for the fleet)

Governor as of `perf-render@c4a860d` (pending merge): two-way hysteresis — drop `full→low` at
avg<9, `low→minimal` at avg<6; rise `minimal→low` at >22, `low→full` at >40; 5 s dwell; exactly one
notch per change; `?tier=T&lock=1` freezes the governor for honest locked-tier cost numbers.

1. Never average an fps window across tiers — split samples at every `quality.tier` bus event and
   report one sub-window per tier plus the tier the game settled on.
2. Report a per-scene × per-tier matrix with the tier **locked**: `full` = art-fidelity cost,
   `low`/`minimal` = playability. Three columns per scene.
3. Report the **live auto-tier** run separately: fps, settled tier, dwell, asserting 0 tier changes
   after settle and ≤1 notch per 5 s. A full→minimal cascade is the B17 defect — report the
   timestamped tier sequence, do not paper over it.
4. Combat: per-sample tier+fps, min-fps-in-window **with its tier**, recovery to the pre-fight tier
   within ~2 dwells after the fight.
5. Evaluate the ≥10 fps gate **on the tier the game actually runs at**, not a locked high tier.
6. `scenario_timeout ~420 s` (dt clamped to 0.1 s); never press `Digit1` (B14).

## Shared-container rules (all lanes, hard requirements)

1. **Never `pkill -f vite` / `pkill -f chromium` / `fuser -k <port>`.** Every lane shares this
   container; a bare pattern kills sibling worktrees' servers (one lane already did this). Kill only
   PIDs you started and recorded. Use only your assigned preview-port range.
2. Daytona env: `/root/.daytona_env` exports `DAYTONA_KEY`; the SDK requires `DAYTONA_API_KEY`.
   SDK is 2.x — the v0 platform is `Daytona().v0` and `v0.list()` returns a generator; teardown is
   asynchronous so poll `list()` until your ids disappear.
3. ImageMagick on this image has no `helvetica` alias — `montage -title` aborts the whole sheet
   unless a real font is resolved (`-font DejaVu-Sans`).
4. `page.evaluate(fn, a, b)` forwards ONE argument; pass an array.
5. No lane writes to `main`; no lane edits files outside its ownership row of the table above.

## Known dependency: save/load scenario is red until `save-3f` lands

`tools/daytona/scenarios/save_load_roundtrip.cjs` exits 1 honestly on the current build: no
persistence ships at all (no Save system among the 18 registered systems, no save-shaped debug
function, all browser storage empty before/after reload; quests revert active→available, XP 245→0,
position snaps to spawn; the reload itself is clean). `ui-vfx-contract` owns the fix; the script
turns green without edits once the Save system is registered.

## Gate status

- `npx tsc --noEmit` + `npm run build`: green at `1cb95c5` (Director baseline) and at `d7dd9bb`
  (`int-world`, vineyard P0#4 port) — 767 kB JS bundle.
- Harvest audit of every pre-migration branch: `world-polish-2` ported by the Director;
  `contract-int` + `harness-3d` landed by Director #1; `icons-3e`, `save-3f` → `ui-vfx-contract`;
  `contract-3h` crossing carve-out verified **superseded** (`main` already has wade-everywhere
  `World.inRiver`/`isWalkable` per design decision D2 and `PlayerAvatar` wading) — no port needed;
  `daytona-3g`, `forma-props`, `gameval`, `vfx-3c`, `world-3a`, `gameplay-3b`, `audio-fix`,
  `world-polish-1` are already fully in `main`.

## Phase gates after this fan-out

1. **P3 close-out** — merge `int-world` + the four lead branches into `main`; keep tsc/build green.
2. **P4 Round 1** — Daytona fleet (≤10 sandboxes, `try/finally` delete, teardown verified) runs
   the full matrix; download `playtests/round1/{playtest.mp4,contact_sheet.jpg,named shots}`;
   Director writes `docs/REVIEW_ROUND_1.md` with P0/P1/P2 evidence.
3. **P5 Refinement** — fan-out fixes for every P0 + high-impact P1.
4. **P6 Round 2** — re-run matrix into `playtests/round2/`, before/after verification, `docs/REVIEW_ROUND_2.md`.
5. **P7 Polish** — README, final green gates, pushed `main`, 0 leaked sandboxes, `/workspace/orchestrator_done.flag`.

## Round 2 execution state (updated at integration freeze)

**Gate SHA: `a391123`.** All six lanes are integrated: forma-forge, gameplay-data, harness-hardening-v2,
ui-vfx-contract (save chain), perf-render, plus my own integration fixes (B2 sign, `gm.setTimeOfDay`
HOURS→t01 unit boundary, Forma P0 call site + boot guard).

| Lane | State |
|---|---|
| perf-render | task completed, terminal released — everything is an ancestor of the gate SHA |
| forma-forge | task completed, lane merged (18 `.glb`, 12 models in 19 instances) |
| gameplay-data | task completed, lane merged incl. B35 fix (a) |
| harness-hardening-v2 | merged; **the older `harness-hardening` branch is superseded and intentionally not merged** (B23 already on `main`); kept pushed at `f0fb364` |
| ui-vfx-contract | still open: `Hud.ts` `BAG_CAPACITY` refactor excluded from Round 2 by decision |
| QA fleet | **Round 2 running on a fresh worker**, dispatch `ctx_ca3b4cc81f05`, task `task_4412a3ae7d4b`, brief `/tmp/opencode/specs/round2_runner_brief.md` |

### Trap worth knowing: a dispatch to a settled worker is accepted and never read

`orchestration send --to dispatch:<id> --type dispatch` returns `{"ok":true}` even when that worker's
terminal is closed, and nothing tells you the message is undeliverable. `worker-show` is the check:
`state: succeeded` with `terminal: None` means the mailbox is dead. **Two of my Round-2 signals were
accepted into exactly that.** The fix is `worker-start` against the same worktree with a
**self-contained** brief — which is also better practice anyway, because a fresh runner gets the rules it
needs instead of inheriting a context that may no longer apply.


## Shared-container hard rule added mid-round

**`/tmp/opencode/<other-lane>/` is off-limits.** A sibling lane wiped lane E's scratch directory under
`/tmp/opencode/ui-vfx/vfx` mid-run, and their drivers survived only because they had mirrored into
`/tmp/opencode/laneE-vfx`. Write only inside your own lane's directory, and mirror anything you cannot
afford to lose into your worktree so it is recoverable from git rather than from `/tmp`.

## Post-gate batch (ordered, with the reason each one waited)

Round 2 measures exactly one SHA — `a391123`. Everything below was **ready or nearly ready during the
freeze** and deferred by decision. Listing them in one place is the anti-loss measure: three of these were
raised in the same twenty minutes and any one of them could have been smuggled into the gate by someone
trying to be helpful.

| # | item | owner | why it waited |
|---|---|---|---|
| 1 | **VfxSystem wiring** (B37) — register `VfxSystem`, flame block **after** `game.start()` | `ui-vfx-contract` | `start()`-order-sensitive; one misplaced registration line already produced a `tsc`-clean, build-green **black screen** this round. Merge package: re-anchored diff, shipped-bundle boot proof (forma **and** vfx groups in the scene graph), `gameplay_smoke` 82/82 **on the real wiring**, `vfx_tier_census.json` in the same commit  **→ DONE + boot-proved (0 errors, 4 flames / 2 draw calls, no props regression), see `docs/verification/VFX_WIRING.md`** |
| 2 | **B11 — `gm.keys()` derived from `ABILITIES`** | `gameplay-data` | changes game code; it is the class fix for B36 (drivers stranded by a keymap rebind). "Grep for the literal" rots, "ask the running game" does not  **→ DONE + verified live (`gm.keys()` returns all 6 codes from the live ABILITIES table, 0 errors). Renamed from a mis-collided "B11" to `HOOK-KEYS`; deliberately abilities-only, see `docs/BASELINE_DIRECTOR_CHECK.md`** |
| 3 | **GAME-KEY1 — auto-attack toggle out of the GCD gate** (`Combat.ts`) | `gameplay-data` | correct fix, no gate row needs it: `core_loop` now *asserts* `autoAttack === true` and reports `UNMEASURABLE`/`harness` otherwise, so the gate can't be fooled in either direction. Gets its own before/after by re-running the combat rows post-merge  **→ DONE at `114e577`, verified positive+negative, see `docs/verification/GAME-KEY1.md`** |
| 4 | **Smoke-tool tri-state fps gate** (`tools/gameplay_smoke.cjs:669`) | Director applies, design by `ui-vfx-contract` | harness change mid-run could disturb the runner. Design adopted as specified: `--fps-unmeasurable=<reason>` converts **only** that row to a third result, counted separately; CI/cloud never pass the flag, so forgetting it on a saturated host yields an honest **FAIL**, never a fake pass. **The flag is the seal that makes a silent relabel impossible — stricter, not looser.** Negative test required both ways before it lands  **→ DONE: tri-state in the DATA (`{ok,fail,unmeasurable,state,reason}`), self-describing JSON, SHA/buildClass stamping; 85/85 admissible + 1 UNMEASURABLE on `8b1095f`, and it exposed four false FAILs in my own suite (see `docs/BASELINE_DIRECTOR_CHECK.md`)** |
| 5 | `Hud.ts` renders from `BAG_CAPACITY` | `ui-vfx-contract` | live edit during the freeze; capacity is 6 so nothing is wrong today, it is drift prevention  **→ DONE via the ui-vfx merge (`Hud.ts:7` imports `BAG_CAPACITY`, `:191` uses it) — one constant now owns capacity** |
| 6 | `FormaProps` docstring: `null` now also when `ctx.hf` is absent | Director | comment-only, would have broken the published docs/media-only promise  **→ DONE: the docstring now carries the CALL ORDER rule (must run after `game.start()`), because the black screen came from an ordering fact that is invisible from this file** |
| 7 | **B39 nameplate z-ladder** — named ladder in `ui.css` + probe asserting 0 plate/window-surface intersections | `ui-vfx-contract` | real, small, and not needed by any gate row; the widened probe is the half that keeps it from regressing  **→ LANDED in the merge and PASS under paint (`elementFromPoint`: 1 plate rect inside the quest log, 0 painted over)** |
| 8 | Renumber `docs/QA_HOOK_REQUESTS.md` → **`HOOK-*`** (`HOOK-PROJ`, `HOOK-PICK`, `HOOK-ANCHOR`) | **done by `gameplay-data`** | their namespace fix is better than the `HR-` I proposed: the three names say what each seam is, the rule is written at the head of Part B, **and the harness's own WARN string was changed so the log can't re-introduce the wrong id** |
| 9 | **Alive + reachability-validated stills for B3, B30, B31, B32** (mine readability, checkerboard walls, void cube, floating indoor marker) | QA fleet | all four are `UNMEASURED` at the gate build — B3's earlier `FIXED` was on an earlier build, and Round 2's mine stills are **death-overlay frames** (HARNESS-15). Local host is admissible: these are pixel/geometry checks, not fps |

**Post-gate item 1 also carries four VFX presentation pre-conditions** the L4 critic established at 1280 rather
than at probe scale: live crits were never captured, the hero shot is HUD-less with a blown-out level-up
pillar, the flame tint washes to white-candle grain at presentation size, and non-crit sparks are invisible.
Probe-scale measurements stay valid *as probe-scale measurements* — which is the distinction the critic was
making, and the reason two of its claims were rejected with evidence (rage is amber, not blue; the tracker's
"No quests" line was capture order, with the smoke rows passing).

**Explicitly declined, with numbers, so Round 3 does not re-propose it:** the `lowFx` flame cap (B37 — peak
vfx draw calls are **7** at every tier against ~193 per-pose / ~600 scene-total on a **fill-rate**-bound
gate). Also declined as gate levers: `#6` static `matrixWorld` freeze and `#9` hover-raycast gating, and the
avatar "162 draws" figure, which was a scene-total misread — the player is **27 draws** per frame.

## Endgame decision rule (so the ship call cannot stall)

| item | who | deadline rule |
|---|---|---|
| ~~Overdraw kill-or-cure (B42)~~ | **CLOSED — `MEASURED = KILL`** by `perf-render` @ `fleet2b_b` / build `0ddea52` (8 rungs, matched Mpx, Daytona). `perf-2c` repurposed to decompose R5's +2.8 fps by category (abbey hero chunks vs terrain fill), so my residual sentence is measured rather than inferred. **B1 fps half = NOT MET at the hero pose, final, no cost-free fix** | done; gate unmoved |
| **Governor boot policy (B41)** | `perf-render` @ `ctx_234c39ee4440` (re-scoped) | Before/after `pctStall` + `stallsByClass` + time-to-settle in cloud. If the pacing sub-gate passes with the governor live, that half of the restated bar is a genuine win and gets published as one |
| 4 alive stills (B3, B30–B32) + L2 survivability | QA fleet | Local host admissible (pixel/geometry, not fps). `PASS`/`FAIL`/`UNMEASURABLE` — silence is the only unacceptable answer |
| State precondition + negative test (HARNESS-15), T-V3 pose rows | `harness-hardening` | Their branch stays unmerged until the fleet's run settles (re-signal rule) |

**Standing rule for every one of these:** the gate does not move. ≥10 fps at CSS 1280×720 adaptive **plus** ≤5 %
of frames > 250 ms, cloud-measured, native `renderScale = 1.0` row published unsoftened. I have already restated
it once, in the open, with the build failing the restatement — a second softening would make the first one look
like what it was trying to avoid.

## Integration pre-flight (run before any lane asks me to merge, `main = c1af75c`)

Lanes never push; only I own `main`. So the merge risk is computed up front with a file-overlap check
(`merge-base` → `diff --name-only` both sides → `comm -12`), not discovered at the end:

> **METRIC CORRECTION, accepted from `qa-fleet-interim`: filename intersection is the wrong quantity.

> **AND A SECOND GAP IN THE SAME METRIC, found by `gameplay-data` the hard way:** a file-overlap table predicts
> *merge* conflicts, and said nothing about **coverage loss**. `tools/gameplay_smoke.cjs` was flagged as the one
> real collision, I merged `-X theirs` and then rewrote the file wholesale for the tri-state — silently deleting
> the lane's two keybind oracles. Zero conflict, zero complaints from git, and the suite got two assertions
> poorer. **Rule added: when I rewrite a file another lane owns, I diff the *check/oracle inventory* both ways,
> not just the text.** Names of assertions are the unit of coverage, and they are deletable without a conflict. The number
> that predicts a conflict is *paths changed on both sides with different bytes*, plus *code paths touched*.
> On their branch both are **0**, and 33 byte-identical duplicated artifacts were deleted (17 MB off the merge)
> rather than namespaced as I instructed. My "16 overlaps" above over-counted exactly the way they say.**

| branch | files | overlap | disposition |
|---|---|---|---|
| `harness-hardening @ e9ee491` | 42 | **0** | clean merge expected |
| `perf-render @ 9e182e7` | 15 | **0** | clean merge expected |
| `gameplay-data @ 31f7a10` | 4 | **2 — `tools/gameplay_smoke.cjs`, `src/combat/Combat.ts`** | **only code collision.** `main` rewrote `check()` to a tri-state, the aggregation, the JSON, the `enemyScreenPos` corpse projection, the info serialisation and two unsatisfiable assertions. Lane told to re-anchor and re-diff, not to re-implement |
| `qa-fleet-interim @ 2b75012` | 353 | 16 — **all `playtests/` artifacts** | add/add on binaries I own (`playtests/director_b2fix/*`, `round1/09`, `round1/10`). Lane told to namespace its artifact prefix |
| `perf-2c-overdraw @ 541118f` | 0 | 0 | fresh, no commits yet |
| `ui-vfx-contract @ 98d077f` | merged | 0 | done, zero conflicts |

**Two duplicate-work collisions the same check surfaced** — both are the stale-queue failure mode, caught before a
lane spent a turn on shipped code: (1) `harness-hardening` was asked to patch the smoke tri-state that I shipped as
post-gate item 4 → re-tasked to write the **negative test** instead (which is better work than the patch anyway);
(2) `ui-vfx`'s quest-hydration patch had already shipped at `9ed323b` (§6.3) → closed before it was worked.

**Standing rule added:** before dispatching any queued item, `git log` the target file on `main` since the item was
filed. Two of this round's queued items were already done; a queue that isn't revalidated against the tree is a
source of invented work.
