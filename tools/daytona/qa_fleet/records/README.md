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
