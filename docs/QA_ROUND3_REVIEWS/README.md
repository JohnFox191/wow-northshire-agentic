# QA Round-3 Peer Code Reviews

One file per lane per pass: `<lane>-<YYYY-MM-DD>.md`, e.g. `fix-loot-quests-mine-2026-12-06.md`.
Written by the `review-static` worker of the `qa-review-daytona-fleet` lane.
**Reviewers do not fix.** Every finding carries a `file:line` ref and a reproducing
command or the exact code path; fixes stay with the lane owner.

## Tag bar

| Tag | Meaning (player-visible test) |
|---|---|
| **P0** | Ship blocker: crash, black screen, a fix the lane claims that demonstrably does not work, a leaked WebGL resource that degrades fps within one play session, a listener bound per-frame |
| **P1** | Real defect a player can hit inside 10 minutes, or unbalanced async (dispose on tier swap without re-create), or a regression against `main` in shared code |
| **P2** | Cleanup/robustness with a player-relevant tail (silent catch that hides a broken feature, dead code that misleads the next editor) |

No style nits, no naming opinions, no "consider refactoring". A finding that cannot name
what the player sees is not a finding.

## Required shape

```md
# <lane> — peer code review, <date>
Range reviewed: `git log --oneline main..<lane>` (<n> commits, first/last sha)
Build check on the branch: `npx tsc --noEmit` -> <output>; `npm run build` -> <output>

## Findings
1. [P0] <one-line claim a player can feel> — `src/path/file.ts:123`
   Why: <2-3 lines of mechanism, quoting the code>
   Reproduce: <command or exact in-game steps>
   Fix (owner's to implement): <one line>

## Regression risk vs main
<files the branch touches that main also touched today; merge order advice>

## Disposal / leak audit
<geometry, material, texture, render-target, RAF, addEventListener, setTimeout:
 created-where / disposed-where, as a table>
```
