# scenario_smoke_sa_a — local smoke evidence for the three L3 combat scenarios

Scenario author **SA-A** (task `task_65f56bc89126`). These seven frames and three
telemetry files are the product of running the three new Daytona scenarios against
a **real local build** of this tree, so the scripts are known-good before a cloud
fleet burns sandboxes on them:

```
npx vite build && npx vite preview --host 127.0.0.1 --port 4299
node tools/daytona/scenarios/combat_wolves.cjs      http://127.0.0.1:4299/ out/
node tools/daytona/scenarios/kobold_candle_flee.cjs http://127.0.0.1:4299/ out/
node tools/daytona/scenarios/defias_vineyard.cjs    http://127.0.0.1:4199/ out/
```

Build under test: `__northshire.version = 0.1.0-ci1`, `Runtime.ts` snapshot version
`0.1.0-gameplay-3b`, bundle `dist/assets/index-BAmV_jjb.js`. Host: B300 VM, headless
Chromium 156 + SwiftShader at 1280×720 (shared CPU — the sandbox gets 4 dedicated
vCPUs, so treat these fps numbers as a floor, not a prediction).

## Results (all three exit 0, `ok:true`, zero page errors, zero console errors)

| scenario | target found | engage window | player swings | hits (amounts) | kill/hp-drop | bus lore lines | combat_fps (sampled) | wall |
|---|---|---|---|---|---|---|---|---|
| `combat_wolves` | `young_wolf_21` @ (33.7,-38) | 20.2 s | 5 (median 2797 ms) | 5 — 9,10,9,13,13 | `mob.died` 1, hp 52→0, +40 xp, 1 aggro | — | 8.1 fps / 20.1 s | 31.6 s |
| `kobold_candle_flee` | `kobold_vermin_6` @ (-14.6,-74.4) (camp A) | 14.3 s | 4 (median 2852 ms) | 4 — 11,9,16,20 (+3 Heroic casts) | flee at ≤22 % hp | **"You no take candle!"** ×2 (bus + chat) · **"Yiieeeee! Me run!"** ×2 (bus + chat) | 8.3 fps / 14.3 s | 25.2 s |
| `defias_vineyard` | `defias_thug_24` @ (77.1,56.6), 4.7 m from the vineyard landmark | 15.3 s | 4 (median 3469 ms) | 4 — 11,9,12,12 | 110→83 hp | 3 hostile aggro shouts, Defias Brotherhood line in chat | 5.4 fps / 15.3 s | 26.4 s |

`bus_rows` was stripped from the committed telemetry (it is the full per-event log —
the Daytona artifact download keeps it); every other field is verbatim.

## Frames

* `combat_wolves_start/mid/kill.jpg` — mid shows the target frame **Young Wolf 39/52**,
  two enemy nameplates and 40 damage floaters live on screen; kill shows XP at 40/400
  after the kill and the hover tooltip ("Level 1 Beast · Defensive").
* `kobold_camp.jpg` — camp A tents + Kobold nameplate before the pull;
  `kobold_flee.jpg` — target frame 9/65, chat log reading
  `Kobold Vermin: You no take candle!` **and** `Kobold Vermin: Yiieeeee! Me run!`.
* `defias_vineyard_start/mid.jpg` — trellis rows, the aggro shout in chat, and a
  `Garrick's Shack` zone label when the pull drifted east.

## Things these runs proved about the BUILD (not the harness) — feed to the reviewer

1. **The melee loop is real**: Tab-target → auto-attack → `combat.swing`/`combat.hit`
   → `mob.died` → `xp.gained` all fire, and the kill landed (52→0 hp, +40 xp).
   `Digit1` **toggles** auto-attack and it ships `autoAttack = true`, so pressing '1'
   blindly turns combat *off* — the harness presses it only when the state says off.
2. **Both kobold voice lines work**, from the bus (`mob.aggro`, `mob.flee`) *and* the
   chat log, and the break happens below the 22 % HP rule (observed 2–17 %).
3. **The Defias are hostile as specified** — dropping on `LANDMARKS.vineyard` (78,52)
   aggro'd 3 thugs at once (12 m sight), so "teleport onto the camp" is itself a pull.
4. **Follow-camera framing after a teleport**: `aimAt()` only sets yaw, so at kobold
   camp A the projected target landed at screen y≈750–950 of 720 — the pre-combat
   frame came back as *pure sky*. The harness now RMB-orbits (the game's own orbit
   control) until the mob is framed and reports `framing.{initial,final,framed}`.
   Worth a fix inside the game: a teleport should re-seat camera pitch too.
5. **Nameplates overlap at melee range** (`kobold_camp.jpg`: a Kobold Worker's plate
   sits on top of the targeted Vermin's; in the vineyard the trellis cards occlude the
   thug's plate). Candidate visual defect for the next art pass.
6. **Quality governor reacts to combat load**: `full → low/minimal` mid-fight
   (`Auto-quality: minimal (render scale 65%)` in chat, `state_after.quality`
   `{grass:false, lowFx:true}`), so a combat fps number is a *degraded-tier* number.
7. `combat.swing`/`combat.hit` payloads carry live `MobHandle`/`THREE.Vector3` refs —
   anything JSON-serialising the bus must sanitize (the harness does, page-side).
