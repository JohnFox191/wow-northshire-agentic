# NOTES_CLIPS_A — Footage Notes: Northshire/Elwynn Video References (Close-out by Explorer-Q)

Date: 2026-12-05. Scope: the three 24 s clips in `docs/references/clips/` (downloaded by a
prior researcher that died before writing notes). This file + `docs/references/NOTES_FONTS.md`
are the only files written. No git ops, no src/**.

**Method (all self-verified, no re-download):** `ffprobe` per clip → own contact sheets
`ffmpeg -vf fps=1,scale=424:-1,tile=4x3` (two per clip, saved as `sheets/q_*_a.jpg` /
`_b.jpg`, frames 0–11 s and 12–23 s) → 4 full-res 854×480 probe frames per clip at t=2/8/14/21 s
(`sheets/q_frame_<clip>_t<N>.jpg`) → every sheet and frame *viewed* with the vision tool.
Era labelling follows `docs/LORE_AND_REFERENCES.md` §10 (our canon is Classic; Cataclysm 4.0.3a
intro material is NOT canon).

---

## 0. ffprobe facts (era pre-screen)

| File | L×H | fps | dur | codec | size | bitrate |
|---|---|---|---|---|---|---|
| `clip_abbey_walk.mp4` | 854×480 | 30 | 24.00 s | h264 High, yuv420p | 913 KB | ~301 kb/s |
| `clip_elwynn_scenic.mp4` | 854×480 | 30000/1001 | 24.06 s | h264 High, yuv420p | 1.58 MB | ~521 kb/s |
| `clip_spawn_intro.mp4` | 854×480 | 30000/1001 | 24.02 s | h264 High, yuv420p | 1.11 MB | ~366 kb/s |

480p @ ~30–520 kb/s = web re-encode of a game capture; colour is soft/compressed — treat
chroma as ±10 % off true, use `docs/references/*.jpg` wiki stills for final palette.

## 0b. ERA VERDICT (honest, evidence-based)

**None of the three clips shows the Cataclysm-battle-burned Northshire intro.** What they show
is **Classic quest content running on a modern "classic-style" client** — evidence seen in-frame:

- `clip_spawn_intro` chat reads (legible at t=2/8): `Quest accepted: A Threat Within`,
  `A Threat Within completed / Experience gained: 40`, `Quest accepted: Kobold Camp Cleanup`.
  Both quests are **Classic-exclusive** — removed by the 4.0.3a intro rewrite (LORE §10). No
  Elly, no cookies, no fire/rubble/wounded-noble scene anywhere in the 48 s of sheet coverage.
- `clip_abbey_walk` shows `Quest accepted: Eagan Peltskinner`, `Quest accepted: 'Wolves Across
  the Border'`, quest log objective "Bring 8 pieces of **Young Wolf Meat** to Eagan Peltskinner
  outside Northshire Abbey", tooltip `Timber Wolf — Level 1 Beast`. Healthy Young/Timber Wolves
  = Classic (Cata+ had the *Diseased* variants, LORE §10).
- Minimap zone labels read `Northshire Abbey` (spawn_intro) and `Northshire Valley` (both).
- **BUT** the client is post-4.x-era UI: blue round micro-menu icons docked beside the minimap,
  floating "XP: 85" combat text, zone-entry text overlay. Vanilla-2006 kept the micro bar
  bottom-right. So these are *not* 2006 captures — likely Classic-Era/Classic-style client or a
  faithful Classic-progression build. For our purposes: **layout + quest content = valid Classic
  canon; texture/mood = "modern client's Classic", a bit warmer/browner than the wiki stills.**
- `clip_elwynn_scenic` has **no UI at all** (cinematic flight) → era **cannot be pinned** from
  frames. Every landmark shown (round watchtower, blue-roofed buildings, graveyard chapel,
  post-and-rail farm roads) is a 1.x-era original, so content is Classic-compatible;
  possibly modern-client rendering. → **medium confidence, use as mood reference only.**

Usability summary: spawn_intro **HIGH**, abbey_walk **HIGH** (for composition/flow),
elwynn_scenic **MEDIUM** (mood/density only, era ambiguous).

---

## 1. clip_spawn_intro.mp4 — abbey interior → steps → zone map

What happens (1 s tiles, both sheets + 4 full frames): t0–10 the robed player stands before
**Marshal McBride** under the nave's huge carved wooden door, gold **!**, quest log open
(*Kobold Camp Cleanup* parchment, Accept/Decline red buttons); at t~11 the **!** flips to the
completion **?** (t8 full-res: grey-white ?, green friendly name, green selection ring under his
feet). t12–13 player turns and the doors open to warm exterior light; t14 exits onto the steps
(zone text `Northshire Valley` mid-screen), runs down a warm tan dirt/flag path past the pale
stepped stone plinth of the church, red-canopy vendor stalls glimpsed among trees upper-left, a
distant green quest marker; t15–20 the **zone map window** (`Elwynn Forest`) is open while
walking: parchment map, valley as a bright green pocket with the player arrow in it.

**Is UI present? YES — full classic HUD, continuously:**
- Top-left: portrait with level bubble + green health bar (blue mana on the mage second row),
  detachable target frame to its right.
- Top-right: circular gold-ringed minimap with zone label above it, clock text under it, and
  the blue round micro icons beside it (era tell, see §0b).
- Bottom: 12-slot action bar + XP strip under it, second bag/bank row, chat bottom-left.
- World overlays: gold `!` / grey `?` over heads, green friendly NPC name text, green selection
  circle, XP floaty text, parchment quest-log window, parchment world map window.

**Interior composition (nave):** large diamond-pattern stone floor (cool grey-mauve),
floor-to-ceiling dark-wood door with sculpted black strap-work panels, **blue Stormwind banners**
hung between stone piers (left edge of frames), warm torch light pooling in wall alcoves,
carved stone reliefs on the piers. McBride: bald, gold+steel plate, blue lion tabard.
This matches `abbey_main_hall.jpg` and our LORE §3 interior notes — **and it vindicates LORE
§4**: Willem's line "He's inside the abbey behind me" + "McBride under the north doorway" is
exactly what the footage does. Use this as our interior staging reference.

Actionable for build:
- [footage] Intro flow to replicate 1:1: talk under `!` at great door → `?` → doors open → steps
  → first run down; quest log opens *before* dialogue (parchment panel occupies ~25 % of screen
  left-of-centre).
- [footage] Quest markers are tall (≈ half NPC height) and sit well above the head — big read.
- [footage] Interior palette: cool desaturated stone + saturated royal-blue banners + single
  warm torch accent — do NOT tint interiors warm overall.
- [footage] Zone "enter" title appears as centred serif text ~25 % from top for a few seconds.
- [footage] Zone-map window: parchment with a *saturated green* starting-valley pocket — our
  compass/map HUD can copy that framing.
- [our-research-fallback] Bell tower / cathedral spire never appears in these clips (interior +
  low-angled steps only) → tower massing from `abbey_valley_aerial.jpg` + LORE §3 instead.
- [our-research-fallback] The Cataclysm intro (burned courtyard, Elly, cookies) is NOT in this
  footage; nothing about it should be trusted from any Cata+ source (LORE §10) — this clip is
  the anti-Cata confirmation, not a Cata source.

## 2. clip_abbey_walk.mp4 — façade, trainer plaza, wolves in the oaks

What happens: t0–4 the player walks up a **grass bank toward the abbey façade**; t5–12 quest log
open with a group of robe-clad trainer NPCs at the wall (t8: *Wolves Across the Border* full
quest text legible); t13–23 running west/south through open oak woodland, casting a glowing
staff, killing wolves (grey wolf corpse at t~20–21, `Timber Wolf Level 1 Beast` tooltip).

**Abbey approach composition (t2 full-res):** the limestone wall fills the whole upper
background — warm sun-lit ashlar courses, tall arched **stained-glass windows** (gold tracery,
green/gold/blue panes, ~2 window-widths apart); a low stone plinth line at their base; a row of
wood barrels + planks stacked against the wall; **conical topiary cypresses** in a loose line on
the lawn; the lawn itself is a gentle ~10° bank with scattered leaf litter. NPC cluster
(Eagan-type trainer + 2–3 monks in violet) sits right-of-centre at 1/3 depth.
**Tower read-distance: NOT ANSWERED by this clip** — camera never looks up; the abbey's tower/
spire is outside frame in all 24 s. [our-research-fallback] use `abbey_valley_aerial.jpg`:
tower reads as the tallest mass on the skyline, visible from anywhere in the valley.

**Road / camera-height feel:** third-person chase camera ≈ 3–4 m behind, ≈ 2–2.5 m above feet,
slight downward pitch; standing character occupies ~22 % of frame height; running, ground plane
fills the lower half and the destination drifts to a vanishing point near the top third. Roads:
near the abbey a **warm tan dirt path with pale stone setts/edging**; plaza cobbles read as warm
grey-tan in sun (compression softens them — palette from `tex_cobblestone` notes + wiki stills).
Further out the trail degenerates to trodden earth. Steps at the church are broad and shallow
(~10°-ish feel), flanked by low plinths.

**Tree density read (t14/t21):** open parkland — 8–15 massive flared-trunk oaks visible at once,
trunk spacing ~8–14 m, clear sightlines 30–60 m between trunks, understory pure grass + leaf
litter (no brush), canopy a high broken ceiling of dark-green masses with warm sky-gap glow
between. Trunks: smooth warm tan bark, huge buttressed bases (2–3× shaft width at grade), first
fork at ~4–6 m, root flares grabbing the ground — very "copyable silhouette". Near the abbey
trunks thin out and formal conical topiaries replace wild trees (garden zone).

**Water:** a pale blue-grey ribbon glimpsed between trunks at t14 (the river/pond west of the
abbey) — distant water reads as flat light band, no foam, so distance water can be a cheap
material; only near shots need ripple.

**Floating UI:** red-pink `XP: 85` floaty over the kill group; green friendly nameplates; purple
friendly player names; a `Level 9 Stormwind Guard` tooltip bottom-right (guards do patrol the
abbey approach); faint rainbow shimmer over barrels at t5 (loot sparkle / compression artefact —
do not model). Chat references "Garrick" plausibly *Bounty on Garrick Padfoot* (too blurred to
quote; treat as suggestive, LORE §4 is authoritative).

Actionable for build:
- [footage] Approach composition: bank → wall-with-glass → NPC cluster right-of-centre. Keep
  façade wall low-angle; the *windows* are the read, not a tower.
- [footage] Oak recipe: buttress flare + clean shaft + high fork + blob canopy; 10–14 m spacing;
  nothing under them but grass/leaves.
- [footage] Abbey garden = planted row of dark conical topiaries between lawn and wall.
- [footage] Combat clearing = the same orchard, no separate arena; wolves roam within ~40 m of
  the trainer spot.
- [footage] Camera: keep low (2–2.5 m), close (character ~1/5 of screen) — the 480p read is
  intimate, not cinematic.
- [our-research-fallback] Bell tower read-distance, bridge, vineyards — absent from this clip;
  use wiki stills (`abbey_valley_aerial.jpg`, `northshire_vineyards.jpg`, `map_northshire_valley.jpg`).

## 3. clip_elwynn_scenic.mp4 — UI-less cinematic Elwynn flight (era AMBIGUOUS — medium confidence)

Path (from both sheets): t0–3 low glide over lush meadow among oaks, fallen log + stump, pale
water on the left, grey jagged peaks on the skyline; t4–11 approach + orbit a **round stone
watchtower** (white-grey tower rising above the canopy, blue-roofed settlement rooftops beyond);
t12 a small **graveyard chapel** (white, pointed portal, dark pelt/wolves before it, cone topiaries);
t13–23 drift through an oak orchard with a **fenced grey road** (2-rail post-and-rail, light wood)
and blue water glimpses through the trunks.

**Era honesty:** no HUD → no way to date the client from frames. Content = 1.x-compatible
landmarks only; nothing Cataclysm-specific appears (no vineyard fires etc.), but I cannot *rule
out* a Cata+ client. **Treat everything below as mood support for Classic-verified wiki stills,
not as primary canon.** If it disagrees with LORE §2/§3, LORE wins.

- **Tower read-distance (the real answer for watchtowers):** tower is identifiable as a
  pale vertical cylinder poking above canopy at ~40–60 m; crenellations, corbel course and
  arrow-slits only become legible inside ~15 m (t8 close orbit: rounded merlons, dark slit
  slots, a tiny red banner fleck, fire/platform glow on the summit, rubble-skirt at the base).
  → build distant towers as silhouette + 2-tone value contrast; detail is a near-asset luxury.
- **Water look:** flat, highly saturated azure; no translucency, no foam lines, shore is pale
  grey stone/sand band. Distant water = flat colour chip. Perfectly copyable cheap recipe.
- **Tree density:** densest of the three clips — 12–20 trunks per frame, spacing 6–12 m,
  ~60–70 % canopy shade with dark blue-green shade on the grass; same oak archetype as
  abbey_walk but younger/smaller flares; scattered bones/rubble specks on the floor.
- **Roads:** grey setts ~3–4 m wide with wooden post-and-rail fence on one side; road + fence
  together = "inhabited Elwynn" signature.
- Sky: bright azure with soft white clouds and grey saw-tooth mountains (Redridge wall) —
  keep mountains grey, not blue, on the skyline.

Actionable for build:
- [footage — medium confidence] Watchtower LOD recipe (silhouette >40 m, detail <15 m).
- [footage — medium confidence] Water = saturated flat blue chip + pale shore band.
- [footage — medium confidence] Fenced-road dressing: light 2-rail fence, one side only.
- [footage — medium confidence] Deep-forest shade on grass goes bluer/darker than sunlit lawn —
  cheap 2-tone ground trick.
- [our-research-fallback] Any zone-layout claim (where tower/roads actually are) must come from
  `map_northshire_valley.jpg`/LORE §2, not this clip.
- [our-research-fallback] Abbey bell tower sightlines: not in any clip → wiki aerial stills.

---

## 4. Artifacts created by this pass (all in `docs/references/sheets/`)

- Contact sheets (mine, 1 fps, 424 px tiles, 4×3): `q_abbey_walk_a/b.jpg`,
  `q_elwynn_scenic_a/b.jpg`, `q_spawn_intro_a/b.jpg` (frames 0–11 s = `_a`, 12–23 s = `_b`).
- Full-res probe frames (854×480): `q_frame_{clip}_t{2,8,14,21}.jpg` (12 files).
- Pre-existing researcher sheets `sheet_*.jpg` left untouched; not re-analysed (same sources).

## 5. Cross-clip caveats

1. 480p low-bitrate: expect crushed reds/greens; do palette extraction from wiki stills only.
2. Client is classic-*style*, not 2006 — quest/layout evidence is solid, texture-era evidence is soft.
3. elwynn_scenic is UI-less → no date → medium confidence throughout (flagged per bullet).
4. Companion audio asset on disk (`sfx_harp_gliss_C_PD.oga` + sidecar) belongs to Explorer-C's
   open-license pass (see `NOTES_CLIPS_C.md` §3), not covered here.
