# PERF_DAYNIGHT — B20 `setTimeOfDay` keyframe driver

`World.setTimeOfDay(t01)` / `Game.setTimeOfDay(t01)` (public surface; `ui-vfx-contract` wraps
`gm.setTimeOfDay` purely by feature-checked call — no `Runtime.ts` edit) pose the sky, sun disc,
directional/hemisphere/ambient lights and fog from a time of day. `t01 ∈ [0,1]`:
0 = midnight, 0.22 = golden hour, 0.5 = noon, 0.78 = golden hour, 1 = midnight.

## Design — snapshot-then-interpolate (identity is provable, not tuned)

The driver is split where the objects live, so each half snapshots its OWN shipped state:

* **World** owns the scene lights (directional / hemisphere / ambient) and fog. At the end of
  `init()` it **snapshots the exact B4 construction values** into `goldenPose` (sun colour
  `0xffe2b2`@1.42, position `(-95,62,-84)`, target `(6,0,4)`; hemi `0xc9c9cf`/`0x6b713a`@0.82;
  ambient `0xe9e0d2`@0.6; fog `0xd8cdb6`). `setTimeOfDay` interpolates the scene-light keyframe
  set `[0 night, 0.22 golden(=snapshot), 0.5 noon, 0.78 golden(=snapshot), 1 night]` with
  endpoint-exact mixes and applies them verbatim (including the directional **position and
  target**, so the light ray is reproduced exactly — not re-derived from a unit vector).
* **Sky** owns only the visuals (gradient dome tint, sun disc, bloom, cloud material) and likewise
  snapshots its shipped golden values; golden hour uses a **white** dome tint, the identity tint
  for the baked gradient.

Because golden hour is a *keyframe the cycle passes through* — a snapshot, not a hand-entered
value — `setTimeOfDay(0.22)` (and `0.78`) returns/sets the shipped values **exactly**, so at
golden hour the call is a pixel-equivalent no-op **by construction**. **If golden hour ever
becomes a hand-entered keyframe instead of a snapshot, that provability is lost and it is a
regression on B4.**

## Numeric keyframe table (measured from a build — `tools/perf/daynight_proof.cjs`)

| pose (t01) | sunPos | sunTarget | sunColour | sunInt | ambColour | ambInt | hemiSky | hemiGround | hemiInt | fogColour | domeTint | cloudCol |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| night (0.0 / 1.0) | (-70,-140,-118) | (0,0,0) | `0x2a3350` | 0.12 | `0x2a3350` | 0.20 | `0x1e2740` | `0x241a10` | 0.28 | `0x2a3040` | `0x2a3550` | `0x2a3450` |
| **golden (0.22 / 0.78) = B4 (snapshot)** | (-95,62,-84) | (6,0,4) | `0xffe2b2` | 1.42 | `0xe9e0d2` | 0.60 | `0xc9c9cf` | `0x6b713a` | 0.82 | `0xd8cdb6` | `0xffffff` | `0xf7fbff` |
| noon (0.5) | (24,210,-70) | (0,0,0) | `0xfff4dc` | 1.72 | `0xf0ecdf` | 0.66 | `0xbcd6ef` | `0x6f7638` | 0.95 | `0xe7dfcc` | `0xe3f0ff` | `0xffffff` |

Intermediate times are a linear blend between the two surrounding anchors (colours via an
endpoint-exact integer mix; positions/target/intensities via plain lerp). The returned
`DayState.sunDir` is `normalize(sunPos − sunTarget)` — for golden that is (-0.684, 0.420, -0.596).
Sky sun-disc/bloom position + opacity ride the same interpolation (snapshotted golden → identity).
See `docs/PERF_daynight/` for the stills (`golden_default_B4.png`, `noon.png`, `night.png`) and
`proof_verdict.txt`.

## Determinism (required by `lighting_daynight`, which sweeps `t`)

`setTimeOfDay` is a **pure function of `t01`**: it computes absolute colours/intensities/positions
from the keyframes and writes them; it reads nothing mutable and accumulates nothing. `drift(dt)`
(cloud rotation) is the only stateful thing in `Sky` and is NOT touched by `setTimeOfDay`. So a
sweep `0.22 → 0.5 → 0.22` returns the scene to byte-identical light/fog state as the first `0.22`.
Proof (`tools/perf/daynight_proof.cjs`, against a build): snapshot the ambient/hemisphere/
directional lights + fog after `0.22`, `0.5`, `0.22` and assert call #3 === call #1 and #1 === boot.
Current verdict: **golden-hour no-op=true, determinism=true, driver-works=true → PROVEN**
(PointLights flicker per-frame and are excluded; only the day/night contract is compared).

## Contract + surface
* `{grass, fps, lowFx, tier}` quality contract: unchanged. `src/ui/Runtime.ts`: untouched.
* Only new public surface: `World.setTimeOfDay(t01)` and `Game.setTimeOfDay(t01)`. Both RETURN
  the `DayState` they applied (feature-checked read-back for `ui-vfx`'s `gm.setTimeOfDay`), so a
  caller learns what actually happened instead of assuming. Zero added draw calls / textures /
  per-frame allocations (mutates existing material colours + one directional-light position). Not
  called at boot, so the shipped default stays the fixed B4 golden-day pose.

### `DayState` shape (code against this, not the source)

```ts
interface DayState {
  sunDir: [number, number, number]; // unit vector, world space; y = elevation
  sunColour: number;                // sRGB hex  — applied to the DirectionalLight
  sunIntensity: number;
  ambientColour: number;            // sRGB hex  — AmbientLight
  ambientIntensity: number;
  hemiSky: number;                  // sRGB hex  — HemisphereLight sky
  hemiGround: number;               // sRGB hex  — HemisphereLight ground
  hemiIntensity: number;
  fogColour: number;                // sRGB hex  — scene.fog (FogExp2)
}
```
