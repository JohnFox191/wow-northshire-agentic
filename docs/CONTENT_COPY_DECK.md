# CONTENT COPY DECK — CD1 QA vs SHIPPED (v0.1-playable, 838b701)

QA pass: 3rd dispatch. Method: grep-driven substring diff of shipped strings against `/tmp/opencode/nsr` cache + `docs/LORE_AND_REFERENCES.md` (the reference bible — wiki cache quest pages contain **no offer/completion prose**, only empty `Completion==` headers, so lore §4/§5 quotes are the true canon source; verified per-file with awk extraction).
Scopes: `src/data/{quests,npcs,items,spawns,layout}.ts`, `src/quests/QuestSystem.ts`, `src/combat/{Combat,Loot,FloatingText}.ts`, `src/ui/{Hud,Minimap,BootCard}.ts`, `src/ui.css`.
Legend: **CANON-OK** = shipped byte-matches canon (modulo `<class>/<race>/<name>` placeholders + escaped apostrophes) · **DRIFT** = contradicts canon/D5 · **PARA/[A]** = authored, no canon in cache → acceptable.

## 1) QUESTS ×12 (`src/data/quests.ts`)

| # key | title | offer 1st sentence | goal line | completion 1st sentence | XP/money/rewards vs §5 | status |
|---|---|---|---|---|---|---|
| a_threat_within (783) | A Threat Within ✓ | `I hope you strapped your belt on tight, young <class>, …` q:26 — **CANON-OK** (lore:167 exact) | `Speak with Marshal McBride at Northshire Abbey.` q:27 PARA | `Ah, good. Another volunteer. …` q:30 — **CANON-OK** (lore:171 exact) | 40xp ✓ / 0c ✓ / — ✓ (rep +50 unimpl, global note) | CANON-OK |
| kobold_camp_cleanup (7) | ✓ | `Your first task is one of cleansing, <name>.` q:39 **CANON-OK** | `Kill 8 Kobold Vermin in the woods north of the abbey.` q:40 — wiki: "Kill 8 Kobold Vermin, then return to Marshal McBride." PARA ✓ count 8 ✓ | `Well done, citizen.` q:44 **CANON-OK** | 170 ✓ / 25c ✓ / — ✓ | CANON-OK |
| investigate_echo_ridge (15) | ✓ | [A] q:53 — no cache offer exists → OK | `Slay 10 Kobold Workers at Echo Ridge Mine.` q:54 PARA ✓ count 10 ✓ | `I don't like hearing of all these kobolds in our mine.` q:58 **CANON-OK** | 250 ✓ / 40c ✓ | CANON-OK |
| skirmish_at_echo_ridge (21) | ✓ | [A] q:68 (no cache offer) | `Kill 8 Kobold Laborers inside Echo Ridge Mine.` q:69 PARA ✓ count 8 ✓ | [A] q:73 (no cache completion) | 450 ✓ / **+100c additive** / Outfitter's Belt·Boots·Gloves ✓ (real item names; bible shorthand "Outfitter Belt") | OK + money-add note |
| eagan_peltskinner (5261) | ✓ | [A] q:82, built from canon direction "around the side of the abbey, to the left" ✓ | `Speak with Eagan Peltskinner, north of Northshire Abbey.` q:83 PARA | [A] q:86 | 85 ✓ / 0 ✓ | OK |
| wolves_across_the_border (33) | ✓ | `I hate those nasty timber wolves! …` q:96 **CANON-OK** (lore:178) | `Bring 8 pieces of Tough Wolf Meat to Eagan Peltskinner.` q:97 = wiki objective form ✓ | `You've been busy!` q:101 **CANON-OK** | 170 ✓ / **+250c additive** / Soft **Fur-Lined** Shoes ✓ Wolfskin Bracers ✓ | CANON-OK |
| brotherhood_of_thieves (18) | ✓ | `Recently, a new group of thieves …` q:114 **CANON-OK** (lore:182) | `Bring 8 Red Burlap Bandanas to Deputy Willem.` q:115 ✓ wiki form, **need:8 ✓ (mob-page 12 correctly avoided)** | [A] q:119 (no cache completion) | 360 ✓ / **+750c additive** / Militia Dagger·Hammer·Shortsword·Warhammer·Quarterstaff ✓ per bible | CANON-OK |
| bounty_garrick_padfoot (6) | ✓ | `Garrick Padfoot - a cutthroat who's plagued our farmers and merchants for weeks - …` q:129 **CANON-OK** (lore:185, hyphen-not-dash preserved) | `Slay Garrick Padfoot and bring his head to Deputy Willem.` q:130 PARA | [A] q:133 | 340 ✓ / **+1000c additive** / Tapered Pants · Layered Tunic · Ensign Cloak ✓ | CANON-OK |
| milly_osworth (3903) | ✓ | [A] q:142 | `Speak with Milly Osworth at her wagon.` q:143 PARA | gossip [V] q:146 **CANON-OK** (lore:107) | 35 ✓ / 0 ✓ | OK |
| millys_harvest (3904) | ✓ | `A gang of brigands, the Defias, …` q:155 **CANON-OK** (lore:188, ellipses preserved) | `Bring 8 crates of Milly's Harvest back to Milly Osworth.` q:156 PARA ("back" added) | [A] q:160 | 180 ✓ / **+250c additive** / — ✓ | CANON-OK + item-name P0-2 |
| grape_manifest (3905) | ✓ | [A] q:170 | `Deliver the Grape Manifest to Brother Neals at the bell tower.` q:171 ✓ | `Let's see here... Oh my!` q:174 **CANON-OK** (lore:108) | 360 ✓ / **+750c additive** / Latched Belt · Wine-Stained Cloak ✓ | CANON-OK |
| report_to_goldshire (54) | ✓ | [A] q:186 | `Carry Marshal McBride's Documents south past the gates to Goldshire.` q:187 PARA ✓ | [A] q:190 — **cache HAS canon: `You are dismissed, <name>.`** (Report_to_Goldshire.txt say-line) → **P1-1** | 230 ✓ / **+1200c additive** / choices = Shield, Jacket, Chainmail, **Barrel** — bible row 158 = Shield/**Trousers**, Jacket, Chainmail, or **Longstockings** **+** Barrel → **P1-2** | DRIFT ×2 |

Offer/completion tally: 6 offers + 6 completions CANON-OK exact; every `[A]` tag verified to have **no** cache alternative except report_to_goldshire completion. XP: 12/12 match §5. Money: 25c/40c exact where §5 lists copper; §5 Rewards column lists **no money** for 8 quests where shipped adds copper (additive `[A]` — harmless, one global note). Rep (§5 col "+50/+250/…") **not implemented** — out-of-scope by design, recorded.

## 2) NPCs shipped (`src/data/npcs.ts`) — 10 spot verbatim greps + coords

| id | name | title (canon source) | coord source vs layout | quote status |
|---|---|---|---|---|
| willem | Deputy Willem | none ✓ (lore:104 has none) | ABBEY.gate+off ✓ (lore gate ~48.5/42.6) | **VERBATIM** n:22 (lore:104) |
| mcbride | Marshal McBride | `Military Quartermaster` — **not in §4** (says "commands abbey garrison"; "(Douglas)") → P2 flavor | ABBEY.northDoor ✓ (lore: "near north door of nave") | **VERBATIM** n:33 (lore:105, first half of his line) |
| eagan | Eagan Peltskinner | none ✓ | LANDMARKS.eagan ✓ | **VERBATIM** n:44 (lore:106) |
| milly | Milly Osworth | role:'farmer' ✓ | LANDMARKS.millyWagon ✓ | **VERBATIM** n:55 (lore:107) |
| neals | Brother Neals | `Storeroom Keeper` ✓ (lore:108 prose) | ABBEY.bellTower ✓ | completion-line **VERBATIM** n:65; second line n:67 tagged `[V] wiki` but is a **paraphrase** of lore:92 route quote → retag [A] or swap real text = P1-4 |
| llane | Llane Beshere | `Warrior Trainer` ✓ (vanilla shows trainer titles) | LANDMARKS.llanePorch ✓ | **VERBATIM** n:100 (lore:112, `--` preserved) |
| ashley | Ashley Blank | `Hunter Trainer` ✓ | **hardcoded {24,−12}** — lore ~50.5/41 by pickets ✓ plaus., hygiene P2 | **VERBATIM** n:109 (TCG quote, lore:113) |
| falkhaan | Falkhaan Isenstrider | `Traveler` ✓ | LANDMARKS.falkhaan ✓ | core **VERBATIM** (Rest_and_Relaxation.txt ✓); shipped adds `Aye, ` lead-in + invented Farley tail sentence → P3 nit |
| anetta | Priestess Anetta | `Priest Trainer` ✓ | **hardcoded {7.5,3}** hygiene P2 | [A] ✓ |
| drusilla | Drusilla La Salle | `Warlock Trainer` ✓ | ABBEY.graveyard ✓ | [A] ✓ |

Roster complete for §4 in-valley NPCs (trainers x8, vendors x4, quest givers x5, Falkhaan, McBride). Pets: `NPC_PETS` = Adele + Yelper; **lore:113 third pet `Wilson` MISSING** → P2 (one-line data add). Guards/wounded: `Stormwind Infantry` ✓, wounded never quest-givers ✓ per D9.

## 3) CHAT PATTERNS shipped vs classic `[derived]`

| shipped emit | file:line | template | vs Classic pattern (derived — no cache UI text) | status |
|---|---|---|---|---|
| quest accept | QuestSystem.ts:152 | `${title} accepted.` | vanilla prints `Quest accepted.`; title-lead is a readability enhancement | OK [derived] |
| quest turn-in | QuestSystem.ts:175,425 | `${title} completed.` | vanilla `Quest complete.` → acceptable | OK |
| objective done | QuestSystem.ts:223 | `${o.text} ${have}/${need} completed.` → "Kobold Vermin slain 8/8 completed." | vanilla joins objective+count with a **colon**: "Kobold Vermin slain: 8/8 completed." | **P1-3 (one-char format)** |
| quest reward | QuestSystem.ts:189 | `You receive ${xp} XP${ and ${fmtSilver}c}` → "…170 XP and 25s." | vanilla: `You receive 170 experience.`; money long-form "25 Silver" | P2 ("XP"/"25s" abbrev not Classic) |
| loot money | Loot.ts:50 | `You receive ${fmtMoney}.` | vanilla `You receive N Copper.` ✓ shape | OK |
| empty corpse | Loot.ts:137 | `Empty.` | vanilla "This corpse is looted already"/no-message | OK [derived] |
| loot title | Loot.ts:143 | `Loot: ${name}` | Classic header = mob name only | P3 |
| too far / died / level / auto-attack | Combat.ts:243,459,639,540 | `You are too far away.` / `You have died.` / `You are now level N.` / `Auto-attack on.` | all match or plausibly match 1.12 system strings ✓ | CANON-OK/derived |

## 4) MOB VOICE (`src/data/spawns.ts`)

| mob | aggro shipped | flee shipped | canon | status |
|---|---|---|---|---|
| kobold_vermin :65 | `You no take candle!` | `Yiieeeee! Me run!` | Kobold_Vermin.txt `{{Text\|say}}` exact ×2 | **CANON-OK** ✓ |
| kobold_worker :73 | same ✓ | same ✓ | Kobold_Worker.txt ✓ | **CANON-OK** |
| kobold_laborer :84 | same ✓ | same ✓ | Kobold_Laborer.txt ✓ | **CANON-OK** |
| flee fallback Enemy.ts:362 | — | `Yiieeeee! Me run!` | ✓ | CANON-OK |
| defias_thug :111 | `That's what ya get!` | — | **not in cache**; cache canon say exists: `This land belongs to the Defias Brotherhood now!` | **DRIFT P0-3** |
| garrick_padfoot :122 | `For the People's Brotherhood!` | — | Garrick_Padfoot.txt has no say-lines → [A] | OK |
| wolves/bears | none | none | beasts don't speak ✓ | CANON-OK |

## 5) HUD / UI STRINGS

- **Zone label**: shipped **`'Elwynn forest'` lowercase-lead ✓ confirmed** at Minimap.ts:106 + :125 default. `#zone-label` (ui.css:117) has **no `font-variant: small-caps`** → renders literal lowercase-f. Classic renders via FRIZ font small-caps ("Elwynn **F**orest" both leads tall). P2: add small-caps or ship `Elwynn Forest`.
- **XP format**: Hud.ts:147 `XP: 0/400`, :295 `XP: ${n}/${max}`, :294 `Level ${n} — experience banked` [derived] (Classic bar has no text) — OK; optional polish: "Experience".
- **Ability names** (Combat.ts:22–27): `Auto-Attack · Charge · Heroic Strike · Intimidating Shout · Rend · Healing Aid`. **D5 STATUS = NOT APPLIED**: ruling renames `Healing Aid` → **`Bandage`** (real 1.12 ability name; desc already says "Bandage your wounds"). → **P0-1**.
- **Death overlay** (Hud.ts:192–193): `You have died.` **CANON-OK (Classic exact)** + sub `The Light still flickers. Deputy Willem would like a word with you regardless.` [A, tone ✓]; respawn `The Light returns you to the abbey gate.` Combat.ts:482 [A ✓].
- **Boot card lore tip** (BootCard.ts:28, quoted): `“I hope you strapped your belt on tight, young Warrior, because there is work to do here in Northshire. And I don't mean farming.” — Deputy Willem` — strong, canon quote, curly double-quotes intentional; `young Warrior` hardcode fine (Warrior-only demo). Keep. SHIP.
- **End-card copy** (QuestSystem.ts:382–387, quoted): `NORTHSHIRE VALLEY` / `— Elwynn Forest —` / body: `Northshire Valley — secured. The kobolds are broken at Echo Ridge, the wolves are thinned, and the Defias have learned what a volunteer of the Light carries in his fist. Marshal Dughan awaits in Goldshire, and he will want every word of your report.` + `Thank you for playing the demo. <McBride completion>`. Body sentence 2 runs purple; DRAFT Classic-voice alt (≤20 words): **"The kobolds are broken, the wolves thinned, the Defias scattered. Goldshire has word of every threat in this valley."** (19w) — P3 optional.
- Boot key rows (BootCard.ts:35–39), endcard `You receive:` (QuestSystem.ts:401): fine.

## 6) ITEMS (items.ts) vs lore reward spellings

CANON-OK: Tough Wolf Meat · Red Burlap Bandana · Garrick's Head · Small Wooden Hammer (lore:211 laborer drop ✓) · Outfitter's Belt/Boots/Gloves · **Soft Fur-Lined Shoes** (hyphen ✓) · Wolfskin Bracers · Militia Dagger/Hammer/Shortsword/Warhammer/Quarterstaff · Tapered Pants · Layered Tunic · Ensign Cloak · Latched Belt · Wine-Stained Cloak · Pikeman Shield · Pikeman Trousers · Goldshire Heavy Jacket · Deputy's Chainmail · Innkeeper's Longstockings · Northshire Barrel.
**DRIFT (P0-2)**: items.ts:9 `millys_harvest` name = `Milly's Harvest` — quest item canon + shipped objective both say **`Crate of Milly's Harvest`**.
[A]: `Candle-Singed Pelt` (id kobold_scalp) — invented drop-name (lore §8 lists vermin drop "Rough Vine"); acceptable flavor, P3.
Dead data: `pikeman_trousers` + `innkeepers_longstockings` defined but in **no rewardChoices** — evidence for P1-2.

## 7) DRIFT SECTION — myth / counts / apostrophes audit

- **Cata-myth strings**: `grep -w "Batch|Elly|Sheriff|Diseased"` + `"Cookies"` → **ZERO shipped** (only code artifacts: `Batch` class, `belly`, `wellX`). Batch_of_Cookies / Elly / Sheriff McGowan / Diseased Young Wolf never entered strings. ✓ EXPECTED NONE — CONFIRMED.
- **Kill-count drift**: shipped objectives (quests.ts:35/49/63/106) = **8 / 10 / 8 / 8** ✓ per §10 myth correction; mob-page retail values 10 vermin / 12 laborers / 12 bandanas appear nowhere in shipped need-values. ✓ CLEAN.
- **Apostrophes**: `grep ’ src/` → **0 curly apostrophes**; all shipped strings straight `'` (escaped in TS). Curly **double** quotes only at BootCard.ts:28 (intentional citation styling). ✓ CLEAN.

## DRIFT COUNTS

| severity | count | items |
|---|---|---|
| P0 | 3 | D5 rename; crate item name; Defias aggro line |
| P1 | 4 | Report completion canon line; Report reward-choice list; objective colon; Neals [V]-tag lie |
| P2 | 6 | zone small-caps; Wilson pet; "XP"/"25s" abbrev; McBride title; 2 hardcoded trainer coords; rep-system absence (recorded, not a string) |
| P3/nit | 3 | Falkhaan lead-in; loot title `Loot:`; endcard sentence-2 (alt drafted) |

## GREP-PACK — 20 fixed canon strings (must hit post-fix)

```
I hope you strapped your belt on tight        Your first task is one of cleansing
Ah, good. Another volunteer                   Well done, citizen
I don't like hearing of all these kobolds     I hate those nasty timber wolves!
Bring me tough wolf meat                      You've been busy!
Recently, a new group of thieves              Bring me the bandanas they wear
Garrick Padfoot - a cutthroat                 Bring me the villain's head
A gang of brigands, the Defias                Bring me those crates! Save my harvest!
Let's see here... Oh my!                      Crate of Milly's Harvest            (post P0-2)
This land belongs to the Defias Brotherhood now!  (post P0-3)
You no take candle!                           Yiieeeee! Me run!
You have died.
```

## VERDICT: **SHIP-WITH-FIXES**

Copy is overwhelmingly canon-clean: 6/12 offers + 6/12 completions verbatim-exact, all 12 XP values exact, all reward spellings exact (incl. Fur-Lined hyphen), zero Cata-myth strings, kill counts correct, apostrophes straight. P0 list for GV1 (message strings only, conflict-free):

1. **P0-1** `src/combat/Combat.ts:27` — `name: 'Healing Aid'` → `name: 'Bandage'` (D5 ruling unapplied; Bandage is the real 1.12 ability).
2. **P0-2** `src/data/items.ts:9` — `name: "Milly's Harvest"` → `name: "Crate of Milly's Harvest"`.
3. **P0-3** `src/data/spawns.ts:111` — defias_thug `aggroLine: 'That\'s what ya get!'` → `'This land belongs to the Defias Brotherhood now!'` (cache-canon).
4. (P1-2, also string-list-only) `src/data/quests.ts:182-183` — Report rewardChoices → `pikeman_shield, pikeman_trousers, goldshire_jacket, deputies_chainmail, innkeepers_longstockings`; keep `northshire_barrel` as automatic extra if the code path allows.

GV1 can apply 1–3 as three one-line string edits with zero merge risk.
