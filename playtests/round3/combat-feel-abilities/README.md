# combat-feel-abilities lane evidence — floating combat numbers (reviewer gate c)

Artifact: lane head `4dec7c7`, served bundle `index-B8vD_F7N.js` (asserted out of the returned
HTML before measuring; page stamp `window.__northshire.build === '4dec7c7'`).
Both frames come from the SAME build, one URL flag apart (`?text=off` vs default), so this is an
A/B of one artifact, not two builds.

`driver.cjs <served-url> <out-dir> [sim-offset]` runs both arms through an identical scripted
sequence (nearest kobold → teleport 2.2 m → aim → settle until player + camera stop moving → HP
forced to max → one scripted 17 crit through `EnemySystem.damage` → shoot at a fixed SIM offset
after the hit) and prints a state fingerprint per frame plus the deltas between arms.

Measured on this pair (host load average 126, so pairing is by simulation time, not wall clock):

| fingerprint | off (`?text=off`) | on (default) |
|---|---|---|
| numbers on screen | none | `17\|crit op=0.78 @754,212`, `11\|player op=0.78 @331,138` |
| camYaw / camPitch / camDist | 0.785 / 0.200 / 7.40 | 0.785 / 0.200 / 7.40 (Δ 0 / 0 / 0) |
| player XZ | (2.50, −40.40) | (2.50, −40.40) (Δ 0.000) |
| sim offset at shutter | 0.483 s | 0.400 s (Δ 0.07 s) |
| mob HP at shutter | 35 | 37 |
| console / page errors | 0 | 0 |

Camera POSITION differs by 2.50 units even though yaw/pitch/dist are identical — that is the
camera lane's collision follow resolving against different geometry, it is not this lane's
output and I am not claiming it. Mob HP differs by 2 because the mob's own swing landed in the
0.07 s between shutters.

Falsifiable check for anyone: `node driver.cjs http://127.0.0.1:<port>/ /tmp/out 0.40` prints
`comparable.offNumbers: []` and `comparable.onNumbers` containing an entry starting `17|crit`,
with `camYawDelta`, `camPitchDelta`, `camDistDelta`, `playerXZDelta` all `0`.
