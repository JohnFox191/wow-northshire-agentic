# Lane E — main.ts wiring patch proposal (lane cannot touch main.ts; for the orchestrator)

Exact minimal patch against the ui-vfx-contract branch head (captured under SHA cdbb1b3). Three wiring
lines in the existing zones + the four set-dressing flames + the debug one-liner, per
src/vfx/NOTES_INTEGRATION.md §1. Evidence in this folder was captured with the harness injecting the
identical wiring at runtime (`import('/src/vfx/VfxSystem.ts')` + `game.registerSystem(vfx)`).

```diff
--- a/src/main.ts
+++ b/src/main.ts
@@
 import { BootCard } from './ui/BootCard';
 import { AudioEngine } from './audio/AudioEngine';
+import { VfxSystem } from './vfx/VfxSystem';
@@
 game.registerSystem(new BootCard(game));
 game.registerSystem(new AudioEngine(game));

 // ── 3a-extras / 3b-extras append point: new systems (Grass, Tooltip, Abilities, Guards, Save,
 //    Vfx, …) register HERE, in one contiguous block, keeping world-first / audio-last.
+const vfx = new VfxSystem(game, { cameraShake: true });
+game.registerSystem(vfx); // LAST system: reads the already-moved player/camera (NOTES §1)

 game.start();

+// Set-dressing flames (gate ×2, mine lantern ×1, bell-tower brazier ×1) — ONE instanced draw
+// call total; attachFlame* needs init() to have run, so this goes after game.start().
+{
+  const gy = (x: number, z: number): number => (game.world ? game.world.heightAt(x, z) : 0);
+  const v3 = (x: number, y: number, z: number) => game.camera.position.clone().set(x, y, z);
+  vfx.attachFlameAt(v3(-1.15, gy(-1.15, 28) + 2.05, 28), { scale: 0.95, phase: 0.12 });
+  vfx.attachFlameAt(v3(1.15, gy(1.15, 28) + 2.05, 28), { scale: 0.95, phase: 0.61 });
+  vfx.attachFlameAt(v3(9.25, gy(9.25, -94.6) + 2.0, -94.6), { scale: 1.05, phase: 0.37 });
+  // 4th dressing flame: EAST RIVER BRIDGE (40,-6), a real landmark arch. The original
+  // "bell-tower brazier (1.6,-1.2)" FAILED LIVE VERIFICATION: that point is the Abbey
+  // cloister with no bowl and no tower — a phantom from the planning list (L4 round-3 catch).
+  vfx.attachFlameAt(v3(40, gy(40, -4.6) + 0.95, -4.6), { scale: 0.9, phase: 0.83 });
+}
+
 // Playtest harness hooks (used by cdp-visual-evidence scripts):
-declare global { interface Window { __game: Game; __northshire: { version: string } } }
+declare global { interface Window { __game: Game; __northshire: { version: string } } }
 window.__game = game;
+// vfx debug surface (NOTES §1 optional one-liner): live draw-call/particle telemetry.
+(window.__game as unknown as { __vfx?: unknown }).__vfx = vfx;
```

Notes for whoever applies it:
- `attachFlameAt(worldPos, …)` accepts anything with `x/y/z`; `game.camera.position.clone().set(...)`
  keeps main.ts free of a new `three` import (it imports three nowhere today). A plain
  `new THREE.Vector3(...)` is equivalent if an import is acceptable.
- Registering VfxSystem LAST is load-bearing for `{ cameraShake: true }` (NOTES §1): it nudges the
  camera after PlayerAvatar has positioned it, undo-then-apply each frame, zero residual drift.
- UI-2 (floater cadence, HUD_VFX_AUDIT §2a): the event-driven floater replacement belongs in
  src/combat/FloatingText.ts (combat lane; off-limits to lane E). Suggested combat-lane direction:
  give FloatingText.spawn an optional `key` (target id + kind), remember the last slot per key, and
  retire it when a new damage event for the same key arrives, so the 1.35 s WALL rise can never
  overrun the next SIM-clock swing; cap ~3 concurrent per key with the existing jitter.
