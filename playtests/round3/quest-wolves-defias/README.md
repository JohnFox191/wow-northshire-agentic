# Round 3 · lane `lore-quests-npcs` · task `task_8593a636ea2a`

**Wolf line** (Eagan Peltskinner → *Wolves Across the Border*) and **Defias line**
(*Brotherhood of Thieves* → *Bounty on Garrick Padfoot*) made into content you can actually
play through, plus the live evidence that both chains run ACCEPT → COUNT → TURN-IN.

Content that landed: `src/content/wolvesDefias.ts` (8 additive `SpawnDef` rows, no schema change,
no new quest, no edit to any shared table). Everything here is the proof.

## Files

| File | What it is |
| --- | --- |
| `placement_math.cjs` | Pure-arithmetic proof of the content claims. Loads `src/data/spawns.ts` **and** this chain through `src/content/registry.ts` with esbuild (the same TS→JS transform vite uses), reproduces `Enemy.spawnMob`'s home formula, and prints the boot-time loot pools, road/gate clearances, Garrick-camp spacing and the Level-5 fight window. `node playtests/round3/quest-wolves-defias/placement_math.cjs` → exit 0, last line `OK`. |
| `drive.cjs` | The playtest driver: boots the built game in Chromium (CDP, `playwright-core`), plays with **real input** (world clicks, `Tab`, `1`-`5` ability keys, `E` to loot, dialogue rows and reward rows clicked, `Release Spirit` when killed) and writes JPEG screenshots + `telemetry.json`. Mode comes from `CHAIN`. |
| `drive_wolves.cjs` / `drive_defias.cjs` | Mode stubs (see *Environment note* below) — they set the env and `require` `drive.cjs`. |
| `probe/` | The calibration probe: what Garrick + his one linked thug actually does to a Level 5 (used to size the gang). |
| `wolves/`, `defias/` | The chain-evidence runs: screenshots + `telemetry.json` (+ `playtest.mp4`, < 10 MB, `libx264 -crf 28 -pix_fmt yuv420p`). |

## Reproduce

```bash
npx tsc --noEmit                     # 0
node playtests/round3/quest-wolves-defias/placement_math.cjs   # … OK, exit 0
set -a && . /root/.daytona_env && set +a
python3 tools/daytona/run_playtest.py --name wow-l3d-wolves-wol \
  --src "$PWD" --scenario script \
  --script playtests/round3/quest-wolves-defias/drive_wolves.cjs \
  --artifacts 'artifacts/**' --out /tmp/opencode/l3d-wolves/wol
python3 tools/daytona/run_playtest.py --name wow-l3d-wolves-def \
  --src "$PWD" --scenario script \
  --script playtests/round3/quest-wolves-defias/drive_defias.cjs \
  --artifacts 'artifacts/**' --out /tmp/opencode/l3d-wolves/def
```

Video is recorded **inside** the Daytona sandbox (its Chromium is real GPU-less WebGL2 at a
playable frame rate; local SwiftShader cannot hold a frame rate worth recording) and downloaded
with the other artifacts.

### Environment note (shared-infra finding, not fixed here — `tools/` is not this lane)

`tools/daytona/run_playtest.py` **parses** `--scenario-env KEY=VAL` but its `scenario()` step
execs `node /app/scenario.cjs <url> /app/artifacts` with no environment, so nothing can be
passed that way. Proved 2026-12-06: two runs launched with `--scenario-env CHAIN=…` both came
back as `drive.cjs`'s default mode. The mode therefore travels *inside the uploaded file*
(`drive_wolves.cjs` / `drive_defias.cjs`). The proper fix is one line in `scenario()`:
`env={**os.environ, **{k: v for k, v in a.scenario_env}}`.

## What the two chains actually are in this build

The driver learned this the hard way (the first two runs accepted nothing):

* **Wolf line** = `eagan_peltskinner` (canon id 5261, `requires: ['a_threat_within']`, objective
  `interact:eagan`, turn-in **at Eagan**) → *then* `wolves_across_the_border` (id 33) becomes
  `available` at Eagan. `data/quests.ts:93` carries `requires: ['eagan_peltskinner']`, so
  talking to Eagan without taking 5261 from Willem yields a dialogue with **no rows** — the
  marker system and the row system agree, both are driven by `QuestSystem.dialogueFor`.
* **Defias line** = `a_threat_within` (id 783, objective `interact:mcbride`) →
  `brotherhood_of_thieves` (id 18, `requiresLevel 4` ⇒ takeable at 3) → `bounty_garrick_padfoot`
  (id 6, `requiresLevel 5` ⇒ takeable at 4). `QuestSystem.turnIn` refuses a quest whose
  objective has not counted, so the gate must be *walked*, not `gm`'d.

Canon checks behind the content (`wowpedia.fandom.com`, MediaWiki API, 2026-12-06):
`Wolves_Across_the_Border` (id 33, L2, levelreq 1, previous *Eagan Peltskinner*, 8× Tough Wolf
Meat from "the timber wolves and young wolves wandering the Northshire countryside"),
`Young_Wolf` (pairs "linked … no matter the distance between them" → `packId`),
`Garrick_Padfoot` ("accompanied by a single Defias Thug", "had gathered a gang"),
`Defias_Thug` ("overran the Northshire Vineyards"), `Brotherhood_of_Thieves` (id 18, levelreq 1),
`Bounty_on_Garrick_Padfoot` (id 6, levelreq 2).

## Results

### Wolf line — `wolves/` (sandbox `wow-l3d-wolves-w3`, build `aa24382`, whose spawn rows are
### byte-identical to this HEAD: `git diff aa24382 HEAD -- src/content/wolvesDefias.ts` shows comments only)

`ok: true`, 0 console errors, served-bundle sha256 == `/app/dist/assets`, live census
**12 wolves / 8 Defias Thugs / Garrick pack 2** (all three content gates true), 6 screenshots.

| Step | Proof |
| --- | --- |
| gate walked | Willem's rows `[{offer: A Threat Within}]` → Accept; `E` on McBride; Complete → `a_threat_within: done` |
| handshake | Willem row `offer: Eagan Peltskinner` → Accept → `active`; the real `E` on Eagan counts `interact:eagan`; his `turnin` row → Complete → `eagan_peltskinner: done` (chat log in the shots) |
| the `!` | `wolves_02_eagan_offer_marker.jpg` — yellow `!` above *Eagan Peltskinner*'s nameplate, wolves visible roaming the western field behind him |
| offer | panel body is the wiki text verbatim ("…the timber wolves and young wolves wandering the Northshire countryside"), objective row `Tough Wolf Meat`, Accept clicked → `wolves_across_the_border: active` |
| count | tracker `Tough Wolf Meat: 0/8` → `2/8` (`wolves_05_tracker_2of8.jpg`) → `4/8` from **4 real kills with corpses looted through `E` + the loot tiles** |
| top-up | last 4 meat via `gm.addBag` (= `LootSystem.grant`, the same public call a loot tile makes) because the exec budget ran out — recorded in `debug_assist` |
| turn-in | `wolves_06_turnin_choice.jpg`: *Wolves Across the Border — Ready for turn-in*, `170 XP` + reputation, **both reward rows** (Soft Fur-Lined Shoes / Wolfskin Bracers), row clicked → Complete → `done`, shoes in the bag, +55 copper |

Shared-UI defect this evidence caught (owner: the dialogue/`src/ui.css` lane, not this one): the
reward-choice labels are not width-constrained and run into each other at 1280×720 — the shot
reads `Soft Fur-Line[Wolfskin Bracers]oes`.

### Defias line — `bounty/` (sandbox `wow-l3d-wolves-g5`, HEAD build)

`ok: true`, 0 console errors, provenance match, census gates all true, 4 screenshots.

| Step | Proof |
| --- | --- |
| gate | Willem `offer: A Threat Within` → Accept → the real `E` on McBride (that *is* the objective) → his `Complete` → `a_threat_within: done` |
| brotherhood | Willem's row `offer: Brotherhood of Thieves` (his offer text is the shipped canon line) → Accept → `active`; turn-in panel `360 XP` + **five Militia reward rows**, `Militia Dagger` clicked → `done` |
| bounty | row `offer: Bounty on Garrick Padfoot` → Accept → `active`; objective `Garrick's Head` in the tracker |
| the camp | `defias_04_garrick_gang.jpg` — *5 Garrick Padfoot* and *4 Defias Thug* nameplates legible at 1280×720 outside the door, barn + vineyard behind; the live census at the pose lists Garrick, his linked thug and this lane's two pickets at 18.5 m / 18.6 m |
| the fight, in pieces | `door_pair: target_dead` 11.5 s (188 → 71 hp, i.e. Garrick + his one linked thug for 310 hp of pool at Level 5 — survivable, as `placement_math.cjs` predicts), then `picket_lane: target_dead` 8.8 s and `picket_east: target_dead` 8 s, each fought from a pose ≥ 12 m from the others |
| the head | looted off Garrick's actual corpse through `E` + the loot tile: `head_loot[0].taken = ["1 Silver, 30 Copper", "Garrick's Head", "Red Burlap Bandana"]`, `head_by: real_loot_from_garrick_corpse`, **no `gm.addBag` anywhere in the run** |
| turn-in | `defias_06_bounty_choice.jpg` — *Ready for turn-in*, `340 XP` + reputation, three reward rows (`Tapered Pants` clicked) → Complete → `bounty_garrick_padfoot: done`, head + dagger + 9 bandanas + 1 s 30 c in the bag, level 5 |

`bandanas/` (`wow-l3d-wolves-b6`) carries the *count* half of that line: real thug kills, real
bandana loots, the tracker at `Red Burlap Bandana: n/8`, and the video.

### Why the driver has a self-imposed deadline

`tools/daytona/run_playtest.py` kills the scenario exec at **240 s**, and a killed driver writes
nothing. Two full-chain runs (190 s and 218 s budgets) died that way with zero artifacts.
`HARD_S` (default 175, 150 with video) makes the driver finish inside it, and the Defias line is
split into `PHASE=brotherhood` (the video run) and `PHASE=bounty` (the camp run) so each half
fits. Every `waitFrames`/`simWait` is capped in *game* seconds, and under SwiftShader the game
clock is the slow one — that is what makes a 140 s plan take 200 s of wall.

## Shared-data findings this lane did **not** change

1. `src/data/quests.ts` gates the Defias line at `requiresLevel` 4 / 5 (takeable 3 / 4) where
   Classic asks for levelreq 1 / 2 (`Brotherhood_of_Thieves`, `Bounty_on_Garrick_Padfoot`) — the
   chain is roughly two levels stricter than canon, and a Level-2 player who has just cleared the
   wolves cannot pick up the bandana hunt. (`Eagan_Peltskinner_(quest)` and
   `Wolves_Across_the_Border` are level 2 / levelreq 1 and the build matches them exactly.)
2. The wiki's *Progress* gossip lines are missing, so the middle of both chains is silent while
   the objective is unfinished: Willem should say `Have you gathered those bandanas for me yet?`
   (*Brotherhood of Thieves*) and `Did you find Garrick's Shack? Are we finally free of that
   villain?` (*Bounty on Garrick Padfoot*). Eagan's *Completion* line is also not the shipped
   text — canon is `That's true. I'm looking for someone to hunt me some wolves! Are you that
   person?` for the 5261 turn-in. All three live in `src/data/quests.ts` / `src/data/npcs.ts`.
3. What *does* match canon and is worth keeping: both Defias quests are handed in to Deputy
   Willem outside the Abbey (`Bring 8 Red Burlap Bandanas to Deputy Willem outside the Northshire
   Abbey`, `Kill Garrick Padfoot and bring his head to Deputy Willem`), and 5261's objective is
   exactly `Speak with Eagan Peltskinner`.
4. `src/data/spawns.ts:63` splits the canon wolf pairs unevenly (`wolfA` is timber+young, but
   `wolfC`/`wolfD` are singletons of mixed kind). Every pair added by this lane is one timber +
   one young, as the wiki describes it.
5. `src/world/Vineyard.ts` builds the Battered Chest the wiki places beside Garrick's shack but
   nothing gives it an interact handler, so the "sometimes found at the side of his shack"
   loot beat is scenery (loot lane's to pick up).
