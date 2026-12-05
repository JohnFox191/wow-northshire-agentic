# Audit — `tools/gameplay_smoke.cjs` tri-state as shipped (main @ c1af75c)

**Verdict: the third state cannot become a FAIL (fixed properly), but it can still become a
PASS.** The coercion was inverted, not removed, and `main` has a live instance today.

## What is right

- `check()` puts the state **in the data** (`ok/fail/unmeasurable`), the aggregation uses
  `r.fail === true` (never `!r.ok`), the fps row is `null` with a reason naming the opt-in,
  counts are self-describing (`pass/fail/unmeasurable/total/admissible/fps_admissible`), the
  console line says `N/M ADMISSIBLE checks passed · K UNMEASURABLE`, and `process.exit` is
  driven by `fails.length` only. My negative test
  ([`tools/tests_smoke_tristate.cjs`](../tools/tests_smoke_tristate.cjs)) runs the **real
  extracted `check()`** and passes: (a) `null ⇒ unmeasurable:1, exit 0`; (b) `false ⇒ exit 1`;
  (c) the legacy `!r.ok` aggregation fed the SAME rows reports 2 failures where the shipped one
  reports 1 failure + 1 UNMEASURABLE — the divergence is printed, so the tri-state is an
  instrument, not a claim.

## What it still gets wrong

1. **Phantom fourth state ⇒ silent PASS.** `state` is derived as "anything that is neither
   `true` nor `false` is UNMEASURABLE", but the DATA row marks `unmeasurable: ok === null` only.
   A call site that passes `undefined` (omitted predicate), a string, a number, or a non-empty
   array produces `{ok:false, fail:false, unmeasurable:false}` — the console *prints*
   UNMEASURABLE while `admissible = total − unmeas` counts it **as a pass**. The probe feeds
   `undefined`, `"The Abbey Courtyard"`, and `0`: all three aggregate as PASS, 0 unmeasurable.
2. **The bug is live in the file.** `check('zone label follows the player', await
   page.evaluate(() => (document.getElementById('zone-label') || {}).textContent))` passes a
   **string** — the check has no predicate at all, has never asserted anything, and shows up in
   the baseline counts as one of the "85/85 admissible". A truthy label always "passed"; an
   absent label would print UNMEASURABLE and still count as admissible.
3. **Two sources of truth for one row.** `state` (console) and `fail/unmeasurable` (JSON) are
   computed by different rules and can disagree on the same object — an auditor reading the
   console gets a different story than the JSON counts.
4. **Minor:** the crash-path JSON is `{error, results}` — no counts keys at all — so a consumer
   that parses `pass/fail/unmeasurable` after a crash gets `undefined`, the exact "absent field
   read as nothing" shape this whole exercise exists to prevent.

## Recommended one-line hardening (keeps the happy path untouched)

```js
const third = ok !== true && ok !== false;   // null AND undefined AND any non-boolean
results.push({
  name, ok: ok === true, fail: ok === false, unmeasurable: third, state,
  reason: third ? (opts.reason || `NON-TRISTATE ok=${typeof ok}:${String(ok)} → UNMEASURABLE, not PASS`) : '',
  ...
```

plus give the zone-label check its missing predicate (`=== 'The Abbey Courtyard'` where that is
the expected zone). Run `node tools/tests_smoke_tristate.cjs --strict` afterwards: the phantom
assertion flips green and stays green.

**Reproduce:** `node tools/tests_smoke_tristate.cjs [path-to-gameplay_smoke.cjs]` — exit 0 on
the required properties, exit 2 (NOT-ENFORCEABLE, loudly) against a pre-tri-state target rather
than certifying an instrument that is not there, `--strict` to gate the hardening.


## RESOLVED — the hardening shipped, and the probe was blind to it until today

The recommendation was ADOPTED and shipped at **d0723e1** (GAME-ACC1) in a form stronger than my
one-liner: a single derived boolean pair (`isPass/isFail/isUnmeasurable`), `WARN` on any non-boolean
`ok`, `admissible = pass + fail`, the aggregation **exits 2 if the buckets stop partitioning**, and a
built-in `SMOKE_SELFTEST=1` negative test driving true/false/null/undefined/'Elwynn Forest' through
the REAL check(). Era history measured with `git log -S`: era 1 = f673909, era 2 = d0723e1. (My
original audit cited c1af75c as the era-1 ship — that turned out to be a DOCS commit; a version
guard's citation is blame-able, not remembered, and the probe's refusal now keys on instrument
PRESENCE, not history.)

**The probe's own lesson:** driving it against post-merge main, my era-1-only detector REFUSED the
hardened file — a guard written against the era it was born in goes blind on an improved instrument
and reports NOT-ENFORCEABLE for the very hardening it recommended: the round's field-drop class
wearing a detector's clothes. `tools/tests_smoke_tristate.cjs` is now two-era (era 1: (a)(b)(c) +
strict-gated phantom diagnostic; era 2: (a)(b)(c) + phantom-zero as first-class assertion (d),
enforced without --strict). Matrix re-run green: era2 strict=0, era1 plain=0, era1 strict=1 (hole),
pre-instrument refusal=2, and main's embedded SMOKE_SELFTEST passes (legacy reading printed beside:
would have reported pass=4 of 5 with 2 phantom greens).
