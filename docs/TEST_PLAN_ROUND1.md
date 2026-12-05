# TEST PLAN — ROUND 1 ACCEPTANCE CATALOG (v1)
> Author: reviewer/QA. Consumers: `tools/round1_playtest.cjs` harness (3D team), human reviewer, `docs/REVIEW_ROUND_1.md`.
> Ground truth: `GAME_DESIGN_AND_PLAN.md` §11 bar · `LORE_AND_REFERENCES.md` §4–§8 · frozen `state/types.ts` BusEvents · `index.html` DOM ids · `cdp-visual-evidence` SKILL.md.
> Round-1 bar (design §11): **0 console/page/network errors · scripted walkthrough reaches L2+ with a real quest turn-in · ≥5 named shots · playtest.mp4 <10 MB · contact sheet · FPS telemetry · this plan executed test-by-test.**

## 0. Preconditions & shared harness contracts
- **Server**: `npm run build && npx vite preview --host 127.0.0.1 --port 4173` (boot_check default URL `http://127.0.0.1:4173/?headless=1`); verify HTTP 200 before T-A1. Dev-server variant `:5173` allowed but record URL in telemetry.
- **Browser**: SKILL.md §1 launch flags verbatim, viewport 1280×720. Listeners (`console`/`pageerror`/`requestfailed`) installed **before** `page.goto`.
- **Results**: `PASS | FAIL | SKIP(reason)`. Severity: **P0** blocker / **P1** major / **P2** polish. `[MANUAL-FALLBACK]` = scripted drive unreliable; human steps given.
- **Artifacts dir**: `playtests/round1/` — named shots listed per test + `playtest.mp4`, `contact_sheet.jpg`, `telemetry.json`, `report.md`.
- **S1 — universal event/FPS recorder** (install via `page.addInitScript` before goto; every C/D/E/F assertion reads `__rec`):

```js
await page.addInitScript(() => {
  window.__rec = { events: [], fps: [], t0: 0, phase: 'boot' };
  const ser = p => { try { return JSON.parse(JSON.stringify(p ?? null)); } catch { return String(p); } };
  const iv = setInterval(() => {
    const g = window.__game; if (!g?.bus) return; clearInterval(iv);
    window.__rec.t0 = performance.now();
    ['game.ready','game.phase','player.moved','target.changed','combat.swing','combat.hit',
     'combat.playerHit','combat.fight','rage.changed','health.changed','mob.died','mob.aggro',
     'mob.flee','loot.acquired','money.gained','xp.gained','levelup','quest.accepted',
     'quest.progress','quest.completable','quest.turnedIn','interact.npc','chat','ui.toggle',
     'death.released','sfx'].forEach(n => g.bus.on(n, p =>
      window.__rec.events.length < 20000 &&
      window.__rec.events.push({ n, t: +(performance.now()-window.__rec.t0).toFixed(1), p: ser(p) })));
    (function raf(now){ window.__rec.fps.push(now); requestAnimationFrame(raf); })(performance.now());
  }, 100);
});
```
- **S2 — movement helpers** (coords from `data/layout.ts`: spawn (−12,52) yaw π=facing north; Willem@gate (0,28); McBride@northDoor (0,−14); koboldCampA (−14,−72); mineEntrance (8,−95); southGate (2,104); vineyard (78,52); eagan (−12,−26)):

```js
const pos = () => page.evaluate(() => { const p = window.__game.player, e = window.__rec.events;
  if (p?.pos) return { x: p.pos.x, z: p.pos.z };
  for (let i = e.length-1; i >= 0; i--) if (e[i].n==='player.moved') return { x: e[i].p.pos.x, z: e[i].p.pos.z };
  return null; });
async function walk(ms, key='w', run=true){ if(run) await page.keyboard.down('Shift');
  await page.keyboard.down(key); await page.waitForTimeout(ms);
  await page.keyboard.up(key); if(run) await page.keyboard.up('Shift'); }
// CALIBRATE at spawn: walk(300); expect pos().z to DECREASE (north). If not, camera yaw is off:
//   RMB-drag to recentre (page.mouse.move(640,360).down({button:'right'}) … up) then re-calibrate.
```
- **S3 — swing-interval hook** (timestamps come from S1; bus callback signature is payload-only, per frozen types):

```js
const swingIvals = await page.evaluate(() => {
  const ts = window.__rec.events.filter(e => e.n==='combat.swing' && e.p?.source==='player').map(e => e.t);
  return ts.slice(1).map((t,i) => t - ts[i]); });
const med = a => a.length ? a.slice().sort((x,y)=>x-y)[a.length>>1] : -1;
```
- **S4 — pixel oracles** (ImageMagick): global flatness `convert SHOT -colorspace Gray -format "%[fx:standard_deviation]" info:` · terracotta px count `convert SHOT -fuzz 18% -fill '#ff00ff' -opaque '#b0503a' -crop 1280x400+0+120 +repage txt: | awk -F'[():,]' '$0~/ff00ff|255,0,255/{n++}END{print n+0}'` · sky crop std on `1280x140+0+0`.

## A. ENVIRONMENT (P0 gate — all fail-fast before B/C)
| ID | Title | Precondition | Driver script | PASS oracle | Sev | Artifact |
|---|---|---|---|---|---|---|
| T-A1 | WebGL2 renderer probe | page loaded, +2 s | SKILL.md §2 probe | non-null AND `renderer` contains `ANGLE` **and** `SwiftShader` (smoke-verified exact: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)`); substring match ok, version may differ | **P0** | telemetry.json.webglRenderer |
| T-A2 | Zero errors (running counter) | listeners pre-nav, entire run incl. §C/§G | passive collectors from SKILL.md §1 | `consoleErrors.length===0 && pageErrors.length===0 && failedRequests.length===0` at every checkpoint; any entry = P0 verbatim in report | **P0** | telemetry.json.errors |
| T-A3 | FPS ≥10 sustained (60-frame rolling) | S1 installed; 30 s idle after `game.ready` THEN 60 s scripted play (§C4–C9 = "play" window) | `const W=[]; for(let i=60;i<fps.length;i++) W.push(60*1000/(fps[i]-fps[i-60]));` split by `__rec.t0` phase bounds | mean(W_idle)≥10 && mean(W_play)≥10 && p10(W_all)≥6; also assert `__game.quality.grass===false` allowed (auto-quality fired) without failing | **P0** | telemetry.json.fps {idleMean, playMean, p10, windows[]} |
| T-A4 | Pixel content proof | after boot click | `page.screenshot` + S4 | gray std-dev >2 full-frame (boot_check oracle) AND sky-crop std >1.5 AND terracotta px ≥1500 (abbey in view) | **P0** | 01_spawn.jpg |
| T-A5 | Game boots to play phase | goto + `page.mouse.click(640,360)` | poll 30 s: `!!window.__game && __rec.events.some(e=>e.n==='game.ready') && some game.phase p==='play'`; `#boot-card` hidden/empty | all true within 30 s; `__northshire.version` non-empty logged | **P0** | telemetry.json.bootMs |
| T-A6 | Draw/material budget | play phase | `page.evaluate(()=>({calls:__game.renderer.info.render.calls, tex:__game.renderer.info.memory.textures, mats:(()=>{const s=new Set();__game.scene.traverse(o=>o.material&&([].concat(o.material).forEach(m=>s.add(m))));return s.size})()}))` | calls ≤140, textures ≤40, materials ≤24 (design §1 budget); exceed = warn-not-fail | P2 | telemetry.json.budget |

## B. WORLD VISUALS (screenshot id + PASS + FAIL example; machine px oracle from S4 + eyeball checklist)
| ID | Shot | PASS criteria (machine **AND** eyeball) | FAIL example | Sev |
|---|---|---|---|---|
| T-B1 | `01_spawn.jpg` | **Machine**: T-A4 all-pass. **Eyeball**: abbey tower in upper-third, horizontally centered ±15%; ≥3 distinct terracotta roof masses; cobble texture (grey-warm, px near `#9a968c`) under player at lower-center; sky gradient visible above fog line (top crop not flat); two oak silhouettes framing path — hero comp of `abbey_valley_aerial.jpg` (lore §7) | black/flat frame (std ≤2) = **P0**; tower missing/off-frame; player standing on green with no path; sky band uniform single color | **P0** |
| T-B2 | `08_valley_river_east.jpg` | face east (walk `d` ~2 s at gate, or RMB-orbit ~90°): blue-ish water band (px near sky-blue/`#718FB7` blend) east of road, bridge stones; px-count of water hue >800 | no river visible from gate area; river rendered as flat sky-colored mirror band with zero foam/ripple variance (crop std ≤1.5) | P1 |
| T-B3 | `07_minimap_hud.jpg` | minimap canvas 150×150: getImageData lum std >5, green px present (`#4a7a2e`±), white player-arrow px cluster ≥8 near center; gold ring (CSS `conic-gradient`/gold rgb >200,>150,<120 at ring radius) or bezel visible; 'N' glyph visible | minimap = uniform disc (std ≤2); ring absent (hard black circle); label missing | P1 |
| T-B4 | `02_abbey_facade.jpg` (walk to plaza (0,20) shoot N) | tower ~25 m reads tall over ~40 m nave (height ratio ≥0.55 of building mass); rose window disc visible; stone px near `#bcc2c8`±30; lancets visible; roof px count ≥4000 | abbey reads as single grey box; roof grey not terracotta; tower shorter than nave ridge | P1 |
| T-B5 | `03_dialogue_willem.jpg` | dialogue panel visible, portrait frame, ivory-on-brown text; `!` marker bobbing over Willem visible through; cobble+gate fence underfoot | dialogue = transparent-black rectangle with invisible text (contrast: computed text color vs bg delta >80 lum) | P1 |
| T-B6 | `04_quest_log.jpg` | `L` opens parchment panel: gold quest title, objective line w/ counter, reward block, Accept/Complete buttons visible | panel opens empty/0 quests after accepting 2 (tracker/log desync) | P1 |
| T-B7 | `05_combat_kobold.jpg` | kobold silhouette readable <20 m **with candle cue** (small bright/green-yellow sprite px near head, ≥15 px); hostile red nameplate over head; floating white dmg digit visible | kobold is a brown smudge, no candle; no nameplate; no combat text during swings | P1 |
| T-B8 | `06_levelup.jpg` | golden pillar/ring FX over player (gold px in player screen region ≥200), 'Level 2!' toast text readable | silent level-up: HUD number changes, zero FX | P1 |
| T-B9 | `09_vineyards_defias.jpg` (if L4 reached) | ≥3 parallel trellis rows visible SE; red barn mass; river between road and vineyards; Defias red-bandana specks | vineyard = empty field; rows radial/chaotic; no water crossing en route | P2 |
| T-B10 | `10_endcard_gate.jpg` (if L5) | south gate w/ 2 guards + blue banners; end-card text 'Goldshire awaits' or `game.phase==='endcard'` overlay | walking off map edge into void instead of gated exit | P2 |

## C. GAMEPLAY LOOP — scripted walkthrough (P0 spine C1→C9; steps are also the §5 lore "opening 5 minutes")
| ID | Step | Precondition | Driver script (exact) | PASS oracle (reads `__rec` / DOM) | Sev | Artifact |
|---|---|---|---|---|---|---|
| T-C1 | Spawn camera correct | after T-A5 | no input 2 s, shoot | `__rec` last `player.moved` pos within spawn (−12,52)±3 m; camera→player dist 3–12 m & yaw ≈π (`__game.camera.position` vs player pos via evaluate); frame = T-B1 | **P0** | 01_spawn.jpg |
| T-C2 | Walk & turn feel | C1 | `walk(4000)` north | z decreased ≥20 m; ≥5 `player.moved` events with `moving:true`; then `keyboard.press('a')` 400 ms → x changed; no errors | P1 | telemetry posTrail |
| T-C3 | Camera orbit/zoom | C1 | RMB-drag: `mouse.move(640,360); mouse.down({button:'right'}); mouse.move(840,360,{steps:10}); mouse.up({button:'right'})`; wheel: `page.mouse.wheel(0,-240)` | camera yaw (from `camera.position`−player atan2) changed ≥20°; distance changed & clamped 3–12 m; no terrain clipping (no dark ground band in shot) | P1 | — |
| T-C4 | Reach Willem, marker + interact | after C2 calibration | walk north in 1.5 s hops until pos z∈[22,34] && \|x\|<8 (cap 25 s); face Willem; `keyboard.press('e')` (fallback `f`, fallback right-click at his screen px) | `interact.npc {npcId:'willem'}` fired AND `#dialogue` not `.hidden` AND innerText contains `Deputy Willem` AND `strapped your belt on tight` (verbatim lore §5) | **P0** | 03_dialogue_willem.jpg |
| T-C5 | Accept *A Threat Within* | C4 | `page.click('#dialogue >> text=Accept')` (fallback `page.click('text=Accept')`) | `quest.accepted` event fired (id resolves to Classic 783 — assert quest title in chat/text, id string logged); tracker `#quest-tracker` text contains `McBride`; chat `quest` line present | **P0** | 04_quest_log.jpg |
| T-C6 | Quest log open/close | C5 | `keyboard.press('l')` → wait 800 ms, shoot → `l` again | `#quest-log` hidden-class toggles both ways (`ui.toggle` event); innerText contains `A Threat Within` + objective `Marshal McBride` | **P0** | 04_quest_log.jpg |
| T-C7 | Turn in to McBride → branch unlocks | C5 | walk `w` ~5 s to (0,−14)±6; interact (`e`); dialogue contains `Another volunteer`; `page.click('#dialogue >> text=Complete')` | `quest.turnedIn {xp:40}`; next dialogue/`!` offers kobold branch (`kobold_camp_cleanup` accepted next: `quest.accepted` #2 fired) ; harp/coin sfx: `sfx` event or chat chime logged | **P0** | 03b_mcbride_turnin.jpg |
| T-C8 | Kill loop: target→swing→mob.died→loot | C7 | walk N to campA (−14,−72) (~18 s in hops, re-calibrate at ridge road); `keyboard.press('Tab')` (≤45° target); walk to ≤4 m; `keyboard.press('1')`; if no swing in 2 s press `3` (Heroic Strike); loop Tab+attack until `mob.died` count ≥8 or 120 s | `target.changed` non-null; `combat.swing source:'player'` events ≥24 total; `combat.hit` amounts >0; `mob.died {kind:'kobold_vermin'}` ≥8; corpse loot: right-click corpse px → `loot.acquired` or `money.gained` ≥1 event **[MANUAL-FALLBACK]**: human clicks 2 corpses, logs copper in report | **P0** | 05_combat_kobold.jpg |
| T-C9 | Progress→completable→**Level 2** | C8 | after 8th kill: `keyboard.press('l')` shoot; then back to McBride (walk S ~14 s) → `e` → `Complete` → Accept *Investigate Echo Ridge* if offered | `quest.progress {have:8, need:8}` seen; `quest.completable` fired; `quest.turnedIn {xp:170}`; `levelup {level:≥2}` fired **and** `#levelup-fx` lost `.hidden` within 500 ms of it; XP text T-F3 still regex-valid | **P0** | 06_levelup.jpg |
| T-C10 | Continuous video of C1–C9 | whole run | SKILL.md §5 CDP screencast start→stop bracketing §C | `playtest.mp4` exists, `ffprobe` duration ≥90 s or ≥90 frames at computed real fps, size <10 MB, contact sheet built (SKILL §7) | P1 | playtest.mp4, contact_sheet.jpg |

## D. COMBAT FEEL
| ID | Title | Driver script | PASS oracle | Sev | Artifact |
|---|---|---|---|---|---|
| T-D1 | Swing cadence ≈2.0 s (Classic) | during C8 run S3; require ≥8 player swings | `swingIvals.length≥6 && med(swingIvals) ∈ [1500, 2500] ms` && no two <300 ms (double-fire bug); rage never >max on `rage.changed` | **P0** | telemetry.json.swing {medianIv, samples} |
| T-D2 | Kobold aggro line "You no take candle!" | first hit on a vermin fires it (lore §5/§9 mandatory) | an event with `(n==='mob.aggro' && p.kind startsWith 'kobold' && /candle/i.test(p.line))` OR `(n==='chat' && /You no take candle!/i.test(p.text))` — exact substring `no take candle` | **P0** | telemetry.json.events + 05_combat shot bubble |
| T-D3 | Floating combat text | C8 mid-fight: `page.evaluate(()=>document.querySelector('#floaters').childElementCount)` every 250 ms while swinging | >0 children within 500 ms of a `combat.hit`; own-damage span computed color white-ish (r,g,b all ≥230); taken-damage differs (not required) | P1 | 05_combat_kobold.jpg |
| T-D4 | Level-up FX trigger | hook at C9: poll `#levelup-fx.className` on `levelup` (from `__rec.t`) | `.hidden` removed for ≥1 s after `levelup`; screenshot T-B8 gold px ≥200 in player region | P1 | 06_levelup.jpg |
| T-D5 | Flee line + defensive aggro rule | kill 1 vermin to <25% HP, don't pre-attack any mob before it | `mob.flee {line:/Yiieeeee|me run/i}` for a kobold; **and** zero `mob.aggro` events with `kind:kobold_*` prior to first player `combat.swing` (aggro-0 law, lore §6) | P1 | telemetry events excerpt |
| T-D6 | Ability hotkeys 1–6 react | in combat, press `2`(Charge)/`3`/`5` with rage available | each press either `combat.swing`/`combat.hit` change, or chat "not enough rage" — never a pageerror, never dead-silent (no event within 1 s = fail) | P2 | — |

## E. QUEST CHAIN — 12 × (accept? counters? turn-in?)
T-E1 (P0, Round-1 required rows shaded steps = reachable by §C): chain smoke = rows 1–2 turn-in proven in C7/C9. Harness rule: **never hardcode internal ids** — resolve quest → id from first `quest.accepted`; key assertions off `quest.progress.payload.counter`; log actual counter strings into telemetry. Gate check (P2): with level<4, Willem dialogue must NOT offer Brotherhood/Milly; with level<5, no Report/Garrick/Skirmish.
| # | Quest (Classic id) | Giver npcId | Accept probe | Counter key (regex) × need | Turn-in npcId | Bus signature required for PASS | XP assert | Sev |
|---|---|---|---|---|---|---|---|---|
| 1 | A Threat Within (783) | `willem` | C4/C5 | `interact:mcbride|turnin:mcbride` ×1 | `mcbride` | accepted→progress/interact→completable→turnedIn | 40 | **P0** |
| 2 | Kobold Camp Cleanup (7) | `mcbride` | dialogue offer after 1 | `kill:kobold_vermin` ×8 | `mcbride` | 8× progress, have→need | 170 | **P0** |
| 3 | Investigate Echo Ridge (15) | `mcbride` | offered post-2 | `kill:kobold_worker` ×10 | `mcbride` | same | 250 | P1 |
| 4 | Skirmish at Echo Ridge (21) | `mcbride` | needs L5 | `kill:kobold_laborer` ×8 | `mcbride` | same + reward-choice radio in log | 450 | P2 (SKIP if <L5) |
| 5 | Eagan Peltskinner (5261) | `willem` | `!` at gate, go Eagan (−12,−26) | `interact:eagan` ×1 | `eagan` | accepted→interact→auto/turnedIn | 85 | P1 |
| 6 | Wolves Across the Border (33) | `eagan` | after 5 | `loot:tough_wolf_meat` ×8 | `eagan` | loot events feed have; corpse loot **or** auto-tag on `mob.died kind:*wolf*` — log which | 170 | P1 |
| 7 | Brotherhood of Thieves (18) | `willem` | L4 gate | `loot:red_burlap_bandana` ×8 | `willem` | same (Defias across river, vineyard 78,52) | 360 | P2 |
| 8 | Bounty on Garrick Padfoot (6) | `willem` | L5 + 7 | `kill:garrick_padfoot` or `loot:garricks_head` ×1 | `willem` | Garrick killable, thug companion present (2 mobs shack 112,60) | 340 | P2 |
| 9 | Milly Osworth (3903) | `willem` | L4 gate | `interact:milly` ×1 | `milly` | walk NE wagon (20,−18) | 35 | P2 |
| 10 | Milly's Harvest (3904) | `milly` | after 9 | `loot:.*harvest.*|interact:.*crate.*` ×8 | `milly` | **crates spawn only on accept** — verify 8 interactable crate px/clusters appear in vineyard after accept | 180 | P2 |
| 11 | Grape Manifest (3905) | `milly` | after 10 | `deliver:grape_manifest|interact:neals` ×1 | `neals` (bell-tower base (4,−4)) | dialogue text `Light bless` on turn-in | 360 | P2 |
| 12 | Report to Goldshire (54) | `mcbride` | L5 + ≥2 branches done | `travel:south_gate` ×1 | self→**end card** | cross southGate (2,104) → `game.phase==='endcard'` + 'Goldshire awaits' text; wide trigger (no softlock) | 230 | P2 |
Round-1 minimum = rows 1–2 PASS, rows 3/5/6 attempted (P1 attempt-or-SKIP with reason; do NOT fail Round-1 on L4/L5 rows).

## F. HUD FIDELITY (selectors = index.html ids; lore §8 binding)
| ID | Title | Driver | PASS oracle | Sev |
|---|---|---|---|---|
| T-F1 | Elements exist + geometry | after `game.ready`: evaluate `getBoundingClientRect` for `#player-frame #target-frame #buff-row #minimap-wrap #quest-tracker #chat-log #action-bars #xp-bar #bag-bar` | all non-zero rect; minimap-wrap right edge within 30 px of 1280 & top<200; action-bars center x∈[540,740], y>620; chat x<60, bottom>660, width∈[24%,44%] vw | P1 |
| T-F2 | No overlaps | same rects | intersect(minimap-wrap, quest-tracker)=∅; bag-bar∩action-bars=∅; xp-bar above action-bars (not covering) | P2 |
| T-F3 | XP text format | `page.evaluate(()=>document.querySelector('#xp-bar').closest? [...document.querySelectorAll('#xp-bar,#xp-bar *')].map(e=>e.textContent).find(t=>/XP:\s*\d+\/\d+/.test(t)) : null)` after first `xp.gained` | match `/^.*XP:\s*\d+\/\d+.*$/` (Classic `XP: 152772/188020` style); values increase on `xp.gained.total` | P1 |
| T-F4 | Minimap content + zoom | T-B3 px probe + click `+`/`−` (DOM btns if present else canvas coords ~right edge) | std>5 & green & white arrow; after zoom-click, canvas center 60-px-window px-diff >10% between clicks | P1 |
| T-F5 | Zone label exact | `page.textContent('#zone-label')` | `=== 'Elwynn forest'` (lowercase f, no period, exact) | P2 |
| T-F6 | Hostile nameplate color | Tab-target a mob, evaluate `getComputedStyle(document.querySelector('#nameplates > *')).color` | `rgb(255, 46, 46)` ±12/channel; text contains level prefix + mob name; friendly NPC has **no** nameplate | P1 |
| T-F7 | `!`/`?` markers | before accept: `#markers` has element w/ textContent `!`, computed color yellow-ish (r≥230,g≥180,b≤110); after 8 kills & approaching McBride: a `?` marker exists | both present at times above; marker absent over questless units (no `!` spam) | P1 |
| T-F8 | Chat channel colors | read `#chat-log` spans post-accept | quest-channel line color `rgb(255, 240, 0)` ±15; system line red-ish `r>200,g<110`; ≥1 line per event class (quest/loot/combat) | P2 |
| T-F9 | Tooltip palette **[MANUAL-FALLBACK]** | hover a bag slot / world unit; script hover flaky | bg computed `#20142a`±20, gold border `#c9a13c`, ivory text `#f0e6c8`; human confirms | P2 |

## G. PERFORMANCE / STABILITY
| ID | Title | Driver | PASS oracle | Sev |
|---|---|---|---|---|
| T-G1 | 60 s AFK soak | after boot: zero input 60 s | zero new errors since T-A2 checkpoint; `__game` alive; no `death.released`; then continue | P1 |
| T-G2 | Memory drift | sample `performance.memory.usedJSHeapSize` t0/t+30s/t+60s (if API present) | drift <+30% or <+40 MB; log unconditionally to telemetry (info, never hard-fail v1) | P2 |
| T-G3 | Long-path walk, no softlock | spawn → N mine (hold `w` 20 s + corrections, cap 90 s, verify progress >2 m per 5 s) → S-gate (2,104) ±15 m within 120 s | pos reaches both waypoints (log posTrail), no errors, no stuck-loop (progress watchdog), guards exist at gate (≥1 `guard` entity or banner px) **[MANUAL-FALLBACK]**: human WASD run, logs path | P1 |
| T-G4 | Reload persistence sanity | `page.reload()`, rerun T-A5 | boots clean again (localStorage Save must not break boot); errors still 0 | P2 |

## APPENDIX 1 — `report.md` findings schema (harness + human both fill)
```yaml
run:
  round: 1
  date: "YYYY-MM-DD"
  buildCommit: "<git rev-parse HEAD>"
  url: "http://127.0.0.1:4173/?headless=1"
  webglRenderer: "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)"
  fps: { idleMean: 0, playMean: 0, p10: 0, sampleMs: 60 }
  errors: { console: [], page: [], network: [] }
  counters: { kills: 0, questsTurnedIn: [], levelReached: 0, swingMedianMs: 0 }
findings:
  - id: R1-001
    test: T-C6            # catalog id
    severity: P0           # P0|P1|P2
    result: FAIL           # PASS|FAIL|SKIP
    skipReason: ""
    title: "quest log fails to reopen with L"
    repro: |
      1. boot + click canvas  2. accept A Threat Within  3. press l (closes)  4. press l again
    expected: "#quest-log loses .hidden"
    actual: "stays hidden; ui.toggle {open:false} twice"
    evidence: [playtests/round1/04_quest_log.jpg, telemetry.json#events.t=41200]
    visualNote: "eyeball: panel parchment OK but empty list"   # required for any B/F test
```
## APPENDIX 2 — Untestable in headless v1 (honest list + nearest proxies)
| Not testable | Proxy used/required |
|---|---|
| Audio output quality/mix | proxy: `AudioContext.state==='running'` after click-gesture; count `sfx` bus events at accept/turn-in/levelup (expect ≥1 each); zero audio pageerrors; `[MANUAL-FALLBACK]` human listen pass w/ headsets |
| Feel-of-camera beyond numbers | proxies: default dist 6 m±1.5 & 15°±8 depression at spawn (T-C1); orbit responds (T-C3); no ground clipping in ≥4 shots |
| Font aesthetics (FRIZ-subset vs Georgia fallback) | proxy: `document.fonts.check('12px <family>')` logged; HUD `getComputedStyle` font-family string in telemetry |
| Desktop-GPU smoothness | not proxyable; report FPS as SwiftShader-only, desktop claim forbidden |
| Mouse cursor affordances, haptics, fun | eyeball checklist rows in §B + human round notes |
## APPENDIX 3 — Rollup
**P0 tests: 16** (T-A1–A5, T-B1, T-C1, C4, C5, C6, C7, C8, C9, T-D1, T-D2, T-E1 rows 1–2). Round-1 = PASS iff all 16 P0 PASS (P2/SKIP-with-reason never block), all P1 have a result row, ≥5 named shots, contact sheet, video <10 MB, telemetry.json complete. Harness prints one line per test id in `report.md` table + findings blocks per Appendix 1.
