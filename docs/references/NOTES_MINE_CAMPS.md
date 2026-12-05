# NOTES — Echo Ridge Mine / Kobold Camps / Northshire Vineyards / Garrick's Shack
Set-dressing spec for `world/Mine.ts` + `world/Vineyard.ts`.
Research pass by Explorer-G, 2026-12-05. Sources: warcraft.wiki.gg MediaWiki API (pages pulled as raw wikitext: Echo Ridge Mine, Kobold, Northshire Vineyards, Garrick Padfoot, Defias Brotherhood, Kobold Vermin/Worker/Laborer/Miner/Tunneler, Kobold Camp Cleanup, Investigate Echo Ridge, Skirmish at Echo Ridge, Brotherhood of Thieves, Bounty on Garrick Padfoot, Grape Manifest) + pixel probes (ImageMagick) on the reference photos. All hexes below are **measured from the listed photos** unless marked *(derived)*.

Layout constants referenced: `src/data/layout.ts` → `mineEntrance v(8,-95)`, `mineInterior v(8,-125)`, `koboldCampA v(-14,-72)`, `koboldCampB v(30,-78)`, `vineyard v(78,52)`, `garrickShack v(112,60)`, `vineyardCrates v(78,52)`, `riverBridgeE v(40,-6)`, `OBJECTIVE_POINTS.defias v(70,46)`, road splines `mineN` / `vineyard`, `RIVER_PATH` (runs x≈30–50), `ROUTES.eastBlockade v(118,-6)`.
Axis convention in-world: **+z = south, −z = north, +x = east.**

---

## 0. New reference images — `docs/references/mine/` (5 files, all ≤ 250 KB, validated JPEG)

| File | Size / dims | Source URL | Visual takeaways |
|---|---|---|---|
| `fargodeep_mine_interior.jpg` | 170 KB, 860×753 (q82 thumb of 1206×1056) | https://warcraft.wiki.gg/images/thumb/Fargodeep_Mine.jpg/860px-Fargodeep_Mine.jpg?6a1e4d (File:Fargodeep_Mine.jpg) | THE mine-compound vocabulary sheet: timber long-house embedded in hillside, **maroon shingle gambrel roof** (#482B2E sun / #322022 shade), stilt/cribbing porch, pale-grey **spoil tailings apron** with rails running down it, **dark slate-blue exposed rock band** (#2B3847–#576B83) where the seam breaks through the ochre hill, dead mine cart + crates + barrel dumped in grass, split-rail fence with **lantern hanging from a forked post** (glow #F8C353-ish), trampled dirt clearing. |
| `echo_ridge_mine_closed.jpg` | 179 KB, 860×789 (q82 thumb of 889×816) | https://warcraft.wiki.gg/images/thumb/Echo_Ridge_Mine_closed.jpg/860px-Echo_Ridge_Mine_closed.jpg?5ca095 (File:Echo_Ridge_Mine_closed.jpg) | Post-Cataclysm gated portal (patch 4.0.3a). Best read of the **portal architecture**: steep cross-gable shingle roof with bargeboards, log/plank walls with **diamond gusset plates** at the post joints, heavy timber lintel, wrought-iron gate barring the mouth, **warm campfire glow behind the gate** (hottest px #D4A637 / #934425), pale ash-grey spoil apron with rail pair + ties embedded and running down it, crate + wheelbarrow + barrels at apron edges, ochre sunlit hillsides (#AC946D→#DEC297) pressing both sides, dark bushes flanking the mouth. |
| `kobold_miner.jpg` | 97 KB, 332×357 | https://warcraft.wiki.gg/images/Kobold_Miner.jpg?4c8733 (File:Kobold_Miner.jpg) | Modern kobold model: 1.2 m hunched rat-thing, oversized head, pink-salmon skin (#FEA898 sun / #BD5240 shade), long whiskers, big incisors, sandy mane (#F8C353), **leather dome cap with a candle stub on top** (this one's a green candle #4F5116), orange rag tunic (#AA5332) with rope belt, bracers, spiked cudgel/pick. Silhouette rules: giant head ≈ ⅓ body height, tail, bare feet. |
| `kobold_tunneler.jpg` | 161 KB, 524×503 | https://warcraft.wiki.gg/images/Kobold_Tunneler.jpg?4211f3 (File:Kobold_Tunneler.jpg) | Digger variant — carry a small shovel; same cap+candle read. For Camp A/B "dig crew" poses. |
| `battered_chest.jpg` | 102 KB, 700×573 | https://warcraft.wiki.gg/images/Battered_Chest.jpeg?380cf1 (File:Battered_Chest.jpeg) | The Battered Chest loot-object model (the one that spawns **at the side of Garrick's shack** and sometimes in the Echo Ridge back room): small plank chest, slightly domed plank lid, dark corner brackets + front lockplate, scuffed. (Photo has a cool dusk cast #446675/#2C495A — treat wood as the same warm-brown family as crates, bands as near-black iron.) |

Source-verified (byte-size matches): local `docs/references/echo_ridge_mine.jpg` = File:Echo_Ridge_Mine.jpg (136,962 B); `map_echo_ridge_mine.jpg` = File:VZ-Echo_Ridge_Mine.jpg (229,931 B, real filename `WorldMap-MicroDungeon-Northshire-EchoRidgeMine.jpg`); `northshire_vineyards.jpg` = File:Northshire_Vineyards.jpg (112,477 B, "the original vineyards" gallery shot).

---

## 1. ECHO RIDGE MINE

### 1.1 Canon facts (wiki)
- Mine in **northwestern Northshire Valley**; overrun by kobolds;quests: *Kobold Camp Cleanup* (8→10 Vermin, lvl 2), *Investigate Echo Ridge* (10 Workers), *Skirmish at Echo Ridge* (8 Laborers). All defensive (non-aggro) kobolds — the mine "was quite simple to maneuver through… **a path wound to the back of the mine and opened into a large room. A chest sometimes spawned here**" (Echo Ridge Mine → Notes). Closed off by a gate after Cataclysm (4.0.3a); kobolds were defensive and would not aggro unless attacked — good AI note: idle dig animations, flee ("Yiieeeee! Me run!") below ~30% HP, shout "**You no take candle!**" when hit.
- Mobs: Vermin lvl 1–2 (outdoor, coords ~50.0/36.6), Workers lvl 3 (near entrance ~48.8/35.6), Laborers lvl 3–4 (inside ~48.6/29.2). Laborer drop: Small Wooden Hammer; Miner drop: Kobold Mining Mallet; Tunneler drop: Kobold Mining Shovel → three distinct kobold tools we can show as props.

### 1.2 Portal exterior (for `Mine.ts` at `mineEntrance v(8,-95)`)
Composite of `echo_ridge_mine.jpg` (Classic pre-gate) + `echo_ridge_mine_closed.jpg` + `fargodeep_mine_interior.jpg`. Build it as a **rock-cut adit wrapped in a timber long-house**, half-buried in the ridge:

- **Timber frame profile**: steep cross-gable front (≈55° pitch), front face = rectangular portal opening framed by 2 posts + lintel + 2 angled knee-braces, ~3.2 m wide × 2.6 m tall clear. **Diamond gusset plates** at all four post/lintel joints (classic wiki-gg detail, clearly visible in closed photo at (310,300) & (435,410)). Side walls = horizontal log/plank cribbing running back INTO the hill ~6 m; roof is a separate shingle shell over the frame. Small shed-hood over the mouth (closed photo shows a mini-gable on the right side).
- **Portal shadow darkness**: the mouth reads as pure black at eye level — interior core samples #090A0E–#2B2A12; only the back wall carries the campfire glow (#D4A637 hot, #934425 ember, Classic shot: #DC8138 / #D5A002). Implement: interior fog black + one flickering orange pointlight deep in the mouth (see 1.5).
- **Ore-cart rails**: single narrow gauge (~0.75 m) pair of iron rails on wooden ties, **entering the portal at floor level, running straight out across the spoil apron and then decaying**: full ties → half-buried → one bent rail sticking up → dead cart. Classic shot shows a short rail stub + wooden ramp at the mouth; Fargodeep shows rails running 10+ m down the spoil pile. End the rails in an **overturned/derailed cart** 6–8 m out (Fargodeep's cart sits dumped in the grass left of the building).
- **Spoil apron**: pale ash-grey tailings fan (#6E7B84 sun / #50585E / #3D4448 shade — cooler + lighter than any dirt in the zone; this is the signature) spreading 8×6 m from the mouth, sloping 8–10° down toward the valley.
- **Rock band**: where the ore seam breaks out above/behind the roof, wrap the hill with the dark **slate-blue rock** texture (#374658 mid, #576B83 rim light, #2B3847 shade) against the ochre hill (#AC946D→#DEC297 sunlit, #636154 shade). This blue band is what makes Fargodeep/Echo photos read as "mine" rather than "house".
- Flanking: 2 dark bushes at the mouth corners (#463706–#3B4513), a leaning crate, a barrel, and (Fargodeep) a **forked fence post with a lantern** at the road turn — the lantern is the friendly "you've arrived" marker. Road `mineN` [[0,-14]…[8,-90]] dead-ends at the apron.
- Colors — timber: sunlit #8A6A4A / #807E6F, mid #53514A / #51524A, shade #2F3025 / #2F2A16, seam lines near-black; roof maroon #77392C sun, #482B2E mid, #322022 shade (bargeline trim slightly redder #6B3125).

### 1.3 Cave interior topology (transcribed from `map_echo_ridge_mine.jpg`, north = up)
Legend: `██` rock wall, `··` walkable floor, `▒▒` prop cluster, `▓▓` wooden ramp/bridge (the map's two striped bars = level-transition markers), `╤╤` mine-cart rails, `♥` chest spawn.

```
                    N
   ██▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒██
   ██▒··································▒▒▒██      ══ MAIN VAULT (Hall A) ══
   ██▒···············███████████████····▒▒▒▒██     big round chamber, NE of map
   ██▒···············█ rock island █·····▒▒▒██     ▒▒ = crate/candle stash hugging
   ██▒·········▒▒▒▒▒·█  (solid)    █·········██        the EAST wall (3 map icons)
   ██▒·········▒▒▒▒▒·███████████████········██     small prop nook top-NE
   ██▒····gallery····················╲▓▓▓▓▓▓██     ← striped bar #1 at the vault's
   ██▒····(winding, hugs west of      ╲▓▓▓▓▓·██      SW neck → raised timber deck
   ██▒····the big rock island·····♥·········██     ♥ chest spawn in the vault's
   ██▒·················╭───────╮····▓▓▓▓▓▓··██      south alcove; striped bar #2 =
   ██▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒│rock is│█████▓▓▓▓▓▓▓▓██      2nd ramp/bridge just south of
   ██▒····mid junction·│(solid)│·············██      the mid island
   ██▒····(round small ·╰───────╯············██
   ██▒···· chamber)·······················██
   ██▒▒▒▒▒▒▒▒▒▒▒▒╲·······················██
   ██·············╲·····················██
   ██·····╭········╲············╤╤╤╤╤╤╤╤██          rails run inside the S corridor
   ██·····│dead-end ╲···········╤╤╤╤╤╤╤╤██          (map ladder-marks along it)
   ██·▒▒··│ alcove   ╰───────────╤╤╤╤╤╤╤██
   ██·▒▒··│ (Camp B) ▒▒╭─────────██
   ██·····╰──────····██           ██
   ████████▒▒██████████           ██   ← narrow entry shaft, south face
   ████████████████████··♥········██      (▒ prop px at alcove; ♥ barrel px
   █████████████████████████████████      in shaft). ENTRANCE ↓ at bottom center,
                                            high on the slope above the valley.
```
Practical interpretation for `Mine.ts` (`mineInterior v(8,-125)`, i.e. ~30 m of interior behind the portal):
1. **Entry corridor** (S): narrow 3 m-wide tunnel, rails down the middle, 14–18 m of straight-ish run with one bend.
2. **Y-junction**: W spur → **dead-end alcove (Camp B)** ~6×5 m with a dug-wall and prop clutter; E/main continues N.
3. **Mid round chamber** + winding gallery that hugs the west side of two solid rock islands (model the big island as an in-world rock mass the tunnel orbits).
4. **Main vault (Hall A)** at the back (N): the payoff room — ~18×14 m, domed, stash against the east wall, **chest spawn ♥ in the south alcove**, striped-bar ramp = a raised timber deck/bridge along the vault's SW corner (kobolds' "loft").

### 1.4 Where the 6 Kobold Laborers stand (objective of *Skirmish at Echo Ridge*)
Two pairs + two loners, each tied to a prop beat so the player *reads* the job they're doing. Numbering follows the walk from entrance → vault:
| # | Spot | What they're doing | Props under them |
|---|---|---|---|
| L1 | Entry corridor, at the rails (≈6 m in) | pushing the ore cart slowly along the rail line | rails, cart, helmet lamp on ground |
| L2 | Entry corridor bend, facing the wall | pick-marks mid-swing at a dig-scratch decal | fresh dirt mound, tool rack |
| L3 | **Camp B alcove**, by the back wall | squatting over the candle rack ("You no take candle!" anchor) | candle cluster, bone pile, bedroll |
| L4 | Camp B, dead-end wall | digging — shovel/poke into a fresh dug hole | dug hole + dirt mound, lantern hook |
| L5 | **Main vault, east wall stash** | guarding: standing on a crate, hugging the candle/crate pile | crates, baskets, loose gold pile |
| L6 | Main vault, base of the timber deck ♥ | crouched at the chest alcove | chest spawn spot, cooking pot over fire |

Kobold **Workers** (lvl 3, Investigate Echo Ridge ×10) stay OUTDOORS: 4 on the spoil apron / portal steps, 3 down the apron edge working dirt mounds, 3 along road `mineN` last 20 m — all within 25 m of `mineEntrance`. **Vermin** (lvl 1–2, ×8–10) are the outdoor-camp fauna: `koboldCampA` and `koboldCampB` + wandering leashes toward the road (canonical: "infested the woods to the north").

### 1.5 Kobold camp clutter vocabulary (what SCREAMS "kobold")
Priority-ordered; first 6 are the signature beats. Scale everything at kobold height (props squat: baskets on the floor, candles at 0.4–1.0 m, everything within arm's reach of a 1.2 m rat):
1. **Candles everywhere** — stub candles stuck on rock ledges, in crate lids, jammed into cap-like holders, a candle "rack" (forked stick lying sideways with 3–4 candles). Kobold race page: obsessively protective of the candles they WEAR ON THEIR HEADS. This is THE kobold read (Hearthstone flavor: "the finest candle merchants in the land").
2. **Dug holes + fresh dirt mounds** — 0.8 m dark ellipse hole, cone of loose spoil, scattered pebbles, often with a shovel/pick left stuck in the mound (Laborer/Miner/Tunneler drop-tool models: small wooden hammer, mallet, shovel).
3. **Bone piles** — mixed small bones + gnawed chunks + a few coins/shiny rocks; kobolds are thieves/scavengers.
4. **Stolen crates & baskets** — human-scale crates *abused* by kobolds: on their sides, lids pried, spilled grapes/apples/loot, one stacked crookedly 2-high.
5. **Cooking pot over a low fire ring** (Camp A/B) — pot + tripod or three stones, tiny fire, spoon in the dirt.
6. **Crude totems** — stick bundles, a feather or two, rag strips (salmon/orange rag colors from the model), sometimes a chicken-bone-and-candle shrine in a dug-hole corner.
7. Lantern hooks: single bent-nail/antler hooks on portal timbers with a caged lantern.
8. Loose cobble/rock scatter + crooked rock cairns (2–3 stacked stones) at camp edges.
9. Traps & junk: a crude rope snare, rat-trap planks, empty wine bottles, a stolen fishing rod leaning on a tree.
10. Dig-scratch decals (see 1.6) — the *ground truth* that digging happened here.

**Dig-scratch decal shapes**: 3–5 short parallel gouge strokes (~0.35–0.5 m long) fanning from one origin over a ~40° arc, darker than the dirt beneath (#39310B on ochre, near-black #21242B in the cave), each stroke a tapered wedge (wide entry, thin tail); pair each decal with 2–3 pebbles and a 0.15 m mini-mound at the fan origin. On cave walls: same fan, horizontal, in slate-grey (#2B3847) with fresh lighter grooves (#576B83 rims).

### 1.6 Mine lighting plan (point-lights)
| Light | Position | Color / feel |
|---|---|---|
| Portal campfire | inside mouth, ~3 m back, floor level (`mineEntrance` local (0,0,-3)) | #FFB020→#934425 flicker, radius 6, casts the glow that's readable across the valley |
| Portal pair torches | on the two portal posts, 1.8 m | warm #F8C353, gentle flicker, welcome-marker |
| Apron lantern | forked post at road turn, 2 m | small #F8C353 halo (Fargodeep photo) |
| Corridor string | 2 lanterns on corridor walls, at Y-junction and rail-run, 2 m | dim amber, radius 4–5, spaced so darkness pools between |
| Camp B fire | alcove center | low orange + faint smoke; strongest light in the alcove |
| Vault stash glow | behind the crate pile, E wall | candle cluster: 3 tiny warm points #FFC96B radius 2 |
| Vault chest | over ♥ nook, 2.5 m | single caged lantern, still |
| Deck lamp | under timber-deck beam (vault SW) | #934425 ember bounce |
| Ambience | interior hemisphere | cool slate-blue fill #374658 at low intensity (from the rock band color) — keeps caves un-washed-out |
Rule: entrance glow is always the brightest thing visible in any corridor frame — the player navigates toward/away from it.

### 1.7 Exit sightlines
- **From the valley**: portal is high on the ridge; keep the cone along road `mineN` clear of trees — the campfire glow rectangle inside the black mouth should be naked-eye visible from the abbey plaza at dusk. Add a readable negative-space: the maroon roof + blue rock band silhouette the ridge.
- **Inside → entrance**: from the Y-junction and mid chamber, the S corridor reads as a gradient toward a bright warm rectangle (the mouth). From the **main vault (Hall A) the entrance is NOT visible** — sightline terminates at the bend; cue = the rails underfoot + the 2nd lantern pair. From **Camp B alcove: no sightline at all** (dead end) — cue = rail-run sound/echo + the one lantern pointing back to the junction. This matches the original's "path wound to the back and opened into a large room" feel: no shortcuts, light = navigation.
- Outdoor: from `mineEntrance` both camps are down-slope: Camp A (-14,-72) ≈ 28 m WSW across the road (clear sightline, campfire smoke); Camp B (30,-78) ≈ 22 m SSE — sightline partially blocked by the river-bend tree line (place 2 pines to chop it). From Camp A you can see the portal (motivation: "thekobolds came from THERE").

---

## 2. NORTHSHIRE VINEYARDS (`vineyard v(78,52)` — "5 trellis rows + red barn (SE, across river)")

### 2.1 Trellis construction (from `northshire_vineyards.jpg`, the original pre-Cata shot)
- **Posts**: slim round wooden poles, Ø ~10–12 cm, **height ~1.1–1.3 m**, spaced **~1.4 m**, slightly irregular lean (hand-driven). Sunlit face #B48946 / #906831, shaded #55472A / #443607.
- **Wire/rail**: Classic reads as **two low horizontal rails** (not wires) joining posts at ~0.45 m and ~0.85 m; vines ride the rails like low hedges.
- **Canopy shape**: continuous low **rounded-lobb hedge**, ~0.9 m wide × 0.7 m tall over the rails — a chain of overlapping spheres (3–4 lobes per post gap). Leaf color olive-chartreuse: sunlit dots #B08638, mid canopy #5D4F2C / #916D32, shade #483814 / #4A471A; individual leaf-green pixels run #3D4810–#3D4C21.
- **Grape cluster color** (measured): the clusters render as **dark brick-maroon**, hue 8–20°: brightest #6D3924, typical #5B2E19 / #572C1B, shadowed nearly black #441E11–#4A261A. For stylized use: body **#5B2E19**, highlight #8A4A2C, no purple unless we re-grade. Tiny yellow blossom dots #B08638 sprinkled in the canopy.
- **Rows & floor**: rows parallel, **row pitch ≈ 2.2–2.5 m** (player walks between them comfortably). Vineyard floor = **trampled reddish tilled earth, NOT grass** (#49300A / #362807, sunlit path #A6764A, patch #665A47). Orientation in our map: rotate rows to run **NW→SE, roughly parallel to the last segment of the `vineyard` road spline** so the approach (from the bridge, NE) reads as long receding rows; 5 rows × ~34 m at `vineyard`, row axes ≈ (−0.87, −0.50) normalized from (78,52).
- Boundary: a **2-rail split-rail fence** (posts 1.0 m, rails sagged) separates road from vines (photo: bright rails #B48946 against dark earth) — reuse for the vineyard gate at the road turn.

### 2.2 Barn + quest props
- **Barn (red, near the road end of the rows)**: same color family as the mine roofs we probed: wall maroon-red **#8A3324** *(derived — canonical "red barn", matched to roof-maroon family #77392C/#482B2E)*, shingle roof #482B2E, trim/doors cream-tan #C9A06A, plank doors with Z-bracing, small square loft window. Gambrel roof reads Elwynn.
- **Crate stack styles for quest props** (at `vineyardCrates v(78,52)` — Milly's stolen harvest / Grape Manifest beat): measured crate wood #876231/#61451E, sunlit #865D2F/#8E8529. Three styles: (a) **3-crate pyramid** with one lid open + spilled grapes (maroon spheres ~#5B2E19); (b) **2 crates + leaning barrel**: barrel staves #4E3519 shade → #B99567 sun, hoops #916E41, pale barrel-head #8F8373 with rim #56452A — the photo's signature round barrel end facing camera is worth copying as the hero prop; (c) the **harvest cart** (photo right): 2-wheel cart loaded with plank crates + a barrel head propped against it. Scatter style (a) at the gate, (b) mid-vineyard, (c) at the barn.
- Photo also confirms: a **small abandoned campfire + bedroll + junk** in the foreground dirt (thug camp leftover — see §4), and big Elwynn oaks behind (#906925 lit trunks, canopy #4A471A).

---

## 3. GARRICK'S SHACK (`garrickShack v(112,60)` — "ramshackle hut E of vineyards")

Canon (wiki): shack just EAST of the vineyards; Garrick (lvl 5 Defias warrior, Defensive Stance, drops Garrick's Head + Pitted Defias Shortsword) accompanied by **exactly one Defias Thug**; a **Battered Chest could sometimes be found at the SIDE of his shack**.

Construction (ramshackle read — it must look squatted overnight, not built):
- **Hut + lean-to** (not lean-to alone): small 4×3 m single-room hut, walls of **uneven vertical planks** (gaps, mismatched widths, some boarded-over with stolen crate planks — the crate hex #876231 shows up here), one crooked plank door, one tiny window with a board half over it. **Lean-to** on the leeward side: 2 forked posts + 3 sagging plank bays, pitched ≤ 30°, under it a bedroll, crates, stolen goods.
- **Plank roof**: 1 bay steep on the hut (shingle remnants, half missing → bare planks #53514A/#807E6F), sagging ridge line, one chimney-less smoke hole (or roof vent) — overgrown with grass tufts.
- **Campfire + cooking** out front (between hut and path): flat-stone ring, small fire (#FFB020 flicker light), **tripod with hanging cooking pot**, a spit plank with a mug. Fire = the only warm light at the shack; visible from the bridge direction.
- **Stolen goods pile**: 2–3 sacks (oat #C9A06A), one open crate of pilfered bottles, a saddlebag, a stolen hay bale or two (§4), a coil of rope.
- **Battered Chest prop**: at the shack's EAST side wall, half-hidden by brush (model: `battered_chest.jpg` — plank box, domed lid, black iron bands + lockplate; wood same family as crates #876231, bands #21242B). Put it in a lean-to corner + a subtle shimmer/interact ring.
- Trampled dirt pad around the hut (#49300A trodden patch against zone grass #6E8247), footpath spur off the `vineyard` road last node.

**Defias camp props vocabulary** (the gang's signature kit):
1. **Red bandana on a stick** — burlap-red #B42010 / #861408 (measured from Garrick's mask #861408, bandana region #9D1E11–#B44B2B) tied to a leaning pole = their "flag"; also bandanas hung on fence rails and a snagged one on a branch. The quest item literally is the **Red Burlap Bandana** (×8–12 collect).
2. **Broken bottle pile** — dark green/brown glass shards + full wine bottles (2–3 in a loose pyramid).
3. **Stolen hay** — 2–3 square bales, golden #C9A06A, one torn open scattering strands.
4. Upright **empty barrels** as seats, one knocked on its side; mug on a stump.
5. Crude **watch-post bench/log + cooking fire** on the road side (thug B's post, §4).
6. A stolen **Stormwind cargo crate** (Abbey-cobble road haul styling: blue-grey Stormwind stencil or blue-gold banner scrap #2F4F8F) — the "we robbed you" tell; canonical: the Defias = unpaid stonemasons/thieves stealing Stormwind's goods.
7. Dice, cards, a knife stuck in a chopping block, a stolen fish basket.
8. **Cooking pot + tripod** (same kit as kobold camp but human-scale and meaner — kobold version is squat and cluttered, Defias version is functional).

---

## 4. DEFIAS THREAT STAGING — "seen across the river to the east"

Quest text (Brotherhood of Thieves, Deputy Willem at the Abbey courtyard): *"They call themselves the Defias Brotherhood, and have been seen **across the river to the east**."* Bounty text: *"…a shack near the vineyards, which lies east of the Abbey and across the bridge."* Our river runs x≈30–50 at the relevant latitudes; the abbey plaza sits at (0,24) and `riverBridgeE v(40,-6)` carries the east road.

Stage 3 thugs so they are **readable as silhouettes from the Abbey/bank/bridge** (that's the quest's promise), at escalating distance:
| Thug | Position (x,z) | Staging |
|---|---|---|
| **Thug A — the river-gate looter** | **(56, 42)** — east bank just above the vineyard road turn | hauling a stolen crate off the fence line, back half-turned to the river. This is the one actually visible from the Abbey porch/bridge line of sight (bearing ESE across the water). |
| **Thug B — the watch** | **(88, 56)** — on the `vineyard` road at the last bend before the shack | sitting on an upright barrel, cooking fire + bandana-on-stick behind him; guards the shack approach. |
| **Thug C — the lieutenant** | **(116, 57)** — shack front pad, 4 m east of the hut | pacing with Garrick (Garrick at the door (112,60) per wiki). Garrick + exactly 1 thug = canon pairing; Thug C is him. |
Spacings ≈ 30–33 m — out of each other's aggro leashes. Aggro shouts (wiki-authentic): "I see those fools at the Abbey sent some fresh meat for us." / "This land belongs to the Defias Brotherhood now!"

---

## 5. TOP-10 PROP PLACEMENT RULES (keyed to layout.ts constants)

1. **`mineEntrance v(8,-95)` — one glowing focal, no clutter in the mouth cone.** Portal campfire + 2 post torches only in the opening triangle; rails dead-center; everything else outside the ±25° sightline from the road approach.
2. **Apron-before-camp**: spoil apron (pale grey, cooler than all dirt) must sit between portal and road; rails decay outward across it and end in a derailed cart 6–8 m from the mouth.
3. **`koboldCampA v(-14,-72)` = candle camp, `koboldCampB v(30,-78)` = dig camp.** A gets fire+cooking pot+bone pile+candle rack totem cluster (2 tents/bedrolls, Vermin-heavy); B gets 3 fresh dug holes+mounds+tools, crates, one totem; each camp ≤10 m radius with its 1 fire light, ≤8 props, all kobold-squat scale. Interior vault/Camp-B duplicates this split (stash vs dig) — three "kobold camps" total read as one culture.
4. **Road = story order.** Along `mineN`: last farm fence end → 2 abandoned dirt mounds + pebble scatter (the "infestation trail") → apron → portal. Player should get 2 kobold-lore prop beats before the first mob.
5. **`vineyard v(78,52)` — 5 rows, pitch 2.3 m, post spacing 1.4 m, rows parallel to the (96,56)→(112,60) road segment.** First row's near end is the "staging" row: gate gap in the 2-rail fence lines up with the road, so the view corridor down the row runs to the barn.
6. **`vineyardCrates v(78,52)` — hero prop trio**: open crate pyramid with spilled maroon grapes (#5B2E19) at the gate, crate+barrel at mid-row, harvest cart at the barn; never more than one crate stack per 12 m.
7. **`garrickShack v(112,60)` — the light tell**: exactly one fire light at the shack; Battered Chest on the EAST wall under the lean-to; stolen-goods pile on the path side; bandana-stick at the path edge. Silhouette = sagging roof + smoke.
8. **Thug triangles, never lines**: Thugs at (56,42)/(88,56)/(116,57) form a chain visible one-at-a-time as the player moves east — each is "seen across the river" from a successive vantage (Abbey porch → bridge → road).
9. **River is the fence line**: hostile props (crates dragged to bank, broken bottle, bandana snag) appear only EAST of `RIVER_PATH` (x≥50 around z≈40); west of the river keep props Abbey-loyal (fences, hay, cabbages). Never place Defias props within 12 m of `riverBridgeE v(40,-6)` — the bridge itself stays clean/neutral.
10. **One readable color per zone beat**: mine = maroon roof + blue rock band + grey spoil; kobold = amber candle points on cool dark; vineyard = olive canopy + maroon grapes on red dirt; shack = scarlet #B42010 bandana accent — exactly one scarlet pixel-cluster per camp.

---

## 6. PROP VOCABULARY TABLE (with measured hexes)

| Prop | Where | Hex (sun / mid / shade) | Source probe |
|---|---|---|---|
| Weathered timber (posts, portal, fence) | mine, vineyard, shack | #8A6A4A / #53514A / #2F3025 | echo_ridge_mine, Fargodeeep wall region |
| Roof maroon shingle (mine/barn) | mine portal, barn | #77392C / #482B2E / #322022 | closed+Fargodeep roof bands |
| Slate-blue ore-seam rock | mine hill, cave walls | #576B83 / #374658 / #2B3847 | closed blue band |
| Spoil/tailings apron | mine mouth | #6E7B84 / #50585E / #3D4448 | closed apron |
| Ochre hillside | mine surroundings | #DEC297 / #AC946D / #636154 | closed sunlit hill |
| Iron gate / bands | portal gate, chest | #21242B / #151616 | closed gate px |
| Campfire glow | portal, camps | core #FFB020–#D4A637, ember #934425–#6B3125 | closed glow px |
| Lantern amber | string lights, post lantern | #F8C353 | miner cap-probe coincidence + photo |
| Kobold skin | laborers | #FEA898 / #BD5240 | kobold_miner snout |
| Kobold mane | laborers | #F8C353 | kobold_miner mane |
| Kobold rag-tunic | laborers | #F79468 / #AA5332 / #5A2D1D | kobold_miner torso |
| Candle wax (green stub variant) | camps | #4F5116 (green), default cream #EFE3C0 *(derived)* | miner candle |
| Vine trellis post/rail | vineyard | #B48946 / #906831 / #443607 | vineyard fence line |
| Vine canopy | vineyard | #B08638 (bud dots) / #5D4F2C / #483814, leaf #3D4810 | vine band palettes |
| Grape cluster | vineyard, spilled | #6D3924 / #5B2E19 / #441E11 | vine band HSV scan |
| Tilled vineyard dirt | vineyard floor | #A6764A / #49300A / #362807 | dirt foreground |
| Barrel staves / hoops / head | everywhere | #B99567/#4E3519 · #916E41 · #8F8373 | vineyard barrel |
| Crate planks | everywhere | #865D2F / #61451E / #39310B | cart crate region |
| Battered Chest wood / iron | Garrick E wall, vault ♥ | #876231 family / #21242B | chest photo (cool-cast, normalized) |
| Defias scarlet (bandana/tunic) | thugs, Garrick | #B42010 / #861408 / #64221B, dusty #91291F | garrick_padfoot bandana/tunic |
| Stolen hay/sackcloth | camps, barn | #C9A06A / #906925 *(derived from oak-lit gold)* | — |
| Zone grass reference (contrast only) | valley | #6E8247 / #3B4513 / #36300B | Fargodeep grass |

---

## 7. Loose ends / honesty notes
- The `northshire_vineyards.jpg` shot contains **no red barn** (gallery's original shot = rows + cart + barrels); barn styling above is canonical-red + palette-matched, flagged *(derived)*.
- Grape clusters measured as **brick-maroon, not purple** — the eye expects "grape purple" but the reference says #5B2E19; use maroon or nudge 10° toward purple at most.
- The micro-map's two striped bars = Classic level-transition/bridge symbols; whether Echo Ridge had a true upper deck is unconfirmed — spec treats it as a timber loft for gameplay benefit and it costs nothing canon.
- `Echo Ridge` (standalone page) does **not exist** on wiki.gg (only *Echo Ridge Mine*) — confirmed via API.
- Garrick's aggro: Classic = passive/neutral-leaning (−1), TBC+ defensive; keep his pack small: Garrick + 1 thug on the pad, the other 2 are staged up the road.
