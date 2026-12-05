# npc-forma-kit — peer code review, 2026-12-06
Range reviewed: `git log --oneline f181f65..c4f08cb` (1 commit, c4f08cb)
Build check on the branch: `npx tsc --noEmit` -> `(no output, exit 0)`; `npm run build` -> `✓ 71 modules transformed. ✓ built in 3.84s`

## Findings

1. [P2] Assets-only lane — consumers live on art-forma-characters, not here — 6 glbs (`defias_bandana_hood`, `kobold_candle_crown`, `npc_belt_baldric`, `npc_militia_helm`, `npc_pauldron`, `npc_spear`) + specs + READMEs, **0 src files**
   Why: all six load paths exist on the art lane (`CharacterGear.ts`: `M('npc_militia_helm')`, `M('defias_bandana_hood')`, `M('kobold_candle_crown')`, …). **c4f08cb is an ancestor of 82dc498** — one merge of the art lane absorbs kit + consumers. On this branch alone nothing visibly changes; any "NPCs look like the kit" claim must be tested on the art lane head, not here.
   Reproduce: `git diff --stat origin/main...c4f08cb` → 25 files, 0 src.
   Fix (owner's to implement): merge via art-forma-characters; nothing to fix in the kit itself.

Verified-good: asset names match the loader strings exactly (all six, checked one by one against `M()` call args on 82dc498); no name collisions with existing `public/models/**`; the bandana-hood's known integration defect (double headwear) is an art-lane finding, filed there.

## Regression risk vs main
None behavioural (no code). +~120 KB asset set fetched lazily only where mounted.

## Disposal / leak audit
No code on this branch — audit lives in `art-forma-characters-2026-12-06.md`.
