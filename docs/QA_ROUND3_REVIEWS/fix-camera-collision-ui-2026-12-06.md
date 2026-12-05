# fix-camera-collision-ui — reviewed-clean-by-merge-verification, 2026-12-06
Range reviewed: merged at `f658ba7` (merge commit; lane branch fully absorbed — `git log --oneline origin/main..fix-camera-collision-ui` → 0).
Build check on main since the merge: aa2bf95 and f658ba7 both re-verified by me: `npx tsc --noEmit` -> (no output, exit 0); `npm run build` -> green (tails in SUMMARY baseline rows).

## Verification performed (instead of a fresh pass)
Per coordinator instruction this lane gets merge-verification, not re-review (their bundle ran 87/87 smoke; Director re-verified merged). Static traces on main@9c9f845 confirming the claimed fixes are actually IN the merge:
1. Camera collision seams present: `camStops`/`camAnchorFor`/`camEscape` — 2+ hits in `src/entities/PlayerAvatar.ts` (gate-board stop-and-lift path).
2. Quiet Info channel real, not a doc claim: `src/ui/Chat.ts:19` defines `{ id: 'info', label: 'Info', show: ['info'] }` with the routing doc at :8 and notice classifier at :11 — closes the ui-vfx pending item as the merge message claimed.
3. Lane evidence shipped: `playtests/round3/fix-camera-collision-ui/` exists as a main tree (34 evidence files incl. the 3.1 MB motion video, under the size bar).
4. Cross-lane forwards (trainee1 nave-wall cell, dark nave) were relayed — the first is now explicitly re-anchored by gameplay-data@588bef8's last commit; the second is the abbey-interior-kit lane's open item (see that file, finding #1).

## Findings
None new at this pass. Falsifiable claim for the record: any later main that loses `#info` tab or the camStops path while still claiming this lane merged is a regression introduced by a LATER merge, not by this one.

## Regression risk vs main
Zero remaining (it IS main). Files this lane changed (PlayerAvatar.ts, World.ts walk-bands, Chat.ts, Hud nameplate) are exactly the hot files this review round found others editing — see the ui-hud and combat-feel files' regression sections for the overlap map.

## Disposal / leak audit
Inherited from main (reviewed in Rounds 1-2). The lane added no per-frame listeners per its own evidence (10 Hz nameplate easing, shared gold-glow material) — spot-checked nameplate code on main: timers bounded, no per-frame bind. Clean.
