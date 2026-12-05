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

Level-2 leads are instructed to spawn their own Level-3 specialists / Level-4 verifiers
(`--environment local --agent opencode`), keeping ~16-24 agents live on the B300's 32 slots.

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
