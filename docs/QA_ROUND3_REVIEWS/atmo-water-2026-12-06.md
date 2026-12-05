# atmo-water — peer code review, 2026-12-06
Range reviewed: `git log --oneline f181f65..c8e4eeb` (2 commits, first 13e6586 / last c8e4eeb)
Build check on the branch: `npx tsc --noEmit` -> (no output, exit 0); `npm run build` -> `✓ 71 modules transformed. ✓ built in 5.15s`

## Findings
**None at P0/P1/P2.** Clean on static review; this is the water body that merges byte-identically into world-atmosphere-water (fdf17f1) — reviewed ONCE here, and the waw file cross-references this one. Key checks:

- `MeshPhong` water with an `onBeforeCompile` patch paired with a `customProgramCacheKey` — the mandatory twin; shader cache cannot desync or leak recompiles.
- Water textures created once at init; veil scroll uses one cloned texture advanced in `World.update` (no per-frame clone).
- `registerFlicker` on `mats.mist` / `mats.foam` — shared materials, ctx identity-dedup, registered once.
- First commit 13e6586 is the atmo-ground evidence commit (see `atmo-ground-2026-12-06.md`) — shared history, not duplicate work.

## Regression risk vs main
Water/river files are lane-owned; `World.ts` hunk (veil wiring) is disjoint from waw's sun hunks and perf's dressing hunks; merge-tree vs main@9c9f845 CLEAN. Merging this after world-atmosphere-water is a no-op textually where they overlap (identical hunks) — prefer merging waw alone, which already contains it.

## Disposal / leak audit
| Resource | created-where | disposed-where | verdict |
|---|---|---|---|
| water geometry+material | init (once) | permanent | clean |
| 2 textures + 1 veil clone | init | permanent | clean |
| flicker registrations | init (deduped) | ctx-owned | clean |
| shader patches | init (cache-keyed) | n/a | clean |
| listeners/timers | none | — | clean |
