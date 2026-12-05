# Review Evidence Index — Round-1/Round-2 Harness Runs

Machine: 1× SwiftShader (headless chromium, WebGL2), viewport 1280×720, renderer `ANGLE … SwiftShader`. **Host load average 73–84 at sample time** → FPS/wall-clock-derived results are **inadmissible** per the Director's measurement-integrity ruling; load-independent pixel/DOM/event findings stand.

Oracle-by-oracle verdicts, exit-code semantics, the `results.json` schema, B26, and the measurement-clock partition are all in **[`HARNESS_READINESS.md`](./HARNESS_READINESS.md)**. This file indexes the actual artifacts.

## Runs (all under `playtests/`, committed except `frames/`)

| dir | what | exit | notes |
|---|---|---|---|
| `harness_dry/` | full 49-row run on the delta build | `FAIL(P0 x5)` (1) | 21 named shots + 8 safety shots, `contact_sheet.jpg`, 8.4 MB `playtest.mp4`, `results.json`/`telemetry.json`/`report.md` |
| `harness_b2/` | **gate-baseline run** (merge of `origin/main` a391123-generation + this lane's B2 work; `?nosave=1` boot, `save=enforced`) | `FAIL(P0 x5)` (1) | first GEOMETRIC B2 verdict: T-V3 hero camera 1.19 m from the 3.6×1.5 m NORTHSHIRE slab, 63 % of frame, 100 % of lower third, `inFrontOfTower=true` (`results.json→tests[T-V3].data`); 7.9 MB video, contact sheet, `12_b2_sign_pose.jpg` shows the loom |
| `harness_b3/` | 4-pose T-V3 + plane attribution verification (`?nosave=1`, pre-gate code — deliberately: it isolates the geometry change) | `FAIL(P0 x4)` (1) | every sign slab now NAMED (`abbey_13`, `blockade_1`, `props_7/8/9/10`) with `player`/`camDist`/`center` per observation; B2-band pose: 67 % frame, 100 % lower third, **derived worst band player z ≈ 20.4–21.5**; new capture rig (14 m approach) puts the board at 2 % — hero frame finally honest; its T-V1 frames are ALSO death screens (second reproduction of HARNESS-15) |
| `harness_b4_sab/` | **HARNESS-15 negative test** (`--sabotage-death`: re-kill loop via shipped damage seam) | `FAIL(P0 x10)` (1) + console line `sabotage-death: capture gate TRIPPED` | 14 `death-state-capture-*` P1 findings in `results.json→harnessNotes`, T-A7 FAIL (release refused → row fails honestly), every graded capture flagged — the guard is proven to fire, so its silence elsewhere means something |
| `harness_b4/` | full 55-row gated run: death-state gate + T-A7 + pose-rule stills + survivability | `FAIL(P0 x4)` (1) | **first-ever ALIVE mine measurement: σ=28.6 mean=22 % PASS with eyes agreement — B3 was the death overlay all along**; `05_combat_kobold.jpg` `revivedDuringCapture:true` (the gate revived the wolf-killed player, then captured); 23/23 graded shots carry `uiState` ledgers, 0 deadState; T-V3 B2-band still FAIL (66 % frame, worstPlayerZ 20.4–21.5); chamber rows UNMEASURED (avatar-unreachable, named); T-D7 UNMEASURED at L1 (auto-arms at L2) |
| `harness_b2_sab/` | B26 negative test **re-proven on the gate build** | `UNMEASURABLE` (2) | tests=0, `tapAttached:false, rafFrames:7` (decoupling holds), `save=enforced`, `sabotageTap:true`, proof shot |
| `harness_sabotage/` | **B26 negative test** `--sabotage-tap` | `UNMEASURABLE` (2) | catalog NOT walked; `report.md` + `results.json` carry the 4 precondition checks + measured values; `00_unmeasurable_abort.jpg` is the proof screenshot |
| `harness_v2/` | B26 authoritative run (precondition PASS) | see `report.md` | reproduces the table; oracle-throws now surface as `UNMEASURED`, P0-UNMEASURED ⇒ `INCONCLUSIVE` |

`results.json` in each dir is machine-readable (`wow-round-results/1`); `round2 --diff-round1 <dir>` diffs two runs.

## Key screenshots (`harness_dry/`), full-res 1280×720

| file | shows | verdict tie-in | σ (0–255) / mean |
|---|---|---|---|
| `00_hero_vista_abbey_plaza.jpg` | abbey-plaza hero vista (T-V1 healthy control) | T-V1 PASS here | 58.8 / 0.38 |
| `01_spawn.jpg` | spawn hero shot | T-A4/T-B1 PASS | 37.2 / 0.23 |
| `02_abbey_facade.jpg` | abbey facade — **reads flat / low stone-mass** | **T-B4 FAIL — game defect** (cf. B2/B4/B7) | 23.9 / 0.25 |
| `03_dialogue_willem.jpg` | Willem offer dialogue + `!` | T-C4/T-B5 PASS | 48.1 / 0.27 |
| `03b_mcbride_turnin.jpg` | McBride turn-in | T-C7 PASS | 29.8 / 0.27 |
| `04_quest_log.jpg` | quest log — **no Accept/Complete/Abandon control** | **T-B6 FAIL — game defect** | 65.7 / 0.36 |
| `05_combat_kobold.jpg` | kobold combat — **nameplate ivory not red; near-black frame** | **T-F6 FAIL**; T-V1 near-black | 16.2 / 0.09 |
| `06_levelup.jpg` | post-combat (level not reached) | T-B8/T-C9 gated by combat | 16.1 / 0.08 |
| `07_minimap_hud.jpg` | minimap + HUD | T-B3/T-F4 PASS | 36.9 / 0.24 |
| `08_valley_river_east.jpg` | east river/bridge (water present) | T-B2 PASS | 35.2 / 0.33 |
| `10_endcard_gate.jpg` | south-gate (low level, no endcard) | T-B10 (level-gated) | 15.2 / 0.08 |
| `11_mine_entrance.jpg` | Echo Ridge mine — **near-black portal** | **T-V1 FAIL — catches B3** | **12.2 / 0.06** |

Aggregate contact sheets: `contact_sheet.jpg` (named shots), `contact_sheet_shots.jpg`, `frame_strip.jpg`. AFK/telemetry safety shots: `safety_1_t8s.jpg … safety_8_t190s.jpg`.

## Video
`harness_dry/playtest.mp4` — 8.4 MB (< 15 MB budget; crf-escalated), H.264 yuv420p, ~400 s playback, 1600 captured screencast frames. ffprobe-verified by T-C10.

## B26 negative-test proof (`harness_sabotage/`)
- `00_unmeasurable_abort.jpg` — the frame at the moment the harness refused.
- `results.json` → `precondition`: `recPresent:true, tapAttached:false, eventCount:0/3, rafFrames:4/3, saveIsolation:"NOT-ENFORCEABLE"`, `pass:false`, reasons `["bus tap not attached … sabotaged","only 0 bus events … need 3"]`.
- `report.md` — the refusal table (each check's required vs measured) proving WHICH leg fell over.
- **Read together these prove the guard trips** (sabotaged run) AND the normal run passes (`harness_v2` log: `precondition PASS (events=13 rAF2s=4 tap=true)`), i.e. B26 is closed-on-evidence.

## Game defects with evidence (load-independent — these stand)
1. **Abbey low stone-mass** — `02_abbey_facade.jpg`, T-B4 (281 stone px <800). Relates B2/B4/B7.
2. **Quest-log missing Accept/Complete/Abandon control** — `04_quest_log.jpg`, T-B6.
3. **Echo Ridge mine near-black** — `11_mine_entrance.jpg`, T-V1 (σ 12.2 / mean 0.06). Catches B3.
4. **HUD text sub-legible at 1280×720** — T-V2: HUD fonts 9.5–10.5 px, target-frame & nameplate contrast Δ0.5 (ivory-on-ivory). Catches B9.
5. **Hostile nameplate ivory (rgb 240,230,200) not red** — `05_combat_kobold.jpg`, T-F6.
6. **Quest chat line red (255,77,74) not yellow** — T-F8. Relates B18.

## B2 geometry evidence (`harness_b3/`) — std is BANNED for this defect

Per the Director's reopening of B2 (his own false pass: the lettered `NORTHSHIRE` plane defeats σ —
lettering drives std UP), the B2 verdict comes **only** from the T-V3 geometry row:

- Four first-class poses, worst-observation-wins: hero-capture rig (moved to the 14 m approach —
  rig moved, **not** the sign), B2 band `teleport(0,22)` (camera at z≈29.25 = 0.83 m past the board;
  `camDist` 7.4 means the player is **not** the camera — B40), approach-14 m, and the actual spawn.
- `results.json → tests[T-V3].data.observations[]`: per-pose `player`, `camera`, `camDist`, per-plane
  `center`, identity label and derived `playerBand` (worst-coverage player z band). No std anywhere.
- Every plane is attributed to a call site — see the **B2 plane register** in
  [`HARNESS_READINESS.md`](./HARNESS_READINESS.md) (`Abbey.ts:303`, `Dressing.ts:525` ×2, `River.ts:271`).
- If the sign's material/texture signature disappears the row prints **NOT-ENFORCEABLE … require eyes** (`notEnforceable:true` in results.json) — the diff prints `NEEDS EYES 👁 (not a fix)`, never `FIXED ✅`. (dated per rule 8d: verified against `report.cjs:427` at c5cef7f — re-run the diff on a flagged row rather than trusting this sentence.)

## Not-game / environment (do NOT read as defects)
- T-A3 FPS, T-C2 walk displacement, T-C8/C9 combat-count, T-D1 swing cadence, T-E1 row-2, T-G3 long-walk — all load-coupled at 73–84 (inadmissible) or clock-caveated (wall vs sim). See the *Measurement clocks & admissibility* table in `HARNESS_READINESS.md`.


## Instrument-history annotation — the `NEAR-BLACK` → `FLAT-CONTRAST` rename (2026-12-06)

Every `NEAR-BLACK` verdict recorded in `playtests/harness_{b2,b3,b4,v2,dry}/` graded a frame that
was genuinely dark (mean 6–14 %), so the flag was right AND the noun was right for every shipped
artifact — those records stay exactly as written. The noun was only ever wrong in potential: the
falsifier's synthetic `xc:gray50` sample (mean 50 %, σ 0) proved the floor fires on flat BRIGHT
frames too, where "NEAR-BLACK" would be a false claim about the artifact. From this commit the
floor prints `FLAT-CONTRAST` and keeps the numbers in the row (`σ`, mean, void-black), so a later
reader quoting an old `NEAR-BLACK` row is quoting the same floor under its older name — visible
history, named replacement, `discriminator_history` precedent per the Director's ruling.

Same ruling extended to T-V4's reason string (2026-12-06): the prefix is BRANCH-AWARE — when the
mean floor trips, the row keeps the word `near-black` (true of the frame; T-V4 answers a
black-hole question), and only when σ alone trips on a bright frame does it print
`flat-contrast:`. The falsifier carries noun-pins (dark frames must print
`near-black:`, gray50 must print `flat-contrast:`; the suite prints its own pin count — this
paragraph will not, per the least-verified-number rule) so the noun can never rot back to lying
about the frame it graded.

## Census readings measured, not debated (main@0071eab, tier_census.cjs over a static main build)

| boot | card tier | placed | visible (walked) | visibleNaive | trisVisible | hidden groups |
|---|---|---|---|---|---|---|
| `?tier=low` locked | low | 80 | 80 | 80 | 11,680 | 0 |
| `?tier=minimal` locked | minimal | 53 | 53 | 53 | 6,804 | 0 |
| adaptive @ ~2 s | full | 98 | 98 | 98 | 13,498 | 0 |
| adaptive @ ~35 s | minimal | 98 | **53** | **98** | 6,804 | **11 named packs** |

Resolution of the "poseFacts.forma.visible is the naive reading" note: the census's ancestor walk is
load-bearing and was never naive — at adaptive-35 s it reports the effective 53 / 6,804 while a
mesh-flag-only count says 98, because `FormaProps` toggles `.visible` on the pack-root GROUP
(`obj` is the pack) and 11 named groups go hidden while every mesh's own flag stays true. The 80/80
quoted against a 53-effective session was (a) a synthetic fixture inside `tests_decision_pins.cjs`,
not a card, and (b) two governor states compared across time — the Director's own take-the-census-
at-boot rule. `visibleNaive` now rides the card permanently so no future artifact needs this debate. Decision-pin fixtures are now SENTINEL values (111/222/3333/4444) with a printed vintage note — a fixture that reuses a live census number can be quoted as truth, and was; sentinels make that structurally impossible (2026-12-06). Claim scope, per the Director's residual check: fixture emissions; the suite header's 80/53/98 tuple is quoted history that self-labels as such — kept for grep value under the same ruling as the falsifier legacy row.
