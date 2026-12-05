# NOTES_WATER_BRIDGES — Water & Bridge Build Spec for `world/River.ts`
> Explorer-F field notes · 2026-12-05 · feeds `src/world/River.ts`, bridge props in `World.ts`, and `audio/Ambient.ts`.
> Complements (does not override) `docs/GAME_DESIGN_AND_PLAN.md` §2 and `docs/LORE_AND_REFERENCES.md` §2/§7.
> Units: metres (layout bible). "step" = one player stride ≈ 0.75 m. All hexes were **sampled with ImageMagick**
> from the local Classic screenshots named inline (region-average, or p90/p97/max brightness for foam/sheet),
> so they are paintable, not invented. Items marked *(est.)* are engineering estimates, clearly flagged.

---

## Sources actually consulted
**Wiki (warcraft.wiki.gg, extracts/revisions API, UA `research-agent`):**
- *Northshire River*: "flows from the mountains east of Stormwind City, through Northshire Valley, and eventually
  empties its waters into Crystal Lake." Trivia: the river subzone isn't shown in the overworld UI, and **pre-4.0.3a
  the mountain source (falls) was only visible on the SW↔Ironforge flight path** — the falls are canon but were a
  fly-over secret. → our visible, walkable falls are a legitimate hero feature.
- *Northshire Valley → Geography*: "surrounded by **impenetrable mountains**, with the exception of a pass to the
  south … protected by thick stone walls and a guarded entryway. **A river runs through the valley**." (only exit =
  the guarded south pass; the east road to Eastvale is the valley's other gate.)
- *Elwynn Forest*, *Westbrook Garrison*, *Eastvale Logging Camp*: read for bridge mentions — **no page documents a
  specific river bridge** in the valley; bridge style must come from screenshots (done below). Elwynn text confirms
  Goldshire/Moonbrook/Crystal Lake hydrology and the rebuilt-post-First-War pastoral mood.

**Local shots used for measurement/hex work:** `northshire_river_falls.jpg` (1104×1079), `valley_south.jpg`,
`valley_east.jpg`, `valley_west.jpg` (no water — cobble plaza only), `map_northshire_valley.jpg` (river centerline:
enters north gorge ~(670,90), pool ~(560,230), meanders S, **E-road bridge tick at ~(487,365)**, S-road bridge at
~(317,528), exits bottom edge), `eastvale_camp.jpg` (logging props, no bridge/water in frame).

**New downloads → `docs/references/water/` (all verified valid JPEG via `identify`, all ≤250 KB, catalog in §8).**

---

## 1. River character by reach (N → S)

The Northshire river is **not one river — it's three characters stitched together.** Build each reach with its own
width/bank/flow parameters (spline points already exist in `data/layout.ts`):

| Reach | From → To | Width (m / steps) | Depth model | Bank construction | Flow feel |
|---|---|---|---|---|---|
| **R0 Falls pool** | gorge mouth → pool tail | 35–45 m across pool (47–60 steps), fed by ~8–12 m sheet | pond, 0.5–2 m | **rock-lined**: smooth rounded granite collars, flat shelf rims, boulder clusters | churn ring at falls base (~1.5–2 m/s) dissipating to **still <0.2 m/s** in pool |
| **R1 Upper meadow** | pool tail → E road (map %55/62, `riverBridgeE`) | **12–16 m** (16–21 steps) at pool-out, narrowing to **7–8 m** (≈10 steps) at the bridge | 0.4–1.2 m, visible mud floor at edges | **grass→mud apron** (NO rock): tan mud shelf, reed tufts on both banks, **lily pads (yellow-flower) in E shallows** — all in falls shot | **lazy 0.4–0.6 m/s**, long slow bends, mirror surface |
| **R2 Middle reach** | E bridge → S road | 7–9 m (9–12 steps) | 0.5–1.5 m | grass apron, occasional boulder; **bare trampled mud at bridge ramps** | 0.5 m/s, lazy; only riffle where boulders pinch |
| **R3 South exit** | S bridge (`sRoadSouthBridge`) → zone edge | **5–6 m** (7–8 steps) — narrowest | 0.4–1.0 m | grass apron + road ruts; cobble-free (dirt road) | 0.5–0.7 m/s, straightens to exit |

Key art rule from the shots: **rock belongs only to the gorge/falls (R0).** From R1 southward the river is a soft,
green, farm-adjacent stream: water meets grass via a **tan mud apron ≈ 0.6–1.5 m wide** (sampled mudbank right
`#7B5E33`, bank-mud `#86581D`, sunlit bare mud `#BE7B2E`) fringed with reed billboards — zero masonry except at
bridges.

### Color ladder WITH depth (sampled hexes — these ARE the palette)
Classic Elwynn water is a **desaturated sage-teal**, never blue, never cyan. Use vertex/depth-blended color, not a
flat material:

| Layer | Depth over substrate | Hex (sampled) | Notes |
|---|---|---|---|
| **Shallow / over mud** | 0–0.35 m | `#5B6A52` (shallow band `#596653`/`#62623C` incl. reed bleed) | lighter, yellower — mud shows through; tint toward mud `#8a5f22` within 0.5 m of bank |
| **Mid / open channel** | 0.35–1.5 m | **`#455A55`** (valley_south river-open p90 `#475851`; channel-mid `#43554A`–`#49594C`) | the signature Northshire river color — paint this first |
| **Deep / shaded** | >1.5 m, under bridges & cliff shade | `#374C45` → `#404C4C` (falls pool-in-shade) | ~15 % darker, hue slides blue-green |
| **Bank contact line** | waterline | `#2F3D38` *(est. from shade samples)* | 0.15–0.3 m dark contact stroke on the water side |
| **Sky sheen / specular sparkle** | additive only | p97 `#6D7268`, hot flecks to `#C4B697` | low count, small sprites — see §5 |
| **Falls sheet (thin)** | veil over rock | p90 `#A38863` p97 `#AB9877` max `#BAA789` | semi-transparent veil — you SEE tan rock through it |
| **Foam / mist at falls base** | aerated | p90 `#9A927D` max `#C4B697` | warm greige, NOT pure white |

Adjacent (for splat blend at water's edge, already in design §2 palette family): mud `#7B5E33`→`#BE7B2E` sun,
meadow grass `#4a7a2e`/`#93a44b`, gorge granite sun-lit warm grey-tan (sheet-region rock ~`#928973`), shade
`#3D4632`.

### Flow-speed & scroll mapping (for the twin scrolling CanvasTextures, plan §2)
- Texture scroll velocity ≈ **1.6× flow speed** in UV terms (one 8 m tile): R1/R2 lazy reaches → **0.05–0.08 UV/s**;
  falls pool outlet plume → 0.25 UV/s decaying to 0.02 across the pool.
- The two blend layers should counter-drift slightly (±8° yaw, 0.7× / 1.3× speed) — that's what sells "slow water"
  without foam everywhere.

### Foam placement rules (draw-order quads — cheap MeshBasic white-blend)
1. **Falls base ring**: 2–3 m wide aerated arc, `#C4B697` core → `#9A927D`, alpha fade 1.0→0 over ~4 m downstream.
2. **Boulder wakes**: V-patches 0.8–1.5 m long directly downstream of every boulder/post ≥0.4 m proud of surface;
   width ≈ 60 % of obstacle width; alpha 0.5. (In the falls shot these are *barely visible* — keep them shy.)
3. **Bridge shadow line**: dark band `#2F3D38` (shadow, not foam) full deck width under each bridge + a 0.2–0.3 m
   thin foam stub on each upstream post/pier — Classic bridges show only whisper foam.
4. **Rock-lined banks (R0 only)**: 0.3–0.5 m static foam strip on the water side of stone.
5. **Grass-apron banks (R1–R3): NO foam.** Reeds + dark contact line only. (All valley screenshots confirm zero
   foam at grassy banks.)
6. Lily-pad / reed shallows: no foam; soft AO blotches instead.

---

## 2. Waterfall spec (from `northshire_river_falls.jpg`)
- **Setting**: river drops through a notch between two huge **rounded granite walls** at the north gorge; river
  enters from a light-blue ice/snow streak high on the saddle (flight-path secret per wiki).
- **Drop height (est.)**: ~25–30 m total — calibrated against the ~12–15 m trees flanking the pool; free-fall
  begins ~60 % up the wall. Segment it: short slide over the rounded lip → ~18–22 m near-free sheet.
- **Sheet vs segmented**: one **semi-transparent veil sheet, ~8–12 m wide at the notch, segmented into 2–3
  ribbons** by the rounded rock steps — NOT a churning white column. Rock reads THROUGH the water (see sheet hexes
  above: it's tan-grey, not white). Our build: 3–4 tapered, alpha-striped quads over the cliff face, scrolling
  streak texture, `#AB9877`-keyed, ~0.75 opacity; secondary thin **trickle cascade** on the right flank (visible in
  shot).
- **Rock collar**: smooth weathered granite "balloon" masses (WoW rounded boulder idiom — no sharp scree).
  Bulging lip/shoulder at the top of the drop, fat rounded masses at both pool edges (right side has a stacked
  boulder cluster ~3–4 m), two big boulders closing the left of the pool. Colors: sunlit warm grey (~`#928973`
  family), shade `#3D4632`.
- **Mist behavior**: **thin** — a faint haze clinging to the lower third of the sheet and one soft puff at the
  impact lip; there is NO big spray cloud and the pool below the impact is eerily calm (energy just fades).
  Build: 2–3 soft sprites, alpha ≤0.15, slow drift, camera-facing; kill mist >60 m away.
- **Impact → pool**: muted beige foam ring (rule R0-1 above), then dead-still teal `#455B5D` pool with reed clumps
  and lily pads. The calmness of the pool IS the Classic look — do not over-churn.
- **Audio**: loudest persistent ambience in the valley (see §6); a light point-light "spray" sparkle sprite adds
  cheap life.

---

## 3. Our two bridges — E (`riverBridgeE`) & S (`sRoadSouthBridge`)

### 3.1 What the Classic screenshots actually show (VERIFICATION of the design-doc claim)
`GAME_DESIGN_AND_PLAN.md` §2 says "2 stone arches + wooden railing posts" and lore table line says "stone arch,
wooden railings". **The screenshots do not support a stone arch.** Both visible Northshire-river crossings
(`valley_east.jpg`, `valley_south.jpg` — same build, Stormwind banner posts + fence beside them) are:

> **ALL-WOOD arched footbridges.** One low timber arch, plank deck laid transversely, chunky square-log posts
> with **pyramidal (four-sided cone) caps**, two horizontal log rails, honey-toned timber, abutments hidden —
> the deck springs almost directly off the mud banks. No stone masonry visible anywhere in the span.

Measured from `valley_south.jpg` (river ~5–6 m there): clear span ≈ **5.5–6 m**, total length ≈ **8–9 m**,
deck rise ≈ **0.9–1.1 m → rise:span ≈ 1:6 (low hump)**, clearance over summer water ≈ **0.6–1.0 m**, deck width
≈ **2.8–3.2 m** (≈ dirt-road width + 0.2–0.3 m/side — deck reads *slightly wider than the road*), posts
≈ **0.25 m square, spaced 0.9–1.0 m** (≈11 per side), rail height ≈ **0.75–0.85 m**. `valley_east.jpg`: same
build at ~7–8 m river width → length ≈ 10–11 m, same 1:6–1:7 hump. Deck timber: sunlit plank `#A57A38`,
region-avg `#8A652D`, post shade `#6B4A1E`.
- **E bridge** (`riverBridgeE`, ~55/62, E road → Eastvale, felled-log blockade on far side per plan §2):
  build at the WIDER build: span 7.5 m, length 10.5 m, deck 3.0 m, same rail kit.
- **S bridge** (`sRoadSouthBridge`, ~38/88, guarded pass gate → Goldshire): span 5.5 m, length 8.5 m, deck 2.9 m;
  this is the ceremonial exit — put Stormwind-banner posts on its NE corner (banner posts appear beside the
  bridge in both shots) + 2 guards.
- **Verdict for the implementer:** ship the **wood arched footbridge** (it's the screenshot truth and cheaper:
  no masonry texture, deck = 1 curved box + posts/rails instanced). The stone version below is kept as the
  lore-doc fallback/hybrid if the reviewer wants more "stone" per design §2 — both share the same placement kit.

### 3.2 Stone-arch variant reference (Wikimedia Commons, catalog §8)
For the fallback "stone arch + wood rail" hybrid, real-world references give the grammar to fake convincingly:
- **Semicircular arch, rise:span = 1:2** (true Romanesque — NOT the 1:6 wood hump). Deck hump over a single arch
  then runs rise:span ≈ 1:3.
- **Span/height ratios** (from shots): Altopaso granite bridge — arch span ~3.5 m, rise ~1.5 m, deck ~2 m above
  summer water, total ~12 m → very low overall silhouette: **bridge height ≤ 25 % of length**. Dowlish Wake —
  4 arches, springing almost AT the waterline, deck only ~1.2 m above water. Casselman — huge segmental single
  arch (rise:span ≈ 1:4) with long sloping approach ramps: good for the *south bridge ceremonial* silhouette.
- **Parapet style**: packhorse bridges show two honest grades — (a) **knee-height solid stone parapet** (~0.5–0.7 m,
  single rubble course with rounded coping, weathered/lichen-mottled — `bridge_packhorse_cobble_deck_low_parapet`),
  or (b) **flat deck + thin metal rail added later** (`bridge_packhorse_restored_humpback`). WoW hybrid = solid
  low stone parapet with rounded coping + separate chunky wood posts on the coping (matches design §2 exactly).
- **Rail material**: stone parapet (0.55 m) + our capped wood posts 0.8 m above coping. Deck: cobble/flag paving
  (`#9a968c` cobble canvas exists in plan §2) with a **crown** — deck crown height ≈ span/12.
- **Masonry colors** (photos, for a coursing canvas): sunlit warm limestone `#B9A988`-ish face, mortar joints
  pale `#D8CFBB`, weathering/shade `#6F7468`, coping tops lighter than faces; Altopaso cold granite reads
  `#8E9089` face / `#E3E0D6` joints. Under-arch soffit: keep dark `#3A403C` — nobody sees voussoir detail.
- **Bonus in-valley stone arch**: `valley_south.jpg` background shows a **stone arcade with semicircular arches +
  red-tile roof cap** near the vineyards (sampled stone `#4F5254` lit, shadow `#4C595F`, tile `#605449`) — the one
  stone-arch structure that genuinely appears in valley shots. Reuse its grammar as vineyard-side dressing.

### 3.3 Deck-vs-road rules (both variants)
Roads funnel INTO the deck: dirt road 3.0 m → deck 2.9–3.2 m (never narrower than road + 0.4 m total) → same
width continues 2 m onto the far bank as trampled-mud ramp. Approach mounds: terrain blend ramp length ≈ rise×3,
trampled mud color, reeds stop where ramps start.

---

## 4. Fordability truth (can players cross anywhere?)
- **Engine truth (Classic)**: the river has **no collision** — a level-1 human can wade or doggy-paddle across at
  almost any point; water only slows movement, it never blocks. There are no engineered fords on the Northshire
  river (no paved/stepped crossing on any map or screenshot).
- **Fiction truth (wiki)**: the *valley* is the barrier — "surrounded by impenetrable mountains, with the exception
  of a pass to the south… guarded entryway." Bridges and the gate are the *civilized* crossings; the river itself
  is a nuisance, not a wall.
- **Build rule**: make R1–R3 **wadeable everywhere**: water is a movement modifier, not a collider — inside water
  `speed ×0.55`, splash foley, XP-bar-free (no swimming camera drama at ≤1 m depth); pool R0 slightly deeper
  (`×0.4`). Sell "crossing by bridge is correct" with: bridges = full speed + shortest path (banks pinch at
  bridges) + reeds/lilypads (visual "don't walk here") elsewhere. Softly discourage late-game shortcut abuse with
  the invisible wall ONLY outside the valley bowl (mountains already do this in plan §2).
- **Do NOT add a fake shallow ford** — nothing in lore/screenshots supports one; two crossings only, matching the
  map ticks and quest text ("across the bridge", Milly chain).

---

## 5. Classic water VFX — behavior to emulate *(est., from 1.12-era observation)*
- **Surface**: opaque-ish scrolling texture, **alpha ≈ 0.9** mid-river fading to ~0.55 at shallow edges; Classic
  river water is *matte-paint-like* — hand-painted streak/cellular mottle at two scales, NOT photographic normals.
- **Tiling scroll**: primary layer ~**0.05–0.08 UV/s** down-valley (≈ one texture repeat per 12–20 s — very lazy);
  secondary ripple layer at 0.7–1.3× with slight yaw offset. Falls pool outlet: transient 4× on a plume decal.
- **Specular sparkle**: a sparse additive detail layer drifting at a different vector produces glints that only
  "fire" at certain view/sun angles — emulate with a low-count fleck sprite sheet (6–10 flecks per 10 m of bank),
  color p97 `#6D7268`, hot `#C4B697`, additive, flicker 3–6 Hz random. In the screenshots the open river is
  near-mirror: glints are punctuation, not coverage.
- **Edge foam fade width**: foam only where §1 rules say it goes; where present, **0.3–0.5 m rock-edge fade**
  (0.5→1.0 m at falls); grass edges get a 0.15–0.25 m dark contact line only.
- **Reflection cheat**: Classic fakes it with brighter horizontal streaks near far banks — add a `#6D7268`
  8–12 %-opacity horizontal streak band along the far waterline; skip realtime reflections (SwiftShader law).
- **Under-bridge**: darken water to `#374C45` + bridge shadow quad; no sparkle inside.

## 6. Audio proximity hooks (gain ramps, *(est.)* tuned to plan §9)
| Source | Silent at | Ramp | Full at | Character (plan §9 proc-synth) |
|---|---|---|---|---|
| **Falls (R0)** | 60 m | 0.15 audible across whole valley bowl (it's the valley's drone) → linear to 1.0 | 25 m | bandpass noise 300–900 Hz, LFO 0.3 Hz swell |
| **River bed (R1–R3)** | 30 m | 0→1 linear from 25 m (matches plan's "louder within 25 m") | 8 m | same bandpass at −8 dB, narrower, plus faint burble 1.5 kHz |
| **Wade/splash (player in water)** | — | immediate while `depth>0.15` | — | filtered noise burst per footfall, LPF drops with depth |
| **Bridge plank creak** | 10 m | 10→3 m | 3 m | wood resonance click 2–4 s random, only when player on deck |
| **Under-bridge hollow** | 8 m | 8→2 m | 2 m | +low room tone under decks (spooky, 5 s once per crossing) |

Mix note: river bed ducks music −3 dB when gain>0.6; falls never fully masks the pastoral birds bed.

---

## 7. TOP-8 BUILD RULES for `River.ts` + audio beds (numbers to hard-code)
1. **Palette is sage-teal, depth-blended**: shallow `#5B6A52` → mid **`#455A55`** → deep/shade `#374C45`; contact
   line `#2F3D38`; sparkle additive `#6D7268`→`#C4B697`. Zero blue.
2. **Width ladder** (layout metres): falls pool 40 → upper reach 14 → E bridge 7.5 → S bridge 5.5 → exit 5.
   Banks: rock only north of pool tail; everywhere else = mud apron `#86581D`→`#BE7B2E` + reed/lily fringes.
3. **Flow = lazy**: scroll 0.05–0.08 UV/s (falls plume 0.25 decaying), twin layers ±8°/0.7×&1.3×; wade modifier
   ×0.55 (pool ×0.4) — river is crossable anywhere, bridges are fast lane. No fords, no water colliders.
4. **Foam only in 3 places**: falls-base ring (`#C4B697`→`#9A927D`, 3 m fade 4 m), boulder wakes (≤60 % obstacle
   width, α0.5), upstream whisper stubs on bridge posts (0.2–0.3 m). Grass banks get dark line, never foam.
5. **Falls = translucent veil, not milk**: 3–4 alpha-striped quads, `#AB9877`-keyed, α≈0.75, drop ≈28 m segmented
   over rounded granite collars; thin mist sprites α≤0.15 hugging lower third; pool below is calm.
6. **Bridges = all-wood low arches** (screenshot-verified): rise:span **1:6**, deck width = road+0.4 m,
   clearance ~0.8 m; posts 0.25 m² square, 0.95 m pitch, pyramidal caps, twin rails at 0.75 m; timber
   `#A57A38` sun / `#8A652D` mid / `#6B4A1E` shade. Stone hybrid (if demanded): true 1:2 semicircular arch,
   0.55 m stone coping parapet + capped wood posts, span ≤4× height above water.
7. **VFX budget**: water = MeshBasic/cheap-shader plane strip, α≈0.9 mid → 0.55 edge; ≤10 sparkle flecks per
   10 m bank, 3–6 Hz; fake-reflection streak band α 0.08–0.12 at far waterline; under-deck shadow quads —
   zero realtime reflection/pass counts (SwiftShader law §1).
8. **Audio beds**: falls drone audible 60 m (valley sound-post), full 25 m; river bed 25 m→8 m (plan §9);
   splash on wading; plank creak 3 m; music −3 dB when river gain >0.6. All from the procedural `Ambient.ts` kit.

---

## 8. Catalog — `docs/references/water/` (5 files, all JPEG, ≤250 KB, downloaded & verified 2026-12-05)
| File | Size / dims | Source (author, license) | Visual takeaways |
|---|---|---|---|
| `bridge_packhorse_single_arch_side.jpg` | 222 KB, 960×638 | [Commons: Ancient Packhorse bridge (geograph 4650747)](https://commons.wikimedia.org/wiki/File:Ancient_Packhorse_bridge_(geograph_4650747).jpg) — Philip Halling, CC BY-SA 2.0 | Side elevation of weathered limestone 2-arch packhorse bridge: semicircular arches rise:span≈1:2, thick spandrel walls, rounded coping course, deck hump ~1:4, later thin iron rails. Masonry face warm `~#B9A988`, piers carry the whole visual weight. |
| `bridge_packhorse_restored_humpback.jpg` | 210 KB, 960×638 | [Commons: Restored Packhorse Bridge (geograph 4650753)](https://commons.wikimedia.org/wiki/File:Restored_Packhorse_Bridge_-_geograph.org.uk_-_4650753.jpg) — Philip Halling, CC BY-SA 2.0 | Deck-level view: cobble/flag paving pattern in pale lime mortar, deck ≈2.5 m wide, low springing, no solid parapet (rails only) — good deck-texture and width reference for our plank/cobble decks. |
| `bridge_packhorse_cobble_deck_low_parapet.jpg` | 170 KB, 960×640 | [Commons: Dowlish Wake - Packhorse Bridge](https://commons.wikimedia.org/wiki/File:Dowlish_Wake_-_Packhorse_Bridge.jpg) — Stevekeiretsu, CC BY-SA 4.0 | Very low 4-arch bridge: springing AT waterline, deck barely above water, knee-height single-course parapet, heavy lichen/moss mottling; under-arch water goes dark mirror — copy for bridge-shadow/under-arch treatment. |
| `bridge_medieval_twoarch_packhorse_granite.jpg` | 150 KB, 960×638 | [Commons: Puente de Altopaso 2](https://commons.wikimedia.org/wiki/File:Puente_de_Altopaso_2.jpg) — Xemenendura, CC BY-SA 4.0 | Best overall silhouette ref: 2 granite arches over a lazy brown stream, total height ≤25 % of length, cold granite face `~#8E9089` with pale joints, grass aprons straight to water, shallow riffle reads over stone bed — closest real-world cousin of our E bridge site. |
| `bridge_single_arch_voussoirs_detail.jpg` | 88 KB, 960×768 (B/W) | [Commons: Casselman River Bridge, 2014-03-18, 01](https://commons.wikimedia.org/wiki/File:Casselman_River_Bridge,_2014-03-18,_01.jpg) — Cbaile19, CC0 | Monumental segmental single arch (rise:span≈1:4) with long sloping approach ramps and flush parapets — ceremonial-silhouette ref for the S bridge if we stone-build it; B/W = read shape, not color. |

*(Note: the first fetch of `Puente de Altopaso Sur` returned a moorland-tors photo, not the bridge, and was
discarded; the verified `Puente de Altopaso 2` replaced it. No fabricated files.)*

### Open questions handed to implementer/orchestrator
- Design §2 "2 stone arches" vs screenshot-verified all-wood bridges → **recommend wood**, stone hybrid documented
  (§3.2); needs 1-line decision at River.ts/World.ts wiring.
- The stone arcade behind `valley_south.jpg` (vineyard side?) is undocumented on wiki — treated as dressing grammar
  only (§3.2), don't canonize it.
