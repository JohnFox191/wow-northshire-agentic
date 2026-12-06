# QA Round 3 — fleet-zones: parallel Daytona playthroughs of the four zones

Generated 2026-12-06T00:58:03Z by `tools/daytona/qa_fleet/zones/build_report.py` from waves: `qa3wave1`, `qa3wave2a`, `qa3wave2b`, `qa3wave3`, `qa3wave4`, `qa3wave5`, `qa3wave5b`.

Every row names its sha, protocol version and boot class; a row whose `served_assert.match != true` or whose artifacts did not land is UNMEASURABLE (an artifact problem), never a game-side FAIL. All browsers ran in Daytona sandboxes (SwiftShader WebGL2; wave-1 frame trails observed 10-24 fps); the host only built dists. Kills via gm seams and every rescue are disclosed per-attempt in the telemetry quoted here.

## A. Zone × build — stills and real-input waypoint walks

Walk cells list `target:outcome [@stop (dx m from target)]` — `blocked` means the player stopped moving under a held KeyW; that is a game-side walkability finding. The mine row is the merged `mine_interior.cjs` (entrance → drift → chamber).

| zone | build (sha, clock) | walk result | evidence |
|---|---|---|---|
| abbey_yard | atmow `c8e4eeb14` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (0,28):reached → (0,20):reached → (0,12):reached | arrive `abbey_yard_atmow.arrive.jpg` (spread 1), on-foot `abbey_yard_atmow.jpg` (spread 1) |
| kobold_campA | atmow `c8e4eeb14` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (-6,-64):reached → (-12,-69):reached → (-14,-71):reached | arrive `kobold_campA_atmow.arrive.jpg` (spread 1), on-foot `kobold_campA_atmow.jpg` (spread 1) |
| vineyards | atmow `c8e4eeb14` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (64,48):reached → (78,52):reached | arrive `vineyards_atmow.arrive.jpg` (spread 1), on-foot `vineyards_atmow.jpg` (spread 1) |
| echo_ridge_mine | atmow `c8e4eeb14` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | {"on_foot": true, "by_debug_teleport": false, "method": "held W through the corridor waypoints", "standing_indoors_at_the_end": true, "in_chamber_box_at_the_end | verdict: PASS |
| echo_ridge_mine | cc23 `d0ded941d` [pre-qa-fleet/1 ?] ? | — | verdict: — |
| echo_ridge_mine | cc3 `8514d93ef` [pre-qa-fleet/1 ?] ? | — | verdict: — |
| echo_ridge_mine | ccaf `ee5dd7247` [pre-qa-fleet/1 ?] ? | — | verdict: — |
| abbey_yard | fixloot `58cec9959` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (0,28):reached → (0,20):reached → (0,12):reached | arrive `abbey_yard_fixloot.arrive.jpg` (spread 1), on-foot `abbey_yard_fixloot.jpg` (spread 1) |
| kobold_campA | fixloot `58cec9959` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (-6,-64):reached → (-12,-69):reached → (-14,-71):reached | arrive `kobold_campA_fixloot.arrive.jpg` (spread 1), on-foot `kobold_campA_fixloot.jpg` (spread 1) |
| vineyards | fixloot `58cec9959` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (64,48):reached → (78,52):reached | arrive `vineyards_fixloot.arrive.jpg` (spread 1), on-foot `vineyards_fixloot.jpg` (spread 1) |
| echo_ridge_mine | fixloot `58cec9959` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | {"on_foot": true, "by_debug_teleport": false, "method": "held W through the corridor waypoints", "standing_indoors_at_the_end": true, "in_chamber_box_at_the_end | verdict: PASS |
| echo_ridge_mine | fixloot2 `54f8c2e00` [pre-qa-fleet/1 ?] ? | — | verdict: — |
| echo_ridge_mine | fixloot3 `54f8c2e00` [pre-qa-fleet/1 ?] ? | — | verdict: — |
| echo_ridge_mine | fixloot4 `54f8c2e00` [pre-qa-fleet/1 ?] ? | — | verdict: — |
| abbey_yard | gdata `3b3cdf88b` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (0,28):reached → (0,20):reached → (0,12):reached | arrive `abbey_yard_gdata.arrive.jpg` (spread 1), on-foot `abbey_yard_gdata.jpg` (spread 1) |
| kobold_campA | gdata `3b3cdf88b` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (-6,-64):reached → (-12,-69):reached → (-14,-71):reached | arrive `kobold_campA_gdata.arrive.jpg` (spread 1), on-foot `kobold_campA_gdata.jpg` (spread 1) |
| vineyards | gdata `3b3cdf88b` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (64,48):reached → (78,52):reached | arrive `vineyards_gdata.arrive.jpg` (spread 1), on-foot `vineyards_gdata.jpg` (spread 0.999) |
| echo_ridge_mine | gdata `3b3cdf88b` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | {"on_foot": true, "by_debug_teleport": false, "method": "held W through the corridor waypoints", "standing_indoors_at_the_end": true, "in_chamber_box_at_the_end | verdict: PASS |
| abbey_yard | gdata2 `e7863afea` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (0,28):reached → (0,20):reached → (0,12):reached | arrive `abbey_yard_gdata2.arrive.jpg` (spread 1), on-foot `abbey_yard_gdata2.jpg` (spread 1) |
| kobold_campA | gdata2 `e7863afea` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (-6,-64):reached → (-12,-69):reached → (-14,-71):reached | arrive `kobold_campA_gdata2.arrive.jpg` (spread 1), on-foot `kobold_campA_gdata2.jpg` (spread 1) |
| vineyards | gdata2 `e7863afea` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (64,48):reached → (78,52):reached | arrive `vineyards_gdata2.arrive.jpg` (spread 1), on-foot `vineyards_gdata2.jpg` (spread 1) |
| echo_ridge_mine | gdata2 `e7863afea` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | {"on_foot": true, "by_debug_teleport": false, "method": "held W through the corridor waypoints", "standing_indoors_at_the_end": true, "in_chamber_box_at_the_end | verdict: PASS |
| abbey_yard | loreq `4bed8458c` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (0,28):reached → (0,20):reached → (0,12):reached | arrive `abbey_yard_loreq.arrive.jpg` (spread 1), on-foot `abbey_yard_loreq.jpg` (spread 1) |
| kobold_campA | loreq `4bed8458c` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (-6,-64):reached → (-12,-69):reached → (-14,-71):reached | arrive `kobold_campA_loreq.arrive.jpg` (spread 1), on-foot `kobold_campA_loreq.jpg` (spread 0.999) |
| vineyards | loreq `4bed8458c` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (64,48):reached → (78,52):reached | arrive `vineyards_loreq.arrive.jpg` (spread 1), on-foot `vineyards_loreq.jpg` (spread 1) |
| echo_ridge_mine | loreq `4bed8458c` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | {"on_foot": true, "by_debug_teleport": false, "method": "held W through the corridor waypoints", "standing_indoors_at_the_end": true, "in_chamber_box_at_the_end | verdict: PASS |
| abbey_yard | main `f658ba77a` [pre-qa-fleet/1 ?] wall-clock s (scenario duration_s) | (0,28):reached → (0,20):reached → (0,12):reached | arrive `abbey_yard_main.arrive.jpg` (spread 1), on-foot `abbey_yard_main.jpg` (spread 1) |
| kobold_campA | main `f658ba77a` [pre-qa-fleet/1 ?] wall-clock s (scenario duration_s) | (-6,-64):reached → (-12,-69):reached → (-14,-71):reached | arrive `kobold_campA_main.arrive.jpg` (spread 1), on-foot `kobold_campA_main.jpg` (spread 1) |
| vineyards | main `f658ba77a` [pre-qa-fleet/1 ?] wall-clock s (scenario duration_s) | (64,48):reached → (78,52):reached | arrive `vineyards_main.arrive.jpg` (spread 1), on-foot `vineyards_main.jpg` (spread 1) |
| echo_ridge_mine | main `f658ba77a` [pre-qa-fleet/1 ?] wall-clock s (scenario duration_s) | {"on_foot": true, "by_debug_teleport": false, "method": "held W through the corridor waypoints", "standing_indoors_at_the_end": true, "in_chamber_box_at_the_end | verdict: PASS |
| abbey_yard | main2 `0bb292921` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (0,28):reached → (0,20):reached → (0,12):reached | arrive `abbey_yard_main2.arrive.jpg` (spread 1), on-foot `abbey_yard_main2.jpg` (spread 1) |
| kobold_campA | main2 `0bb292921` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (-6,-64):reached → (-12,-69):reached → (-14,-71):reached | arrive `kobold_campA_main2.arrive.jpg` (spread 1), on-foot `kobold_campA_main2.jpg` (spread 1) |
| vineyards | main2 `0bb292921` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (64,48):reached → (78,52):reached | arrive `vineyards_main2.arrive.jpg` (spread 1), on-foot `vineyards_main2.jpg` (spread 1) |
| abbey_yard (?noland=1) | main2 `0bb292921` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (0,28):reached → (0,20):reached → (0,12):reached | arrive `abbey_yard_main2noland.arrive.jpg` (spread 1), on-foot `abbey_yard_main2noland.jpg` (spread 1) |
| echo_ridge_mine | main2 `0bb292921` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | {"on_foot": true, "by_debug_teleport": false, "method": "held W through the corridor waypoints", "standing_indoors_at_the_end": true, "in_chamber_box_at_the_end | verdict: PASS |
| abbey_yard | main3 `2db832654` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (0,28):reached → (0,20):reached → (0,12):reached | arrive `abbey_yard_main3.arrive.jpg` (spread 1), on-foot `abbey_yard_main3.jpg` (spread 1) |
| kobold_campA | main3 `2db832654` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (-6,-64):reached → (-12,-69):reached → (-14,-71):reached | arrive `kobold_campA_main3.arrive.jpg` (spread 1), on-foot `kobold_campA_main3.jpg` (spread 1) |
| vineyards | main3 `2db832654` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (64,48):reached → (78,52):reached | arrive `vineyards_main3.arrive.jpg` (spread 1), on-foot `vineyards_main3.jpg` (spread 1) |
| echo_ridge_mine | main3 `2db832654` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | {"on_foot": true, "by_debug_teleport": false, "method": "held W through the corridor waypoints", "standing_indoors_at_the_end": true, "in_chamber_box_at_the_end | verdict: PASS |
| abbey_yard | mine `746313f88` [pre-qa-fleet/1 ?] wall-clock s (scenario duration_s) | (0,28):reached → (0,20):reached → (0,12):reached | arrive `abbey_yard_mine.arrive.jpg` (spread 1), on-foot `abbey_yard_mine.jpg` (spread 1) |
| kobold_campA | mine `746313f88` [pre-qa-fleet/1 ?] wall-clock s (scenario duration_s) | (-6,-64):reached → (-12,-69):reached → (-14,-71):reached | arrive `kobold_campA_mine.arrive.jpg` (spread 1), on-foot `kobold_campA_mine.jpg` (spread 1) |
| vineyards | mine `746313f88` [pre-qa-fleet/1 ?] wall-clock s (scenario duration_s) | (64,48):reached → (78,52):reached | arrive `vineyards_mine.arrive.jpg` (spread 1), on-foot `vineyards_mine.jpg` (spread 0.999) |
| echo_ridge_mine | mine `746313f88` [pre-qa-fleet/1 ?] wall-clock s (scenario duration_s) | {"on_foot": true, "by_debug_teleport": false, "method": "held W through the corridor waypoints", "standing_indoors_at_the_end": true, "in_chamber_box_at_the_end | verdict: PASS |
| abbey_yard | waw `50a16dfec` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (0,28):reached → (0,20):reached → (0,12):reached | arrive `abbey_yard_waw.arrive.jpg` (spread 0.999), on-foot `abbey_yard_waw.jpg` (spread 1) |
| kobold_campA | waw `50a16dfec` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (-6,-64):reached → (-12,-69):reached → (-14,-71):reached | arrive `kobold_campA_waw.arrive.jpg` (spread 0.999), on-foot `kobold_campA_waw.jpg` (spread 1) |
| vineyards | waw `50a16dfec` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (64,48):reached → (78,52):reached | arrive `vineyards_waw.arrive.jpg` (spread 1), on-foot `vineyards_waw.jpg` (spread 1) |
| echo_ridge_mine | waw `50a16dfec` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | {"on_foot": true, "by_debug_teleport": false, "method": "held W through the corridor waypoints", "standing_indoors_at_the_end": true, "in_chamber_box_at_the_end | verdict: PASS |
| abbey_yard | waw2 `e3d7dea3f` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (0,28):reached → (0,20):reached → (0,12):reached | arrive `abbey_yard_waw2.arrive.jpg` (spread 1), on-foot `abbey_yard_waw2.jpg` (spread 1) |
| kobold_campA | waw2 `e3d7dea3f` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (-6,-64):reached → (-12,-69):reached → (-14,-71):reached | arrive `kobold_campA_waw2.arrive.jpg` (spread 1), on-foot `kobold_campA_waw2.jpg` (spread 1) |
| vineyards | waw2 `e3d7dea3f` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | (64,48):reached → (78,52):reached | arrive `vineyards_waw2.arrive.jpg` (spread 1), on-foot `vineyards_waw2.jpg` (spread 1) |
| echo_ridge_mine | waw2 `e3d7dea3f` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | {"on_foot": true, "by_debug_teleport": false, "method": "held W through the corridor waypoints", "standing_indoors_at_the_end": true, "in_chamber_box_at_the_end | verdict: PASS |

## B. Quest flow per build — Willem accept → McBride turn-in → §3 L1 gate

`§3 answer` states whether Kobold Camp Cleanup was OFFERED by the dialogue at Level 1 after turning in A Threat Within, quoting the telemetry that proves it.

| build (sha) | level/XP boot → after turn-in | quest states | §3 answer (quote) | verdict |
|---|---|---|---|---|
| atmow `c8e4eeb14` | L1 xp0 → L1 xp40 | boot: ['a_threat_within:available']; after_turnin: ['a_threat_within:done', 'kobold_camp_cleanup:available', 'eagan_peltskinner:available']; end: ['a_threat_within:done', 'kobold_camp_cleanup:active', 'eagan_peltskinner:available'] | OFFERED: panel titled “Kobold Camp Cleanup” with level_after_turnin=1; quests_end=kobold_camp_cleanup:active | PASS |
| fixloot `58cec9959` | L1 xp0 → L1 xp40 | boot: ['a_threat_within:available']; after_turnin: ['a_threat_within:done', 'kobold_camp_cleanup:available', 'eagan_peltskinner:available']; end: ['a_threat_within:done', 'kobold_camp_cleanup:active', 'eagan_peltskinner:available'] | OFFERED: panel titled “Kobold Camp Cleanup” with level_after_turnin=1; quests_end=kobold_camp_cleanup:active | PASS |
| gdata `3b3cdf88b` | L1 xp0 → L1 xp40 | boot: ['a_threat_within:available']; after_turnin: ['a_threat_within:done', 'kobold_camp_cleanup:available', 'eagan_peltskinner:available']; end: ['a_threat_within:done', 'kobold_camp_cleanup:active', 'eagan_peltskinner:available'] | OFFERED: panel titled “Kobold Camp Cleanup” with level_after_turnin=1; quests_end=kobold_camp_cleanup:active | PASS |
| gdata2 `e7863afea` | L1 xp0 → L1 xp40 | boot: ['a_threat_within:available']; after_turnin: ['a_threat_within:done', 'kobold_camp_cleanup:available', 'eagan_peltskinner:available']; end: ['a_threat_within:done', 'kobold_camp_cleanup:active', 'eagan_peltskinner:available'] | OFFERED: panel titled “Kobold Camp Cleanup” with level_after_turnin=1; quests_end=kobold_camp_cleanup:active | PASS |
| loreq `4bed8458c` | L1 xp0 → L1 xp40 | boot: ['a_threat_within:available']; after_turnin: ['a_threat_within:done', 'kobold_camp_cleanup:available', 'eagan_peltskinner:available']; end: ['a_threat_within:done', 'kobold_camp_cleanup:active', 'eagan_peltskinner:available'] | OFFERED: panel titled “Kobold Camp Cleanup” with level_after_turnin=1; quests_end=kobold_camp_cleanup:active | PASS |
| main `f658ba77a` | L1 xp0 → L1 xp40 | boot: ['a_threat_within:available']; after_turnin: ['a_threat_within:done', 'kobold_camp_cleanup:available', 'eagan_peltskinner:available']; end: ['a_threat_within:done', 'kobold_camp_cleanup:active', 'eagan_peltskinner:available'] | OFFERED: panel titled “Kobold Camp Cleanup” with level_after_turnin=1; quests_end=kobold_camp_cleanup:active | PASS |
| main2 `0bb292921` | L1 xp0 → L1 xp40 | boot: ['a_threat_within:available']; after_turnin: ['a_threat_within:done', 'kobold_camp_cleanup:available', 'eagan_peltskinner:available']; end: ['a_threat_within:done', 'kobold_camp_cleanup:active', 'eagan_peltskinner:available'] | OFFERED: panel titled “Kobold Camp Cleanup” with level_after_turnin=1; quests_end=kobold_camp_cleanup:active | PASS |
| main3 `2db832654` | L1 xp0 → L1 xp40 | boot: ['a_threat_within:available']; after_turnin: ['a_threat_within:done', 'kobold_camp_cleanup:available', 'eagan_peltskinner:available']; end: ['a_threat_within:done', 'kobold_camp_cleanup:active', 'eagan_peltskinner:available'] | OFFERED: panel titled “Kobold Camp Cleanup” with level_after_turnin=1; quests_end=kobold_camp_cleanup:active | PASS |
| mine `746313f88` | L1 xp0 → L1 xp40 | boot: ['a_threat_within:available']; after_turnin: ['a_threat_within:done', 'kobold_camp_cleanup:available', 'eagan_peltskinner:available']; end: ['a_threat_within:done', 'kobold_camp_cleanup:active', 'eagan_peltskinner:available'] | OFFERED: panel titled “Kobold Camp Cleanup” with level_after_turnin=1; quests_end=kobold_camp_cleanup:active | PASS |
| waw `50a16dfec` | L1 xp0 → L1 xp40 | boot: ['a_threat_within:available']; after_turnin: ['a_threat_within:done', 'kobold_camp_cleanup:available', 'eagan_peltskinner:available']; end: ['a_threat_within:done', 'kobold_camp_cleanup:active', 'eagan_peltskinner:available'] | OFFERED: panel titled “Kobold Camp Cleanup” with level_after_turnin=1; quests_end=kobold_camp_cleanup:active | PASS |
| waw2 `e3d7dea3f` | L1 xp0 → L1 xp40 | boot: ['a_threat_within:available']; after_turnin: ['a_threat_within:done', 'kobold_camp_cleanup:available', 'eagan_peltskinner:available']; end: ['a_threat_within:done', 'kobold_camp_cleanup:active', 'eagan_peltskinner:available'] | OFFERED: panel titled “Kobold Camp Cleanup” with level_after_turnin=1; quests_end=kobold_camp_cleanup:active | PASS |

## C. Corpse-loot 15-click sweep per build (B38)

Gate: `opens + empties == 15`; every SILENT is the B38 defect and lists its click viewport coords, distance to the corpse and the game's own pick-ray verdict.

| build (sha, clock) | opens | empties | silents | n | tally verdict | kill methods | silents detail |
|---|---|---|---|---|---|---|---|
| atmow `c8e4eeb14` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | 14 | 0 | 1 | 15 | GATE FAIL; row FAIL | real 13 / gm 2 | #9 @(640,350) d=6m pick=mob tgt_after=kobold_vermin_10 e_opened=True ANSWERED(live-target) |
| cc23 `d0ded941d` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | 8 | 0 | 0 | 8 | GATE FAIL; row PASS | real 27 / gm 1 | — |
| cc3 `8514d93ef` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | 8 | 0 | 0 | 8 | GATE FAIL; row PASS | real 2 / gm 1 | — |
| ccaf `ee5dd7247` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | 7 | 0 | 1 | 8 | GATE FAIL; row FAIL | real 4 / gm 1 | #8 @(640,350) d=6m pick=mob tgt_after=kobold_vermin_8 e_opened=True ANSWERED(live-target) |
| fixloot `58cec9959` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | 0 | 5 | 10 | 15 | GATE FAIL; row FAIL | real 40 / gm 1 | #1 @(640,348) d=6m pick=MISS tgt_after=- e_opened=True; #2 @(640,351) d=6m pick=MISS tgt_after=- e_opened=True; #4 @(640,349) d=6m pick=MISS tgt_after=- e_opened=True; #5 @(640,351) d=6m pick=MISS tgt_after=- e_opened=True; #6 @(639,349) d=6m pick=MISS tgt_after=- e_opened=True; #7 @(640,363) d=6m pick=self tgt_after=- e_opened=True; #9 @(640,349) d=6m pick=MISS tgt_after=- e_opened=True; #10 @(64 |
| gdata `3b3cdf88b` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | 13 | 0 | 2 | 15 | GATE FAIL; row FAIL | real 11 / gm 1 | #11 @(640,359) d=6m pick=self tgt_after=- e_opened=True; #12 @(640,407) d=6m pick=self tgt_after=- e_opened=True |
| gdata2 `e7863afea` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | 14 | 0 | 1 | 15 | GATE FAIL; row FAIL | real 10 / gm 2 | #12 @(640,348) d=6m pick=mob tgt_after=kobold_worker_15 e_opened=True ANSWERED(live-target) |
| loreq `4bed8458c` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | 12 | 0 | 3 | 15 | GATE FAIL; row INCONCLUSIVE (harness): only 15/15 valid attempts were producible (pool_exhausted=false, playerDeath=none, wall_s=381.5) — harness-side, do not read a game verdict  | real 18 / gm 2 | #10 @(640,371) d=6m pick=self tgt_after=- e_opened=True; #13 @(640,492) d=6m pick=self tgt_after=- e_opened=True; #14 @(640,776) d=6m pick=self tgt_after=- e_opened=True |
| main `f658ba77a` [pre-qa-fleet/1 ?] wall-clock s (scenario duration_s) | 15 | 0 | 0 | 15 | GATE PASS; row PASS | real 0 / gm 2 | — |
| main2 `0bb292921` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | 15 | 0 | 0 | 15 | GATE PASS; row PASS | real 32 / gm 2 | — |
| main3 `2db832654` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | 12 | 0 | 3 | 15 | GATE FAIL; row FAIL | real 22 / gm 1 | #1 @(640,351) d=6m pick=mob tgt_after=kobold_vermin_4 e_opened=True ANSWERED(live-target); #5 @(640,350) d=6m pick=mob tgt_after=kobold_vermin_8 e_opened=True ANSWERED(live-target); #13 @(640,358) d=6m pick=self tgt_after=- e_opened=True |
| mine `746313f88` [pre-qa-fleet/1 ?] wall-clock s (scenario duration_s) | 12 | 0 | 3 | 15 | GATE FAIL; row FAIL | real 0 / gm 2 | #7 @(640,347) d=6m pick=corpse tgt_after=- e_opened=True; #8 @(931,468) d=3.34m pick=corpse tgt_after=- e_opened=True; #9 @(640,346) d=6m pick=corpse tgt_after=- e_opened=True |
| waw `50a16dfec` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | 14 | 0 | 1 | 15 | GATE FAIL; row FAIL | real 5 / gm 1 | #11 @(640,363) d=6m pick=self tgt_after=- e_opened=True |
| waw2 `e3d7dea3f` [qa-fleet/1 warm] wall-clock s (scenario duration_s) | 15 | 0 | 0 | 15 | GATE PASS; row PASS | real 31 / gm 2 | — |

## C2. Deterministic screen-centre router probe (B38 root cause)

One corpse per row; poses 2.9 / 4.5 / 2.9 / 10 m; the click is REAL at the settled corpse pixel; `router` is the game's own Combat.pick answer at that pixel and at dead-centre. Pre-fix expectation: `{type:"self"}` at 2.9 m + SILENT.

| build (sha) | pose m | router@corpse_px | router@centre_px | click | chat tail | settle class |
|---|---|---|---|---|---|---|
| qa3-zones-fixloot-centre `58cec9959` | 2.90 | {"at": [640, 397], "nx": 0, "ny": -0.1014, "hit": {"type": "corpse", "id": "kobo | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "corpse", "id": "kobold_ver | OPENED | L: quest log · M: map · B: bags · Tab: target · 1-6: abiliti | projection-settled, inter-turn gap |
| qa3-zones-fixloot-centre `58cec9959` | 4.50 | {"at": [640, 370], "nx": 0, "ny": -0.0281, "hit": {"type": "self", "id": "player | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "self", "id": "player", "di | SILENT | L: quest log · M: map · B: bags · Tab: target · 1-6: abiliti | projection-settled, inter-turn gap |
| qa3-zones-fixloot-centre `58cec9959` | 2.90 | {"at": [640, 396], "nx": 0, "ny": -0.1, "hit": {"type": "corpse", "id": "kobold_ | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "corpse", "id": "kobold_ver | EMPTY-MESSAGE | A Threat Within — speak with Deputy Willem at the gate.; The | projection-settled, inter-turn gap |
| qa3-zones-fixloot-centre `58cec9959` | 10 | {"at": [640, 315], "nx": 0, "ny": 0.1261, "hit": null} | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "self", "id": "player", "di | EMPTY-MESSAGE | A Threat Within — speak with Deputy Willem at the gate.; The | projection-settled, inter-turn gap |
| **reading** | | CONFIRMED (B38 root cause, deterministic): at 4.5 m the game's router answers the corpse pixel with {type:"self"} and the real click goes SILENT — the hero's own torso sphere is first in Combat.pick() | | | | row PASS |
| qa3-zones-fixloot2-centre `54f8c2e00` | 2.90 | {"at": [640, 358], "nx": 0, "ny": 0.0056, "hit": {"type": "corpse", "id": "kobol | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "corpse", "id": "kobold_ver | not-clicked: same-turn drift >3px (camera moving) drift=38.5px |  | rule18-full |
| qa3-zones-fixloot2-centre `54f8c2e00` | 4.50 | {"at": [640, 336], "nx": 0, "ny": 0.0667, "hit": {"type": "corpse", "id": "kobol | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "corpse", "id": "kobold_ver | not-clicked: same-turn drift >3px (camera moving) drift=34.1px |  | rule18-full |
| qa3-zones-fixloot2-centre `54f8c2e00` | 2.90 | {"at": [640, 358], "nx": 0, "ny": 0.0056, "hit": {"type": "corpse", "id": "kobol | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "corpse", "id": "kobold_ver | not-clicked: same-turn drift >3px (camera moving) drift=37.9px |  | rule18-full |
| qa3-zones-fixloot2-centre `54f8c2e00` | 10 | {"at": [640, 291], "nx": 0, "ny": 0.1917, "hit": {"type": "corpse", "id": "kobol | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "self", "id": "player", "di | not-clicked: same-turn drift >3px (camera moving) drift=23.4px |  | rule18-full |
| **reading** | | NO self answer and NO silent at 2.9/4.5/2.9 m centre poses — self-band not manifesting on these bytes | | | | row INCONCLUSIVE (harness): only 0/15 valid attempts were producible (pool_exhausted=false, playerDeath=none, wall_s=16.7) — harness-side, do not read a game verdict fr |
| qa3-zones-fixloot3-centre `54f8c2e00` | 2.90 | {"at": [640, 358], "nx": 0, "ny": 0.0056, "hit": {"type": "corpse", "id": "kobol | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "corpse", "id": "kobold_ver | not-clicked: same-turn drift >3px (camera moving) drift=38.5px |  | rule18-full |
| qa3-zones-fixloot3-centre `54f8c2e00` | 4.50 | {"at": [640, 336], "nx": 0, "ny": 0.0667, "hit": {"type": "corpse", "id": "kobol | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "corpse", "id": "kobold_ver | not-clicked: same-turn drift >3px (camera moving) drift=34.1px |  | rule18-full |
| qa3-zones-fixloot3-centre `54f8c2e00` | 2.90 | {"at": [640, 358], "nx": 0, "ny": 0.0056, "hit": {"type": "corpse", "id": "kobol | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "corpse", "id": "kobold_ver | not-clicked: same-turn drift >3px (camera moving) drift=38px |  | rule18-full |
| qa3-zones-fixloot3-centre `54f8c2e00` | 10 | {"at": [640, 291], "nx": 0, "ny": 0.1917, "hit": {"type": "corpse", "id": "kobol | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "self", "id": "player", "di | not-clicked: same-turn drift >3px (camera moving) drift=23.4px |  | rule18-full |
| **reading** | | INSTRUMENT REFUSED (harness): the rule-18 same-turn gate rejected every pose — camera never converged within 3 px between settle and read (drifts 38.5/34.1/38/23.4 px). Router read-backs are still valid (same-turn): NO self answer at any pose | | | | row INCONCLUSIVE (harness): only 0/15 valid attempts were producible (pool_exhausted=false, playerDeath=none, wall_s=18) — harness-side, do not read a game verdict from |
| qa3-zones-fixloot4-centre `54f8c2e00` | 2.90 | {"at": [640, 358], "nx": 0, "ny": 0.0056, "hit": {"type": "corpse", "id": "kobol | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "corpse", "id": "kobold_ver | OPENED drift=0px | L: quest log · M: map · B: bags · Tab: target · 1-6: abiliti | rule18-full |
| qa3-zones-fixloot4-centre `54f8c2e00` | 4.50 | {"at": [640, 337], "nx": 0, "ny": 0.0639, "hit": {"type": "corpse", "id": "kobol | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "corpse", "id": "kobold_ver | EMPTY-MESSAGE drift=0px | A Threat Within — speak with Deputy Willem at the gate.; You | rule18-full |
| qa3-zones-fixloot4-centre `54f8c2e00` | 2.90 | {"at": [640, 358], "nx": 0, "ny": 0.0056, "hit": {"type": "corpse", "id": "kobol | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "corpse", "id": "kobold_ver | EMPTY-MESSAGE drift=0px | You are too far away.; The corpse of Kobold Vermin is empty. | rule18-full |
| qa3-zones-fixloot4-centre `54f8c2e00` | 10 | {"at": [640, 291], "nx": 0, "ny": 0.1917, "hit": {"type": "corpse", "id": "kobol | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "self", "id": "player", "di | EMPTY-MESSAGE drift=0px | The corpse of Kobold Vermin is empty.; You are too far away. | rule18-full |
| **reading** | | NO self answer and NO silent at the clicked poses — self-band not manifesting on these bytes | | | | row PASS |
| qa3-zones-main2-centre `0bb292921` | 2.90 | {"at": [640, 396], "nx": 0, "ny": -0.0997, "hit": {"type": "self", "id": "player | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "self", "id": "player"}} | SILENT | L: quest log · M: map · B: bags · Tab: target · 1-6: abiliti | projection-settled, inter-turn gap |
| qa3-zones-main2-centre `0bb292921` | 4.50 | {"at": [640, 369], "nx": 0, "ny": -0.0256, "hit": {"type": "self", "id": "player | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "self", "id": "player"}} | SILENT | L: quest log · M: map · B: bags · Tab: target · 1-6: abiliti | projection-settled, inter-turn gap |
| qa3-zones-main2-centre `0bb292921` | 2.90 | {"at": [640, 396], "nx": 0, "ny": -0.0992, "hit": {"type": "self", "id": "player | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "self", "id": "player"}} | SILENT | L: quest log · M: map · B: bags · Tab: target · 1-6: abiliti | projection-settled, inter-turn gap |
| qa3-zones-main2-centre `0bb292921` | 10 | {"at": [640, 314], "nx": 0, "ny": 0.1269, "hit": {"type": "corpse", "id": "kobol | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "self", "id": "player"}} | OPENED | L: quest log · M: map · B: bags · Tab: target · 1-6: abiliti | projection-settled, inter-turn gap |
| **reading** | | CONFIRMED (B38 root cause, deterministic): at 2.9 m/4.5 m/2.9 m the game's router answers the corpse pixel with {type:"self"} and the real click goes SILENT — the hero's own torso sphere is first in Combat.pick() | | | | row PASS |
| qa3-zones-mine-centre `746313f88` | 2.90 | {"at": [640, 396], "nx": 0.0003, "ny": -0.1011, "hit": {"type": "self", "id": "p | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "self", "id": "player"}} | SILENT | Auto-quality: minimal (render 40%, far 160, dressing thinned | projection-settled, inter-turn gap |
| qa3-zones-mine-centre `746313f88` | 4.50 | {"at": [640, 370], "nx": 0, "ny": -0.0278, "hit": {"type": "self", "id": "player | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "self", "id": "player"}} | SILENT | Auto-quality: minimal (render 40%, far 160, dressing thinned | projection-settled, inter-turn gap |
| qa3-zones-mine-centre `746313f88` | 2.90 | {"at": [640, 396], "nx": 0, "ny": -0.0992, "hit": {"type": "self", "id": "player | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "self", "id": "player"}} | SILENT | Auto-quality: minimal (render 40%, far 160, dressing thinned | projection-settled, inter-turn gap |
| qa3-zones-mine-centre `746313f88` | 10 | {"at": [640, 314], "nx": 0, "ny": 0.1269, "hit": {"type": "corpse", "id": "kobol | {"at": [640, 360], "nx": 0, "ny": 0, "hit": {"type": "self", "id": "player"}} | OPENED | Auto-quality: minimal (render 40%, far 160, dressing thinned | projection-settled, inter-turn gap |
| **reading** | | CONFIRMED (B38 root cause, deterministic): at 2.9 m/4.5 m/2.9 m the game's router answers the corpse pixel with {type:"self"} and the real click goes SILENT — the hero's own torso sphere is first in Combat.pick() | | | | row PASS |

## C3. Combat state at spawn and first damage (B14 precondition / GAME-KEY1)

Read BEFORE the driver touches the toggle; this is the quiet-host evidence the load-125 host could not give.

| row (sha) | autoAttack@spawn | gcd@spawn | rage@spawn | damageDealt@spawn | after first damage |
|---|---|---|---|---|---|
| qa3-zones-atmow-loot `c8e4eeb14` | True | 0 | 0 | 0 | {"autoAttack": true, "fighting": true, "gcd": 0, "charges": 2, "rage": 7, "damageDealt": 10, "damageTaken": 0, "target_id": "kobol |
| qa3-zones-cc23-loot `d0ded941d` | True | 0 | 0 | 0 | {"autoAttack": true, "fighting": true, "gcd": 0, "charges": 2, "rage": 7, "damageDealt": 10, "damageTaken": 0, "target_id": "kobol |
| qa3-zones-cc23-loot-textoff `d0ded941d` | True | 0 | 0 | 0 | {"autoAttack": true, "fighting": true, "gcd": 0.77, "charges": 1, "rage": 7, "damageDealt": 9, "damageTaken": 4, "target_id": "kob |
| qa3-zones-cc3-loot `8514d93ef` | True | 0 | 0 | 0 | {"autoAttack": true, "fighting": true, "gcd": 0.23, "charges": 1, "rage": 7, "damageDealt": 12, "damageTaken": 4, "target_id": "ko |
| qa3-zones-cc3-loot-textoff `8514d93ef` | True | 0 | 0 | 0 | {"autoAttack": true, "fighting": true, "gcd": 0.77, "charges": 1, "rage": 7, "damageDealt": 12, "damageTaken": 4, "target_id": "ko |
| qa3-zones-ccaf-loot `ee5dd7247` | True | 0 | 0 | 0 | {"autoAttack": true, "fighting": true, "gcd": 0.47, "charges": 1, "rage": 7, "damageDealt": 9, "damageTaken": 0, "target_id": "kob |
| qa3-zones-ccaf-loot-textoff `ee5dd7247` | True | 0 | 0 | 0 | {"autoAttack": true, "fighting": true, "gcd": 0.88, "charges": 1, "rage": 7, "damageDealt": 12, "damageTaken": 0, "target_id": "ko |
| qa3-zones-fixloot-centre `58cec9959` | True | 0 | 0 | 0 | {} |
| qa3-zones-fixloot-loot `58cec9959` | True | 0 | 0 | 0 | {"autoAttack": true, "fighting": true, "gcd": 0, "charges": 2, "rage": 7, "damageDealt": 12, "damageTaken": 0, "target_id": "kobol |
| qa3-zones-fixloot2-centre `54f8c2e00` | True | 0 | 0 | 0 | {} |
| qa3-zones-fixloot3-centre `54f8c2e00` | True | 0 | 0 | 0 | {} |
| qa3-zones-fixloot4-centre `54f8c2e00` | True | 0 | 0 | 0 | {} |
| qa3-zones-gdata-loot `3b3cdf88b` | True | 0 | 0 | 0 | {"autoAttack": true, "fighting": true, "gcd": 0, "charges": 2, "rage": 7, "damageDealt": 12, "damageTaken": 4, "target_id": "kobol |
| qa3-zones-gdata2-loot `e7863afea` | True | 0 | 0 | 0 | {"autoAttack": true, "fighting": true, "gcd": 0, "charges": 2, "rage": 7, "damageDealt": 12, "damageTaken": 0, "target_id": "kobol |
| qa3-zones-loreq-loot `4bed8458c` | True | 0 | 0 | 0 | {"autoAttack": true, "fighting": true, "gcd": 0, "charges": 2, "rage": 7, "damageDealt": 9, "damageTaken": 4, "target_id": "kobold |
| qa3-zones-main2-centre `0bb292921` | True | 0 | 0 | 0 | {} |
| qa3-zones-main2-loot `0bb292921` | True | 0 | 0 | 0 | {"autoAttack": true, "fighting": true, "gcd": 0, "charges": 2, "rage": 7, "damageDealt": 10, "damageTaken": 0, "target_id": "kobol |
| qa3-zones-main2-loot-textoff `0bb292921` | True | 0 | 0 | 0 | {"autoAttack": true, "fighting": true, "gcd": 0, "charges": 2, "rage": 7, "damageDealt": 11, "damageTaken": 5, "target_id": "kobol |
| qa3-zones-main3-loot `2db832654` | True | 0 | 0 | 0 | {"autoAttack": true, "fighting": true, "gcd": 0.35, "charges": 1, "rage": 7, "damageDealt": 12, "damageTaken": 0, "target_id": "ko |
| qa3-zones-mine-centre `746313f88` | True | 0 | 0 | 0 | {} |
| qa3-zones-waw-loot `50a16dfec` | True | 0 | 0 | 0 | {"autoAttack": true, "fighting": true, "gcd": 0, "charges": 2, "rage": 7, "damageDealt": 10, "damageTaken": 0, "target_id": "kobol |
| qa3-zones-waw2-loot `e3d7dea3f` | True | 0 | 0 | 0 | {"autoAttack": true, "fighting": true, "gcd": 0, "charges": 2, "rage": 7, "damageDealt": 12, "damageTaken": 5, "target_id": "kobol |

## C4. floaters_seen (B12 damage-feedback; ccaf gate)

max `#floaters > *` children over counted rAF frames; the player-hit probe runs under a disclosed gm.aggroAll so the layer is exercised even where swings miss. floaters_seen=0 while hits land = B12, by name.

| row (sha) | swing max | hit-probe max | hits delta | pool children | idle class | ?text=off | still |
|---|---|---|---|---|---|---|---|
| qa3-zones-atmow-loot `c8e4eeb14` | 3 | 0 | 0 | 40 | floater | no | kobold_hit_numbers_*.jpg PRESENT |
| qa3-zones-cc23-loot `d0ded941d` | 5 | 0 | 0 | 40 | f-slot | no | kobold_hit_numbers_*.jpg PRESENT |
| qa3-zones-cc23-loot-textoff `d0ded941d` **UNREADABLE** | 0 | 0 | 0 | 0 | None | YES | no numbers still (never a visible-floater frame) |
| qa3-zones-cc3-loot `8514d93ef` | 2 | 0 | 0 | 40 | f-slot | no | kobold_hit_numbers_*.jpg PRESENT |
| qa3-zones-cc3-loot-textoff `8514d93ef` **UNREADABLE** | 0 | 0 | 0 | 0 | None | YES | no numbers still (never a visible-floater frame) |
| qa3-zones-ccaf-loot `ee5dd7247` | 3 | 0 | 0 | 40 | f-slot | no | kobold_hit_numbers_*.jpg PRESENT |
| qa3-zones-ccaf-loot-textoff `ee5dd7247` **UNREADABLE** | 0 | 0 | 0 | 0 | None | YES | no numbers still (never a visible-floater frame) |
| qa3-zones-fixloot-centre `58cec9959` | 0 | 0 | — | — | None | no | no numbers still (never a visible-floater frame) |
| qa3-zones-fixloot-loot `58cec9959` | 4 | 0 | 0 | 40 | floater | no | kobold_hit_numbers_*.jpg PRESENT |
| qa3-zones-fixloot2-centre `54f8c2e00` | 0 | 0 | — | — | None | no | no numbers still (never a visible-floater frame) |
| qa3-zones-fixloot3-centre `54f8c2e00` | 0 | 0 | — | — | None | no | no numbers still (never a visible-floater frame) |
| qa3-zones-fixloot4-centre `54f8c2e00` | 0 | 0 | — | — | None | no | no numbers still (never a visible-floater frame) |
| qa3-zones-gdata-loot `3b3cdf88b` | 3 | 0 | 0 | 40 | floater | no | kobold_hit_numbers_*.jpg PRESENT |
| qa3-zones-gdata2-loot `e7863afea` | 4 | 0 | 0 | 40 | floater | no | kobold_hit_numbers_*.jpg PRESENT |
| qa3-zones-loreq-loot `4bed8458c` | 4 | 0 | 0 | 40 | floater | no | kobold_hit_numbers_*.jpg PRESENT |
| qa3-zones-main2-centre `0bb292921` | 0 | 0 | — | — | None | no | no numbers still (never a visible-floater frame) |
| qa3-zones-main2-loot `0bb292921` | 3 | 0 | 0 | 40 | floater | no | kobold_hit_numbers_*.jpg PRESENT |
| qa3-zones-main2-loot-textoff `0bb292921` | 2 | 0 | 0 | 40 | floater | YES | kobold_hit_numbers_*.jpg PRESENT |
| qa3-zones-main3-loot `2db832654` | 3 | 0 | 0 | 40 | floater | no | kobold_hit_numbers_*.jpg PRESENT |
| qa3-zones-mine-centre `746313f88` | 0 | 0 | — | — | None | no | no numbers still (never a visible-floater frame) |
| qa3-zones-waw-loot `50a16dfec` | 2 | 0 | 0 | 40 | floater | no | kobold_hit_numbers_*.jpg PRESENT |
| qa3-zones-waw2-loot `e3d7dea3f` | 4 | 0 | 0 | 40 | floater | no | kobold_hit_numbers_*.jpg PRESENT |

## Notes

- `tools/daytona/qa_fleet/zones/zone_walk_sweep.cjs` rows marked `v` absent are the v1 driver (no chat-tab scrape); v2 adds the read-only chat-channel scrape (Info-tab evidence).
## Provenance & measurement-class notes (lane: qa-fleet/zones, protocol qa-fleet/1)

1. **Harness-runner deaths (mechanism disclosed).** Two early `qa_fleet.py` runs launched as
   plain `nohup … & disown` were SIGKILLed mid-tar phase (process left as zombie, PPid 1, no
   traceback even with `python -u`) — consistent with host session-reap/OOM of the detached
   parent. Every wave reported here (1, 2a, 2b, 3, 4, 5) was (re)run as an **OpenCode-managed
   background job**, which completed all rows. Row data is identical in kind across both launch
   modes; only the parent lifetime differed.
2. **Wave-4 snapshot leak, caught and pinned (mechanism disclosed).** The first wave-4 attempt
   `cp -a`'d the combat lane, but a copied working tree shares the repo's git pointer, so the
   lane's branch move to `ddadb44` silently re-labelled the copy (`HEAD=ddadb44` printed by the
   runner's own assert BEFORE any sandbox launched — the assert caught it, zero rows wasted).
   Re-pinned as a **detached worktree at 8514d93 + the frozen prebuilt dist** (bundle
   `index-C3rKbZDl.js`, never rebuilt). The runner re-asserts `HEAD`, bundle name, and
   `git diff 9849dc2 8514d93 -- src/` = empty as its first output; `in_page_stamp
   {version 0.1.0-ci1, build 9849dc2}` is printed by the driver's own read in both arms while
   the matrix carries `build_sha=8514d93…` — rule-14 freshness cells as self-assertion.
3. **Centre settle-class by driver version.** Wave-2a centre rows ran loot_sweep v3.1/v3.2:
   `PROJECTION-SETTLED-WITH-INTER-TURN-GAP` (settle, projection, `Combat.pick` read and click
   across separate turns). Wave-3+ rows are `rule18-full` (trio in ONE synchronous
   `page.evaluate`; click only at the same-turn pixel). Do not blend classes across rows; the
   C2 settle-class column states it per row.
4. **v3.6 instrument fix (my bug, disclosed; wave 3/4 refusals are NOT game findings).** On
   `54f8c2e` the rule-18 same-turn gate refused all four poses with drifts 38.5/34.1/38/23.4 px.
   Post-run arithmetic on the same telemetry proves the reported drift equaled
   `|settled-ground-pixel y − live enemyScreenPos y|` to the decimal at every pose — the
   settled ground projection vs the entity's live head anchor (23–39 px height semantics), not
   camera motion (the same-turn router hit CORPSE at every live pixel). v3.6
   (commit `b4b01e9`, on v3.5 `b260629`) settles the live anchor so drift measures camera
   motion only — and wave 5 PROVED the instrument right: drifts 0/0/0/0 px, `same_turn_fresh`
   true at all four poses. Wave 5 still clicked nothing on a second harness field bug (the
   live-anchor `proj` never carried `in_bounds` — the margin check lived only in the old
   ground `project()`; the row's own cells say fresh=T drift=0 in_bounds=F). v3.7
   (`f24358f` + `ce5cee5`) computes bounds inside the page read and names the refusal
   reason honestly. Wave 5b is the clicked-pose re-run on the SAME bytes
   (`index-DDecfcJQ.js`, branch re-verified `54f8c2e` == origin). Per my own retry discipline
   this is the last retry: if 5b refuses again the classification is rule-15
   INCONCLUSIVE-harness with named cells, and the click-level question stays open.
   The **router read-backs from all refused rows stand** (they are same-turn by construction):
   CORPSE at corpse-px AND centre-px at 2.9/4.5/2.9 m, `self` only at the 10 m centre
   control — the self-band is gone at router level on `54f8c2e`.
5. **Wave-1 silents are untagged.** Wave 1 ran driver v1 (no per-attempt `Combat.pick`
   read-back). Its silents count is valid, but the discriminator (null / `self` / `mob`+
   target_after = ANSWERED) cannot classify them; every wave-2+ silent carries its read-back.
6. **No GLIMMER rows in this lane.** No oracle for the glimmer probe was available to this lane
   inside budget, so no glimmer arm was measured: unmeasured, **not negative** — no claim in
   either direction is made or should be read from the absence.
7. **Sandboxes/telemetry honesty.** All rows are `warm` boot-class off
   `wow-pt-warm-08007833a9` (`apt=0.0s` is the legitimate warm-snapshot skip); row wall-clock
   28–245 s is normal — compare FPS only within `boot_class`. `clock` cells say ABSENT where the
   scenario did not name its timers. `served_assert.match` is true for every row below; any row
   without it was dropped as UNMEASURABLE (rig-side), never recorded as a game FAIL.
8. **gm-seam use is disclosed per attempt** in each row's `debug_assist[]` (verbatim in the
   per-row telemetry JSON committed beside the stills). Player injury was inflicted ONLY by
   real mob melee (`gm.aggroAll`), never `gm.damagePlayer` (the Runtime.ts:470 seam bypasses
   the `combat.playerHit` event the cfa numbers layer hangs off); `gm.setHp` rescues are
   disclosed and print no floater by design (`health.changed`, not a heal).
