# `ui-hud-map-polish` — the moving evidence

`playtest.mp4` is the only artifact here that can show a control is **wired** rather than
painted. 1280x720, 216 frames, 36.0 s, 1.2 MB, h264/yuv420p (verified with `ffprobe`).

Reproduce: `PORT=4691 node drive_ui_lane_video.cjs` then
`ffmpeg -framerate 6 -i frames/f%04d.jpg -c:v libx264 -crf 28 -pix_fmt yuv420p -movflags +faststart playtest.mp4`.
The driver serves this worktree's own `dist/` and **refuses to record** unless the bundle named
in the served HTML is the one it just built (`index-DVbXP9eM.js` for this take, the same bundle the lane driver scores 18/18).

## What the clip shows, in order

| t | Moment | The claim it supports |
| --- | --- | --- |
| 0-2 s | HUD as the lane found it | baseline, nothing hidden |
| 2-7 s | cursor over a bag slot, then an action slot | **two tooltips reachable with a real mouse, anchored 20 px off the cursor.** Before this lane neither was reachable at all: `#ui-root` is `pointer-events:none` and only `.clickable/.panel/button` were allow-listed, and the 10 Hz hover tick erased any tooltip it did not own |
| 7-20 s | Esc → Options → Graphics: `Full` then `Minimal` | the panel drives the REAL governor. Live rows read `Render buffer 1280x720` / `grass on · full FX` / `sway on` at Full and `512x288` / `grass off` / `sway off` at Minimal, `Governor: Locked by you` when a tier is picked |
| 20-27 s | `M` → hand-painted Northshire zone map → `+` `+` | the big map is its own cartography bake and its zoom changes the view extent |
| 27-30 s | minimap close-up (cropped from the element's own rect) | Classic icon set on the disc: quest glyph, player arrow, zoom buttons |
| 30-35 s | `C` → paper-doll Character Information | the sheet opens on a real keypress and sits clear of the HUD |

## Telemetry (honest numbers, `telemetry.json`)

- WebGL2 present; in-game FPS sampled continuously: **5 → 9.2 fps**, decaying to 6.4 by t=40 s.
  This is SwiftShader on a host at `loadavg 79.3 103.8 109.3`, not a regression — the game
  itself was measured at 60 fps in the lane driver on the same build. Per the OPS broadcast,
  every number here is load-stamped; the unlabeled ones are not quotable.
- Console errors **0**, page errors **0**, failed requests **0** during the recorded run.
- Capture rate is **216 frames / 35.4 s = 6.1 fps**, measured from the frame files' own mtimes.
  It is *not* the game's fps and it is not a chosen playback speed: CDP's
  `metadata.timestamp` is already in seconds, and an earlier version of this driver divided it
  by 1000 a second time, computed `span=0.0 s`, and silently clamped the encode to 20 fps —
  which would have played a 35 s recording back in 10 s. Encoding at 6 fps is real time.
- The contact sheet has no title bar: this image has no fonts installed, so `montage -title`
  and `-annotate` both fail (`unable to read font helvetica`). Labels live in this README.

## Why the frames directory is not committed

216 JPEGs (~13 MB) for a 1.2 MB encode. `drive_ui_lane_video.cjs` regenerates them.
