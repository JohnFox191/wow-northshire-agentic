# gameplay-data — peer code review, 2026-12-06
Range reviewed: `git log --oneline f658ba7..588bef8` (17 commits, first 6e2fe8b / last 588bef8)
Build check on the branch: `npx tsc --noEmit` -> (no output, exit 0); `npm run build` -> `✓ 71 modules transformed. ✓ built in 3.16s`

## Findings

1. [P2] The lane's NET deliverable is two docs — every code change it made was intentionally surrendered to main — `git diff --name-only origin/main...588bef8` → `docs/GAMEPLAY_AUDIT.md`, `docs/QA_HOOK_REQUESTS.md` (2 files, 0 src)
   Why: the 17-commit history is mostly explicit "re-anchor on main, main wins the code overlap" merges (e.g. `8284862 tools(smoke): take main's copy wholesale — the collision is closed by deletion`, `8523aa2 main wins both code overlaps`). That discipline is CORRECT lane behaviour, but it means the audit's quoted AFTER numbers (TTK mean 7.0 s at `7c0e521`, accept→L2 170 s, counted starvation 0) were measured on branch builds that no longer exist in any mergeable diff — a reader of `GAMEPLAY_AUDIT.md` must treat "after" as "at the named lane sha", not "at main". The file itself mostly says this (provenance table §0, even labelling its weakest artifact as such — exemplary); my note is only that main-side numbers need re-measuring before anyone quotes 7.0 s at post-merge main.
   Reproduce: `git diff --stat origin/main...588bef8` → 2 docs files; compare §1 numbers with any main-build stopwatch run.
   Fix (owner's to implement): merge the two docs (they're the roadmap other lanes cite), and re-run the pacing primitives once against current main in the next QA pass.

2. [P2] Forwarded-at-merge note (not a defect): the audit's §1 findings that OTHER lanes act on — the trainee1 nave-wall spawn cell and the bandage-economy survivability rows — are quoted against lane-era builds, and main has since moved twice (camera merge's solid walk-bands, landmarks merge). Whoever closes these rows should re-verify against current main before dispatching L3 fixes; `588bef8`'s own last commit already re-anchors onto exactly those reports, so the lane knows — this is a merge-order reminder for the coordinator, recorded here so it isn't lost.
   Reproduce: `git log -1 --format=%s 588bef8` ("re-anchor on main (trainee1 nave-wall cell + new solid walk-bands reported by fix-camera-collision-ui)").
   Fix (owner's to implement): re-verify the two named rows on a current-main bundle at the next QA wave.

## Regression risk vs main
Zero code. Merge-tree CLEAN. The docs describe main@38cf04b-era behaviour in places — acceptable for an audit with a dated baseline.

## Disposal / leak audit
No runtime code on the branch (the audit's probe scripts were working-tree tools, not committed here). Clean.
