# src/vfx — integration notes (implementer 3C2)

Self-contained, event-driven particle / billboard / decal effects for Northshire Valley.
Owned by `src/vfx/**`. The module **reads** the bus and **never emits** on it, never touches
`game.input`, `game.renderer`, DOM, audio, or gameplay state, and imports nothing outside
`three`, `../state/types` and `../data/palette`.

```
src/vfx/
  VfxSystem.ts        the one public class (implements System) + public API
  internal/ParticlePool.ts  ONE THREE.Points, 220 pooled sprites, 1 draw call
  internal/Batch.ts   InstancedMesh micro-batches (flash / arc / decal), 1 draw call each
  internal/Flames.ts  torch/lantern billboards, ONE InstancedMesh (cap 16)
  internal/LevelUpFx.ts golden pillar + textured shockwave band + point light
  internal/Textures.ts  tiny procedural canvas textures (spark, stain, pillar, shock ring, flame)
  __selftest.ts       DEV harness, 50 assertions, no renderer needed
  __probe.ts          DEV harness, real WebGL2, forces every shader to link
```

---

## 1. Wiring — exactly three lines in `src/main.ts`

`main.ts` is frozen for implementers; the orchestrator owns it. Add:

```ts
import { VfxSystem } from './vfx/VfxSystem';           // (1) with the other system imports

const vfx = new VfxSystem(game, { cameraShake: true }); // (2) after game.world / game.player exist
game.registerSystem(vfx);                              // (3) LAST, immediately before game.start()
```

Line (2) may also go where the other systems are constructed — the constructor allocates nothing
GL-related; everything is built in `init(game)`, which `Game.registerSystem` / `start()` calls.

**Register it last on purpose.** `VfxSystem.update()` reads the *already moved* player, mobs and
camera, and with `{ cameraShake: true }` it nudges the camera after `PlayerAvatar` has positioned
it. If it is registered before the camera system, pass `{ cameraShake: false }` (the default) and
call `vfx.applyShake(game.camera)` from the end of the camera system instead — the module then
never writes to the camera at all.

Nothing else is required: every combat / quest / level-up effect switches itself on from the bus.

### Set-dressing flames (the only other call sites): gate ×2, mine ×1, east bridge ×1

4 calls, 1 draw call total (they share one `InstancedMesh`, capacity 16). All four are LIVE-
VERIFIED on the branch build (vfx_flames_after / _mine / _bridge). Paste right after
`game.start();` in `main.ts` — `attachFlame*` needs `init()` to have run:

```ts
const gy = (x: number, z: number): number => (game.world ? game.world.heightAt(x, z) : 0);

// South Gate (ABBEY.gate = 0,28): a torch bowl on each post, framing the cobble entrance.
vfx.attachFlameAt(new THREE.Vector3(-1.15, gy(-1.15, 28) + 2.05, 28), { scale: 0.95, phase: 0.12 });
vfx.attachFlameAt(new THREE.Vector3( 1.15, gy( 1.15, 28) + 2.05, 28), { scale: 0.95, phase: 0.61 });

// Echo Ridge Mine (LANDMARKS.mineEntrance = 8,-95): the lantern on the right timber.
vfx.attachFlameAt(new THREE.Vector3(9.25, gy(9.25, -94.6) + 2.00, -94.6), { scale: 1.05, phase: 0.37 });

// 4TH DRESSING FLAME — EAST RIVER BRIDGE lantern, LANDMARKS.riverBridgeE (40,-6) in
// src/data/layout.ts: a real timber arch on the east road, framed when riding the road
// (heightAt already includes the deck). The original "bell-tower brazier at (1.6,-1.2)"
// FAILED LIVE VERIFICATION — that point is the Abbey CLOISTER (colonnade, no bowl, no
// tower): the planning list invented it, and the follow-cam pitch-locks anyway. L4
// round-3 live-verify catch #5. If 3a later exposes a real bracket Object3D, prefer
//   vfx.attachFlame(world.bridgeLantern, { offset: new THREE.Vector3(0, 0.42, 0), ... }).
vfx.attachFlameAt(new THREE.Vector3(40, gy(40, -4.6) + 0.95, -4.6), { scale: 0.9, phase: 0.83 });
```

`attachFlame(anchor, { offset })` is preferred wherever 3a exposes a real `Object3D` (the flame
then rides the prop's animated transform); `attachFlameAt(worldPos, …)` is the zero-dependency
form and is what the snippet above uses so it compiles against the current `World` API.

### Optional one-liners (nice, not needed)

```ts
// window.__WOW_DEBUG__ — playtesters rely on this:
vfx: () => vfx.debugInfo(),          // particles / draw calls / shake / flames / level-active
vfxClear: () => vfx.clearTransient(), // between reviewer teleport resets
```

---

## 2. Events consumed (8 listeners, all read-only)

| bus event | payload used | effect |
|---|---|---|
| `combat.hit` | `target.pos`, `crit`, `overkill` (+ optional defensive `school`/`damageType`/`type` string) | 6-12 gold/blood sparks (60-slot sub-budget) + white hit-flash billboard + 0.05-0.14 shake; `overkill` +2 sparks + extra shake; a damage school (fire/frost/holy/shadow/nature) tints sparks + flash, melee stays gold |
| `combat.swing` | `source === 'player'`, `crit` | ~160 ms tapered crescent trail swept through a DIAGONAL slash plane in front of the chest (`player.yaw`), white-hot head + warm amber tail; ×1.28 size / ×1.35 life on crit |
| `combat.playerHit` | `amount` | red-tinted puff + flash on the player's chest, shake scaled by damage (×0.6 on lowFx) |
| `mob.died` | `pos`, `handle` | 8-puff dust cloud at the ground + a 22 s blood/soil ground decal (8-slot round-robin) |
| `mob.flee` | `kind`, runtime `pos` when present (else last-seen / ahead of player) | kobolds only: a 1.8 m 6-puff STREAK laid dense at the fleeing feet, drifting away as the dust lags |
| `levelup` | — | golden pillar (19 m, 300 ms pop / 2 s fade, white-hot feet core) + expanding sunburst shockwave band + gold chest bloom (flash batch) + 40 rising sparkles + 1.7 s gold point light + 0.1 shake, at `player.position` |
| `quest.accepted` | — | 2 s golden sparkle spiral rising off the player's chest (~40 sprites, one every 50 ms) |
| `fx.shake` *(contract patch)* | `{ magnitude }` | screen-shake impulse, clamped to 0.4 m |

Deliberately **not** subscribed: `mob.aggro` (its payload carries no position — the aggro tell
belongs to nameplates/chat), `chat`, `sfx`, `ui.toggle`, everything else. The module owns visuals
only.

### `fx.shake` — how the contract patch is consumed

The parallel contract branch adds `'fx.shake': { magnitude: number }` to `BusEvents`. This module
subscribes through `onOptional()`, which duck-types `bus.on` and swallows failures, so it is inert
before the patch, live after it, and needs **no** change here (or in `types.ts` on my side) at
merge time. Payload shape is read defensively: `{ magnitude }` → `{ amount }` → bare number, and
non-finite values are dropped (`shake()` also guards, so the camera transform can never go NaN).

---

## 3. Public API

```ts
new VfxSystem(game, opts?: {
  capacity?: number;       // pooled sprites, default 220 (hard contract ceiling)
  flames?: number;         // simultaneous torch billboards, default 16
  playerHitFx?: boolean;   // red puff on combat.playerHit, default true
  cameraShake?: boolean;   // apply the shake to game.camera in update(), default false
})

init(game) / update(dt, now) / dispose()      // System lifecycle (Game calls these)

shake(magnitude)                 // impulse, clamped to 0.4 m, NaN-proof, decays in update()
get shakeOffset: Vector3         // read-only current offset (right/up/forward units)
get shakeAmplitude: number       // 0 once decayed (< 1e-4 snaps to exactly 0)
applyShake(camera): Vector3      // adds the offset in camera space, returns what it added
dustPuff(pos, opts?: { count, radius, color, rise, life, size, trail, trailX, trailZ })
hitSpark(pos, crit?)             // sparks + flash at an arbitrary point
levelBurst(pos)                  // pillar + ring + sparkles anywhere (not just the player)
questShimmer()                   // the 2 s chest spiral
attachFlame(anchor, { offset?, scale?, phase? }): FlameHandle   // handle.detach() removes it
attachFlameAt(worldPos, { scale?, phase? }): FlameHandle
debugInfo(): VfxDebug            // { particles, freeSlots, sparks, dust, rising, motes,
                                 //   flashAlive, arcAlive, decalAlive, flames, levelActive,
                                 //   shake, drawCalls, lowFx }
clearTransient()                 // kills particles/flashes/arcs/decals (keeps torches)
```

---

## 4. Draw-call budget (measured, not estimated)

`__probe.ts` renders the whole matrix on real WebGL2 and reports the module's own contribution:

| draw call | geometry | when |
|---|---|---|
| 1 | `THREE.Points` — 220 pooled sprites (sparks, dust, spiral, sparkles, pollen) | any particle alive |
| 1 | hit-flash `InstancedMesh` (4 slots, 2 lowFx) | 100 ms after a hit |
| 1 | swing-arc `InstancedMesh` (3 slots) | 150 ms after a player swing |
| 1 | kill-stain decal `InstancedMesh` (8 slots, 4 lowFx) | 22 s after a kill |
| 1 | torch/lantern billboards `InstancedMesh` (16 slots) | torches exist (always, once wired) |
| 2 | level-up pillar cylinder + shockwave band | the ~2.3 s burst |
| **≤ 8** | | **worst case measured: 7** |

Steady state in a quiet valley: **1** (ambient pollen). With the four wired torches: **2**.
Every batch sets `mesh.visible = false` when its slots are dead, and the point-sprite vertex shader
collapses dead sprites out of the clip volume, so a saturated 220-particle pool costs one call and
nothing rasterises for free. `dispose()` unsubscribes all 8 listeners, disposes every geometry,
material and canvas texture, and removes the group (measured `renderer.info` back to scene-only).

The level-up `PointLight` is added to the scene **once at init**, or not at all when
`game.quality.lowFx` is true at init: changing the scene light count mid-session would recompile
every material in the game.

---

## 5. Quality governor + frame-rate-adaptive lives

`game.quality.lowFx` is re-read on every emit (never cached), so the fps governor's flip lands
immediately: spark/dust/decal counts halve, ambient pollen drops 6 → 3, the flash and arc shrink,
and the level burst emits 20 instead of 40 sparkles. Batch capacities (flash, decal) are fixed at
init from the same flag.

**Frame-rate-adaptive life scale (lane E).** A 160 ms arc is invisible to a client presenting one
frame per 500 ms — it is born and dies between two frames. Every GL transient's life (arc, flash,
spark, dust) is multiplied by `lifeScale` = EMA(real dt) / (1/60), clamped to **[1, 3.5]**: at
≥60 fps it is exactly 1 (shipping cadence unchanged), at ≤17 fps it saturates so at least one
presented frame always carries the effect. Particle COUNTS and all budgets/caps are untouched —
only seconds-of-life stretches. Settle/grade screenshots must therefore be timed in FRAMES (or on
bus events), never on wall-clock life. The DOM layer (CSS animations) is wall-clock by design:
vignette 160 ms, screen-flash 50 ms in / 160 ms out — both ≤ 200 ms past peak, per brief.

---

## 6. Verification

```bash
npm run typecheck && npm run build        # green; the module is unreferenced, so vite builds it unused
node --input-type=module -e "             # 50 CPU assertions, no browser needed
  const m = await import('/tmp/vfx-selftest.mjs'); console.log(m.runVfxSelfTest());"
#   bundle first: npx esbuild src/vfx/__selftest.ts --bundle --platform=node --format=esm --outfile=/tmp/vfx-selftest.mjs
```

Live page (dev server, or bundled):

```js
const t = await import('/src/vfx/__selftest.ts'); window.__VFX_TEST__ = t.runVfxSelfTest();
const p = await import('/src/vfx/__probe.ts');    window.__VFX_GL__   = p.runVfxGlProbe({ shots: true });
```

`__probe.ts` exists because `tsc` and the CPU selftest both stayed green while three's shader
bodies were silently failing to *link* (raw `ShaderMaterial` gets no automatic varying
declarations). It builds its own canvas/renderer/scene — it never touches the game's renderer — and
returns `{ ok, gl, steps[], peakVfxCalls, shaderErrors, otherErrors, images[] }`.

Headless recipe (chromium + SwiftShader, same flags the reviewer uses):

```bash
npx esbuild src/vfx/__probe.ts --bundle --format=esm --alias:three=$PWD/node_modules/three --outfile=/tmp/probe.mjs
printf '<script type=module src=/probe.mjs></script>' > /tmp/probe.html   # + a shim that calls runVfxGlProbe()
python3 -m http.server 8099 --directory /tmp &     # chromium refuses file:// modules
# playwright: launch /usr/bin/chromium --use-gl=angle --use-angle=swiftshader
#             --enable-unsafe-swiftshader --no-sandbox, open the page, read window.__VFX_GL__
```

Latest run: `ok=true`, `gl=webgl2`, 0 shader errors, 0 console errors, peak VFX draw calls 7,
peak particles 106/220 in the scripted worst case (213/220 under the selftest's 400-hit spam).

---

## 7. Known contract gaps (flagged, worked around, nothing blocked)

1. `mob.flee` / `mob.aggro` carry no position, so the flee dust uses the last `combat.hit` /
   `mob.died` handle of that kind that this module saw (24-entry MRU of handles the bus already
   hands us), else 2.5 m ahead of the player. Adding `pos: THREE.Vector3` to `mob.flee` would make
   it exact.
2. `BusEvents` has no `fx.shake` yet — handled through `onOptional()` (§2).
3. `combat.swing` has no source position or weapon side; the arc is derived from
   `player.position` + `player.yaw`, which is all the frozen `PlayerAvatar` API exposes.
4. `Game` exposes no anchor registry, so set-dressing flames are placed by world position (§1)
   until `World` exposes named prop anchors.
5. `combat.hit` carries no damage school, so the spark/flash tint is a **defensive read** of
   `school` / `damageType` / `type` string fields (`readSchool()`): today Combat emits none and
   every hit keeps the gold/blood melee palette; a future fire/frost/holy payload tints bursts
   and flashes with no change here. Adding `school?: string` to the event would close it.
