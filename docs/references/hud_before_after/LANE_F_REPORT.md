# LANE F — Runtime debug surface + Character Panel (task_066619895180)

Branch `ui-vfx-contract`. Files I own & touched: **`src/ui/Runtime.ts`** (edited),
**`src/ui/CharacterPanel.ts`** (new). Evidence: `docs/references/hud_before_after/runtime_*`.
No off-limits files touched (`git status --porcelain -- src/core src/main.ts src/world src/ui/Minimap.ts src/entities src/combat src/state/types.ts` → empty).

Director rulings honored: host fps numbers INADMISSIBLE (none quoted); all waits are DOM/bus
conditions (waitForFunction on toast opacity / veil opacity / panel visibility), not frame
counts; single playwright chromium instance, `await browser.close()` in a `finally`; stills +
DOM oracles + pixel std-dev only; no perf findings.

## What I added

### B20 — `gm.grantXp(n)` + `gm.setTimeOfDay(h)` (Runtime.ts, public-API-only)
- `grantXp(n)` → guarded `RT.combat.addXp(n)` (`typeof c.addXp === 'function'` feature-check,
  the public CombatSystem method — same path quests/Enemy kills use). Returns the new level.
- `setTimeOfDay(h)` → clamps `h` to **[0,24]**, stores on `gmHour`, and: (a) if a **public**
  `setTimeOfDay` exists on `game` or `game.world`, calls it and steps the UI veil aside; (b)
  otherwise drives a **UI-layer night veil this lane owns** (`#gm-night-veil`, `z-index:-1`
  inside `#ui-root` → dims the WebGL world, keeps every HUD panel crisp) so the command
  visibly darkens TODAY. It **never** touches World's private DirectionalLight/Hemi/Ambient
  (perf-render owns `Sky.ts`/lighting) and **never** writes `game.time` (elapsed-session, not
  an hour). B20 in `BASELINE_DIRECTOR_CHECK.md` is explicit that no engine day/night clock
  exists; this is the honest in-lane interim until perf-render's public setter lands.
- New stable `DebugSnapshot.timeOfDay` (default 12), existing keys untouched.

### B15 — `teleport(x, z, opts?)` + `frame(id)` (Runtime.ts)
- `teleport` gained an OPTIONAL third arg `{ face?: [x,z], seat?: boolean }`. The 2-arg call
  is byte-for-byte unchanged (`if (opts) reseat(opts)`). `face` sets the avatar's `camYaw`;
  `seat` sets `camPitch=0.32`, `camDist=8.2` (a framed over-the-shoulder default so a teleport
  can no longer frame pure sky — the B2 residual that was `teleport(0,22)`).
- `frame(id)` orbits onto a mob/npc by id (`RT.enemy.find` / `RT.npc.byId`), aimAt-equivalent
  (`face`+`seat`). Returns `true` on hit, `false` on a bogus id. No external camera fight — it
  only writes the avatar's own spring fields; PlayerAvatar swings it next frame.

### B21 — `src/ui/CharacterPanel.ts` (KeyC, read-only)
- Self-installs from `installDebugApi` (which already runs from `CombatSystem.init`), so **no
  `main.ts` edit is required**. Its own `window` keydown listener reuses the Input.ts/Chat.ts
  editable-target guard (`INPUT/TEXTAREA/SELECT/[contenteditable]/#chat-input` + `RT.textFocus`)
  and ignores a bare non-modifier `c` while typing. `RT.phase !== 'play'` keeps it off the boot card.
- READ-ONLY Character Info per the Director ruling: Name · level · Warrior, Damage, Kills,
  Health, Rage, and **Experience against the real curve** (`src/data/xpCurve.ts` `XP_TO_NEXT`)
  + a purple XP bar, and the **six known abilities** (from `RT.combat.abilityStates()`). NO
  equipment paperdoll. Appended into `#ui-root`, click-through (`pointer-events:none`), style
  injected via its own `<style>` block (does not touch ui.css/hud2.css/vfx.css).

### B19 — investigation + defensive clamp
**Where the damage is: the Minimap frame accumulator, NOT the minimap bake and NOT the sky
clock.** `mapBake.bakeValleyMap()` is static/time-independent and `Sky.ts` has no clock. The
blank-disc cause is `Minimap.update()` doing `this.acc += dt`: when a negative per-frame `dt`
(rAF timestamp behind the loop's `performance.now()` seed) was added, `acc` went negative and
the `if (this.acc < 0.1) return;` gate kept suppressing the first `draw()` → a transparent disc
for seconds. The root fix already landed in `Game.ts` (dt clamped to `[0, 0.1]`); the defensive
clamp belongs at the accumulator that consumes it. 1-line defensive diff for the Minimap owner
(`src/ui/Minimap.ts`, sibling lane — I did not apply it):
```diff
-    this.acc += dt;
+    this.acc += Math.max(0, dt);   // B19: a negative dt must never put the redraw accumulator into debt
```
(Hud has the same shape of accumulator — same `Math.max(0, dt)` treatment if the owner agrees.)
At the `gm.setTimeOfDay` seam I clamp the hour to `[0,24]` and never write `game.time`, so the
GM path cannot reintroduce a negative clock (verified: `setTimeOfDay(-500)` → 0).

## How I verified (headless chromium + SwiftShader, `/usr/bin/chromium`, playwright-core, vite dev :4376)
Driver `/tmp/opencode/ui-vfx/runtime/verify.cjs`, telemetry `runtime_verify.json` — **14/14 PASS, 0 console/page errors**:
- grantXp: `state.player.level 1 → 2`, `.levelup-toast` non-hidden & text **"Level 2!"** → `runtime_after_levelup.png` (gold toast confirmed by pixel crop).
- setTimeOfDay: veil `opacity 0.81` at hour 20; **world-band mean brightness day 0.215 → night 0.099 (~54% darker), night std 0.076 (not crushed)**. `gm.setTimeOfDay(20)`→20, snapshot `timeOfDay` 20. `setTimeOfDay(-500)`→0 (B19 clamp). → `runtime_after_day.png` vs `runtime_after_night.png`; contact `runtime_evidence_sheet.jpg`.
- KeyC: opens `#character-panel` (innerText has Warrior / Level 2 / Experience 0/750 / Heroic Strike …), closes on second KeyC, and typing `c` in a focused chat does NOT toggle it. → `runtime_before_charpanel.png` / `runtime_after_charpanel.png`.
- B15: `teleport(-24,18)` (2-arg) moves player; `teleport(8,30,{face:[0,52],seat:true})` moves it AND re-seats the camera (moved > 1.5m); `frame(realMobId)===true`, `frame('no-such-id')===false`.

## tsc tail for my files (`npx tsc --noEmit`)
```
$ npx tsc --noEmit 2>&1 | grep -E "Runtime\.ts|CharacterPanel\.ts"   → (no output)
=== CLEAN: no errors in Runtime.ts / CharacterPanel.ts ===
```
(The only repo errors — 5 — are all `src/ui/Nameplates.ts`, a sibling lane's live WIP.)

## Public-API additions the lead should request (I reached none of these; all guarded/absent today)
1. **`PlayerAvatar`: public `faceToward(x, z)` and `reseatCamera(pitch, dist)`.** `camYaw/camPitch/camDist` are **private** (no public setter), so my B15 `reseat` writes them through the same `as unknown as {…}` structural cast the pre-existing `aimAt` already used. Once those public methods exist, my `reseat`/`frame` should call them instead of the cast.
2. **perf-render `Sky.ts`: public `setTimeOfDay(hour)` surfaced on `Game` or `game.world`.** My `gm.setTimeOfDay` already feature-detects `game.setTimeOfDay` / `game.world.setTimeOfDay` and, when present, calls it and drops the UI veil to opacity 0 — so the moment their genuine relight lands, the GM command drives it with **zero changes on my side**.
3. **Character Panel needs no `main.ts` wiring** — it self-installs from `installDebugApi`. If the lead prefers it as a registered `System`, `src/ui/CharacterPanel.ts` also exports `installCharacterPanel(game)` / `setCharacterPanelOpen(bool)`; the Director keeps `main.ts`/`types.ts` (patches via `docs/SAVE_WIRING_REQUEST.md`).
