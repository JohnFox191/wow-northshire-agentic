# loot3arm 6+D row table (`abbey_fps` protocol + loadavg pair)

Idle samples at the Abbey plaza pose `teleport(0,22) aimAt(0,-2)`, CSS 1280x720, Daytona warm snapshot `wow-pt-warm-08007833a9`. Quotable ONLY with `served_assert.match==true` and the three MEASURED pixel fields per phase. Subtraction is in measured pixels, never intent.

| row | arm | r | phase | served | boot | proto | fps | p50 | p95 | %>250ms | canvas_px | render_scale | effective_mpix | loadavg start(1/5) | loadavg end(1/5) | verdict |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| qa3-loot3-A1 | A | 1 | locked_full (0.92 Mpx fixed) | OK | warm | qa-fleet/1 | 1.8 | 583 ms | 600 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 29.51/19.89 | 31.27/23.3 | measured (cost row) |
| qa3-loot3-A1 | A | 1 | adaptive (governor live) | OK | warm | qa-fleet/1 | 5.4 | 200 ms | 200 ms | 0.5% | 512x288 | 0.4 | 0.15 Mpx | 29.51/19.89 | 31.27/23.3 | gate FAIL |
| qa3-loot3-A1 | A | 1 | native renderScale=1.0 | OK | warm | qa-fleet/1 | 1.8 | 583 ms | 600 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 29.51/19.89 | 31.27/23.3 | measured (cost row) |
| qa3-loot3-A2 | A | 2 | locked_full (0.92 Mpx fixed) | OK | warm | qa-fleet/1 | 1.8 | 550 ms | 617 ms | 93.8% | 1280x720 | 1 | 0.92 Mpx | 31.75/23.75 | 33.38/26.34 | measured (cost row) |
| qa3-loot3-A2 | A | 2 | adaptive (governor live) | OK | warm | qa-fleet/1 | 5.3 | 200 ms | 200 ms | 0% | 512x288 | 0.4 | 0.15 Mpx | 31.75/23.75 | 33.38/26.34 | gate FAIL |
| qa3-loot3-A2 | A | 2 | native renderScale=1.0 | OK | warm | qa-fleet/1 | 1.7 | 583 ms | 600 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 31.75/23.75 | 33.38/26.34 | measured (cost row) |
| qa3-loot3-B1 | B | 1 | locked_full (0.92 Mpx fixed) | OK | warm | qa-fleet/1 | 1.4 | 700 ms | 717 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 29.51/19.89 | 31.27/23.3 | measured (cost row) |
| qa3-loot3-B1 | B | 1 | adaptive (governor live) | OK | warm | qa-fleet/1 | 4.7 | 200 ms | 283 ms | 10.8% | 512x288 | 0.4 | 0.15 Mpx | 29.51/19.89 | 31.27/23.3 | gate FAIL |
| qa3-loot3-B1 | B | 1 | native renderScale=1.0 | OK | warm | qa-fleet/1 | 1.4 | 700 ms | 717 ms | 96.2% | 1280x720 | 1 | 0.92 Mpx | 29.51/19.89 | 31.27/23.3 | measured (cost row) |
| qa3-loot3-B2 | B | 2 | locked_full (0.92 Mpx fixed) | OK | warm | qa-fleet/1 | 1.4 | 683 ms | 700 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 35.42/27 | 66.02/40.27 | measured (cost row) |
| qa3-loot3-B2 | B | 2 | adaptive (governor live) | OK | warm | qa-fleet/1 | 5.8 | 183 ms | 200 ms | 0% | 512x288 | 0.4 | 0.15 Mpx | 35.42/27 | 66.02/40.27 | gate FAIL |
| qa3-loot3-B2 | B | 2 | native renderScale=1.0 | OK | warm | qa-fleet/1 | 1.5 | 667 ms | 683 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 35.42/27 | 66.02/40.27 | measured (cost row) |
| qa3-loot3-D1 | B | D | locked_full (0.92 Mpx fixed) | OK | warm | qa-fleet/1 | 1.3 | 783 ms | 800 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 30.22/21.8 | 29.15/24.8 | measured (cost row) |
| qa3-loot3-D1 | B | D | adaptive (governor live) | OK | warm | qa-fleet/1 | 4.7 | 200 ms | 283 ms | 14.6% | 512x288 | 0.4 | 0.15 Mpx | 30.22/21.8 | 29.15/24.8 | gate FAIL |
| qa3-loot3-D1 | B | D | native renderScale=1.0 | OK | warm | qa-fleet/1 | 1.4 | 700 ms | 783 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 30.22/21.8 | 29.15/24.8 | measured (cost row) |
| qa3-loot3-D1 | B | D | quarter-pixel D (~0.04 Mpx) | OK | warm | qa-fleet/1 | 6.9 | 117 ms | 200 ms | 0% | 256x144 | 0.2 | 0.04 Mpx | 30.22/21.8 | 29.15/24.8 | D calibration (held) |
| qa3-loot3-B2tip | Btip | tip | locked_full (0.92 Mpx fixed) | OK | warm | qa-fleet/1 | 1.4 | 700 ms | 783 ms | 96% | 1280x720 | 1 | 0.92 Mpx | 16.73/30.04 | 17.68/25.74 | measured (cost row) |
| qa3-loot3-B2tip | Btip | tip | adaptive (governor live) | OK | warm | qa-fleet/1 | 4.6 | 200 ms | 283 ms | 16.8% | 512x288 | 0.4 | 0.15 Mpx | 16.73/30.04 | 17.68/25.74 | gate FAIL |
| qa3-loot3-B2tip | Btip | tip | native renderScale=1.0 | OK | warm | qa-fleet/1 | 1.5 | 683 ms | 700 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 16.73/30.04 | 17.68/25.74 | measured (cost row) |
| qa3-loot3-C1 | C | 1 | locked_full (0.92 Mpx fixed) | OK | warm | qa-fleet/1 | 1.8 | 583 ms | 600 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 47.45/44.75 | 54.36/49 | measured (cost row) |
| qa3-loot3-C1 | C | 1 | adaptive (governor live) | OK | warm | qa-fleet/1 | 5.5 | 200 ms | 200 ms | 0.5% | 512x288 | 0.4 | 0.15 Mpx | 47.45/44.75 | 54.36/49 | gate FAIL |
| qa3-loot3-C1 | C | 1 | native renderScale=1.0 | OK | warm | qa-fleet/1 | 1.8 | 583 ms | 600 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 47.45/44.75 | 54.36/49 | measured (cost row) |
| qa3-loot3-C2 | C | 2 | locked_full (0.92 Mpx fixed) | OK | warm | qa-fleet/1 | 1.8 | 533 ms | 600 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 35.14/27.22 | 65.22/40.53 | measured (cost row) |
| qa3-loot3-C2 | C | 2 | adaptive (governor live) | OK | warm | qa-fleet/1 | 6.8 | 150 ms | 183 ms | 0.8% | 512x288 | 0.4 | 0.15 Mpx | 35.14/27.22 | 65.22/40.53 | gate FAIL |
| qa3-loot3-C2 | C | 2 | native renderScale=1.0 | OK | warm | qa-fleet/1 | 1.8 | 567 ms | 600 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 35.14/27.22 | 65.22/40.53 | measured (cost row) |
