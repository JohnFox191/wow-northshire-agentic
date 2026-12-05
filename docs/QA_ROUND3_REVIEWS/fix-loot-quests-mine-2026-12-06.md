# fix-loot-quests-mine — re-check, 2026-12-06
Range reviewed: fully merged — `git log --oneline origin/main..fix-loot-quests-mine` → **0 commits** (lane absorbed before f658ba7; nothing diverged this round, so this is the requested re-check, not a new pass).
Build check: nothing to branch-build; its content is in main, which I verified green at aa2bf95 and f658ba7 this pass (SUMMARY baseline rows).

## Re-check performed (static traces on main@9c9f845)
1. Quest-item integrity rules live in the loot path: `src/combat/Loot.ts:215` (`if (!def?.questItem) continue;`) and `:222` (corpse drops keep non-quest loot + only quest items still `stranded`-eligible) — the lane's "you cannot lose or sell quest items out from under an active chain" rule is in force. lore-quests-npcs's sell list reuses the same flag (`Trade.ts:165` filters `questItem`, `:209` refuses them), i.e. the seam the next lane relied on exists and is honoured.
2. Bag contract: `BAG_CAPACITY` enforced at grant AND clamped by save-load (Hud.ts comment B25 documents the pairing; both sides verified present on main).
3. Mine-side fixes from the lane are inside the same file mine-walk-r3 now edits — the mine review (`mine-walk-r3-2026-12-06.md`) was read with the merged state as base, and found no regressions against these fixes.

## Findings
None. No player-visible behaviour on main contradicts anything this lane claimed (spot-checked quest-item sell/bag/save paths above).

## Regression risk vs main
Zero remaining. Forward risk is only mine-walk-r3's shadowFloor lattice (its P2 #1) nudging walkability in the mine — recommend the next smoke wave keeps the lane's original corpse-loot + quest-item driver scripts pointed at the merged mine branch.

## Disposal / leak audit
Inherited from main (Rounds 1-2 audits stand). Clean.
