# VISUAL & MOTION REFERENCE DIGEST

> Orchestrator's consolidation of all parallel research for the Phase-3 merge & Phase-5 polish waves.
> Each section = source notes file (binding detail lives there; this is the action layer).
> Legend: ✅ complete · ⏳ pending. Status date: pre-merge, main @ `c9d4a67`+.

## 0. Binding rulings
See **docs/DESIGN_DECISIONS.md** (D1 wood bridges · D2 wading · D3 water colors · D4 waterfall · D5 Bandage rename · D6 warm cream Abbey stone · D7 contract patch). Those override anything in the original plan.

---

## 1. World art ✅ (completed tracks)

### 1.1 Abbey canon (Explorer-D → `NOTES_ARCH_ABBEY.md`)
- Massing: cruciform but interior centre is an **octagonal rotunda**; 3 named sections: Main Hall / Hall of Arms (right corridor: Sammuel 2nd door, Llane 3rd) / Library Wing.
- Tower = **5 tiers**: hip roof w/ corbel-table + oculus dormers → oct drum → steep helmet → open lantern → spire.
- Stone: **warm cream** `#F6DC9D` sun / `#C99D69` mid; cool grey only in crevice shadow. Roof pantiles `#B04729/#C0532C`. Glass cobalt `#2E86C8` + teal `#49A8BE`, fleur gold `#D4A72C`.
- 12-texture painter spec list ready to paste into `ProceduralTextures.ts` (rose window 12-spoke, traceried gables, diamond-lattice lancets, ashlar coursing, iron cresting, compass-rose floor, Celtic-knot plinth, Stormwind lion-crest procedural recipe).
- Graveyard: kerbed curb + finial posts, ~10 mixed stones; stables NE post-built w/ pantile hayloft.

### 1.2 Water & bridges (Explorer-F → `NOTES_WATER_BRIDGES.md`)
- River in 3 characters (falls pool → lazy meadow 0.4-0.6 m/s → narrow S reach 5.5 m). Color ladder: `#5B6A52` shallow / **`#455A55` signature** / `#374C45` deep; contact `#2F3D38`; NO blues. Foam `#9A927D–#C4B697`.
- Bridges = **wood arched footbridges** 1:6 rise, deck = road+0.4 m, timber `#A57A38/#8A652D/#6B4A1E`.
- Falls: 2-3 tan veil ribbons over granite collars, mist α≤0.15, pool dead-calm. Water scroll 0.05-0.08 UV/s, α 0.9→0.55, ≤10 flecks/10 m.
- Wading allowed (D2); banks = tan mud apron `#86581D–#BE7B2E`, rock lining only near falls.

### 1.3 Mine & Defias camps (Explorer-G → `NOTES_MINE_CAMPS.md`)
- Portal: gabled timber long-house 3.2×2.6 m, knee-braces + diamond gussets, maroon shingles `#77392C`, blue-grey ore seams `#374658`, pale spoil apron `#6E7B84` w/ derailed cart.
- Cave topology ASCII in notes: corridor (2 Laborers) → Y → alcove Camp B (2) → gallery → vault w/ stash+chest (2). 9-light table → cut to our 4-point budget: portal fire, vault, alcove glow, use emissive quads elsewhere.
- Vineyard: 5 rows × 34 m, pitch 2.3 m, posts Ø10-12 cm @1.4 m, canopy olive `#5D4F2C`, **grapes brick-maroon `#5B2E19` (not purple!)**.
- Garrick: hut+lean-to, chest on EAST wall, campfire tripod; Defias scarlet `#B42010/#861408`; thug staging (56,42) crate-looter w/ Abbey LOS + (88,56) road watch + (116,57) with Garrick.
- 22-row prop→hex vocabulary table.

### 1.4 Textures & icon/audio recipes (Explorer-C → `clips/NOTES_CLIPS_C.md`, assets in `docs/references/assets/`)
- 8 CC0/PD 256² reference plates (grass×2, cobble, ashlar, pantile, dirt, bark, grape leaf) + 3 grade plates (rose window CC0, Gothic lancets PD, Cuyp golden-pastoral PD) — **photos are inspiration, not tileables**; 8 painter recipes perlen-free keyed to palette.ts.
- Icon recipe: bazellite bezels, rivets, burnt-edge parchment, 3-value ramps, gold trim, segmented XP capsules.
- **16-cue synthesizer table** (osc/env/filter/FX per cue) → paste into `AudioEngine.ts`; PD harp gliss `clips/sfx_harp_gliss_C_PD.oga` = quest-accept timbre target; Elwynn facts: Jason Hayes, all-synthesized, 3:04 — honest MIDI-lite character.

## 2. Motion & camera ✅ partial
### Scenic/spawn footage (Explorer-Q close-out → `clips/NOTES_CLIPS_A.md`) ✅
- **Era validation:** on-screen quests in clips = A Threat Within/Kobold Camp Cleanup/Eagan/Wolves Across the Border + healthy wolves = **Classic-exclusive chain — our content table is confirmed correct on real footage**.
- Camera contract: low ≈2–2.5 m above feet, character ≈1/5 frame height, slight down-pitch; zone-title = centered serif ~25% from top.
- Spawn staging 1:1: McBride under nave great door, gold `!`→`?`, doors open warm-interior-to-cool-exterior; oak recipe (flared tan trunk, high fork 4–6 m, blob canopy, 8–14 m spacing, empty understory); tower LOD (silhouette above canopy 40–60 m, detail only <15 m); roads = grey sett + light 2-rail fence one side; deep shade bluer than sunlit lawn.
- Fonts (Explorer-Q → `NOTES_FONTS.md`): ship Cinzel-stack inline base64 ≈105 KiB (Display 600/700 headers, Text 400/600 tabular numerals, Uncial section heads); 4-corner 1px black shadow on dark-backdrop labels; OFL notices bundled.
### Combat/UI motion (Explorer-B2 refetch) ⏳ · Route/cadence guides (Explorer-I) ⏳
Pending — swing cadence frame counts, float-text lifetimes, death anim seconds.


## 3. Pending digest sections
- Flora/lighting construction (Explorer-E) ⏳ → §3
- Sky/lighting contracts (Explorer-J) ⏳ → §4
- Model proportions/recognition test (Explorer-H) ⏳ → §5
- Fonts/typography (Explorer-K) ⏳ → §6
- SwiftShader perf dossier (Explorer-L) ⏳ → §7
- Farms & rural props (Explorer-N) ⏳ → §8

## 4. Immediate merge-time actions extracted from completed research
1. palette.ts: add water green-greys (D3), warm stone pair (D6), grape maroon, Defias scarlet, timber trio (D1).
2. PlayerAvatar: wade speed ×0.55 via World.inRiver (contract patch P0-3 helper).
3. AudioEngine: wire synthesis table; harp gliss envelope reference.
4. ProceduralTextures: swap any photo-noise patterns for C's painter recipes; rose window + lancet painters from D's spec.
5. Mine/vineyard placement: adopt G's coordinates into spawns.ts/Props (crate-looter thug with Abbey line-of-sight is the "seen across the river" beat — must survive polish).
6. Draw-call discipline: G's 9-light mine table reduced to ≤2 points + emissive quads (our budget 4 total).
