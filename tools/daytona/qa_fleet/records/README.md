# `fleet-records` — before/after gameplay VIDEO captures (Round 3)

Sub-lane of `qa-review-daytona-fleet`. This directory holds the **capture driver**,
the **wave matrices** and the **verifier**; the pixels live in
`playtests/round3/qa-fleet/records/` and the row table in
`playtests/round3/qa-fleet/INDEX.md`.

## Why video

Six of the nine Round-3 backlog items are *motion* defects: a camera that slams into a
sign board while you walk, a walkway you sink through, a loot click that drops 1 in 3
times, a system notice landing in the roleplay chat. A still screenshot of the pose
after the fact proves the pose, not the behaviour. So each feature gets a short scripted
take with real input, and the row states what the motion proves.

## The contract (unchanged from the merged video scenarios)

```sh
node tools/daytona/qa_fleet/records/rec_capture.cjs <URL> <OUT_DIR>   # → ONE JSON line, exit 0/1
```

* Runs **only in a Daytona sandbox** (`qa3-rec-*`), WebGL2 on SwiftShader. Never local.
* Serves the branch's own prebuilt `dist/` through `qa_lib.QaFleetPipeline` (npm-free),
  so a row's `served_assert.match` is `true` or the row is discarded and re-run.
* Every wait is on **counted rAF frames** (`advance(n)` with a wall ceiling that reports a
  stall) — SwiftShader renders ~4 fps, so a blind sleep captures a stale frame and a
  stale frame looks like a result.
* Frames are captured by CDP `Page.startScreencast`, one JPEG per real frame; the encode
  framerate is the **measured** capture rate. Frames live in `/tmp/qa3rec` and are deleted
  after the encode — `run_playtest` downloads everything under `/app/artifacts`.
* Encode: `libx264 -crf 28 -preset veryfast -pix_fmt yuv420p -movflags +faststart`, crf
  bumped (+2/+4/+6/+8) only to fit the size cap. Target 8-20 s, hard cap 20 s per beat,
  < 15 MB.
* **Audio**: `-c:a aac` is muxed only if a capture actually produced a track. The
  `audio-soundscape` lane has not landed, so every row records
  `audio: none (lane not landed)`; nothing is re-encoded later to bolt it on.
* Contact sheet (1 frame/sec) **and** the 1280×720 still are both extracted from the
  finished mp4, so the sheet, the still and the motion cannot disagree.
* Every mp4 is verified with `ffprobe` and the numbers are written into that beat's
  telemetry (`duration_s`, `size_bytes`, `codec`, `pix_fmt`, `streams`, `audio_streams`).

## Tier policy (so a pair is not an artifact of the governor)

Every visual/geometry beat loads `&tier=low`: `Game.ts` sets `tierLock` and `sampleFps`
returns early, so the render scale/far plane/dressing are frozen at the same values on
both legs of a pair. §6 deliberately boots **unlocked**, because the governor's own
downgrade is the event whose routing it films; the two forced `setTier` calls go through
the same emit path the governor uses.

## Beats

| beat | backlog | what the take does | what the telemetry can falsify |
|---|---|---|---|
| `sign` | §2 sign slam | held-W approach from z=44 through the arch, hold at the documented slam pose (0,21) aiming (0,16), back out | projected gate-board bbox = % of the 1280×720 viewport; camera→board metres; Deputy Willem on-screen sample count |
| `parapet` | §2 wall walkway | three held-W legs along the terrace band and the east wall | metres traversed; stuck windows (>2 s under 0.25 m); player y vs `world.heightAt` |
| `mine` | §2 Echo Ridge | closed-loop real-keyboard walk entrance→drift→chamber (9 waypoints) | waypoints reached; y-jump max; chamber arrival (z < −120) |
| `quest` | §3 L1 flow | click Willem → accept *A Threat Within* → McBride → turn in → re-open his offer list | `kobold_offer_present` at the recorded level/xp (no XP granted — a L2 gate must show as a gate) |
| `silhouette` | §4 silhouettes | rear third-person: idle, then held-W walk, then real Tab-target auto-attack | `swing_happened` from `combat.fighting` + `stats.damageDealt` delta |
| `water` | §5 water/light | locked-pose pans at the river bridge and the waterfall | live material/light palette hexes for `riverWater`/`waterfall`/sun/fog |
| `interior` | §5 interior | nave walk from the most southerly walkable probe point, then pans to pews/altar/piers | interior mesh census, point/spot light count, player y trace |
| `notice` | §6 notice routing | watches for the governor's own notice, then forces `minimal`/`full` through the live API, then clicks the Info tab | tab list; whether `Auto-quality` text is visible while the **All** tab is up; what the **Info** tab holds |
| `loot3` | §1 B38 | real kill (no `gm.killAll`), then **3 consecutive** corpse clicks + the `E`-key control in one take | per attempt: click in-bounds, window opened, items, chat tail — plus `all_three_consecutive_opens` |
| `defias` | main-side P1 | head-on close-up of a live thug, orbit stops + a strafe, head census re-run at every stop | bandana vertexes **on the rig's own body geometry** in the head window (0 fixed / 108 broken) against a positive control (744 / 852), the named `gear_bandana` child, and `double_headwear` per sample |

## Verdict class per beat (lane rule 11: teleport is a seam)

A **pose** verdict may reposition, because position is its input and nothing en route is evidence.
A **trajectory** verdict must walk with held keys, because it claims something about a player
walking there. Every row's class is therefore declared, not inferred from the driver:

| beat | class | how it gets to where it measures |
|---|---|---|
| `sign` | trajectory | held-W from z=44 through the gate with player-style re-aiming; sight-line probes at z=34/30/26 and in the arch |
| `parapet` | trajectory | three held-W walks into band edges + a held-W control through the stair corridor (must stay walkable) |
| `mine` | trajectory | closed-loop real-keyboard walk, entrance → drift → chamber |
| `silhouette` | trajectory | held-W walk away from camera, then real Tab-target clicks and swings |
| `interior` | trajectory | held-W nave walk from the most southerly walkable probe |
| `loot3` | trajectory | real keys to the kill, real cursor for all three corpse clicks |
| `water` | pose | `d.pose` at the bridge and the falls, then camera pans |
| `defias` | pose | `d.pose` at a measured distance; a vertex census is pose-indexed, not path-indexed |
| `notice` | pose | boots at the spawn pose and *waits* for the governor's own notice, so the trigger is authentic load |
| `quest` | pose (data) | `gm.accept`/`gm.interactNpc` are the same public methods the click path calls (`Runtime.ts:448` → `RT.quests.accept`, `:457` → `RT.npc.interact`); the findings are read from quest **data**, which no route can flatter |

No beat asserts on floating combat text, which is what makes the `gm.damagePlayer` seam trap
(structurally unable to touch this table): the assertions are geometry projections, raycaster sight
lines, walkability grids, vertex colour counts, quest data, and ffprobe facts.

## Audio: presence, provenance, content — three different claims

CDP screencast is video-only, so a soundtrack has to come out of the page: `INIT_AUDIO_TAP` patches
`AudioNode.prototype.connect` to mirror **every** node whose target is `ctx.destination` into one
per-context `MediaStreamDestination` → `MediaRecorder` → `audio/<beat>.webm`, muxed with a measured
`-itsoffset`. A row says `present` only with three independent numbers: ffprobe stream facts
(codec/sample rate/channels/bit rate), volumedetect mean+max out of the *muxed mp4*, and the game's
own audio state. A muxed track whose `max_volume <= -60 dB` is a **SILENT CARRIER** and fails
`verify_captures.sh`.

* **Presence** is settled and it is not what the audio lane delivered: `f181f65` measures mean
  −22.7 dB / max −8.7 dB with `nodes=[DynamicsCompressorNode]`. So `audio: none (lane not landed)`
  would have been a false cell contradicted by the file in the same row.
* **Provenance** is what the lane actually contributed, and `mirrored_node_classes` is the honest
  discriminator: `16bbb15` mirrors `[DynamicsCompressorNode, GainNode]` — the second one is the
  master fader that the mute/volume panel drives.
* **Content** (do ambient *beds* differ?) is a separate measurement and needs a quiet pose: the
  `maintip-atmo` leg films `water`+`interior` at `16bbb15` against the same beats at `f658ba7`,
  no combat and no clicks on either side, and the dB pair is quoted per pose.

## `driver_rev`, and where commit prose can lag the code

`driver_rev` in every telemetry is **the last commit whose `rec_capture.cjs` is byte-identical to
the one that filmed the row**, computed with
`git log -1 --format=%h -- tools/daytona/qa_fleet/records/rec_capture.cjs` and stamped into the
matrix — never remembered, so a before/after pair can be proven to share measurement code.
Prose can still lag: `3f9dca1` carries the take-padding loop in its code but its message describes
only the instrument-history work, because `git add -A` swept the driver edit in. The sha→code
mapping is what rows rely on; the fuller description of that loop is in `bb728bb`. Fix the habit,
not just the record: stage the driver path explicitly when the driver changes.

## Superseded instruments

`playtests/round3/qa-fleet/records/_instrument_history/` keeps the instruments this lane retired —
including a re-film of the position-window census running against a **fixed** build, so anyone can
see it call a fixed build broken, and reproduce that in about a minute. Read it before writing beat
eleven.

## Run form

```sh
source /root/.daytona_env && export DAYTONA_API_KEY=$DAYTONA_KEY
python3 tools/daytona/qa_fleet/preflight.py --owner records --want 4
python3 tools/daytona/qa_fleet/qa_fleet.py \
    --matrix tools/daytona/qa_fleet/records/matrix_wave1.json \
    --out /tmp/opencode/qa3rec/wave1 --warm-snapshot auto --parallel 4
bash tools/daytona/qa_fleet/records/verify_captures.sh
```

Per-leg build dirs come from `git worktree add --detach /tmp/opencode/recbuild/<leg> <sha>`
plus `npm run build` on the host — `qa_lib` refuses to serve a missing `dist/` and the
page's own `window.__northshire.build` is stamped into every capture's telemetry.
