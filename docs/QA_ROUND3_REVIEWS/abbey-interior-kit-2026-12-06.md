# abbey-interior-kit — peer code review, 2026-12-06
Range reviewed: `git log --oneline f181f65..29a638a` (2 commits, first 135ec68 / last 29a638a)
Build check on the branch: `npx tsc --noEmit` -> `(no output, exit 0)`; `npm run build` -> `✓ 71 modules transformed. ✓ built in 2.40s`

## Findings

1. [P2] The six new interior props are unreferenced everywhere — deliberately, but nobody has scheduled the placement — `public/models/abbey_{banner_stand,carpet_runner,font,lectern,pew,reredos}.glb`
   Why: the only abbey props the game loads today are the OLD `abbey_pew_row` entries in `src/world/FormaProps.ts:76-77` (main). Nothing on this branch, on world-landmarks-forma@3371d50, or on the art lane references the NEW glbs (`git grep abbey_reredos -- src/` → empty everywhere reviewed). The kit is waiting for the abbey-yard PropTable — which the landmarks lane admits is EMPTY until its L3s land. Player tail today: the dark-nave interior complaint from Round 3 stays fixed-to-zero by this lane's head; the fix claim ("interior reads as an abbey") can only be graded once a landmark table mounts these. Not the kit's fault, but the SUMMARY needs a named owner so the six meshes don't sit orphaned.
   Reproduce: `git grep -l abbey_font origin/main 29a638a 3371d50 82dc498 -- src/` → empty.
   Fix (owner's to implement): abbey-yard L3 worker places the kit via the PropTable contract (docs/LANDMARKS_FORMA_CONTRACT.md); until then this lane's verdict is DELIVERED-but-NOT-VISIBLE.

2. [P2 nit, merge-trap] Name collision near-miss: new `abbey_pew.glb` sits beside live `abbey_pew_row` asset — `src/world/FormaProps.ts:76`
   Why: substring-identical names make `grep abbey_pew` match both; the next editor wiring pews can silently mount the wrong one (the old row card vs the new mesh). Cheap to avoid: prefix the kit (`abbey_int_pew`) now, before any table references it.
   Reproduce: `git grep abbey_pew origin/main -- src/` shows only the `_row` asset; the new file never appears but greps as if it does.
   Fix (owner's to implement): rename-before-placement (free today, costs evidence after).

## Regression risk vs main
None behavioural (no src). Assets are new filenames (finding #2's confusion aside).

## Disposal / leak audit
No code — audit applies when placed (PropTable tier lazy-unlock handles create/dispose symmetry by contract; audit that at the placement review, not here).
