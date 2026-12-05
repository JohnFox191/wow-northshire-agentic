# GAME DESIGN & IMPLEMENTATION PLAN — WoW Classic: Northshire Valley

> **Project**: Playable browser recreation of World of Warcraft Classic's Human first zone
> (**Northshire Valley / Northshire Abbey, Elwynn Forest**), stylized 3D WebGL2.
> **Stack**: Vite 5 + TypeScript (strict) + Three.js r169 · DOM/CSS HUD · 2D-canvas minimap · WebAudio procedural sound.
> **Ground truth**: `docs/LORE_AND_REFERENCES.md` (quest IDs, quotes, coords, palette, HUD spec) — binding.
> **Primary perf constraint**: must run in **headless Chromium/SwiftShader at 1280×720 with ≥10 FPS** (playtests run there). Desktop GPUs should hit 60.

---

## 0. Design pillars

1. **"You are in Northshire for the first time."** Spawn on the cobble road, tower on the horizon, `!` over Deputy Willem. The whole valley is walkable within ~180 m of the Abbey steps (lore §5: it is *tiny* — honor that).
2. **Classic-exact content, not Cataclysm myth.** The verified 12-quest chain, real NPC roster/quotes, real bestiary (defensive kobolds, hostile Defias, linked wolves). §10 myths are banned.
3. **Hand-painted stylization via pure procedural textures.** No external image assets at runtime (repo stays asset-light; SwiftShader stays fed): every texture is generated at boot into `CanvasTexture` (grass mottle, limestone coursing, terracotta tile, cobble, bark, water foam, parchment, steel). Palette = lore §7 final column.
4. **Silhouette-first art.** Chunky low-poly forms, saturated lambert shading, one warm directional + hemisphere ambient, distance fog `#c9dcea`. Blob shadows, no realtime shadow maps.
5. **Feel it, not film it.** Screen shake on hits, floating combat text, bobbing `!`/`?`, coin cascade on turn-in, 3-note level-up fanfare + golden pillar. Every Classic ear-cons reproduced procedurally.

---

## 1. Rendering & performance budget (SwiftShader law)

| Budget | Target |
|---|---|
| Canvas | 1280×720, `pixelRatio ≤ 1`, antialias **off** (CSS `image-rendering` default; optional `?aa=1` query) |
| Draw calls | **≤ 140** (instancing mandatory for trees/grass/rocks/fences/grape rows) |
| Triangles | ≤ 160 k |
| Materials | `MeshLambertMaterial` (+`MeshBasicMaterial` for water/UI-space sprites); **max 24 materials**, shared |
| Lights | 1 directional (no shadows), 1 hemisphere, up to 4 point (interior/bell tower) |
| Textures | ~20 procedural canvases, 128²–256², `generateMipmaps` on, anisotropy 1 |
| Fog | `FogExp2(#c9dcea, 0.0055)` — atmosphere + hides far cull |
| Auto-quality | Rolling FPS < 9 for 5 s → disable grass instances, shrink far plane to 120 m |
| Post | **None.** Pseudo-bloom via emissive sprite halos + CSS radial vignette overlay |

Renderer: `new THREE.WebGLRenderer({ antialias:false, powerPreference:'high-performance', preserveDrawingBuffer:true })` — `preserveDrawingBuffer` so CDP screencast frames are always valid.

## 2. World layout (all coords in metres, origin = Abbey north-door; +Z = south, +X = east; map%→m ≈ ×10, west-85 flipped — `data/layout.ts` is the single source, derived from lore §2 table)

```
                     N  ▲▲▲ Echo Ridge ridge (pines) ▲▲▲
                        ⛏ Echo Ridge Mine (-X≈-8,Z≈+115)  workers/laborers, interior tunnel
              🐺 wolf pack    · kobold camps ·      🐺      (valley north bowl)
        ┌────────────────────────────────────────────────┐
        │  farm plots W           ⌂ Eagan (rack, pelts)  │
        │  ┌────────────┐   VENDORS·wagons W-court       │
        │  │ NORTHSHIRE │  ★McBride (N door) ✚graveyard  │
        │  │   ABBEY    │  ▣ bell tower (Neals) 🏋Llane  │
        │  │ cruciform  │──═╗ Willem at gate (+ Milly wagon NE)
        │  └────────────┘   ║  cobble main road S        │
        │  W road → tower   ║        ~~~~ Northshire River ~~~~ (N→S, x≈+65)
        │                   ╟──stone bridge (E road → Eastvale arch, blocked by "log pile" wall)
        │        S ROAD ════╩═══╗ ═══ vineyard rows SE (trellis ×5 + red barn)
        │              guarded  ╚═ river bridge   ⌡ Garrick shack E (57.4/48.2 → x≈+130,Z≈+58)
        │              PASS GATE + south bridge → "to Goldshire" trigger
        └────────────────────────────────────────────────┘
```

- **Terrain**: 400×400 m `PlaneGeometry` 160×160 segments, heights from a hand-tuned analytic function (valley bowl + north ridge walls + river trench carve) baked into vertices; splat-painted vertex colors (grass base `#4a7a2e`, sunlit `#93a44b`, dirt roads `#8a744e`, cobble plaza `#9a968c`, shadow olive `#31441f`).
- **River**: animated water plane strip (scrolling normal-ish UV on a cheap custom shader: two sine-rippled `CanvasTexture`s blended), foam quads at the north waterfall; louder audio within 25 m of water.
- **Bridges**: 2 stone arches (you + torus segment), wooden railing posts. East bridge road ends in a felled-log blockade ("road to Eastvale closed — logs"), south bridge exits to guarded PASS GATE with 2 Stormwind-banner guards + invisible exit trigger for *Report to Goldshire*.
- **Abbey** (cruciform, ~40 m nave, 25 m tower): Nave + transepts + apse (box+cylinder+cone roof forms, `#bcc2c8` stone w/ painted coursing canvas, `#b0503a` tile roof with darker ridges), octagonal 3-tier bell tower + spire + weathervane, rose window (emissive stained-glass canvas: blue/gold ring), lancets along nave, arched N/W portals (walk-through: door quads open), cobble plaza, wooden post-rail gate, blue Stormwind banners (plane geometry, vertex-sine flag animation), vendor wagons ×4 (canvas tilt), lamp posts + planters.
- **Abbey interior** (single great hall + right corridor, low ceiling, sconce points, weapon racks/bookcases/tables, Wounded Trainee NPCs lying along walls, carpet runner; stairs implied not traversed — Neals' turn-in happens at the base stair landing with the bell visible above; audio bell toll). Basement cage flavor via a short cellar stub off the hall (ropes, cages, kobold bones — pure dressing).
- **Echo Ridge Mine** N: rock cut (displaced rock masses), timbered portal, mine-cart + rails, lanterns, tents, dig-scratches; interior = one bent tunnel 40 m with Laborers + Small Steel Shovel sparkle nodes. Distant pick-strike audio from the camps.
- **Vineyards SE**: 5 trellis rows (instanced posts + wire + grape-cluster cards), red barn, crates (quest interactables ×8 spawn on accept), barrels, and past the bridge the ramshackle **Garrick shack** with bedroll, campfire, Battered Chest prop.
- **Dressing** (instanced): oaks ×~90 (fluted trunk + 4-lobed canopy cards), pines ×~120 on ridges, grass tufts ×~1800 (billboards, wind-sine in vertex shader via `onBeforeCompile`), wildflowers (red/white dots), haywheels, rocks, fences along farm loop, signposts ("Northshire Abbey →", "Westbrook Garrison ←", a tiny "Beware of Hogger" joke sign SW).
- **Sky**: vertical-gradient skydome (zenith `#718FB7` → horizon `#c9dcea`), sun disc sprite, 3 static cloud-card layers; time frozen in golden late-afternoon (lore §7 lighting).

## 3. Player, camera, controls

- **Class**: fixed Warrior "citizen-volunteer" (rage resource — Classic L1 reality). Customizable name in boot card; race male/female toggle affects palette only.
- **Camera**: 3rd-person follow spring cam — orbit: **right-mouse drag** (or LMB-drag when nothing under cursor), wheel zoom 3–12 m, auto duck-into-orbit behind player if ray blocked (no ground clipping: camera capsule vs terrain height). Default: 6 m behind, 15° down, matching `abbey_valley_aerial.jpg` hero composition at spawn.
- **Movement**: W/S/A/D camera-yaw-relative, Shift = run (7 m/s walk→9), turn-during-run feel; **no jump** (Classic). Facing animates with 120°/s ease. Slope-safe (raycast ground snap + tilt).
- **Input map** (Classic muscle memory): `Tab` cycle hostile targets (nearest 45°, range 30 m); `1`–`6` abilities; `L` quest log; `M` big map (parchment canvas map with ?-styled landmarks + your arrow); `B` bag pane; `H` show/hide UI overlays; right-click portrait/target deselect; `Esc` menu-lite (hide UI, volume). Click world unit → select (nameplate + tooltip under cursor); right-click unit → interact ("Talk to" green / "Attack" red). Interact key also `E` fallback + `F` (both bound).

## 4. Combat (melee-first, rage, Classic cadence)

- Auto-attack: 2.0 s swing, white dmg `9-13+STR`, range-check arc ≤ 5 m behind front; swing SFX + hit flash + 8 px screen shake + floating text (`player text white on mobs? Classic: player dmg = white; crits yellow`). Crit 5% ×2 yellow + "Critical!" text.
- Hotbar: **1** Auto-Attack toggle · **2** *Charge* (20 rage, leap ≤18 m, 1.5 s stun, dust Puff) · **3** *Heroic Strike* (10 rage, next swing +6, 0.8 s GCD shared) · **4** *Intimidating Shout* (30 rage, 8 m fear 3 s — kobolds flee yelling "Yiieeeee! Me run!") · **5** *Bloodlust…no —* **`5` *Rend*** (8 rage, DoT 3 dmg×5 s) · **6** *Bandage/Healing-Aid* (2 uses, out-of-combat regen +30) — GCD 1.5 s radial sweep on all slots; slot flash on GCD. Rage: +7/auto hit, +5 per 10% HP lost (Classic-ish); decays out of combat.
- Regeneration: sit not implemented; out-of-combat HP regen ×4 after 5 s.
- Loot: corpse click → tooltip-tile window with copper (4-6c kobolds), *Tough Wolf Meat* (auto-quest-tagged), *Red Burlap Bandana*, *Small Wooden Hammer*, *Small Steel Shovel*; empty → "Empty". Corpse fades 30 s.
- **Death**: rare at defensive mobs, but implemented: death → grey screen desat + "Release" spirit button → rebirth at Abbey gate (no durability shame spiral at L1-5).

## 5. Enemy AI (state machine, lore-exact aggro flags)

States: `idle(wander/pick anim) → check → chase → return → dead`; `flee` for kobolds <25 % HP.
- Aggro radii: **kobolds/wolves/timber: 0 m combat-only (must attack or be attacked; aggro line on first hit)** — matches Classic "defensive". **Defias Thugs/Garrick: 12 m hostile** ("They call themselves the Defias" — first hostile threat the player meets). Guards (Stormwind Infantry patrolling gate/abbey) are friendly AI that assist the player vs hostiles (they never lose) — sells safety.
- Leash 45 m / return-run; **wolf pair linked assist** (shared packId, per lore mangy/young pair) ; pack aggro for kobolds within 10 m of first-hit.
- Behavior flavor: kobolds hold candle (flicker point-sprite), "dig" anim near mine; wolves wander loop, yip-bark on aggro (bark, not howl — lore §9); Defias lean on trees, patrol vineyard, aggro line "That's what ya get!"; Garrick has a Thug companion + aggro line "For the People's Brotherhood!"
- Fleeing kobolds scream line (text bubble + squeal SFX). "You no take candle!" on aggro — mandatory.

## 6. Quest system (data-driven; the soul of v1)

`data/quests.ts` = the lore §5 table verbatim (IDs, levels, XP, objectives, full verbatim text, reward item choices). Runtime: `QuestState { notStarted, available, active, complete(readyForTurnIn), turnedIn }`; counters increment via event bus (`kill:kobold_vermin`, `loot:tough_wolf_meat`, `interact:mcbride`…). Gates: Willem gives *A Threat Within* → McBride unlocks Kobold/Wolf branches; **level gates** Defias (L4) & Milly (L4) chain (auto-suggest on level up via chat "New quests available!"); *Report to Goldshire* at L5 after any two branch quest completions; carry-documents → run to south gate trigger → end card ("You have proven yourself. Goldshire awaits… (demo ends — continue the legend)").

Markers: yellow `!` / grey `?` / none — DOM-projected sprites above NPCs, bob ±0.4 m period 1.2 s, glow, **see-through terrain** (rendered as UI layer). Quest log: parchment panel (canvas-textured CSS, iron corners), gold quest names, objectives (completed green ✔), reward block w/ item icons + choice radio (Skirmish/Wolves/Thieves/Grape), Accept/Complete stone buttons, close X. Tracker under minimap: "Quests" gold header + compact objectives, updates live. Dialogue window: NPC portrait frame + verbatim text + quest offer buttons; gossip option for flavor NPCs (quote table lore §4).

**XP curve** tuned so 4-branch completion lands ~L5 mid (Classic-true: total chain ≈ 2500 XP; L5 needs ~2100 cumulative — matches real Classic pacing; table in `data/xpCurve.ts`).

## 7. NPCs

`data/npcs.ts` = lore §4 roster, positions converted from map% by `layout.ts`. Visible models for: Willem, McBride, Eagan, Milly (+wagon), Neals (bell tower base stair), trainers (Llane, Anetta, Ashley; others portrait-only), vendors ×3 + Danil wagons, Drusilla+Dane (graveyard), Falkhaan (rest bench S road), Wounded Trainees ×3, Stormwind Infantry ×2 patrol, Brother Sammuel (interior). Each NPC: low-poly humanoid (shared rig, per-NPC color parts: robes/mail/leather, capes, halos for monks), idle bob + occasional gesture (event timer), name label (gold, always readable <30 m), interaction bubble on quote.

## 8. HUD (Classic 1.12 replica — lore §8 binding; DOM/CSS, crisp at 1:1)

All elements per spec §8: player frame (green health `#1f8a2e`, rage red-orange `#d78900`-style), target frame, **minimap** 150 px canvas (top-down world paint: green disc, roads, river, abbey block, gold filigree ring via CSS conic-gradient + bezel PNG-canvas, N compass, lowercase "Elwynn forest" banner, quest gold arrows on ring, white player arrow, +/− zoom buttons functional), 2×6 action bar (slots 36 px, bezels, hotkey digits, cooldown sweeps), **segmented blue XP bar** with floating `XP: 152772/188020`-style text (live values), buff row, 6-slot bag bar (loot fills real slots), chat/combat log bottom-left (tabs General/Combat, system red `#ff4d4a`, quest yellow `#fff000`, loot/skin orange), nameplates (DOM, projected; red hostile + level, health ticks; friendly hidden), tooltips (brown-purple `#20142a`/gold border, ivory text), floating combat text (own=white, crit=yellow, taken=purpleish, mob-dmg=white on player), level-up golden pillar FX + fanfare + "Level 2!" toast, `!/?` projection layer, boot/loading card ("Loading Northshire…" w/ loading-bar & lore tip text). Font: self-hosted **FRIZ Quadrata-like** is non-free → open `Cinzel`-ish serif substitute **NOT downloaded at runtime** → we ship a compact inlined open-license display font subset via base64 woff2 at build (FRIZ-style), fallback Georgia serif; numerals styled with `-webkit-text-stroke` outline.

## 9. Audio (WebAudio, 100 % procedural — no assets)

`AudioEngine` with master→compressor bus; music manager: Elwynn-style pastoral theme (D major, 66 bpm: string pad from detuned saw+LP, harp arpeggio plucks = exp-decay triangles, answering french-horn-ish triangle melody) on loop w/ cross-fade to abbey-interior choir pad + 2.5 s reverb (Convolver with generated IR) near doors. Beds: wind (filtered pink noise), birds (FM chirp motifs 6-14 s randomized), river (bandpass noise, proximity gain), mine picks (filtered impulse 6 s loop far), vineyard creak. SFX set (all synth): swing whoosh (bandpass sweep), flesh thud, metal clang on guards, wolf bark-yip (two-formant blip), kobold squeal (rising FM squeak), Defias grunt, UI: harp gliss (accept), double chime + coin cascade (turn-in), objective `ting`, error thud, bag rustle (noise burst), level-up 3-note brass fanfare + shimmer (arpeggiated triads up + shimmer noise), bell toll (FM with long tail) hourly-ish + on Neals turn. All gated behind first user gesture (autoplay policy); `H` mute, volume in Esc menu.

## 10. Source architecture (parallel-safe contracts)

```
src/
  main.ts                 boot: create Game, wire systems, RAF loop, query-param flags (?aa=1, ?perf=1, ?headless=1 disables audio)
  core/    Game.ts (facade + system registry + event bus) · Input.ts (keymap+mouse state) · EventBus.ts · Random.ts (seeded) · math.ts
  world/   Terrain.ts · River.ts · Roads.ts · Abbey.ts · Interior.ts · Mine.ts · Vineyard.ts · Props.ts · Trees.ts · Grass.ts · Sky.ts · World.ts (assembles, exposes queries: heightAt(x,z), isWalkable(pos) → NavGrid 80×80, roadSpline)
  entities/ builders/ (Kobold.ts Wolf.ts Human.ts Defias.ts props parts) · Npc.ts · Enemy.ts (AI §5) · Guards.ts · PlayerAvatar.ts (anim state machine: idle/walk/run/attack/death, cheap boneless part-rotation)
  combat/  Combat.ts (targets, swings, rage) · Abilities.ts (data+impl) · Loot.ts · FloatingText.ts (pool of 40)
  quests/  QuestDb.ts (verbatim §5) · QuestSystem.ts (state machine, markers, tracker, log, dialogue)
  ui/      Hud.ts Minimap.ts QuestLog.ts Dialogue.ts Chat.ts Nameplates.ts Tooltip.ts BootCard.ts LevelUpFx.ts BigMap.ts
  audio/   AudioEngine.ts Music.ts Sfx.ts Ambient.ts
  data/    layout.ts (THE coordinate bible, map%→m) · quests.ts npcs.ts spawns.ts xpCurve.ts items.ts palette.ts
  state/   Save.ts (localStorage autosave: level/xp/quest-state/position — nice-to-have, must not break anything)
index.html                #ui-root overlay divs + boot card; styles in ui.css (Classic frame textures = CSS gradients, no image files)
vite.config.ts  tsconfig.json strict+noUnusedLocals (build MUST pass `tsc --noEmit && vite build`)
```

**Contract rules for parallel work (§ 3a/3b):**
- `data/*` + `core/EventBus` + `core/Game` facade + `world/World` queries are written by **3a first** (day-1 stubs committed as a skeleton in one commit); 3b then only adds files under `combat/ quests/ ui/ audio/ entities/` and registers systems via `Game.registerSystem(name, {init,update})`. Nobody edits another's files except `main.ts` wiring, done via 2-line merge blocks pre-agreed: `world = new World(...); quests = new QuestSystem(game); hud = new Hud(game); audio = new AudioEngine(game)`.
- Event names are the API: `player.moved`, `target.changed`, `combat.hit`, `mob.died {npcId, kind}`, `loot.acquired {item, count}`, `quest.accepted/progress/complete/turned`, `levelup`, `interact.npc {id}`, `marker.refresh`.
- Types live in `state/types.ts` owned by me (orchestrator) — frozen at 3a skeleton commit.

## 11. Milestones & acceptance criteria

- **M0 (3a)**: world renders, spawn cam per hero-shot, WASD+camera solid, fog/palette right, perf ≥10 FPS SwiftShader, `tsc+build` green, pushed.
- **M1 (3b)**: NPCs+quest chain end-to-end (accept→progress→turn-in→chain to Report to Goldshire end card), combat with 6 abilities, AI aggro rules per lore, HUD+minimap+log+tracker, audio set, level-ups to 5, pushed.
- **M2 (integration, me)**: merge, smoke via cdp skill, `playtests/smoke/` evidence, fix wiring, tag `v0.1-playable`.
- **Round-1 playtest bar (reviewer)**: 0 console/page/network errors; scripted playthrough §5-step walkthrough reaches level 2+ with quest turn-in; ≥5 named shots; continuous video <10 MB; contact sheet; FPS telemetry; written P0/P1/P2 critique `docs/REVIEW_ROUND_1.md`.
- **Round-2 bar**: all P0/P1 fixed & visually proven; ≥L4 progression shown; video <10 MB; comparison verdict in `docs/REVIEW_ROUND_2.md`.

## 12. Risks & mitigations

| Risk | Mitigation |
|---|---|
| SwiftShader FPS collapse | §1 budgets, auto-quality, instancing, no shadows/post; measure in M0 smoke |
| Parallel 3a/3b merge hell | contract-first skeleton commit; disjoint file ownership; integration by me before review rounds |
| DOM HUD perf in headless | HUD is static-position DOM + ≤40 projected nodes updated at 10 Hz (not 60) — CDP screencast captures it fine (smoke-verified screencast works) |
| Font licensing | self-subset open display font inlined; no runtime CDN (sandbox may have no net) |
| Headless audio autoplay | audio engine starts on first injected click (`page.mouse.click` in harness); headless guard `?headless=1` optional-mute |
| Death/softlock (quests) | every objective re-obtainable (respawning mobs/nodes), dialogue re-offer always, `Report` trigger wide |
| Video >10 MB | crf 28→30 escalation rule in cdp-visual-evidence skill |

## 13. Git workflow

`main` only. Commits: `feat(world): …`, `feat(gameplay): …`, `fix(round1-P0): …`, `playtest(roundN): …`, `docs: …`. Push after M0, M1, M2, R1, polish, R2, final. Reference images stay in `docs/references/`; playtest frames dir gitignored (only encoded artifacts + contact sheets + shots committed). Author identity: `Qwen3.8-Flash-Next (B300 Agentic) <qwen38-b300-agent@users.noreply.github.com>`.
