# Round-1 Evidence Audit — which numbers I will actually accept (Director)

`main` = `ffd78fc`. Written before wave-2 lands, on purpose: there is now an **"official Round-1"
run on `main`** (`playtests/round1/`, from the stopped session, verdict *"ROUND FAILED, P0 9 PASS /
7 FAIL"*) and lanes are already quoting its test IDs. Most of its failure rows are **not** evidence
about the game. If we do not quarantine them now, Round 1 gets "fixed" against artifacts that never
described the build.

## The three-reason rule, applied

Every failure must be attributed to exactly one of **game-reason / fleet-reason / harness-reason**.
The stopped session's run collapses as follows (21 FAIL rows, read off `report.md` §1, §3, §5):

| Cluster | Rows | Why it is not a game verdict |
|---|---|---|
| **Server died mid-run** | T-A2 (P0), T-A3-adjacent counters | Phase log row `G4-reload: crashed — page.reload: net::ERR_CONNECTION_REFUSED` at t+875 s. The preview server was killed under the run (the bare-`pkill` collateral). Fleet-reason. |
| **Telemetry never attached** | T-C2, T-C7, T-C8, T-C9, T-D1, T-D5, T-E1, T-A3, T-A6, T-F9, T-B8, T-D4 (≈12 rows, 5 of them P0) | §6 telemetry is `counts: {}`, `kills: 0`, `questsAccepted: []`, and the `__rec` bus-counter block is **empty**; `run.fps` is `{idleMean: 0, playMean: 0, p10: 0}`. Every event-asserting oracle therefore returns "no event" regardless of what the game did. Harness-reason. |
| **Phases timed out** | C7-mcbride (110 s), C8-combat (170 s), C9-levelup (154 s) → T-C7, T-C8, T-C9, T-E1, T-G3 | **This one is real.** The scripted walker could not reach McBride, complete a kill, or hit Level 2 inside its budget. It is the same physical thing as **B1** (≈4 fps: at `dt` clamp 0.1 s a scripted minute of game time costs several minutes of wall clock), **B12** (a level-1 warrior lands 6-9 swings in 25 s and cannot kill a 65 hp kobold) and **T-C2/B10** movement feel. |
| **Genuine visual/UI gaps** | T-B4, T-B6, T-F6, T-B10, T-F8, T-D6 | Maps to **B7** (Abbey proportions), quest-log parchment, **B16/B9** (nameplate colour/legibility), south-gate end-card, chat channel colours (**B24** is adjacent), **B14/`Digit1`** hotkey response. Game-reason, already owned. |

Two rows are self-evidently harness bugs: **T-C8**'s "actual" is literally
`oracle threw: (c.results || []).filter is not a function`, and **T-D6** is recorded as
`oracle-threw-T-D6 … recorded as FAIL`. An exception inside an oracle is not a game failure.

## B26 (P0, harness) — a telemetry-less run still prints a full catalog

`tools/lib/record.cjs` installs its FPS sampler **inside the callback that first requires the game
bus**:

```js
const iv = setInterval(() => {
  const g = window.__game; if (!g?.bus) return; clearInterval(iv);
  ...
  (function raf(now){ window.__rec.fps.push(now); requestAnimationFrame(raf); })(performance.now());
}, 100);
```

So a single failed tap zeroes **both** `__rec.events` **and** `__rec.fps`, and the downstream
effects are indistinguishable from gameplay failure: `record.cjs:193` returns
`available: false, reason: 'not enough rAF frames for a 60-frame window'` → **P0 T-A3 FPS gate
FAILs with no measurement at all**, and `renderer.info`/"`#chat-log` missing"/"`#tooltip` missing"
report *feature-missing* for elements that demonstrably exist (`index.html` declares `chat-log`,
`tooltip`, `floaters`, `levelup-fx`, `nameplates`, `minimap`).

`installRecorder` does warn (`recorder: window.__rec missing even after script tag — bus oracles
unavailable`) and nothing acts on it: the run went on to execute **46 catalog rows** and publish a
verdict. Required fix, `harness-hardening`: treat **tap-attached + ≥1 fps sample + ≥1 telemetry
event** as a boot precondition that *aborts* the catalog, and label any rate- or event-based row
`UNMEASURED` rather than `FAIL` when it is absent. I also want the FPS sampler detached from the bus
tap so a bus problem can never silently destroy the frame-rate gate. **No oracle may be weakened to
force green** — this makes the harness *stricter*, which is the only direction of harness change I
authorise.

## What I will actually grade Round 1 from

1. **QA wave-2 at frozen `ffd78fc`** — 8 scenarios (boot, hero, abbey, mine, kobold, defias, bridge,
   `perf_tiers`, `perf_locked`) in Daytona, each row labelled game/fleet/harness.
2. **`perf-render`'s locked-tier cost matrix + live auto-tier settle run** from sandboxes — the
   performance verdict, because host fps is inadmissible at load average ~84.
3. **My own before/after pairs** (`playtests/director_baseline*`, `b2fix_pairs.jpg`,
   `compare_pairs.jpg`) for B2/B3/B4/B7/B19/B24.
4. **The stopped session's run remains in history as a harness smoke test**, and its three phase
   timeouts are valid evidence for the pacing cluster. Its P0 count is not.

## Status of the P0 question the report raises

Can a player finish the quest chain? **Still unproven**, and it is now the top open risk after the
FPS gate: `accept → progress → completable → turn in → branch unlock → kill → Level 2` timed out
three phases in a row. `ui-vfx-contract`'s B13 save system and `gameplay-data`'s B12 pacing are both
on the critical path for it, and the walker stall needs an owner with the harness fix, so Round 1's
verdict waits on wave-2.
