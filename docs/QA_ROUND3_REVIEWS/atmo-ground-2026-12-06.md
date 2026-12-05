# atmo-ground — peer code review, 2026-12-06
Range reviewed: `git log --oneline f181f65..13e6586` (1 commit, 13e6586)
Build check on the branch: `npx tsc --noEmit` -> (no output, exit 0); `npm run build` -> `✓ 71 modules transformed. ✓ built in 4.85s` (identical to base — **zero src lines on this branch**, confirmed)

## Findings

1. [P2] Evidence-only deliverable — the "grounding fixed" claim cannot be graded from this branch — 19 files: 16 before/after screenshots under `playtests/round3/world-atmosphere-water/**` + three new tools (`tools/atmo_shots.cjs`, `tools/grounding_sweep.cjs`, `tools/qa/inst_census.cjs`), 0 src.
   Why: the lane's product is measurement, and the measurement tool is honest — `grounding_sweep.cjs` exits nonzero unless `OFF_TERRAIN_COUNT === 0` (`tools/grounding_sweep.cjs:162`), so its green row means something. But this commit also SHIPS as the first commit of both atmo-water and world-atmosphere-water, so a coordinator counting "5 lane commits merged" must not count any of these 19 files as code.
   Reproduce: `git diff --stat origin/main...13e6586 | grep -c src/` → 0.
   Fix (owner's to implement): none — record the lane as DELIVERED (evidence + tooling), merge it via either sibling branch (it's inside both).

Tool-code notes (no findings worth a tag): playwright-core launches `/usr/bin/chromium` headless, `browser.close()` on the happy path, and every failure path `process.exit(1)`s — playwright reaps the child at process exit, so no orphaned chromium.

## Regression risk vs main
None (no src, tools/ is additive). The screenshots live under `playtests/` — GitHub size policy: the lane's jpgs are under the 15 MB video bar individually (spot-checked).

## Disposal / leak audit
No runtime code. Tool audit above (browser closed / process exit). Clean.
