# FORMA SHIPPED-ASSET INVENTORY

This file is the **living inventory of every shipped `.glb` hero prop** that
[`src/models/`](../src/models/README.md) exposes to the FormaProps loader
(`heroProp()` / `PROP_XFORM`, see `docs/references/forma/CATALOG.md` §3). It is the
single source of truth for "what asset exists, what it costs, where it goes, and why".
The tri/KB/material numbers below are **measured**, not remembered: they come from
[`tools/forma/audit_props.cjs`](../tools/forma/audit_props.cjs), which boots its own
static server + headless-chromium GLTFLoader harness and parses every
`public/models/*.glb` (re-run `node tools/forma/audit_props.cjs` after any drop).

Budget gate enforced by the harness: **≤ 4000 drawn triangles AND ≤ 300 KB** per file.
(`drawn` counts every *node instance* — forma `inst()` shares one geometry across N
nodes, so the GPU pays per node; `unique` counts each geometry once.)

`placed-by` records the Phase-5 wiring target from CATALOG §3.1: nothing in
`src/world/` loads these yet — **Phase 5 wires them in** — so each row names the world
module the prop is destined to replace, reached through the FormaProps `heroProp()`
loader.

---

## Existing 6 (forma-props batch 1 — shipped & audit-green)

Numbers are `tools/forma/audit_props.cjs` Run A (6 files, exit 0, 0 console/page errors).

| name | purpose | tris_drawn | file KB | material scheme | placed-by | lore ref |
|---|---|---:|---:|---|---|---|
| `abbey_bell_tower` | Abbey tower top, tiers T0–T5 (drum → helmet → lantern cupola → spire + gilt cross + oculus dormers) | 2 584 | 105.9 | 10× forma PBR `abbey_*` (stone/tile/gold/glass); `abbey_glass_yellow` oculi emissive → `uni()`, `*stone*`→`atlasTex`, `*tile*`→`roofTex` | FormaProps → `Abbey.ts` tower-tier stack (Phase 5) | LORE §3 Abbey architecture (octagonal bell tower, 3 tiers → spire); §2 map "bell tower (Neals)"; §4 Brother Neals / *Grape Manifest* turn-in |
| `battered_chest` | Garrick Padfoot's loot chest (barrel-domed plank lid, 3 iron hoops, hasp + punched keyhole, rivets, one dome dent) | 1 168 | 41.8 | 5× forma PBR `chest_*` (wood/wood_dark/iron/iron_dark/dark); no emissive → all `lam()`, wood→`plank`, iron→`atlasTex` | FormaProps → `Vineyard.ts` `batteredChest` box (Phase 5) | LORE §5 *Bounty on Garrick Padfoot* / vineyard loot; §2 "Garrick Padfoot's shack, E of vineyards"; §4 Garrick Padfoot |
| `mine_cart` | Ore cart on a sprung rail stub — tapered oak tub, iron belt, flanged wheels (one dropped off the rail), spoil + cassiterite | 2 136 | 94.4 | 8× forma PBR `cart_*` (wood/wood_dark/iron/rail/spoil/spoil_dark/tie/tin); no emissive → `lam()`, wood→`plank`, iron/spoil→`atlasTex` | FormaProps → `Mine.ts` ore cart + tipped 2nd cart (Phase 5) | LORE §2 Echo Ridge Mine (N ridge); §6 Kobold bestiary / mine-camp dressing |
| `defias_crate_cluster` | Bandit crate + barrel cluster — batten crate, open crate w/ cut-out interior + leaning lid, two hoop barrels, blood-red bandana, coin spill | 1 680 | 68.5 | 7× forma PBR `defias_*` (crate/crate_dark/interior/bandana/bandana_dark/iron/gold); `defias_gold` coins → `uni()` | FormaProps → `Vineyard.ts`/`Mine.ts` crate+barrel dressing (Phase 5) | LORE §6 Defias Thug (red bandana, camps vineyards & Garrick's shack); §5 *Milly's Harvest* crates; §7 vineyard dressing |
| `timber_footbridge` | D1 timber arched footbridge, 1 span — 23 planks, twin arch ribs/stringers, knee braces, capped posts, log rails, crib abutments | 2 340 | 64.2 | 5× forma PBR `bridge_*` (timber/timber_light/deck/deck_shade/iron); no emissive → `lam()`, timber/deck→`plank`, iron→`atlasTex` | FormaProps → `River.ts` `buildBridge()` (Phase 5; honour span note §3.5) | LORE §2 geography (east road "crossing a second river bridge toward Eastvale" — D1 river crossing); NOTES_WATER_BRIDGES.md §3 |
| `kobold_candle_helmet` | Kobold candle-helmet camp lamp — hide helmet on a forked camp post, candle stub + wax drips, low-poly emissive flame, ring + spare candles | 492 | 33.3 | 7× forma PBR `kobold_*` (helmet/helmet_dark/post/iron/wax/stone/**flame**); `kobold_flame` emissive `emissive_strength≈2.6` → keep `uni()` | FormaProps → `Mine.ts` camp-lantern posts (Phase 5, 3–4/camp) | LORE §6 Kobold bestiary (Echo Ridge Mine); §2 Echo Ridge Mine geography |

**Batch totals (measured):** 6 assets, **10 400 drawn tris**, **408.1 KB** — every asset
PASS. The `tris_drawn` values were independently cross-checked by `forma load()` import
(face counts F = 2584 / 1168 / 1680 / 492 / 2136 / 2340) and match the harness exactly.

### Visual re-inspection (forma `load()` import → quad + iso 512 PNG, vision-checked)

Renders live in `/tmp/opencode/forma-forge/renders-existing/<name>-{iso,quad}.png`
(forma is Z-up, glTF is Y-up; forma's `load()` re-axes the mesh upright and keeps the
PBR colours). Verdicts against the CATALOG README verdicts:

- **abbey_bell_tower** — PASS. Symmetric octagonal drum + steep terracotta helmet + open
  lantern cupola + needle spire/cross; four oculus dormers flank a wide crossing roof (the
  game hides `crossing`+`dormers` per CATALOG §3.3). Reads as "the abbey tower" at 15 m.
- **battered_chest** — PASS. Barrel-vault lid + 3 hoops + raised bosses + hasp/keyhole +
  rivets; deliberately flat when square-on the side (per its span note), dome from 3/4.
  Cheapest hero prop — reads as "open me".
- **mine_cart** — PASS. Tub + iron belt + flanged wheels on a sprung rail stub, spoil +
  cassiterite, one wheel dropped off the raised rail. Reads "mine cart, gone wrong".
- **defias_crate_cluster** — PASS. Batten crate + open crate w/ dark interior + two hoops
  + the hero blood-red bandana + coin spill. Red mass visible at >20 m.
- **timber_footbridge** — PASS (with the CATALOG §3.5 span note). Clean single timber
  arch, planked deck, rib/stringer/knee-brace grammar, capped posts, crib abutments.
  Reads "the footbridge" at 15 m and 40 m. *Honest note:* forma's **import** re-watertight
  check flags `WT=BAD NM=27` — an artifact of welding coincident plank/post faces into one
  merged mesh, **not** a runtime defect: the shipped `.glb` parses clean in three.js (audit
  PASS) and renders complete/upright. No re-craft needed.
- **kobold_candle_helmet** — PASS. Forked post + hide helmet + candle + emissive yellow
  flame + ground ring/spares. Small prop but the flame reads against dark pine at >18 m.

**Nothing is broken / inside-out / zero-extent.** Full-bbox extents are nonzero and match
CATALOG dims on every asset; no flags raised.

---

## Re-audit log (`tools/forma/audit_props.cjs`)

- **Run A** (this worker, scoped to the existing 6): 6 files, **exit 0**, 0 console/page
  errors — all PASS. Table = the "Existing 6" inventory above.
- **Run B** (re-run a few minutes later; concurrent crafter peers had dropped a new
  asset): 7 files, **exit 0**, 0 errors, all PASS. The harness auto-discovered the new
  drop with no code change:
  - `abbey_pew_row` — tris_drawn **1 132**, unique 1 132, meshes 6, mats 3
    (`abbey_stone`, `abbey_wood`, `abbey_wood_dark`), **53.8 KB** → PASS. Lead: fold into
    the batch-2 table below (numbers are live, awaiting a visual re-inspection pass).
    *[Lead note: that Run B row caught the crafter's mid-iteration file; the shipped
    `abbey_pew_row` audited **992 tris / 47.7 KB** at final — the batch-2 table and the
    18-file closing run are the numbers of record.]*

Re-run any time with `node tools/forma/audit_props.cjs` (exit 1 if any file is
unparseable, over budget, or the page logs an error).

---

## New hero props (forma-forge batch 2)

**Numbers are measured, not claimed** — every row below was read from the shipped `.glb`
bytes in `public/models/` by `tools/forma/audit_props.cjs` (see
[Verification](#verification-final-audit-status) for the exact method). All **12 batch-2
props have landed**; the closing audit pass reports **18 files, ALL PASS, exit 0**
(worst case `mine_lift_frame` at 1 388 drawn tris / 82.9 KB = 35 % / 28 % of the caps;
set totals for all 18: 18 960 drawn tris, 896.5 KB). An independent glTF-JSON reader and
the L4 critic's fresh `--strict` rebuilds (SHA-256 byte-identity) reproduce the same
numbers — no figure below is a crafter claim. `purpose` / `placed-by` / `lore ref` come
from the L2/L3 design specs + the live `src/world/FormaProps.ts` PROP_TABLE (every batch-2
prop is placed by `FormaProps` / `ModelLibrary`, unlike the existing 6 which are still
Phase-5). Re-run `node tools/forma/audit_props.cjs` any time to reproduce the table.

| name | purpose | tris_drawn | file KB | material scheme | placed-by | lore ref |
|---|---|---|---|---|---|---|
| `abbey_pew_row` | joined row of 3 carved-end church benches (nave monks' stalls) | 992 | 47.7 | forma PBR flat (`abbey_stone`,`abbey_wood`,`abbey_wood_dark`); no emissive → wood→`plank`, stone→`atlasTex` | FormaProps (ModelLibrary) → Abbey nave, 3× (nave slab y1.57; minimal/low) | LORE §3 Abbey — cruciform nave, ground-floor great hall + benches |
| `abbey_altar` | stone mensa altar + 2 front steps + candlestand (chancel end of the liturgy axis) | 272 | 17.5 | forma PBR flat (`abbey_stone`,`abbey_cloth`,`abbey_iron`,`abbey_gold`,`abbey_wax`,`abbey_flame`); `abbey_flame` emissive → `uni()`, stone→`atlasTex`, cloth→`plank` | FormaProps → Abbey chancel (nave y1.57; minimal) | LORE §3 Abbey liturgy axis / side-altar chapel (transept) |
| `abbey_candelabra` | floor-standing 5-branch candle stand (nave wall + terrace processional) | 772 | 35.3 | forma PBR flat (`abbey_iron`,`abbey_wax`,`abbey_flame`); `abbey_flame` emissive → `uni()`, iron→`atlasTex` | FormaProps → Abbey nave wall + terrace, 2× (full/low) | LORE §3 Holy Light rig — hall sconces + entrance lamps |
| `northshire_well` | stone-lined bucket well, crossbeam + hanging bucket + shingle roof (farmstead) | 768 | 41.8 | forma PBR flat (`well_stone`,`well_stoneLight`,`well_wood`,`well_woodDark`,`well_roofTile`,`well_roofTileDark`,`well_rope`,`well_water`); no emissive → stone→`atlasTex`, roofTile→`roofTex`, wood/water→`plank` | FormaProps → `farmPlots` (Westbrook farmstead; minimal) | LORE §7 world dressing (wells/haystacks punctuation); Elwynn farmsteads |
| `northshire_haybail` | single round hay bale, 3 twine bands (farm harvest dressing) | 208 | 11.8 | forma PBR flat (`farm_hay`,`farm_twine`); no emissive → hay→`mats.hay`, twine→`plank` | FormaProps → `farmPlots`, 2× (low/full) | LORE §7 world dressing (haystacks / farm punctuation) |
| `northshire_trough` | livestock feed/water trough on two trestle legs (farm yard) | 380 | 20.6 | forma PBR flat (`farm_wood`,`farm_woodDark`,`farm_hay` heap); no emissive → wood→`plank`/`plankDark`, hay→`mats.hay` | FormaProps → `farmPlots` (low) | LORE §7 farmstead dressing |
| `eastvale_log_pile` | stacked sawn logs + axe block (Eastvale road blockade) | 396 | 29.3 | forma PBR flat (`mine_wood`,`mine_bark`,`mine_timber`,`mine_iron`); no emissive → wood→`plank`, iron→`atlasTex`. NOTE: ships under the `mine_*` prefix (built in the mine lane), not `eastvale_*` | FormaProps → `eastBlockade` + `riverBridgeE`, 2× (low/full) | LORE §2 east road closed / Eastvale blockade (felled logs) |
| `mine_lift_frame` | Echo Ridge timber headframe with cage + twin sheaves + gable roof (winding gear) | 1 388 | 82.9 | forma PBR flat (`mine_timber`,`mine_timber_d`,`mine_timber_wx`,`mine_roofTile`,`mine_iron`,`mine_rope`,`mine_dark`); no emissive → timber→`plank`/`plankDark`, roofTile→`roofTex`, iron/rope/dark→`atlasTex` | FormaProps → `mineEntrance` (minimal) | LORE §2 Echo Ridge Mine — tin mine above Northshire |
| `mine_debris` | shuttered adit (planked) + rubble wedge + tipped ore cart (spoil tipple) | 1 078 | 54.5 | forma PBR flat (`mine_rock`,`mine_spoil`,`mine_timber`,`mine_timber_wx`,`mine_ore`,`mine_iron`,`mine_dark`); no emissive → rock/spoil→`atlasTex`, timber→`plank`, ore pale→`plank` light | FormaProps → `mineEntrance` (minimal) | LORE §2 old/shuttered workings + spoil beside the Echo Ridge portal |
| `defias_camp` | vineyard bandit camp: patched tent + barrel + sharpened stake + tattered red banner pole | 442 | 37.0 | forma PBR flat (`defias_canvas`,`defias_canvasLight`,`defias_dark`,`defias_grass`,`defias_iron`,`defias_red`,`defias_wood`,`defias_woodLight`); no emissive → canvas/wood→`plank`/`plankDark`, red→`mats.banner` red uni, grass→`mats.grassT` | FormaProps → `vineyard` + `garrickShack`, 2× (minimal/full) | LORE §2 Garrick Padfoot's shack E of vineyards / Defias camp; §6 Defias Thug; quest "sharpened stake" |
| `waygate_arch` | Northshire→Goldshire road arch: 2 stone piers + lintel + 2 lantern posts + fingerpost (clear opening 4.24×2.90 m, verified from exported mesh) | 728 | 43.3 | forma PBR flat (`gate_stone`,`gate_stoneDark`,`gate_banner`,`gate_gold`,`gate_wood`,`gate_flame`); `gate_flame` emissive → `uni()`, stone→`atlasTex`, wood→`plankDark`, banner→blue uni | FormaProps → `sRoadSouthBridge`→`southGate` road (minimal) | LORE §2 south road to Goldshire via the guarded pass gate (~38/88 map%) |
| `kobold_camp_pack` | kobold camp cluster: 2 slant tents + campfire ring + stolen-candle rack + tipped barred cage | 1 136 | 66.7 | forma PBR flat (`kob_wood`,`kob_canvas_ochre`,`kob_canvas_moss`,`kob_patch`,`kob_char`,`kob_stone`,`kob_wax`,`kob_flame`); `kob_flame` emissive → `uni()`, wood/canvas→`plank`, stone/char→`atlasTex`. NOTE: ships under the `kob_` prefix (not `kobold_*`) — 8 mats, ≤1200 target met | FormaProps → `koboldCampA` + `koboldCampB`, 2× (minimal/low) | LORE §6 Kobold bestiary (mine camps); Director baseline B6 — kobold camp A was empty dressing (P0 fix) |

---

## Verification (final audit status)

**Status at full-set pass (2026-12-05, lead closing run):** `node tools/forma/audit_props.cjs`
(the playwright/GLTFLoader harness) run over the settled `public/models/` set returns
**18 files, ALL PASS, exit 0, 0 console/page errors.** All 12 batch-2 props have landed; the
six rows that were placeholders at the audit lane's closing pass now carry harness-measured
numbers (the lead re-ran
the harness over the fully-landed set and folded the rows in, as planned below). In addition,
the L4 critic lane independently re-rendered every batch-2 asset from its `.forma` source and
SHA-256-verified each shipped `.glb` byte-identical to a fresh `--strict` rebuild
(11/12 graded ship; `kobold_camp_pack` graded 3 — its ordered re-craft of the candle rack +
campfire flame **landed after the grade** (lead-verified iso/front reads at 512 px: ~0.5 m lit
candle cluster, flame mass over the ring), replacing the file with the numbers shown in its
row). The L3B lane also mesh-verified the waygate clearances from the exported geometry: lane
opening 4.24 m wide × 2.90 m high.

* **Authoritative source:** `node tools/forma/audit_props.cjs` — 18 files, all PASS,
  exit 0, 0 page errors. Every `.glb` is within budget (≤ 4000 drawn tris, ≤ 300 KB).
* **Cross-validation:** an independent glTF-JSON reader
  (`/tmp/opencode/forma-forge/audit/read_glb.cjs`, drawn-tri formula `indices.count/3` per node
  instance, `filesize/1024`) reproduced the harness numbers **exactly**, and the
  existing 6 were earlier cross-checked by `forma load()` face counts
  (`2584 / 1168 / 1680 / 492 / 2136 / 2340`). Three independent measurements agree.
* Forma **quad+iso 512** studio renders for the existing 6 are vision-checked at
  `/tmp/opencode/forma-forge/renders-existing/<name>-{iso,quad}.png` (verdicts above); the
  batch-2 per-prop renders ship in `tools/forma/renders/` (committed) plus the critic's own
  36-PNG re-render pass at `/tmp/opencode/forma-forge/critic/`.
* **Rebind caveat (integration, L4-verify N8):** all 18 `.glb` export POSITION+NORMAL only —
  zero `TEXCOORD_0`, zero images (by design: no image textures in this renderer). The
  `→ atlasTex / roofTex` hints in the material-scheme columns therefore describe the *colour
  family* to rebind to; the actual Phase-5 step is a flat-colour `MeshLambertMaterial` swap
  (via the `remap` hook in `ModelLibrary.place`). True atlas/texture rebinding additionally
  requires authoring UVs (forma `unwrap()` / planar projection pass) — deliberately not in
  this batch's scope, and every draw-merge bucket succeeds precisely because the attribute
  sets are uniformly `position+normal`.

## Aggregate (measured in-scene) — L3G census, PRE-FIX vs POST-FIX

**Artifact provenance (SHA policy).** All numbers below come from
`tools/forma/measure/scene_measure.cjs` — a census of the REAL game boot (`entry.ts` is a
byte-identical 22-line copy of `src/main.ts`'s system registration; wiring is the exact
FORMA_PLACEMENT §1 one-liner). Build class: **branch build via the scratch measure bundle —
NOT merged main**. Each JSON self-stamps `meta.shaBuilt`: PRE baseline `c72fb63`
(+ written derivation), POST census `540fd50e` (8b4f5fe/1d0af8c NOT in that build — stamped
derivation inside), R4 grounding re-grade `7721ae5`. The follow-up approach-view pass was
built at `1d0af8c`. Artifacts: `/tmp/opencode/forma-forge/measure/{result_prefix,
result_post,result_r4}.json` + `shots_pre|post|r4/`, `compare_pre_post.{txt,csv}`.
Clock legend lives in the key names (`_wall` host clock, `_frames` renderer frame counter,
`_sim_s` game clock); `game.quality.fps` is deleted from every snapshot — **no fps anywhere**
(host load averages recorded as context only, 50–115 under peers, 24 cpus).

**Census method.** Median of 3 `renderer.info.render.{triangles,calls}` reads spaced 4
rendered frames after a 10-frame settle, 7 poses × 5 tier sections, 1280×720, one headless
Chromium (SwiftShader verified in-run). 19 placements / 12 unique `.glb` resolved COMPLETE
with zero missing assets in every run.

**Δ = what the 19 props ADD to the bare scene, worst pose (b_abbey_plaza), PRE `c72fb63` →
POST `540fd50e` (merge pass):**

| section | PRE Δcalls | POST Δcalls | Σ Δcalls over 7 poses | draw units (meshes) |
|---|---|---|---|---|
| full | **+255** | **+58** (−77 %) | 704 → 177 (−75 %) | 373 → 98 (−74 %) |
| low | **+229** | **+30** (−87 %) | 639 → 99 (−85 %) | 320 → 80 |
| minimal | **+119** | **+18** (−85 %) | 384 → 69 (−82 %) | 186 → 53 |
| bus_minimal (bus event only) | +119 | +23 | 385 → 94 | — |
| governor_minimal (real `setTier`) | +121 | +25 | 338 → 63 (−81 %) | — |

Per-pose POST Δcalls (full tier): a +52 · b +58 · c +15 · d +13 · e +20 · f +6 · g +13 on a
303–332-call bare base. **Triangles as placed are unchanged by the merge: 13 498 tris across
19 instances in both runs** (the 18 960-file-total vs 13 498-placed gap is tier culling —
`minimal` loads fewer instances). The merge moved cost into fewer draw units without deleting
geometry, and the colour-keyed dedupe shifted no palette (per-shot mean luminance ≤ 0.4 %).

**Per-asset merged draw units, measured in-scene:** pew 3 · altar 6 · candelabra 3 · well 8 ·
haybail 2 · trough 3 · logpile 5 · lift_frame 7 · debris 7 · defias 8 · waygate 6 ·
**kobold_camp_pack 89 → 8**.

**Visually lossless (measured):** `compare -fuzz 30% -metric AE` over PRE/POST shots with an
identical camera rig: farmstead **0**, spawn **25**, mine **69** differing pixels of
921 600. The two camp poses (0.64 % / 0.33 %) localise to roaming wolves, campfire flicker
phase and player idle in the diff heatmaps; b/h/i (≈0.1 %) are the pew rows genuinely
moving, f (0.12 %) the arch re-spot.

**Grounding + wall audit, R4 re-grade at `7721ae5`** (analytic OBB 9-point sampler; the
earlier AABB numbers for rotated props were 1.5–2× pessimistic — post-mortem in the harness
README): **5/19 flagged, all consciously accepted** — waygate (12,91) relief 41 cm / buried
39 (re-spot verified, was ≈113+25 at the old spot); pile #1 (107,2) 40/25 → no flag; pile #2
96/68 and kobold B 125/109 kept per the river-bank proof; mine pair 213/415 raw relief sits
on the painted Mine.ts apron and reads correct on shot (d). **Zero wall-band intersections,
zero FLOAT flags at any tier.** The vineyard "yellow rings" in shot (g) are NOT props:
`defias_camp` has zero yellow materials — they are LootSystem's harvest-node rings
(`RingGeometry` in `Wolf.ts`); `props_vs_gameplay.cjs` confirms no dressing prop covers any
pickable node or NPC stand (nearest harvest node 4.4 m clear).

**Waygate silhouette note (closed):** pose f's "reads as a slab" impression is the harness
camera viewing the arch exactly **along its 7 m span axis** — camera→arch horizontal
(0.82,0.52) vs span (0.83,0.55) at the old rotY — an edge-on portal is slab-shaped by
construction. Mesh-triangle occupancy proves the walkable void is |x| < 2.12 along local +Z
(front=+Z contract holds), and the painted road is the raw `ROADS` polyline (no spline), so
`rotY` was snapped to the exact chord bearing **−0.661** at `1d0af8c`. Two true road-approach
poses (built at `1d0af8c`) settle it visually: `measure/shots/custom_1_12_91_after.jpg`
(player on the mainS road at (−2,64), 30 m south) shows the arch reading **as an arch** —
piers, void, banners and torch posts legible, straddling the road at the bridge approach —
and `custom_2_12_91_after.jpg` (road shoulder (−8,74)) agrees. The census-rig impression was
a camera artifact, not a placement or model defect.
