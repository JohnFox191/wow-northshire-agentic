# Northshire Valley — Lore & Visual Reference Bible
**Phase-1 deliverable · WoW Classic (1.12) human starting zone · for the browser-game implementation**

> Sources: warcraft.wiki.gg (CC BY-SA 4.0) page dumps cached in `/tmp/opencode/nsr/` (patch-verified `{{Classic only}}` infoboxes) plus 41 locally verified reference images in `docs/references/`. All quest text quoted verbatim from cache. Coordinates are Elwynn Forest zone-map percentages (0–100) as recorded on the wiki.

---

## 1. Executive Overview

Northshire Valley is the human Alliance starting zone of World of Warcraft Classic — a sheltered, mountain-ringed glade in northwestern Elwynn Forest, dominated by **Northshire Abbey**, a Gothic limestone monastery of the Brotherhood of Northshire (Church of the Holy Light). Levels 1–5 content: a rookie militia fantasy where a fresh recruit is deputized on the spot by **Deputy Willem** at the Abbey gate, briefed by **Marshal McBride** in the courtyard, then sent out along three parallel threat lines — **kobolds** infesting Echo Ridge Mine to the north, **wolves** proliferating in the meadows, and the **Defias Brotherhood** thieves squatting in the vineyards across the river to the southeast.

The fantasy to sell: **heroic pastoral**. Warm golden afternoon light through emerald oak/pine canopies, cobblestone paths, red roof tiles against pale stone, blue-and-gold Stormwind banners, and first-blood comedy in the form of cackling candle-stealing kobolds ("You no take candle!"). It should read as safe-but-sieged: a garden with a knife at its throat.

Game scope target (Classic chain, 8–12 quests, one contiguous map): A Threat Within → {Kobold chain ×3 | Wolf chain ×2 | Defias chain ×2 + Milly vineyard chain ×3} → Report to Goldshire (zone exit). Class-trainer letter quests (L3) are the only other Classic-verified content in-valley.

---

## 2. Geography & Layout

From the official valley map (`references/map_northshire_valley.jpg`, banner "NORTHSHIRE"): the valley is a green U-shaped meadow walled in by steep pine-covered ridges on west, north and east; the only exits are a **south road** (crossing the Northshire River on a stone bridge, then passing the guarded pass gate toward Goldshire) and a **east road** (crossing a second, northern river bridge toward Eastvale Logging Camp). The river enters from a gorge in the north ridge (waterfall near the Abbey viewpoint — `northshire_river_falls.jpg`), meanders S/SE through the valley and exits south to Crystal Lake (wiki *Northshire River*: "flows from the mountains east of Stormwind City, through Northshire Valley, and eventually empties its waters into Crystal Lake").

### ASCII map (drawn from the zone map + verified coords)

```
                 N  ▲ ▲ ▲  MOUNTAIN RIDGE (pines) ▲ ▲ ▲
        ▲ ▲ ▲  ▲  ECHO RIDGE MINE (kobolds, L2-5) ▲  ▲ ▲
       ▲  W O O D S: Timber Wolves · kobold camps  ▲   ▲
      ▲            ╲   Kobold Vermin ~50/36-38      ▲   ▲
      │   meadow           ╲  Kobold Workers ~48.8/35.6  │
  ▲ ▲ │  (farm road loop)          ╲                     ▲ ▲
  ▲   ╲   ╭──────╮            ECHO RIDGE MOUNTAIN        ▲   ▲
  ▲    ╲──│farm  │                 ║  (mine entrance:   ║   ▲
  ▲ fields│plots │  ⌂ Eagan Peltskinner 48.9/40.1   ║   ▲
   ╲ ╭────╯      ╲  ⌂ Milly's wagon 50.7/39.4  ║  ║   ▲
    ╰─────────────╲      ┌─────────────┐    ║  ║   ║  ▲
   W ROAD →      WEST COURTYARD VENDORS  ║  ║  ║  ║  ▲
   Westbrook      ║ NORTHSHIRE ABBEY  ★McBride 48.9/41.6 ║  ║
   Garrison       ║  cruciform Gothic ═ Willem at gate   ║ ║  ▲
   (tower)  ~     ║  limestone, red  ▣ bell tower (Neals)║ ║
    │             ║  tile roofs,     ✚ graveyard SE      ║ ║
    │  cobble     ║  cloister court  ▲war tr. Llane 50.2/42.2║║
    │  stone      ╰───────┬──────────╯        ║║
     ╲  courtyard   ══════╪═══ cobble main road ═════╤══╗  ║
      ╲ (trainers,        │  ↓                     ┌─╨──╨─┐║   ▲
       vendors, wagons)   │        RIVER BRIDGE → Eastvale││  ▲
        ╲                 │         (E river bridge) ═╣    │╠═╪══► E ROAD
         ╲____________    │    ~~~~╲        ~~~~~~~~~~╨────╨~ ~  ▲
                   fence  │         ~~~~  NORTHSIRE RIVER ~~~~~   ▲
                    loop  │        ~~~~~~~~~~~~~~╲~~~~~~~~~~~~~
                     ↘    │     VINEYARDS  ~~~~╲~~~~~~~  ~~~~   ▲
                      ════╧═══════ S ROAD ═══╲~~~~~  ⌂Garrick's shack
                        guarded pass GATE ══╧═ bridge ~ ~ ~ ~ ~ ~  ▲
                              ↓ toward GOLDSHIRE / Elwynn     ▲
                                    ▲ ▲ ▲ south ridge ▲ ▲ ▲
```

### Landmark coordinate table (Elwynn Forest map %, wiki-verified)

| Landmark | Coords | Notes for 3D |
|---|---|---|
| Northshire Abbey complex | ~47–50.5 / 39–43 | cruciform footprint, red roofs (map shows cross-shaped building) |
| Abbey main gate + Deputy Willem | ~48.5/42.6 | cobble approach, wooden fence posts flanking |
| Marshal McBride (courtyard) | 48.9 / 41.6 | near north door of nave |
| Eagan Peltskinner | 48.9 / 40.1 | north side of abbey, pelts on a rack |
| Milly Osworth (wagon) | 50.7 / 39.4 | NE of abbey, near horse pickets/stables |
| Trainers cluster (Llane/Anetta/Ashley/Khelden/Jorik) | 49.8–50.2 / 39.6–42.3 | inside abbey wings + east pickets |
| Vendors (Dermot, Janos, Godric, Danil's wagons) | 47.3–47.7 / 41.5–41.9 | west courtyard row of wagons |
| Graveyard (Drusilla + Dane Winslow) | 49.9–50.0 / 42.7 | small headstones SE of abbey |
| Northshire River | N→S, x≈51–56 | fordable-looking but bridged; falls at source |
| River bridge (E road → Eastvale) | ~55/62 map% | stone arch, wooden railings |
| South bridge + pass gate (→ Goldshire) | ~38/88 map% | guarded, banner'd, zone exit |
| Northshire Vineyards (rows + barn) | SE, ~53–58/44–50 | fenced trellis rows, red barn |
| Garrick Padfoot's shack | 57.4 / 48.2 | ramshackle hut E of vineyards, Defias camp |
| Echo Ridge Mine (entrance) | ~48.5/33 | timbered mine portal in rock cut |
| Echo Ridge Mountain / kobold camps | 48–51 / 34–37 | tents, digging scratches, lanterns |
| Westbrook Garrison tower (outside W wall) | 24.3 / 74.6 is Deputy Rainer | stone watchtower on W road |
| Farm plots / fence loop (SW) | ~20–30/65–80 map% | tilled rows, rails — Eagan/Herb grounds |
| Eastvale Logging Camp (outside E) | off-map east | sawmill, logging road |

---

## 3. Northshire Abbey — Architecture for Modeling

Verified visually from `abbey_valley_aerial.jpg`, `abbey_01.jpg`, `abbey_courtyard_classic.png`, `abbey_main_hall.jpg`, `map_northshire_valley.jpg` (footprint) and wiki location pages.

**Overall**: cruciform (cross-plan) Gothic-revival monastery, pale grey-white limestone ashlar with visible block coursing and heavier quoins at corners (Classic-era texture reads sandstone-grey: extracted `#BCC2C8`/`#B6C2CA`). Steep **red-orange terracotta tile roofs** (extracted `#A85B39`), multiple gables; central **octagonal lantern/bell tower** rising in 3 tiers to a slender spire with a weathervane. Rose window over the west portal; pointed-arch lancets with **blue-and-gold stained glass** on the transept.

**Gate & courtyard**: cobblestone path (large irregular flagstones, warm grey) from a simple **wooden post-and-rail fence gateway** (no grand wall — the valley is the wall). Flanking the entrance steps: stone lamp/plantar urns, blue canopy tents (vendor stalls), a few **blue Stormwind tabards/banners**. Vendor wagons (canvas-topped, wood) line the west courtyard. Horse pickets and Milly's wagon on the NE side; small **graveyard** with simple headstones SE.

**Interior** (from `abbey_main_hall.jpg` + wiki text for Grape Manifest/rooms):
- Ground floor: vaulted great hall / hall of arms (Llane's room, third room right; Sammuel second right), library wing (Anetta), timber roof trusses, arched doorways, carpet runners, wall sconces, bookcases and weapon racks.
- **Bell tower route** (wiki *Brother Neals*, verbatim): "go to the entrance to the second room on the right when you enter the building; before entering, however, turn left and head up the staircase. Continue along the passage until you come to another set of stairs. Ascend and he is in the room at the top." Neals' room: bell, wine casks, tasting table, view over valley.
- Classic quest fiction implies the abbey **basement/crypts held kobold captives** (flavor across A Threat Within-era questlines); model a low stone cellar with cages/ropes for set dressing.
- Wounded Trainees (bandaged NPCs) rest along abbey walls — free crowd dressing (wiki *Priestess Anetta*: she "heal[s] the Wounded Trainee wounded trainees throughout the abbey").

**Scale**: abbey ~40 m nave length, tower ~25 m tall; human NPC 1.9 m; everything readable at 30 m fog-free distance (Classic draw distance was forgiving; keep silhouettes crisp).

---

## 4. NPC Roster (Classic 1.12, in-valley)

| NPC | Race / Role | Coords | Quests / Gossip | Authentic quote (verbatim, cache) |
|---|---|---|---|---|
| **Deputy Willem** | Human militia deputy, Abbey gate | ~48.5/42.6 | *A Threat Within*; *Brotherhood of Thieves*; *Bounty on Garrick Padfoot*; *Milly Osworth* | Gossip: "Hello there, <class>. Normally I'd be out on the beat looking after the folk of Stormwind, but a lot of the Stormwind guards are fighting in other lands. So here I am, deputized and offering bounties when I'd rather be on patrol..." |
| **Marshal McBride** (Douglas) | Human marshal, commands abbey garrison | 48.9/41.6 | *Kobold Camp Cleanup*; *Investigate Echo Ridge*; *Skirmish at Echo Ridge*; *Report to Goldshire*; class letters at L3 | "Ah, good. Another volunteer. We're getting a lot of you these days. I hope it's enough." |
| **Eagan Peltskinner** | Human hunter/pelter | 48.9/40.1 | *Wolves Across the Border* (turn-in) | "I hate those nasty timber wolves! But I sure like eating wolf steaks..." |
| **Milly Osworth** | Human farmer, vineyard owner | 50.7/39.4 (wagon) | *Milly's Harvest*; *Grape Manifest* | "Oh, Deputy Willem told you to speak with me? He's a brave man and always willing to help, but his duties keep him stuck at Northshire Abbey and I'm afraid the problem I have today is beyond him." |
| **Brother Neals** | Monk/priest, storeroom keeper, bell tower | 49.5/41.5 | *Grape Manifest* turn-in | "Let's see here... Oh my! Milly's grapes have been saved! ... May the Light bless you, <name>, and keep you safe!" |
| **Brother Danil** | Monk, general-goods vendor (wagon) | 47.5/41.6 | Vendor (spring water, rations, reagents) | — |
| **Brother Sammuel** | Paladin trainer, hall of arms | in abbey | *Consecrated Letter* chain | teaches "the basics of how to wield the powers of the Light" |
| **Priestess Anetta** | Priest trainer, library wing | 49.8/39.6 | *Hallowed Letter* | heals Wounded Trainees |
| **Llane Beshere** | Warrior trainer, hall of arms | 50.2/42.2 | *Simple Letter* (L3, 130 XP, +75 Stormwind) | "Ah, you got my letter, <name>... good. There's been an influx of warriors in Elwynn recently--which is good for Stormwind, but bad for the orcs in the area." |
| **Ashley Blank** | Hunter trainer, east of abbey by horse pickets; pets **Adele, Wilson, Yelper** | ~50.5/41 | *Etched Letter* / *The Hunter's Path* | TCG: "Remember that, above all else, your mission cannot be completed if you fall." |
| **Khelden Bremen** | Mage trainer | in abbey | *Encrypted Letter* | — |
| **Jorik Kerridan** | Rogue trainer | in abbey | *Encrypted* counterpart (rogue) | — |
| **Drusilla La Salle** | Warlock trainer, graveyard | 49.9/42.7 | *Tainted Letter*; *The Stolen Tome* (defias stole Powers of the Void) | — |
| **Dane Winslow** | Demon trainer (warlock), graveyard, keeps Imp Minion | 50.0/42.7 | grimoire vendor (Classic ≤3.0.2) | — |
| **Dermot Johns** | Cloth & leather armor merchant (wagon, repairs) | 47.6/41.5 | Vendor | — |
| **Janos Hammerknuckle** | Weaponsmith (wagon, repairs) | 47.3/41.9 | Vendor (Bastard Sword, Broad Axe…) | — |
| **Godric Rothgar** | Armorer & shieldcrafter (wagon, repairs) | 47.7/41.5 | Vendor (Small Shield, Tarnished Chain…) | — |
| **Falkhaan Isenstrider** | Dwarf traveler, rest-stop | 45.6/47.7 | *Rest and Relaxation* (→ Innkeeper Farley, Goldshire 43.8/65.8) | "there is no finer place to get rest and relaxation than at the Lion's Pride Inn!" |
| **Stormwind Infantry / Northshire grunts** | Guard NPCs patrol abbey & gate | various | ambient protection, aggro-hostility | — |

Outside-valley but referenced: **Marshal Dughan** (Goldshire 42.1/65.9, *Report to Goldshire* turn-in), **Deputy Rainer** (Westbrook Garrison 24.3/74.6 — his gossip documents the "bulk of the Stormwind Army abroad" premise of the whole zone).

---

## 5. Classic Quest Chain (verified quest IDs & values)

### Chain map

```
A Threat Within (L1, Willem→McBride, 40 XP)
 ├─ KOBOLD: Kobold Camp Cleanup (L2) → Investigate Echo Ridge (L3) → Skirmish at Echo Ridge (L5)
 ├─ WOLF:   Eagan Peltskinner* (L2) → Wolves Across the Border (L2)     [*intro hop optional]
 └─ DEFIAAS: Brotherhood of Thieves (L4) ─┬→ Bounty on Garrick Padfoot (L5)
                                          └→ Milly Osworth (L4) → Milly's Harvest (L4) → Grape Manifest (L4)
 Skirmish/Grape Manifest ≈ L5 → Report to Goldshire (→ zone exit, Marshal Dughan)
 L3 layer: class letters from McBride → trainers (Simple/Glyphic/Hallowed/Consecrated/Encrypted/Tainted/Etched)
 Ambient: Rest and Relaxation (Falkhaan 45.6/47.7, solo friendly quest)
```

### Table

| Quest | ID | Lvl | Giver → Turn-in | Objectives | XP | Rep | Rewards |
|---|---|---|---|---|---|---|---|
| A Threat Within | 783 | 1 | Willem → McBride | Speak with McBride | 40 | +50 | — |
| Kobold Camp Cleanup | 7 | 2 | McBride | Kill 8 Kobold Vermin (woods north) | 170 | +250 | 25c |
| Investigate Echo Ridge | 15 | 3 | McBride | Slay 10 Kobold Workers at Echo Ridge Mine | 250 | +250 | 40c |
| Skirmish at Echo Ridge | 21 | 5 | McBride | Kill 8 Kobold Laborers (inside mine) | 450 | +250 | choose Outfitter Belt/Boots/Gloves |
| Eagan Peltskinner | 5261 | 2 | Willem → Eagan | Speak with Eagan ("around the side of the abbey, to the left") | 85 | +75 | — |
| Wolves Across the Border | 33 | 2 | Eagan | Bring 8 Tough Wolf Meat (from timber/young wolves) | 170 | +250 | choose Soft Fur-Lined Shoes / Wolfskin Bracers |
| Brotherhood of Thieves | 18 | 4 | Willem | Bring 8 Red Burlap Bandanas (Defias Thugs, across river east) | 360 | +250 | choose Militia Dagger/Hammer/Shortsword/Warhammer/Quarterstaff |
| Bounty on Garrick Padfoot | 6 | 5 | Willem | Kill Garrick (L5 warrior + 1 thug, shack E of vineyards 57.4/48.2), bring Garrick's Head | 340 | +150 | choose Tapered Pants / Layered Tunic / Ensign Cloak |
| Milly Osworth | 3903 | 4 | Willem → Milly | Speak with Milly (wagon near stable) | 35 | +10 | — |
| Milly's Harvest | 3904 | 4 | Milly | Bring 8 crates of Milly's Harvest from vineyard | 180 | +75 | — |
| Grape Manifest | 3905 | 4 | Milly → Brother Neals (bell tower) | Deliver Grape Manifest | 360 | +250 | choose Latched Belt / Wine-Stained Cloak |
| Report to Goldshire | 54 | 5 | McBride → Marshal Dughan (42.1/65.9) | Carry Marshal McBride's Documents south past the gates | 230 | +75 | Pikeman Shield/Trousers, Goldshire Heavy Jacket, Deputy's Chainmail, or Innkeeper's Longstockings + Northshire Barrel |
| Rest and Relaxation | — | 5 | Falkhaan Isenstrider (45.6/47.7) → Innkeeper Farley | Reach the Lion's Pride Inn | 45 | +25 | bracer/glove choice + 5 Small Pumpkin + 5 Refreshing Spring Water |
| Simple Letter (warrior example of 7 class letters) | — | 3 | McBride → Llane Beshere | Read letter, see trainer | 130 | +75 | class training |

All of the above marked "Removed patch 4.0.3a" on the wiki — i.e., **Classic-exact, wiped by the Cataclysm intro rewrite**. That makes this table our authoritative target.

### Signature quest text (verbatim for in-game quest-log UI)

**A Threat Within — Description (Deputy Willem):**
> "I hope you strapped your belt on tight, young <class>, because there is work to do here in Northshire. And I don't mean farming. The Stormwind guards are hard pressed to keep the peace here, with so many of us in distant lands and so many threats pressing close. And so we're enlisting the aid of anyone willing to defend their home. And their alliance. If you're here to answer the call, then speak with my superior, Marshal McBride. He's inside the abbey behind me."

**A Threat Within — Completion (Marshal McBride):**
> "Ah, good. Another volunteer. We're getting a lot of you these days. I hope it's enough. The <race> lands are threatened from without, and so many of our forces have been marshaled abroad. This, in turn, leaves room for corrupt and lawless groups to thrive within our borders. It is a many-fronted battle we wage, <name>. Gird yourself for a long campaign."
*(Trivia: pre-Skettis dailies, this was the most-completed quest in WoW — our opening beat should feel exactly as routine and yet as important.)*

**Kobold Camp Cleanup — Description (McBride):**
> "Your first task is one of cleansing, <name>. A clan of kobolds have infested the woods to the north. Go there and fight the kobold vermin you find. Reduce their numbers so that we may one day drive them from Northshire."
Completion: "Well done, citizen. Those kobolds are thieves and cowards, but in large numbers they pose a threat to us. And the humans of Stormwind do not need another threat."

**Wolves Across the Border — Description (Eagan):**
> "I hate those nasty timber wolves! But I sure like eating wolf steaks... Bring me tough wolf meat and I will exchange it for something you'll find useful. Tough wolf meat is gathered from hunting the timber wolves and young wolves wandering the Northshire countryside."
Completion: "You've been busy! I can't wait to cook up that wolf meat... I have some things here you might want - take your pick!"

**Brotherhood of Thieves — Description (Willem):**
> "Recently, a new group of thieves has been hanging around Northshire. They call themselves the Defias Brotherhood, and have been seen across the river to the east. I don't know what they're up to, but I'm sure it's not good! Bring me the bandanas they wear, and I'll reward you with a weapon."

**Bounty on Garrick Padfoot — Description (Willem):**
> "Garrick Padfoot - a cutthroat who's plagued our farmers and merchants for weeks - was seen at a shack near the vineyards, which lies east of the Abbey and across the bridge. Bring me the villain's head, and earn his bounty! But be wary, <name>. Garrick has gathered a gang of thugs around him. He will not be an easy man to reach."

**Milly's Harvest — Description (Milly):**
> "A gang of brigands, the Defias, moved into the Northshire Vineyards while I was harvesting! ... If the Defias don't steal them then I fear our guards will trample them when they chase away the thugs. Please, you must help me! ... Bring me those crates! Save my harvest!"

**Investigate Echo Ridge — Completion (McBride):**
> "I don't like hearing of all these kobolds in our mine. No good can come of this."

### Opening walkthrough (first 5 player-minutes, for spawn/staging design)

1. **Spawn** on the cobble road SW of the abbey gate; the abbey tower is the compass needle visible from every point in the valley.
2. Yellow **!** over **Deputy Willem** at the gate steps → *A Threat Within* (10-second read, zero travel). Objective arrow to courtyard.
3. Walk through the wooden gate past vendor wagons (Dermot/Janos/Godric, Brother Danil) → **Marshal McBride** under the north doorway → three **!** appear: Kobold (north), Wolf (Eagan at abbey's left/N side), Defias (Willem again, unlocks at L4… but marker visible early to seed aspiration).
4. First kill target is 100 m due north: a lone **Kobold Vermin** fumbling with its candle — teach swing, candle line fires, first loot (Thin Kodo… no: *Kobold* vermin drop: Rough Vine / 4-6 copper).
5. Loop: meat + bandanas + mine all share one grassy bowl around the abbey; total walking ≤ 250 m in every direction. Classic valley is *tiny* at 1280×720 — keep the whole play space within ~180 m of the abbey steps.

---

## 6. Bestiary (in-valley, Classic)

HP scale from Classic formulas (level N humanoid ≈ 10·N·(creature-factor)); listed as build targets, tune to feel.

| Creature | Lvl | HP ≈ | Faction/Aggro | Behavior & 3D notes |
|---|---|---|---|---|
| **Kobold Vermin** | 1–2 | 60–75 | Combat, aggro 0 (defensive), wander | Squat 1.1 m humanoid, pig-snout, mangy brown fur, rag loincloth, **glowing green candle-lantern strapped to head**, wrist wrappings, tiny dagger/club (`kobold_vermin.jpg`: candle is THE silhouette cue). Pack-ish wander near mine approaches. Quotes on flee: **"Yiieeeee! Me run!"** / on aggro: **"You no take candle!"** |
| **Kobold Worker** | 3 | ~110 | Combat, aggro 0 | Same model + leather apron/mining pick; camps around Echo Ridge Mine surface (`kobold_worker.jpg`) |
| **Kobold Laborer** | 3–4 | ~120–140 | Combat, aggro 0 | Inside the mine; drops **Small Wooden Hammer** (`kobold_laborer.jpg`) |
| **Timber Wolf** | 2 | ~65–75 | Combat, aggro 0, **tameable** | Lean grey timber wolf, classic WoW wolf silhouette, L55/38 (`timber_wolf.jpg`); roam meadows north of abbey |
| **Young Wolf** | 1–2 | ~50 | Combat, aggro 0, tameable | Smaller, lighter coat; in-valley pre-Cataclysm + outside gate. Gate pairs with **Mangy Wolf** are **linked — attacking one aggroes the partner at any distance** (implement as shared tag-id assist) |
| **Mangy Wolf** | 3–4 | ~100 | Combat, aggro −1 | Patchy sickly coat (`Mangy_Wolf` wiki); road north of Goldshire |
| **Defias Thug** | 3–4 | 110–130 | Combat, **hostile (−1) in Classic**, wand-range aggro at post-Classic builds | Human thugs in **red burlap bandanas**, mismatched leather/farmer stolen gear, rusty swords/daggers, pickpocket (`defias_thug.jpg`). Drop **Red Burlap Bandana** (quest). Camp at vineyards & Garrick's shack |
| **Garrick Padfoot** | 5 | ~190 | Combat, hostile, warrior | Leader: dirt-stained tunic + bandana, broadsword, one Defias Thug companion; sometimes a **Battered Chest** near shack (`garrick_padfoot.jpg`) |
| *Riverpaw Gnoll / Hackler / Shadowhunter* | 5–9 | — | Aggressive | **Outside** valley (Crystal Lake/Hogger Hill road); gnoll hyena-men, spears/clubs, "Grrrr... fresh meat!" "More bones to gnaw on..." — roadside menace visible from south gate at most |
| *Hogger* | **11 elite** | **666** | Aggressive | Riverpaw pack leader, Hogger Hill SW. Vicious Slice + Rushing Charge. The legendary Wipe-1-5-9 mob — cameo/trivia only (sign, distant howl), do NOT put in valley |
| *Diseased Young Wolf* | 1 | — | — | **Cataclysm-era replacement (4.0.3a–4.2.0) — not Classic.** Don't model |

---

## 7. Art Direction & Palette

**Style**: WoW Classic stylized-realism — chunky readable forms, hand-painted diffuse textures (no PBR), high local contrast, zero micro-detail; everything legible as a silhouette at 30 m. Saturated but natural; nothing desaturated-grey like modern game art.

**Palette seed (task)** → **refined with ImageMagick `+dither -colors 8 -unique-colors`** on reference images:

| Role | Seed | ImageMagick evidence | Suggested final |
|---|---|---|---|
| Meadow/foliage greens | `#4a7a2e → #7fb069` | aerial/valley dark-mid olives `#3E4022` `#524E27` `#38472E`; sunlit grass `#9E935E` | base `#4a7a2e`, sunlit `#93a44b`, shadow `#31441f` |
| Roof terracotta | `#b44a2f` | `abbey_01`: **`#A85B39`** (true sampled roof) | `#b0503a` with darker `#7d3826` tile shadow |
| Abbey stone | `#b8bcc8` | `abbey_01`/aerial light: **`#BCC2C8`**, mid `#5B6060` | `#bcc2c8` lit / `#8e959f` mid / `#5B6060` shadow crevice |
| Sky | `#8fb8d8` | `abbey_01` blues: **`#718FB7`**, deep `#47699A` | horizon `#c9dcea`, zenith `#718FB7` |
| Gold trim / banners | `#c9a13c` | zone-map parchment golds `#9F902C` `#BA974C` `#735410` | trim `#c9a13c`, map frame brown `#5A340B`, parchment `#A0A089` |
| Wood/fence/soil | — | browns `#5A340B` `#735410` `#92774C` | oak `#7a5a33`, cobble `#9a968c` |

Lighting: late-afternoon key ~35° elevation, warm (≈6500 K sun tinted #ffedc4), strong dappled leaf shadows on cobble; blue ambient from sky; light golden bloom on abbey stone. Volumetric god-rays through canopy at the gate vista (matches `abbey_valley_aerial.jpg` composition exactly — use that camera: path leading to abbey framed by two big oaks, tower center).

World dressing: oaks (broad, gnarled, 4-lobed canopy cards) + pines on ridge slopes; tall grass tufts + red/white wildflowers on meadow (visible in aerial); wooden post-rails; haystacks/wagon wheels/bedrolls as prop punctuation; stone-lined river with foam at falls; vineyard trellis rows (5 long parallel rows, red barn).

---

## 8. HUD Spec (Classic 1.12, target 1280×720)

Reference images: `hud_minimap_classic.jpg` (Elwynn minimap), `hud_experience_bar.jpg` (XP strip), `hud_nameplates_original.png` / `hud_nameplates_hostile.png`, `hud_quest_log.png`. All four verified genuine Classic UI captures.

- **Player frame** (top-left, 10/10): 64×64 circular portrait (gold filigree ring) over a health bar ~140×16, deep green `#1f8a2e` (Classic player health is green); mana/apothecary bar directly below `#2a5fcc`; name strip above bar, small serif; **click-to-cast portrait** behavior.
- **Target frame**: immediately right of player frame, same bar language, portrait with grey-brown flange; raid-style level prefix "?? " for higher-level mobs.
- **Minimap** (top-right corner, ~150 px diameter circle at 720p): parchment terrain disc; **gold-filigree ring bezel**; "N" compass letter; **zone label banner above it — Classic renders lowercase-lead "Elwynn forest"** exactly as captured; circular **"+" / "−" zoom buttons** stacked on its right edge; quest-objective gold arrows on ring edge for quests in progress; player arrow white with grey outline; Q key toggles; right-click options menu.
- **Action bars**: bottom-center, two rows of 10 (36 px slots, 2 px gap), dark stone/leather slot bezels (`#3b3327` bevel, inner `#14110c`); hotkeys **1–6** (bottom bar left→right) then −=, QE…; empty slots show hollow circle; cooldown = grey radial sweep; global cooldown = faint slot flash.
- **XP bar**: full-width 8 px strip flush above action bars — **segmented** by level into notched cells, filled portion royal blue `#1e52c8`, empty black `#0b0b0b`, thin silver bevel; floating centered text **`XP: 152772/188020`** in Classic's outlined FRIZ font; the level-circle gold-trimmed notch is the "level pip" (`hud_experience_bar.jpg` matches exactly).
- **Buff/debuff row**: above action bar right side, 2 rows of 32 px icons, duration numerals bottom-right of each.
- **Bag bar**: bottom-right 6 slots. Character pane C, bag pane B, quests **L**, map **M**.
- **Chat**: bottom-left ~30% width, translucent black, tabs General/Combat; system messages red-white; combat log scroll.
- **Quest tracker**: right side under minimap, gold header "Quests", each objective white text, completed objective **green check + green text**.
- **Markers**: yellow **"!"** (available) / grey **"?"** (turn-in) / **green ✔** — 45 px, bob ±0.4 m period 1.2 s, 25% emissive glow, visible through hills.
- **Nameplates**: above hostile heads — name in red `#ff2e2e`, level prefix matching mob difficulty; health tick under name; ~19 m max distance (`hud_nameplates_hostile.png`).
- **Tooltips/dialog windows**: deep brown-purple `#20142a` → `#2c1c39` fill, 1 px gold `#c9a13c` border + outer black; quest text ivory `#f0e6c8`, objectives gold `#ffd100`, rewards yellow `#ffcc00`; accept/turn buttons stone bezels.
- **Level-up FX**: golden light pillar from feet + horizontal ring shockwave + 3-note fanfare SFX + confetti sparkles — non-negotiable milestone feel.
- **Font**: FRIZ Regular for diegetic HUD numerals/headers; serif letterspaced for quest titles in banner caps.

---

## 9. Audio Atmosphere Spec

- **Zone ambience** (`Elwynn_valley_theme` target): pastoral heroic strings + harp/lute arpeggios, gentle brass answering line — think "class village in sunlight," 60–70 bpm, D-major, with a hint of wistfulness. Classic zone themes were MIDI-lite; a small live strings sample + piano/synth hybrid keeps it honest. Fade cross: valley ↔ abbey interior (interior: soft choir pad, reverb tail 2.5 s, distant bell).
- **Nature beds**: light wind through oak leaves, birdsong (2–3 call motifs, randomized 6–14 s), river water loop louder near bridge/falls, creaking vineyard trellis wood, distant mine pick-strikes (audio foreshadow of Echo Ridge).
- **Combat**: sword swing = short metallic whoosh + ring; flesh hit = dull thud + squelch; wolf **bark-yip** (Classic wolves bark, not howl, on aggro); kobold squeak + high yelp on flee ("Yiieeeee! Me run!" VO text at minimum); Defias grunt.
- **UI ear-cons**: quest accept = bright harp gliss up; turn-in = double chime + coin cascade; objective complete = soft ting; **level-up = brassy ascending fanfare + shimmer** (~3 s); error = muted thud; bag open = canvas rustle.
- **Vo**: NPC gossip one-liners (§4) on click; mob aggro lines as subtitles if VO budget is zero — but kobold candle line MUST be audible somehow; it's the meme that built the zone.

---

## 10. Classic vs Cataclysm Myths — corrections (do NOT implement)

The Cataclysm 4.0.3a intro rewrite (and later retail maps) replaced the entire valley chain. These are frequently mistaken for Classic content — cache confirms each page is Cata+ (`{{Cataclysm}}`-era):

| Myth item | Reality |
|---|---|
| *Batch of Cookies* (Willem → Elly) | **Cataclysm 4.0.3a intro quest — NOT in Classic.** Cache file is redirect junk; quest never existed pre-4.0. |
| *Elly* (girl NPC) | Same — Cataclysm-only NPC/quest. No Elly in Classic Northshire. |
| *Wanted: Kobold Vermin* / *The Fledgling* / *Rat Catching* | Cataclysm intro chain; Classic kobold quests are the McBride trio (§5). |
| *Northshire Sheriff* | No such Classic title; Willem is a **Deputy** reporting to **Marshal McBride**. |
| Diseased (Young/Timber) Wolves in valley | 4.0.3a–4.2.0 disease event only. Classic = Healthy Young/Timber Wolves. |
| Garrick "not hostile" | Modern wiki infoboxes list aggro 0; **Classic-era line confirms hostile (−1)** — the Defias were always aggressive in Classic valley. |
| Vineyards burning with Blackrock orcs | Post-Cataclysm. Classic vineyards = green, Defias-occupied. |
| Kill counts 10 vermin / 12 laborers / 12 bandanas (mob-page texts) | Wiki **mob pages** drifted to retail values; the **quest pages** (authoritative for Classic) say **8 / 10 / 8 / 8** as tabled in §5. |
| *Report to Goldshire* gated behind "Ending the Invasion!" | That 'previous' link is retail-chain clutter; in Classic it was available once you were a "proven" volunteer (~L5). |

---

## 11. Reference Image Catalog (41 files, all downloaded & verified valid images)

All from warcraft.wiki.gg (CC BY-SA 4.0) unless noted; `https://warcraft.wiki.gg/wiki/<Page>` is the source article. "Shows" = what to copy from it.

| File | Shows | Source page (wiki.gg) | Status |
|---|---|---|---|
| map_northshire_valley.jpg | Official Classic "NORTHSHIRE" zone map — layout authority for §2 ASCII | Northshire Valley | ✔ verified |
| map_elwynn_classic.jpg | Classic Elwynn overworld map (parchment palette) | Elwynn Forest | ✔ |
| map_echo_ridge_mine.jpg | Mine micro-map, cave layout for Skirmish | Echo Ridge Mine | ✔ |
| abbey_valley_aerial.jpg | Hero camera: cobble path → abbey framed by oaks, tower, vendor wagons — match this composition | Northshire Abbey | ✔ visually inspected |
| abbey_01.jpg | Abbey N facade: rose window, lancets, bell-lantern tower, spire | Northshire Abbey | ✔ palette-sampled (`#A85B39` roof, `#BCC2C8` stone) |
| abbey_courtyard_classic.png | Courtyard, gate approach, Classic fog/light mood | Northshire Abbey | ✔ |
| abbey_main_hall.jpg | Interior vaulting, hall of arms dressing | Northshire Abbey | ✔ |
| northshire_river_falls.jpg | River source falls near abbey | Northshire River | ✔ |
| northshire_vineyards.jpg | Vineyard rows + barn, pre-Cataclysm green | Northshire Vineyards | ✔ |
| echo_ridge_mine.jpg | Mine entrance rock-cut | Echo Ridge Mine | ✔ |
| valley_north.jpg | North meadow → ridge, wolf roaming ground | Northshire Valley | ✔ palette-sampled |
| valley_east.jpg / valley_south.jpg / valley_west.jpg | Per-direction valley ground: grass, trees, paths | Northshire Valley | ✔ |
| westbrook_garrison.jpg / westbrook_road.png | W road watchtower & fenced farm road | Westbrook Garrison | ✔ |
| eastvale_camp.jpg | E road endpoint logging camp | Eastvale Logging Camp | ✔ |
| goldshire.jpg | Zone-exit destination village (Report to Goldshire) | Goldshire | ✔ |
| kobold_vermin.jpg | L1 kobold: candle-helmet, snout, loincloth | Kobold Vermin | ✔ visually inspected |
| kobold_worker.jpg / kobold_laborer.jpg | Apron/pick variants, mine interior context | Kobold Worker / Laborer | ✔ |
| timber_wolf.jpg / young_wolf.jpg | Wolf silhouettes & coats | Timber Wolf / Young Wolf | ✔ |
| riverpaw_gnoll.jpg | Gnoll reference (out-of-valley) | Riverpaw Gnoll | ✔ |
| hogger.jpg | Hogger likeness (trivia cameo only) | Hogger | ✔ |
| defias_thug.jpg | Red bandana, stolen-gear thug | Defias Thug | ✔ |
| garrick_padfoot.jpg | Garrick model for the L5 bounty | Garrick Padfoot | ✔ |
| npc_marshal_mcbride.jpg npc_deputy_willem.jpg npc_eagan_peltskinner.jpg npc_milly_osworth.jpg npc_brother_neals.jpg npc_priestess_anetta.jpg npc_llane_beshere.jpg npc_ashley_blank.jpg | NPC likenesses for §4 roster | respective NPC pages | ✔ |
| hud_minimap_classic.jpg | **VERIFIED**: genuine Classic minimap — gold ring, "Elwynn forest" banner, N, +/− zoom | User interface | ✔ inspected — KEEP |
| hud_minimap_wotlk.png | **VERIFIED genuine WoW UI** (Orgrimmar, WotLK-era: clock 11:28 + calendar button). Use as contrast: Classic 1.12 minimap has NO clock/calendar buttons | User interface | ✔ inspected — KEEP (era-diff reference) |
| hud_experience_bar.jpg | **VERIFIED**: segmented blue XP strip, "XP: 152772/188020" | User interface | ✔ inspected |
| hud_nameplates_original.png / hud_nameplates_hostile.png | Nameplate font/color/tick language | Nameplate | ✔ |
| hud_quest_log.png | Quest log parchment layout, reward column | User interface | ✔ |

---

*End of Phase-1 reference bible. Grep-able ground truth: quest IDs 783, 7, 15, 21, 5261, 33, 18, 6, 3903, 3904, 3905, 54 · quote keys "You no take candle!", "Yiieeeee! Me run!", "I hope you strapped your belt on tight".*
