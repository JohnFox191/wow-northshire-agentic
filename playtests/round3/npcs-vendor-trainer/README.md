# Round 3 evidence — `npcs-vendor-trainer`

Lane: `lore-quests-npcs` → **Brother Danil's wagon, Llane Beshere's yard, the provisions tray,
NPC say-chatter, the militia patrols.**

This directory is the measurement, not the claim. Everything in it was produced by
`drive.cjs` running in a Daytona sandbox against the exact bundle this branch builds.

## How it was produced

```bash
source /root/.daytona_env
DAYTONA_API_KEY=$DAYTONA_KEY QA_DIST_DIR="$PWD/dist" \
  python3 tools/daytona/qa_fleet/qa_fleet.py \
    --matrix playtests/round3/npcs-vendor-trainer/matrix.json \
    --src "$PWD" --out /tmp/opencode/l3d-final --parallel 1
```

`tools/daytona/qa_fleet` builds nothing in the sandbox: it uploads this branch's `dist/`, serves it
with `python3 -m http.server`, and **refuses the row unless the served `index.html` and bundle hash
match the dist it uploaded**. `telemetry.json → provenance` repeats that check from inside the page
(`served_bundle` vs `/app/dist/assets`). A row whose `provenance.match` is not `VERIFIED` is
inadmissible, full stop.

`playtests/round3/npcs-vendor-trainer/local_probe.sh` is the same driver against a local preview;
it exists to shake out driver bugs and is stamped `provenance.match = "local-preview"` so nobody
confuses its screenshots with this evidence.

## What each file proves

| File | The thing a stranger can check in it |
|---|---|
| `telemetry.json` | 67 rows, each `name/ok/data`. `checks[]` carries the numbers, not adjectives. |
| `01_danil_wagon.jpg` … `03_after_buy_purse_and_bag.jpg` | the merchant window: canon stock and prices, the purse line in the window frame agreeing with `#bag-bar .money`, and the purse/bag after two 25 copper buys |
| `04_unaffordable_row_and_refusal.jpg` | Small Brown Pouch (5 s) dimmed to `.poor` with a red price, and the chat refusing the purchase — the purse was short because the shop had just been paid, not because a debug seam said so |
| `05_sell_pane_gray_junk.jpg`, `06_quest_item_refused.jpg` | quarter-price sell rows for Candle-Singed Pelt / Small Wooden Hammer, and Tough Wolf Meat listed as *Not for sale — the Abbey asked for this one* |
| `07_eating_wellfed_health.jpg`, `08_after_keyq_eat.jpg` | the labelled provisions tray (`Provisions · Q`) with the Well Fed pip, health climbing faster than plain regeneration |
| `09_simple_letter_accepted.jpg` … `14_simple_letter_turnin.jpg` | the Simple Letter (wiki id 3100) accepted at McBride, Llane's rank ladder with the level-4 Heroic Strike gate, and the turn-in |
| `15_npc_chatter.jpg` | a `says:` line from an NPC's own gossip, in the chat log |
| `16_militia_patrol.jpg` | one of the three new militia loops mid-stride |
| `17_bandage_rank2_heal.jpg`, `18_rend_rank2_tick_trained.jpg` | the trained numbers: one deterministic Bandage heal, and the Rend trace with Auto-Attack switched off |
| `playtest.mp4` | buy → eat → train, 1280×720, `-c:v libx264 -crf 28 -pix_fmt yuv420p`, under 10 MB |
| `contact_sheet.jpg` | the above at a glance |

## Two readings worth arguing with

* **The bleed** (`rend_tick_*`): the hero switches **Auto-Attack off with the action-bar toggle
  (`Digit6`)** *before* taking the target, then the kobold's own hp record is sampled every half
  simulated second. Rank 1 measures 3 a second, rank 2 measures 5 (`Combat.ts:686`
  `dotDmg = 3 + abilityRankBonus.rend`). Earlier drafts of this measurement were wrong in ways the
  traces recorded: standing and swinging measured the weapon, and stepping 21 m away put the mob
  back into `wander`, where the bleed stops ticking.
* **The food** (`wellfed_trickle_beats_plain_regen`): the regeneration baseline is taken *before*
  the bread, and the window is measured with room under the ceiling, because out-of-combat regen at
  Level 3 is already ~4.1 health a second and a saturated trace measures nothing.

## Driver bugs this evidence was paid for

Each of these was found by the driver and fixed in `src/`, not papered over in the assertions: the
trade pane had no geometry and stood at `y=-141`, off-screen and unclickable; *Sell All Junk* sold
the hero's entire food stack; the provisions tray was drawn on top of the chat log; the trade pane
buried Llane's turn-in button; and Dialogue's Complete button only exists after the quest row is
clicked (`Dialogue.ts:102`).
