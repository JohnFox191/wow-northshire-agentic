# audio-soundscape lane — final report

Lane branch `audio-soundscape`, pushed tip **`b93bc1e`**, rebased onto current `origin/main` (`919997c`),
`git merge-tree --write-tree origin/main audio-soundscape` reports **0 CONFLICT lines**.

## What shipped (all in `src/audio/**`, one additive mount line in `src/main.ts`)

| area | files | cues |
|---|---|---|
| rig + contract + shared synth | `AudioContract.ts`, `SynthKit.ts`, `AudioRoot.ts`, `AudioOptions.ts` | mute + 4 real sliders, meter, cue ledger, master recorder |
| combat (L3 `sfx-combat`, merged) | `sfx-combat.ts` (258 LOC) | 14 `cx_*` |
| footsteps + UI (L3 `sfx-ui-world`, merged) | `footsteps.ts` (122), `sfx-ui.ts` (172) | 6 `fx_step_*`, 11 `ux_*` |
| ambience + music (L3 `ambient-music`, merged) | `ambient.ts` (333), `music.ts` (184) | 9 `ax_*`, 4 `mx_*` |

Engine-side only: persisted mix levels, lane accessors (`laneNodes/laneMusicGrid/laneChord/laneCtxState`),
`?audio=1`, and a defensive `ui.volume` subscription that accepts `level | master | value` (Director decision).
All three children delivered clean single-file-pair diffs with their own served-bundle proof
(`tsc --noEmit` exit 0, `vite build` green, probe `attached=true moduleErrors={}` on a bundle they
asserted out of the served HTML); zero cross-child collisions; no child failed.

## Measured on a clean box (Daytona `audio-ev-2`, 214 s, sandbox-built `index-BQGh5KIy.js` asserted out of the served HTML)

25 distinct cues in one run, `moduleErrors {}`, zero console errors.

| phase | result |
|---|---|
| idle noon | master rms 0.0523, `ax_crickets` **0** |
| posed hour 22 | rms 0.0640, **`ax_crickets` 4** (night gate is real) |
| footsteps, teleport position asserted held per phase | grass 6, cobble 12, **dirt 7**, wood 4, water 7 |
| UI | `ux_ui_click` 5, `ui_hover` 1, `window_panel` 4, bag open/close pair |
| combat | `cx_heroic_windup` 3, `cx_heroic_impact` 2, `cx_block_clang` 2, growls 6+2, `cx_player_hurt` 4 |
| mute at the master bus | 0.0437 audible → **0.0000** muted → 0.0742 unmuted |

Video: `lane_evidence_daytona.mp4` — 3.2 MB, ffprobe `h264,video,64.17` + `aac,audio,63.62`, under the page's
own 5.9 MB 48 kHz master PCM (`master_bus.wav`). Provenance: `git diff --stat 2098bd3 b93bc1e -- src/` is
**empty**, so the artifact's game code is byte-identical to the pushed tip.

## Gameplay smoke, load-stamped (host load 101.9 → 107.0 on 24 cores)

Same tool, same box, same day, four arms: base `origin/main` 84/87 · mid-lane 84/87 · **full 26-cue lane 85/87** ·
first attempt under three concurrent L3 chromiums 79/87 (recorded, not hidden). Residual reds are the
`GAME-KEY1`/`B14` auto-attack rows that also fail on the base build, plus the loot/target trio that is
`fix-loot-quests-mine`'s open B38 item. The audio lane does not lower the smoke count.

## Defects this lane found and fixed at the source

1. **`rig.hour()` read `window.__WOW_DEBUG__.snapshot()` — that accessor does not exist** (it is `state()`,
   `src/ui/Runtime.ts:239`). The optional chain swallowed it, so hour was pinned at 12 forever and every
   night-gated bed would have shipped silent. Found by ambient-music's fallback, fixed in `fd0aaed`, proven
   live by the noon-0 / hour-22-4 crickets gate.
2. **My own sound chip covered the copper readout.** `tools/audio_chip_hitbox.cjs` now hit-tests what sits
   *under* my elements: the old chip sat on `#money [1148,681 96x12]`. Chip `[782,689 78x21]` and open panel
   `[654,477 206x166]` both now report CLEAN (cover nothing but canvas), and the panel clears the action bars
   so opening it cannot steal ability clicks.
3. **`__WOW_DEBUG__.teleport` goes stale after ~3 min of session** (ambient-music measured 4/4 silent
   refusals). Evidence scenario now front-loads teleports and records `held:false` for any phase whose
   position did not stick, instead of scoring a cue on the wrong surface.
4. **Two of my own instruments were lying.** The evidence scenario piped only stdout while `gameplay_smoke`'s
   summary goes to stderr, and the sandbox archive has no `playtests/dev` so the smoke threw before printing.
   Both closed; the sandbox smoke row is still NOT published as a result, the host A/B above is the quotable one.

## Known limits

`fx_step_dirt` proved in run 2 only; the `ui.volume` payload reconciliation with the ui-hud lane's
`src/ui/settings.ts` is still pending on their side (my subscription is defensive across all three names);
`game still running smoothly` remains UNMEASURABLE on this host by design.

## Reproduce

```bash
npm run build
python3 -m http.server <port> --directory dist   # assert the served bundle name equals dist/assets/index-*.js
node tools/audio_lane_probe.cjs http://127.0.0.1:<port>/ final   # expect "[probe] PASS", exit 0
node tools/audio_chip_hitbox.cjs http://127.0.0.1:<port>/         # expect both verdicts CLEAN
ffprobe -v error -show_entries stream=codec_type -of csv=p=0 playtests/round3/audio-soundscape/lane_evidence_daytona.mp4
```
