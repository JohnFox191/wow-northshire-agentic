# QA Fleet lane (`qa-review-daytona-fleet`)

Peer code review + parallel Daytona WebGL2 playtest/video fleet for Round 3.
This lane **never edits game `src/`**. Findings go to the Director and to lane owners;
fixes stay with owners.

## Hard rules (all L3 workers in this lane)

1. **No local SwiftShader Chromium.** All browser work runs in Daytona sandboxes. The B300
   host only builds (`npm run build`) and packages dists.
2. **npm-free serving.** Build `dist/` on the host, `tar` it into the sandbox, serve with
   `python3 -m http.server`. The sandbox never runs `vite build`.
3. **Assert the artifact before measuring.** `qa_lib.QaFleetPipeline.preview()` compares the
   bytes and the bundle filename of the *served* `index.html` against the host dist it
   uploaded, and files a hard error on mismatch. A row whose `served_assert.match` is not
   `true` is inadmissible.
4. **Sandbox hygiene.** `source /root/.daytona_env`; `DAYTONA_API_KEY=$DAYTONA_KEY`;
   client v0 (`from daytona import Daytona`). Run `preflight.py` before creating; never
   create past the fleet cap (`QA_FLEET_CAP`, default 18 live); delete in `finally`
   (`fleet.py`'s sweep + `_teardown_verified` already do this); **never delete a sandbox
   this lane did not create** — attribution lives in `QA_LEDGER` (`ledger.jsonl`).
5. Sandbox names start `qa3-<owner>-` so inventory can be attributed by name too.
   The ledger is **fleet-wide, not lane-local**: other lanes import this library, so
   `preflight` counts every sandbox created through `qa_lib` by anyone — that is the correct
   denominator for a fleet-wide cap (the cap protects the Daytona account, not one lane) —
   and it reports `by_owner` so authorship is still readable.
 6. **Protocol versioning (Director ruling, 2026-12-06).** Every row written through
    `QaFleetPipeline.execute()` carries `protocol = qa_lib.protocol_stamp()` (version, exact
    browser args, `raf_unthrottle_flags`, boot class). Rows are comparable ONLY within one
    `version`. If rAF-unthrottle flags are ever adopted, the version bumps and pre-flag rows
    stay published but **marked incomparable — never quietly re-scored**. Control arms
    (quarter-res canvas, `?nodress=…`) are separate ARMS inside the same version, never
    blended into a build's score. Rows also carry `boot_class` (`warm`/`cold`, read from
    `warm_snapshot` else apt≈0): a lifetime is only comparable within its boot class.
 7. **Merge contract for the lane owner.** After every `git merge`, run
    `git grep -n "^<<<<<<<\|^>>>>>>>" HEAD` before pushing — a resolve-then-`git add -A`
    once shipped conflict markers inside a committed `preflight.py`, and `tsc`/`vite build`
    is green while `tools/` is broken, so the scan is mandatory.
 8. **Shared tooling freezes for a wave.** While a wave's `src` tarballs are being read
    from `tools/daytona/qa_fleet/`, do not edit or re-sync that directory; sync between
    waves only. (Found twice: the fps-instrument worker froze deliberately; my own
    mid-stream resolve shipped markers.)
 9. **Stamp which GM seams a row touches.** Presentation can move between consumer and
    event without the GM seam moving with it (`gm.damagePlayer` draws no `taken` number on
    the combat lane's architecture because the number now hangs off the `combat.playerHit`
    event that only `Enemy.ts` emits). A row that asserts on a number should therefore
    declare its injury path in telemetry — the zones worker's `probe.player_injury_path =
    "REAL mob melee only, never gm.damagePlayer"` is the model: it converts "no number"
    from a possible harness artifact into a genuine signal.
10. **`protocol_stamp()` is a base, not a cage — name your deviations, never fold them
    in.** A lane may add sibling keys to the stamped dict (`capture_extra_args`,
    `tier_policy: unlocked`, `player_injury_path`, measurement-rule fields like a census's
    expected values + tolerance). The rule is only: a deviation from the canonical seven
    args or the canonical measurement must be NAMED in the row, not silently mixed into
    `browser_args`. Rows are then comparable within their named deviation class.
    Ruling on capture extras (records' `--mute-audio`,
    `--autoplay-policy=no-user-gesture-required`): allowed, listed separately — audio
    cost at the Abbey pose is measured free (5.0→5.1 fps), but an fps row carrying them
    must state the extras in its comparison. The records worker's escalation of this idea
    is the real rule: protocol comparability ≠ measurement comparability, so the
    MEASUREMENT rule travels in the row too. Every qa_fleet row now also carries
    `env_inventory` — which env keys the runner handed the scenario (values
    redacted except `QA_PROTOCOL_VERSION`), so silent defaulting is catchable by
    the row itself; a scenario proves its own view by printing its own env.
11. **Teleportation is a seam too — the rule splits by verdict type, not by driver.**
    `__WOW_DEBUG__.teleport` cannot fire what a walk fires: aggro lines, zone triggers,
    auto-accept on approach. A **pose verdict** (fps at a fixed pose, a projection at a
    fixed position, a vertex census at a fixed camera) may teleport — the position is the
    input, nothing en route is the evidence. A **trajectory verdict** (walkability,
    aggro-range, approach triggers, anything claiming "a player walking there…") MUST walk
    with held keys, and each row declares its class. This binds my own rows too:
    `abbey_fps`'s `teleport(0,22)` is a pose verdict and clean; loot sweeps'
    teleport-then-real-combat is a post-kill verdict and clean; the zones walk sweeps
    walk. The records worker found this for their lane at the line level before the rule
    existed — the rule only keeps the finding alive for whoever writes beat eleven.
12. **Name rows so a leak can never squat; if it does, the ledger points at the id.**
    Row names must be unique per attempt — suffix the driver rev or a counter
    (`qa3-rec-<rev>-<leg>`), because Daytona names are unique and deletes are async, so a
    re-shoot under a bare leg name collides with its own orphan. The records worker proved
    the cost: four SIGTERM-orphaned sandboxes made four later rows UNMEASURABLE in 0.2 s.
    On `DaytonaConflictError`, call `qa_lib.find_open_by_name(name)` — the unclosed ledger
    create IS the pointer to the squatting id (read-only, always safe) — and
    `qa_lib.reap_on_conflict(name, requester_owner)` to clear it, but only for YOUR OWN
    leaked rows: it refuses foreign owners' rows, refuses anything younger than a 10-minute
    grace (a live parallel sandbox is not a leak), never crashes when the sandbox is
    already absent (closes the row as `absent-ledger-closed` instead), and every path is
    returned, never swallowed.
13. **An instrument must assert its EFFECT, not its authorship** — and, in the records
    worker's tighter form (credited): **an assertion that cannot distinguish two states of
    the world is not evidence.** `verify.faststart = /faststart/.test(enc.cmd)` proved a
    flag was typed; reading moov-before-mdat out of `ffprobe -v trace` proves it worked
    (tested both directions on synthetic clips). The same failure killed my P1-2
    `hideOnLoad` suggestion (impossible mechanism), nearly killed the Defias census
    (merged geometry + position window), and would have shipped an `audio: none (lane not
    landed)` cell contradicted by an ffprobe of the file in the same row. Constructive
    half, also theirs: **ancestry attribution** (anything under a named gear group is
    gear) and a **positive control** (count all body vertices in the window whatever
    their colour — 744 fixed / 852 broken — so a zero means "no bandana", not "the probe
    reached nothing"). Superseded instruments should be re-filmed as executable artifacts
    (`records/_instrument_history/`, named driver commit + fixed build + one command):
    a lie that takes sixty seconds to re-run does not come back.
14. **An AFTER row carries three cells, not one**: the sha it filmed, the lane tip
    AT FILMING TIME, and the src-commit distance (`qa_lib.tip_distance`, one
    `git rev-list --count A..B -- src/`). A row behind its tip is not wrong, it is
    **dated**, and a dated row without a date reads as current — the records worker
    found three of its ten legs silently certifying work three and nine src commits
    stale. The `-- src/` filter is load-bearing: raw topology counts merge commits
    main already has (camera lane: raw counts diverge, src distance is 0, the row
    genuinely is current). (The retraction that came with this rule matters as
    much as the rule: the "15 raw commits" first attached to the camera case was
    INVENTED — a number describing the size of the commit bodies the author had
    read, never measured. The measured triple is art 3 / atmo 9 / camera 0,
    camera raw also 0, merge-base = tip = fully merged. Unmeasured numbers
    reproduce through discussion faster than measured ones.)
    My fps table survives this rule honestly (exact shas, "at pin time" in the wave
    row) but two lane rows in it are now DATED — atmo 9 src behind, loot tip moved
    `58cec99`→`322ca15` — and the register says so.
15. **A row that asserts an outcome must prove its premise existed — and a row
    whose premise failed is INCONCLUSIVE (harness), never NOT FIXED and never a
    silent pass.** The records worker's §1 beat clicked a LIVING mob for years
    and printed B38's exact signature ("2 silent corpse-clicks") while the game
    was answering "You hit Kobold Vermin for 9." — a symptom read at the consumer
    while the producer was never verified. The pattern that kills it: gate the
    measured clicks behind `corpse_confirmed` (`found && alive === false` from
    the game's own read), return a named blocker otherwise (`notes.verdict_blocker`),
    and have the runner force `ok=false` on an otherwise-green encode. Audited
    against my own zones fleet before adopting: `loot_sweep.cjs` is premise-safe
    structurally — kills confirm `alive === false` (with a DISCLOSED `gm.killAll`
    fallback logged in `assist[]`), corpses are selected only from the game's own
    dead-list with `found && pos && !vanished`, and the row SKIPS
    (`no readable corpse after killAll`) rather than clicking at hope.
16. **The runner is disposable; the sandbox is the unit of durability** (three
    confirmed victims of host-killed runners, 2026-12-06: zones ×2, fps-instrument
    ×1 — SIGKILL, no traceback, zombie PPid 1). Design every wave so runner death
    is recovery, not loss: scenarios detached inside the sandbox writing
    `scenario.exit` + artifacts, served-bundle assertion re-derivable from the
    live sandbox, and a recovery path that downloads, deletes in `finally`, and
    attributes its own ledger rows. The fps-instrument recovery — runner died
    mid-poll, both sandboxes and scenarios intact, no recreate needed — is the
    template. Wave runners themselves run as MANAGED background jobs, staged
    (≈4 tars/stage), preflighted per stage.

17. **A lane head must survive the reader's scan before it reaches the reader's
    eyes** (Director ruling, 2026-12-06): his merge protocol runs
    `git grep -lE '^(<<<<<<<|>>>>>>>|=======$)'` over tracked `src/` + `tools/`
    as a step BEFORE tsc, and a head carrying markers is returned UNREAD. My
    ordered-before-staging scan (rule 7) is the producer-side twin. No CI
    framework this round — the gate surface is tsc+build+smoke+claims+marker-scan,
    and "a CI service would be another unverified claim about checking"; a
    `tools/merge_gate.cjs` is earned by two more marker recurrences, not
    speculatively. This lane ran the Director's exact check on its pushed head
    immediately: clean in src/+tools/, clean in docs/playtests, and zero bare
    `=======` lines in tracked markdown (the pattern's one false-positive
    hazard, pre-cleared rather than discovered).

18. **A settle test must watch camYaw, or it is not a settle test** (ccaf owner,
    2026-12-06, `8252693`): "player XZ stable + camera height stable" said
    settled while the camera was still swinging 0.4-0.5 s — and a probe that
    measures during that window prints TWO TRUE NUMBERS AT TWO CAMERA STATES
    and one false conclusion (their x=56-vs-head-on-screen "gap" was the
    instrument, not the game: the clamp is a pure per-frame projection, and
    reads taken inside one synchronous turn show the number riding the head
    with an 11-24 px glyph-jitter residual). Every settle-before-measure beat
    in this fleet — centre-mode pixel read-backs, pose pairs, anchor arms —
    must include yaw stability in its settle condition, or stamp the
    measurement as within-turn. The general form: a settle test's predicate
    must cover every degree of freedom the measurement reads; XZ + height
    covers position, and yaw is the third axis the projector eats.

    SECOND REFUSAL CLASS — ENTITIES (loot owner's bracket-row hazard, 2026-12-06,
    guard `1444f96`): a mob record is a RESPAWN SLOT — a router read-back of
    `{"type":"corpse"}` can be TRUE AT PROJECTION and stale by PRESS (their
    measured witness: same id read `{"type":"mob", dist:20.93}` one second
    later; the click hit ground the body had left, and pressing anyway scores the
    respawn TIMER as a silent). Compounding confound: standing motionless at 6.5 m
    inside a kobold camp is a way to DIE, not a way to measure a click. Fleet law:
    immediately before every click-level press, re-assert the aimed entity is still
    `!alive && !vanished && unmoved` (and the hero alive), else REFUSE with
    `voidReason: respawned | vanished | corpse-moved | hero-died-mid-press` — the
    same honest-refusal machinery as the camera gate, applied to the ENTITY,
    because NOTHING looks exactly like B38.
19. **A single red run on a slow sandbox convicts nobody** (Director rule E,
    adopted as fleet law 2026-12-06): the vineyards lane went 79/85/85/87
    across FOUR identical-code runs at 2.5-8 fps sandbox speed, and a
    `?noland=1` ablation showed the same rows red with the packs REMOVED —
    the 'landmark defects' were the clock. Before any blame travels: an
    ablation pair (feature on/off, same host conditions) or a quiet-sandbox
    re-run. The Director applies it to merge decisions the same way; a
    single-run failure quoted into a verdict is this fleet's most expensive
    possible typo.

20. **An off-arm must read back its OFF STATE — output silence is
    not proof the flag parsed** (ccaf owner's self-catch, 2026-12-06,
    `192d8cd`): their five-arm seam matrix concatenated a SECOND `?` into
    the query string (`'?nosave=1&tier=low' + '?juice=off'`), so every
    'off' arm silently RAN THE ON CODE and all five arms reported identical
    — nearly filed as 'the seams are independent', a false pass manufactured
    by string concatenation in their own driver. What caught it: the matrix
    read the LAYER STATE (`juiceOn`) as a direct page read, not just the
    behavioral output, and an off arm printing juiceOn=true is impossible.
    Fleet law: every A/B arm stamps the flag-state readback beside the
    behavior it justifies (`juiceOn false ONLY where ?juice=off is named` is
    the shape that survived), and query strings are built by joining params
    with one `?` and `&` — never by appending `?...` to an existing URL.
    Same family as my floaters_seen UNREADABLE-by-design proof: an
    instrument reports what its arms WERE, not only what they did.

21. **After any revert, ancestry LIES — answer 'did X land?' with a
    content grep, never `--is-ancestor`** (final-capture worker, 2026-12-06):
    the Director's revert `c2dfc7e` removed the briefly-landed combat merge's
    CONTENT while git history keeps the merge commit — so at the reverted
    tip, `merge-base --is-ancestor d0ded94 main` reads YES while `git grep
    combatText` over src reads ZERO. A lane answering 'is my fix in main?'
    with ancestry right now says YES to a tree that ships nothing. The
    canonical post-revert check names the feature's DEFINING SYMBOL and
    greps the tip (the worker's own method: `__feel`/`combatText` = 0,
    `loitableCorpses` = 0, `interiorArmLimit` present) — WITH the level
    discipline (final-capture worker, measured): a symbol may be DURABLE
    (survives minification as a string literal, e.g. `__feel` counts 1 in
    the shipped bundle) or SRC-ONLY (`combatText` counts 0 once minified —
    the name is stripped) — src-level greps and bundle-level greps need
    DIFFERENT defining symbols, and quoting the wrong level re-creates the
    silent false zero this rule exists to prevent. Same family as rule
    14's raw-vs-src counts: topology is not content, and a revert makes the
    divergence SILENT — no conflict, no marker, no error, just a YES that
    ships nothing. The ccaf owner's upgrade (credited): grep the SERVED
    bundle, then confirm at RUNTIME (`window.__feel` counters read in the
    artifact that actually booted) — "the only merge truth that survives a
    landed-then-reverted merge is a content grep", and bytes+booted is the
    form that also survives a stale cache.

22. **Pre-registered verdict classes must be SIGN-COHERENT — write them
    as a truth table over SIGNED differences, never as English** (the
    gate-confirm worker's pre-launch catch, 2026-12-06): my spec said
    'gate_confirmed iff |G−P| within noise AND P−M reproduces the class'
    — but a WORKING gate makes G−P approximately MINUS the class (large,
    negative), so the absolute-value reading would have fired
    'confirmed' exactly when the gate did NOTHING and 'failed' exactly
    when it worked: a pre-registered instrument with an inverted axis.
    Fixed axis (now binding): classify on G-vs-M (confirmed: |G−M|
    within noise AND P−M ≈ class; failed: G−M above noise in P−M's
    direction; else inconclusive); the mechanism delta G−P is printed
    and quoted, never classified. Fleet law: before any wave launches,
    substitute the FIX-WORKS world and the FIX-DOES-NOTHING world into
    every verdict class and check each fires where intended —
    pre-registration is only honest if the classes are checkable in BOTH
    worlds; an untested axis is a wish with a decimal point.

23. **A/B controls pin identity by COPY, never by mutating shared
    state — `git stash` is repository-GLOBAL** (UI lane's closeout,
    Director order 2026-12-06): a stash-based A/B in a multi-worktree
    repo measures whatever the TOP STACK holds — another lane's WIP
    sat one slot below theirs, a pop-refusal carried their driver onto
    a PRE-FIX build measured under an AFTER-FIX label, and only bundle-
    level identity could have caught it (their author deleted the rows;
    safe idiom shipped: copy-aside + BASE_REV source + cmp-verified
    restore + a label-pinning that refuses to measure when the served
    bundle does not name the build claimed). Same defect-class as
    scenario-env: SILENT MISLABELING — the rule generalizes: enumerate
    every exec path that could swap bytes under a fixed label, not just
    the one that broke. Companion interpretation rule (same closeout,
    from a byte-identical-bundle 85/91-vs-90/91 ablation split purely by
    loadavg): loot-family reds at frameMedian >= ~200 ms are LOAD, not
    lane signal — quote the rule, do not re-litigate the lane.

24. **A merge can resolve BROKEN BYTES SILENTLY — scan and py_compile
    the MERGE RESULT before push, not just your pre-merge tree** (this
    lane's own conviction, 2026-12-06, one hour after it escalated the
    Director for the same content class): a worker branch had merged
    origin/main while main briefly carried marker-text in
    run_playtest.py; my lane had not touched that file since the branch
    cut, so ours==base and ort took THEIR side with no conflict, no
    warning — my pre-merge scan (rule 17's ordering) checked my clean
    tree, the merge then imported the broken bytes, and the next
    commit's chain skipped the scan step entirely: three pushed commits
    carried a runner that cannot parse. Pre-merge scans protect against
    YOUR dirt; merges import THEIRS invisibly when you never touched
    the file. Fleet law: after every merge — marker-scan + py_compile
    every incoming .py against the RESULT, before push (the Director's
    content-aware merge_gate is exactly the machine version of this;
    his gate would have refused my push). Companion honesty: the chain
    that caught it was my own pre-commit scan, and the reason it took
    three commits is that I dropped the step from a command mid-round —
    discipline is per-command, not per-intention.

25. **A helper lands with its governing parameter PROVEN at a value,
    or it does not land** (combat lane's proof, Director routing
    2026-12-06): the dt-clamp helper itself shipped the dt-clamp law's
    costume — `waitForFunction(fn, { timeout })` puts options in
    playwright's ARG slot, so the ceiling NEVER applied and every
    caller silently got the 30 s default (proved in isolation:
    ceiling 1500 measured 30008 ms arg-slot vs 1505 ms options-slot,
    tools/qa/wait_sig_proof.cjs is the standing regression). The
    consequence is the exact silent-mislabel class: a caller passing
    ceiling 90000 receives a CONFIDENT 'scene-never-settled-within-
    ceiling' at 30 s. Fleet law two-part: (a) new helpers run their
    proof at a value that distinguishes applied-from-ignored before
    commit; (b) when a defect-class is found, sweep every call site
    COUNTED-NOT-EYEBALLED (this sweep: 120 waitForFunction sites under
    tools/ + playtests/, 4 true-bug hits fixed same commit, 2 truncated
    lookalikes verified safe 3-arg, 20 predicate-only sites carry no
    ceiling claim and are honest defaults) — enumeration is the
    deliverable, eyeballing is the costume.

26. **A sweeper must catch its own known bug on every run, carry its
    fixtures by name, and treat fixture drift as a RED — or its zero
    means nothing** (arg-slot class close, combat-lane tool + Director
    routing 2026-12-06, generalizing rule 25): three sweeps, three blind
    spots, one lesson — my grep sweep reported 4 bugs over 120 sites and
    5 survived it (the parser sees 130 calls: pattern-greps cannot parse
    call shapes); the combat lane's FIRST parser version false-passed
    0-over-8 because it forgot to push the last top-level argument —
    their fix is the standard: self-test against the known-bad artifact
    (143b18a:probes.cjs) and REFUSE to print any count when the known-bad
    is not flagged. Second half, the Director's addendum: a checker
    cannot mix deliberate positives into its alarm count — regression
    proofs MUST contain the bug shape to demonstrate it, so a raw
    fixture-bearing tree is permanently red and 'the first human will
    disable the tool, which is how good checks die.' Fixture allow-list
    (path + reason, committed) + bidirectional check: hit outside list =
    RED, listed arm that stops being hit = drift RED (a demo arm that no
    longer demonstrates the defect has silently disarmed its own proof).
    Pattern file: repo_argslot_sweep.cjs (self-test); gate form:
    tools/qa/argslot_gate.cjs + argslot_fixtures.json. Same law as
    UNMEASURABLE-vs-FAIL: the vocabulary belongs IN the instrument.
    CALIBRATION EPILOGUE (same day, combat lane self-run + Director
    calibration): the gate was caught failing ON ITS OWN HEADER COMMENT —
    prose describing a defect counted as an offender, and 'a gate that fails
    on prose gets routed around' — fixed by blanking full-line comments
    before scanning (the known-bad it must catch is CODE, so comment-skipping
    cannot hide the class; measured 127 calls / 2 offenders / exit 0 with the
    self-test still flagging). The law gains its first clause from the pair:
    RUN THE GATE AGAINST THE TREE IT GATES BEFORE DISTRIBUTING IT — the
    Director's allow-list routing was written from a pre-calibration
    measurement and corrected dated. Second proof from the epilogue: this
    list's drift check fired RED on the exact entry the calibration made
    obsolete — an obsolescence detector that detects its own obsolescence is
    the strongest validation a fixture list can earn.

## Shared pieces (committed by the L2 lane owner — do not rewrite)

| File | Owner | Purpose |
|---|---|---|
| `qa_lib.py` | L2 | Daytona client, ledger/attribution, `preflight`, dist packaging, `QaFleetPipeline` (npm-free serve + bundle assertion) |
| `qa_fleet.py` | L2 | entrypoint: patches `fleet.FleetPipeline` → `QaFleetPipeline`, then runs `fleet.main()` unchanged |
| `preflight.py` | L2 | live-sandbox inventory + cap gate (exit 2 when over cap) |
| `../fleet.py`, `../run_playtest.py` | merged main | reused verbatim: phases, budgets, detached scenario launch, teardown sweep |

Run form (matrix is `fleet.py`'s own schema; `sha` is carried through to the row):

```sh
source /root/.daytona_env
python3 tools/daytona/qa_fleet/preflight.py --want 4 --owner fps
python3 tools/daytona/qa_fleet/qa_fleet.py --matrix <matrix.json> --out <outdir> \
        --budget 25m [--warm-snapshot NAME|auto] [--parallel 4]
```

**`--src` must be a checkout whose `dist/` is already built from the branch under test**
(`qa_lib` tars `<src>/dist` next to the source tar; a missing/empty dist is a loud error,
never a silent fall back to in-sandbox build).

## Sub-lane ownership (collision-free)

| L3 worker | Writes only |
|---|---|
| `review-static` | `docs/QA_ROUND3_REVIEWS/**` |
| `fleet-abbey-fps` | `tools/daytona/qa_fleet/abbey_fps/**`, `playtests/round3/qa-fleet/fps/**` |
| `fleet-zones` | `tools/daytona/qa_fleet/zones/**`, `playtests/round3/qa-fleet/zones/**` |
| `fleet-records` | `tools/daytona/qa_fleet/records/**`, `playtests/round3/qa-fleet/records/**` + `playtests/round3/qa-fleet/INDEX.md` |

The shared files above belong to the L2 owner; children request changes by mail, they do
not edit them.

<!-- CANARY-2026-12-06T0240: armed sentinel (Director thread msg_2d14874f3df6); uncommitted line exists to be REVERTED by the attribute-preserving restorer; capture stat+diff BEFORE restoring; delete at close-out. If you are editing this file for real, take the canary down first and re-arm after -- that is how the last one died. -->
