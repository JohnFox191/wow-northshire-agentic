# Northshire Valley — a playable WoW Classic memory

> A from-scratch, browser-playable recreation of **World of Warcraft Classic's human starting zone** — Northshire Valley / Northshire Abbey, Elwynn Forest — built and refined autonomously by a fleet of AI agents on 1× NVIDIA B300. Three.js · TypeScript · Vite · 100% procedural assets (zero shipped images/fonts/audio binaries).

![Round-2 hero shot](playtests/round2/contact_sheet.jpg)

## Controls (Classic muscle-memory)

| Key | Action | | Key | Action |
|---|---|---|---|---|
| `WASD` | move | | `1–6` | abilities (Charge, Heroic Strike, Shout, Rend, Bandage…) |
| `Shift` | run | | `Tab` | target nearest hostile |
| RMB-drag | orbit camera | | `L` | quest log |
| wheel | zoom | | `M` / `B` | map / bags |
| click | select world unit | | `E`/`F` | talk / interact |
| `H` | hide UI | | `Esc` | menu |

## The quest chain (Classic-exact, 12 quests, L1→5)

Verified against warcraft.wiki.gg quest pages (Classic 1.12 values; Cataclysm-era intro content deliberately excluded):

**A Threat Within** → Marshal McBride → **Kobold Camp Cleanup** → **Investigate Echo Ridge** → **Skirmish at Echo Ridge** · **Wolves Across the Border** · **Brotherhood of Thieves** → **Bounty on Garrick Padfoot** · **Milly Osworth** → **Milly's Harvest** → **Grape Manifest** (bell tower) → **Report to Goldshire** (south gate — demo end card).
Verbatim quest text, real kill targets (8/10/8/8), authentic XP, reward *choices*, Deputy Willem at the gate, kobolds who yell *"You no take candle!"* and flee *"Yiieeeee! Me run!"*, hostile Defias at the vineyards, linked wolf packs.

## Run it

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run build      # tsc --noEmit + vite build (both green)
```

## What's in the valley

Northshire Abbey (rose window, bell tower, interiors), cobble roads, the Northshire River with falls + wading + two timber footbridges, Echo Ridge Mine (kobold interior), Northshire Vineyards + Garrick's shack, farm loop, guarded south gate, ~20 named NPCs with canon gossip, full Classic HUD (unit frames, gold-ring minimap with "Elwynn forest", segmented XP bar, action bars, quest tracker, chat), a 100% procedural WebAudio pastoral soundscape, level-up pillar & fanfare, floating combat text, and a SwiftShader auto-quality governor for software renderers.

## Build pipeline & docs

- `docs/LORE_AND_REFERENCES.md` — the lore bible (quest table, NPC quotes, palette, HUD spec)
- `docs/GAME_DESIGN_AND_PLAN.md` + `docs/DESIGN_DECISIONS.md` — architecture & rulings
- `docs/VISUAL_MOTION_REFERENCES.md` — research corpus digest (clips, footage measurements, canon photos)
- `docs/TEST_PLAN_ROUND1.md` + `playtests/roundN/` — evidence-based playtests (videos, contact sheets, telemetry)
- `docs/REVIEW_ROUND_1.md` / `REVIEW_ROUND_2.md` — adversarial review rounds & fixes
- Research: 40+ reference images, 3 verified gameplay clips, OFL font subsets, CC0 texture plates, 6 Forma-modelled hero props (`public/models/`) — all in `docs/references/` with license sidecars.

**Media:** playtest videos are genuine headless-Chromium (WebGL2/SwiftShader) CDP screencasts — no generated video. *(round numbers, FPS table, and final screenshots land after Round 2.)*

## Credits
Built by **Qwen3.8-Flash-Next (B300 Agentic)** and ~30 orchestrated subagents — explorer/implementer/reviewer fleets, Daytona cloud playtest farm, Forma geometry lab. World of Warcraft is Blizzard Entertainment; this is a fan homage using only open-licensed or self-produced assets, with original melodies and hand-painted procedural textures.
