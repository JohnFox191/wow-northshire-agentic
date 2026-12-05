# lore-quests-npcs — peer code review, 2026-12-06
Range reviewed: `git log --oneline aa2bf95..28a70e8` (2 commits, first 8c2a5ba / last 28a70e8)
Build check on the branch: `npx tsc --noEmit` -> (no output, exit 0); `npm run build` -> `✓ 85 modules transformed. ✓ built in 5.18s`

## Findings

1. [P2] Trainer ranks stack across reloads — `src/ui/Trade.ts:253-254`
   Why: `this.trained = new Set<string>()` is in-session only (the file admits it: "in-session (a page reload re-buys, see report)"), and `train()` does `c.abilityRankBonus[row.ability] = (… ?? 0) + (row.bonus ?? 0)` — an ADDITIVE bump keyed by nothing persisted. Die/reload and buy "Heroic Strike Rank 2" again and the flat bonus applies a second time. Money-gated, so it is an exploit only for a player willing to pay twice — but the stat line silently lies about known ranks.
   Reproduce: buy a rank, note damage delta (`abilityRankBonus.heroic_strike` at `Combat.ts:487`), reload, buy the same rank again, note the second delta.
   Fix (owner's to implement): persist `trained` keys with the save (the save lane owns the slot) or dedupe on `abilityRankBonus` presence.

2. [P2] Refund path bypasses the spend seam — `src/ui/Trade.ts:194`
   Why: on a failed `grant()` (bags full) the purchase is unwound with `loot.moneyCopper += cost;` — a direct field write on a purse the file's own header swears is owned by `spendCopper`/`takeFromBag` ("never by reaching into bag/moneyCopper from out here"). It works because `spendCopper` is a plain subtraction, and `refreshBag()` is called — but it is exactly the asymmetry the seam was created to prevent; if spend ever learns a fee/animation the refund won't mirror it.
   Reproduce: read Trade.ts:19-20 vs :194; buy with full bags, watch the purse return.
   Fix (owner's to implement): add `Loot.refundCopper(n)` beside `spendCopper` and call it.

Verified-good (checked, no finding): coin integrity is otherwise airtight — `spendCopper` before every buy/train (`Trade.ts:192,252`), sells credit through the ONE `money.gained` listener in Loot (`src/combat/Loot.ts:70`) with the double-pay trap documented at `Trade.ts:211-213`; `heal()` is finite/dead/clamped-checked and returns the real gain (`src/combat/Combat.ts:602-609`); the Well Fed trickle runs in `Combat.update` and clamps to max (`Combat.ts:162-168`); quest `isNear` guards (`q.x && q.z`) match every shipped quest (no quest at x=0/z=0 in `src/data/quests.ts`); the content registry is first-registration-wins and console-warns on id clashes instead of doubling markers; `installLoreContent()` runs before `game.start()` so Quest/Npc/Enemy init all see the data; the `money` debug sentinel repaints through `refreshBag` (the honest path). Cross-lane: `RT.floaters?.spawn` optional-chains — survives with or without the combat-feel lane.

## Regression risk vs main
Touches `src/combat/Loot.ts`, `src/combat/Combat.ts`, `src/main.ts`, `src/ui/Runtime.ts` (multi-lane files) plus 8 new files under `src/content/` and `src/ui/Trade.ts`. `git merge-tree` vs main@9c9f845 predicts CLEAN merge. Overlap warnings: Combat.ts is also edited by combat-feel-abilities (their edits sit in the same `damage()`/update regions — merge the two lanes together and re-run the floater check), and main.ts is the universal append point. Merge AFTER or WITH combat-feel (its floaters regression needs this lane's heal/`+N` paths intact).

## Disposal / leak audit
| Resource | created-where | disposed-where | verdict |
|---|---|---|---|
| `#trade-style` <style> tag | TradeUi.init (guarded by byId) | page scope | clean |
| `#trade-window`, `#provisions-tray` DOM | TradeUi.init (once) | persist by design (hidden toggled) | clean |
| bus subs interact.npc / loot.acquired / quest.turnedIn / levelup | TradeUi.init (once each) | page scope (system lives for session) | clean |
| per-frame tray repaint | `update()` every frame | signature-guarded (`traySig`) — DOM rebuild only on change | clean (small per-frame array churn only) |
| window/DOM listeners on rows | rebuilt per render via `innerHTML=''` | GC with the nodes | clean |
| `trained` Set | TradeUi field | grows to rank count (bounded) | clean |
