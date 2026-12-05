# world-atmosphere-water — peer code review, 2026-12-06
Range reviewed: `git log --oneline f181f65..fdf17f1` (5 commits, first 13e6586 / last fdf17f1)
Build check on the branch: `npx tsc --noEmit` -> `(no output, exit 0)`; `npm run build` -> `✓ 72 modules transformed. ✓ built in 5.13s`
(Unreviewed-delta note: origin/world-atmosphere-water moved to **5cb19fa** after my snapshot. I ran the build pair there too: tsc OK, `✓ 78 modules transformed. ✓ built in 4.08s`. Everything below is pinned to fdf17f1.)

## Findings
**None at P0/P1/P2.** The lane is clean on static review. Notes on what was checked and initially doubted, then verified correct:

1. Sun direction — construction sun at `(-84, 99, 70)` and `NOON_POSE sunP (40, 205, 62)` (`src/world/World.ts:52`), Sky haze `sunDir (−0.60, 0.40, 0.44)` (`src/world/Sky.ts:81`) initially read as "north-east sun with a south-west comment". WRONG READ: in three.js the camera convention makes **+z the southerly direction**, so −x/+z = west+south = exactly the "low sun haze in the southwest" the comment claims. Code, comments and the directional-light pose agree.
2. CampGlow init: one-time texture/geometry creation guarded so repeated `interact` events can't re-init; `animate()` is allocation-free (writes into pre-allocated uniforms); no per-frame listeners; glow cards share one texture. No tier path (glow is tier-independent — fine by design).
3. `dnrm()` luminance-normalisation of the terrain detail normal is a pure shader-fragment change (no resource churn).
4. Water integration: the atmo-water lane's water body (see `atmo-water-2026-12-06.md`) merges in byte-identically here — reviewed once, cross-referenced, same clean verdict.

## Regression risk vs main
Edits `src/world/World.ts`, `src/world/Sky.ts`, terrain shader chunk — all shared files also touched by camera lane (merged, so base already includes it) and perf-abbey-lod (Dressing/Kit region, disjoint hunks). `git merge-tree` vs main@9c9f845: CLEAN. Light-pose changes shift shadow directions slightly (sun moved metres) — anything asserting exact shadow poses in playtests needs a refresh, not a fix.

## Disposal / leak audit
| Resource | created-where | disposed-where | verdict |
|---|---|---|---|
| glow texture + cards | CampGlow init (once, guarded) | permanent | clean |
| cloud/haze uniforms | Sky init | permanent, animated in-place | clean |
| per-frame allocations | none in animate/update paths | — | clean |
| listeners/timers | none added | — | clean |
| shaders recompiled? | onBeforeCompile chunk edits bump cache keys once at init | n/a | clean |
