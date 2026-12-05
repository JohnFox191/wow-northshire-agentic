# Scenario Author B — quests / NPC dialogue / save-load / loot

Four self-contained Daytona scenario drivers in `tools/daytona/scenarios/`, all
`node <script>.cjs <URL> <OUT_DIR>` → one JSON line + `telemetry.json`, exit 0/1,
SwiftShader chromium args, real mouse/keyboard first and every `__WOW_DEBUG__`
shortcut recorded in the JSON's `debug_assist` array.

| script | local smoke run | PASS gate | what the evidence shows |
|---|---|---|---|
| `quest_accept_willem.cjs` | exit 0, 34 s | `interact.npc willem` **and** dialogue visible **and** (`quest.accepted` **or** tracker names McBride) → all four true | `willem_dialogue.jpg` = Deputy Willem's window with the verbatim "A Threat Within" offer/objectives/40 XP and the Accept/Decline stones, opened by a **real world click** at 640,284 on his model; `quest_accepted.jpg` + `trackerText` "A Threat Within · Speak with Marshal McBride" |
| `quest_turnin_chain.cjs` | exit 0, 29 s | `quest.turnedIn` seen **and** second quest accepted → both true | `turned_in_events:[{quest:a_threat_within,xp:40,money:0}]`, xp 0→40, then `kobold_camp_cleanup` accepted (event + tracker "Kobold Vermin slain: 0/8"). `mcbride_turnin.jpg` = "?" row "Ready for turn-in" + Complete stone; `kobold_quest_accepted.jpg` = tracker + the full chat chain ("A Threat Within accepted → Speak with Marshal McBride completed → ready for turn-in → You receive 40 XP → completed → New quests available! → Kobold Camp Cleanup accepted") |
| `save_load_roundtrip.cjs` | exit 1 (**honest gate result**) | reload clean **and** (state restored **or** a save blob existed) → reload was clean, neither half held | `save_mechanism:"none_found"`, `state_restored:false`, `checks:{reload_completed:true, console_errors_during_reload:0, save_blob_existed:false}`; delta: quests `a_threat_within:active → available`, xp 245→0, position 101.3 m back to the spawn point, `after_reload.jpg` shows "No quests." + XP 0/400 + 0 copper |
| `interact_loot_corpse.cjs` | exit 0 (validated on the committed version, see caveat) | `money.gained` **or** `loot.acquired` + purse moved → true | `loot_window_opened_by:"key_E"`, `tile_clicks:[{label:"5 copper", how:"locator_click", money_events_after:1}]`, `money_before_copper:0 → 5`, checks all green incl. `zero_console_errors`; `corpse_loot.jpg`, `loot_window.jpg`, `bag_after.jpg` |

## The save/load finding (the only red, and it is a real defect)

`save_load_roundtrip.cjs` **probes** persistence before it tests it, and this
build has none:

* `__WOW_DEBUG__` exposes only `aimAt, audio, enemyScreenPos, gm, mobs, npcs,
  npcScreenPos, player, quests, screenPos, state, teleport` — no save/load/
  serialize function; `window.__game` likewise has no save-shaped method
  (`game_save_fns: []`).
* The registered system list is `world, player, npcs, enemies, combat, loot,
  floaters, quests, hud, minimap, nameplates, questlog, dialogue, chat, bigmap,
  levelupfx, bootcard, audio` — no Save system (`src/main.ts` lists Save only as
  a *future* 3b-extra).
* `localStorage`, `sessionStorage`, `document.cookie` and `indexedDB` are all
  empty before and after reload; no bus event name contains "save"; an
  8 s wait gave a timer-driven autosave a chance to fire and nothing appeared.

So a page reload wipes quests, XP, level, purse, bag and position. The reload
itself is clean (0 console/page errors, phase returns to `play`), which means
the round trip is *testable the moment a Save system ships*: this same script
turns green without edits, because it discovers the save function, the storage
blob or the restored state instead of assuming them.

## Debug assistance actually used (all recorded per run)

`aimAt` to face Willem before walking (walking then really happens — 14 m of
`player.moved` events at `WALK_SECONDS=12`), `teleport` when the walk could not
close the last metres inside the budget, `teleport`+`aimAt` to stand at McBride
and beside a corpse, `gm.accept`/`gm.turnIn` **only** as the last-resort fallback
after a stone-button click failed (in these runs the real clicks worked, so the
fallbacks never fired), and `gm.killAll` to finish a kill after real combat
(9-13 dmg swings + Heroic Strike + Rend at ~2 fps with `dt` clamped at 0.1 s, so
combat plays ~5× slow — 55 damage landed on a 65 hp Kobold Vermin in 25 s and it
then fled at 22 % hp, Classic-correct).

## Harness fix found by smoke testing

The follow-camera lerps into place over its first frames. A screenshot taken
right after the parchment card is dismissed caught it **under the terrain**
(grass billboards seen from below) — a harness artefact that reads like a
rendering defect in the visual record. `CAMERA_SETTLE` (default 1800 ms) is now
applied inside every `shot()` helper; `after_reload.jpg` is a clean Northshire
Abbey frame after the change.

## Two things for the fleet owner

1. `tools/daytona/matrix/round1_full.yaml` wires `quest_accept_willem`,
   `quest_turnin_chain` and `save_load_roundtrip` but has **no entry for
   `interact_loot_corpse`** — add one (`scenario_timeout: 420` is enough; it
   measured 43 s locally, longer under Daytona contention).
2. Filename collision: my `interact_loot_corpse.cjs` was overwritten at 18:14:56
   by the combat/video worker's own implementation, and commit `a6be9b6`
   committed theirs (mine was never committed). I did **not** clobber it back:
   I validated the committed file against this task's contract instead — it is
   self-contained (node builtins only), honours `<URL> <OUT_DIR>`, prints one
   JSON line, exits 0, gates on `money.gained`/`loot.acquired` and writes
   `corpse_loot.jpg`. Its design is a superset of mine (Tab-target, Digit1
   auto-attack, Bandage at low hp, plus `loot_window.jpg`/`bag_after.jpg`), so
   keeping it is the right call; my independent implementation is redundant.

Local smoke-test artifacts (screenshots + telemetry for all four runs) are under
`/tmp/opencode/qa_sc/`.
