# combat-feel-abilities — peer code review, 2026-12-06
Range reviewed: `git log --oneline aa2bf95..66741b5` (3 commits, base aa2bf95 / head 66741b5)
Build check on the branch: `npx tsc --noEmit` -> (no output, exit 0); `npm run build` -> `✓ 82 modules transformed. ✓ built in 4.38s`

## Findings

1. [P1] Merging this head removes the floating damage / damage-taken / healing numbers the player sees on every swing — `src/entities/Enemy.ts:361` (damage path), `src/combat/Combat.ts` (onPlayerHit + heal path)
   Why: the lane DELETED the three direct `RT.floaters.spawn` calls and handed the job to `src/ui/combatText.ts` — but that layer is an honest empty skeleton: `init(_game){ void this.db; } update(_dt,_now){}` (`src/ui/combatText.ts`, bottom of file). The deleted lines (from the branch diff):
   `− RT.floaters?.spawn(String(Math.round(amount)), …, crit ? 'crit' : 'player');` (Enemy.damage),
   `− RT.floaters?.spawn(String(Math.round(amount)), … 'taken');` and `− …spawn('+30'…) 'xp'` (Combat).
   Only the `+N XP` death floater survives (`Enemy.ts:418`). `grep RT.floaters` on the head finds it nowhere except FloatingText itself and the XP line. The FloatingText pool is still registered — it just never receives work.
   Reproduce: build the head, hit any kobold — the green/white crit numbers main prints are gone; take a hit — the red 'taken' number is gone; use Healing Aid — no `+30`. On main the same actions print them.
   Fix (owner's to implement): do not merge the head until `combat-feedback-numbers` L3 lands, OR gate the three deletions behind the text layer actually subscribing (e.g. restore the spawns while `CombatText.name` is the stub).

2. [P2] `mob.telegraph` is emitted every wind-up but nobody listens — `src/entities/Enemy.ts:267`
   Why: `this.game.bus.emit('mob.telegraph', { mob: m, windup: m.swingT })` fires exactly once per swing (tellArmed dedupe is correct), but the only consumer would be the CombatJuice stub, which registers no bus listeners (`src/vfx/juice/CombatJuice.ts` — skeleton). Dead code today; the comment claims "the wind-up is announced" — it is announced to nobody. Player tail: none yet (additive), but the next editor will believe the tell is visible.
   Reproduce: `git grep mob.telegraph 66741b5 -- src/` → only Enemy.ts + types + contract.
   Fix (owner's to implement): fine pre-L3, but keep the telegraph emission out of main until the juice layer consumes it (same merge advice as #1).

3. [P2] `ability.cast` payload ships a shared scratch vector — `src/combat/Combat.ts` (`const CAST_POS = new THREE.Vector3()`, emitted in the `ability.cast` payload)
   Why: one module-scope Vector3 is reused for every cast and handed to bus listeners "borrowed for the frame" (their own contract note P2-2). Today the only listeners copy immediately, so it is safe; a future listener that stores the reference gets last-cast position. Silent-trap class, same family as finding #1.
   Reproduce: read the payload contract note; add a listener that keeps `p.pos` and reads it 1 s later.
   Fix (owner's to implement): make the contract explicit in BusEvents types ("copy before storing") or drop the scratch.

Verified-good (checked, no finding): hitstop is real and guarded — `Game.requestHitStop` (`src/core/Game.ts:339`) refuses when `lastRawDt > HITSTOP_MAX_FRAME`, caps at 0.12 s real time, slows only the SIM clock while `sampleFps(raw)` keeps the governor honest; `fx.punch` (Combat.ts:492, :724) → FeelHost post-multiplies `camera.quaternion` (±2° clamp, never `camera.position`) one frame before render, discarded by PlayerAvatar's next-frame `lookAt` — sound by construction. `rigSockets.ts` caches in a `WeakMap` keyed by hero root — no stale-rig retention. FeelHost `dispose()` unwires both bus subscriptions (`unsubs` array). Fault isolation via `kill(layer)` cannot take the frame down. `overkill` is measured against pre-hit HP correctly.

## Regression risk vs main
Touches `src/combat/Combat.ts`, `src/entities/Enemy.ts`, `src/core/Game.ts`, `src/main.ts` — all four are multi-lane hot files. `git merge-tree` vs main@9c9f845 predicts a CLEAN merge, but clean textually ≠ clean behaviour: the floaters regression (#1) lands the moment it merges. lore-quests-npcs's `Trade.consume` already depends on the pooled floaters surviving (`RT.floaters?.spawn` with optional-chain — safe either way). Recommended merge order: AFTER the `combat-feedback-numbers` L3 child has landed real content in `src/ui/combatText.ts`.

## Disposal / leak audit
| Resource | created-where | disposed-where | verdict |
|---|---|---|---|
| bus subs `fx.punch`, `fx.hitstop` | FeelHost.init (once) | FeelHost.dispose() unwires both | clean |
| camera punch vectors/Euler/quaternion | FeelHost fields (once) | n/a (scalars) | clean |
| hero socket cache | `WeakMap<root, HeroSockets>` per hero root | WeakMap auto (rebuilt avatar re-resolves) | clean |
| window.__feel debug surface | FeelHost.init | page scope (counters only) | clean |
| per-frame allocations in FeelHost.update | none (scratch quaternion reused) | — | clean |
