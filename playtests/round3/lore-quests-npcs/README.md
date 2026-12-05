# lore-quests-npcs — round 3 evidence (L2 contract row)

Subject: the Abbey trade windows the lane added (src/ui/Trade.ts + src/content/vendorApi.ts seams).
`before/` is origin/main aa2bf95 (no lane seams: no trade window, no provisions tray, no coin seam, eating does nothing); `after/` is this branch. Same driver both times: playtests/round3/lore-quests-npcs/drive.cjs, run in Daytona (lore-quests-trade-before2 / lore-quests-trade-after3), real clicks only, 1280x720.

after3 telemetry: ok=true, 16/16 checks, 0 console errors, page_bundle index-D6hwsPV7.js. before2 telemetry: ok=false, 2/17 — the failures ARE the before state.
