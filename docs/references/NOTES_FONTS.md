# NOTES_FONTS — HUD Font Stack & CSS Recipe (close-out by Explorer-Q)

Date: 2026-12-05. Inputs actually inspected this pass: `docs/references/fonts/FONTLOG.txt`,
`OFL-NOTICE.md`, `MANIFEST.sha256` (`sha256sum -c` → **all OK**), `make_subset.sh`,
`make_preview.py`, `preview_sheet.png` (viewed), and all 8 `*-subset.woff2` **name tables read
with fontTools** (family/style names below are from the binaries, not guessed). `du -b` sizes
below are the real files on disk. FRIZ QUADRATA remains unused everywhere (proprietary —
`OFL-NOTICE.md`).

**Real embedded families** (name table ID 1/2): `Northshire Display` SemiBold(600)/Bold(700)
· `Northshire Text` Regular(400)/SemiBold(600) · `Northshire Uncial` Regular(usWeight 500) ·
`Northshire Gothic` Bold(700) · `Northshire Parchment` Regular(400)/Italic(400).

---

## 1. Final stack recommendation

| Role | Family (file) | Why |
|---|---|---|
| **Headers / every title** | `Northshire Display` — Cinzel 600 + 700 (`cinzel-subset.woff2`, `cinzel-heavy-subset.woff2`) | Best FRIZ-Quadrata substitute available under OFL: engraved Roman caps, and its lowercase are **small-cap forms** (x-height 600 vs cap 700, FONTLOG) → typing "Quest Log" directly reproduces Blizzard's big-initial+small-caps title look with zero CSS tricks. |
| **Body / chat / all numbers** | `Northshire Text` — EB Garamond 400 + 600 (`eb-garamond-subset.woff2`, `-600-`) | Humanist serif legible at 13–15 px; subset keeps **lining TABULAR figures** (all 480/1000 advance) → this face must own XP counters, quest counts, chat timestamps so digits never jitter. |
| **Quest-log section heads** | `Northshire Uncial` — MedievalSharp (`medievalsharp-subset.woff2`) | Warmer/medieval than FRIZ (weaker match — used sparingly as flavour on "Description/Rewards" heads; preview rows 2 & 5 prove both variants so the team can choose). |
| **Parchment flavour accents** | `Northshire Parchment` — IM FELL Roman+Italic (`imfell-subset.woff2`, `-italic-`) | 15th-c ink-splat texture = authentic "written on parchment"; **legibility floor ≈ 13 px** and dark ink on light parchment ONLY (preview row 6). Optional — it is the biggest file. |
| **Occasional flavour** | `Northshire Gothic` — Grenze Gotisch 700 (`grenze-gotisch-subset.woff2`) | Level-up banner / tavern sign only (preview row 8). Not in the core chain. |

Core shipping set = 5 files (both Cinzel, both EB Garamond, Uncial). Gothic + Parchment = optional
flavour; drop them if budget bites.

## 2. Dev CSS recipe — ready for `src/ui.css` (Vite dev: served from repo root)

Measured colours come from `make_preview.py` (which measured `hud_experience_bar.jpg` /
`hud_quest_log.png`): gold `#F0C020`, header gold `#D29D56`, quest yellow `#FFFF00`,
parchment body `#FFF4C8`, XP grey `#A6A6A6`, objective grey `#A09A8A`, XP-bar blue `#0C4296`,
parchment `#C9A86A` / `#967442`, zone label `#F0EBD8`.

```css
/* ============ DEV @font-face (paths under docs/references/fonts/) ============ */
@font-face{font-family:'Northshire Display';font-weight:600;font-display:swap;
  src:url('/docs/references/fonts/cinzel-subset.woff2') format('woff2')}
@font-face{font-family:'Northshire Display';font-weight:700;font-display:swap;
  src:url('/docs/references/fonts/cinzel-heavy-subset.woff2') format('woff2')}
@font-face{font-family:'Northshire Text';font-weight:400;font-display:swap;
  src:url('/docs/references/fonts/eb-garamond-subset.woff2') format('woff2')}
@font-face{font-family:'Northshire Text';font-weight:600;font-display:swap;
  src:url('/docs/references/fonts/eb-garamond-600-subset.woff2') format('woff2')}
@font-face{font-family:'Northshire Uncial';font-weight:500;font-display:swap;
  src:url('/docs/references/fonts/medievalsharp-subset.woff2') format('woff2')}
/* optional flavour: */
@font-face{font-family:'Northshire Gothic';font-weight:700;font-display:swap;
  src:url('/docs/references/fonts/grenze-gotisch-subset.woff2') format('woff2')}
@font-face{font-family:'Northshire Parchment';font-style:normal;
  src:url('/docs/references/fonts/imfell-subset.woff2') format('woff2')}
@font-face{font-family:'Northshire Parchment';font-style:italic;
  src:url('/docs/references/fonts/imfell-italic-subset.woff2') format('woff2')}

/* ============ Classic typography traits, applied ============ */
:root{
  --hud-gold:#F0C020; --hud-gold-dim:#D29D56; --hud-yellow:#FFFF00;
  --hud-body:#FFF4C8; --hud-xp:#A6A6A6; --hud-obj:#A09A8A; --hud-zone:#F0EBD8;
  --outline:1px 1px 0 #000,-1px 1px 0 #000,1px -1px 0 #000,-1px -1px 0 #000; /* 1px black plate */
}
/* 1 · zone label over minimap (preview row 1) */
#zone-label{font:600 20px 'Northshire Display';color:var(--hud-zone);
  letter-spacing:.03em;text-shadow:var(--outline);font-variant:small-caps}
/* 2 · window titles: big initial + small caps happen NATURALLY in Cinzel's
      small-cap lowercase — type Title Case, add nothing (preview row 2) */
.window-title{font:700 22px 'Northshire Display';color:var(--hud-gold);
  letter-spacing:.04em;text-shadow:var(--outline)}
/* 3 · XP bar text: lining TABULAR digits, centred, 1px outline (preview row 3) */
#xp-text{font:400 15px 'Northshire Text';font-variant-numeric:lining-nums tabular-nums;
  color:var(--hud-xp);text-shadow:var(--outline);letter-spacing:.02em}
/* 4 · quest tracker (preview row 4) */
#quest-tracker .q-title{font:600 16px 'Northshire Display';color:var(--hud-yellow);
  letter-spacing:.02em;text-shadow:var(--outline)}
#quest-tracker .q-obj{font:400 14px 'Northshire Text';color:var(--hud-obj);text-shadow:var(--outline)}
/* 5 · quest-log right pane (preview row 5) */
#questlog .q-name{font:700 20px 'Northshire Display';color:var(--hud-gold-dim);
  letter-spacing:.03em;text-shadow:var(--outline)}
#questlog .q-section{font:500 17px 'Northshire Uncial';color:var(--hud-gold-dim);text-shadow:var(--outline)}
/* 6 · quest body on parchment (preview row 6): NO outline, warm ink-white on #C9A86A */
#questlog .q-body{font:400 15px 'Northshire Text';color:#4A3312;line-height:1.35}
/* flavour alt (≥13px, dark ink on parchment ONLY): */
#questlog.flavoured .q-body{font-family:'Northshire Parchment';color:#3C200A}
/* 7 · chat: no outline on dark HUD bg, per-channel colour, tabular nums (preview row 7) */
#chat{font:400 14px 'Northshire Text';font-variant-numeric:lining-nums tabular-nums}
#chat .loot{color:#40B840} #chat .system{font-weight:600;color:var(--hud-gold)}
/* 8 · optional level-up banner (preview row 8) */
#levelup-banner{font:700 30px 'Northshire Gothic';color:var(--hud-gold);
  letter-spacing:.02em;text-shadow:var(--outline),0 0 12px #F0C02088}
```

Rules distilled from `preview_sheet.png`: **every element on a busy/dark backdrop gets the 1px
black four-corner text-shadow plate** (rows 1–5, 8); **parchment & chat never get an outline**
(rows 6–7). Headers get +0.02–0.04em tracking; counters get `tabular-nums`. IM Fell below 13px
degrades into ink-splat noise — floor it at 13px, parchment only. Cinzel numerals are wide and
"inscribed" — fine for the big level-up readout, too wide for the XP bar (preview row 3 proof).

## 3. Production embedding (`dist:`) — base64 inline one-liner

One `@font-face` per subset, the woff2 inlined as base64 (woff2 is already brotli-compressed,
so **do not gzip the CSS and expect the fonts to shrink** — base64 always costs +⅓):

```bash
# the ONE-liner pattern, e.g. for the primary header face:
printf "@font-face{font-family:'Northshire Display';font-weight:600;src:url(data:font/woff2;base64,%s) format('woff2');}\n" \
  "$(base64 -w0 docs/references/fonts/cinzel-subset.woff2)" >> dist/fonts.inline.css
```

Size math from the actual `du -b` file sizes (b64 = ⌈raw/3⌉×4):

| File | raw (B) | base64 (B) |
|---|---:|---:|
| cinzel-subset.woff2 | 10 928 | 14 572 |
| cinzel-heavy-subset.woff2 | 10 968 | 14 624 |
| eb-garamond-subset.woff2 | 22 624 | 30 168 |
| eb-garamond-600-subset.woff2 | 24 924 | 33 232 |
| medievalsharp-subset.woff2 | 11 424 | 15 232 |
| grenze-gotisch-subset.woff2 | 10 300 | 13 736 |
| imfell-subset.woff2 | 37 728 | 50 304 |
| imfell-italic-subset.woff2 | 35 912 | 47 884 |
| **core 5 (both Cinzel + both EBG + Uncial)** | **80 868** | **107 828 ≈ 105 KiB** |
| core 5 + Gothic | 91 168 | 121 564 ≈ 119 KiB |
| **all 8** | **164 808** | **219 748 ≈ 215 KiB** |

Recommendation: inline the **core 5 (≈105 KiB b64) into the single CSS bundle** — zero extra
requests, one font line per face, fits any sane dist budget. IM Fell (≈98 KiB b64 for both)
is the budget hog: ship it only if the parchment flavour pass survives review, and then keep it
as a separate lazy `<link>` or file URL, not inline. Whatever ships, OFL obligations (§5) ship
with it as text files — negligible size.

## 4. Classic typography traits → our implementation map

| Trait seen in Classic HUDs | Our CSS |
|---|---|
| All-caps/small-caps engraved titles, oversized initial | Cinzel's built-in small-cap lowercase; type Title Case; `letter-spacing:.03–.04em` |
| 1px black outline on ALL world/HUD labels (readable on anything) | four-corner `text-shadow` plate var `--outline` |
| Yellow quest names, grey objectives, gold system text | `#FFFF00 / #A09A8A / #F0C020` (measured, make_preview.py) |
| Tabular XP digits `XP: xxx/xxx` centred in blue bar | EB Garamond + `lining-nums tabular-nums`, `#A6A6A6` on `#0C4296` |
| Serif chat, per-channel colours, no outline | EB Garamond 14px on dark panel |
| Quest parchment = dark ink serif, no outline | dark `#4A3312`/`#3C200A`, IM Fell optional italic for "lore voice" |

## 5. Licence summary (all SIL OFL 1.1; verified texts in `originals/OFL-*.txt`, `sha256sum -c` OK)

| Derivative (shipped) | Source design © | RFN status | Notes |
|---|---|---|---|
| Northshire Display ×2 | Cinzel — © 2020 The Cinzel Project Authors | no RFN | renamed per OFL-FAQ; kern/mark/ccmp/locl kept |
| Northshire Uncial | MedievalSharp — © 2011 wmk69 | RFNs "MedievalSharp", "NovaRound" **removed from derivative name table** | must never be re-referenced by that name |
| Northshire Text ×2 | EB Garamond — © 2017 The EB Garamond Project Authors | no RFN | tabular lining digits intentional |
| Northshire Parchment ×2 | IM FELL English — © 2010/2007 Igino Marini | RFN "IM FELL English Roman/Italic" **removed** | reduced reading charset |
| Northshire Gothic | Grenze Gotisch — © 2020 The Grenze Gotisch Project Authors | no RFN | wght 700 instance |
| ~~Friz Quadrata~~ | Frank Grimm & Klaus Hella (Letraset/URW) | **proprietary — NOT downloaded, NOT shipped, NOT referenced** | per OFL-NOTICE.md |

OFL shipping conditions (per `OFL-NOTICE.md`, condition 2): ship (1) the referenced
`*-subset.woff2`, (2) `OFL-NOTICE.md` (or a credits line linking to it), (3) matching
`originals/OFL-*.txt`, (4) `FONTLOG.txt`. Reproducibility: `./make_subset.sh && python3
make_preview.py` (fontTools 4.69.1, brotli 1.2.1); integrity via `MANIFEST.sha256`.

## 6. Caveats

- Subsets carry the HUD charset only (printable ASCII + nbsp © ® ° · × dashes curly quotes • … ™;
  IM Fell reduced further) — never render world names with exotic Unicode in these faces;
  fallback stack: `'Northshire Text', 'EB Garamond', Georgia, serif`.
- `preview_sheet.png` is proof-of-recipe rendered with the *actual* woff2s; compare any CSS
  change against it and the two measured HUD stills before shipping.
- MedievalSharp embeds as usWeight 500 (its OS/2), not 400 — the CSS above uses `font-weight:500`.
- Nothing new fetched this pass; all claims trace to files on disk. No git operations performed.
