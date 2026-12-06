# QA Hook Requests — gameplay lane → integration lane

**Owner:** `gameplay-data` lane (Gameplay / Combat / Quests / Audio Lead), task `task_08c79d9c0d9b`.
**Branch:** `gameplay-data` (based on `origin/main`). **Status: REQUESTS OPEN — nothing here is applied by us.**
**Why it matters now:** the Round-1 Daytona fleet has scenarios that pass *vacuously* or cannot run at all
until these hooks exist (`docs/ORACLE_AUDIT.md`, `docs/BASELINE_DIRECTOR_CHECK.md` B13/B15/B17/B20/B22/B23).

Read-the-fine-print rule of this doc: **Part A is work this lane is doing in its own files right now.**
Part B is one paste-able patch to a file we are not allowed to edit. Part C is the only genuinely
cross-lane core work. Every item lists the exact signature, the owning file, and which QA scenario it
unblocks.

---

## Part A — lane-owned API we are ADDING (so the wiring below is a one-liner)

These live in files this lane owns (`src/entities/**`, `src/combat/**`, `src/quests/**`, `src/audio/**`).
They are **purely additive public methods** — no existing signature changes, no `state/types.ts` rows.
The integration lane only needs to call them from `src/ui/Runtime.ts` (Part B).

| # | New public API | File | Unblocks |
|---|---|---|---|
| A1 | `PlayerAvatar.reseatCamera(): void` — snap `camPos`/`camLook` to the follow target and reset `camPitch` to the 0.2 default (kills the "teleport then photograph pure sky / under-terrain" artefact) | `src/entities/PlayerAvatar.ts` (`camYaw/camPitch/camPos/camLook` are `private`, `:33-37`) | **B15**, every vista/video scenario |
| A2 | `PlayerAvatar.faceToward(x: number, z: number): void` — set `yaw` **and** `camYaw` together | same | B15, `interact_loot_corpse` framing |
| A3 | `CombatSystem.setLevel(level: number): { level: number; xp: number; xpNext: number }` — clamp to `[1, MAX_LEVEL]`, set XP to the curve prefix-sum floor so it does **not** fabricate a `levelup` emit | `src/combat/Combat.ts` | **B20**, `levelup_fx` honest oracle |
| A4 | `QuestSystem.forceState(internal: string, state: 'locked'\|'available'\|'active'\|'completable'\|'done'): boolean` — writes the private `states`/`progress` maps coherently (setting `completable` fills every objective to `need`) and emits the matching bus event (`quest.accepted` / `quest.completable`) so the HUD/tracker refresh | `src/quests/QuestSystem.ts` (`states`/`progress` are `private`, `:44-45`) | `quest_turnin_chain`, `quest_accept` (drive the **real** Complete-stone button instead of `gm.turnIn`) |
| A5 | `EnemySystem.spawn(kind: MobKind, x: number, z: number, opts?: { level?: number; hp?: number; packId?: string; elite?: boolean }): string \| null` and `EnemySystem.despawn(id: string): boolean` — public wrappers over the `private spawnMob` (`:89`); `despawn` removes the rig from the scene and the `mobs` array (no corpse, no loot, no respawn timer) | `src/entities/Enemy.ts` | **B18** isolation (stand ONE Defias thug instead of pulling the camp), `kobold_candle_flee`, mob-state probes |
| A6 | `AudioEngine.debugState()` gains `lastCue: string \| null`, `lastCueAt: number`, `buses: { master: number; music: number; amb: number; sfx: number }`, `nodes: number` (existing keys unchanged) | `src/audio/AudioEngine.ts:151` | audio oracles (AUDIT_AUDIO A3/A10): "the cue actually fired", bus-level assertions |
| A7 | `LootSystem.snapshot(): LootSnapshot` / `LootSystem.restore(s: LootSnapshot): void` — bag + purse, deterministic order | `src/combat/Loot.ts` | **B13** save/load (the Save system in Part C-3 consumes this) |
| A8 | `QuestSystem.snapshot()` / `restore()` — already requested as P1-1 in `docs/AUDIT_CONTRACT.md:109`; we will implement it on the same shape as A7 | `src/quests/QuestSystem.ts` | B13 |
| A9 | `CombatSystem.snapshot()` / `restore()` — level, xp, hp, rage, kills, cooldowns | `src/combat/Combat.ts` | B13 |

---

## Part B — the one patch we cannot apply: `src/ui/Runtime.ts`

> **Standing rule (from B38, the third "two rigs disagree" incident of the day).**
> **Test code projects through the shipped seams; it never recomputes world geometry. Reimplementing
> around a seam discards the fix encoded in that seam.**
> The evidence is in this file's own subject: `enemyScreenPos` (`Runtime.ts:495-502`) computes the click
> anchor per species *and carries the diagnosis as a comment* — *"a flat +1.1 offset aimed every
> world-click over the wolves"*. Somebody in `src/` paid for that knowledge and wrote it down. A harness
> that writes `screenPos(x, 0.35, z)` instead of calling the seam pays for it again, and pays in rounds,
> not minutes. The fix that ended B38 was **deleting duplicated arithmetic**, not adding an oracle.

`Runtime.ts` is deletion-safe and self-declared ui-lane-owned (`:6-8`), and `installDebugApi` already
merges with `Object.assign(prev, mine)` (`:356`), so **every row below is a pure addition inside the
`mine` object** plus matching lines in the `declare global` block (`:212-238`). It calls only Part A /
already-public methods. Governor exposure: `tsc --noEmit` only — no `state/types.ts`, no `main.ts`, no bus
events.

```ts
// ---- B1 (fixes B15): re-seating teleport + first-class framing ------------------
teleport: (x: number, z: number, opts?: { face?: string | { x: number; z: number }; seat?: boolean }) => {
  const p = game.player; if (!p) return;
  const h = game.world ? game.world.heightAt(x, z) : 0;
  p.position.set(x, h, z); p.object3d.position.copy(p.position);
  if (opts?.face) {
    const t = typeof opts.face === 'string'
      ? (RT.enemy?.find(opts.face)?.pos ?? RT.npc?.byId(opts.face)?.pos)
      : opts.face;
    if (t) (p as unknown as { faceToward?: (x: number, z: number) => void }).faceToward?.(t.x, t.z);
  }
  if (opts?.seat !== false) (p as unknown as { reseatCamera?: () => void }).reseatCamera?.();   // A1
},
frame: (target: string | { x: number; z: number }, opts?: { pitch?: number; margin?: number }) => {
  const t = typeof target === 'string'
    ? (RT.enemy?.find(target)?.pos ?? RT.npc?.byId(target)?.pos) : target;
  if (!t) return { framed: false, onScreen: false, camYaw: 0, camPitch: 0, screenX: 0, screenY: 0 };
  // orbit+re-seat until the anchor lands in the lower-middle band; returns the report so
  // scenarios delete their hand-rolled framing.{initial,final} workaround
  …   // uses aimAt() + projectToScreen(), ≤ 12 candidate angles, deterministic order
},
```

```ts
// ---- B2 (fixes B20): honest XP/level control ------------------------------------
grantXp: (n: number) => {
  const c = RT.combat; if (!c) return { level: 0, xp: 0, xpNext: 0, leveled: false };
  const before = c.level; c.addXp(Math.max(0, n));            // addXp is already public
  return { level: c.level, xp: c.xp, xpNext: c.xpToNext, leveled: c.level > before };
},
setLevel: (n: number) => (RT.combat as unknown as { setLevel?: (l: number) => unknown })?.setLevel?.(n) ?? null,  // A3
// ---- B3: quest-state isolation -------------------------------------------------
forceQuest: (internal: string, state: string) =>
  (RT.quests as unknown as { forceState?: (i: string, s: never) => boolean })?.forceState?.(internal as never, state as never) ?? false,   // A4
// ---- B4: bestiary control ----------------------------------------------------
spawnNamedMob: (kind: string, x: number, z: number, opts?: Record<string, unknown>) =>
  (RT.enemy as unknown as { spawn?: (k: never, x: number, z: number, o?: unknown) => string | null })?.spawn?.(kind as never, x, z, opts) ?? null,   // A5
despawnMob: (id: string) =>
  (RT.enemy as unknown as { despawn?: (id: string) => boolean })?.despawn?.(id) ?? false,                                              // A5
```

```ts
// ---- B5 (fixes B23): counted-frame settling, the house rule for every shot ----
frameCount: (): number => { window.__wowFrameCount = (window.__wowFrameCount ?? 0); return window.__wowFrameCount; },
settle: async (frames = 4): Promise<number> => { /* resolve after N *real* rAF ticks, return the index */ },
// `installDebugApi` should start the counter once (rAF self-reschedule, no game-loop change).
```

```ts
// ---- B6: mob-AI oracle (flee / leash / pack link, all already on the Mob type) --
mobInfo: (id: string) => {
  const m = RT.enemy?.find(id); if (!m) return null;
  return { id: m.id, kind: m.kind, name: m.name, level: m.level, hp: Math.round(m.hp), maxHp: m.maxHp,
    state: m.state, aggroed: m.aggroed, alive: m.alive, x: +m.pos.x.toFixed(1), z: +m.pos.z.toFixed(1),
    homeDist: +dist2D(m.pos.x, m.pos.z, m.home.x, m.home.z).toFixed(1),
    leash: m.stats.leash, assistRadius: m.stats.assistRadius, packId: m.def.packId,
    fleeLine: m.stats.fleeLine ?? null, aggro: m.stats.aggro };
},
// ---- B7: combat clock (so a scenario can wait for GCD clear, and B12 is measurable)
combatClock: () => ({
  gcdRemaining: RT.combat?.gcdRemaining ?? -1, swingIn: RT.combat?.swingIn ?? -1,
  rage: Math.round(RT.combat?.playerRage ?? -1),
  abilities: (RT.combat?.abilityStates() ?? []).map(a => ({
    id: a.def.id, key: a.def.key, cdRemaining: +a.cdRemaining.toFixed(2), cdTotal: a.cdTotal,
    charges: a.charges, usable: a.usable, reason: a.reason })),
}),
// ---- B8: verbatim quest copy for text-fidelity assertions ----------------------
questText: (internal: string) => {
  const q = RT.quests?.def?.(internal); if (!q) return null;
  return { id: (q as { id?: number }).id ?? null, title: q.title, offer: q.offerText ?? null,
    goal: q.goalText ?? null, progress: q.progressText ?? null, completion: q.completionText ?? null,
    objectives: q.objectives.map(o => ({ text: o.text, need: o.need, counter: o.counter })),
    xp: q.xp, money: q.rewardMoney ?? 0, rewards: (q.rewardChoices ?? []).map(r => r.id) };
},
// ---- B9: XP curve exposure (HUD denominator oracle) ----------------------------
xpCurve: () => import('../data/xpCurve').then(m => ({ toNext: m.XP_TO_NEXT, maxLevel: m.MAX_LEVEL })),
// ---- B10: the type hole — `audio` is installed (Runtime.ts:332) but NOT declared
// in the `declare global` block (:212-238). Add `audio(): …` there so tsc consumers can call it.
// ---- B11 (NEW, urgent — see the H-8 keybind note): stop drivers hardcoding keycodes ---------
// Derived from the shipped ABILITIES table, so a re-bind can never silently strand a driver again.
// Combat.ts already exposes the table's `code` per ability (Combat.ts:33-38); this only re-keys it by id.
keys: () => Object.fromEntries((RT.combat?.abilityStates() ?? []).map(a => [a.def.id, a.def.code]))
  as Record<string, string>,
// returns e.g. { charge:'Digit1', heroic_strike:'Digit2', intimidating_shout:'Digit3', rend:'Digit4',
//              healing_aid:'Digit5', auto_attack:'Digit6' }
// ---- HOOK-PROJ (GAME-PROJ1): `screenPos`/`enemyScreenPos` lie about usability ----------------------
// NAMING (corrected after the Director caught it): this ask was labelled B12, which is NOT its id.
// B12 is the accept→Level-2 pacing gate row in the repair wave, and citing a gate row for an unrelated
// debug-API gap is how a register starts lying. This item is the POST-GATE `projectToScreen` hardening
// row: an `onScreen` flag, or a clamped projection plus a named sentinel when the point is off-window.
// projectToScreen is `inFront: v.z < 1` with NO bound on the projected x/y. A follow-camera that is
// still lerping (the frame after any teleport) projects a point to x=2634 on a 1280-wide viewport and
// still says inFront:true. Consumers that trust it dispatch a click the browser routes to <html>, so
// the game never sees it — which is the real cause of GAME-2's "corpse click fails" red, previously
// blamed in turn on loot wiring, E-priority, the pick ray and props. Callers must not have to
// re-derive viewport bounds (the ones who learned, like tools/daytona/scenarios/core_loop.cjs:56,
// already write `sp.x > 4 && sp.x < W - 4`):
//   return { ...p, onScreen: p.inFront && v.x >= -1 && v.x <= 1 && v.y >= -1 && v.y <= 1 };
// i.e. add `onScreen: boolean` to the two returns declared at Runtime.ts:241-242. Purely additive;
// existing consumers keep `inFront` with its current meaning, and the name stops being a trap.
// ---- HOOK-PICK (GAME-2 residual): ask the game what is under this pixel -------------------------
// NAMING: asks in this file are HOOK-*, never B<number>. B<number> is reserved for the Director's
// finding ids (B12 = pacing gate, B13 = persistence, cited in C3 below), and this lane's earlier drafts
// had drifted into using row ids in the same namespace. Renamed here rather than left to collide.
// GAME-2's residual is an in-bounds, correctly projected click on a freshly killed mob that fails to
// open the loot window 5/5 in the harness while the same click succeeds in a probe. Nothing in the
// debug API can answer "what did the ray return at that NDC", so the remaining hypotheses
// (rig-vs-data position during the death animation; a pick radius that a flattened rig falls outside
// of; the corpse's `userData.pick` shape) cannot be separated by any tool anyone has. One read-only
// wrapper around the private pick settles it in a run:
//   pickAt(x: number, y: number): { kind: string; id: string } | null   // CSS px, same space as
//   // enemyScreenPos/screenPos output, so a caller can feed the coordinate straight back in.
// Additive, no state change, no new event. Owner: ui lane (`src/ui/Runtime.ts`), calls the existing
// Combat pick path.
// ---- HOOK-ANCHOR (the one that cost the most): `screenPos` is terrain-blind, and guessing a height --
// B38/GAME-2 turned out to be this, and it is the reason a lane lost several runs and a fleet rig never
// saw the bug at all. `screenPos(x, y, z)` takes an ABSOLUTE world y. Creatures are pickable at
// terrain-relative heights: Enemy.ts:206 keeps `m.pos.y` at the terrain height, and Combat.ts:329 builds
// the forgiving click sphere at `m.pos.y + (alive ? 0.85 : 0.35)`. So `screenPos(m.x, 0.35, m.z)` — the
// natural thing to write — points at a point up to several metres BELOW the body. Measured on two
// corpses: 314 px, 179 px and 10 px away from the unit's own projection, on a 720-tall viewport — the
// gap scales with the terrain under the body, which is what makes it a proof rather than a story.
// Clicking it is
// not a failed click, it is no click: `pick()` correctly returns nothing and `handleClicks` calls
// clearTarget(), so nothing happens and nothing is logged.
//   groundY(x, z): number                     // world.heightAt, already used internally at Runtime.ts:405
//   unitScreenPos(id): { x, y, inFront, onScreen, anchorY }   // the anchor the PICK actually uses
// The second one is the real ask: `enemyScreenPos` already computes a species-relative torso anchor
// (`wolf 0.55 / kobold 0.85 / else 1.25`) and its own comment says a flat +1.1 "aimed every world-click
// over the wolves" — somebody has already been bitten by this once. Exposing the anchor (and the
// terrain height) means the next driver does not have to know the terrain to click a mob, and every
// corpse/crate click path in the fleet stops guessing heights.
```

**Determinism notes.** `frame`/`teleport`/`mobInfo`/`combatClock`/`questText`/`xpCurve` are pure reads or
pure placements — no RNG, no time dependence, safe to call immediately before a screenshot. `setLevel`
must not emit `levelup`. `forceQuest(…,'completable')` must fill objective progress so the tracker and the
turn-in button agree.

---

## Part C — genuinely core-owned (we cannot do these; they need the owning lane)

### C1 · `?quality=low` is a documented entry point that does nothing — **B22** (P1)
`src/core/Game.ts` parses only `aa` / `headless` / `perf` (`:36-39`); grep for `quality=` across `src/`
returns nothing.
```diff
- if (this.perf) this.setTier('low');
+ const q = params.get('quality');                       // ?quality=low|minimal
+ if (this.perf) this.setTier('low');
+ else if (q === 'low' || q === 'minimal') this.setTier(q as QualityTier);
```
*Owner:* `perf-render`. *Unblocks:* `perf_tiers`, any locked-tier cost matrix.

### C2 · auto-quality governor flickers full→low mid-fight — **B17** (P0-adjacent)
Needs hysteresis + minimum dwell (the Round-1 protocol in `docs/ORCHESTRATION_PLAN.md` proposes the
thresholds) **and** a per-sample tier read:
```ts
debugQuality(): { tier: QualityTier; renderScale: number; fps: number; samples: number[];
                  steppedThisWindow: boolean };   // pure Runtime.ts reporting once Game exposes tier
```
*Owner:* `perf-render` (governor) + `ui-vfx-contract` (the reporting line in Part B). *Unblocks:* honest
"combat fps" numbers; today every combat benchmark silently reports a degraded tier.

### C3 · no persistence at all — **B13** (P1)
No Save system among the 18 registered systems; `localStorage` is empty before **and** after reload.
This lane supplies the state halves (A7/A8/A9). The core lane supplies:
```ts
// new src/state/Save.ts   (AS FILED - superseded: the shipped path is src/state/save.ts)
class SaveSystem implements System {
  snapshotToStorage(key?: string): { ok: boolean; bytes: number; keys: string[] };  // default 'northshire.save.v1'
  restoreFromStorage(key?: string): { ok: boolean; level: number; xp: number; x: number; z: number;
                                      quests: Record<string, string> };
  clear(key?: string): boolean;
}
```
plus (a) registration in `src/main.ts` (**FROZEN** — orchestrator), (b) optionally a structural
`save?: SaveView` row on the `Game` view in `src/state/types.ts` (**must ride the AUDIT_CONTRACT 8-step
ordered patch**, step 1 = `state/types.ts`), and (c) the `gm.saveNow/loadNow/clearSave` wrappers in Part B.
*Unblocks:* `save_load_roundtrip.cjs`, which "exits 1 honestly and turns green without edits once a Save
system registers" (`docs/QA_DEFECTS.md` / QA-B).

### C4 · no day/night, so `lighting_daynight` shrinks its own evidence set — **B20** (P1)
`src/world/Sky.ts` bakes a static gradient; nothing animates it. Needs a small driver +
```ts
gm.setTimeOfDay(hour: number): { hour: number; sunElevation: number; skyMean: number };
gm.pauseDayNight(): void;              // freeze so a screenshot is stable
```
*Owner:* `perf-render` (`src/world/Sky.ts`, fog, light). *Unblocks:* a real night preset instead of QA's
synthetic dim.

### C5 · bag bar renders exactly 6 cells — **GAME-1** (P1, found by this lane auditing the 8-count quests; **re-scoped twice, this is the current wording**)
`src/ui/Hud.ts:162` builds six `.bag-slot` cells and `refreshBag()` (`Hud.ts:323`) iterates
`this.bagSlots.length`, so **bag entries beyond the sixth are never painted**. Two earlier paragraphs of
this ask are now dead and I am replacing rather than appending, because stale asks get implemented:

- ~~"This lane will then raise `Loot.BAG_SLOTS`"~~ — **decided against.** 6 is the canon anchor
  (vanilla's general inventory; extra capacity in Classic comes from purchasable bags this build does not
  model). See `docs/GAMEPLAY_AUDIT.md` §13.
- ~~"`grant()` silently truncates a stack while emitting `loot.acquired` with the full count"~~ —
  **fixed** in this lane: overflow spills into the next free slot, the event carries the count that
  actually arrived, and a genuine refusal is announced (`Loot.ts:276`).

**What is still live, and B35 made it sharper.** `BAG_SLOTS = 6` is a cap on *general* stacks only:
quest items are exempt, and since `a391123` turn-in rewards are exempt too. So `LootSystem.bag` can
legitimately hold 7, 8 or more entries — the merged harness measures 7 and 8 — while the bag window
still renders 6. Nothing is lost (state and quest counters see all of them, which is why the quest
system keeps working), but the player cannot see or click the overflow, and `Hud.ts` never tells them
the bag is bigger than it looks. The ask is therefore a **two-region bag**, not a bigger number:

```diff
-    for (let i = 0; i < 6; i++) {
+    // 6 general cells + a quest/reward region for the stacks that are exempt from the cap.
+    // `Loot.bagSlots` is the general count (6); `Loot.exemptSlots` is how many follow.
+    const n = RT.loot ? RT.loot.bagSlots + RT.loot.exemptSlots : 6;
+    for (let i = 0; i < n; i++) {
```

`Loot.grant()` already computes the exemption (`def.questItem === true || opts?.reward === true`), so
exposing the split is a getter, not a rule change. If a second region is unwanted, the minimum honest
version is `max(BAG_SLOTS, bag.length)` cells plus a label — but an invisible seventh stack is not an
option, because that is the reward the player just paid a quest for.

### C6 · `KeyC` opens nothing — **B21** (P2) — plus our lane's intent
Bind `KeyC` to a **read-only Character Info** panel showing exactly what the combat model owns: level,
class ("Warrior"), HP/Rage with maxima, XP `have/next` against `xpCurve()`, and the six
`abilityStates()` as the known-ability list. **Do not render equipment/paperdoll slots** — `ItemDef`
carries `equip` but there is **no equipping system**, so a paperdoll would be another false surface
(same class of defect as B21). Drop any "equipment" claim from HUD/tooltips until one lands.

### C7 · B19 (`game.time` starts negative) — **no patch requested**
`src/core/Game.ts:98` already clamps `dt = Math.max(0, Math.min(0.1, raw))` (the W1b fix that cites this
exact bug), so `game.time` cannot go negative on this branch. Re-run `hud_suite` to confirm the minimap
disc paints on the first counted frames instead of trusting a fixed sleep; the optional tidy-up is seeding
`last` from the first rAF timestamp rather than `performance.now()` (`Game.ts:92`).

---


### C8 · GAME-ACC1 — the smoke suite's own tally books unbucketed rows as passes (P1, found in main's JSON)

`tools/gameplay_smoke.cjs` on `main` prints `UNMEASURABLE` for any `ok` that is not exactly `true` or
`false`, counts only `ok === null` as unmeasurable, and computes `pass: admissible - fails.length`. Any
third-state row therefore **lands in no bucket and is counted as a pass**. Measured from the run main
itself wrote (`playtests/dev/3b_smoke.json`): `pass=83` while 81 rows have `ok === true`; the two
`zone label` rows are `ok=false fail=false unmeasurable=false`. Proposed one-line fix
(`pass: results.filter(r => r.ok === true).length`, `admissible = pass + fail`) plus a `check()` warning
when `typeof ok` is neither `boolean` nor `null`, and the two call sites changed from truthiness probes to
real comparisons. Not applied here: this lane's merged copy defers to main's version of the file by design.


### H-10 · GAME-BAND1 — Bandage says "must resupply" and the only resupply in the game is dying — **LANDED** (ruling: turn-in + level-up)

`healingCharges = 2` at boot (`Combat.ts:92`) and the only other assignment in `src/` is `= 2` inside
`release()` (`Combat.ts:524`), the spirit-resume: nothing refills on quest turn-in, level-up or rest, while the
ability's own shipped copy says *"Two uses before you must resupply"* (`Combat.ts:37`). Measured consequence on
the shipped path with no `grantXp` (`docs/GAMEPLAY_AUDIT.md` §11i): the Level-1 approach to Kobold Camp Cleanup
costs **174–285** damage against `100 + 2 x 36 = 172` effective HP, and **5 of 5 runs died before reaching
Level 2**; the survivors then carry wounded vermin into the camp (aggro clears only on leash-break or death,
leash 45 m), which is where the camp's 121–172 damage tail comes from. Fought clean, the camp itself costs
64–83 damage and 3/3 runs turned it in without a death, so the camp is not over-tuned — the approach is.
Preferred fix, which honours the shipped text and changes no derived number: **refill Bandage charges on quest
turn-in** (a hub resupply, one assignment inside this lane's fence). Alternatives with the arithmetic:
`maxCharges: 2 -> 3` gives 208 effective (margin −77…+88); heal `30 + level*6 -> 40 + level*6` gives 192
(−93…+72). Proposed, not applied: this moves pacing rows the fleet quotes, so the ruling is the Director's.

### HOOK-SNAP · (original request, **superseded** — see the LANDED entry further down for what actually shipped)

`Runtime.ts:596-600` gives every driver `hp` but not `maxHp`, so "has this mob already been damaged?" — the
question that separates *leftover aggro from my own earlier attacks* from *a mob that engaged me unprompted* —
cannot be answered in-page without hardcoding a statline number (I inlined 65 from `spawns.ts:77` in
`chain_probe.cjs`, which is exactly the coupling a debug seam exists to prevent). `aggroed` would help the same
way: it would let a driver state *why* a mob is chasing rather than infer it from `state`. Additive to an
existing entry, no behaviour touched, and every AI/pacing probe in the fleet gets sharper for it.


### H-10b · RESERVED, deliberately not landed — wounded approach-aggro follows the player into camp (P2)

Deferred by the H-10 ruling until the combat-feel lane merges, because the Enemy aggro seam is shared with it.
The signal is clean and already measured (`docs/GAMEPLAY_AUDIT.md` §11i): camp pulls with a second vermin
engaged occurred in **10 of 16** runs that died (121–172 incoming, low-water HP 0) versus **0 of 24** in runs
that turned the quest in, and `chain_probe.cjs` proves the camp does **not** chain by construction (one clean
pull, 15 damage, 0 of 9 untouched neighbours engaged — `aggro: 0`, `assistRadius: 0`, no cleave in the player's
swing path). So the tail is a kobold damaged during the Level-1 approach arriving with the player, and today
aggro clears on exactly two conditions: leash break (45 m) or player death. A third clear condition (e.g.
lose-chase-distance / out-of-combat timeout, matching what `evade()` already does for the leash) is the fix,
and `tools/qa/chain_probe.cjs` already reports `engaged[]` per sample, so the before/after is one run each way.
Do not land this before combat-feel merges; file against the post-merge tip.

### HOOK-SNAP · `maxHp` + `aggroed` on `snapshot.mobs[]`, `chargesMax`, `stats.spawnNudged` — **LANDED** (as approved)

Approved as specced and shipped additively in `src/ui/Runtime.ts`: every mob entry now carries `maxHp` and
`aggroed`, `stats.spawnNudged` comes from `EnemySystem.spawnNudged` which is incremented *inside* the
placement guard, so the counter is the world's own truth rather than a second estimate. **One field beyond the
approved spec, flagged here rather than slipped in:** `combat.chargesMax`, because without it an oracle can
assert "charges went up" but not "charges came back FULL", which is the whole claim H-10 makes. Same mapping
line, same additive family, read from the ability table via `CombatSystem.chargesMax`.

### HOOK-SNAP-2 · what the spacing and gear work added to the snapshot (all additive, all flagged)

Landed in `src/ui/Runtime.ts` with the Director's nod for the same additive family:

- `mobs[].aggro` — the sight radius itself. Without it a spacing row has to hardcode 9 out of `spawns.ts`,
  which is the identical coupling HOOK-SNAP was raised to remove; `tools/qa/spacing_probe.cjs` and the new
  harness row both read it from the snapshot.
- `stats.spawnNudged` / `stats.spawnSeparated` / `stats.spawnCrowded` — the three placement-guard counters,
  incremented inside the guards themselves, so they are the world's own account of what it had to move and
  what it could not. `spawnCrowded > 0` is a placement the world could not honour, and the harness row fails on it.
- `stats.missingGearAssets` (the P1-2b nod) **plus `stats.requestedGearAssets`, which is one field beyond
  the approved spec and is named here rather than slipped past**: without a denominator, "zero missing" is
  indistinguishable from "the gear layer never ran", and a row that cannot be made vacuous is not a row.
- Known limit, stated: `packId` is not on the snapshot, so the spacing row compares kinds and cannot
  reproduce `Enemy.clearanceFrom`'s pack exemption. No same-kind sight-aggro pack exists today (the wolf
  packs are `aggro: 0`, and Garrick's companion is a different kind from him), so the row cannot false-red
  yet; if a lane adds one, put `packId` on `mobs[]` and exempt it in the row exactly as the engine does.

### H-11 · harness keystroke stimulus — LANDED, with the fleet-mail step done

§11k of `docs/GAMEPLAY_AUDIT.md` measured it: the game polls its hotkeys once per frame, so a synthetic
`keyboard.press()` (down+up inside ~20 ms) reached the game only **5 of 10** times at a 250 ms median frame
gap, while holding the key one frame longer landed **10 of 10**. `pressHold()` in `tools/gameplay_smoke.cjs`
now holds `max(400 ms, 2 x measured frame gap)`, the GAME-KEY1 row additionally reports whether the game
*observed* each press through a channel its assertion does not read (the toggle's combat chat line), and an
unobserved press makes the row **UNMEASURABLE**, not a FAIL. The predicate itself is byte-identical.
Rows whose stimulus changed: GAME-KEY1, `B opens the bag pane`, the three bag presses, `L closes the quest
log`, `L opens the quest log`. Proven red-then-green on the same tip and bundle at host load 146 -> 130:
`85/89` with three keybind rows red before, `89/89` after. Mailed to the fleet as the Director required.
## Part D — scenario → hook map (what is vacuous until each lands)

| Fleet scenario | Today it actually proves | Needs |
|---|---|---|
| `levelup_fx` | that a self-emitted bus event paints a flash (self-fulfilling) | B2 `grantXp` / A3 `setLevel` |
| `save_load_roundtrip` | that *some* localStorage key exists | C3 + A7/A8/A9 |
| `lighting_daynight` | one day shot + a QA-injected synthetic dim | C4 |
| `perf_tiers`, `fps_bench` | tier-unknown fps; `?quality=low` no-op | C1 + C2 |
| `video_spawn_vista`, abbey/mine stills | a frame that may be pure sky (QA orbits until framed) | A1/A2 + B1 |
| `quest_accept`, `quest_turnin_chain` | the `gm` path, not the stone-button UI | A4 + B3 |
| `defias_vineyard`, `kobold_candle_flee` | whatever mobs happen to be alive | A5 + B4 |
| combat kill-gates | that a fight *can* end (B12) | B7 `combatClock` (measurement) + our DPS fix (cause) |
| text fidelity | DOM text after a `gm.accept` bypass | B8 `questText` |
| every screenshot | a settled frame (fixed sleeps can composite a pre-change frame, **B23**) | B5 `settle` |

## Part E — contract safety summary

* **Zero-risk (Part B rows + the `audio` declaration fix):** additions to the deletion-safe
  `src/ui/Runtime.ts`, calling public methods only; governor exposure = `tsc --noEmit`.
* **Lane-side (Part A):** additive public methods in files this lane owns; no `types.ts` rows, no bus
  events, no `main.ts` edits.
* **Contract path (C3 only):** `state/types.ts` view row → `docs/AUDIT_CONTRACT.md` 8-step ordered patch.
* **Sanctioned escape hatch** if a core lane wants to broadcast before the contract patch
  (`types.ts:19-23`): declare from your own file, e.g.
  `declare module '../state/types' { interface BusEvents { 'daynight.time': { hour: number }; 'save.written': { bytes: number; key: string } } }`
  — lowercase.dotted, declared once, flagged in the track report.

**Explicitly not asked for:** a debug hook that "fixes" B12 by weakening a combat gate. *(Corrected
after measurement: B12 is **not** a DPS/cadence defect — a level-1 warrior downs a 65 hp kobold in
4 swings / 8.1 `sim`-s. It is the slot-1 auto-attack toggle, an auto-follow that cannot catch
anything that runs, respawn serialised behind the corpse, and a bag that eats quest items. All four
were fixed in lane; `combatClock` still exists so the fix is measurable, not so a scenario can be
padded. See `docs/GAMEPLAY_AUDIT.md` §1–§3.)*

## F. Contract change the harness lane must absorb (B14)

`Digit1` no longer toggles auto-attack — slot 1 is **Charge**, and the toggle moved to `Digit6`
(`src/combat/Combat.ts`, `ABILITIES`). The toggle's 1 s cooldown is also gone, so a corrective
re-press is never swallowed.

`tools/round1_playtest.cjs:657` recovers a stalled fight with `if (!aaOn) await h.key(KEYS.attack)`,
where `KEYS.attack` is `Digit1`. After this change that press **casts Charge instead of restoring
auto-attack**, so the recovery path silently stops recovering. Two one-line options, their call:
press `Digit6`, or drive it the way `tools/gameplay_smoke.cjs:172` already does — click the slot by
`[data-ability="auto_attack"]`, which is order-independent and immune to future re-shuffles.

Nothing else in the contract moved: still six slots (`tools/gameplay_smoke.cjs:241` still passes),
same `data-ability` ids, and `state().combat.autoAttack` still ships `true`.

## G. Adopted from another lane, in this lane's files

`src/combat/Combat.ts` now emits the swing line into the chat log
(`You hit X for N.` / `You crit X for N.`, channel `combat`) exactly as
`/tmp/opencode/ui-vfx/hud-panels/CROSS_FILE_DIFFS.md` §2 specifies, because the player-damage path
is the only place that knows source, target and crit together. That is the missing half of their
T-D3 / T-F8 work.

## H-5. `src/ui/Dialogue.ts:117` — the offer panel never shows *how many*

Discovered while writing the smoke oracle for this lane. The offer/turn-in conversation renders
each objective as bare `o.text`:

```ts
      for (const o of def.objectives) el('div', 'qd-obj', this.body, o.text);
```

so accepting **Kobold Camp Cleanup** shows `Kobold Vermin slain` with no number, and the player
learns it was eight kills only from the tracker after committing. Classic states the requirement in
the objective itself. One-line ask, additive and safe:

```ts
      for (const o of def.objectives)
        el('div', 'qd-obj', this.body, o.need > 1 ? `${o.text}: 0/${o.need}` : o.text);
```

`tools/gameplay_smoke.cjs` now pins the observable consequence instead of the missing one: it
asserts the offer panel contains `Objectives` + `Kobold Vermin slain` + `170 XP`, and separately
polls the tracker for `Kobold Vermin slain: N/8` (measured DOM format from `tracker_probe2.cjs`:
`QuestsKobold Camp Cleanup·Kobold Vermin slain: 0/8` — the parenthesised ` (N/8)` form exists only
in the debug-state string, so an oracle written against that would never pass on the DOM). When
this patch lands, add the offer-side count assertion and the gap closes.

## H-6. `src/ui/Hud.ts:464-466` — `mobClassLabel()` defaults to `'Humanoid'`, so the next mob kind is silently mistyped

Surfaced while adjudicating the B10 avatar worker's tooltip complaint (which itself was wrong
against canon: a Classic mob tooltip prints the creature **type** — `Young Wolf / Level 2 Beast`,
`Kobold Vermin / Level 1 Humanoid` — which is what `Hud.ts:382` already prints, so there is no
defect today and I did not add a `creatureType` field to fix a non-problem). The real latent defect
is the heuristic's tail:

```ts
  if (kind.includes('wolf')) return 'Beast';
  if (kind.includes('kobold')) return 'Humanoid';
  return 'Humanoid';
```

Every kind that is not literally named `*wolf*` or `*kobold*` becomes a Humanoid. That is correct by
luck for the current Defias rows and wrong for the obvious next additions — a spider, a bat, a
murloc, a ghoul, or the `young_wolf_*` renaming that drops the substring. One line, and it fails
loudly instead of quietly:

```ts
  const CLASS_BY_KIND: Record<string, string> = { wolf: 'Beast', kobold: 'Humanoid', human: 'Humanoid' };
  const hit = Object.entries(CLASS_BY_KIND).find(([k]) => kind.includes(k));
  if (hit) return hit[1];
  console.warn(`[tooltip] no creature type for kind "${kind}"`);
  return 'Humanoid';
```

Not mine to apply (`src/ui/**` is outside this lane) and no data field is needed for it. If a
canonical source is wanted later, the right place is the mob-stats table in `src/data/`, which I own
— but only the day a second Beast or a third family actually ships, not before.

## H-7. `src/main.ts:77` — the save-restore bag clamp is still the 64 ceiling, and the naive fix now destroys rewards
`lastRestore` on a real restore reports `capacitySource: 'ceiling'`, `bagClampedTo: 64` (runtime probe,
`docs/GAMEPLAY_AUDIT.md` §9). Cause: `getBagCapacity()` (`save.ts:550-553`) duck-types **instance**
members — `loot.bagCapacity ?? loot.bagSlots ?? loot.BAG_SLOTS` — and `LootSystem` publishes none of
them. `docs/SAVE_WIRING_REQUEST.md` §5.5 asks Loot.ts to "export the real number": this lane did
(`export const BAG_CAPACITY`, merged), **but that does not close this seam**, because a module-level
export is not an instance member. Only the caller can finish it:

```diff
-save.injectCombat(makeCombatSaveHost(combat, loot));
+save.injectCombat(makeCombatSaveHost(combat, loot, { bagCapacity: ??? }));
```

**Do not pass `6`.** That is the tempting one-liner and after `a391123` it is a data-loss machine:
state legitimately holds more than six stacks (quest items were always exempt; turn-in rewards are too),
so clamping the restore to six would silently drop the seventh and eighth stacks at load time — the same
class of loss B35 just removed from `grant()`, moved to a place where the player sees it even later.
Three honest shapes, in ascending order of work:
1. pass a headroom number (`BAG_CAPACITY + 8`) and keep `capacitySource: 'host'` honest about being a
   ceiling-for-now — cheapest, strictly better than today's 64, no loss;
2. have `LootSystem` expose `generalSlotsUsed` and clamp **only** non-exempt entries, which is what the
   number actually means now;
3. per-class capacity in the save schema, which is the right answer if bags ever become purchasable.
Owner: whoever owns `src/main.ts` and `src/state/save.ts`. Not this lane — and deliberately not landed
during the Round 2 freeze, since it changes restore behaviour under a running acceptance gate.


## H-8. **P0 for the playtest fleet** — my C-09 key rotation silently invalidated every hardcoded keycode in the drivers
The shipped ability table was `Digit1=Auto-Attack, Digit2=Charge, Digit3=Heroic, Digit4=Shout,
Digit5=Rend, Digit6=Bandage` from the original combat commit (`51cfdfe`). My C-09 fix wave (`7c0e521`)
rotated it so the toggle sits last; it is now
`Digit1=Charge, Digit2=Heroic, Digit3=Shout, Digit4=Rend, Digit5=Bandage, Digit6=Auto-Attack`.
The rotation was correct (a passive toggle should not own the most-pressed key, and B14 needs slot 1 to be
an ability), but **I rotated the table without chasing the drivers that hardcode the old map**, so their
scripts now do something other than what their comments claim. Verified by reading each site, not by
inference:

| site | what it means to press | what it actually presses | consequence |
|---|---|---|---|
| `tools/daytona/scenarios/kobold_candle_flee.cjs:490` | Heroic Strike (`casts.heroic++`) | **Intimidating Shout** | a scenario built to watch the kobold's own 22 % flee break *without fear* is fear-ing the mob; the fabricated `casts.heroic` counter is in its results row. Its guard comment "NEVER Digit4 (Shout)" is now pointing at Rend |
| `…/interact_loot_corpse.cjs:407`, `…/video_combat_kobold.cjs:607` | Bandage at hp<35 % (`bandages++`) | **auto-attack toggle → OFF** | both combat-footage scripts stop their own swings mid-fight, up to twice, then believe they healed. Expect inflated TTK and failed kills |
| `…/kobold_candle_flee.cjs:491`, `tools/ui_polish_playtest.cjs:133,196` | Rend (`rage >= 8`) | **Bandage** | no Rend applied; `casts.rend` is fiction |
| `tools/qa/scenario_lib.cjs:291,294` (+ the same two lines inlined in `video_combat_kobold`, `kobold_candle_flee`, `interact_loot_corpse`, `defias_vineyard`, `combat_wolves` — 12 live sites in 6 files, plus a stale `// Digit1 // Heroic Strike / Auto-Attack` comment in `round1_hook_example.cjs:48`) | restore auto-attack | **Charge** (needs 20 rage + a target in range) | the recovery cannot work, so once auto-attack is off it stays off for the rest of the run. **Patching the lib is not enough: the five scenarios each carry their own copy** — which is the real argument for resolving keys by id (B11) instead of by literal |

**Tactical fix (their files, ~10 min):** `Digit3→Digit2` (heroic), `Digit5→Digit4` (rend),
`Digit6→Digit5` (bandage), and delete the `press('Digit1')` "recovery" — auto-attack ships ON, and if it is
somehow off the answer is a named seam (`gm.setAutoAttack(true)`), not a keypress whose meaning changed.

**Class fix (why B11 exists):** drivers must not know keycodes. `tools/lib/layout.cjs:119` should resolve
`KEYS.heroic` etc. from `__WOW_DEBUG__.gm.keys()` (row B11 above), which derives from `ABILITIES` at
runtime. Then a future re-bind costs one line in `Combat.ts` and nothing anywhere else.

**Not exposed by this** (checked, so the gate does not need re-signalling): `tools/round2_playtest.cjs` is a
wrapper over `tools/round1_playtest.cjs`, neither has a bag/loot/reward assertion, and the driver's own
`KEYS.attack` press at `round1_playtest.cjs:701-705` is behind `if (!aaOn)` with auto-attack defaulting to ON.

**In my fence I could only make it loud:** `tools/gameplay_smoke.cjs` now presses Digit6 and requires
`autoAttack` `true → false → true`, and presses Digit5 requiring exactly one healing charge consumed (or
prints `NOTE … SKIPPED, not passed`). Two oracles, 88 → 90 check call sites. It cannot fail silently again.

## H-9. Nobody has ever clicked **Resume** through the shipped `main.ts` wiring — and `harness.cjs` already has the branch for it
`tools/save_selftest.cjs:409` clicks `#save-resume` and asserts "B8 Resume button click registered" — but
that tool **bundles its own entry** (its own header says "IN ISOLATION"), so it never executes
`src/main.ts`, which is the exact `B26` lesson this round keeps re-learning. Meanwhile
`tools/lib/harness.cjs:637` `assertFreshBoot(page, { saveScenario })` has a fully-written branch for the
save case (`:653` — requires `peek().ignored === false` and reports `persistence armed; prompt ownership
with SavePrompt`) **and no caller ever passes `true`**: the only call site is `:619` with
`saveScenario: false`. So the shipped resume path — the one `main.ts:80` `SavePrompt.init({ save, nosave })`
builds — had no end-to-end coverage until this lane probed it manually (audit §9: prompt attaches +11-29 ms
after boot dismissal, `lastRestore.seams.quests === 'forceStatus'`, quest hydrates to `active`, zero console
errors, no `seam-missing`).

**Ask (playtest-harness lane):** promote `/tmp/opencode/gameplay-data/save_seam_roundtrip2.cjs` into the
catalog — accept a quest, wait for a real write, reload, dismiss the boot card (the step that is easy to miss
and made my first probe report a false negative), click `#save-resume`, assert hydration — and call
`assertFreshBoot(…, { saveScenario: true })` on that scenario so the isolation precondition stops being
dead code. Two lines of plumbing, because the branch is already written.

## J. The H-10b round: what the measurement produced (gameplay-data, 2026-12-06)

Three entries. One is a finding about the game's economy that is *not* mine to fix, one is a copy
contradiction in another lane's fence, one is a seam my own instrument needed. Plus the harness claim for
the `P1 spacing` row the audio lane handed me.

### GAME-RECOVERY · a Level-1 player who only fights is arithmetically doomed, and the bridge is found by pressing `Q` with an empty bag

Measured, with the instruments in this branch (`tools/qa/recovery_probe.cjs`, `tools/qa/l2_v2.cjs`):

- Nine kills buy Level 2. Median damage taken per kill on the shipped build is **28** (max 46) against
  **100 HP**, so the grind's bill is **≈250 damage**.
- The entire supply of health for that bill is: **100** (pool) + **72** (two bandages at 39, H-10's refill
  rule) + about **10-25** of out-of-combat regen per kill *if* the player ever stands still long enough.
  Regen is **3.2 HP per sim second** and needs the 6-second post-combat hold to expire (`Combat.ts:808`,
  `Combat.ts:191`) — and during a grind it never expires: `inCombatAtStart` was true on **39/39** pulls,
  median gap between pulls **0.9 sim seconds**, because the flag is refreshed by the player's own swings.
  **≈172 available against ≈250 needed.**
- The economy that closes the gap already exists and works. With the driver told to use it — loot the
  copper, walk to Danil, buy `tough_hunk_of_bread` (25c), eat from the Provisions tray, retreat when broke —
  the *harshest* pacing arm (teleport between fights, zero travel) finished the whole grind: **9 kills, 0
  deaths, low-water HP 41, no bandage charge used, two hunks of bread bought**. One eat returns **25 HP**
  (20 instant + a 15-second Well-Fed trickle) for **1.6 kills' worth of copper**.

**What I am NOT asking for.** Not a stat nerf, not more bandages, and not my own chase-speed idea (I
measured it: wolves at 4.45/4.35 m/s, under the player's 5.2 walk, changed nothing in the death rate —
3/4 with it, 3/4 without — and numbers are combat-feel's fence anyway, so the edit is dropped).

**Ask (quests / content-copy lane):** one discoverability beat *before* the wolves, using systems that
already exist. Candidates, cheapest first: (a) Goldwell's or Danil's dialogue names the bread and the eat
key while the player still has 100 HP, instead of the game only saying it after the bag is empty
(`src/ui/Trade.ts`'s refusal line: *"You have no provisions. Brother Danil sells bread by the hunk."*);
(b) the *Barely Dull* practice beat at the post teaches `Q`; (c) a `hp < 30%` whisper from Danil. Any of
these is a copy/quest change, none is a mechanics change, and the measurement of the effect is already in
this branch's `L2_PLAY_LOOP` arm — flip that behaviour off and the arm shows exactly how much the beat is
worth. **This lane will re-run the gate on whatever lands.**

### HOOK-COPY · Danil advertises the recovery economy as free, and then charges 25 copper for it

`src/data/npcs.ts:134` — Brother Danil's gossip line offers his food as **"free for the taking"**.
`src/content/vendorTrainer.ts:189` prices `tough_hunk_of_bread` at **25 copper** and the ship's whole
Level-1 economy runs on 8-18 copper per wolf. A player dying of the spiral above is being pointed at the
one mechanic that saves them *with the wrong price attached*, and the wrong direction: the line teaches
"take food from the crates", and the crate path is `food_store` rows, not bread. Reproducing it is one
interaction with the vendor that the recovery probe already performs. **Ask (content-copy lane):** pick
one truth and make the other match it. Either the gossip is "a hunk is 25 copper, and I will not haggle
with a bleeding boy", or the bread is actually free at Level 1 — and if the second, the arithmetic in
GAME-RECOVERY changes and I will re-measure it.

### HOOK-TARGET · an additive way to acquire a named mob without standing in melee

`Tab` is camera-cone gated *and* short-ranged: the campaign driver has to teleport to about **2.5 m** from
the wolf before a tap acquires it (`tools/qa/l2_v2.cjs` `pull()`), and `tools/qa/retreat_probe.cjs` could
not acquire a wolf at 16 m even with the wolf dead-centre on screen (`enemyScreenPos` → `x 639, y 271,
inFront: true`). That forces every "can a player break off?" experiment to begin *inside* the fight it is
trying to escape, which biases exactly the question H-10b asks. **Ask (UI/combat seam owner):** either
`__WOW_DEBUG__.target(id)` (acquire the way `frame(id)` already aims at it, going through the same
`setTarget` the shipped handler uses), or a `tabRange` number on the snapshot so a driver knows before it
teleports. Additive, debug-only, no gameplay path touched. My workaround for this round is documented in
the probe's header rather than hidden.

### H-P1ROW · harness claim — the row was wrong twice, and the audio lane's red was telling the truth

The audio lane's control (`SMOKE_QUIETBOX.json`, same commit, `AudioRoot` mounted vs not, three Daytona
boxes) red exactly one row, `P1 spacing`, in the arm with *no* audio. Ruled **not** audio, and the two
hypotheses they offered were half-right each; full write-up in audit §11o. The short version: respawn does
**not** re-cluster (`Enemy.respawn()` walks a mob back to its validated `home`, measured across kill waves
by `tools/qa/respawn_cluster.cjs`), placement does **not** vary boot-to-boot (`tools/qa/
placement_variance.cjs`, 8 boots, identical gaps), but **my placement guard exempted any pack from being
separated from anyone** and ignored the roam budget — `doWander` picks `Math.random() * def.radius`
(`Enemy.ts:386-394`), so Garrick's radius-6 companion and a radius-3 vineyard thug with 12.4 m between
their homes could stand **3.4 m** apart, inside the 11.2 m chain threshold. The closeness was real; only
its timing moved with frame cadence, which is what an audio arm changes.

`Enemy.clearanceFrom` now requires, per pair, `max(aggroA, aggroB) + ATTACK_RANGE + radiusA + radiusB + 2`,
and exempts only a neighbour that shares the incoming mob's own `packId`; the spiral scales with the
requirement instead of stopping at a hardcoded 16 m. Sight-aggro `defias_thug` nearest-home gaps went
**[12.4, 12.4, 13.81, …] → [19.18, 19.18, 19.34, 19.47, …]**, `spawnSeparated 2 → 4`, `spawnCrowded 0 → 0`,
`spawnNudged 3 → 3`. The row itself now gates on `mobs[].homeX/homeZ` (new additive fields) *and* on live
positions only between mobs nobody has aggroed, printing `aggroedAtSample` so an exclusion is auditable.
**Claim:** green 6/6 on this branch (`smoke_mine_r1-6.txt`), worst live unengaged gap 17.7 m against an
11.2 m threshold. **Residual, not mine to keep quiet:** the loot-click family (`clicking a corpse opens the
loot window` and its two dependents) reds intermittently on this host at load 24-140 — 3 of those 6 runs,
on a `a418de3` control build too — which is §11k's stimulus-shape family, not spawn placement.
