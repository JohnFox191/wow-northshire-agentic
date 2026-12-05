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
