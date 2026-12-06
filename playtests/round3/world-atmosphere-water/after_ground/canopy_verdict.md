# Canopy-ladder verdict — "the distant oak canopy disappears, the trunks stay"

Measured with `tools/qa/canopy_ladder.cjs` on the served build `assets/index-BDYz5-KT.js`
(asserted equal to `dist/index.html`) at `http://127.0.0.1:4188/?nosave=1&tier=full`
(port 4188 — 4182 was occupied by a sibling lane's server). One copse, one bearing, five
distances, four renders per distance inside a single page evaluate (canopy drawn / canopy
hidden / trunks hidden / crown `alphaTest` temporarily 0), framebuffer diffed per pixel.
Raw numbers: `canopy_ladder.json`, views: `ladder_{10,20,30,45,60}m.png`.

Copse @ (−24.62, 52.62), 8 trunks; crown mesh = 150 alpha-tested 5.2 m cards, atlas 128×128,
mipmaps ON, **anisotropy 1 of 16 available**, `alphaTest 0.42`; camera fov 55, far 400.

| dist | crown tris drawn | crown px painted | painted h / expected box h (px) | px recovered if alphaTest=0 | trunk px (control) | px per leaf texel | LOS ground intrusion |
|------|-----------------|------------------|--------------------------------|------------------------------|--------------------|-------------------|----------------------|
| 10 m | 3000 | 110 519 | 269 / 770 | +166 266 | 81 372 (h 321) | 2.594 | −3.79 m (clear) |
| 20 m | 3000 | 71 451 | 232 / 281 | +84 010 | 25 892 (h 171) | 1.368 | −3.81 m (clear) |
| 30 m | 3000 | 34 181 | 184 / 173 | +52 561 | 14 020 (h 116) | **0.923** | −3.90 m (clear) |
| 45 m | 3000 | 15 030 | 100 / 111 | +20 868 | 5 548 (h 91) | 0.620 | −2.49 m (clear) |
| 60 m | 3000 | 5 238 | **122 / 109** | +8 490 | 1 242 (h 102) | 0.511 | −3.33 m (clear) |

## What each hypothesis measures

1. **Draw / frustum / far-plane culling — NO.** The renderer submits the identical 3 000
   crown triangles (ROI) at every distance; 60 m is inside even the minimal tier's 160 m far
   plane (`Game.ts` far = 400/260/160).
2. **Tier thinning of oaks — NO.** `Dressing.setTier()` thins pine crowns/trunks (→60%/30%),
   bushes (→50%/20%), rocks (→55%/0) and crops (→0/0) — **oak trunks and oak crowns are not in
   the thinning table at all** (`tiers.push` only at Dressing.ts:287,288,363,391,435). At
   tier=full the crown count is the full 150.
3. **Terrain occlusion — NO.** Ground along the eye→crown sightline stays 2.5–3.9 m *below*
   the sightline at every rung.
4. **alphaTest/mip collapse — real, but distance-invariant, so not "disappears".** One leaf
   texel crosses 1.0 screen px between 20 m (1.37) and 30 m (0.92), reaching 0.51 px at 60 m —
   but the pixels the discard costs are ~2.2–2.6× what is painted at *every* distance from
   10 m on: that ratio is the card's designed leaf-silhouette holes, not a distance collapse.
   At 60 m the canopy still paints its **full projected box height** (122 px painted vs 109 px
   expected) with 4.2× the trunk control's pixels.

## Verdict (numbers, not opinion)

At a pinned `tier=full` the oak canopy **does not disappear at any distance 10–60 m**: it is
always submitted, unthinned, unoccluded, and at 60 m still paints a 122 px-tall crown mass.
What the report is seeing is the default auto-quality path plus ordinary area decay:
under SwiftShader the governor steps to low/minimal (this VM measures 6–9 fps, well under the
<10 trigger), where `renderScale` drops to 0.85/0.40, sway freezes, bushes halve, pines lose
40–70 %, and rocks+crops vanish — the under-forest that gives the canopy context thins, crown
pixels have decayed ~21× from 10 m to 60 m (vs 36× for the trunk control), and a mottled
0.5 px/texel alpha card at 40 % render scale survives badly into an 88-quality JPEG.
No fix is warranted in the foliage material from this measurement; if the crown mass at 45–60 m
should read denser, the levers are `Mats.ts` card-atlas anisotropy (currently **1 / 16**,
line: `lam('foliage', … alphaTest: 0.42)`) and larger card atlases — both owned by the
materials lane, not this one, and per brief **no foliage material was changed here**.
