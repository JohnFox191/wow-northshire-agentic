# Oracle Honesty Audit — Daytona QA scenario suite + fleet harness

**Auditor:** L4 Oracle Honesty Auditor · **Date:** 2026-12-05 · **Branch context:** `qa/daytona-fleet-round1`
**Scope:** `tools/daytona/scenarios/*.cjs` (17 files), `tools/daytona/matrix/round1_full.yaml` (+ `round1.yaml`, `fps_probe_360p.json`), and the two harness layers that turn a scenario's JSON into a PASS/FAIL verdict: `tools/daytona/run_playtest.py`, `tools/daytona/fleet.py`.
**Method:** read every `ok = …` expression and every early-return / fallback / last-resort path, then asked of each: *what world state makes this return `ok:true` with no evidence of the thing the scenario is named after?*

> **Definition used.** `can_pass_vacuously = yes` ⟺ there is a reachable run in which the scenario's headline question is **not answered, or answered "no"**, yet `ok === true` and the process exits 0.
> A scenario that reports a negative finding is fine; a scenario that reports a negative finding **and prints PASS** is the defect this audit is about.

> **Citation stability.** Other agents were rewriting this directory *while the audit ran* (`hud_suite.cjs` changed twice, `quest_turnin_chain.cjs` three times, `video_quest_dialogue.cjs` and `dialogue_content.cjs` flickered in and out mid-write). Every line number below is pinned to the frozen bytes in `/tmp/opencode/qa-daytona/audit-snapshot/` (md5s in §5) and is machine-checked by `/tmp/opencode/qa-daytona/verify_citations.py` — **115 citations, 0 drift**. Run that script to re-anchor after a merge.

---

## 1. HEADLINE FINDINGS

### H1 — CRITICAL: a matrix row naming a scenario that does not exist silently runs `boot_check.cjs` and reports PASS under the missing scenario's name

`tools/daytona/fleet.py:177-180`

```python
elif scenario and scenario != "boot" and (HERE / "scenarios" / f"{scenario}.cjs").is_file():
    script_path = HERE / "scenarios" / f"{scenario}.cjs"
else:
    script_path = HERE / "scenarios" / "boot_check.cjs"     # <-- SILENT SUBSTITUTION
```

There is **no warning, no log line, no `error` field**. `results.json` then carries
`{"scenario": "video_quest_dialogue", "ok": true, …}` for a run that took one boot screenshot
and measured pixel spread. `summary.setdefault("scenario", sc["scenario"])` (`fleet.py:441`)
overwrites the name with the *requested* one, so even the telemetry cannot reveal the swap —
`"script"` (`fleet.py:442`) is the only surviving trace.

**This was observed live, not in theory.** At the moment the substitution was first tested,
`defias_vineyard.cjs`, `save_load_roundtrip.cjs`, `video_spawn_vista.cjs`,
`video_combat_kobold.cjs` and `video_quest_dialogue.cjs` did not exist: **five of sixteen
`round1_full.yaml` rows (49, 67, 92, 98, 104) would have gone green on a boot screenshot.**
All sixteen rows resolve to real files at last check — which is exactly the problem: the
defect is structural, and it re-arms on every rename, revert, half-written file, or typo in a
matrix. `run_playtest.py:423-426` gets this right (`[FATAL] scenario script not found` →
exit 2); only the fleet path is broken. `round1.yaml:58-62` shows the discipline the fallback
discards: `combat_drive` was deliberately **commented out** because "a scripted combat run
needs the ability/GCD contract to be settled first, or the harness encodes a moving target".

**Fix (one line):** `else: raise ValueError(f"unknown scenario '{scenario}'")`. The caller
already converts a `normalize()` error into `{"ok": False, "error": "scenario: …"}` and exit 2
(`fleet.py:522-525`). Never substitute.

### H2 — HIGH: the verdict layer defaults to PASS when there is no verdict

`tools/daytona/run_playtest.py:370-371`

```python
ok = err is None and bool(self.artifacts) and (
    self.boot_json is None or self.boot_json.get("ok", True))
```

Three independent fail-opens in one expression:

1. `self.boot_json is None → ok=True`. "We could not parse any result" is a PASS.
2. `.get("ok", True)` → a JSON summary that parses but carries **no `ok` key** is a PASS,
   *including the `{"raw": …}` placeholder* built at `run_playtest.py:294` / `fleet.py:344`.
   This is literally `ok:true` with no evidence.
3. `bool(self.artifacts)` is satisfied by **any single file** under `/app/artifacts`, even a
   zero-byte one: `download()` (`run_playtest.py:304-329`) appends whatever `find` returns and
   only logs+skips failures. Nothing requires an image, a non-trivial size, or the scenario's
   own declared `artifacts_hint`.

Aggravating: the single pipeline **never captures the exit code** — `run_playtest.py:281-282`
runs the scenario `check=False` with no `echo $?`. A scenario exiting 1 is invisible; only the
stdout JSON stands between a broken build and a green run. (The fleet path *does* capture it —
`fleet.py:290`, forcing `ok=False` at `:346-348` — so this hazard is specific to
`run_playtest.py`, i.e. every ad-hoc single-scenario run.)

**Fix:** `ok = err is None and boot_json is not None and boot_json.get("ok") is True and
any(Path(a).suffix in {".jpg",".png"} and Path(a).stat().st_size > 5000 for a in artifacts)`,
plus mirror the fleet's `echo $? > /app/scenario.exit`.

### H3 — HIGH: two scenarios print `ok:true` next to their own FAILED gate

`fps_bench.cjs:256` vs `:259`, and `perf_tiers.cjs:268` vs `:272`:

```js
// fps_bench.cjs:256 / :259
ok: noErrors && anyFrames && walkedOk && done.length === plan.length,
merge_gate: { threshold_fps: GATE, worst_sample_fps: worst, pass: worst >= GATE },   // NOT in ok
```

`anyFrames` is only `frames > 10` (`fps_bench.cjs:248`) over a **20 s** window — i.e. **>0.5 fps**
counts as "real frames". The `>= 10 fps` merge gate sits in a sibling field nobody gates on.

This already inverted a verdict on the record. `tools/daytona/FLEET_ROUND1_RESULTS.md`: §1
heading "**the SwiftShader merge gate FAILS**", `worst_sample_fps = 2.1` vs threshold 10 (5×
short, reproduced ±0.1 across two runs) — and §3's ops table for that *same* run:
"**3/3 ok, exit 0**". Anyone reading `results.json` or the fleet exit code — CI, an
orchestrator, the next worker — inherits a PASS for a documented FAIL.

`perf_tiers.cjs` has the same split and a worse one: `param_effects[*].param_recognized`
(`:257`) is the *only* answer to "do `?perf=1` / `?quality=low` change anything?", and
`governor_stepped_during_run` (`:276`) is the dead-governor defect from results §2d — both
report-only, so `ok:true` is compatible with "the knobs do nothing, the governor never fires,
and the gate fails".

**Fix:** fold the verdict into the oracle (`ok: … && merge_gate.pass`), or rename the field
(`measured_ok`) and have `fleet.py` refuse to count a scenario whose own `gates` contain a
`false`. Do not leave both a green `ok` and a red `pass` in one document.

---

## 2. PER-SCENARIO AUDIT TABLE

| scenario | PASS oracle (exact expression + line) | can_pass_vacuously | severity | recommended fix |
|---|---|---|---|---|
| `boot_check.cjs` | `errors.length === 0 && rendered`; `rendered = (spread>=0.25 \|\| std>=2) && 0.02<=mean<=0.98` (`:105`, `:71`) | **yes** | **LOW-MED** | Gate on the surface it already scrapes: `ready && hasCanvas && (debug \|\| strict)`. `ready` / `debug` / `hasCanvas` / `phase` are computed (`:74-99`) and then discarded by `:105`. Drop the `spread>=0.25 \|\| std>=2` **OR** — one black and one white pixel satisfy it. Fail-closed note worth keeping: missing ImageMagick is pushed into `errors` (`:67`), so the pixel gate cannot be silently waived here. |
| `walk_check.cjs` | `errors.length===0 && moved!=null && moved>0.5 && frames>10 && (endSpread==null \|\| endSpread>=0.25)` (`:145-146`) | **yes** | **HIGH** | The visual term is **fail-OPEN**: `endSpread == null` (no ImageMagick, or `pixelStats`' catch returning `null` at `:52`) **skips** the pixel gate instead of failing it, so `ok` then rests solely on `moved>0.5` from the debug surface and a black canvas walks to a PASS. Change to `endSpread != null && endSpread >= 0.25` and push an `errors` entry when `pickIm()` returns null (as `boot_check:67` does). Movement itself is honest: `STATE_PROBE` returns `null` / `{probe_error}` without `__WOW_DEBUG__` (`:55-70`), so `moved` is `null` → fail. |
| `fps_bench.cjs` | `noErrors && every(frames>10) && walkedOk && done.length===plan.length` (`:256`, `:247-249`) | **yes** | **HIGH** | (a) H3 — `merge_gate.pass` (`:259`) is outside `ok`; raise `anyFrames` from "frames exist" to an fps floor. (b) **Empty-plan vacuity**: `FPS_IDLE=0 FPS_WALK=0` (`:65-66`) makes `plan` `[]`, so `done.every(…)` over `[]` is `true`, `!DO_WALK \|\| …` (`:249`) short-circuits true, `0===0` true → **`ok:true` with zero samples**. Add `plan.length > 0 && done.length > 0`. (c) The screenshot at `:167` is never measured — no rendered-pixel gate at all. Walk proof itself is genuinely gated (`PLAYER_PROBE:91` → `walk_unverified:197` → `:249`). |
| `hud_suite.cjs` | `minimapOk && xpOk && zoneOk && noErrors` (`:369`; `:340`, `:342`, `:343`, `:365`) | **yes** | **MEDIUM** | `zoneOk` is `!!(base.zone_label && length>0)` (`:343`) — and `index.html:23` ships **`<div id="zone-label">Elwynn forest</div>` as static markup**, so this gate is satisfied with zero game JS running and cannot distinguish the runtime zone from the hardcoded default. Require `zone_label_visible` (`:262`, computed, unused in `ok`) plus a value that differs from the shipped markup / matches a known zone list. Also gate `xpMatchesState` (`:344`, the HUD-vs-`state()` cross-check — computed, unused; silently "unverifiable" when the debug surface is gone, `:291 present: !!d`) and `game_canvas` blank-ness (`:284`, computed, unused → a black 3D world passes). `boot()` (`:175-189`) polls 30 s for `phase==='play'` and **returns it without gating**. Genuine: `minimapOk` needs `blank === false` — real drawn pixels, with `blank=null` on read-back failure failing closed (`:155-156`) — and `#xp-bar` is empty in markup (`index.html:27`), so `xpOk` needs live HUD code. Newest revision also downgrades invisible `#target-frame` / `#quest-tracker` from warning to note (`EMPTY_AT_SPAWN:69`), harmless since `warnings` is not in `ok`. |
| `combat_wolves.cjs` | `player_swing_ge_1 && hit_amount_gt0_ge_1 && kill_or_hp_drop && zero_page_errors && evidence_frames` (`:479-480`; no-wolf path hard-fails `:354-362`) | **no** | **LOW** | Best oracle in the suite: real `combat.swing` / `combat.hit{amount>0}` bus rows, three evidence jpgs asserted on disk (`:474-475`), hard-fail when no wolf is found. Two gaps: (i) `errors.page` is gated (`:473`) but **`errors.console`, collected at `:69`, never is** — a build screaming `console.error` from new combat VFX passes, and this is the only scenario family that drops the console gate its siblings enforce (`boot_check:105`, `hud_suite:365`, `fps_bench:247`); (ii) `combat_fps_sampled` (`:477`) and `mid_shows_floater` (`:476`) are computed and left out of `ok`, and combat fps is precisely why the scenario was requested (`round1.yaml:68-72`). Fix both into `ok`. |
| `kobold_candle_flee.cjs` | `swing_ge_1 && hit_ge_1 && candle_line_seen && flee_line_seen && zero_page_errors && evidence_frames` (`:511-512`; no-kobold path hard-fails `:398-400`) | **no** | **LOW** | Strict and honest: both lore lines must match live (`/no take candle/i:305`, `/yiieeeee\|me run/i:306`) with their source recorded, and a post-timeout frame is explicitly labelled "not a kill/flee frame" (`:478`) rather than counted as one. Same console-error omission (`:508` gates `errors.page` only). Add `errors.console.length === 0`. |
| `defias_vineyard.cjs` | `defias_targeted && hit_or_swing && zero_page_errors && evidence_frames` (`:483`; no-Defias path hard-fails `:372-381`) | **no** | **LOW-MED** | Fails closed on missing evidence; jpgs asserted (`:479-480`). But its **thesis is ungated**: `hostile_aggro_observed` (`:477`, `mob.aggro ≥ 1`) — the whole reason it exists ("the HOSTILE half of the bestiary", aggro from a 12 m radius without a first hit; header `:3-7`) — is outside `ok`, and the harness auto-targets/auto-attacks before the window, so any aggro it does record may be its own first hit rather than the proximity pull. `hit_or_swing` (`:476`) accepts *any* `combat.hit` with `amount>0` from any source (`allHits:469`) — including the thug hitting the player — while `hitRows`, hits on the engaged mob (`:468`), is the strongest signal and is unused by `ok`. Console errors collected (`:63`), never gated (`:478`). Fix: `ok: … && hostile_aggro_observed && hitRows.length>=1 && errors.console.length===0`. |
| `quest_accept_willem.cjs` | `interacted && dialogueWasVisible && (accepted \|\| trackerHasQuest)` (`:416`) | **yes** | **MEDIUM-HIGH** | Not a timeout pass — it needs positive bus events — but it **cannot tell the UI apart from a debug call**. `:336` falls back to `__WOW_DEBUG__.gm.interactNpc()` and `:380` to `__WOW_DEBUG__.gm.accept(QUEST_ID)` when the real click / `E` did not work; those emit genuine `interact.npc` / `quest.accepted` events, so `ok:true` while *no quest UI worked*. `interact_method` (`:435`), `accept_how` (`:437`) and `debug_assist` (`:438`) record the bypass and nothing gates on it. `trackerHasQuest` (`:406`) is a `/McBride/i \| /Threat Within/i` text test ORed with the stronger `accepted` event. `errors` report-only (`:451`); the two declared jpgs (`:364`, `:390`) are not asserted on disk, unlike combat's `:474`. Fix: require `accept_how` to start with `mouse_click` for `ok:true` (or split `ok_ui` / `ok_logic`), gate `errors`, assert the artifacts exist and are non-trivial. |
| `quest_turnin_chain.cjs` | `q1Done && (q2Event \|\| q2Tracker) && turnedIn.length > 0` (`:399`) | **yes** | **MEDIUM-HIGH** | Same shape, same hole. It needs a real `quest.turnedIn` event (`:389`/`:394`), but the `clickStone` helper silently downgrades to the debug surface when the button fails (`:273-291`, fallback at `:283-288` records `how='debug_gm.turnIn'` / `'debug_gm.accept'`), and the `else` branches call `gm('turnIn', Q1)` / `gm('accept', Q2)` outright when the panel never rendered (`:357`, `:372`); Q1 is accepted by an unconditional `gm('accept', Q1)` (`:323`). So `ok:true` certifies **QuestSystem** while the turn-in UI is untested or broken. `debug_assist` (`:422`) and `drive_log` record it, ungated. `q2Tracker` is a loose `/kobold/i` substring on tracker text (`:393`) ORed with `q2Event`. `errors` report-only (`:429`); screenshots not asserted. Fix as above, and prefer the event over the text match. |
| `save_load_roundtrip.cjs` | `!reloadError && (stateRestored \|\| blobExisted)` (`:375`) | **yes** | **HIGH** | `blobExisted` (`:356-359`) is `local.bytes>0 \|\| session.bytes>0 \|\| any idb db \|\| debugSave.size` — and `bag()` sums **every key in the store with no save-shape filter** (`:158-170`, `bytes += k.length + v.length` at `:165`). One unrelated localStorage entry (the audio opt-in behind the boot gate is the obvious candidate) makes it true, so this returns **`ok:true` the moment the page reloads cleanly — while the script's own `finding` string says the opposite**: `:370` "the reloaded game did not restore the mutated state — round-trip is incomplete", `:371` "**No persistence layer exists in this build**". `state_restored:false` sits directly beside `ok:true`. `console_errors_during_reload` is computed (`:382`) and not gated; `errors` report-only (`:415`); screenshots not asserted. Fix: `ok: !reloadError && stateRestored && (errors.length - errorsBeforeReload) === 0`; filter the blob probe to save-shaped keys (`looks(k):141`) whose value parses as game state; emit an explicit non-green `verdict:'no_persistence'`. |
| `levelup_fx.cjs` | `(levelupEvents.length > 0 \|\| fxSeen \|\| levelRose) && grant.method_used != null` (`:204`) | **yes** | **CRITICAL** | **Self-fulfilling oracle.** When no xp-grant path exists the harness emits the very event it then asserts: `:135-142` runs `g.bus.emit('levelup', {level: level+1})` (`:139`) and sets `method_used = '__game.bus.emit("levelup")'`; the listener the harness itself installed at `:100` on the same bus records that synthetic emit, so **both** conjuncts of `ok` are satisfied by the test's own fabrication while xp/level never move. The script knows: `method_kind:'fx_only'` (`:140`), `honest_xp_path:false` (`:213`), `fx_only_fallback:true` (`:214`), and the `note` at `:227-229` literally says "read gates.honest first" — none of which is in `ok`. `errors` (`:225`) is also report-only. Fix: `ok: grant.honest && levelRose && errors.length === 0`; treat `fx_only` as an explicitly non-green outcome. |
| `lighting_daynight.cjs` | `allPresent && measured && gameErrors.length === 0` (`:332`) | **yes** | **MEDIUM** | Three fail-opens. (i) `requiredShots` is **conditional on `control`** (`:325`): when no time control exists — the documented state of this build (`time_control.available:false`, `:336`) — the "day/night" scenario requires only `lighting_default.jpg`, so it **passes without ever demonstrating a day/night difference**; `night_minus_default_sky_mean` (`:341`) is reported, never thresholded. Absence of the control *removes* evidence requirements. (ii) The error gate uses `gameErrors = errors.slice(0, errorsBeforeFx)` (`:324`, snapshot at `:283`), so errors the game throws while its lights/fog/sky are being changed are excluded by construction (`:345`) — exactly where a lighting regression surfaces. (iii) `measured` (`:327`) only needs `sky_mean != null`, so an all-black sky passes; add `def.sky.sky_max > 0.05`. Minor: `allPresent` (`:326`) tests that a `samples` key exists, not the `.exists` flag `frame()` computed (`:227`). Fix: keep the capture-pass but publish `cycle_verified:false` as a distinct non-green state so the fleet cannot print "lighting PASS" as evidence of a day-night cycle, and gate the full `errors` array outside the synthetic phase. |
| `perf_tiers.cjs` | `allFrames && noErrors` (`:268`; `allFrames = done.length===plan.length && every(idle.frames>10 && walk.frames>10)`, `:241`) | **yes** | **HIGH** | Fails closed on a crashed tier (`:240-241`) — good. But the scenario's question is outside its oracle: `param_effects[*].param_recognized` (`:257`), `merge_gate.pass` (`:272`) and `governor_stepped_during_run` (`:276`) are report-only (H3). Unlike `fps_bench.cjs:249`, it does **not** gate `walk_unverified` (`:196`, `:287`), so every walk sample can be an idle sample wearing a walk label. Screenshots (`:169`, `:176`) not asserted. Fix: `ok: allFrames && noErrors && !done.some(r=>r.walk_unverified) && every param_recognized`, and decide once whether the merge gate belongs here (it is the H3 clone). |
| `video_quest_dialogue.cjs` | `!!(enc.ok && sheet.ok && cap.frames >= 8 && dialogueOpened && questActive)` (`:443`; `dialogueOpened:359`, `questActive:408`) | **no** | **MEDIUM** | The right model for a video scenario: the container terms (`enc.ok`, montage, ≥8 frames) are joined by **content** terms — the dialogue panel must actually have opened and the quest must be `active`/`completable` afterwards. Residual: console errors report-only (`:463`); the stills run `pixelStats` and the result is unused; no frame-to-frame motion check. |
| `video_combat_kobold.cjs` | `!!(enc.ok && cap.frames >= 8 && actionHappened)` (`:443`; `actionHappened = floaterPeak>0 \|\| damageIncreased \|\| killsMade>0`, `:437`) | **no** (content-wise) | **MEDIUM** | Also content-gated. Residual: a single stray floater satisfies `floaterPeak > 0`; `damageIncreased` is an OR with no threshold; console errors report-only (`:467`); the contact-sheet term present in the sibling scenarios is dropped here; no frame-difference check. Bus tap observes rather than fabricates. Fix: gate `console_error_count === 0`, require ≥1 `combat.hit` with `amount>0` inside the capture window, add the motion check. |
| `interact_loot_corpse.cjs` | `(moneyEv>0 \|\| lootEv>0) && (purseMoved \|\| bagMoved \|\| lootEv>0)` (`:390`; `purseMoved:386`) | **no** | **LOW-MED** | Not referenced by any matrix (extra file in the directory). Evidence-based and honest about mechanism: the bus tap **wraps** `bus.emit` and forwards to `orig` (`:93-96`) instead of synthesising events — the opposite of `levelup_fx.cjs:139`. Weaknesses: `bagMoved` is any length *change*, so the second conjunct can be satisfied by unrelated bag churn; `errors` report-only; declared screenshots not asserted. Add `errors.length === 0` and require the purse delta to match the `money.gained` payload. |
| `video_spawn_vista.cjs` | `!!(enc.ok && sheet.ok && cap.frames >= 8)` (`:430`) | **yes** | **MEDIUM-HIGH** | The weakest oracle left in the suite: the hero artifact is certified by **container existence**. `enc.ok` = "ffmpeg produced an mp4 under the size cap"; `sheet.ok` = "montage wrote a file"; `cap.frames >= 8` = "eight JPEGs hit disk". Eight screencast frames of a **black or frozen canvas** encode to a perfectly valid mp4, so a broken render scores PASS. `pixelStats` is already defined (`:79`) and already run on every still (`:309`, stored at `:438`) yet no gate reads it; console errors are reported (`:444`) and never gated. Fails closed correctly on missing ffmpeg and on a fatal throw. **Fix (copy the sibling):** add a gameplay/content term as in `video_combat_kobold.cjs:437/443`, gate the `pixelStats` spread, add a frame-to-frame difference check across ≥3 spaced frames, and gate `console_error_count === 0`. |
| `round1_hook_example.cjs` | `errors.length === 0` (`:64`) | **yes** | **MEDIUM** (LOW while it stays out of a matrix) | A documented stub (`:1-3`) whose oracle is "the page loaded without console errors": no gameplay, no pixel check, `dbg` scraped then discarded (`:58-61`, may be `{present:false}`). If any matrix ever names it, it is a guaranteed false green. It also writes `round1_summary.json` (`:65`) **instead of** `telemetry.json`, so the fleet's telemetry fallback (`fleet.py:335-342`) cannot recover it. Fix: exit non-zero until the TODO at `:43-54` is implemented, and write `telemetry.json`. |

**Coverage of `round1_full.yaml`:** all 16 entries resolve to a real scenario file at last
check (H1 is latent, not currently firing — see §1). Two files exist in `scenarios/` that no
matrix runs: `round1_hook_example.cjs` (stub) and `interact_loot_corpse.cjs`; a third,
`dialogue_content.cjs`, flickered in and out mid-audit. **A scenario in no matrix is a scenario
that will not be run** — either wire it in or say so in the matrix header.

---

## 3. THE FOUR FLAGS IN THE BRIEF, ANSWERED

### 3a. "missing debug surface causes ok:true"

| scenario | behaviour without `__WOW_DEBUG__` | verdict |
|---|---|---|
| `hud_suite.cjs` | `boot()` polls for `phase==='play'` for 30 s and **never gates on it** (`:175-189`); `debug.present` is reported (`:291`, `:384`) but not in `ok` (`:369`). `xpMatchesState` (`:344`) silently degrades to "unverifiable" and still prints PASS. Survives only because the minimap pixel gate (`:340`) needs something to have drawn. | fail-open, partially mitigated |
| `lighting_daynight.cjs` | Same ungated boot (`:205-221`), and via `:325` a missing control **deletes the day/night comparison from `requiredShots`, and therefore from `ok`**. Worst form of the flag: absence of the surface removes evidence requirements. | fail-open |
| `combat_wolves.cjs` / `kobold_candle_flee.cjs` / `defias_vineyard.cjs` | The shared `waitForPlay` helper has the classic fail-open default — `if (!d \|\| !d.state) return true; // no surface → nothing to wait on` (`combat_wolves.cjs:105`, `kobold_candle_flee.cjs:103`, parent copy `tools/qa/scenario_lib.cjs:114`). Survived only because mob search is guarded by `ready.debug` (`combat_wolves.cjs:340`) and the no-mob branch hard-fails (`:354-362`; kobold `:398-400`; defias `:372-381`). | fail-open helper, fail-closed callers |
| `fps_bench.cjs` / `perf_tiers.cjs` | Degrade but stay honest: frames come from the patched rAF, and `fps_bench` fails `walkedOk` when `PLAYER_PROBE` returns null (`:91-98`, `:197`, `:249`). `perf_tiers` does **not** have that protection (`:287` ungated). | ok / weak |
| `levelup_fx.cjs` | Fully absent → `g.bus.emit` throws → `method_used` stays null → fail. **Partially** present (no xp path but a bus) → the CRITICAL hole above. | fails closed only in the total case |
| `boot_check.cjs` | Reports `debug:false` and passes anyway (`:105` ignores `:74-99`). | fail-open |

**Helper fix:** `waitForPlay` must return `play:false` with `reason:'no debug surface'`, not "nothing to wait on".

### 3b. "no screenshot required"

- **Asserted inside `ok`:** `combat_wolves.cjs:474-475`, `kobold_candle_flee.cjs:509`, `defias_vineyard.cjs:479-480` — the only three that check their frames exist.
- **Taken, never gated:** `fps_bench.cjs:167` · `perf_tiers.cjs:169,176` · `hud_suite.cjs:256,388` · `lighting_daynight.cjs:249` (`allPresent:326` tests dict presence, not `exists:227`) · `quest_accept_willem.cjs:364,390` · `quest_turnin_chain.cjs` (`shots.push` only) · `levelup_fx.cjs:177,181,193,232` · `save_load_roundtrip.cjs:324,341` · `interact_loot_corpse.cjs` (declared `artifacts_hint` only).
- **Pixels measured and then discarded:** `video_spawn_vista.cjs:309` → stored at `:438`, no gate; ditto `video_quest_dialogue.cjs:285`, `video_combat_kobold.cjs`.
- **Gated but skippable:** `walk_check.cjs:146` (`endSpread == null ||`).
- **None at all:** `round1_hook_example.cjs:56,64`.

### 3c. "errors array not checked"

- **Fully gated:** `boot_check.cjs:105` · `walk_check.cjs:145` · `hud_suite.cjs:365,369` · `fps_bench.cjs:247,256` · `perf_tiers.cjs:242,268`.
- **Collected and dropped from the oracle:** `combat_wolves.cjs` (`:69` → `:473` gates `errors.page` only) · `kobold_candle_flee.cjs:508` · `defias_vineyard.cjs:478` · `quest_accept_willem.cjs:451` (report-only) · `quest_turnin_chain.cjs:429` · `levelup_fx.cjs:225` · `save_load_roundtrip.cjs:415` (`console_errors_during_reload:382` ungated) · `interact_loot_corpse.cjs` · `video_spawn_vista.cjs:444` · `video_quest_dialogue.cjs:463` · `video_combat_kobold.cjs:467`. **Eleven scenarios let console errors through** — including every one where new VFX, dialogue DOM, or a reload would produce them.
- **Deliberately truncated:** `lighting_daynight.cjs:324` slices to the pre-QA-injection prefix, so post-injection game crashes cannot fail `ok` (`:332`).

### 3d. "combat/quest 'pass' based only on timeout completion"

- **Not true of the combat/quest scenarios, and that is worth saying plainly.** `combat_wolves:479`, `kobold:511`, `defias:483`, `quest_accept:416`, `quest_turnin:399` each require positive, live, harness-unfabricated evidence and each has an explicit hard-fail branch. The fleet also converts its own scenario-phase timeout into a **failure**: `fleet.py:318-320` raises `SCENARIO_TIMEOUT`, which `run_one` catches into `{"ok": False, …}` (`:438-440`).
- The closest true instance is the **video** family, which passes on *capture completion*: `video_spawn_vista.cjs:430` is "an mp4 exists, a montage exists, ≥8 JPEGs were written" with no content term. `video_quest_dialogue.cjs:443` and `video_combat_kobold.cjs:443` are the model to copy.
- Two sharper versions of the concern sit one step sideways: (1) **H1** — a row can pass without running its named scenario at all; (2) the **GM-last-resort** pattern (`quest_accept:336,380`; `quest_turnin:283-288,323,357,372`) and the **synthetic emit** (`levelup_fx:139`) mean a PASS can certify the *system* while the *player-facing path* was bypassed or broken. `combat_wolves` / `kobold` / `defias` / `interact_loot_corpse` are clean here — they only *observe* the bus, and `interact_loot_corpse:93-96` wraps `emit` instead of firing it.

---

## 4. PRIORITISED FIX LIST

1. **`fleet.py:177-180`** — stop substituting `boot_check.cjs` for unknown scenarios; raise. *(H1; it fired on five rows within the last hour.)*
2. **`levelup_fx.cjs:204`** — `ok: grant.honest && levelRose && errors.length === 0`. *(the one true self-fulfilling oracle in the suite.)*
3. **`run_playtest.py:370-371`** — no default-True: require `boot_json` non-null with `ok is True`; require ≥1 non-trivial image artifact; capture the exit code the way `fleet.py:290` does. *(H2.)*
4. **`fps_bench.cjs:256` / `perf_tiers.cjs:268`** — fold `merge_gate.pass` (plus `param_recognized`, `!walk_unverified`) into `ok`, or rename it and let `fleet.py` refuse a scenario whose own gates contain `false`. *(H3; already produced "3/3 ok, exit 0" against "merge gate FAILS".)*
5. **`save_load_roundtrip.cjs:375`** — `ok: !reloadError && stateRestored && reload_errors === 0`; filter the storage probe to save-shaped keys; emit `verdict:'no_persistence'` as a non-green state so `ok` can never contradict `finding`.
6. **`walk_check.cjs:146`** — `endSpread != null && endSpread >= 0.25`, and push an error when `pickIm()` is null. *(a visual scenario that waives its visual gate when ImageMagick is absent.)*
7. **`video_spawn_vista.cjs:430`** — add a content term (as `video_combat_kobold.cjs:437/443`), gate the already-computed `pixelStats` spread, add a frame-difference check and `console_error_count === 0`.
8. **`fps_bench.cjs:247-249`** — add `plan.length > 0 && done.length > 0` (empty-plan vacuity).
9. **`quest_accept_willem.cjs:416` / `quest_turnin_chain.cjs:399`** — split `ok_ui` from `ok_logic`: PASS requires the click path (`accept_how` / `how` not `debug_gm.*`); otherwise report `verdict:'debug_assisted_only'`. Gate `errors`; assert the declared jpgs; prefer the accepted-event over the `/kobold/i` tracker text.
10. **`hud_suite.cjs:343`** — the zone-label gate is satisfied by static markup (`index.html:23`); require visibility + a runtime-updated value, and gate `xpMatchesState` (`:344`) and `game_canvas` non-blank (`:284`).
11. **`combat_wolves.cjs:473` / `kobold_candle_flee.cjs:508` / `defias_vineyard.cjs:478`** — add `errors.console.length === 0`; pull `combat_fps_sampled` (`combat_wolves:477`) and `hostile_aggro_observed` + `hitRows` (`defias:477,468`) into `ok`.
12. **`lighting_daynight.cjs:325,332`** — never shrink `requiredShots` when the control is missing; publish `cycle_verified:false` as non-green; gate the full `errors` array outside the synthetic phase; require `sky_max > 0.05`.
13. **`waitForPlay`** (`combat_wolves.cjs:105`, `kobold_candle_flee.cjs:103`, `tools/qa/scenario_lib.cjs:114`) — a missing debug surface must be `play:false`, not "nothing to wait on".
14. **`round1_hook_example.cjs:64,65`** — exit non-zero until implemented; write `telemetry.json`.
15. **Matrix hygiene** — every file in `scenarios/` should be in a matrix or explicitly marked WIP; after fix #1 an unresolvable row fails loudly instead of passing quietly.

**Bottom line.** The gameplay scenarios written this round (`combat_wolves`, `kobold_candle_flee`, `defias_vineyard`, `video_quest_dialogue`, `interact_loot_corpse`) are the honest end of the suite — live bus observation, asserted evidence frames, hard-fail branches on missing evidence. The failures cluster in exactly three places: the **harness layers that decide what "ok" means** (H1, H2), the scenarios that **report a negative finding beside a green `ok`** (`fps_bench`, `perf_tiers`, `save_load_roundtrip`, `lighting_daynight`, `video_spawn_vista`), and the **one oracle that grades its own fabricated event** (`levelup_fx`). Fixes 1–5 remove every green light that currently means nothing.

---

## 5. REPRODUCTION / CITATION PINS

```
$ python3 /tmp/opencode/qa-daytona/verify_citations.py --dir /tmp/opencode/qa-daytona/audit-snapshot
115 citations checked against /tmp/opencode/qa-daytona/audit-snapshot
0 drifted
```

Snapshot md5s (the exact bytes every line number above refers to):

```
4d079fb6b984529bdd8848d37cfde9ea  boot_check.cjs
82296223ab4f47b78acd87658c6fb875  combat_wolves.cjs
9dd3a98baf6f90252bd6d33cda870e17  defias_vineyard.cjs
0a0758a5e1424b4c7e91bd4c769315af  fps_bench.cjs
8da120fb3114247f9838da251375044b  hud_suite.cjs
f0457692dbe7f798c324f0b173c2fed5  interact_loot_corpse.cjs
7a44af8169cb276b2ce4bde1723fe462  kobold_candle_flee.cjs
a69ea4dbfeadd7a0e8db0eb26a367815  levelup_fx.cjs
947c3129fa673b1590eb50a0ab6b1a6e  lighting_daynight.cjs
11693134deaec3a0e606dce6781fcfe5  perf_tiers.cjs
fa0f726b6290675884680cd42fa2d369  quest_accept_willem.cjs
2e7990b8a30135efb90196b4dd6d2695  quest_turnin_chain.cjs
8c5896969b0861e901b4bd74c76bd0f6  round1_hook_example.cjs
ae06a4449bfa9d82a5cea8d985adce1a  save_load_roundtrip.cjs
3d4e6acab44c3528313aa8d057843dbc  video_combat_kobold.cjs
ed4a4ee42fbe1c67961a286609c200d5  video_quest_dialogue.cjs
9051dc2c117335c08c5cca46d613f63c  video_spawn_vista.cjs
134665df845d5d44cb1fcfb58fa2f26d  walk_check.cjs
```

Harness files audited: `tools/daytona/fleet.py`, `tools/daytona/run_playtest.py` (both carry
uncommitted local edits from other workers — `git status` shows `M` — so re-check §1/§2 after
any merge), `tools/daytona/matrix/round1_full.yaml` (md5 `cec0f91638c18f7729bb16f64a6b8490`).

---

## 6. HARNESS DEFECTS — CONFIRMED, WITH EXACT LINES AND MINIMAL PATCHES

All line numbers are `HEAD` in this worktree (`git diff HEAD` reproduces them). Each defect
was confirmed by reading the code path end-to-end, not by inference from a result file.

### D1 — `fleet.py:177-180` unknown scenario name silently becomes `boot_check.cjs` **CONFIRMED**

```python
177        elif scenario and scenario != "boot" and (HERE / "scenarios" / f"{scenario}.cjs").is_file():
178            script_path = HERE / "scenarios" / f"{scenario}.cjs"
179        else:
180            script_path = HERE / "scenarios" / "boot_check.cjs"
```

Reachable from a typo or a missing file. Proof it fired for real: at ~18:09-18:16 the rows
`defias_vineyard` (matrix `:49`), `save_load_roundtrip` (`:67`), `video_spawn_vista` (`:92`),
`video_combat_kobold` (`:98`) and `video_quest_dialogue` (`:104`) all fell to line 180 — five
rows that would have reported PASS having only run the boot pixel check. The row name survives
(`fleet.py:441`), so `results.json` is indistinguishable from a real pass except via `"script"`.

**Minimal patch** (`tools/daytona/fleet.py`, replace lines 177-180):

```python
        elif scenario and scenario != "boot" and (HERE / "scenarios" / f"{scenario}.cjs").is_file():
            script_path = HERE / "scenarios" / f"{scenario}.cjs"
        elif scenario == "boot" or scenario == "boot_check":
            script_path = HERE / "scenarios" / "boot_check.cjs"
        else:
            raise ValueError(
                f"unknown scenario '{scenario}': no {HERE / 'scenarios' / (scenario + '.cjs')} "
                f"and no 'script:' override in matrix entry '{name}'")
```

`normalize()` already propagates to `{"ok": False, "error": "scenario: …"}` + exit 2
(`fleet.py:522-525`), so no other change is needed.

### D2 — `run_playtest.py:370-371` PASS when no JSON was parsed **CONFIRMED**

```python
370        ok = err is None and bool(self.artifacts) and (
371            self.boot_json is None or self.boot_json.get("ok", True))
```

Two fail-opens on one line, both reachable:
* `boot_json is None` → PASS. In this file `boot_json` can be `None` at this point when
  `scenario()` never ran (a preceding phase raised → `err` set, so that combination is caught)
  — but see the next bullet, which is reachable with `err is None`.
* `.get("ok", True)` → PASS. `scenario()` sets `self.boot_json = {"raw": out[-500:]}` at
  `run_playtest.py:294` and again at `:298` whenever stdout had no `{…}` line **and**
  `telemetry.json` was absent. A scenario that exits 0, writes one artifact, and prints a
  non-JSON or `ok`-less summary is therefore GREEN with no verdict at all. This is the literal
  form of "returns ok:true when no evidence".
* `bool(self.artifacts)` requires only **one** file of any size/type (`download()`,
  `run_playtest.py:304-329`, appends whatever `find` returns; per-file failures are only
  logged at `:329`).

**Minimal patch** (`tools/daytona/run_playtest.py`, replace lines 370-371):

```python
        ev = [a for a in self.artifacts
              if Path(a).suffix.lower() in (".jpg", ".jpeg", ".png")
              and Path(a).is_file() and Path(a).stat().st_size > 5000]
        ok = (err is None and isinstance(self.boot_json, dict)
              and self.boot_json.get("ok") is True and bool(ev))
```

(`Path` is already imported at module scope; if a scenario legitimately has no image
artifact, it must set `"artifacts_ok": true` in its summary and the predicate should be
extended explicitly rather than defaulted to true.)

### D3 — `boot_check.cjs:105` pixel-spread gate does not verify `ready` / canvas / debug **CONFIRMED**

```js
105      ok: errors.length === 0 && rendered,
```

The check already scrapes everything needed at `:74-99` — `ready` (`!!window.__game`),
`debug` (`!!window.__WOW_DEBUG__`), `hasCanvas` (`!!document.querySelector('canvas#game')`),
`phase`, `version`, `npcs`, `mobs` — and `ok` reads none of it. `rendered` (`:71`) is a
grayscale-spread test on the composited frame, which any error-free page with contrast
satisfies; `errors.length === 0` only proves nothing called `console.error`.

**Minimal patch** (`tools/daytona/scenarios/boot_check.cjs`, replace line 105):

```js
    ok: errors.length === 0 && rendered && inspect.ready === true &&
        inspect.hasCanvas === true && inspect.debug === true &&
        (inspect.phase === null || inspect.phase === 'play'),
```

Keep `rendered` as-is; it is a good gate. (The missing-ImageMagick branch at `:67` already
pushes into `errors`, so this cannot be waived by an absent tool.)

### D4 — `fleet.py` timeout → FAILED, never PASSED **NOT A DEFECT (checked, cleared)**

```python
318            if exit_code is None:
319                self.run("pkill -f 'node /app/scenario.cjs' || true", ...)
320                raise RuntimeError(f"scenario exceeded its {int(to)}s cap (SCENARIO_TIMEOUT)")
```

The raise unwinds to `run_one`'s `except` (`fleet.py:438-440`), which returns
`{"ok": False, …}`; the aggregate (`fleet.py:584-586`) then counts it as a failure. The
scenario's own incremental `telemetry.json` is still downloaded for the numbers, but the
verdict is red. No patch needed — noted here so nobody "fixes" it.

### D5 — ADDITIONAL: no exit-code capture in the single pipeline (`run_playtest.py:281-282`) **CONFIRMED**

```python
281            out = self.run(f"node /app/scenario.cjs {url} /app/artifacts",
282                           cwd="/app", step_timeout=240, check=False)
```

`check=False` plus no `echo $?` anywhere in `run_playtest.py` means a scenario exiting 1 is
invisible; the entire verdict rests on the stdout JSON. (The fleet got this right —
`fleet.py:290` writes `echo $? > /app/scenario.exit` and `:346-348` forces `ok=False` on
nonzero. The two runners therefore disagree about what a nonzero exit means.)

**Minimal patch:** mirror the fleet —

```python
            self.run("rm -f /app/scenario.exit", cwd="/app", check=False)
            out = self.run(f"node /app/scenario.cjs {url} /app/artifacts; "
                           f"echo $? > /app/scenario.exit",
                           cwd="/app", step_timeout=240, check=False)
            code = self.run("cat /app/scenario.exit", check=False).strip().splitlines()[-1:]
            try:
                self._exit_code = int(code[0])
            except (IndexError, ValueError):
                self._exit_code = -1
            if self._exit_code != 0 and isinstance(self.boot_json, dict):
                self.boot_json["ok"] = False          # same rule as fleet.py:346-348
            self.boot_json.setdefault("exit_code", self._exit_code)
```

### D6 — ADDITIONAL: a matrix row with no `scenario:` key silently runs boot (`fleet.py:169`) **CONFIRMED**

```python
169        scenario = entry.get("scenario", "boot")
```

Same silent-substitution family as D1: omit the key (or mistype it as `scenarios:`) and the
row runs `boot_check.cjs` while reporting its own name. **Patch:** replace line 169 with

```python
    scenario = entry.get("scenario")
    if not scenario:
        raise ValueError(f"matrix entry '{name}' has no 'scenario:' key")
```

### D7 — ADDITIONAL: the summary line is reverse-scanned out of a 6 KB tail (`fleet.py:322-334`, `:343-344`) **CONFIRMED (latent)**

```python
322            log_out = self.run("tail -c 6000 /app/scenario.log", step_timeout=30, check=False)
326            for ln in log_out.strip().splitlines()[::-1]:
328                if ln.startswith("{") and ln.endswith("}"):
```

Two consequences: (a) scenarios that print a large summary — `combat_wolves.cjs` embeds the
whole sanitized bus at `out.bus_rows` (`:522`), easily > 6 KB — get their final line truncated
so it no longer *starts* with `{`; the loop then either picks some *other* `{…}` line (a JSON
object with no `ok` → D2's default True) or finds nothing and falls back to
`telemetry.json` (`fleet.py:335-342`, which is the saving grace) or to `{"raw": …}`
(`:343-344`, which is D2's PASS). (b) Reverse-scanning accepts any JSON-looking line, so a
progress log printed *after* the summary becomes "the result".

**Minimal patch:** have the contract be a sentinel, not a guess —

```python
326            for ln in log_out.strip().splitlines()[::-1]:
327                ln = ln.strip()
328                if ln.startswith("###RESULT###"):
329                    line = ln[len("###RESULT###"):].strip()
330                    break
```

and in every scenario's `finish()`/summary print, emit
`console.log('###RESULT###' + JSON.stringify(summary))` with a size cap (drop `bus_rows`
beyond N rows from the *stdout* copy; it already lives in `telemetry.json`). Until then, at
minimum require a parsed result to contain `ok`:

```python
331            try:
332                parsed = json.loads(line) if line else None
333                if isinstance(parsed, dict) and "ok" not in parsed:
334                    parsed = None            # not a verdict -> force the telemetry fallback
335                self.boot_json = parsed
336            except Exception:
337                self.boot_json = None        # not {"raw":…}: never looks like a verdict
```

### D8 — ADDITIONAL: `--dry-run` cannot see D1 (`fleet.py:531`) **CONFIRMED**

```python
531            print(json.dumps({"ok": all(Path(s["script"]).is_file() and Path(s["src"]).is_dir() for s in scenarios),
```

Because D1 rewrites every unknown name into an existing path, `--dry-run` reports `ok: true`
for a matrix whose rows point at scenarios that do not exist — the one command an operator
would run to catch exactly this. Patched automatically by D1; otherwise add
`and (Path(s["script"]).name == "boot_check.cjs" and s["scenario"] in ("boot", "boot_check") or Path(s["script"]).name == s["scenario"] + ".cjs")`.

### D9 — Aggregate arithmetic rewards the wrong thing (`fleet.py:584-586`, secondary)

```python
584        n_ok = sum(1 for r in results if r.get("ok"))
586        "ok": n_ok == len(scenarios) and interrupted is None,
```

Correct arithmetic on a wrong input: every `ok` above can be vacuous, and there is no check
that a green scenario produced anything (`artifacts` is present-but-unvalidated in the same
record). Cheap hardening: treat a row as green only if `r["ok"]` **and** its `boot_json`
carried an explicit `"ok": true` **and** at least one downloaded image artifact exists.

### D10 — Summary of what to change

Rendered as a list, not a table: several markdown renderers in this project turn lines that
begin with a pipe into stray table rows, and this summary was the only such block in the file.

* **D1 — `fleet.py:177-180`** — unknown scenario name silently runs `boot_check.cjs`. Fix: raise.
* **D2 — `run_playtest.py:370-371`** — `boot_json is None`, a missing `ok` key, or any single artifact file all yield PASS. Fix: require `boot_json["ok"] is True` plus one non-trivial image.
* **D3 — `boot_check.cjs:105`** — pixels + no-errors only; ignores the `ready` / `hasCanvas` / `debug` it already scrapes. Fix: `&& ready && hasCanvas && debug`.
* **D4 — `fleet.py:318-320`** — a scenario timeout. Checked: it already fails (`SCENARIO_TIMEOUT` → `run_one` `except` at `:438-440`). No patch.
* **D5 — `run_playtest.py:281-282`** — the exit code is never captured. Fix: capture it and force `ok=False`, as `fleet.py:290/:346-348` does.
* **D6 — `fleet.py:169`** — a row with no `scenario:` key defaults to boot. Fix: raise.
* **D7 — `fleet.py:322-334`** — the verdict is reverse-scanned out of a 6 KB tail, so a multi-KB summary line is truncated and an `ok`-less JSON object reaches D2's default. Fix: sentinel-prefixed result line, and never treat a verdict-less object as a verdict.
* **D8 — `fleet.py:531`** — `--dry-run` cannot see D1 because the substituted path always exists. Fixed automatically by D1.
* **D9 — `fleet.py:584-586`** — the aggregate counts vacuous `ok`s. Fix: require an explicit `boot_json["ok"]` and a real artifact per green row.
