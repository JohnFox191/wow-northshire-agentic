# Round 3 — QA Fleet evidence index (lane `qa-review-daytona-fleet`)

Everything here is measured in **Daytona sandboxes** (WebGL2 / SwiftShader), never in a
local browser on the B300 host, and every row states the artifact it measured plus the
`served_assert` that proves the page ran that artifact.

| Sub-dir | Owner | Contents |
|---|---|---|
| `fps/` | `fleet-abbey-fps` | Abbey-viewpoint FPS tables per build (locked tier, adaptive gate, native renderScale=1.0 unsoftened) |
| `zones/` | `fleet-zones` | Abbey yard → Kobold camp → Vineyards → Echo Ridge mine playthrough stills, quest turn-in checks, corpse-loot 15-click sweep |
| `records/` | `fleet-records` | before/after gameplay videos (<15 MB, libx264 crf 28 yuv420p) + ffmpeg contact sheets |

## Admissibility rule

A row is quotable only if its `results.json` has `served_assert.match == true`
(bundle filename **and** `index.html` sha256 of the served page equal to the host dist
that was uploaded). Rows without it are reported as `UNMEASURABLE (artifact)`, never as a
game-side result.

## Wave log

| Wave | Date | Builds measured (sha) | Sandboxes | Result | Artifacts |
|---|---|---|---|---|---|
| _pending_ | | | | | |

## Videos

| Feature / lane | Build sha | Before | After | Video (size) | Contact sheet |
|---|---|---|---|---|---|
| _pending_ | | | | | |
