# QA Round 3 — Player-Facing Polish Backlog (from live playtest review, 2026-12-06)

Source: player/QA review of the latest playable build, gameplay videos, contact sheets, and handoff report.
**Priority order below is the order of work. Player-visible fixes only — no meta-auditing this round.**

## P0 — Gameplay, Controls & Collision

### 1. B38 — Corpse loot clicks silently dropped (~33–38 % failure)
Clicking a dead mob's corpse fails to loot ~1 in 3 times: no window, no message, nothing.
Fix the real game-side cause (raycast/pick sphere, corpse state/cooldown/hit-target race, camera-move click threshold):
- generous corpse pick volume (the corpse is bigger than the hitbox that was live);
- crisp visual sparkle/highlight on loitable corpses in range;
- reliable right-click **and** `E` loot interaction (target-the-corpse-then-E like Classic);
- looting must work **100 % on the first attempt** when the corpse has loot; an empty corpse must SAY so
  ("The corpse is empty") instead of silently dropping the click. Distinguish raycast miss from empty roll.

### 2. Camera & geometry clipping
- **Abbey sign slam**: approaching the Abbey entrance arch, the camera slams into the big `NORTHSHIRE ABBEY`
  sign board, filling the screen with blurry letters and hiding Deputy Willem. Fix third-person camera
  collision/pull-in AND raise/re-proportion the sign cleanly above camera height (or fade obstructing props near camera).
- **Parapet/wall walkways**: player clips chest-deep into wooden deck / stone parapet on Abbey walls. Fix floor/wall collision heights.
- **Echo Ridge Mine (B30/B31)**: players stall walking into the buried mine; `heightAt` breaks inside the drift.
  Make entrance → interior drift → chamber fully walkable with proper cave ceiling/floor collision and atmospheric lantern lighting.

### 3. Classic quest-flow pacing (Kobold Camp Cleanup)
`requiresLevel: 2` on Kobold Camp Cleanup forces ~11–12 aimless kills (70–95 s) before quest 2 exists.
In Classic Northshire, turning in *A Threat Within* to Marshal McBride unlocks *Kobold Camp Cleanup* at **Level 1**.
Adjust gating + early XP curve so the chain flows from L1 with no artificial grind.

## P1 — Visuals, 3D Art, Atmosphere, UI

### 4. Forma-powered silhouettes (ship real `.glb` via the `forma` CLI)
Player reads as a stiff box from behind. Craft richer stylized low-poly models:
- **Player Warrior**: pauldrons, tunic/armor silhouette, visible sword + Stormwind shield, better idle/walk/swing motion.
- Key NPCs/mobs: Deputy Willem, Marshal McBride, kobolds (glowing candles), Defias thugs (red bandanas).

### 5. World grounding, water (B8), Elwynn atmosphere
- **River (B8)**: muddy grey-green today → sunlit Classic Elwynn azure/blue with animated ripples + specular sheen.
- **Floating props audit**: dark blobs/tree canopies float above the hill silhouette (e.g. ridge above the Vineyards) — ground or remove every one, valley-wide.
- **Waterfall**: flat grey vertical strip → layered rushing water + foam splash.
- **Lighting**: overcast/dark grass → warm sunlit golden-green Elwynn; clearer dirt paths; warm campfire light pools at the Kobold camp.
- **Abbey interior**: loud checkerboard floor + bright flat blue box → warm stone flagstones, Stormwind carpet runner, wooden pews/lectern/altar, warm sconce lighting.

### 6. UI cleanliness
- Stop spamming `Auto-quality: reduced (render scale …)` into the main RP chat log — move system/quality notices to a quiet `info` channel (this closes ui-vfx's pending info-channel item).
- Nameplate de-overlap + target-highlight emphasis so stacked kobold-camp health bars stay readable.

## P1 — Real Abbey performance (fix root geometry/dressing cost, not blur)

### 7. ≥10 fps at the Abbey with crisp visuals
Own data: `dressing` alone adds **+41.6 ms** (~87 % of removable frame cost); `ms ≈ 10.2 + 1.13·tris_k + 1.84·mean_overdraw`.
Genuinely optimize dressing/trees/Abbey draw (instancing, distance LOD/culling, leaner low-poly canopies, kill overdraw)
so the Abbey runs **≥10 fps at renderScale ≥ 0.65** without looking barren.
Perf bar itself does NOT move: ≥10 fps at CSS 1280×720 adaptive AND ≤5 % frames > 250 ms; native renderScale=1.0 numbers stay published unsoftened.

## Lane file ownership (avoid merge collisions — stay inside your lane)
- `fix-loot-quests-mine`: loot/interaction code (`src/game/Loot*`, click/raycast handling), quest gating + XP data (`src/data/quests*` — coordinate: `gameplay-data` lane is live, do NOT edit its files; if it owns quest data, make gating changes there minimal and additive), mine/cave world code (`src/world/Mine*`/`EchoRidge*`).
- `fix-camera-collision-ui`: camera controller + collision (`src/core` camera files), prop obstruction fade, parapet collision heights, chat/HUD channels + notice routing (`src/ui/*`), nameplates.
- `art-forma-characters`: new `.glb` assets (`public/models/**`), player/NPC model assembly + animation files. Abbey INTERIOR props are art-only.
- `world-atmosphere-water`: lighting/sky/palette, water surfaces + waterfall, prop grounding (positions only, no mesh edits).
- `perf-abbey-lod`: dressing/prop culling + instancing + LOD (`src/world/Formation*`/`Dressing*`/tree code), draw-budget plumbing.
- `qa-round3-recorder`: `playtests/round3/**` + driving scripts only.

## Evidence bar (every lane)
- Before/after screenshots in `playtests/round3/<lane>/` (full 1280×720), plus a short gameplay video < 15 MB where motion is the fix
  (`ffmpeg -c:v libx264 -crf 28 -pix_fmt yuv420p`).
- Real gameplay smoke (`node tools/gameplay_smoke.cjs http://127.0.0.1:<port>/`) on YOUR build; assert the served bundle name
  out of the returned HTML before measuring (a 200 does not prove it is YOUR artifact).
- Perf lane: Daytona-measured fps at locked tiers; local box drifts ~30 % under a fixed artifact — stamp time + artifact.
- `npx tsc --noEmit` and `npm run build` green. Commit on your lane branch; report the sha + falsifiable claims (command + expected output).
