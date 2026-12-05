# NOTES_SKY.md — Real Sky/Light refs → Sky.ts stops + lighting contract (Northshire Valley)
**Explorer-R close-out pass, 2026-12-05.** Probes = PIL per-channel **median** of box crops, run directly
on the files in `docs/references/sky/` (4 photos, fetched by an earlier explorer pass; that pass did not
record source URLs, not re-verified — takeaways are from LOOK + pixels of the files in-repo).
Canon in-game sky cross-checks from `valley_*.jpg` / `abbey_valley_aerial.jpg`. Binds `src/world/Sky.ts`
(new) + the existing hemisphere setup in `World.ts`, and must stay consistent with ruling **D6**
(warm cream Abbey stone in sun, cool greys only in shadow).

## 0. Reference catalog + takeaways

| File | LOOK | Takeaway |
|---|---|---|
| `sky/downland_oakley_late_afternoon.jpg` (1280×854) | Overcast late-afternoon downland, lone tree on ridge, lavender sky, dark tree-line strip | **Cool-sky end**: whole gradient is lavender-periwinkle, clouds barely brighter than sky; ground goes near-black-olive; far tree line is a *darker blue-violet*, not lighter — distance can read darker than fog |
| `sky/downland_southdowns_evening_light.jpg` (1280×851) | Blown-out low backlit sheep pasture, layered distant ridges | **Warm-sky end**: near-white warm sky, a real warm horizon band (#BFAA82 tan), warm haze band drowning distance ridges; backlit grass turns ochre-brown, sheep read as bright wool blobs |
| `sky/oak_woodland_low_sunlight.jpg` (920×690) | Forest ride with low sun raking stripes across grass; bright sky gap at end of ride | **Sun elevation ≈ 8–14°** (stripes reach deep under canopy, lower trunks lit, crowns still dark); warm stripes vs cool shade — the canonical Northshire "golden hour through trees" |
| `sky/oak_woodland_dappled_path.jpg` (1080×720) | Shaded lane, sun flecks on path, hedge walls | **Dapple contrast**: cool slate shade `#495165` vs warm-flecked `#93B08A` on the SAME path; sunlit canopy tops `#A3BE94`, backlit leaves near-black `#222D19` |

## 1. Sky gradient — measured stops (6 elevations per downland photo)

| Elev (zenith→horizon) | Oakley (cool) [M] | Southdowns (warm) [M] | pair median |
|---|---|---|---|
| e6 zenith | `#A9A5F2` | `#FAFBF6` | `#D1D0F4` |
| e5 | `#9A94E9` | `#FCFCFA` | `#CBC8F1` |
| e4 | `#8984E0` | `#FCFCFA` | `#C2C0ED` |
| e3 | `#787BDF` | `#FAFBF5` | `#B9BBEA` |
| e2 | `#7F7FDC` | `#F6F2D6` | `#BAB8D9` |
| e1 horizon | `#7A78BE` | `#BFAA82` | `#9C91A0` |
| ground far→near | `#3B3B39`→`#283123`, treeline `#272053` | haze `#AB966D`, lit ridge `#887555`, near shadow `#373414` | — |

Game-canon sky medians [M]: valley_east `#BED8F7`, aerial `#BCD2F0`, valley_south upper `#719AD1`.
→ Existing `PAL.skyZenith #718FB7` / `PAL.skyHorizon #C9DCEA` sit exactly in the game band. The real
photos add **two rules the flat two-stop sky lacks**: (1) the last 10 % above the horizon warms
(tan `#BFAA82` / cream `#F6F2D6`), (2) the zenith is noticeably more saturated than mid-sky.

## 2. Sky.ts stops table (5-stop vertical gradient on the dome, y = elevation 0..1)

Blend rule: hue from game canon, *structure* (warm horizon band, saturated zenith) from the photos.

| stop | y | hex | note |
|---|---|---|---|
| s0 horizon | 0.00 | `#DCE0D8` | warm-shifted version of `PAL.skyHorizon` — carries the measured warm horizon band without going yellow |
| s1 | 0.18 | `#C9DCEA` | = existing `skyHorizon`/fog color (seamless fog join) |
| s2 | 0.45 | `#9DBAD9` | interpolates to valley_south `#719AD1` upper reads |
| s3 | 0.72 | `#7C9CC7` | |
| s4 zenith | 1.00 | `#6C8AB4` | slightly deeper than `skyZenith #718FB7` — photo rule: zenith saturation |
| sun glow | radial, ≤14° from sun | `#FFF3D2` add +0.35 luma | vertex-color mask near sun azimuth; sun disk = small brighter quad, NO bloom |

Dome: keep the existing 320 m inverted sphere, but paint per-vertex by y + azimuth-dots-sun;
`depthWrite:false`, draw first (perf note D10). Single time-of-day: **golden afternoon**, sun elevation
**12°**, azimuth **SSW** (sun sits scene-southwest → Abbey S-facade and plaza front-lit-left from the
spawn view, long shadows north across the cobble road, matching the low-sun ref).

## 3. Sun + warm/cool split (oak_woodland_low_sunlight)

Measured [M]: warm raked stripes on grass `#6E5A29` (ochre — sunlit grass goes warm, not lime);
adjacent shade grass `#4B4A16`; canopy top `#2F475B`-class blue-shade vs sky gaps `#929FB2` (cool, aloft)
vs the low horizon gap `#BBB691` (warm-pale, near sun). Dappled path: shade `#495165` slate-cool vs
flecks `#93B08A`.
**Split rule [D]:** every surface gets a warm/cool vertex split, not a flat tint —
sun vertex = base × 1.15 mixed 20 % toward `#FFEDC4` (`PAL.sunTint`); shadow vertex = base × 0.72 mixed
toward `#495165` (stone/paths) or `#31441F` (grass). Never mix blue into a lit surface.

## 4. Dappled-light recipe (baked vertex-color modulation — zero runtime cost)

For terrain rings under canopy/hedges and for canopy undersides:
1. `d = valueNoise(worldXZ * 0.8) `; `m = smoothstep(0.45, 0.62, d)` → fleck mask with soft edges.
2. vertex color = lerp(coolTint, warmTint, m) applied on top of the base grass/road color;
   under deep canopy also scale base × 0.75.
3. Bake at world-build time (merged static geometry w/ vertex colors — D10 checklist already demands it).
4. Density rule from the photo: flecks are few and big (0.8–2 m across) on paths, dense and small
   under hedges; ≥ 60 % of any shaded lane strip must show at least one fleck row, or it reads dead.
5. Do NOT dapple open meadow floor (photos show meadow is uniformly lit; only lanes/rides dappling).

## 5. Fog / haze by distance

- Keep `scene.fog = Fog(PAL.fog #C9DCEA, near ~60 m, far 160 m)` — matches the s1 stop, so the
  bowl rim dissolves into sky with no banding.
- **Warm-toward-sun rule** (Southdowns `#AB966D` band): rim hills *in the sun azimuth sector* get a
  baked vertex tint push +8 % toward `#D8C9A0` so western distances glow; opposite sector pushes
  toward slate `#8DA0B8`.
- **Dark-silhouette rule** (Oakley treeline `#272053`): the pine rim-ring tree line is painted
  *darker and bluer* than mid ground (`#232B22` → `#3E4C62` by distance) even through light fog —
  silhouettes anchor the horizon; a uniformly foggy rim reads empty.
- Water already specced in NOTES_WATER_BRIDGES (dead-calm); its sky reflection tint = s1 horizon.

## 6. Lighting contract (must not drift from D6)

| Light / knob | Value | Basis |
|---|---|---|
| Directional "sun" | color **`#FFE3A6`**, elevation 12°, azimuth SSW, intensity 1.0–1.15 | warm cream-stone ruling D6: sun-lit Abbey `#F6DC9D` only comes from a warm lamp; low angle = long iconic shadows on cobble |
| Hemisphere | sky `PAL.skyZenith #718FB7`, ground `PAL.grassShadow #31441F`, 0.75 | already in World.ts — keep; it encodes the cool fill from below (green-bounce) measured in every ref |
| Ambient / extra fills | **none** (no real point lights, D10) | emissive quads for windows/forges |
| Shadow-side cool set | stone crevice `#8E959F`→`#5B6060` (D6), path shade `#495165` [M], grass shade `#31441F` | cool greys/blue-slates live ONLY in shade — same family as measured dapple/shade probes |
| Sun-side warm set | `#FFEDC4` tint (sunTint), sunlit grass ochre `#8A744E`-ish allowed [M `#6E5A29`], lit roof `#C0532C` (D6) | |
| Fog | `#C9DCEA`, + sector rules §5 | seamless with s1 |
| Shadows | no shadow maps (D10) → **bake** the long-shadow language: dark vertex strips on ground N of every trunk/fence/tower (bearing ≈ N, length ≈ 3–4× object height at 12° sun) | cheap, matches the winter-oak long-shadow photo |

**Contract summary sentence for implementer:** warm `#FFE3A6` key at 12° SSW + cool `#718FB7/#31441F`
hemi + baked warm/cool vertex split (`#FFEDC4` lit / `#495165`·`#31441F` shade) + 5-stop sky with warm
horizon stop `#DCE0D8` → any stone in sun reads D6-warm, any shade stays in the measured cool family.
