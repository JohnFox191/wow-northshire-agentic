# NOTES_CLIPS_C — Open-License Texture / Plate / Audio Research (Explorer-C)

Date: 2026-12-05. Scope: `docs/references/assets/` + this file (+ 1 audio clip in `docs/references/clips/`).
Companion docs: `docs/LORE_AND_REFERENCES.md` §7 (palette), §8 (HUD), §9 (audio). Palette hexes in this file
are aligned with `src/data/palette.ts` (PAL). **Total payload: assets 772 KB + 96 KB clip (budget 1.5 MB). 0 git commits made.**

Every shipped file was (1) downloaded, (2) validated as a real image/audio, (3) inspected visually with the
read tool (contact sheets), (4) license-verified via the publisher's API/page metadata, and (5) given a
`*.SOURCE.txt` sidecar next to it. Recipes below were derived by *looking* at the files, not guessed.

---

## 1. Texture plates — catalog (8 files, all ≤47 KB, all 256×256)

| File | Source (see sidecars) | License | What it teaches the procedural painter |
|---|---|---|---|
| `assets/tex_grass_sunny.jpg` | Commons `File:Green_grass_texture_(Unsplash).jpg` (Marc Wilnauer wk25) | CC0 | Mown-lawn streakiness: alternating light/dark mowing bands; saturated fresh green |
| `assets/tex_grass_meadow.jpg` | Commons `File:Green_grass_texture_above.jpg` (Kurt Kaiser) | CC0 | Same green, but sunken/bladed speckle + darker moss patches — the "unmown" variant |
| `assets/tex_cobblestone.jpg` | Polyhaven `a/cobblestone_01` 1k diffuse (CPU) | CC0 | Chunky rounded cobbles + green mortar — Abbey plaza / Goldshire road |
| `assets/tex_stone_ashlar.jpg` | Polyhaven `a/large_sandstone_blocks` (Yonny Wibisono) | CC0 | Big ashlar courses, string course band, vertical rain-streak staining — Northshire Abbey walls |
| `assets/tex_roof_tile.jpg` | Polyhaven `a/clay_roof_tiles_02` (CPU) | CC0 | Terracotta barrel tiles: per-tile hue jitter, dark shadow lines between columns |
| `assets/tex_dirt_path.jpg` | Polyhaven `a/stony_dirt_path` ("api") | CC0 | Trodden earth = dark soil + dense grit pebbles + redder gravel accents — valley roads |
| `assets/tex_oak_bark.jpg` | Polyhaven `a/bark_brown_01` (Simon "serac" Therriault) | CC0 | Vertical oak furrows with burl rings; warm golden bark |
| `assets/tex_grape_leaf.jpg` | Commons `File:Grape_leaf_leaves_green.jpg` (Jon Sullivan) | Public domain | Grape-leaf geometry: 5 lobes, coarse serrated margin, palmate veins, glossy highlights |

**Seamless:** the 6 Polyhaven ones are seamless source tiles; downscaled to 256 they *will* tile, but at 256 the
photo detail is soft — use them as *paint references or a low-detail base layer*, not as final hero albedos.
**The two grass plates and the grape-leaf plate are photos — NOT seamless.** Never `repeat-wrap` them in a shader;
paint procedurally and use the plates for color/shape only.

### Verified color samples (histogram top-4, ImageMagick, on the shipped files)

Use these directly as painter palettes (they sit comfortably around PAL's targets):

- **grass_sunny**: mid `#699537` · shadow-stripe `#2D570A` · sunlit blade `#96C25C` · `#305814`
  → PAL.grassBase `#4a7a2e` is right between mid and shadow; PAL.grassSun `#93a44b` matches `#96C25C`.
- **grass_meadow**: base `#46601A` · deep patch `#122702` · lit clump `#708E38` · thatch highlight `#9BB55D`
- **cobblestone**: stone mid `#726958` / `#706A5C` · gap+moss dark `#434128` · lit crown `#847964` (shift up ≈ +6% toward PAL.cobble `#9a968c` for the sun-lit Abbey plaza)
- **stone_ashlar**: wall mid `#69655A` / `#6D695F` · joint+shadow `#3F3D34` / `#56534B` (photo is 15–20% darker than PAL.stoneLight — multiply up to `#bcc2c8`/`#8e959f`, keep `#5b6060` for crevices)
- **roof_tile**: body `#9C562F` · sunlit tile `#C16935` · shadowed `#704027` · deep gap `#613118` (desaturate ~8% toward PAL.roofTile `#b0503a`, shadow `#7d3826`)
- **dirt_path**: soil `#2D1C0D` · mid `#4A3522` · grit `#5E4935` · pebble lit `#6E5E4C` (warmer than PAL.dirt `#8a744e` — that PAL value is only the *lit pebbles*)
- **oak_bark**: base `#6F5629` · ridge lit `#8A7040` / `#A58D5F` · furrow `#4B3717` (between PAL.bark `#6b5138` and PAL.woodOak `#7a5a33`)
- **grape_leaf**: leaf body `#3E5C33` → `#6A8E28` (tip-lit) · shade `#162A14` · gloss `#B9D8D5`

### Concrete painter recipes for `ProceduralTextures.ts` (derived from the plates)

Perlin-free = value-noise/star-blotch algorithms only, as requested by the existing art direction.

1. **`paintGrassSunny(ctx, 256)`** — from `tex_grass_sunny`:
   Fill `#4a7a2e`. Draw 14–18 diagonal mowing bands (angle ≈ 70°, width 18–30 px): alternate translucent
   `+8%` lighten `#93a44b@0.18` and darken `#31441f@0.22` rectangles, softly feathered (2-pass blur).
   Scatter 900 1–3 px blade dashes: 70% `#4a7a2e→#5c8a3a` jitter, 20% `#93a44b` (sunlit tips), 10% `#31441f`
   (deep). Finish with 25 soft "star blotches" (3–5 small strokes, radius 3–6 px) of `#93a44b@0.35` at 3
   densities, big→small, exactly like the pale clumps in the plate. No normal map needed; fake AO at band edges.

2. **`paintGrassMeadow(ctx, 256)`** — from `tex_grass_meadow`:
   Base `#46601a`. Lay 8–12 amoebic shade patches (bezier blobs, fill `#122702@0.35`, one blob touching each
   edge but none covering >12% area). Lay 15–20 lit clumps `#708e38@0.4` as star-blotches (same brush as above).
   Sprinkle 250 2–4 px "fallen blade" specks in `#9bb55d` and 120 in `#5a340b` (thatch). Higher speckle contrast
   than the sunny variant — that's the whole difference between the two plates.

3. **`paintCobblestone(ctx, 256)`** — from `tex_cobblestone` (courts visible at 256: ≈6 columns × 6 rows):
   Fill mortar `#434128`. Grid of 42×42 px cells, columns offset by half-cell, each stone = rounded blob
   (8±2 control pts, inset 3–5 px). Per-stone pick from `[#726958, #847964, #9a968c, #706a5c]` (±6% value
   jitter); top-left arc lighter (+12%), bottom-right arc darker (−18%, i.e. light from upper-left).
   Paint moss only in mortar: 40 short strokes `#4a5f26→#31441f` biased to lower gaps + 15% of gaps left bare
   (the plate has moss *between* stones, never on top). Add a faint global dark diagonal streak at ~5% for age.

4. **`paintStoneAshlar(ctx, 256)`** — from `tex_stone_ashlar`:
   Fill joint `#3f3d34`. Courses 44–56 px tall; per course alternate long blocks (84–110 px) and short blocks
   (40–60 px) so joints never run vertically more than 1 course (the plate's bond pattern). Block fill mid
   `#8e959f`→`#bcc2c8` (PAL), ±8%; chisel-edge: 1 px lighter line top+left, 1 px darker bottom+right.
   Rain-streaks: 30 vertical `#5b6060@0.10–0.25` strokes, 2–7 px wide, from random blocks downward, ending
   above the block bottom — this is the single most "ruined-abbey" cue in the plate. Add one string-course
   row (every 4th course: block +4 px proud, top edge highlight `#cfd4d8`) — that's the Abbey cornice band.

5. **`paintRoofTile(ctx, 256)`** — from `tex_roof_tile` (columns ≈14 px pitch):
   Fill gap `#613118`. Vertical columns every 14 px; within each column tiles stack 26–30 px tall, rounded-
   rect (r≈4 px, bottom heavier) — stagger columns vertically by half-tile. Tile body: pick from
   `[#b0503a, #9c562f, #c16935, #7d3826]` (PAL-anchored); every ~6th tile two steps darker (the plate's
   dark accents ~12%). Light source upper-left: left ⅓ +15%, bottom ¼ shadow −20%. Add 3% chance of a chip
   notch (2 px bite, darker). Never use the raw photo orange `#e2793b`-ish — Classic roofs read `#b0503a`.

6. **`paintDirtPath(ctx, 256)`** — from `tex_dirt_path`:
   Base gradient `#4a3522` (center) → `#2d1c0d` (edges). Pebbles: 1200 dots 1–3 px in `#5e4935/#6e5e4c/#8a744e`
   + 120 dots 3–5 px "gravel" (each with a 1 px dark bottom-right shadow — the plate's pebbles read 3-D only
   because of that shadow) + 60 dots reddish `#7a4a2a`. Leave 10–15 % of the plate nearly pebble-free (worn
   smooth ribbon feel). Optional: press 2–3 faint cart-ruts as parallel lighter lines along u.

7. **`paintOakBark(ctx, 256)`** — from `tex_oak_bark`:
   Fill furrow `#4b3717`. Draw 26–34 vertical furrows as wavy tapered strokes (x-jitter 1 px/8 px step,
   width 3–9 px, colors `#6f5629`→`#8a7040`); ridge crests 1 px `#a58d5f` on the left side of each furrow
   (sun from left). Add 2–3 burls: concentric rings (4–6 arcs, 8–18 px radius, alternating light/dark).
   Global value noise ±6% only — the plate has almost no horizontal detail; keep it strictly vertical.
   For pines (PAL.pine trunk), reuse the same routine with a 5× wider furrow pitch + `#5a340b` base.

8. **`paintGrapeLeaf / canopy card`** — from `tex_grape_leaf`:
   Silhouette: 5-lobed heart, margin serrated (tooth every 6–8 px), petiole bottom-center. Veins: midrib +
   4 palmate laterals from petiole, 1–2 px, `#2c4420`. Fill vertical gradient `#3e5c33` (base, shaded) →
   `#6a8e28` (tip lit); then 2–3 elongated white-cyan gloss smears (`#b9d8d5@0.5`, brush-blurred, along
   the leaf surface) — the plate's *gloss* is what makes it read "vine", not just "leaf". Backlight rim
   `#93a44b` 1 px on lower edges. For vineyard rows: 3 overlapping leaf scales per card + one 6-px dark
   `#162a14` core shadow under each cluster.

---

## 2. Stained-glass / Abbey color plates (3 files, 800 px wide, ≤200 KB)

| File | Source | License | Palette / takeaways |
|---|---|---|---|
| `plate_stainedglass_rose_CC0.jpg` | Commons `File:Saint_Lawrence_Church_(Cincinnati,_OH)_-_stained_glass,_rose_window_-_Laus_Deo,_5x7_crop.jpg` (Nheyob) | CC0 | Saturated glass: amber-gold `#d9a01f`, ruby `#a81f2f`, cobalt `#2a4fa0`, ivory `#e9e3d0`; **leading = near-black `#17130f` at 4–6 px (800 px scale) every single piece**; 8-fold radial; jewel colors stay *local*, never gradient-blended — pieces are flat with a 1-step inner shade |
| `plate_stainedglass_gothic_PD.jpg` | Commons `File:Stained_glass_of_the_middle_ages_in_England_and_France_(1913)_(14779227522).jpg` (1913 book scan) | Public domain | The *interior mood*: 90% of frame is dim olive-slate stone `#2f3a2e`; small rose (red+white florets) + one lancet with blue/red checkered border. Chapel interior = darkness first, glass as glowing gems in it. Lancet arch ≈ 2.5× taller than wide |
| `plate_abbey_landscape_PD.jpg` | Commons `File:Aelbert_Cuyp_-_Landscape_with_the_Ruins_of_Rijnsburg_Abbey.jpg` (Aelbert Cuyp, c. 1650) | Public domain | The "WoW golden afternoon" grade, 200 years early: sky = 45% of frame with warm horizon `#d8c48f`; sunlit ruin stone `#b98d5f`; meadow `#6a7a3a` with dark tree mass `#3a4526`; ruin silhouette hard-edged against sky. Golden light *rakes* the stone — lit faces +60% vs PAL.stoneMid. Composition: ruin right-of-center, road/river leading left — same staging as our abbey_valley_aerial camera |

Cathedral-glass recipes for the Abbey window painter: draw lancet/rose shapes → fill each piece flat from the
5-color CC0 plate palette → stroke all pieces `#17130f` 3–5 px → bloom pass (`emissive = piece color × 1.6`)
→ add 2–4 "figure pieces" as ivory `#e9e3d0` ovals + ruby faces (tiny, iconic, like the 1913 scan). Interior:
keep walls near the 1913 plate's dim `#2f3a2e`, let the window be the brightest thing in the room.

## 3. Icon aesthetics — "paint like Classic" recipe

**Honest finding:** no genuinely open-licensed Classic-style icon sheet exists in reach from this sandbox
(wowinterface/fandom galleries are all Blizzard-IP derivative or All-Rights-Reserved; none found under CC0/CC-BY).
So the recipe is derived by *observing our own verified HUD captures*: `docs/references/hud_minimap_classic.jpg`,
`hud_experience_bar.jpg`, `hud_quest_log.png`, `hud_nameplates_hostile.png` (plus plates above).

1. Every UI surface is "Bazellite": a dark bronze-black (PAL.uiBazel `#3b3327` → shadow `#14110c`) beveled
   cast-metal frame; the bevel is literal — 1 px bright gold line `#c9a13c` along the light edge, 1 px near-black
   on the dark edge, plus rivet dots in corners (visible at all four corners of the Quest Log window).
2. A quest-log/tooltip panel = bazelite border (≈14 px) + parchment field inside: warm `#a0a089`-to-`#c9b083`
   with a **burnt, ragged inner edge** (irregular 3–6 px dark `#3a2a16` scorch) and mottled lightening toward
   the center — never clean rounded rectangles.
3. Slot bezels (action bar / bag / reward icon at `hud_quest_log.png` reward box): rounded-square well,
   inner fill `#14110c`, 2 px bevel `#3b3327`, 1 px gold `#c9a13c` outer trim; an empty slot shows only a
   faint hollow circle — the icon "floats" on its dark well, it doesn't fill edge-to-edge.
4. Icon art itself (the bag-treasures icon in the reward box is the clearest sample): one object, dead-center,
   filling ~70% of the slot, drawn with a **3-value ramp per material** (shade/body/highlight — no more), a
   1–2 px near-black outline `#17120c`, strong upper-left light, and a dark vignette at the slot corners.
5. Palette rule: push saturation +30–50% over the world palette and pull all hues ~half-step toward warm;
   Classic icons read "stained-glass in a box" (compare with the CC0 rose plate's flat local colors).
6. Quest markers: extruded gold `#ffd100` `!`/`?` with 1 px `#7d3826` under-shadow and a 25%-alpha halo
   (LORE §8); the bobbing is the personality, not the geometry.
7. Typography: title caps in FRIZ-style serif, gold `#ffd100`, 2 px black outline; body serif ivory `#f0e6c8`;
   XP text white-in-black-outline (all three confirmed in `hud_experience_bar.jpg`/`hud_quest_log.png`).
8. XP bar language: segmented royal-blue `#1e52c8` capsules with lighter top third and dark separators on a
   black rail with silver bevel — the *segmentation*, not the fill ratio, is the Classic signature.
9. Portrait frames: gold filigree ring for player, grey-brown flange for targets, portrait circle cropped
   from a painted bust (chin at bottom edge), always over its bar stack.
10. Micro-rules that sell it: nothing is pure black/pure white; 2 px is the minimum line weight at 1×;
    every metal surface gets one hot specular dot (1–2 px) upper-left.

## 4. Audio research + synthesis recipes (for `src/audio/AudioEngine.ts`, currently a 13-line stub)

### Sourced facts (verified today, quoted/paraphrased, not fabricated)
- Zone theme "Elwynn Forest" is **track 14 (3:04)** of the *World of Warcraft* OST, **composed by Jason
  Hayes**; album released 2004-11-23 (Azeroth Music, recorded at Blizzard's Citrus Recording Arts);
  **"All tracks with the exception of any vocals are synthesized."**
  — https://warcraft.wiki.gg/wiki/World_of_Warcraft_Soundtrack
- Original OST composed/arranged by Jason Hayes, Tracy W. Bush, Derek Duke, Glenn Stafford, **conducted by
  Eímear Noone**; reviewers praised the fantasy style / immersion of assigning music to world areas, and the
  overall "cartoonish" sound design. — https://en.wikipedia.org/wiki/World_of_Warcraft (Development-Audio & Reception)
- The in-zone experience is canonically bright and pastoral; the RPG source quoted on the Elwynn article:
  weather "brightly sunny and cheerful", zone "tranquil", safe *inside Northshire*.
  — https://warcraft.wiki.gg/wiki/Elwynn_Forest
- Timbre reference for the quest-accept harp gliss: **`clips/sfx_harp_gliss_C_PD.oga`** (PD harp, real C-major
  gliss over 5.8 s — start is a slow shimmer, the *catch* is all in the final ~0.6 s, dense ~16 notes).
  Listen before coding; our chime should be the last third of it, time-compressed.
- ❌ **Not found/failed:** no text source describing per-instrument Elwynn instrumentation could be reached
  (wowdev.wowmod.com & wowgamefaq blocked from sandbox; Bing HTML unusable; Commons had no CC0 harp
  arpeggio — only BY/BY-SA or >200 KB). The instrumentation line below ("strings lead, harp arpeggio
  accompaniment, flute countermelody") is **listening-based community knowledge, label it as such** in code
  comments; the synthesis recipes are original designs, unaffected by Blizzard copyright (melodies are).

### Synthesizer recipe table (WebAudio, everything procedural — no samples)

Tempo/key anchors from LORE §9: D-major, 60–70 BPM. All envelope times in seconds.

| Cue | Source / osc | Envelope (a/d/s/r) | Filter | FX / notes |
|---|---|---|---|---|
| Zone pad (valley) | 3 detuned sawtooth stack (D3/D4/A4, ±7¢) + slow triangle sub | 2.0 atk, ∞ hold, crossfade | lp 1400 Hz, LFO ±250 Hz @0.07 Hz | 0.6 s feedback delay (fb .25); gentle stereo chorus. ~55–65 BPM |
| Zone melody | `triangle` lead (strings-ish) + `sine`+10%`saw` harp-arp every beat | pluck: .01/.5, arp notes .05 staccato | lp 2200 Hz, keytrack off | harp arps pan L, lead center; 8-bar phrase w/ one wistful bVI color |
| Abbey interior | choir-ish: 4 sine voices @vibrato 5 Hz ±4¢ + noise `air` layer | 1.5 atk, long | lp 900 | convolver reverb RT60 2.5 s + hourly bell (2 sine partials 880/1760, 4 s decay) |
| Wind / birds bed | brown-noise loop → bandpass 400–900, LFO 0.05–0.2 Hz; birds = 3 FM chirps (2–3 ms vib bursts, 2.8–4.2 kHz) | birds: .005/.12 | bandpass sweeps | bird calls randomized every 6–14 s (LORE §9); river = white-noise→bp 600–2400, gain by proximity to bridge/falls |
| Sword swing | noise burst, bp 2.4 kHz, sweep down 800 Hz in 90 ms | .008/.09 | Q 1.6 | short metallic *ring* tail: 1.5% of swing into a 3 kHz comb; pitch-shift ±8% per swing |
| Sword hit (flesh) | sine 90 Hz drop→55 Hz + noise thud burst | .002/.07 | lp 300 | + tiny 700 Hz squelch chirp 40 ms; -6 dB under swing (mix priority) |
| Wolf bark-yip | 2 saws (220→480→260 Hz over 120 ms, formant bp 900/1900) | .01/.12/.0/.05 | bp ~1400 Q 3 | pitch up +12% = aggro bark pair (60 ms gap); *bark, not howl* (LORE §9); pup variant +5 semitones |
| Kobold squeak | FM: carrier 1100 Hz, mod 320 Hz idx 4, pitch env down 30% | .01/.15 | hp 600 | flee-yip = 3 squeaks rising ×1.06 each with 90 ms gap ("Yiieeeee!"). Work-hit pick: metallic clink = 3 sines 2100/3170/4460, 60 ms decay |
| Defias grunt | saw 130→95 Hz + noise, low formants 420/1100 | .02/.2 | lp 1600 | add light distortion (waveshape .3) — human, mean, chest |
| Quest accept | harp gliss up: 14 plucked partials (sine+2nd harm, freq = C-maj scale walk) fired 18 ms apart | .003/.4 each | lp 6000→2400 per note | modeled on the PD gliss tail (see clip); last note gets 30% brighter |
| Quest turn-in | 2 bells (partials 1, 2.76, 5.4; 880 then 1108 Hz) 150 ms apart | .005/1.2 | lp 8000→| coin cascade: 7 tiny metal clicks (bandpass noise .02 s) over the tail, pan scattered |
| Objective ✔ ting | sine 1568 + 0.3×2nd, slight vibrato | .002/.35 | lp 9000 | ~-12 dB, never louder than turn-in |
| Level-up fanfare | 3-note brass: saw+square, D4→F#4→A4 (+8vb final chord), detuned unison ×3 | .03/.18/.25 hold/.4 | lp 3200, +40% cutoff on attack | + shimmer: 12 sines 1.8–2.6 kHz staggered 25 ms (mirrors gold FX pillar, ~2.8 s total per LORE §8) |
| Error | triangle 160→120 Hz | .002/.09 | lp 500 | dry, no reverb (feels *wrong* by design) |
| Bag open | short crinkle: 6× noise .03 s bursts bp 3 kHz, randomized | — | hp 1200 | canvas-like, −10 dB |
| UI hover/click | sine 880, or square 660 | .002/.05 | lp 4000 | used for quest-dialog buttons |

Mix ladder: zone music −14 LUFS-ish (just keep peak ≤ −12 dB), sfx peak −6 dB, ambience bed −20 dB.
All cues synthesized at runtime — **do not sample Blizzard's audio** (see §5).

## 5. Guardrails — do-not-copy (Blizzard IP)

Blizzard Entertainment owns the World of Warcraft soundtrack, all sound effects and voice lines, all HUD/icon
artwork, and all creature/NPC artwork on the warcraft.wiki pages (those images are All Rights Reserved Blizzard
screenshots — fine as internal composition reference, **never** as shipped game assets or embedded UI textures).
**Do not**: embed or re-encode any track of the WoW OST (the "Elwynn Forest" melody is protected — write an
original pastoral theme in the same *key/tempo/instrument spirit*); trace or recolor any Blizzard icon, the
minimap bezel filigree, or the "!" / quest-log window art (match only their *process rules* from §3 — bevels,
value ramps, outlines); record or imitate voice lines ("You no take candle!" as **displayed subtitle text** is
fine as a fan paraphrase of player-lore, but don't reproduce the original game's sound files). Every binary
asset that ships must trace to a `SOURCE.txt` in this repo listing CC0/PD metadata, or be generated
procedurally by our code. If a future task wants a real icon sheet, re-audit licenses per-file then — never
default to "wowinterface said free".

## 6. What worked / what failed (honest report)

**Worked:** Polyhaven API + per-asset-page license metadata (6 seamless CC0 plates); Commons API
`generator=search` + `extmetadata` (grass ×2 CC0, grape leaf PD, glass CC0+PD, Cuyp PD) — every file's
LicenseShortName checked before shipping; harp gliss download + ffprobe (Ogg vorbis, 5.78 s, mean −21.4 dB).
**Failed / skipped:** Polyhaven has **no** saturated green grass, **no** grape leaf, **no** parchment texture
(parchment recipe is therefore §3 point 2 + PAL.parchment, painting-from-words only); Pixabay/FMA direct
audio links not reliably fetchable here → no CC0 arpeggio ships (the PD gliss stands in); wowdev/wowgamefaq
blocked → no SoundKit tables for exact Blizzard SFX filenames; Bing/DuckDuckGo scraping unusable → no third-party
Elwynn music review text; `decrepit_wallpaper` previewed as a parchment surrogate but rejected (reads as scraped
plaster, would mislead the painter). No file under `assets/` or `clips/` ships without a sidecar; nothing was
committed to git (orchestrator's job).
