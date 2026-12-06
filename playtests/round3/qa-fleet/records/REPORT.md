# Round 3 — before/after capture records (lane `fleet-records`)

Every mp4 here is a **before/after gameplay video** for one line of
[`docs/QA_ROUND3_FEEDBACK.md`](../../../../docs/QA_ROUND3_FEEDBACK.md) §1–§6, plus the main-side
Defias double-headwear P1. Captures run in **Daytona sandboxes** (WebGL2 / SwiftShader), never in a
browser on this host. Two things in this directory were measured on the host and are labelled as
such: the instrument demonstration in [`_instrument_history/`](_instrument_history/) and nothing
else.

## How to read a row

| field | where it comes from | what it can be wrong about |
|---|---|---|
| `build sha` | `window.__northshire.build`, stamped per capture | — (read from the running page, not from the filename) |
| `served_assert` | the fleet's `results.json` (bundle name **and** `index.html` sha256 of the served page vs the uploaded dist) | a row without `match == true` is **inadmissible** and is not indexed, no matter how good the video looks |
| `protocol` | `qa-fleet/1` (coordinator's `qa_lib.protocol_stamp()`, mirrored per telemetry) | rows are comparable **only inside one protocol version**; my two capture-only launch args are named in `capture_extra_args`, never folded into the base list |
| `boot_class` | `warm` on every leg (host-built `dist` served in, `apt`/`build` phases 0.0) | lifetimes are comparable only within a boot class — a warm lifetime quoted against a cold baseline is a different kind of lie |
| `driver_rev` | last commit whose `rec_capture.cjs` is byte-identical to the one that filmed the row, computed with `git log -1 --format=%h` on the driver path | a before/after pair whose driver revs differ did not share measurement code |
| verdict class | declared per beat in the [lane README](../../../../tools/daytona/qa_fleet/records/README.md) | a **pose** verdict may reposition; a **trajectory** verdict walks with held keys |
| `audio` | three numbers, always together: ffprobe stream facts, volumedetect mean/max of the **muxed mp4**, and the game's own audio state | presence is not provenance and provenance is not content (see *Audio* below) |

## Instrument, and the three bugs found before any sandbox was spent on it

The wave that shipped these videos is the **third** attempt. Two earlier attempts failed on the
instrument, not the game, and both would have produced a *wrong verdict* rather than a missing one:

1. **The colour census counted the wrong mesh.** The Defias bandana is `0xa83232` (`Enemy.ts:135`);
   the mounted Forma hood is authored from the same hex (`defias_bandana_hood.forma`
   `RED = (0.659, 0.196, 0.196)`). A head-window census that attributes by *position* therefore
   measures the hood and reports `double_headwear = true` on the build where the bandana is deleted.
   Fixed by mesh-ancestry attribution plus a positive control
   ([`_instrument_history/`](_instrument_history/) runs the lying instrument against the fixed build
   so the failure is reproducible in about a minute).
2. **ffmpeg option order.** `-itsoffset`/`-i` sat after the output options, so `-pix_fmt`/`-movflags`
   were read as belonging to the audio file and both inputs were rejected — six legs of wave 2 died
   with one wrapper message (`no crf produced an mp4 under the size cap`, `attempts: null`) while
   every one of them had served the *right bundle*. A measurement gate that checks the artifact but
   not the encoder passes a wave that produces nothing. Encode attempts now carry ffmpeg's own last
   lines.
3. **Two clocks.** `advance()` budgets work in **frames**; the lane's duration floor is in
   **seconds**. The §6 notice beat completed every real action in 3.4 s of wall time on a fast render
   and failed an 8 s floor. Fixed by padding to the floor *and stamping* `notes.pad_s`, so padding is
   visible in the row instead of hidden in the cut.

Also: `verify.faststart` used to be `/faststart/.test(enc.cmd)` — proof that a flag was typed. It now
reads the atom order (`moov` before `mdat` under `ffprobe -v trace`) and a beat fails unless the
measurement is literally `true`, detector validated in both directions on synthetic clips.

## Encoding contract

`ffmpeg -c:v libx264 -crf 28 -pix_fmt yuv420p -movflags +faststart` (crf 30 re-encode if a take
crosses the cap), 8–20 s, under 15 MB, one 1 fps contact sheet ≤ 1.5 MB and one 1280×720 still per
feature, both extracted **from the video** so the sheet cannot show a frame the shipped mp4 does not
contain. `verify_captures.sh` re-derives every one of those numbers from the files; nothing in the
INDEX is quoted from a driver's own claim.

## Audio: presence, provenance, content

CDP screencast carries no audio, so the track is captured in the page: the tap mirrors **every** node
whose target is `ctx.destination` into one `MediaStreamDestination` → `MediaRecorder`, muxed with a
measured `-itsoffset`.

* **Presence** is not what the audio lane delivered. `f181f65` — well before the lane — measures mean
  **−22.7 dB / max −8.7 dB** with `nodes=[DynamicsCompressorNode]`. The cell
  `audio: none (lane not landed)` would have been contradicted by an ffprobe of the file in the same
  row, so it is not in this table.
* **Provenance**: `16bbb15` mirrors `[DynamicsCompressorNode, GainNode]` — the second node is the
  master fader the mute/volume panel drives. `mirrored_node_classes` is the column that says what the
  lane contributed.
* **Content** (do ambient *beds* differ?) needs a quiet pose and is measured as a pose-matched pair:
  `water` + `interior` at `16bbb15` (`maintip-atmo`) against the same beats at `f658ba7`
  (`main-visual`), no combat and no clicks on either side.

## Scope — what these rows do **not** claim

* The **§1 out-of-reach message** (`"You are too far away."`, `9b07896`) is not exercised here: my
  `loot3` beat clicks a *reachable* corpse three times. The lane's own evidence covers that path.
* The **Defias visual confirmation is not mine.** `INDEX.md`'s single Defias row cites
  `playtests/round3/qa-fleet/artemis/hero/defias_after_sheet.jpg`,
  `defias_before_f658ba7.jpg` and `defias_after_16bbb15.jpg` for the visual verdict; my contribution
  is the vertex census, the angle-matched cards, and the numbers.
* **No fps** appears in this lane. Frame-rate claims live in `fps/TABLE.md` under their own author's
  name; the `duration` column here is a sandbox lifetime.
* **No floating combat text** is asserted anywhere, and the only GM seams used
  (`gm.accept`, `gm.interactNpc`) are the same public methods the click path calls
  (`Runtime.ts:448`, `:457`), so the `gm.damagePlayer` seam trap cannot manufacture a defect in this
  table. `gm.killAll` is never called — the §1 kill is real input, stamped
  `real_damage_applied`.

## Verdicts

AWAITING WAVE 3 / 3b — this section is filled from `make_index_rows.py` output, and each entry cites
the specific file and frame it rests on.
