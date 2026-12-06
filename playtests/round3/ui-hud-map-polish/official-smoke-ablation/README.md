# Official `gameplay_smoke` on this branch: five cloud legs, and the CSS change is not the cause

The branch's first official run came back **85/91 with the corpse-loot family red**, and `#loot-window`
is a `.panel` — the change I made in this lane. "The lane owner's panel CSS broke looting" was the
obvious story and it is wrong. Five legs of the same scenario in the same sandbox class settle it, and
the decisive one is an accident: **the same bundle produced both outcomes.**

## The five legs

| leg | tree | css hash | official result | loot family | `frameMedianMs` | loadavg (5 min) |
| --- | --- | --- | --- | --- | --- | --- |
| **D** = A again | `a33e876`, *byte-identical bundle to A* | `D6uaDBig` | **90/91** | **4/4 PASS** | 100 | **9.65** |
| **B** control | `268677c` = `origin/main` | `De6tJeN6` | 90/91 | **4/4 PASS** | 100 | 11.07 |
| **C** base | `dc1babf` — neither fix | `D6uaDBig` | 90/91 | **4/4 PASS** | 100 | 16.76 |
| **E** tip full | `15a870d` (both fixes) | `Ef5VGLYH` | **85/91** | **0/4** | 283.3 | 24.37 |
| **A** tip − CSS | `15a870d` with only `.panel` reverted | `D6uaDBig` | **85/91** | **0/4** | 216.7 | **25.83** |

Sorted by the host's 5-minute load average, **the table splits perfectly**: the three legs that kept
the loot family are the three quietest hosts (9.65 / 11.07 / 16.76) and the two that lost it are the two
most loaded (24.37 / 25.83). Tree identity is confounded with that only because I ran the tip legs
during busier windows — and leg D breaks the confound outright, since it is the *same artifact* as the
worst leg and it ran on the quietest one.

Legs A and D built to the **same JS hash `index-DbmXoAz6.js` and the same CSS hash**. One run lost the
loot family, the next did not. An artifact that passes and fails across runs is flake, whatever its
diff looks like.

## What each leg rules out

1. **The `.panel` change — ruled out by leg A.** It is this branch with `.panel` back to
   `position: absolute` (the css hash `D6uaDBig` proves the revert really shipped, and that hash is
   identical to the base's). Identical 6 rows still red. Removing my change did not fix anything, so my
   change was not causing it. Independently: all 7 shipped panels are direct children of `#ui-root`
   (`position: fixed; inset: 0`, no transform), so absolute and fixed share their containing block and
   the change is geometry-neutral — measured as a row in `tools/panel_anchor_probe.cjs`.
2. **A JS cost from the fader fix — ruled out by reading the driver.** `refresh()` in `settings.ts`
   only runs on a 300 ms interval **while the Options window is open** (`if (open) refresh()`, and the
   interval is cleared on close, `settings.ts:692-696`). During the loot sequence the window is closed,
   so the changed code does not execute at all, and `RT.audio?.getLevels?.()` is a property read.
3. **The branch being bad — softened by legs C and B.** The unmodified base and current `main` both
   score 90/91 with loot green. But those legs are 106 commits *behind* / *different from* the tip, so
   they are not a matched control for it; leg D is, and it clears the tip.
4. **Resource pressure as the mechanism — supported, not proven.** Every red leg is also a slow leg
   (`frameMedianMs` 216.7 / 283.3 vs 100), and those numbers are exact multiples of 83.3 ms — whole rAF
   frames dropped under software GL, not a JavaScript hot path. End-of-run fps was 6-11 in all five
   legs, including the green ones, so fps alone does not predict it either.

## What remains open, stated as precisely as I can say it

The loot-family rows are **run-to-run flaky on this scenario at this frame rate**, and in this sample
they track the host's load, not the tree: the pass/fail boundary is exactly the load boundary, and the
matched pair (A failed at load 25.83, D passed at 9.65, same bundle) is the controlled comparison.
`frameMedianMs` says the same thing from inside the page — 100 ms on the quiet legs, 216.7/283.3 on the
loaded ones, all exact multiples of 83.3 ms, i.e. whole rAF frames dropped under software GL rather
than a JavaScript path that only my build could have. I am not claiming load *is* the mechanism, only
that in five legs it explains the outcomes better than any property of the code does, and the fleet
already carries this as `B38 corpse loot clicks silently dropped (~33-38 %)`. The signature matches:
`mob killed` PASSes, `the kill left a clickable corpse` PASSes, `clicking a corpse opens the loot
window` FAILs, and loot then lands correctly later in the *same* run (leg E's own chat tail: `You
receive loot: Outfitter's Boots … Soft Fur-Lined Shoes`, B35 full-bag row passing two lines later).

**Two follow-ups worth someone's time, neither of which is mine:** (a) if the corpse clicker polled the
world rather than reading `corpse.x/z` from the kill row, the flake would be gone — the row already has
the coordinates; (b) these legs are 90/91 or 85/91 at 100-283 ms frames, so every click-timing row in
this scenario is gambling until the frame rate is raised or the rows wait on a condition rather than a
delay.

## Files

One pair per leg, named for what the leg was: `legC.*` (base `dc1babf`), `mainB.*` (control,
`origin/main`), `tipCssRevertedA.*` (leg A), `tipFull.*` (leg E, the branch tip as pushed),
`sameAsAagainD.*` (leg D, the repeat of A that passed). Each pair is `.smoke-log.txt`, the full
playwright transcript from the sandbox, and `.result.json`, the scenario's machine-readable row with
the bundle hashes, loadavg and `killedByResource:false`.

## Reproduce

```
git worktree add --detach /tmp/x <rev>     # revs: dc1babf, origin/main, or the tip + .panel reverted
python3 tools/daytona/run_playtest.py --name any --src /tmp/x --scenario script \
    --script tools/daytona/scenarios/run_gameplay_smoke.cjs --out /tmp/out --budget 22m --cpu 4 --mem 8
```

Compare the `css` field against your host `dist` to prove which CSS actually shipped — the JS hash
cannot match the host because vite stamps git HEAD into it and `git archive` carries no `.git`.
