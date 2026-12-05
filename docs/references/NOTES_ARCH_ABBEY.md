# NOTES_ARCH_ABBEY — Northshire Abbey: Build-Ready Architecture Spec

**For:** the Three.js / `ProceduralTextures.ts` artist building Northshire Abbey (player home-block,
spawn hub, level 1–5 quest core) in `wow-northshire-agentic`.
**Author:** Explorer-D (Lore & Visual Reference). **Date:** 2026-12-05.
**Sources:** canon from warcraft.wiki.gg `Northshire Abbey` page (fetched fresh this pass), NPC
location pages in the local cache (`/tmp/opencode/nsr/*.txt`), and 5 real reference images downloaded
to `docs/references/abbey/` (catalogued in §9). All hex values are **pixel-sampled** from those images
via ImageMagick histograms (region histograms, not eyeballed), unless flagged `(est.)`.

> **Canon reframe vs. the old lore doc:** the wiki now states the abbey is explicitly **three named
> sections** — the **Main Hall**, the **Hall of Arms**, and the **Library Wing** — *not* a generic nave.
> Externally the roofline still reads cruciform (see §2), but internally the *centre* is an **octagonal
> rotunda** (the Main Hall / chapter house under the tower), not a long barrel-vaulted nave. Model the
> interior as an **8-sided hall** with radiating room-branches, not a Gothic basilica.

---

## 1. Identity & massing one-liner

Late-Gothic-revival Benedictine-style monastery of the **Brotherhood of Northshire** (Church of the
Holy Light), Stormwind. Pale **warm cream/sandstone ashlar** walls (sun-lit faces read *warm beige*,
NOT cold grey — see palette §7), steep **terracotta pantile roofs**, a tall **octagonal lantern bell
tower** over the crossing crowned by a needle spire, flanked by two steep **gable pavilions**, ringed by
a cobble plaza, horse stables (NE), an overgrown graveyard (E/SE), a vineyard beyond the bridge (E).
Hero silhouette = the tower: it is visible from every point in the valley (compass needle).

---

## 2. Exterior massing (cruciform) + room order on entering

### 2.1 Plan diagram (top-down, north up)

```
                                   NORTH (Echo Ridge road)
        ┌─────────────────────────[ GABLE PAVILION / HALL-OF-ARMS WING ]─────────────────────────┐
        │            steep gable + wheel-rose window; blank arcading; upper+lower lancets         │
        │   (stables + horse pickets + Jorik/Ashley sit just NE of this wing, under the tower)    │
        │                                                                                          │
        │                 ╔═════════════════════════╗   <-- tower rises here, over the crossing    │
   WEST │                 ║   MAIN HALL (octagon)   ║   octagonal rotunda, domed, clerestory       │
  (gate │   Library  ◄──► ║   central knotwork plinth║ ◄──►  Choir /  ║                            │ EAST
  /cobble│  WING          ║   (books), niche busts   ║    Sacristy    ║  apse chevet of            │
  plaza)│  (bookcases,    ║   + blue swag banners    ║   (bell stair) ║  paired lancets            │
        │   stair→2F)     ╚═════════════════════════╝                  ║                            │
        │        │            │            │            │              ║  GRAVEYARD (low kerbed    │
        │        └ rooms branch off the central corridor, alternating LEFT / RIGHT ◄── see §2.3    ║  wall + headstones,
        └─────────────────────────[ ENTRANCE GABLE PAVILION / main doors ]──────────────────────────┘ Drusilla + Dane)
                                   SOUTH  → cobble plaza → wooden gate → Goldshire road
```

*Canon says three sections (Main Hall / Hall of Arms / Library Wing); the drawing maps them onto the
cross: **Main Hall** = central octagon under the tower; **Hall of Arms** = the north gable pavilion;
**Library Wing** = the west arm. The choir/sacristy arm holds the bell-tower stair (Egan's/Neals' route).*

### 2.2 External proportions (by-eye, measured off `abbey_01.jpg` @1785×1079)

| Feature | Ratio to visible wall height | Absolute guess (human 1.9 m → wall ≈ 11 m) |
|---|---|---|
| Ground wall (plinth → eaves corbel table) | 1.0 | ~11 m / 2 storeys |
| Hipped **crossing roof** above eaves | ≈0.55 wall | ~6 m |
| Octagonal **drum** (tower shaft in roof) | ≈0.20 wall | ~2 m |
| **Helmet (ogee) bell-roof** Tier-B | ≈0.35 wall | ~4 m |
| Open **lantern cupola** Tier-A | ≈0.15 wall | ~1.7 m |
| **Needle spire + finial** | ≈0.18 wall | ~2 m |
| **Tower total above eaves** | ≈1.4 wall | **~16 m above eaves ≈ ~24–25 m to spire** |
| Gable pavilion roof pitch | — | ~58° (steep pantile) |
| Crossing hipped pitch | — | ~45° |
| Bell helmet pitch | — | ~68° (near-octagonal steep) |
| Bay spacing (pilaster-to-pilaster) | — | ~3.2 m (≈ every 95 px on facade) |
| Nave/transept length per lore | — | ~40 m; keep whole play-space ≤180 m of abbey steps |

### 2.3 Room order on ENTERING (verbatim quest logic — this is the interior spine)

Entering the south doors you step into a central **entrance vestibule → corridor** with rooms
branching alternately right/left. Ground truth from the wiki NPC pages:

- **Hall of Arms** is reached down the corridor: **2nd room on the RIGHT = Brother Sammuel (paladin);
  3rd room on the RIGHT = Llane Beshere (warrior).** Both NPCs read "…in the hall of arms" → treat the
  hall of arms as one long room/branch subdivided by arches into alcoves down the right side.
- **Bell-tower route** (Brother Neals, *verbatim*): *"go to the entrance to the second room on the
  right when you enter the building; before entering, however, turn left and head up the staircase.
  Continue along the passage until you come to another set of stairs. Ascend and he is in the room at
  the top."* → i.e. **the first stair is in the 2nd-right room's left wall; it climbs to a first-floor
  gallery/passage; a second stair near the tower core climbs to the top chamber.**
- **Library Wing** = ground floor, west arm (Priestess Anetta; Brother Paxton caretaker). Tall oak
  bookcases of red/brown tomes + lectern + stacked books. A staircase there (`library_wing.jpg`) goes
  to the upper gallery → **2nd floor, "up the stairs in the room 2nd on the LEFT" = Khelden Bremen (mage).**
- **Jorik Kerridan (rogue) + Ashley Blank (hunter)** are **out back at the stable (NE)**, not inside.
- **Drusilla La Salle + Dane Winslow (warlocks)** are **in the graveyard to the E/SE of the main doors.**
- **Brother Neals' top room** (bell chamber): the bell, **wine casks**, a **tasting table**, view over
  the whole valley.
- **Wounded Trainees** (bandaged NPCs) line the interior walls for crowd dressing.

---

## 3. Tower tier breakdown (top → bottom) — from `abbey_01.jpg` + `crops/tower.png`

1. **T0 — Needle spire + finial:** slender 8-sided grey stone spike, ~2 m, moulded collar base, sits
   dead-centre on the lantern cap. Silhouette tip.
2. **T1 — Open lantern cupola (bell cage):** short piers/posts leaving **open louvered gaps** (you can
   see *through* it). Topped by a **low flared (bell-cast / ogee) 8-sided pantile cap** with upturned
   eaves. A **black iron cresting railing with finials** crowns the cap edge. Gold/brass corbel ring under
   the cap. (~1.7 m)
3. **T2 — Helmet bell-roof (biggest mass):** very steep (~68°) **octagonal ogee/helmet pantile roof**,
   warm terracotta, sun-lit faces bright, shadow faces deep umber. **Gilt eaves band** (gold trim) at its
   springline where it meets the drum. (~4 m)
4. **T3 — Octagonal drum/lantern base:** pale-grey ashlar **8-sided shaft** with **recessed round-arch
   blind panels** at corners and a pair of flat pilasters per face. Mostly hidden inside the roof below
   it. (~2 m)
5. **T4 — Hipped crossing roof + crenellated corbel table:** the tower steps out onto a **broad 4-sided
   hipped pantile roof** (this is the roof over the octagonal Main Hall). Its eaves carry a repeating
   **corbel table / machicolated parapet** — a sawtooth row of projecting pale stone blocks over a string
   course (`#899496` lit, dark `#4E565C` gaps). **Black iron cresting runs the ridges** above it.
6. **T5 — Pedimented dormers** break the crossing roof (2–4 of them): each is a small **scrolled /
   voluted-gable dormer** with a steep pantile roof, containing (top→bottom) a **round oculus window with
   YELLOW diamond-lattice glass** in the gable head, over a **rectangular multi-pane window with the same
   yellow lozenge glass**, all in a carved pale-stone surround. (~1.2 m each)

---

## 4. Windows, buttresses, doors, roofline detail

### 4.1 Window TYPES (3 families — make each a reusable asset)

- **W-A · Great traceried gable window** (the two pavilion ends, `crops/gable_rose.png`): a tall
  **rectangular 3-light window** — three slender **lancet lights** side-by-side under a shared head with a
  row of small **quatrefoil / round piercings**; carved pale **archivolt** + a **raking crocket/label
  mould** running up both sides to the gable apex. Glass = mostly **pale grey/white quarries with thin
  vertical strips of cyan-blue + gold** (NOT solid stained). Sits on a projecting **stone sill/plinth**.
  In the triangular **gable head above** sits **W-C** (the wheel rose).
- **W-B · Stained lancet** (recessed clerestory + east chevet, `crops/lancet.png` + interior §6):
  single **pointed (equilateral-arch) window**, **crocketed/cusped label mould** surround; head has a small
  **quatrefoil**; glass = saturated **cobalt/azure field laid in a diagonal diamond lead lattice**, a big
  **gold FLEUR-DE-LIS centred low**, a small **gold quatrefoil in the tracery head**, **gold border** down
  both jambs. (The *interior* version of W-B is paler — see §6/§7.)
- **W-C · Wheel rose** (gable heads, `abbey_01`): a monochrome **carved stone WHEEL window** — central
  round **hub/medallion** ringed by **~12 slender radial spokes/petals** reaching an **outer ring**
  (sunburst / cartwheel, daisy-like), set within a circle with **foliage spandrels** to the pediment.
  ~2.5 m dia, stone relief (carved, un-coloured).
- **W-D · Oculus dormer window** (tower, §3 T5): round yellow diamond-lattice window in a shaped gable.
- **W-E · Blank pointed arcading:** the wall panels between real windows are filled with **pairs of
  recessed blind pointed arches** separated by flat pilasters (round-headed twin arcade, ~0.5 m deep
  recess, darker stone). Repeat every bay.

### 4.2 Buttresses / quoins
Squat **offset angle buttresses** at every pavilion corner and along the long walls every 2 bays (2
set-offs each, sloping caps, pale ashlar with a **recessed panel** per tier — visible as the smooth
corner piers in `crops/pantile.png`). **Long-and-short quoins** of larger dressed blocks at all building
corners. The pavilion ends themselves act as buttress-towers flanking the tower.

### 4.3 Roofline kit
- **Pantile field:** clay **S-pantiles** — alternating convex rolls + shallow channels running
  eaves→ridge; eaves edge = a **row of rounded half-barrel tile ends** (clay dentil); warm timber/terracotta
  **fascia/soffit** board under the tiles.
- **Iron cresting** (black filigree railing) along every main ridge and the lantern cap.
- **Corbel-table parapet** under the tower eaves (§3 T4).
- **Gilt eaves bands** at the tower springlines.

### 4.4 Door / portal
- Main doors (**south**, onto the cobble plaza): **double timber doors in a chamfered pointed (4-centred)
  arch** with stone **voussoir surround + hood mould**; heavy **iron strap hinges + ring pull**; steps up
  (2–3 courses). Flanked by stone lamp/planter urns.
- Interior doorways (from `library_wing.jpg`): **recessed chamfered pointed-arch** openings, plain stone
  architrave, no archivolts — cheaper side-room doors.

### 4.5 Stair geometry (`library_wing.jpg`)
Straight single **flight of stone/composite stairs** (~14–16 treads, ~0.17 m rise × 0.28 m going), **solid
sloped stone cheek wall** with a moulded handrail-cap, each **riser carved with a Celtic-knot interlace
band** (dark carved face), landing → **first-floor gallery** with an **octagonal blind-panel parapet**, then
a second short flight up the tower core to the bell chamber. The gallery parapet reads as a band of
recessed **octagons**.

---

## 5. Courtyard / plaza props

- **Cobblestone plaza** (large irregular warm-grey flagstones, mortar lines — §8 pattern **CB-1**).
- **Wooden post-and-rail gate** (NO big wall — the valley ridges are the wall); lamp/planter **urns**.
- **Vendor wagons** (canvas-topped, oak) with barrels/crates along the W plaza: **Brother Danil**
  (general goods), **Dermot Johns** (cloth/leather), **Godric Rothgar** (armor/shield), **Janos
  Hammerknuckle** (weaponsmith).
- **Blue canvas awning-tents** over stalls; a few **blue Stormwind tabards/banners** (§8 banner rule).
- **Eagan Peltskinner** on the **N side** with a **pelt rack** ("around the side of the abbey, to the left").
- **Milly Osworth** wagon + **horse pickets/stables (NE)** (Ashley/Jorik, pets Adele/Wilson/Yelper).
- **Stormwind Infantry / Northshire grunts** patrol the gate + steps.

### 5.1 Graveyard layout (`abbey_graveyard.jpg`, E/SE of main doors)
Roughly **rectangular plot** bounded by a **LOW (~0.6 m) kerbed stone curb-wall** — short grey stone
posts with **pyramid/ball finials** linked by carved rail-blocks, with **terminal posts at the corners**
(L-return visible). Inside: **~10–12 grave markers** scattered informally over **overgrown long grass +
rusty wildflowers + bare earth patches**, a mix of: rounded-top upright headstones, 1–2 **cross-relief
slabs**, a couple of **scrolled/baroque heads**, and 2 low **chest/table tombs**. **Two big oaks** flank
and shade it. A **timber shed / well-house** (warm-lit) sits at the SE corner. **Drusilla + Dane Winslow**
stand by the abbey wall. Two warlocks here = the "spooky" corner.

### 5.2 Stables / horse pickets (`abbey_stables.jpg`, NE under the tower)
**Rude post-built timber barn** on **split-timber posts set on grey stone footing-blocks**; a **steep
pantile-roofed timber upper storey with a shuttered hayloft** + a **weathered-board shed canopy** on log
props in front. Under it: **hay, troughs, barrels, a wagon-wheel, a small forge/brazier glow.** The grey
**abbey tower base** (ashlar + corbel table + blank arcading) rises directly behind/above it among oaks.

---

## 6. Interior (Main Hall / rotunda) — from `hall_of_arms.jpg`, `library_wing.jpg`, abbey_main_hall.jpg

- **Plan = OCTAGON**, 8 flat wall facets, radius ≈ 9 m, wall height to springline ≈ 11 m.
- **Bays / order:** the 8 facets **alternate**: **window facet** (tall stained lancet W-B) ↔ **niche facet**
  (tall recessed **blind pointed arch** housing a **stone bust on a pedestal**, draped with a **blue swagged
  banner** on a rod with **gold ball finials**). Engaged **paneled stone pilasters/columns** divide every
  facet. (Confirmed across the two interior photos: one shows window+trophy facets, the other the
  blue-banner niche facets.)
- **Vertical zoning of each facet (bottom→top):** grey **stone dado/bench-course** → **limewash plaster**
  (warm cream) with faint **gold vine-scrollwork** carrying the window/niche → a **stone cornice** →
  **upper clerestory frieze of recessed OCTAGONAL panels** (the signature blind-octagon band) → **ribbed
  octagonal / coved cloister vault** rising to a ring oculus (suggest a low dome on the octagonal drum).
- **Upper gallery band** (between cornice and clerestory frieze): mounted **crossed-sword-and-shield weapon
  trophies** (silver crossed swords over a **gold-lion kite shield**) — this is the *Hall of Arms* dressing —
  alternating with a **hanging candelabra chandelier**.
- **Centre:** a raised **octagonal stone plinth/lectern-table (~1 m high, ~6 m across)**, its vertical faces
  carved with a **Celtic-knot interlace band**, standing on a **circular floor medallion** = **radial
  compass/star mosaic inlay** (grey + taupe radiating rings & spokes). **Stacked tomes** on the plinth.
- **Sconces / light:** free-standing **brass pricket candelabra** (4–5 candles) by the windows, **hanging
  chandeliers** above; warm pools of candlelight vs. cool blue window light. (Add wall sconces for fill.)
- **Furniture inventory by room (canon + set dressing):**
  - **Main Hall / rotunda:** central knotwork plinth + tomes; niche busts + 3–5 blue swag banners; weapon
    trophies; candelabra; Wounded Trainees along walls; two arched doorways (left→library, right→stair corridor).
  - **Library Wing:** floor-to-ceiling **oak bookcases** of **red/brown leather tomes**, a **lectern**,
    **stacked books** on the stair-foot case, the **knot-riser staircase** to the gallery, a stained window +
    candelabra, a pointed-arch corridor doorway; **diamond-inset flagstone** floor (§8 CB-2).
  - **Hall of Arms:** the rotunda + weapon-trophy facets + **weapon racks, sword-and-shield wall racks,
    a training post, spears/halberds in a rack**; Sammuel (2nd-right alcove) & Llane (3rd-right alcove).
  - **Bell chamber (Neals, top of tower):** the **bell** + wheel, **wine casks/crates**, a **tasting table
    + mug**, arrow-slits looking over the valley.
  - **Crypt / cellar (optional, WC1 lore):** low stone cellar with **cages/ropes** (kobold/brigand prisoners,
    the abbey's "underground side tunnels used as prisons" per *Warcraft: Orcs & Humans* Notes).

---

## 7. SAMPLED PALETTE (ImageMagick region histograms of the downloaded refs)

| Material | Sun-lit | Mid | Shadow / mortar | Notes |
|---|---|---|---|---|
| **Wall ashlar** | `#F6DC9D` / `#FEFDE3` | `#C99D69` / `#BB976A` | mortar `#594736`; cool shadow `#899496` | Warm cream sandstone in sun, cool grey in shade. |
| **Dressed trim / quoins** | `#E4D9C0` | `#C6C3BB` | groove `#3A3A34` | Smoother pale stone. |
| **Roof pantile** | `#C0532C` / `#B04729` | `#A74C2F` | channel/shadow `#593D2F` / `#8A3620` | Bright clay; `#B3341E` tower roof. |
| **Gilt eaves band** | `#C9AE91` / `#C0856E` | `#B08A4E` | — | Brass/gold trim on tower. |
| **Iron cresting** | `#2A2A2A` | `#19100D` | `#0F1315` | Near-black filigree. |
| **Stained glass (exterior lancet)** | cyan `#49A8BE` / `#4394A8` | cobalt `#2E86C8` / `#1E5A9C` | lead `#121619` | Fleur `#E3B41E`, border `#D4A72C`. |
| **Stained glass (interior, lit)** | cyan `#47CAD2` / pale `#BCF7D4` | teal `#297986` | lead `#100C0C` | Fleur/border gold `#D8C225`/`#D4A72C`. |
| **Dormer oculus glass** | chartreuse `#C8C820` (est.) | olive `#8E9A1E` (est.) | — | Yellow lattice. |
| **Interior plaster** | `#C9B58C` | `#B0A07A` | cool `#9CA0A6` | Limewash; gold vine `#8B6A2E`. |
| **Interior oak timber** | `#6B4A2A` (est.) | `#4A3118` (est.) | `#22160A` | Bookcases / barn. |
| **Brass (candelabra)** | `#B08A4E` | `#8A6A2E` | `#3A2E10` | |
| **Floor flagstone** | `#8B8C88` | `#6E7176` | joints `#2A2E32` | Cool grey; taupe inlay `#9A8E78`. |
| **Stormwind banner** | royal blue `#2440B0` | `#1A2E86` | deep `#12246E` / fold near-black `#010442` | Swagged cloth, gold finials `#C8A24E`. |
| **Sky** | zenith `#305195` | `#476BAE` | horizon `#6990CF` → cloud `#D3D1C5` | Classic WoW blue gradient. |
| **Grass / foliage** | lit `#73863E` / `#4C5310` | olive | dark `#29320A` | Topiary cypress + oaks. |

> Old lore doc's "grey limestone `#BCC2C8`" is **wrong for sun-lit faces** — sample the warm cream set
> above for lit stone; keep `#8E959F`/`#899496` only for north-facing/shaded stone.

---

## 8. Pattern specs (cobble, banners, crest)

- **CB-1 Cobble plaza:** large **irregular quadrilateral flagstones** (~0.8–1.2 m), warm-grey `#8B8C88`
  bodies, **3–5 px dark joints `#2A2E32`**, subtle per-stone value jitter ±8%, occasional lighter worn
  stone `#9CA0A6`. Not round cobble — big slabs.
- **CB-2 Interior floor:** square flagstones (~0.9 m) laid on the diagonal with a **lighter diamond inset**
  at each crossing (`#9A8E78` on `#6E7176`), forming an all-over lozenge lattice; add the circular
  **radial compass-rose inlay** only in the central dais.
- **Banners / count / placement:** **~3–5 blue swag banners** hung across the **niche facets** of the
  rotunda (one per niche facet); each = a **rod with 2 gold ball-finials**, cloth **swagged down in a catenary
  swag** with **two straight side-tabs** + a longer centre panel, deep royal blue `#1A2E86`/`#12246E`. Outside:
  a few **Stormwind tabards/pennants** over the gate + tents.
- **Stormwind crest (fake procedurally):** **gold rampant lion** on **blue**. For canvas: fill a
  **kite/oval shield `#1A2E86`**, then paint a **stylised lion** as **gold `#D4A72C`** — cheapest legible
  fake = a symmetric lion-silhouette built from a few bezier blobs (rampant fore-leg up, mane = radiating
  gold strokes, tail S-curve); at small size a **gold lion-head / 4-petal lion-herald mark** centred on blue
  reads fine. On the weapon trophies it's a **gold lion on a blue kite shield** behind crossed silver swords.

---

## 9. REFERENCE IMAGE CATALOGUE (`docs/references/abbey/`)

| File (≤300 KB) | Source (fetched & verified `file`+LOOK) | What to steal |
|---|---|---|
| `hall_of_arms.jpg` (1280×720) | warcraft.wiki.gg `File:Hall_of_Arms_(Northshire).jpg` | **Brightest interior ref.** Octagonal rotunda; the 3 families of windows lit; crossed-sword+lion-shield weapon trophies; central octagonal **knotwork plinth** + radial floor medallion; brass pricket candelabra; niche/bust facets. |
| `library_wing.jpg` (1280×720) | warcraft.wiki.gg `File:Library_Wing_(Northshire).jpg` | **Stair geometry** (knot-carved risers → gallery); floor-to-ceiling oak bookcases of red/brown tomes; chamfered pointed-arch doorway; diamond-inset flagstone floor. |
| `abbey_graveyard.jpg` (1280×767) | warcraft.wiki.gg `File:Northshire_Abbey_graveyard.jpg` | Graveyard **layout**: low kerbed curb-wall + finial posts, ~10 mixed headstones + 2 chest tombs, overgrowth, flanking oaks, timber shed, east chevet paired lancets. |
| `abbey_stables.jpg` (1069×718) | warcraft.wiki.gg `File:Northshire_Abbey_stables.jpg` | Stable: post-built barn, pantile hayloft roof, stone footings, troughs/barrels/hay/wheel, tower base rising behind. |
| `rose_window_reference.jpg` (630×820) | Wikimedia Commons *North rose window of Notre-Dame de Paris, Aug 2010* (real photo) | **Real wheel-rose petal geometry** to abstract: central hub → ring of ~12 radiating **vesica petals** → ring of round medallions → outer ring of trefoil/quatrefoil quarries → 4 quatrefoil corner medallions + lancet band below. |

*(Deliberately excluded: `Main_Hall.jpg` (a duplicate of the existing `abbey_main_hall.jpg` rotunda view)
and `Northshire_Abbey.jpg`/`Northshireabbey.jpg` (duplicates of existing `abbey_01.jpg` / `abbey_valley_aerial.jpg`).)*

---

## 10. PAINTER SPEC LIST — one paragraph per `ProceduralTextures.ts` texture

**T1 · Rose window (gable wheel — `makeRoseWindow(canvas)`).** Paint a square canvas, black/void bg with a
circular window. Draw the **12-fold wheel**: a small central **hub disc** (`#EFEFEA` stone, dark ring
`#3A3A34`), then **12 slender vesica/petal spokes** radiating to an **outer ring** (a plain torus band), then
an **outer ring of 24 small round/lobed quarries**; spandrels outside the circle = carved foliage `#C6C3BB`.
For the *Northshire* version keep it **monochrome carved stone** (greys `#D8D5CC`/`#B8B5AD`, groove
`#3A3A34`) — it's a relief, not coloured glass; only the *interior/dormer* roses get glass. If a coloured
variant is wanted, fill quarries in the **Stormwind** set only (cobalt `#2E86C8`, azure `#49A8BE`, gold
`#D4A72C`, cream `#FEFDE3`) with **dark leading `#121619`** — do **NOT** copy the real Notre-Dame
rainbow (`#1C1A54` cobalt, `#552121` ruby, greens) into the game; sample it only for petal **geometry**.

**T2 · Stained lancet (exterior, `makeStainedLancet(canvas)`).** A tall pointed-arch panel. Field =
**cobalt/azure** base `#2E86C8` overlaid with a **diagonal diamond lead lattice** (thin lines `#121619`,
cells tinted alternately `#49A8BE`/`#1E5A9C`). Centred low: a big **gold fleur-de-lis `#E3B41E`** (3-petal
lily with a banded stem); a **small gold quatrefoil** in the tracery head; a **gold border `#D4A72C`**
running both jambs; carved pale **archivolt** edge `#D8D5CC`. Keep edges crisp (stylised, no noise).

**T3 · Stained lancet (interior, lit, `makeStainedWindowLit(canvas)`).** Same arch but **backlit**: field =
pale **cyan `#47CAD2`** + **teal `#297986`** + **cream `#BCF7D4`** in an **abstract geometric/lozenge**
patchwork (irregular polygonal quarries, no figures), thick **yellow-gold block border `#D8C225`**, centred
**gold fleur `#D8C225`** low. Make it **emissive/additive** so it glows against the cool interior.

**T4 · Warm sandstone ashlar (`makeAbbeyStone(canvas)`).** Coursed **irregular rubble** of rounded-edge
blocks. Sun-lit ramp `#F6DC9D`→`#C99D69`, per-block jitter, **dark mortar joints `#594736`**, occasional
darker inset stone; a few **cool-grey** blocks `#8E959F` for weathering. Larger dressed **quoins/buttress**
blocks on a separate smoother sheet (`#E4D9C0`, fine groove `#3A3A34`).

**T5 · Clay pantile roof (`makePantileRoof(canvas)`).** Vertical **S-pantile runs**: repeating **convex
rolls + shallow channels**, lit warm `#C0532C` on roll crests shading to `#593D2F`/`#8A3620` in channels;
**eaves row of rounded half-barrel tile-ends**; a plain **terracotta fascia band**; ridge capping. Bake the
**corbel-table parapet** (sawtooth pale `#899496` over `#4E565C` gaps) as a trim tile.

**T6 · Iron cresting (`makeIronCresting(canvas, alpha)`).** **Near-black `#19100D`** wrought-iron
filigree railing on **transparent** bg: repeating fleur-de-lis/curl units with **spike finials**, thin
1–2 px struts; use as an alpha-cutoff strip along ridge tops and the lantern cap.

**T7 · Carved stone trim (`makeCarvedTrim(canvas)`).** The crocket/label mould + archivolt ornament:
a repeating **bead-and-dart / rope** or **crocket-leaf** motif in pale stone `#D8D5CC` with deep groove
`#3A3A34`; also supply a **Celtic-knot interlace** band tile (`#8E8A80` on `#4A4540`) for the plinth faces
and stair risers.

**T8 · Wood door w/ iron hinges (`makeWoodDoor(canvas)`).** Vertical **oak plank** field `#6B4A2A`→
`#22160A` (visible grain, plank seams), **diagonal brace**, heavy **black iron strap hinges** + **ring
pull** `#2A2A2A`; top edge follows the pointed arch (mask to the chamfered 4-centred arch profile §4.4).

**T9 · Flagstone floor (`makeFlagstone(canvas)` + `makeCompassRose(canvas)`).** CB-1 warm-grey irregular
slabs (`#8B8C88`, joints `#2A2E32`) for the plaza; a diagonal **diamond-inset** variant (`#9A8E78` on
`#6E7176`) for interiors; and a **radial compass/star mosaic medallion** (concentric rings + spokes, grey
`#6E7176` + taupe `#9A8E78`) for the central dais.

**T10 · Stormwind banner + crest (`makeBanner(canvas)` / `makeLionCrest(canvas)`).** Swagged royal-blue
cloth gradient `#2440B0`→`#12246E` with fold highlights, **gold ball-finial rod `#C8A24E`**; overlay the
**gold rampant-lion crest `#D4A72C` on blue** (§8) centred; supply a matching **blue kite-shield with gold
lion + crossed silver swords** decal for the Hall-of-Arms weapon trophies.

**T11 · Limewash plaster w/ gold scroll (`makePlaster(canvas)`).** Warm cream `#C9B58C`→`#9CA0A6` mottle
(no strong stone pattern), faint **gold vine-scrollwork `#8B6A2E`** filigree in the upper wall; on a
**stone dado course** `#8B8C88` at the base. Use for rotunda/library wall facets.

**T12 · Oak bookcase fill (`makeBookcase(canvas)`).** Dark-oak case `#4A3118` with rows of **tome spines**
in muted **reds/browns/tans** (`#6E2A20`/`#5A3A22`/`#9A7A4A`/`#3A3A44`), random heights, gilt banding hints
`#B08A4E`; some leaning/stacked books. Tile vertically for floor-to-ceiling library walls.

---

### Quick build checklist for the artist
- [ ] Massing: octagonal Main Hall core + 3 cruciform arms (Hall of Arms N, Library W, Choir/E), tower over centre.
- [ ] Tower = 5 tiers T0–T4 + dormers T5 (oculus windows), cresting on all ridges.
- [ ] 2 gable pavilions each with W-A 3-light window + W-C wheel rose in tympanum.
- [ ] Facade bay = blank arcading W-E + alternating stained lancets W-B; ~3.2 m spacing.
- [ ] Interior = octagon, alternating window/niche facets, blue swag banners, weapon trophies, central knotwork plinth + compass-rose floor, candelabra.
- [ ] Room order on entry = right-alcove corridor (Sammuel 2nd, Llane 3rd = Hall of Arms), left stairs up (gallery → Khelden 2F), library wing W, bell stair→Neals top.
- [ ] Plaza cobble + vendor wagons + wooden gate + banners; stables NE (barn), graveyard E/SE (kerbed wall, headstones, oaks).
- [ ] Sample §7; lit stone is WARM cream, roof is bright terracotta `#B04729`, glass glows cyan+gold fleur.
