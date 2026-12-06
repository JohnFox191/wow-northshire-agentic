# loot3arm-confirm row table (abbey_fps protocol + loadavg pair + LIGHT-LOOP census)

Idle at the Abbey plaza pose `teleport(0,22) aimAt(0,-2)`, CSS 1280x720, Daytona warm snapshot. `lights` = scene lights inside the material light loop / of those, the mine's lanterns (ancestor-effective visible chain, colour-attributed). Quotable ONLY with `served_assert.match==true`, identity fence pass, and the three MEASURED pixel fields per phase.

| row | arm | r | phase | served | ident | boot | proto | fps | p50 | p95 | %>250ms | canvas_px | render_scale | effective_mpix | lights(loop/mine) | census tris/draws | loadavg start(1/5) | loadavg end(1/5) | verdict |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| qa3-l2gate-A1 | A | 1 | locked_full (0.92 Mpx fixed) | OK | OK | warm | qa-fleet/1 | 1.8 | 583 ms | 600 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 7/0 | 207.3k/671 | 12.67/12.24 | 10.9/11.12 | measured (cost row) |
| qa3-l2gate-A1 | A | 1 | adaptive (governor live) | OK | OK | warm | qa-fleet/1 | 5.5 | 200 ms | 200 ms | 0% | 512x288 | 0.4 | 0.15 Mpx | 7/0 | 173.5k/652 | 12.67/12.24 | 10.9/11.12 | gate FAIL |
| qa3-l2gate-A1 | A | 1 | native renderScale=1.0 | OK | OK | warm | qa-fleet/1 | 1.8 | 517 ms | 583 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 7/0 | 207.3k/671 | 12.67/12.24 | 10.9/11.12 | measured (cost row) |
| qa3-l2gate-A2 | A | 2 | locked_full (0.92 Mpx fixed) | OK | OK | warm | qa-fleet/1 | 1.8 | 517 ms | 600 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 7/0 | 207.3k/671 | 3.15/11.14 | 9.86/10.42 | measured (cost row) |
| qa3-l2gate-A2 | A | 2 | adaptive (governor live) | OK | OK | warm | qa-fleet/1 | 5.7 | 183 ms | 200 ms | 0% | 512x288 | 0.4 | 0.15 Mpx | 7/0 | 173.5k/652 | 3.15/11.14 | 9.86/10.42 | gate FAIL |
| qa3-l2gate-A2 | A | 2 | native renderScale=1.0 | OK | OK | warm | qa-fleet/1 | 1.9 | 500 ms | 583 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 7/0 | 207.3k/671 | 3.15/11.14 | 9.86/10.42 | measured (cost row) |
| qa3-l2gate-G1 | G | 1 | locked_full (0.92 Mpx fixed) | OK | OK | warm | qa-fleet/1 | 1.8 | 517 ms | 583 ms | 97% | 1280x720 | 1 | 0.92 Mpx | 7/0 | 209k/673 | 7.84/10.58 | 19.32/13.57 | measured (cost row) |
| qa3-l2gate-G1 | G | 1 | adaptive (governor live) | OK | OK | warm | qa-fleet/1 | 5.4 | 200 ms | 200 ms | 0% | 512x288 | 0.4 | 0.15 Mpx | 7/0 | 175.3k/654 | 7.84/10.58 | 19.32/13.57 | gate FAIL |
| qa3-l2gate-G1 | G | 1 | native renderScale=1.0 | OK | OK | warm | qa-fleet/1 | 1.7 | 583 ms | 600 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 7/0 | 209k/673 | 7.84/10.58 | 19.32/13.57 | measured (cost row) |
| qa3-l2gate-G2 | G | 2 | locked_full (0.92 Mpx fixed) | OK | OK | warm | qa-fleet/1 | 1.7 | 583 ms | 600 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 7/0 | 209k/673 | 19.15/13.71 | 21.91/17.33 | measured (cost row) |
| qa3-l2gate-G2 | G | 2 | adaptive (governor live) | OK | OK | warm | qa-fleet/1 | 5.3 | 200 ms | 200 ms | 0.5% | 512x288 | 0.4 | 0.15 Mpx | 7/0 | 175.3k/654 | 19.15/13.71 | 21.91/17.33 | gate FAIL |
| qa3-l2gate-G2 | G | 2 | native renderScale=1.0 | OK | OK | warm | qa-fleet/1 | 1.8 | 583 ms | 600 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 7/0 | 209k/673 | 19.15/13.71 | 21.91/17.33 | measured (cost row) |
| qa3-l2gate-M1 | M | 1 | locked_full (0.92 Mpx fixed) | OK | OK | warm | qa-fleet/1 | 1.7 | 600 ms | 617 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 7/0 | 253k/1144 | 15.11/13.01 | 12.83/12.25 | measured (cost row) |
| qa3-l2gate-M1 | M | 1 | adaptive (governor live) | OK | OK | warm | qa-fleet/1 | 5.8 | 183 ms | 200 ms | 0% | 512x288 | 0.4 | 0.15 Mpx | 7/0 | 205.9k/1010 | 15.11/13.01 | 12.83/12.25 | gate FAIL |
| qa3-l2gate-M1 | M | 1 | native renderScale=1.0 | OK | OK | warm | qa-fleet/1 | 1.9 | 500 ms | 583 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 7/0 | 253k/1144 | 15.11/13.01 | 12.83/12.25 | measured (cost row) |
| qa3-l2gate-M2 | M | 2 | locked_full (0.92 Mpx fixed) | OK | OK | warm | qa-fleet/1 | 2 | 500 ms | 500 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 7/0 | 253k/1144 | 9.43/10.79 | 6.83/9.35 | measured (cost row) |
| qa3-l2gate-M2 | M | 2 | adaptive (governor live) | OK | OK | warm | qa-fleet/1 | 5.8 | 183 ms | 200 ms | 0.5% | 512x288 | 0.4 | 0.15 Mpx | 7/0 | 205.9k/1010 | 9.43/10.79 | 6.83/9.35 | gate FAIL |
| qa3-l2gate-M2 | M | 2 | native renderScale=1.0 | OK | OK | warm | qa-fleet/1 | 1.9 | 500 ms | 583 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 7/0 | 253k/1144 | 9.43/10.79 | 6.83/9.35 | measured (cost row) |
| qa3-l2gate-P1 | P | 1 | locked_full (0.92 Mpx fixed) | OK | OK | warm | qa-fleet/1 | 1.4 | 700 ms | 700 ms | 96.2% | 1280x720 | 1 | 0.92 Mpx | 11/4 | 209k/673 | 15.11/13.01 | 12.83/12.25 | measured (cost row) |
| qa3-l2gate-P1 | P | 1 | adaptive (governor live) | OK | OK | warm | qa-fleet/1 | 4.8 | 200 ms | 283 ms | 8.9% | 512x288 | 0.4 | 0.15 Mpx | 11/4 | 175.3k/654 | 15.11/13.01 | 12.83/12.25 | gate FAIL |
| qa3-l2gate-P1 | P | 1 | native renderScale=1.0 | OK | OK | warm | qa-fleet/1 | 1.5 | 683 ms | 700 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 11/4 | 209k/673 | 15.11/13.01 | 12.83/12.25 | measured (cost row) |
| qa3-l2gate-P2 | P | 2 | locked_full (0.92 Mpx fixed) | OK | OK | warm | qa-fleet/1 | 1.4 | 700 ms | 717 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 11/4 | 209k/673 | 19.62/13.9 | 21.91/17.33 | measured (cost row) |
| qa3-l2gate-P2 | P | 2 | adaptive (governor live) | OK | OK | warm | qa-fleet/1 | 4.8 | 200 ms | 267 ms | 7.1% | 512x288 | 0.4 | 0.15 Mpx | 11/4 | 175.3k/654 | 19.62/13.9 | 21.91/17.33 | gate FAIL |
| qa3-l2gate-P2 | P | 2 | native renderScale=1.0 | OK | OK | warm | qa-fleet/1 | 1.4 | 700 ms | 717 ms | 100% | 1280x720 | 1 | 0.92 Mpx | 11/4 | 209k/673 | 19.62/13.9 | 21.91/17.33 | measured (cost row) |
