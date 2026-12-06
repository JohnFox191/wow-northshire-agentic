# settings-escape-menu — lane `ui-hud-map-polish`, Round 3 (L3 worker)

Owned file: `src/ui/settings.ts`. Evidence: this folder. Branch/worktree:
`l3-settings-escape-menu`, measured bundle **`index-PPz9gTAb.js`** (asserted out of the served
HTML before every measurement — see "Falsifiable claims").

## What the Esc menu is now

A Classic Options window at 1280x720: title bar (`Options` + working ✕), a tab strip
(`Controls · Audio · Graphics`), a `Quit to Game` button, and three pages that all read state
off the running engine. The greybox `#settings-body` content is gone; the `esc-keys` one-liner
is gone too.

| Preserved contract | Where |
| --- | --- |
| `#esc-menu` + class `esc-menu` | kept (`panel.classList.add('hidden','panel')`) |
| `#menu-mute`, textContent flips `Sound: On` ↔ `Sound: Muted` | Audio page, `/Muted/` still matches |
| Escape opens **and** closes | unchanged route: `Hud.toggleMenu → toggleSettingsMenu` |
| `#settings-body` id | kept (now the page container) |

## The two decisions the task asked me to make deliberately

1. **`#esc-menu` carries the `panel` class.** `Input.ts`'s modal guard
   (`#ui-root .panel:not(.hidden)`) swallows WASD/arrows/Space and purges a movement key held
   when the panel opens. Classic freezes the hero behind the Options panel, and a menu that
   opens graphics settings while the hero walks into a wolf is a worse game. Measured, not
   argued: with the window open, `W` held for 1.1 s moved the hero **0.00 m**
   (`capture.cjs` row `W held with the menu open does not walk`). Panel-admin keys
   (Esc/L/M/B/Tab/E/digits/Enter) still flow, so nothing else regressed — the lane driver's
   `M`, `C` and Esc open/close rows are all green on this build.
2. **The window opens on the Audio page.** `tools/gameplay_smoke.cjs` presses Escape and
   immediately clicks `#esc-menu #menu-mute` without touching a tab; if the mute control lived
   on a hidden page that click times out. So the shipped default page is the one the contract
   clicks. (The shared lane driver screenshots the open menu as `settings_graphics.jpg` — it
   names the shot, it does not assert a page, so it still passes; my own shot of the same
   state is `after/esc_1_default_page.jpg`.)

## Audio page — what is real and what is greybox

* **Mute is real**: the button calls `RT.audio.toggleMute()`; the page then reads
  `RT.audio.isMuted` and `RT.audio.debugState()` back. Proof in
  `after/esc_4_audio_muted.jpg`: the button says `Sound: Muted` **and** the engine's own
  `master gain` row drops to `0.000`, while `__WOW_DEBUG__.audio().muted === true`
  (asserted by `capture.cjs`).
* **Volume is an honest greybox**: the slider emits the sanctioned escape-hatch row declared
  from this file —
  `declare module '../state/types' { interface BusEvents { 'ui.volume': { level: number; muted: boolean } } }`
  — payload `{ level, muted }` (0..1 + bool), the Director's contract of record, emitted on
  every slider move AND on every mute toggle. `src/state/types.ts` and `src/audio/**` are
  untouched (`git grep -n "ui.volume" -- src/state/types.ts` → no match).
* **The label is measured, not assumed.** The bus exposes no listener count, so the page
  compares the engine's live `gains.master` with the level it emitted: matched → `Master
  Volume`; not matched → `Master Volume (audio bus pending)` + `ui.volume listener: no
  listener applied it`.
  **On the branch I built (`origin/ui-hud-map-polish` @ 7a51712 + `origin/main` aa2bf95) NO
  LISTENER EXISTED** — the audio lane's `ui.volume` subscriber is on its own branch
  (`audio-soundscape` / `feat/audio-fix`), not merged here. So the label reads "pending" and
  the engine master gain stayed 0.900 after a 0.55 emit (both asserted). When the audio lane
  lands, this label flips itself with no edit here.

## Graphics page — every row is the live governor

Reads `Game.quality.tier`, `Game.renderScale`, `Game.tierLock`, `Game.dressLevel`,
`Game.sway`, `quality.fps` and `renderer.domElement.width/height` on open and on a 300 ms
tick while visible. Tier buttons drive `Game.setTier()` for real — Full/Reduced/Minimal set
the tier **and** `tierLock = true` (so the choice sticks); **Automatic** sets
`tierLock = false` and the fps governor takes it back. The render-scale slider (0.40–1.00,
the governor's own documented ladder) writes `Game.renderScale` and dispatches `resize`, which
is what `Game.applyViewport()` listens to, so the backing store really re-sizes.

Live evidence, in the screenshot itself: the lane tip boots SwiftShader to
`tier=minimal renderScale=0.4 buffer 512x288` and the page prints exactly
`Minimal (minimal) / Automatic (fps-driven) / 0.40 / 512x288`
(`esc_5_graphics.jpg`); after one slider drag it prints
`0.70 → 896x504` with `Render buffer 896x504` while the CSS viewport stays `1280x720`
(`esc_6_graphics_scale_changed.jpg`); after Full it prints `1.00 → 1280x720`, `grass on`,
`level 0 · sway on` (`esc_7_graphics_tier_full.jpg`). No hard-coded tier name is rendered —
`TIER_LABEL[q.tier]` is the single render site, fed by `readQuality()`.

## Controls page

Two columns of bindings that actually ship, each verified in code, plus the ability keyring
read live from `__WOW_DEBUG__.gm.keys()` at open (never copied):
`W A S D`/arrows walk · `Shift` sprint · `Space` jump (`PlayerAvatar.ts`) · `RMB drag` orbit,
`wheel` zoom, `Mouse` track-turn (`PlayerAvatar.update` + `Input.consumeWheel`) · `Tab` cycle
target, `E/F` talk·loot·interact, `1–6` abilities (`Combat.ts`) · `Enter` chat (`Chat.ts`) ·
`Esc` this window (`Hud.ts`) · `L` quest log · `M` map · `B` bags (`Loot.ts`) · `C` character
(`CharacterPanel.ts`) · `H` hide UI (`Hud.ts`).

## Falsifiable claims

Run from the repo root after `npm run build`.

| # | Command | Expected |
| --- | --- | --- |
| 1 | `curl -s localhost:$PORT/ \| grep -o 'assets/index-[A-Za-z0-9_-]*\.js'` | `assets/index-PPz9gTAb.js`, identical to `ls dist/assets` |
| 2 | `npx tsc --noEmit; echo $?` | no output, `0` |
| 3 | `node playtests/round3/ui-hud-map-polish/settings-escape-menu/capture.cjs http://127.0.0.1:$PORT/ <out>` | `19 PASS / 0 FAIL` (exit 0) |
| 4 | `PORT=4641 node …/ui_lane_evidence.routed.cjs …/settings-escape-menu/lane` | `SUMMARY bundle=index-PPz9gTAb.js PASS=16 FAIL=0 UNMEASURABLE=0 of 16` |
| 5 | `git grep -n "ui.volume" -- src/state/types.ts` | no match, exit 1 (the row is declared from `settings.ts` only) |
| 6 | `git grep -n "ui.volume" -- src` | five hits, all in `src/ui/settings.ts` |
| 7 | `git status --porcelain` before commit | ` M src/ui/settings.ts` + this folder only |
| 8 | `grep -n "TIER_LABEL" src/ui/settings.ts` | the map + exactly one render site (`liveEls.tier`) |
| 9 | `node tools/gameplay_smoke.cjs http://127.0.0.1:$PORT/` (final bundle) | `86/87 ADMISSIBLE checks passed · 1 UNMEASURABLE · 0 console errors`, with `PASS Escape opens the menu` + `PASS mute toggle works` |
| 10 | same command on the greybox control build | `79/87 ADMISSIBLE checks passed`, same 8 loot/GAME-KEY1/B14 rows FAILING — the pre-existing failures reproduce without my file |

## Files in this folder

| File | What it is |
| --- | --- |
| `before/esc_1_default_page.jpg` | the greybox Esc menu, built from the pre-change tree (`4c8557f`, bundle `index-CTSyvrKV.js`, before the lane-tip merge) and captured by the SAME driver on the same 1280x720 viewport — `before/capture_summary.json` records its 5/5 rows incl. `build is the greybox baseline` |
| `crop_audio_page.jpg` | 2x zoom of the Audio page so the honest labels and the live gain table are readable |
| `after/esc_1…7*.jpg` | default page (Audio), Controls, Audio, Audio-muted, Graphics (live 512x288), Graphics after the scale drag (896x504), Graphics after Full |
| `contact_before_pages.jpg`, `contact_after_pages.jpg` | 2x2 sheets: greybox+pages / pages incl. the two governor states |
| `lane/*.jpg`, `lane/evidence.json` | the SHARED lane driver's output re-run against this worktree's dist (16/16) |
| `capture.cjs` | my evidence driver (playwright-core, same Chromium flags as `tools/gameplay_smoke.cjs`) |
| `ui_lane_evidence.routed.cjs` | the SHARED lane driver as it stood at an earlier revision, with `ROOT` re-pointed at this worktree. Not the current driver — see "What the routed copy actually is" below before quoting its 16/16 |
| `after/capture_summary.json` | machine-readable row list |
| `smoke_runA_index-BdPya043.smoke-log.txt`, `smoke_runB_index-PPz9gTAb.smoke-log.txt`, `smoke_baseline_greybox_index-CpoJcJtn.smoke-log.txt` | the three shipped-`gameplay_smoke` transcripts: my build twice, and the greybox control |

> **Why these three end in `.smoke-log.txt` and not `.log` (register rule `8245030`).** They were
> written with `.log` names, and `.gitignore` line 5 (`*.log`) meant `git add -A` silently skipped
> them: the table above and the run-by-run prose were TRUE but UNVERIFIABLE in the repo, because the
> transcripts existed only in the authoring worktree. Found by the lane owner while re-checking his
> own falsifiables against `origin` (the same trap ate this lane's `87/87` smoke log), re-committed
> under the convention so the claims below can be grepped, `cmp`-verified byte-identical to the
> originals (95 / 94 / 96 lines). Each opens with the same summary line quoted in the table:
> `grep -h "ADMISSIBLE checks" *.smoke-log.txt` → 79/87 (A), 86/87 (B), 79/87 (greybox control).

### What the routed copy actually is (corrected while applying register rule `8245030`)

This paragraph used to read *"a copy, not a fork: `diff <(sed 's#^const ROOT = .*##'
ui_lane_evidence.routed.cjs) <(sed 's#^const ROOT = .*##' /tmp/opencode/ui_lane_evidence.cjs)` →
empty, so the 16/16 is the lane driver's own assertions."* Two problems, found by running it.
The diff target is a scratch file in `/tmp` that no one else has and that I kept editing, so the
claim was **unfalsifiable by construction** (the same class as the `.log` citations above), and
re-run today it is **false**: the command exits 1 with 58 differing lines.

The routed copy is the shared lane driver as it stood at an EARLIER revision — one line re-pointed
at this worktree, yes, but three rows behind what `tools/ui_lane_evidence.cjs` is now:

| row the routed run could not have had | why |
| --- | --- |
| `minimap disc is painted (pixel spread > 8)` | added after this run |
| `no Options button promises an action the game cannot perform` | added after this run |
| the `loadavg` / `utc` stamp in `evidence.json` | added after this run (`host_loadavg` is absent from the file) |

So the `lane/evidence.json` **16/16 is genuine but narrower** than the lane's 18-row headline, and it
is not load-stamped. Check it yourself against a checkout of this branch:

    diff <(sed 's#^const ROOT = .*##' ui_lane_evidence.routed.cjs) \
         <(git show 2d02c36:tools/ui_lane_evidence.cjs | sed 's#^const ROOT = .*##')   # NOT empty

**And one of its files shows the wrong thing.** `lane/minimap.jpg` comes from the routed copy's
fixed `clip: { x: 0, y: 0, width: 320, height: 260 }` — but this HUD's minimap is anchored
top-RIGHT, so that crop photographs the **player frame**. Kept, not deleted, precisely so the
mistake stays visible. The corrected close-up of the same element (`getBoundingClientRect()` crop
plus the painted check, `spread=39.9`) is `../final/minimap.jpg`, and the row that fails if a crop
lands on unpainted pixels is in the shipped driver.

## Shipped smoke test on my build (`tools/gameplay_smoke.cjs`)

Run twice on purpose, because the suite is frame-rate admissible and this container is not:

| Run | Bundle | Port | Summary | FAILED rows |
| --- | --- | --- | --- | --- |
| A | `index-BdPya043.js` | 4670 | `79/87 ADMISSIBLE checks passed · 1 UNMEASURABLE · 0 console errors` | corpse-loot window / drops / bag land / second E-loot kill / kills tracked / crate E flavour / auto-attack toggle (GAME-KEY1) / auto-attack ships ON (B14) |
| B (final) | `index-PPz9gTAb.js` | 4681 | `86/87 ADMISSIBLE checks passed · 1 UNMEASURABLE · 0 console errors` | `L closes the quest log` |

* **My own surface is green in both runs**: `Escape opens the menu` and `mute toggle works`
  PASS in A and in B (`grep -n "menu\|mute" → PASS`), and `zero console errors` PASSed too.
* **The FAIL sets of A and B are disjoint**, and the only difference between A and B is a CSS
  tweak inside `#esc-menu`. That is the suite being flaky at the frame rate it recorded
  (`UNMEASURABLE game still running smoothly → "7 fps (recorded, not adjudicated)"`), not a
  regression from this file. Both families are already open backlog items owned elsewhere:
  **B38 "Corpse loot clicks silently dropped (~33–38 % failure)"** (`docs/QA_ROUND3_FEEDBACK.md`
  line 8 — a 33-38 % failure rate is exactly the A-run pattern) and **GAME-KEY1 / B14**
  auto-attack rows (`docs/ORCHESTRATION_PLAN.md` §3, `docs/BASELINE_DIRECTOR_CHECK.md`).
* `L closes the quest log` is an instrument artefact of the same kind: the row presses `l`,
  then `await wait(page, 300)` and reads the class once (`gameplay_smoke.cjs:625-627`), while
  its own OPEN check polls with `until(...)`. At the ~7 fps this run recorded, 300 ms is about
  two frames. My driver learned this the hard way in the other direction — my first version
  asserted the Esc cycle with fixed 320 ms waits and produced exactly one false FAIL
  (`Esc closes the menu (second close)`); rewritten to press-then-poll-until-flip (the shape
  `tools/daytona/scenarios/hud_suite.cjs` uses) it is 1-press deterministic, 19/19.
* **Baseline control, measured not argued** (`baseline_smoke.sh`, committed next to this README:
  stash my `settings.ts`, rebuild the SAME worktree as the greybox, serve on a bind-probed free
  port, run the same smoke with the same flags, then pop + rebuild; refuses to measure unless the
  bundle the port answers with is the bundle it just built). The `/tmp` original is gone with the
  sandbox that wrote it; the committed copy derives `REPO` from the checkout it lives in, and
  writes its transcript as `.smoke-log.txt` instead of the gitignored `.log` — which is exactly how
  this control's transcript came to be absent from the repo once already):
  greybox bundle `index-CpoJcJtn.js` → `79/87 ADMISSIBLE checks passed · 1 UNMEASURABLE ·
  0 console errors` with **the identical 8 loot/GAME-KEY1/B14 rows FAILING**. So run A's FAIL
  set is the unchanged build's FAIL set — mine caused none of it.
  And `L closes the quest log` scored PASS on the greybox, PASS on my run A, FAIL on my run B:
  three runs, one flip, across a build difference of one CSS rule — that row is intermittent,
  and the fixed-`wait(page,300)`-then-read-once shape at `gameplay_smoke.cjs:625-627` is why.
  Nothing in `settings.ts` reads or writes `#quest-log`.

## Port discipline

Every server was `python3 -m http.server <PORT> --bind 127.0.0.1 --directory dist` on a port
bind-probed free first (no `ss` in this container — Python `socket.bind` probe), the served
bundle name was `curl`'d and compared with `ls dist/assets` **before** any measurement, and
each server was killed by the exact `$!` PID (`kill $(cat /tmp/opencode/httpd_*.pid)`).
Ports used (each bind-probed free first, each server killed by its exact PID): 4350 (greybox
`before/` shot), 4642 / 4650 / 4653 / 4680 (my capture driver), 4641 (shared lane driver, twice),
4660 (a backgrounded smoke attempt I stopped when I decided to rebuild), 4670 (smoke run A),
4681 (smoke run B, final bundle), 4690 (greybox baseline control).
