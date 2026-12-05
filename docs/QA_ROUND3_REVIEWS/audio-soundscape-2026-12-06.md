# audio-soundscape — peer code review, 2026-12-06
Range reviewed: `git log --oneline f658ba7..801a604` (4 commits, first 4ad5869 / last 801a604)
Build check on the branch: `npx tsc --noEmit` -> (no output, exit 0); `npm run build` -> `✓ 80 modules transformed. ✓ built in 2.43s`
(Unreviewed-delta note: origin/audio-soundscape moved to **41945af** after my snapshot; I ran the pair there too — tsc OK, `✓ 80 modules transformed. ✓ built in 6.61s`. Everything below is pinned to 801a604.)

## Findings

1. [P2] A brand-new player's mix is quieter than main's by default, while the code comment claims otherwise — `src/audio/AudioContract.ts:41`
   Why: `export const DEFAULT_LEVELS: AudioLevels = { master: 0.85, music: 0.7, ambient: 0.6, sfx: 1 };` and `loadLevels()` falls back to it for every unset channel (`AudioEngine.ts:17,25`). Main's engine runs all channels at unity with no ladder. Yet the comment at `AudioEngine.ts:93` says "`1` means 'the shipped ladder', so defaults are a no-op" — true only if every default IS 1; three of four aren't. Player result: music −30 %, ambient −40 %, master −15 % on first boot versus main, i.e. the atmosphere the ambience lane just built starts half-muted for anyone who never opens the slider.
   Reproduce: fresh profile (no `LEVELS_KEY` in localStorage), compare music/ambient loudness with a main bundle at the same scene; read `AudioContract.ts:41` against the comment.
   Fix (owner's to implement): either ship {1,1,1,1} as DEFAULT_LEVELS (the comment's promise) or fix the comment and get the quieter bed consciously signed off by the coordinator.

2. [P2] This lane is the ONE remaining hard merge conflict vs current main — `src/main.ts`
   Why: `git merge-tree --write-tree origin/main origin/audio-soundscape` → `CONFLICT (content): Merge conflict in src/main.ts` — the audio rig wiring hunks sit in the same append block the landmarks/camera merges already rearranged. Textual only (keep both wirings), but it must be named at merge time rather than resolved blind; every other lane merge-trees clean today.
   Reproduce: `git merge-tree --write-tree origin/main 41945af | grep CONFLICT`.
   Fix (owner's to implement): rebase the lane on current main (its 41945af head may already have — re-run merge-tree before dispatch).

Verified-good (checked, no finding): the persisted-levels path reads storage once at context creation and never re-parses per frame; the 1 s `paint` interval is cleared on `beforeunload` (`AudioOptions.ts:140-141`); the analyser tap feeds a 0-gain sink so disconnecting cannot starve the graph; the new `musicGrid()/chordAt()/hour()` contract methods are genuinely implemented (`AudioRoot.ts:123-125` → engine's pastoral grid, `hour()` from the day clock) — phase-lock seams for future music lanes, no second free-running clock; the five L3 module files are honest no-op stubs with the engine's own docstrings saying so; the old phantom-impact `combat.hit` listener stays deleted (GV-AUDIOFIX P1-B — verified still gone on the head); `isMuted`/`toggleMute` exist on MAIN too (`origin/main AudioEngine.ts:177`), so the ui settings lane's mute button works with or without this merge.

## Regression risk vs main
Audio files are lane-owned; only `src/main.ts` collides (finding #2). If finding #1 is resolved as "keep quieter ladder", it is a deliberate shared-defaults change vs main — needs coordinator sign-off, which is why it's tagged.

## Disposal / leak audit
| Resource | created-where | disposed-where | verdict |
|---|---|---|---|
| gain-node ladder (master/music/ambient/sfx) | AudioRoot init (once) | live for session (audio graph permanent by design) | clean |
| analyser + 0-gain sink tap | engine init | permanent, single | clean |
| `paint` setInterval | AudioOptions.init | beforeunload clearInterval | clean |
| localStorage listeners | init (once) | page scope | clean |
| per-frame allocations | none in the ladder path (levels cached) | — | clean |
| oscillators/buffers from stubs | stubs create nothing | — | clean |
