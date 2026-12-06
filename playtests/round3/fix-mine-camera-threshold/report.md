# fix-mine-camera-threshold — Echo Ridge walk-in camera bury (2026-12-06)

DEFECT (QA R3 item 2, handed from fix-loot-quests-mine): crossing the Echo Ridge mine mouth,
the follow camera sat ~3.9 m behind the hero OUTSIDE the portal while the hero was already in
the drift — the frame filled with porch timber for ~2 s at every walk-in (their after_03 of the
9a08cdd run). Mine.ts untouched — camera lane's own geometry (`camStops`/`interior*`/spring arm).

Built artifact served and asserted from the returned HTML before any measurement:
`curl -s http://127.0.0.1:4331/ | grep -o 'assets/index-[^"]*\.js'` → `assets/index-DN0o6p-N.js`
(= `dist/assets/index-DN0o6p-N.js`). Control arm for the gate suite: pure `origin/main`
(cdd61aa) build `index-CRf4frnX.js`.

## Fix (all in camera-side files; World.ts + PlayerAvatar.ts)
1. **Interior-adaptive arm** — `World.interiorArmLimit` marches the spring arm along its own
   direction and returns the air the kind-2 room actually has (exits the portal, or breaches the
   mine ceiling via `mineCeilAt`), minus a 0.5 m skin, never under 2.2 m. The player-side arm is
   `min(kind-arm, limit)` — the fixed 3.9 m that parked the eye on the apron is gone; indoors the
   overhead +0.35 target lift drops to +0.08 (every cm of it is arm lost to the ceiling).
2. **Air-ceiling clamp** — `World.interiorAirCeil` + a never-raise clamp: the eye can only live
   under the ceiling of the interior it is in (the mine roof is the rock shell, not a camStop).
   Kind-2 additionally caps the eye at hero-y+1.75 (a 1.8 m-high eye under a 2.2 m ceiling looks
   down its own floor and drops the hero off the frame bottom).
3. **Doorway convergence** — when camera and player are in different room KINDS or the eye is
   >1 arm-length from where the arm wants to be, the position spring damps 3× faster AND the
   look-at snaps to the hero's eye instead of lerping at its slow half-second rate. The lag was
   the second half of the defect: the aim kept pointing at ground the camera had just left.

## Same-pose evidence (identical teleport+aim both arms)
| pose | BEFORE cam | AFTER cam |
|---|---|---|
| T1 mouth (hero z−96.6) | cz **−78.7** — 17.9 m away on open apron, NOT in room | cz −94.4, cy 4.2, **in room** |
| T2 in-1 (z−97.6) | cz −93.7 outside portal — frame ~60 % porch timber | cz −94.4, cy 3.9, **in room**, hero centred |
| T3 in-2 (z−99) | cy 4.2 (eye 2.4 m above floor) | cy 3.6 head-height |
| T4 in-4 (z−100.5) | cy 3.8 | cy 3.2 |
| T5 deep (z−104) | cy 3.0 | cy 2.3 |

Frames: `before_T*.jpg` / `after_T*.jpg`, pairs in `pairs_T_poses.jpg`
(rows: T1 before/after, T2, T4). The T2 before-frame is the ticket's defect.

## Walk-in video (real W-key crossing, road→porch→drift→kobolds)
`mine_walkin_BEFORE.mp4` (948 KB, ~22 s) — at the crossing the drift of lintel/ore-band sweeps
the frame and the hero is half-buried behind porch timber for ~1.5–2 s
(`sheet_before_crossing.jpg`, video t≈3.1–3.6 s + `frames_before/f0034–f0040`).
`mine_walkin_AFTER.mp4` (724 KB) — hero centred and readable in EVERY sampled frame from apron
through portal into the chamber approach (`sheet_after_crossing.jpg`, video t≈1.0–4.0 s;
t=2.5 s is the exact money-pose the defect destroyed). Loose buried-predicate telemetry:
before 1320/990 ms → after 660 ms of samples, and the max behind-lag fell 6.19 m → 4.15 m
(the residual "beyond-door" samples are the legitimate porch doorway shot, visible clean in the
video). Drivers: `drive_mine.cjs`, raw per-330 ms samples in `*_mine_telemetry.json`,
frame sequences in `frames_before/` + `frames_after/`.

## Gates
- `npx tsc --noEmit` green; `npm run build` green → `index-DN0o6p-N.js`.
- `node tools/gameplay_smoke.cjs http://127.0.0.1:4331/` on the shipped bundle:
  **89/89 ADMISSIBLE · 0 console errors ×3** (host load 44–59); one cold run red-set = the six
  loot/E rows, one = only GAME-KEY1/B14 — both red sets are subsets of the keystroke-delivery
  rows the fleet letter (msg_f675072d2162, `docs/GAMEPLAY_AUDIT.md` §11k) documents as
  host-load flakes, and the pure-main control arm ran 89/89 on the same suite/host.
- Driver runs: console errors 0 on every arm.

## Notes for other lanes (not touched here)
- The mine mouth leaks SKY between the timber bays (visible upper-left in after-frames) —
  that is fix-mine-lane's unmerged `c027c07 overlap the drift's bay walls` work, not camera.
- The laborer chamber interior is dark (art/perf lane's known interior lighting item).
