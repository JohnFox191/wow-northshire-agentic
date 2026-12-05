# AUDIT_CONTRACT — pre-merge safety net for skeleton f3424b8

Scope: `src/state/types.ts`, `src/core/{Game,Input,EventBus}.ts`, `src/main.ts`, `src/data/*`, stub systems, `index.html`, `src/ui.css`, `vite.config.ts`, `tsconfig.json`, `package.json`/lock, `tools/boot_check.cjs`, `docs/GAME_DESIGN_AND_PLAN.md` §10. READ-ONLY audit; five parallel worktrees merge against these findings. Severity: **P0** = breaks merge/progression, **P1** = breaks feel/forces ad-hoc globals, **P2** = nit. Verified numbers are computed, not eyeballed.

---

## P0 — merge/progression breakers

### P0-1 · `Game` facade has NO system handles → implementers invent `window.__*` globals
`src/state/types.ts:148-161`. The frozen facade exposes only `bus/input/renderer/scene/camera/quality/world/player/registerSystem`. `src/main.ts:38-51` constructs `CombatSystem`, `LootSystem`, `QuestSystem`, `NpcSystem`, `EnemySystem`, `FloatingText` inline and stores **no references anywhere reachable through the typed `Game`**. Systems type their `game` field as the *interface* `Game` (e.g. `src/combat/FloatingText.ts:6`), so `game.combat.playerHp`, `game.quests.activeList()`, `game.loot.bag` will not typecheck. 3b's Hud/Minimap/Nameplates/QuestLog *must* read combat/quest/loot state → with types.ts frozen they will bolt on `window.__combat` and the merge is garbage.
**Fix (contract patch, mirrors the existing `world`/`player` forward-declare idiom, no import cycles):**
```ts
// state/types.ts — inside interface Game
npcs:    import('../entities/Npc').NpcSystem | null;
enemies: import('../entities/Enemy').EnemySystem | null;
combat:  import('../combat/Combat').CombatSystem | null;
loot:    import('../combat/Loot').LootSystem | null;
quests:  import('../quests/QuestSystem').QuestSystem | null;
floaters:import('../combat/FloatingText').FloatingText | null;
```
and in `Game.ts` add `npcs = null; enemies = null; combat = null; loot = null; quests = null; floaters = null;` fields. `main.ts` wiring becomes:
```ts
const combat = new CombatSystem(game); game.combat = combat; game.registerSystem(combat);
```
for each of npcs/enemies/combat/loot/quests/floaters. This replaces the `new X(game)` inline lines 36-41 — both worktrees MUST use this 4-var pattern so the merge block is identical.

### P0-2 · Destructive first-wins `pressed()` / `consumeClicks()` — shared keys starve every later system
`src/core/Input.ts:72-79` (`pressed` deletes on read), `:86` (`consumeClicks` swaps the whole array). Edges do live the whole frame (`endFrame()` at `Game.ts:67` runs after all systems) — but the *first caller per key per frame wins and everyone else gets `false`*, and the first caller of `consumeClicks()` gets **every** click. Planned consumers collide head-on, in `main.ts` registration order (npcs < enemies < combat < loot < … < questlog < dialogue < bigmap):
- `KeyE`/`KeyF` (interact): `NpcSystem` (dialogue), `LootSystem` (corpse), `QuestSystem` (vineyard crates / shovels / manifest) — NpcSystem consuming a stray `E` with no NPC nearby **kills crate-loot and corpse-loot forever** (no `peek` exists).
- `Escape`: QuestLog, Dialogue, BigMap, Esc-menu (4 consumers) — `questlog` (main.ts:45) registered first eats it; Dialogue/BigMap can never be Esc-closed.
- `clicks[]`: Dialogue (NPC click), Combat (mob target), Loot (corpse click), PlayerAvatar (LMB-drag-orbit end) — one `consumeClicks()` winner.
**Fix (exact, Input.ts):** per-owner consumption + peek, keeping the current destructive `pressed(code)` behavior when `who` is omitted:
```ts
private edgeOwners = new Map<string, Set<string>>();
private clickOwner = new Map<number, Set<string>>(); // clickIndex -> owners
peekPressed(code: string): boolean { return this.pressedEdge.has(code); }
pressed(code: string, who = '*'): boolean {
  if (!this.pressedEdge.has(code)) return false;
  if (who === '*') { this.pressedEdge.delete(code); return true; }        // legacy: first wins
  let s = this.edgeOwners.get(code); if (!s) { s = new Set(); this.edgeOwners.set(code, s); }
  if (s.has(who)) return false; s.add(who); return true;                   // once per owner per frame
}
/** frame-stable clicks; each system may take only what it owns */
frameClicks(): readonly ClickInfo[] { return this.clicks; }               // read-only, cleared in endFrame()
consumeClicks(who?: string): ClickInfo[] {
  if (!who) { const c = this.clicks; this.clicks = []; return c; }         // legacy router path
  return this.clicks.filter((c, i) => { /* once per (click, who) */
    let s = this.clickOwner.get(i); if (!s) { s = new Set(); this.clickOwner.set(i, s); }
    if (s.has(who)) return false; s.add(who); return true; });
}
endFrame(): void { this.pressedEdge.clear(); this.releasedEdge.clear(); this.edgeOwners.clear(); this.clickOwner.clear(); this.clicks = []; }
```
**Plus routing rule (contract, not code):** exactly ONE owner consumes shared inputs destructively — an `InteractRouter` in QuestSystem (registered last of the three, or use `frameClicks()` + `peekPressed`) that peeks, decides priority corpse > npc > crate > mob, and dispatches. All other systems pass their `who` string.

### P0-3 · Frozen `isWalkable` blocks the river with **no bridge/ford exception** → vineyard & end-card chain unreachable
`src/world/World.ts:56`: `return this.distToRiver(x, z) > RIVER_WIDTH * 0.55;` (blocked radius 4.95 m) with comment "no swimming in v1; **use bridges**" — but the World query contract (`docs/GAME_DESIGN_AND_PLAN.md:117`) and `layout.ts` contain **no bridge walkability carve-out**, and `PlayerAvatar.ts:45` gates *all* movement through `isWalkable`. Verified distances (node-computed, `distPointSeg` over `RIVER_PATH`):

| point | dist to river centerline | verdict |
|---|---|---|
| `LANDMARKS.riverBridgeE (40,-6)` layout.ts:39 | **2.59 m** (<4.95) | sits ON the water ✓ but **unwalkable** under stub rule |
| `LANDMARKS.sRoadSouthBridge (16,86)` layout.ts:51 | **3.25 m** | on water ✓, unwalkable under stub rule |
| `ROADS.vineyard` west end `(50,44)` layout.ts:71 | **0.00 m** | road starts in the *dead center* of the river — **no 3rd crossing exists in layout** |
| `ROADS.mainS` closest point `(12.8,87.8)` | **3.88 m** | road dips into water band next to south bridge |
| `ROADS.east` crossing point `(42.7,-6)` | **0.10 m** | road crosses centerline 2.7 m east of the bridge anchor |
| `LANDMARKS.spawn (-12,52)` | 47.2 m | clear ✓ |
| `LANDMARKS.southGate (2,104)` | 9.92 m | clear ✓ (Report-to-Goldshire route never crosses water ✓) |
| `ROADS.mineN` closest | 26.6 m | clear ✓ |

If the stub rule survives the merge (3a may well keep it — it's their file), the Defias crates (70,46), Garrick (112,60), grape manifest and the vineyard itself are behind a hard wall: **P0 progression lock**. Also note `layout.ts:56` comment says width "tapers 10→12" but `RIVER_WIDTH = 9` (layout.ts:61) — the block radius is derived from the wrong number either way.
**Fix (layout.ts, orchestrator-owned, both tracks read):** add the frozen crossing table and mandate it in the World contract:
```ts
/** Walkable water crossings: rect center, axis along-road, half-extents along/across road. isWalkable MUST return true inside these. */
export const CROSSINGS: { id: string; pos: Vec2; angle: number; halfLen: number; halfWid: number }[] = [
  { id: 'eastBridge',     pos: v(42.7, -6), angle: 0,               halfLen: 8, halfWid: 3.5 }, // arch along E-road, spans x34.7..50.7
  { id: 'southBridge',    pos: v(16.5, 87.5), angle: Math.atan2(10, -14) + Math.PI / 2, halfLen: 8, halfWid: 3.5 },
  { id: 'vineyardFord',   pos: v(50, 44),   angle: Math.atan2(2, 6), halfLen: 7, halfWid: 3 },   // shallow ford at vineyard road W end
];
```
and in the World query contract: `isWalkable(x,z)` = bounds ∧ (inside some `CROSSINGS` rect ∨ `distToRiver > RIVER_WIDTH/2 + roadShoulder`). 3a paints bridge/ford geometry from the same table; 3b minimap paints crossings so the HUD never shows a wall where the player can walk.

### P0-4 · Input hijacks the boot-card **name input** — no editable-target guard
`src/core/Input.ts:25-30`: window-level `keydown` adds every code to state and `preventDefault()`s `Tab, Space, KeyM, KeyL, KeyB, KeyE, KeyF, KeyH`. Design §3 (docs:70) requires a customizable player name typed into the boot card. Typing e.g. "THEMBAL" moves the player (E, M, B, L all game keys), Tab-trap breaks form fields, Space can't type a space, and `pressed('KeyE')` fires. Both tracks will assume the other guarded it → guaranteed ad-hoc divergence.
**Fix (Input.ts, top of the keydown listener):**
```ts
const t = e.target as HTMLElement | null;
if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return; // let the name field live
```

---

## P1 — breaks feel, or forces ad-hoc inventions at merge

### P1-1 · `BusEvents` completeness vs the 3a/3b builds (ranked list, one contract patch commit)
`src/state/types.ts:95-123`. What each parallel build will inevitably need and cannot add (types.ts frozen; TS `declare module` augmentation is technically possible but uncoordinated). Ranked by damage if missing:

| rank | missing API | why | minimal patch |
|---|---|---|---|
| **CRITICAL** | system handles on `Game` | see P0-1 | see P0-1 |
| **CRITICAL** | player control lock (charge leap / death / dialogue freeze) | Charge = "leap ≤18 m" (docs:78) fights `PlayerAvatar.update` input movement (`PlayerAvatar.ts:36-48`); death needs input freeze. position is a public mutable field → 3b will write it behind 3a's back. | `'player.control': { locked: boolean; reason: 'charge' \| 'dead' \| 'dialogue' \| 'endcard' }` + PlayerAvatar honors it |
| **CRITICAL** | camera shake | design pillar 5 (docs:17) "8 px screen shake on hits" — camera owned solely by PlayerAvatar (`PlayerAvatar.ts:52-68`), zero API. Combat would lerp-fight the camera. | `'fx.shake': { mag: number }` consumed by PlayerAvatar |
| **CRITICAL** | interact focus / world pick | Design §3 "Click world unit → select (nameplate + tooltip under cursor)" — Dialogue/Loot/Nameplates/Tooltip/Combat all need "what is under the cursor". Nothing in the frozen API raycasts. | `'interact.focus': { kind: 'npc' \| 'mob' \| 'corpse' \| 'crate' \| null; id: string \| null }` emitted by one pick-router (per P0-2) |
| **CRITICAL** | crate/shovel/chest interact objective | `deliver:grape_manifest` / `loot:` counters (types.ts:38) need events for the 8 vineyard crates + shovel nodes; only `interact.npc` exists (types.ts:116). | `'interact.object': { objId: string; kind: 'crate' \| 'shovel' \| 'chest' }` |
| **CRITICAL** | player death event | `death.released` exists (types.ts:121) but nothing announces death; Hud desaturation, audio duck, input freeze, respawn all key off it. | `'player.died': { pos: THREE.Vector3 }` |
| HIGH | dialogue/loot/menu panels in `ui.toggle` | union is `'questlog' \| 'bag' \| 'map'` (types.ts:118); Esc-menu-lite and loot window can't announce themselves. | `panel: 'questlog' \| 'bag' \| 'map' \| 'dialogue' \| 'loot' \| 'menu'` |
| HIGH | `charge.done` | HUD GCD reset, combat FSM, camera unlock all need leap completion. | `'charge.done': { reached: boolean }` |
| HIGH | mob respawn | minimap dots / quest tracker must re-show respawned mobs; `mob.died` has no counterpart (types.ts:104). | `'mob.respawned': { kind: MobKind; npcId: string }` |
| MEDIUM | guard/pack assist | docs:86-87 guards assist, wolves linked-assist; all inside 3b's EnemySystem/Guards files → internal, but *chat/floaters* want the yip line when assist (not just own aggro) fires. | `'mob.assist': { kind: MobKind; line?: string }` |
| MEDIUM | quality change notification | governor flips `grass/lowFx` (Game.ts:82-85); World/Grass poll every frame forever or never notice. | `'quality.changed': { grass: boolean; lowFx: boolean; fps: number }` |
| MEDIUM | save snapshot | state/Save.ts (docs:124) needs bulk quest state; `status()`/`activeList()` (QuestSystem.ts:20-21) is not restorable. | QuestSystem public `snapshot(): unknown; restore(s: unknown): void` (3b-internal, note only) |

**Escape hatch to declare in the post-merge patch:** "3b may extend `BusEvents` via `declare module '../state/types' { interface BusEvents { … } }` in its own files; names must be lowercase.dotted and never re-declared across two files." This prevents the more dangerous fallback of raw `window` globals.

### P1-2 · `main.ts` merge geometry — both tracks edit the same 16 lines
`src/main.ts:34-51`. 3a and 3b both (a) rewire construction for P0-1 handles and (b) append their new systems (Tooltip, Abilities, Guards, Save, Grass…) at the same insertion point after line 50. **Fix (contract):** 3a block replaces lines 34-41 exactly (World/Player/Npc/Enemy/Combat/Loot/Floaters/Quest with handle vars); 3b's new registrations append **after** line 51 (`AudioEngine`) in one contiguous `// 3b-extras` block. Orchestrator applies P0-1 wiring at merge; anything outside these zones is a red flag.

### P1-3 · Phantom target/interact commands at the end of every camera drag
`src/core/Input.ts:61-66`: `click` and `auxclick` on canvas fire regardless of drag distance; RMB drag is *the* orbit control (`PlayerAvatar.ts:54`). Today every single camera orbit ends with an `auxclick` → spurious "attack/interact" (design §3 right-click-interact) and every LMB orbit-release targets a mob. Combined with P0-2 clicks starvation this is the #1 feel-killer. **Fix:** record mousedown NDC (`Input.ts:42`), add `dragged: boolean` to `ClickInfo` (distance > 6 px), and have routers ignore `dragged` clicks:
```ts
export interface ClickInfo { button: 0 | 2; ndc: { x: number; y: number }; world: boolean; dragged: boolean }
// down: this.downNdc = ndc(e) … on click: dragged: Math.hypot(ndc(e).x - this.downNdc.x, ndc(e).y - this.downNdc.y) > 6/window.innerWidth*2
```

### P1-4 · Boot-card / panel click plumbing (index.html + ui.css)
- `src/ui.css:37` `#boot-card` has `inset:0; z-index:50` but **no `pointer-events: auto`** — it inherits `none` from `#ui-root` (ui.css:3). The stub hides it in `init` (`src/ui/BootCard.ts:11`) so this is invisible now, but 3b's real "click-to-start" card (design docs:105: loading bar + lore tip + gesture-gated audio) will receive **zero clicks**, and clicks will fall through to the canvas, firing a phantom world-click + `pressed('MouseLeft')` the same frame. Fix: `#boot-card { pointer-events: auto; }` + BootCard must `game.input.frameClicks()`-swallow its dismiss frame.
- `ui.css:4`: only `.clickable`/`.panel` get `pointer-events: auto`. Containers 3b creates for loot window / Esc menu / end card (`#loot-window`, `#menu`, `#end-card` — none exist, see P1-5) must carry `.panel` or they are click-transparent. Fix in patch: extend selector: `#ui-root .clickable, #ui-root .panel, #ui-root #loot-window, #ui-root #menu, #ui-root #end-card { pointer-events: auto; }`.
- `boot_check.cjs:16` clicks canvas center (640,360) to dismiss — works only once the card is pointer-events-auto; today the click lands on canvas (`world: true`) and any future world-interact right under screen center fires during boot. Keep the click; make BootCard drain `clicks` on the dismiss frame.

### P1-5 · Missing DOM containers systems are contractually required to use
`index.html:15-36` — no duplicates, ids fine, `#floaters/#markers/#nameplates` present (`:16-18`), `#buff-row` present (`:22`), `#tooltip` present (`:32`). Missing: `#end-card` (M1 acceptance = "end card", docs:137 — 3b will `document.createElement` ad-hoc), `#loot-window` (docs:80 corpse window), `#menu` (Esc menu-lite, docs:73). **Fix:** append inside `#ui-root`: `<div id="loot-window" class="panel hidden"></div><div id="menu" class="panel hidden"></div><div id="end-card" class="hidden"></div>` + CSS. Note `.panel` centers everything at screen middle (`ui.css:31`) — dialogue + questlog + bigmap + loot overlapping in a stack when two open; propose per-panel left offsets on merge (dialogue: `left: 38%`).

### P1-6 · Keymap collisions & design-doc contradictions
- `docs:73` "`H` show/hide UI overlays" vs `docs:109` "`H` mute" — two specs, two implementers, one key. Decide: **H hides UI; mute only in Esc menu.**
- `Input.ts:29` prevents `Space` — nothing in the design uses Space (no jump, docs:72) and prevention kills Space-activation of focused buttons (boot card "Start") and Space inside the name input (P0-4). **Remove `'Space'` from the list** (keep `Tab` — required for target cycle; keep the others — B/H/E have no bare-browser binding in Chromium, `?aa/?headless` unaffected).
- `docs:130` documents `Game.registerSystem(name, {init,update})` (2-arg) vs actual 1-arg `registerSystem(s: System)` (`Game.ts:28`, `types.ts:160`). 3b following the doc writes code that doesn't compile. Fix the doc line to the real signature.
- Origin contradiction: `types.ts:8` "origin = Abbey **north door**" and `docs:37` same, vs `layout.ts:7` "origin (0,0) = Abbey **centre**" (`ABBEY.northDoor` is at `(0,-14)`, `layout.ts:24`). A 14 m world-offset bug waiting. Fix the two comments to "Abbey centre" — layout.ts is declared the single source.
- Esc is absent from the prevent list (correct — Chromium can't prevent it), but note Esc during fullscreen is unsuppressible; menu-lite must tolerate the browser eating nothing here. Fine.

### P1-7 · Spawn is not "on the cobble road"
`layout.ts:33` spawn `(-12,52)`; verified nearest distance to `ROADS.mainS` = **11.41 m** (segment [0,48]→[-2,64]) — the pillar text "Spawn on the cobble road SW of gate" (docs:13) and the hero-shot composition will land the player in grass 11 m off the cobbles. Fix: move spawn to `v(-2, 64)` (road point, 46 m from gate, faces Abbey at yaw π ✓, `distToRiver` 47 m ✓, clear of plaza splat). Or add a `westCobbleSpur` road. One-line layout change, do it in the contract patch so 3a terrain paint and 3b spawn-cam agree.

### P1-8 · East/south bridge anchor slop
East bridge anchor `(40,-6)` is 2.59 m west of where `ROADS.east` crosses the centerline `(42.7,-6)`; the water band on the road line is x∈[38,47] (centerline±4.5) — a bridge "built at `LANDMARKS.riverBridgeE`" will be built centered 2.7 m off the crossing and too short if 3a uses the 9 m width naively. South bridge `(16,86)` is 2.0 m off the mainS road and the crossing is *skewed* (mainS grazes water at `(12.8,87.8)`, min 3.88 m — road stays on the west side past the bridge rather than crossing under it). **Fix:** the `CROSSINGS` table (P0-3) replaces both anchor guesses with center+angle+footprint; both bridge prop placement (3a) and minimap paint (3b) consume it; `LANDMARKS.riverBridgeE/sRoadSouthBridge` kept as read-only flavor.

---

## P2 — nits / watch-list

1. **EventBus handler-add-during-emit is visible in the same emit** (`EventBus.ts:19-22` — live `Set` iteration; add-during fires, delete-before-reached skips). Safe today (no handler re-entrancy in stubs) but QuestSystem accepting a quest *inside* a `quest.accepted` handler while subscribing to the same event will double-fire. Fix (also guarantees ordering): `const arr = [...set]; for (const cb of arr)` — one 60-fps-small array alloc, worth the determinism. `console.error` on throw (`:21`) correctly fails `boot_check` (its console-error gate, boot_check.cjs:12,24) — keep.
2. **Event payloads are borrowed references**: `player.moved` passes the live `this.position` Vector3 (`PlayerAvatar.ts:70`); a subscriber storing it aliases player motion. Document "read-only, single-frame" in types.ts comment; same for `mob.died.pos`.
3. **Quality governor** (`Game.ts:74-87`): avg over last 60 samples ✓ (7.5 s at the 9-fps trip point — matches docs:32 "5 s" order); one-way downgrade, no recovery — fine for a 20-min demo. `quality.fps` stays 60 until 60 samples exist (≈1 s) ✓. First `chat` emit on downgrade fires before Chat's UI has content ✓ handled. dt clamp 0.1 (`Game.ts:62`) ✓; rAF pauses when tab hidden ✓; nothing needs visibilitychange except AudioEngine suspend (3b note). `?headless=1` (`Game.ts:21`) and `quality.lowFx` are **write-only — no consumer yet**; AudioEngine must read `game.headless` (docs:150) and World must read `lowFx` (far-plane→120 m, docs:32); neither is enforced. `?perf=1` (docs:115) unimplemented — 3b HUD owns an FPS readout from `game.quality.fps`.
4. **Resize** (`Game.ts:47-51`): listener never removed — Game is a page singleton, no leak. `setSize(...,false)` ✓ (canvas is CSS-fixed 100vw/vh, index.html:10). PixelRatio pinned ≤1 ✓ docs:25. DPR changes on monitor swap ignored — acceptable.
5. **System order** (`main.ts:34-51`): world→player→npcs→enemies→combat→loot→floaters→quests→hud→minimap→…→audio: world-before-player ✓ (heightAt/isWalkable valid in player.update); world-inits-first ✓ so 3b init-time `heightAt` baking works; hud/minimap/nameplates run after combat ✓ read same-frame state; audio last ✓. Npc/Enemy init are independent (`Npc.ts:15-27` vs `Enemy.ts:15-18`) ✓ no hidden NPCS-array coupling — but 3b's EnemySystem init MUST NOT assume `npcs.npcs` populated by *interact registration*, only geometry. `registerSystem` post-`start()` inits immediately (`Game.ts:30`) ✓. `game.ready` emits after all inits, before frame 1 (`Game.ts:58-59`) ✓ — BootCard should gate on it, not on `init`.
6. **HUD layout collision at 1280×720**: `#chat-log` (`ui.css:25`: left 10, bottom 10, w 32%≈410, h 150 → x∈[10,420], y∈[560,710]) overlaps `#action-bars` (`ui.css:26`: centered ~500 wide → x∈[390,890], bottom 26). Overlap ≈30×40 px bottom-left corner of chat under the action bar. Fix on merge: `#chat-log { bottom: 78px; }` or shorten action bar.
7. **Rim vs bounds mismatch** (`layout.ts:15-16`): rim ring `e:150, s:135` vs bounds `maxX:185, maxZ:200` — the bowl wall mesh (rim) sits 35/50 m *inside* the walkable box; player walks through/behind the wall into undefined terrain. Fix: `bounds` must equal rim (+ small skirt): `{ minX: -167, maxX: 152, minZ: -152, maxZ: 137 }`, or World.isWalkable clamps to rim. Also `maxZ:200` equals terrain half-extent 200 exactly → walking off the mesh edge at the south border (fog hides it, still ugly) — the rim fix covers it.
8. **Mine road stop**: `ROADS.mineN` ends `(8,-90)`, `mineEntrance` `(8,-95)` (`layout.ts:43,70`) — 5 m of footpath gap in front of the timbered portal. Add pts `[8,-93]` end, or paint approach. Verified garrickShack `(112,60)` == vineyard road end ✓ exact; `southGate` on mainS ✓; waterfall `(31,-128)` on river (0.20 m) ✓; `OBJECTIVE_POINTS.garrick/koboldVermin/echoRidge` all within 4 m of their roads/spawns ✓.
9. **Willem faces the abbey, not the road** (`src/data/npcs.ts:11`: `facing: Math.PI` = north at pos (2,26); approaching player from the south sees his back). Suggest `facing: 0` (or π/2 toward the road bend).
10. **`ClickInfo.world` is hardcoded `true`** (`Input.ts:62,65`) — listeners are canvas-only so it's tautological; keep for the future DOM-overlay case but never recompute.
11. **`mouseDX` accumulates unconditionally; `PlayerAvatar` consumes it every frame** (`PlayerAvatar.ts:53`) — single-consumer enforced by ownership-by-accident. Contract note: mouse delta & wheel are **exclusive property of PlayerAvatar**; second consumer (minimap drag-zoom) must use `mouseNDC` instead (non-destructive, `Input.ts:56-59`) or add to the consume protocol. Wheel is `passive:false` **on canvas only** (`Input.ts:67`) → panels (`.panel{overflow:auto}`, ui.css:31) scroll normally ✓; HUD children are `pointer-events:none` so wheel over minimap/chat correctly reaches canvas ✓.
12. **Config verdicts:** `base: './'` (vite.config.ts:4) is correct — dev serves `/src/main.ts` absolute (index.html:37) at `/`, built `dist/` uses relative assets ✓ works from `vite preview` (4173, what boot_check defaults to) and from `file://`/subpath. **Versions actually installed (package-lock + node_modules): three 0.169.0, @types/three 0.169.0 — NO mismatch** (the feared ^0.170 devDep is not in package.json:17; lock pins 0.169.0, `^0.x` can't cross minors). tsconfig: `exactOptionalPropertyTypes` off ✓ good for Three idiom; `noUncheckedIndexedAccess` off ✓ (`heightMap[i] ?? 0` in World.ts:50 is belt-and-braces, fine); `useDefineForClassFields: true` — safe while nobody *extends THREE classes* (current code only `implements System`); add to the merge checklist: "no THREE subclassing with shadowed fields". `tsc --noEmit && vite build` gate compiles stubs as-is (underscore params exempt).
13. **`docs/GAME_DESIGN_AND_PLAN.md` §2 diagram drift** (`docs:41`): mine at "(-X≈-8, Z≈+115)" contradicts its own north-up ASCII and layout (`(8,-95)` — north, +x). Fix to "(x≈+8, z≈-95)"; river "x≈+65" (`docs:50`) vs actual x≈30-50. layout.ts wins; the doc should stop quoting metres.
14. **Run speed drift**: `PlayerAvatar.ts:43` walk 6 vs docs:72 walk 7 — stub anyway; keep 7/9 for merge.
15. **`SpawnDef` lacks combat/loot fields** (`types.ts:83-91`): no `aggro?: AggroType` (`AggroType` defined at :19 and unused!), no level/hp/dmg/loot — 3b will hardcode a kind→stats map inside Enemy.ts. Acceptable if kept in `data/spawns.ts`; flag so it doesn't leak into AI code.
16. **Save/restore & name**: `PlayerAvatar` frozen public API (`PlayerAvatar.ts:12-16`) has no `name`; Hud player frame needs it. Contract: BootCard writes `localStorage.name`, Hud reads it directly — no bus event, no PlayerAvatar edit.

### boot_check.cjs fragility list (`tools/boot_check.cjs`)
1. `:14` `waitUntil:'networkidle'` — dev server with HMR websocket keeps a socket; networkidle can hang/timeout on dev URL. Use `'load'` + `waitForFunction(() => window.__game?.time > 2)`.
2. `:20` `!!window.__game` passes even if the rAF loop died after frame 1 or the world never built. Assert `__game.time > 1 && __game.quality && !!__game.world` and `__northshire.version` matches build (catches the next one: `:5` defaults to **4173 preview of a possibly STALE `dist/`** — repo has a checked-out stale `dist/`; the check can green-light old artifacts if nobody rebuilt).
3. `:16` fixed `(640,360)` click: assumes card dismiss = anywhere-click; breaks if 3b adds a centered *Start button* sized differently, and (per P1-4) currently double-fires a world click.
4. `:19` `std < 2` via ImageMagick: fog-washed all-far-plane frames (3a far-plane shrink in lowFx) could sit near 2; SwiftShader "Automatic fallback to software WebGL" Chrome note is a console *warning* so it passes ✓; but a WebGL context-lost `console.error` correctly fails it.
5. `:18/:21` fixed `/tmp/opencode/boot_raw.png` — parallel worktree runs clobber each other; suffix `process.pid`.
6. `:24` any console error ⇒ exit 1 — deliberate and good (pairs with EventBus `console.error`), but Vite's `import.meta` sourcemap warnings on some Chromium builds print as errors historically — pin vite 5.4.21 (locked ✓) and don't add new devDeps.
7. `:2` hardcoded global `playwright-core` + `/usr/bin/chromium` paths — sandbox-only; fine per AGENTS.md, add `PLAYWRIGHT_CORE_PATH` env fallback if CI ever moves.

---

## Post-merge contract patch (apply as ONE commit, in this order)
1. `state/types.ts`: Game handles (P0-1) + BusEvents additions (P1-1 CRITICAL/HIGH rows) + `ui.toggle` panel union + origin comment (P1-6) + "payloads borrowed" note (P2-2) + augmentation escape-hatch comment.
2. `core/Input.ts`: editable-target guard (P0-4), `pressed(code, who)` + `peekPressed` + `frameClicks()`/owner clicks (P0-2), `ClickInfo.dragged` (P1-3), drop `'Space'` from prevent list (P1-6).
3. `data/layout.ts`: `CROSSINGS` table (P0-3), spawn `(-2,64)` (P1-7), bounds↔rim alignment (P2-7), mineN end pt (P2-8), `RIVER_WIDTH` vs taper comment (P0-3).
4. `core/World.ts` stub `isWalkable`: CROSSINGS carve-out + `distToRiver > RIVER_WIDTH/2 + 1.5` (P0-3).
5. `main.ts`: handle-var wiring (P0-1/P1-2 pattern) + new `index.html` containers wired as empty divs (P1-5).
6. `index.html`/`ui.css`: `#boot-card{pointer-events:auto}`, loot/menu/end-card divs + selector extension (P1-4/5), chat-log/action-bar de-collision (P2-6), panel offsets (P1-5).
7. `tools/boot_check.cjs`: items 1-5 of the fragility list.
8. `docs/GAME_DESIGN_AND_PLAN.md`: `registerSystem` signature (P1-6), mine coords/river x (P2-13), origin comment (P1-6), H-key ruling (P1-6).

**Merge acceptance probe (after patch, before feature fixes):** boot with `?headless=1`, type "AUDIT" into a name field (must not move player — P0-4), walk spawn→east bridge→vineyard ford→Garrick (must not hit a river wall — P0-3), press E with nothing nearby then stand at a crate and press E (crate must open — P0-2), open questlog + dialogue and Esc twice (both close — P0-2/P1-6), right-drag orbit 90° and verify no attack/target fired (P1-3). Any red = the contract patch missed.
