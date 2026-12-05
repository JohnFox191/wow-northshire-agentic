# Round-3 Abbey FPS fleet table (`abbey_fps` protocol)

Built on Daytona sandboxes (warm snapshot, 4 CPU / 8 GiB, SwiftShader WebGL2) serving each
row's OWN prebuilt dist (`served_assert.match == true` required — rows without it are
UNMEASURABLE (artifact), never quoted as game numbers). Idle samples at the Abbey plaza
pose `teleport(0,22) aimAt(0,-2)` at CSS 1280x720. The **gate** is the adaptive rows:
≥10 fps AND ≤5% frames >250 ms. Locked and native rows are cost attribution, published
unsoftened. renderScale/megapixels are measured from the canvas BACKING STORE. The local
host drifts ~30% under a fixed artifact — these Daytona rows are the authority.

| branch | sha | tier | renderScale | fps | p50 | p95 | worst | %>250ms | megapixels | verdict | artifact html-sha | clock (UTC) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| origin/main | aa2bf952097a | full (locked) | 1 | 1.7 | 583 ms | 600 ms | 600 ms | 100% | 0.92 Mpx | measured (cost row) | ecd61262a0e7faca | 2026-12-05T23:20:48.955Z |
| origin/main | aa2bf952097a | full locked, no landmark packs | 1 | 1.8 | 517 ms | 600 ms | 600 ms | 100% | 0.92 Mpx | measured (cost row) | ecd61262a0e7faca | 2026-12-05T23:20:48.955Z |
| origin/main | aa2bf952097a | adaptive (governor live) → minimal | 0.4 | 5.3 | 200 ms | 200 ms | 267 ms | 2.1% | 0.15 Mpx | FAIL | ecd61262a0e7faca | 2026-12-05T23:20:48.955Z |
| origin/main | aa2bf952097a | full @ renderScale=1.0 | 1 | 1.7 | 583 ms | 600 ms | 617 ms | 100% | 0.92 Mpx | measured (cost row) | ecd61262a0e7faca | 2026-12-05T23:20:48.955Z |
| art-forma-characters | 82dc498b8e08 | full (locked) | 1 | 1.9 | 500 ms | 583 ms | 583 ms | 100% | 0.92 Mpx | measured (cost row) | ecc5c7c401b1dcbd | 2026-12-05T23:23:09.440Z |
| art-forma-characters | 82dc498b8e08 | adaptive (governor live) → minimal | 0.4 | 5.5 | 200 ms | 200 ms | 383 ms | 0.5% | 0.15 Mpx | FAIL | ecc5c7c401b1dcbd | 2026-12-05T23:23:09.440Z |
| art-forma-characters | 82dc498b8e08 | full @ renderScale=1.0 | 1 | 1.8 | 517 ms | 583 ms | 600 ms | 100% | 0.92 Mpx | measured (cost row) | ecc5c7c401b1dcbd | 2026-12-05T23:23:09.440Z |
| atmo-water | c8e4eeb14773 | full (locked) | 1 | 1.6 | 600 ms | 683 ms | 683 ms | 100% | 0.92 Mpx | measured (cost row) | 52d37e07d04d0ce5 | 2026-12-05T23:23:11.328Z |
| atmo-water | c8e4eeb14773 | adaptive (governor live) → minimal | 0.4 | 5.1 | 200 ms | 200 ms | 283 ms | 2.2% | 0.15 Mpx | FAIL | 52d37e07d04d0ce5 | 2026-12-05T23:23:11.328Z |
| atmo-water | c8e4eeb14773 | full @ renderScale=1.0 | 1 | 1.5 | 617 ms | 700 ms | 700 ms | 100% | 0.92 Mpx | measured (cost row) | 52d37e07d04d0ce5 | 2026-12-05T23:23:11.328Z |
| hero-forma-kit | d7f5d6c9fc1d | full (locked) | 1 | 1.6 | 617 ms | 700 ms | 700 ms | 100% | 0.92 Mpx | measured (cost row) | 3cab5e270372ad29 | 2026-12-05T23:23:12.709Z |
| hero-forma-kit | d7f5d6c9fc1d | adaptive (governor live) → minimal | 0.4 | 5.2 | 200 ms | 200 ms | 317 ms | 2.2% | 0.15 Mpx | FAIL | 3cab5e270372ad29 | 2026-12-05T23:23:12.709Z |
| hero-forma-kit | d7f5d6c9fc1d | full @ renderScale=1.0 | 1 | 1.5 | 617 ms | 683 ms | 700 ms | 100% | 0.92 Mpx | measured (cost row) | 3cab5e270372ad29 | 2026-12-05T23:23:12.709Z |
| npc-forma-kit | c4f08cb628f7 | full (locked) | 1 | 1.6 | 600 ms | 683 ms | 1117 ms | 96.6% | 0.92 Mpx | measured (cost row) | 3cab5e270372ad29 | 2026-12-05T23:25:03.180Z |
| npc-forma-kit | c4f08cb628f7 | adaptive (governor live) → minimal | 0.4 | 5.2 | 200 ms | 200 ms | 317 ms | 2.7% | 0.15 Mpx | FAIL | 3cab5e270372ad29 | 2026-12-05T23:25:03.180Z |
| npc-forma-kit | c4f08cb628f7 | full @ renderScale=1.0 | 1 | 1.6 | 617 ms | 683 ms | 683 ms | 100% | 0.92 Mpx | measured (cost row) | 3cab5e270372ad29 | 2026-12-05T23:25:03.180Z |
| perf-abbey-lod | 74a77617e0ae | full (locked) | 1 | 2.1 | 483 ms | 500 ms | 817 ms | 97.4% | 0.92 Mpx | measured (cost row) | 99af549cb3ae5de8 | 2026-12-05T23:25:03.584Z |
| perf-abbey-lod | 74a77617e0ae | adaptive (governor live) → minimal | 0.4 | 6.3 | 183 ms | 200 ms | 200 ms | 0% | 0.15 Mpx | FAIL | 99af549cb3ae5de8 | 2026-12-05T23:25:03.584Z |
| perf-abbey-lod | 74a77617e0ae | full @ renderScale=1.0 | 1 | 2.1 | 500 ms | 500 ms | 517 ms | 100% | 0.92 Mpx | measured (cost row) | 99af549cb3ae5de8 | 2026-12-05T23:25:03.584Z |
| gameplay-data | 3b3cdf88b36d | full (locked) | 1 | 1.9 | 517 ms | 600 ms | 600 ms | 100% | 0.92 Mpx | measured (cost row) | 49ab7b5857f61037 | 2026-12-05T23:28:33.188Z |
| gameplay-data | 3b3cdf88b36d | adaptive (governor live) → minimal | 0.4 | 5.9 | 183 ms | 200 ms | 200 ms | 0% | 0.15 Mpx | FAIL | 49ab7b5857f61037 | 2026-12-05T23:28:33.188Z |
| gameplay-data | 3b3cdf88b36d | full @ renderScale=1.0 | 1 | 1.9 | 500 ms | 583 ms | 583 ms | 100% | 0.92 Mpx | measured (cost row) | 49ab7b5857f61037 | 2026-12-05T23:28:33.188Z |
| mine-walk-r3 | 7ad9b5b8f188 | full (locked) | 1 | 1.4 | 700 ms | 767 ms | 767 ms | 100% | 0.92 Mpx | measured (cost row) | 7b91b8fec19757a5 | 2026-12-05T23:28:35.632Z |
| mine-walk-r3 | 7ad9b5b8f188 | adaptive (governor live) → minimal | 0.4 | 4.9 | 200 ms | 217 ms | 317 ms | 4.7% | 0.15 Mpx | FAIL | 7b91b8fec19757a5 | 2026-12-05T23:28:35.632Z |
| mine-walk-r3 | 7ad9b5b8f188 | full @ renderScale=1.0 | 1 | 1.4 | 700 ms | 717 ms | 717 ms | 100% | 0.92 Mpx | measured (cost row) | 7b91b8fec19757a5 | 2026-12-05T23:28:35.632Z |
| perf-abbey-lod | 43f858b5efe6 | full (locked) | 1 | 2.1 | 483 ms | 500 ms | 500 ms | 100% | 0.92 Mpx | measured (cost row) | d2d6b20883301d97 | 2026-12-05T23:28:32.227Z |
| perf-abbey-lod | 43f858b5efe6 | adaptive (governor live) → minimal | 0.4 | 5.7 | 183 ms | 200 ms | 233 ms | 0% | 0.15 Mpx | FAIL | d2d6b20883301d97 | 2026-12-05T23:28:32.227Z |
| perf-abbey-lod | 43f858b5efe6 | full @ renderScale=1.0 | 1 | 2.1 | 483 ms | 500 ms | 500 ms | 100% | 0.92 Mpx | measured (cost row) | d2d6b20883301d97 | 2026-12-05T23:28:32.227Z |
| ui-hud-map-polish | 7a517129416e | full (locked) | 1 | 1.8 | 583 ms | 600 ms | 617 ms | 100% | 0.92 Mpx | measured (cost row) | b6e50dd4c830ec6d | 2026-12-05T23:28:33.261Z |
| ui-hud-map-polish | 7a517129416e | adaptive (governor live) → minimal | 0.4 | 5.6 | 183 ms | 200 ms | 200 ms | 0% | 0.15 Mpx | FAIL | b6e50dd4c830ec6d | 2026-12-05T23:28:33.261Z |
| ui-hud-map-polish | 7a517129416e | full @ renderScale=1.0 | 1 | 1.8 | 517 ms | 583 ms | 600 ms | 100% | 0.92 Mpx | measured (cost row) | b6e50dd4c830ec6d | 2026-12-05T23:28:33.261Z |
| world-atmosphere-water | 5cb19fab5f9b | full (locked) | 1 | 1.8 | 583 ms | 600 ms | 1100 ms | 96.9% | 0.92 Mpx | measured (cost row) | d9c56b829bc20100 | 2026-12-05T23:28:34.150Z |
| world-atmosphere-water | 5cb19fab5f9b | adaptive (governor live) → minimal | 0.4 | 5.5 | 200 ms | 200 ms | 233 ms | 0% | 0.15 Mpx | FAIL | d9c56b829bc20100 | 2026-12-05T23:28:34.150Z |
| world-atmosphere-water | 5cb19fab5f9b | full @ renderScale=1.0 | 1 | 1.7 | 583 ms | 600 ms | 617 ms | 100% | 0.92 Mpx | measured (cost row) | d9c56b829bc20100 | 2026-12-05T23:28:34.150Z |
| combat-feel-abilities | 66741b508778 | full (locked) | 1 | 1.9 | 500 ms | 583 ms | 600 ms | 100% | 0.92 Mpx | measured (cost row) | 1f82080c70f9417f | 2026-12-05T23:34:12.266Z |
| combat-feel-abilities | 66741b508778 | adaptive (governor live) → minimal | 0.4 | 6 | 183 ms | 200 ms | 200 ms | 0% | 0.15 Mpx | HELD — FAIL withheld (floater-deletion regression, coordinator hold; fps informational only) | 1f82080c70f9417f | 2026-12-05T23:34:12.266Z |
| combat-feel-abilities | 66741b508778 | full @ renderScale=1.0 | 1 | 1.9 | 517 ms | 583 ms | 600 ms | 100% | 0.92 Mpx | measured (cost row) | 1f82080c70f9417f | 2026-12-05T23:34:12.266Z |
| origin/main | 0bb292921530 | full (locked) | 1 | 1.7 | 600 ms | 683 ms | 717 ms | 100% | 0.92 Mpx | measured (cost row) | 3bf624fc82d5dfa4 | 2026-12-05T23:39:45.153Z |
| origin/main | 0bb292921530 | full locked, no landmark packs | 1 | 1.7 | 600 ms | 600 ms | 683 ms | 100% | 0.92 Mpx | measured (cost row) | 3bf624fc82d5dfa4 | 2026-12-05T23:39:45.153Z |
| origin/main | 0bb292921530 | adaptive (governor live) → minimal | 0.4 | 5 | 200 ms | 217 ms | 284 ms | 4% | 0.15 Mpx | FAIL | 3bf624fc82d5dfa4 | 2026-12-05T23:39:45.153Z |
| origin/main | 0bb292921530 | full @ renderScale=1.0 | 1 | 1.7 | 600 ms | 617 ms | 700 ms | 100% | 0.92 Mpx | measured (cost row) | 3bf624fc82d5dfa4 | 2026-12-05T23:39:45.153Z |
| origin/main | 16bbb152d001 | full (locked) | 1 | 1.7 | 600 ms | 600 ms | 683 ms | 100% | 0.92 Mpx | measured (cost row) | ecb4aa375751eac4 | 2026-12-05T23:45:04.989Z |
| origin/main | 16bbb152d001 | full locked, no landmark packs | 1 | 1.7 | 600 ms | 683 ms | 683 ms | 100% | 0.92 Mpx | measured (cost row) | ecb4aa375751eac4 | 2026-12-05T23:45:04.989Z |
| origin/main | 16bbb152d001 | adaptive (governor live) → minimal | 0.4 | 5.1 | 200 ms | 200 ms | 283 ms | 2.2% | 0.15 Mpx | FAIL | ecb4aa375751eac4 | 2026-12-05T23:45:04.989Z |
| origin/main | 16bbb152d001 | full @ renderScale=1.0 | 1 | 1.7 | 583 ms | 600 ms | 600 ms | 100% | 0.92 Mpx | measured (cost row) | ecb4aa375751eac4 | 2026-12-05T23:45:04.989Z |
| fix-loot-quests-mine | 58cec995991b | full (locked) | 1 | 1.3 | 717 ms | 783 ms | 800 ms | 100% | 0.92 Mpx | measured (cost row) | 050f9b44c6416dcb | 2026-12-05T23:50:30.844Z |
| fix-loot-quests-mine | 58cec995991b | adaptive (governor live) → minimal | 0.4 | 4.8 | 200 ms | 283 ms | 283 ms | 8.9% | 0.15 Mpx | FAIL | 050f9b44c6416dcb | 2026-12-05T23:50:30.844Z |
| fix-loot-quests-mine | 58cec995991b | full @ renderScale=1.0 | 1 | 1.4 | 700 ms | 717 ms | 783 ms | 100% | 0.92 Mpx | measured (cost row) | 050f9b44c6416dcb | 2026-12-05T23:50:30.844Z |
| perf-abbey-lod | ae3093745eeb | full (locked) | 1 | 2.2 | 417 ms | 500 ms | 500 ms | 100% | 0.92 Mpx | measured (cost row) | 51dc51652201228f | 2026-12-05T23:50:24.024Z |
| perf-abbey-lod | ae3093745eeb | adaptive (governor live) → minimal | 0.4 | 6.6 | 183 ms | 200 ms | 217 ms | 0% | 0.15 Mpx | FAIL | 51dc51652201228f | 2026-12-05T23:50:24.024Z |
| perf-abbey-lod | ae3093745eeb | full @ renderScale=1.0 | 1 | 2.1 | 483 ms | 500 ms | 500 ms | 100% | 0.92 Mpx | measured (cost row) | 51dc51652201228f | 2026-12-05T23:50:24.024Z |
| ui-hud-map-polish | ab41090e2f27 | full (locked) | 1 | 1.7 | 600 ms | 617 ms | 683 ms | 100% | 0.92 Mpx | measured (cost row) | b97b3ad7bf55e6e3 | 2026-12-05T23:50:27.663Z |
| ui-hud-map-polish | ab41090e2f27 | adaptive (governor live) → minimal | 0.4 | 5.3 | 200 ms | 200 ms | 283 ms | 1.1% | 0.15 Mpx | FAIL | b97b3ad7bf55e6e3 | 2026-12-05T23:50:27.663Z |
| ui-hud-map-polish | ab41090e2f27 | full @ renderScale=1.0 | 1 | 1.7 | 600 ms | 600 ms | 617 ms | 100% | 0.92 Mpx | measured (cost row) | b97b3ad7bf55e6e3 | 2026-12-05T23:50:27.663Z |
