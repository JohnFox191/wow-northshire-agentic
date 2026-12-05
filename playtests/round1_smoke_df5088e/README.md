# playtests/round1_smoke_df5088e

Harvested artifacts for the **smoke wave at `df5088e`** (run 1 + gap-fill run 2). Full write-up:
`docs/QA_SMOKE_DF5088E.md`.

- `contact_sheet.jpg` — 12 key captures. `lighting_gm_hours12.jpg` is the **visual proof of the new
  P1 regression**: it is what `__WOW_DEBUG__.gm.setTimeOfDay(12)` produces, and it is midnight, not
  noon. Compare with `lighting_noon.jpg` (the canonical `world.setTimeOfDay(0.5)` lever).
- `pair_ffd78fc_vs_df5088e.jpg` — 2-wide, 4 tall. **Left column is `ffd78fc`, right column is
  `df5088e`**; rows are spawn/spawn, abbey hero, mine interior, bridge water-side. The df5088e
  spawn cell is `boot.jpg` because this wave had no `video_spawn` scenario. W1c is a draw-call
  flattening, so the honest expectation is "no visible difference" — and that is what this sheet
  shows, which is itself the point: −17 rendered draw calls bought nothing visible and nothing
  measurable in frame rate.
- Directories are keyed by scenario, so run 2's passing `abbey_plaza`/`bridge_shot` captures are the
  ones kept (same commit, same poses); run 1's throws are recorded in the doc instead.
- No video scenario ran in this wave (smoke = regression detection), so there is no `playtest.mp4`
  here. Round 1's recordings remain in `playtests/round1_interim/`.
