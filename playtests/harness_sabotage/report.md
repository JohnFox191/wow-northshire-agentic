# Round 1 — UNMEASURABLE (harness refused to judge)
The B26 boot precondition did **not** pass, so the catalog was **not walked** and no per-test verdict was produced.
## Precondition checks (measured)
| check | required | measured | pass |
|---|---|---|---|
| __rec present | true | true | yes |
| bus tap attached | true | false | NO |
| bus events after trigger | >= 3 in 4000 ms | 0 | NO |
| rAF frames (liveness) | >= 3 in 2000 ms | 4 | yes |
| save/boot isolation | not violated | NOT-ENFORCEABLE | yes |
Trigger: scripted 400ms KeyW expecting 'player.moved' (game.ready is pre-subscription, uncatchable by S1)
## Why it refused
- bus tap not attached — window.__game.bus missing or sabotaged (--sabotage-tap)
- only 0 bus events after the scripted trigger, need 3 within 4000 ms
> This run had `--sabotage-tap` set (intentional negative test): the guard SHOULD trip here.
Exit code: 2. Artifacts: `telemetry.json` (`precondition` block), `results.json`, `00_unmeasurable_abort.jpg`.
