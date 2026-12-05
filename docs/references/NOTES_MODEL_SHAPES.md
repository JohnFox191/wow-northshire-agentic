# NOTES_MODEL_SHAPES.md — Character Render → Low-Poly Build Specs
**Explorer intel for `entities/builders/*.ts` — Phase 5 refinement pass.**
Researched by explorer subagent, 2026-12-05. Source: warcraft.wiki.gg (MediaWiki API, UA `Mozilla/5.0 (X11; Linux x86_64) research-agent`), images under wiki fair-use; text under CC-BY-SA.

## How to read this doc
- **[M] measured** — pixel-derived from a render/screenshot here via ImageMagick + Python color-mask ASCII dumps (head/shoulder/feet rows located on a labelled color-class grid, then median-hex crop samples). The wiki's "NPC renders" are **in-game screenshots with busy backgrounds**, so silhouette ratios carry ±10–15 % uncertainty; hexes from median crops are solid.
- **[D] derived** — no clean render existed; spec reconstructed from wiki text, the local reference set, and known WoW Classic model conventions. **Treat [D] numbers as the default; override only with better evidence.**
- Units: builder should work in **head units (HU)**: define adult human total height = 1.0; report all parts as fractions of total.
- Confidence tags are per line. All hexes are `#rrggbb` sampled from pixels; project palette (`src/data/palette.ts`) equivalents noted where they already exist.

### New render set downloaded this pass (`docs/references/models/`, ≤200 KB each)
See catalog at bottom §CATALOG. Nothing already local was re-fetched (Marshal McBride, Willem, Milly, Eagan, Neals, both kobolds, young/timber wolf, Defias were all verified present in `docs/references/`).

---

## 1. HUMANOID BASE — human male/female (`builders/Humanoid`)

Vanilla char-creation **model sheets** exist and are in the set: `sheet_human_male_hairstyles.jpg` (2000×438, **11 head/shoulder busts in a row**, warm-brown char-screen background) and `sheet_human_female_hairstyles.jpg` (820×1440, **grid of ~4×5 ≈ 19–20 busts**, near-black background). These are the real head-shape/hair-mass references.

| Spec | Value | Basis |
|---|---|---|
| Total height | 6.0 HU male, 5.6 HU female | [D] Classic heroic-human convention; screenshots consistent |
| Head (skin only) | 0.167 H male, 0.18 H female; shape: **rounded-box** — flat-ish brow, wide jaw, stylized "chunky" skull (head is ~1.15× as tall as wide) | [D]+sheets [M] |
| Head + helmet variant | 0.22–0.26 H (guards) | [M] guard render: helm-top→chin ≈ 1/4 of figure |
| Shoulder width | male 1.9 HU (≈0.32 H), female 1.4 HU | [D] — WoW males are very wide, deltoid pads |
| Waist | 1.2 HU male; hips ≈ shoulders ×0.85 female | [D] |
| Hair mass | read off the sheet: male = cap-hugging volumes, 3 silhouettes to implement: **short brush, medium swept, long man-bun/ponytail**; brown tones dominate the sheet [M: sheet is brown-dominant]. Female = 19 styles but **4 silhouette families** cover them: bun-up, braid-back, bob, long-fall | [M] sheets |
| Leg | thigh 0.55 HU, shin 0.55 HU; feet row at ~0.03 H off ground | [D] |
| Arm | upper 1.0 HU length; forearm tapers ×0.85; arms hang to mid-thigh | [D] |
| Skin base | light tan `#d9a066` (project `PAL.skin` ✓); render face samples cluster warm `#c98d5e`–`#e8c090`, shadow `#8a6a4e` | [D]/screens |
| Idle | stand feet ~1 HU apart, arms loose, **slight contrapposto weight shift**, loop ~0.5 Hz breathing | [D] |

**Head build cheat:** low-poly = 8-segment skull sphere + separate jaw box. Hair = 1–3 extruded "lob" meshes in hair color — at our poly budget the hair *silhouette* (the sheet families) matters more than strands.

---

## 2. STORMWIND GUARD / STORMWIND INFANTRY (`builders/Humanoid`, variant `guard`)
Renders: `model_stormwind_guard.jpg`, `model_stormwind_infantry.jpg` (Northshire/Westfall garrison guards — wiki confirms the "Stormwind Guard" is the *organization* patrolling Elwynn; same model reused as Northshire infantry).

- **Silhouette [M]:** guard render figure reads ~1:3.8 head-unit *because* helm + gorget + pauldrons swallow the head — i.e. **armored figures must read top-heavy**, not because humans are 4 heads. Infantry shot: head+helm ≈ 15 % of height, pauldron line is the widest row → build: helm block + V-shaped cream chest, legs straight, no stance width (they stand *at attention*, wiki: towers/patrols).
- **Head [M]:** simple round helm (no plume visible), steel face-shadow `#8f9faa` (sampled helm/face zone).
- **Torso [M]:** **mail barrel** — near-cylindrical chest, slight taper; the chest zone medians read slate-blue `#515662` (mail over blue), deep blue `#2f457c` (blue mask median = tabard/under-armor blue), infantry chest zone `#888581` gray-steel with cream `#e0d3b9`-class tabard patches (`PAL.stormwindBlue` + `PAL.ivory` cover these).
- **Lower body [M]:** sampled dark indigo `#37354b` (blue cloth chausses) + warm tan `#aa8448` (boot/belt band, earlier band scan) → boots/belt leather brown `#8a6a3e`.
- **Palette:** mail `#515662` | tabard blue `#2f457c` (use `PAL.bannerBlue 0x2f4e9c`) | tabard/trim cream-ivory | belt/boots `#8a6a3e` | helm steel `#8f9faa`.
- **Props (silhouette-critical):**
  1. **Chest tabard** — blue/white panel down the front center, gold trim edge (lion crest optional at our distance). [M]
  2. **Large tower/kite shield** on back or left arm (guard render's wide blob = raised shield; wiki images folder also has `Inv shield 04` Stormwind crest). [M]
  3. Shortsword/mace right hip. [D]
- **Animation:** stand-at-attention idle, slow 4-step patrol walk, no weapon-readied sway.

## 3. DEPUTY WILLEM (`builders/Humanoid`, npc id `willem`) — local `npc_deputy_willem.jpg`
- Wiki [text]: human soldier of the Stormwind Army, reports to McBride, vanilla: **"stood straight in front of the garrison"**, deals with Defias. Vanilla quests: first contact for the Defias chain (Brotherhood of Thieves giver).
- **From local screenshot [M-ish]:** figure mid-frame; torso rows show **light cream top over steel** (bright chest patch), dark navy/blue lower rows, brown boots bottom. Warm gray-cream head patch above = brimmed hat + face.
- **Spec [D]:** same armor kit as guard (mail barrel, blue/white trim) but **no helm**, and instead: **wide-brim brown campaign/deputy hat** (`#5a4a33`), **badge/crest on chest**, brown sword belt with gold buckle (`PAL.goldTrim 0xc9a13c`). Legs dark blue. Boots brown.
- **Stance [text+M]:** bolt-upright, feet together, in front of Westbrook Garrison gate — *the* straight-standing guard.
- **10-second ID:** brown wide-brim hat + gold chest badge, ramrod posture.

## 4. MARSHAL McBRIDE (`builders/Humanoid`, npc id `mcbride`) — local `npc_marshal_mcbride.jpg`
- Wiki [text]: Marshal Douglas McBride, commander of the Abbey garrison; kobold panic driver ('Investigate Echo Ridge' chain).
- **From local screenshot [M-ish]:** portrait shot, figure dominated by **dark navy/near-black mass with gold vertical trim lines** (sample: navy `#0b0f2e`, near-black armor `#15151e`, cream `#e0d3b9`, gold `Y` cells flanking torso rows). Head zone: light-skin patch + dark. Dark, heroic bulk, gold-edged tabard/cloak.
- **Spec [D]:** bulkier than a guard — shoulder pads 2.2 HU, **dark blue tabard with gold trim + shoulder cape** (red historically, but the render reads dark navy w/ cream — use navy cape with gold clasp), **huge grey handlebar mustache** (his one non-negotiable feature), short helm *off* in vanilla (bare head + mustache).
- **Palette:** armor dark steel `#15151e`→`#2c2c33`, tabard navy `#0b0f2e` (project `PAL.militiaRed` optional for cape if we want the classic red; render says navy/gold [M]), trim `#ffd100`, skin `#d9a066`, mustache light grey `#cfc8bd`.
- **Stance:** wide heroic idle, hands on hips/resting on pommel; garrisons yard.
- **10-second ID:** white mustache + gold-trimmed dark cape.

## 5. BROTHER NEALS & monk/priest class (`builders/Humanoid`, variant `monk`)
- Wiki [text]: manages Abbey food/wine stores; **found in the uppermost room of the Abbey, enthusiastically tasting his own wine** ('Grape Manifest', lvl 4).
- **Spec [D]:** brown-grey **A-line robe** — flares from chest to floor (silhouette triangle), hood down, **tonsure/bald crown + grey ring beard**, simple rope belt. Robe base `#6e6a5f` (already `PAL.monkRobe` ✓), shadow `#4c4a42`, cream under-collar.
- **Animation:** stand + periodic **drink-sip gesture** (arm-to-head loop) — cute nod to the lore.
- **10-second ID:** brown robe triangle + bald head + grey beard.

## 6. WOUNDED TRAINEE (`builders/Humanoid`, variant `wounded`) — `model_wounded_trainee.jpg`
- Wiki [text]: **"added in patch 4.0.3a"** — i.e. *Cataclysm-era*, wounded humans **lying/kneeling throughout the ground floor of the Abbey** (training injuries / later orc attacks); quest 'Healing the Wounded'. So: optional ambience entity, *not* a vanilla quest-giver.
- **From render [M]:** multi-figure abbey-interior shot; several **low blobs at floor level** (lying/sitting poses) with crimson/bandage tones sampled earlier: blood-red `#73243b`, bandage pink-grey `#996e7d`, dark ground `#0c090f`, tan skin `#d2a9b3`(lighted) — confirms red-bandaged bodies on dark floor.
- **Spec:** same male body in **tattered gambeson (leather taper silhouette, no pauldrons, torn hem)**, **kneeling-sit or flat-lying pose**, white-bandage wraps on head/arm with one red stain patch, one arm propping. Animation = idle "sit wince" (slow torso bob) — no walk.
- **10-second ID:** a body on the ground inside the Abbey (pose IS the identity).

## 7. MILLY OSWORTH (`builders/Humanoid`, female civil.) & EAGAN PELTSKINNER (`builders/Humanoid`, male civil.)
- Wiki [text]: Milly — owner of Northshire Vineyards, overrun by Defias (then orcs), "looking for anyone willing to help salvage from the burning vineyard"; vanilla lvl-4 quest 'Milly Osworth' + harvest chain. Eagan — pelt hunter just north of Abbey entrance; 'Eagan Peltskinner' + 'Wolves Across the Border' (8× Tough Wolf Meat).
- **Milly [D]:** middle-aged female, work-dress silhouette (fitted bodice + A skirt to ankles), apron with front pocket, head kerchief or low bun (female sheet "braid-back" family), earthy colors: dress `#7a6b4f`, apron cream `#d8cdb2`, skin `#d9a066`. Gesture: wringing hands / pointing to vineyard.
- **Eagan [D]:** burly trapper — leather taper torso with **fur mantle across shoulders**, pelts/ropes on belt, cap + stubble beard; browns: leather `#6b5138` (`PAL.bark`), fur `#8a744e` (`PAL.dirt`), boots dark.
- **10-sec ID:** Milly = apron + kerchief near burning vineyard; Eagan = fur mantle + pelt bundle by the road.

## 8. KOBOLDS (`builders/Kobold`) — locals `kobold_worker.jpg`, `kobold_vermin.jpg`, `kobold_laborer.jpg` + wiki
- Wiki [text]: Worker = Echo Ridge Mine mob ('Investigate Echo Ridge', slain×10), quotes **"You no take candle!"**, **"Yiieeeee! Me run!"**; Vermin = candle-carrying variant near mine mouth; Laborer = pick/sack carrier.
- **Silhouette [M-ish, local shots]:** vermin close-up: head+ears = ~40 % of visible blob; **snout protrudes forward with light tip** (light-tan `L` cells at snout, `#d9b58a`-class), ears flare sideways; body mass tiny and hunched. Worker: torch-lit scene, body hunched under torch glow, small (~1/2 frame at close camera).
- **Spec:** total 0.55 H (≈1.2 m = "half a human"); **head 0.30 of own height** (child/big-eared proportions); head = snout-wedge + dome, **two triangular ears** sticking out sideways (biggest read), big round eyes; **thin limbs** (arms/legs 0.25 head-thickness), long tail thin whip, hunched spine curve.
- **Colors [M]:** body fur brown `#633b21`, face/ear inner warmer `#685139`→tan snout `#b08b57`; underbelly lighter; project `PAL.koboldFur 0x8a6f4d` sits slightly light — nudge toward `#6f5636`. Torchlit samples skew pink `#b88b81` — ignore (firelight).
- **Props:** Vermin: **stubby candle in paw** (small cylinder + flame billboard) — *the* prop for the quote; Worker/Laborer: **mining pick over shoulder**, some carry a navy sack — the worker shot has a solid dark-navy `#2b3a5c`-class blob mid-torso = carried sack/loot [M, uncertain use].
- **Animation:** scuttle-run (fast feet, body bob), idle = nervous head twitch; **flee behavior: tail-flag + sprint away on ≤30 % HP** (the wiki quote is literal).
- **10-second ID:** candle in paw (Vermin) / pick + hunch — tiny brown big-eared dog-gremlin.

## 9. WOLVES (`builders/Wolf`) — locals `young_wolf.jpg`, `timber_wolf.jpg` + `model_mangy_wolf.jpg`
- Wiki [text]: Young Wolves live **just outside the Northshire gate**, paired with a Mangy Wolf; **pair-linked aggro across any distance**; Eagan bounty = 8 wolf meats. Timber wolves roam inside the valley in vanilla.
- **Silhouette reads [M]:** young wolf faces camera-ish: **head held high, ears pricked (top ~15 % of its height), cream chest ruff below jaw**, back line flat, legs thin. Mangy: strict side view head-left — withers ≈ 0.62 of its frame height; **back gray, belly/flank lighter**, rump tuft; patchy/rough coat implied. Timber: side view filling frame, warm-tawny.
- **Spec:** standing human-side scale: shoulder height 0.55 HU (dog reaches adult knee); **head 0.20 of body length**, muzzle wedge 40 % of head, ears **triangular, erect, angled out ~15°** (Classic Wolves have very pricked ears), tail low-slow-curve bushy (not curl-spic), chest ruff = lighter fur triangle.
- **Colors [M]:** young wolf body gray-tan `#93817b`, chest cream `#cfb7bb` (use `PAL.wolfGray 0x8b8e93` ✓, cream `#e3d5bb`); mangy back slate `#7b8285`, belly `#878f8d` (greyer, darker, mottled); timber tawny-olive `#aca959` (sunlit) → use warm `#8a7548` base with grey mask. Dark tips: ears/muzzle near-black `#2a2a2a`.
- **Animation:** idle ears-swivel, trot gait with spine flex, **howl pose (head-up) on aggro**, pounce lunge as attack.
- **10-second ID:** pricked ears + cream chest ruff; pair with a smaller pup variant (Young) or scruffy grey (Mangy).

## 10. DEFIAS THUG (`builders/Defias`) — local `defias_thug.jpg` + wiki
- Wiki [text]: vineyard mob ('Brotherhood of Thieves': collect **12× Red Burlap Bandana** — the literal drop = his headgear; also 'Milly's Harvest' obstacle). Quotes: **"I see those fools at the Abbey sent some fresh meat for us."**, **"This land belongs to the Defias Brotherhood now!"**. Drops pitted shortsword.
- **Silhouette [M]:** head zone reads **rust-red mass on top** (`#9c5035` bandana, red-dominant rows 2–8) with face slit under (light skin cells); torso is a **dark near-black/leather column** (`#59360f`-dark sample, `N` cells rows 20–36) against warm forest; nothing shiny — matte, hunched-shoulders bandit stance, arms loose with dagger/desynced sword.
- **Spec:** male body, **leather taper** silhouette (narrow waist, no pads), dark leather gambeson `#3b2f22`–`#59360f`, **red burlap bandana tied over the brow/half-face, long knot tail hanging at the side** (the knot tail must be geometry or a billboard — it's the silhouette signature), shoulder satchel strap (X or single), rolled cuffs.
- **Colors:** bandana rust-red `#9c5035` → use project `PAL.bloodBandana 0xa83232` ✓ (slightly hotter than sample; keep for recognizability), leathers `#4a3521`, boots wraps dark, skin `#c98d5e`.
- **Animation:** lean/idle swaying, knife-fan flourish; aggro = point.
- **10-second ID:** red bandana with hanging knot.

---

## 11. 10-SECOND RECOGNITION TESTS (the ONE feature per entity)
| Entity | The one feature |
|---|---|
| Player (human m) | blue tunic + blond brush hair (char-sheet family 1) |
| Stormwind Guard | blue/white tabard over steel + tower shield on back |
| Deputy Willem | **brown wide-brim deputy hat + gold chest badge**, ramrod straight |
| Marshal McBride | **huge white handlebar mustache** under gold-trimmed dark cape |
| Brother Neals (monk) | brown-grey **robe A-line triangle** + bald crown + grey beard |
| Wounded Trainee | **body kneeling/lying on Abbey floor** w/ white bandage + red stain |
| Milly Osworth | cream **apron + kerchief** near vineyard |
| Eagan Peltskinner | **fur mantle + pelt bundle** by the north road |
| Kobold (Vermin) | **stubby candle in paw** — tiny big-eared brown hunchback |
| Kobold Worker | mining **pick over shoulder** + navy sack |
| Young Wolf | pricked ears + **cream chest ruff**, half-size |
| Mangy Wolf | scruffy **mottled grey** coat, patchy back |
| Timber Wolf | warm **tawny-brown** coat |
| Defias Thug | **red bandana with hanging side-knot** |
| Stormwind Infantry (patrol) | same as Guard: moving blue/white column |

## 12. TOP-10 BUILDER ADJUSTMENTS (Phase 5)
**builders/Humanoid**
1. Add a `guard` variant flag: helm block (head unit → 0.22–0.26 H), mail-barrel torso (near-cylinder, +15 % chest girth vs civilian), cream/blue tabard front panel, shield-on-back plate. McBride/Willem reuse.
2. Armored figures: draw the **pauldron row as the widest silhouette row** and hide the neck (gorget) — that's what makes Classic read heroic; capes hang from pauldrons not waist.
3. Head: build skull sphere + jaw box + separate **hair-lob** (pick from 4 male / 4 female silhouette families from the char sheets — they're literally the vanilla model set). Mustache (McBride) = flat angled white-grey box under nose; do not skip.
4. Civilian women: bodice+A-skirt triangle (hem ≈ ground, no legs) + apron plane (Milly). Wounded: kneeling-sit rig pose + floor offset; no locomotion.

**builders/Kobold**
5. Re-proportion to **head ≈ 0.30 of total height** with snout wedge + **sideways triangular ears** as the widest row; candle = 4-face cylinder + animated flame billboard in right paw (Vermin). Navy loot-sack box for Workers + pick shaft over shoulder.
6. Fur nudge: `PAL.koboldFur` → `~0x6f5636` (sampled `#633b21` body); lighter belly; near-black ear tips. Flee anim hook on low HP (tail-flag sprint).

**builders/Wolf**
7. Pricked triangular ears angled out ~15° + **cream chest-ruff mesh in a second material** — two-tone coat (gray `0x8b8e93` body / cream `0xe3d5bb` ruff) is the Classic wolf read; give Timber a warm `0x8a7548` skin and Mangy a mottled grey with noise alpha if cheap.
8. Head-up howl on aggro + spine-flex trot; spawn **Young+Mangy as a linked pair** (aggro link across the pair — canonical, cheap to honor with one shared aggro id).

**builders/Defias**
9. **Bandana knot tail**: geometry ribbon (3 quads) or camera-facing card hanging from the left side of the head — motion on idle; bandana over brow/half-face, matte dark leather body (no shine), pitted shortsword in hand.
10. Give every named quest-mob **one oversized silhouette prop** at NPC scale (hat brim, mustache, candle, bandana knot, shield) — that's the whole Classic recognition trick; colors already match `PAL.bloodBandana`/`PAL.koboldFur`/`PAL.wolfGray`/`PAL.monkRobe`, so no palette changes needed beyond the kobold fur nudge.

---

## CATALOG — new files (`docs/references/models/`)
| File | Size | Source URL (warcraft.wiki.gg) | What it actually is / takeaways |
|---|---|---|---|
| `model_stormwind_guard.jpg` | 194 KB, 628×1024 | https://warcraft.wiki.gg/images/Stormwind_Guard.jpg?d2ac82 | In-game shot, guard w/ shield raised; steel-blue mail `#515662`, tabard blue `#2f457c`, helm `#8f9faa`, indigo legs `#37354b` |
| `model_stormwind_infantry.jpg` | 160 KB, 800×954 | https://warcraft.wiki.gg/images/Stormwind_Infantry.jpg?cbc77e (rescaled from 1006×1200) | Blue-white guard on sunlit dirt road; confirms cream+blue kit |
| `model_wounded_trainee.jpg` | 41 KB, 493×561 | https://warcraft.wiki.gg/images/Wounded_Trainee.jpg?37ccab | Abbey interior, multiple wounded at floor level; bandage/blood tones `#73243b`,`#996e7d`; entity is **Cataclysm-era ambience** |
| `model_mangy_wolf.jpg` | 144 KB, 435×420 | https://warcraft.wiki.gg/images/Mangy_Wolf.jpg?9748ce | Side view, head left; mottled grey back `#7b8285` / lighter belly `#878f8d`; pricked ears |
| `model_bold_human_male.jpg` | 61 KB, 677×661 | https://warcraft.wiki.gg/images/Bold_Human_Male.jpg?b53171 | "A human wearing Bold Armor" — triple-figure promo on black bg; human-male armor-dummy proportions, browns `#816446`/`#af976e` |
| `sheet_human_male_hairstyles.jpg` | 190 KB, 2000×438 (from 4057×888) | https://warcraft.wiki.gg/images/Human_Male_Hairstyles.jpg?b725a9 | **Vanilla char-creation sheet, 11 male busts** — canonical head/hair silhouettes |
| `sheet_human_female_hairstyles.jpg` | 176 KB, 820×1440 (from 1128×1981) | https://warcraft.wiki.gg/images/Human_Female_Hairstyles.jpg?8ecc52 | **Vanilla sheet, ~19–20 female busts** in a grid |

**Requested but not obtainable → labeled derived in specs:** *Novice Theran* — **no page exists** on warcraft.wiki.gg (verified: direct page query + full-text search, empty; treat as not-canon; Northshire class-trainer flavor should instead cite Brother Neals/Brother Daniil-style monks). *Marshal McBride, Deputy Willem, Milly Osworth, Eagan Peltskinner, Brother Neals, Kobold Worker/Laborer/Vermin, Young Wolf* — already present locally in `docs/references/` (not duplicated here; measured from those files where noted).

**Method caveat:** warcraft.wiki.gg's API build rejects `allimages` prefix/search params (`aim*`); file discovery used `list=search, srnamespace=6, intitle:` instead. All wiki "NPC renders" are in-game screenshots — ratios above marked [M] were located on color-class grids (head/shoulder/feet rows) rather than clean cutouts; hexes are crop medians.
