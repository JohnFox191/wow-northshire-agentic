# B8 — east-bridge river read (colour fix, zero new draws)

**Build provenance:** both stills + the statistic are a **branch build** of `perf-render` —
`before_*` at `ceac694` (fix not yet applied, stash), `after_*` at `47a9234` (fix applied). Not a
merged-SHA artifact; Round 2 re-measures `bridge_shot` on the merged SHA with the fleet's sampling.

**Cause: (c) COLOUR, with evidence.** At the east bridge (riverBridgeE 40,-6) the water ribbon
DOES pass under the deck (the RIVER_PATH centreline is x≈42 at z=-6; the bridge at x=40 is inside
the channel), and the channel is open (heightAt drops to -0.68 at x=45; water surface ~0.5 sits
only ~0.2 m below the 0.7 banks — not occluded). So it is not (a) mis-pathed geometry or (b)
terrain occlusion. The water was a *lit* `MeshLambert` whose **texture palette was green**
(`waterTexture()` W_SHALLOW 0x5b6a52 / W_SIG 0x455a55 / W_DEEP 0x374c45 / sage glints, all
G-dominant with B lowest) multiplied by a sage `0xdbe8da` tint and the green hemisphere-ground
bounce — a broad green ribbon that reads as wet grass in the same green band as the banks. The
Director's + fleet's own blue-minus-green read (-0.151 / -0.123 / -0.119) is the same signal.

**Fix (colour only, no geometry / no new draw):** recolour `waterTexture()` to a river blue-cyan
palette (W_SHALLOW 0x6f9bb0 / W_SIG 0x3a627a / W_DEEP 0x2d4a5e / cool glints 0xcfe0ee) and lift
`mats.water` tint to 0xcfe4ee. Same single texture object + same single material ⇒ draw count and
triangle count are unchanged (world/river = 304 draws before and after).

**Same-pose, same-metric, same-build-except-this-diff** sampled over the central water column
(mean per-pixel B−G): **before −16.2 (green) → after +4.1 (blue-leaning)**. `before_green_reads_as_grass.png`
vs `after_blue_river.png` are shot at an identical camera pose (teleport 42,14 aim 40,-8, camPitch
0.5). Round 2's `bridge_shot` re-measures with the fleet's own sampling; the sign flip is the win.
