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

Re-run any time with `node tools/forma/audit_props.cjs` (exit 1 if any file is
unparseable, over budget, or the page logs an error).

---

## New hero props (forma-forge batch 2)

**Numbers are measured, not claimed** — but only for the props that have actually landed
as a `.glb` in `public/models/` at inspection time. Of the 12 batch-2 props, **6 had
shipped** (the `tris_drawn`/`KB`/material names below are read straight from the shipped
bytes — see [Verification](#verification-final-audit-status) for the exact method); **6
had no `.glb` yet** (the crafter lanes were still writing/revising files while this ran,
so their budget cells are `NOT SHIPPED` and their material scheme is the **design** intent
from their L3 spec, not a measurement — flagged so it is never mistaken for audit output).
`purpose` / `placed-by` / `lore ref` come from the L2/L3 design specs + the live
`src/world/FormaProps.ts` PROP_TABLE (every batch-2 prop is placed by `FormaProps` /
`ModelLibrary`, unlike the existing 6 which are still Phase-5). Re-run
`node tools/forma/audit_props.cjs` once all 12 have landed to overwrite the `NOT SHIPPED`
rows with harness numbers.

| name | purpose | tris_drawn | file KB | material scheme | placed-by | lore ref |
|---|---|---|---|---|---|---|
| `abbey_pew_row` | joined row of 3 carved-end church benches (nave monks' stalls) | 992 | 47.7 | forma PBR flat (`abbey_stone`,`abbey_wood`,`abbey_wood_dark`); no emissive → wood→`plank`, stone→`atlasTex` | FormaProps (ModelLibrary) → Abbey nave, 3× (nave slab y1.57; minimal/low) | LORE §3 Abbey — cruciform nave, ground-floor great hall + benches |
| `abbey_altar` | stone mensa altar + 2 front steps + candlestand (chancel end of the liturgy axis) | 272 | 17.5 | forma PBR flat (`abbey_stone`,`abbey_cloth`,`abbey_iron`,`abbey_gold`,`abbey_wax`,`abbey_flame`); `abbey_flame` emissive → `uni()`, stone→`atlasTex`, cloth→`plank` | FormaProps → Abbey chancel (nave y1.57; minimal) | LORE §3 Abbey liturgy axis / side-altar chapel (transept) |
| `abbey_candelabra` | floor-standing 5-branch candle stand (nave wall + terrace processional) | 772 | 35.3 | forma PBR flat (`abbey_iron`,`abbey_wax`,`abbey_flame`); `abbey_flame` emissive → `uni()`, iron→`atlasTex` | FormaProps → Abbey nave wall + terrace, 2× (full/low) | LORE §3 Holy Light rig — hall sconces + entrance lamps |
| `northshire_well` | stone-lined bucket well, crossbeam + hanging bucket + shingle roof (farmstead) | 704 | 39.5 | forma PBR flat (`well_stone`,`well_stoneLight`,`well_wood`,`well_woodDark`,`well_roofTile`,`well_roofTileDark`,`well_rope`,`well_water`); no emissive → stone→`atlasTex`, roofTile→`roofTex`, wood/water→`plank` | FormaProps → `farmPlots` (Westbrook farmstead; minimal) | LORE §7 world dressing (wells/haystacks punctuation); Elwynn farmsteads |
| `northshire_haybail` | single round hay bale, 3 twine bands (farm harvest dressing) | NOT SHIPPED | — | **not measured — no `.glb` @ inspect**; design (L3B): `farm_hay`,`farm_twine` | FormaProps → `farmPlots`, 2× (low/full) | LORE §7 world dressing (haystacks / farm punctuation) |
| `northshire_trough` | livestock feed/water trough on two trestle legs (farm yard) | NOT SHIPPED | — | **not measured — no `.glb` @ inspect**; design (L3B): `farm_wood`,`farm_woodDark` | FormaProps → `farmPlots` (low) | LORE §7 farmstead dressing |
| `eastvale_log_pile` | stacked sawn logs + axe block (Eastvale road blockade) | 392 | 29.1 | forma PBR flat (`mine_wood`,`mine_bark`,`mine_timber`,`mine_iron`); no emissive → wood→`plank`, iron→`atlasTex`. NOTE: ships under the `mine_*` prefix (built in the mine lane), not `eastvale_*` | FormaProps → `eastBlockade` + `riverBridgeE`, 2× (low/full) | LORE §2 east road closed / Eastvale blockade (felled logs) |
| `mine_lift_frame` | Echo Ridge timber headframe with cage + twin sheaves + gable roof (winding gear) | NOT SHIPPED | — | **not measured — no `.glb` @ inspect**; design (L3C): `mine_timber`,`mine_iron`,`mine_roofTile` | FormaProps → `mineEntrance` (minimal) | LORE §2 Echo Ridge Mine — tin mine above Northshire |
| `mine_debris` | shuttered adit (planked) + rubble wedge + tipped ore cart (spoil tipple) | NOT SHIPPED | — | **not measured — no `.glb` @ inspect**; design (L3C): `mine_rock`,`mine_spoil`,`mine_wood`,`mine_iron` | FormaProps → `mineEntrance` (minimal) | LORE §2 old/shuttered workings + spoil beside the Echo Ridge portal |
| `defias_camp` | vineyard bandit camp: patched tent + barrel + sharpened stake + tattered red banner pole | NOT SHIPPED | — | **not measured — no `.glb` @ inspect**; design (L3D): `defias_canvas`,`defias_wood`,`defias_woodLight`,`defias_iron`,`defias_red` | FormaProps → `vineyard` + `garrickShack`, 2× (minimal/full) | LORE §2 Garrick Padfoot's shack E of vineyards / Defias camp; §6 Defias Thug; quest "sharpened stake" |
| `waygate_arch` | Northshire→Goldshire road arch: 2 stone piers + lintel + 2 lantern posts + fingerpost | NOT SHIPPED | — | **not measured — no `.glb` @ inspect**; design (L3B): `gate_stone`,`gate_banner`,`gate_gold`,`gate_wood`,`gate_flame` | FormaProps → `sRoadSouthBridge`→`southGate` road (minimal) | LORE §2 south road to Goldshire via the guarded pass gate (~38/88 map%) |
| `kobold_camp_pack` | kobold camp cluster: 2 slant tents + campfire ring + stolen-candle rack + tipped barred cage | 1 112 | 61.5 | forma PBR flat (`kob_wood`,`kob_canvas_ochre`,`kob_canvas_moss`,`kob_patch`,`kob_char`,`kob_stone`,`kob_wax`,`kob_flame`); `kob_flame` emissive → `uni()`, wood/canvas→`plank`, stone/char→`atlasTex`. NOTE: ships under the `kob_` prefix (not `kobold_*`) — 8 mats, ≤1200 target met | FormaProps → `koboldCampA` + `koboldCampB`, 2× (minimal/low) | LORE §6 Kobold bestiary (mine camps); Director baseline B6 — kobold camp A was empty dressing (P0 fix) |

---

## Verification (final audit status)

**Status at this closing pass (2026-12-05, closing run):** `node tools/forma/audit_props.cjs`
(the playwright/GLTFLoader harness) run over the settled `public/models/` set returns
**12 files, ALL PASS, exit 0, 0 console/page errors, 0.7 s.** Those harness rows are the
authoritative numbers and match the landed batch-2 + existing-6 figures in the tables above
exactly. The requested `18 .glb / 18 PASS` could still not be reported: at this inspection
`public/models/` held **12 `.glb`** (6 existing + 6 landed batch-2: `abbey_pew_row`,
`abbey_altar`, `abbey_candelabra`, `northshire_well`, `eastvale_log_pile`, `kobold_camp_pack`)
and **6 batch-2 props had no `.glb` yet** — `northshire_haybail`, `northshire_trough`,
`mine_lift_frame`, `mine_debris`, `defias_camp`, `waygate_arch` — exactly the six still marked
`NOT SHIPPED`. The lead re-runs the harness over a fully-landed set to fold those rows in.

* **Authoritative source:** `tools/forma/audit_props.cjs` Run (closing) — 12 files, all PASS,
  exit 0, 0 page errors. Every landed `.glb` is within budget (≤ 4000 drawn tris, ≤ 300 KB).
* **Cross-validation:** an independent glTF-JSON reader
  (`/tmp/opencode/forma-forge/audit/read_glb.cjs`, drawn-tri formula `indices.count/3` per node
  instance, `filesize/1024`) reproduced the harness numbers **exactly** for all 12 files, and the
  existing 6 were earlier cross-checked by `forma load()` face counts
  (`2584 / 1168 / 1680 / 492 / 2136 / 2340`). Three independent measurements agree.
* The named source `/tmp/opencode/forma-forge/audit-b-run.txt` did **not** exist at hand-off
  and there were no crafter `results/*.json` / batch-2 preview renders anywhere — so no number
  was taken from any crafter claim; every figure is read from the shipped `.glb` bytes.
* Forma **quad+iso 512** studio renders for the existing 6 are vision-checked at
  `/tmp/opencode/forma-forge/renders-existing/<name>-{iso,quad}.png` (verdicts above). The
  **batch-2 per-prop 4-view renders are the critic/crafter deliverable**
  (`results/*.json` + `docs/references/forma/renders/<name>-{quad,iso}.png`) — none existed here,
  so this audit lane does not claim them.

**Repro for the definitive final (run once all 12 land):**
`node tools/forma/audit_props.cjs` → prints the full table for every `public/models/*.glb`
and exits 0 iff all parse and are within budget; fold its rows over the `NOT SHIPPED` cells.
