#!/usr/bin/env python3
"""
make_preview.py — renders `preview_sheet.png`, a visual proof of the HUD
typography recipe using the *actual* shipped WOFF2 subsets in this folder.

Run after make_subset.sh:   python3 make_preview.py
Needs: Pillow (PIL). Output is for human review only — never shipped.

Each row mirrors a real HUD element and the exact CSS treatment proposed in
NOTES_FONTS.md (fill colour, 1 px black outline, tracking), so the sheet can
be compared 1:1 against docs/references/hud_experience_bar.jpg and
docs/references/hud_quest_log.png.
"""
from PIL import Image, ImageDraw, ImageFont
import os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "preview_sheet.png")

W, H = 1280, 860
PANEL = (30, 27, 23, 255)        # #1E1B17 — Classic window frame brown-black
STRIP = (43, 38, 32, 255)        # #2B2620 — inset strip
GOLD = (240, 192, 32, 255)       # #F0C020 — measured title gold
GOLD_DIM = (210, 157, 86, 255)   # #D29D56 — measured header gold
YELLOW = (255, 255, 0, 255)      # #FFFF00 — measured quest-name yellow
IVORY = (255, 244, 200, 255)     # #FFF4C8 — measured parchment body white
GREY = (166, 166, 166, 255)      # #A6A6A6 — measured XP text fill
OBJ_GREY = (160, 154, 138, 255)  # objectives grey
OUTLINE = (0, 0, 0, 255)
BAR_BLUE = (12, 66, 150, 255)    # measured XP bar blue
PARCH = (201, 168, 106, 255)     # parchment
PARCH_DK = (150, 116, 66, 255)

CINZEL = os.path.join(HERE, "cinzel-subset.woff2")
CINZEL_H = os.path.join(HERE, "cinzel-heavy-subset.woff2")
MEDIEVAL = os.path.join(HERE, "medievalsharp-subset.woff2")
GRENZE = os.path.join(HERE, "grenze-gotisch-subset.woff2")
EBG = os.path.join(HERE, "eb-garamond-subset.woff2")
EBG600 = os.path.join(HERE, "eb-garamond-600-subset.woff2")
IMFELL = os.path.join(HERE, "imfell-subset.woff2")
IMFELL_IT = os.path.join(HERE, "imfell-italic-subset.woff2")

img = Image.new("RGBA", (W, H), PANEL)
d = ImageDraw.Draw(img)
y = 14


def caption(text):
    global y
    f = ImageFont.truetype(EBG600, 13)
    d.text((18, y + 2), text, font=f, fill=(126, 118, 104, 255))
    y += 20


def row(text, font, size, fill, stroke=1, bg=None, tracking=0.0,
        smallcaps=False, height=46, x0=26):
    """Draw one sample row. `tracking` adds extra px between glyphs,
    `smallcaps` mimics Blizzard's 'big first letter + smaller caps' titles."""
    global y
    if bg:
        d.rounded_rectangle([14, y, W - 14, y + height], 4, fill=bg)
    f = ImageFont.truetype(font, size)
    f_small = ImageFont.truetype(font, int(size * 0.82))
    x = x0
    for i, ch in enumerate(text):
        use = f
        if smallcaps and i > 0 and ch.isalpha():
            use = f_small
        d.text((x, y + (height - size) // 2 - (2 if smallcaps else 0)), ch,
               font=use, fill=fill, stroke_width=stroke, stroke_fill=OUTLINE)
        x += d.textlength(ch, font=use) + size * tracking
    y += height + 8
    return x


# --- 1. minimap zone label ---------------------------------------------------
caption("1 · ZONE LABEL (over minimap) — Cinzel 600 · 20px · #F0EBD8 · 1px black outline · tracking +0.03em")
row("Northshire Valley", CINZEL, 20, (240, 235, 216, 255), 1, STRIP, 0.03, height=40)

# --- 2. window title, Blizzard small-caps ------------------------------------
caption("2 · WINDOW TITLE — Cinzel 700 · 22px · #F0C020 · small-caps (first glyph full size, rest 82%) · outline 1px")
row("Quest Log", CINZEL_H, 22, GOLD, 1, STRIP, 0.04, smallcaps=True, height=42)
caption("   · same treatment, MedievalSharp (warmer/more medieval, weaker FRIZ match)")
row("Quest Log", MEDIEVAL, 22, GOLD, 1, STRIP, 0.03, smallcaps=True, height=42)

# --- 3. XP bar numerals ------------------------------------------------------
caption("3 · XP BAR — EB Garamond 400 · 15px · #A6A6A6 fill · 1px black outline · TABULAR lining figures (no jitter)")
d.rectangle([14, y, W - 14, y + 26], fill=BAR_BLUE, outline=(0, 0, 0, 255))
f = ImageFont.truetype(EBG, 15)
txt = "XP: 152772/188020"
tw = sum(d.textlength(c, font=f) for c in txt) + 15 * 0.02 * len(txt)
xx = (W - tw) / 2
for c in txt:
    d.text((xx, y + 4), c, font=f, fill=GREY, stroke_width=1, stroke_fill=OUTLINE)
    xx += d.textlength(c, font=f) + 15 * 0.02
y += 34
caption("   · Cinzel 600 numerals (wider, more 'inscribed' — good for the big level-up readout, too wide for the bar)")
row("XP: 152772/188020", CINZEL, 15, GREY, 1, STRIP, 0.02, height=30)

# --- 4. quest tracker --------------------------------------------------------
caption("4 · QUEST TRACKER — Cinzel 600 16px #FFFF00 title / EB Garamond 14px #A09A8A objective + count")
row("Wolves Across the Border", CINZEL, 16, YELLOW, 1, STRIP, 0.02, height=32)
row("Kobold Vermin slain: 0/10", EBG, 14, OBJ_GREY, 1, STRIP, 0.0, height=28)

# --- 5. quest log right pane -------------------------------------------------
caption("5 · QUEST LOG TITLE + SECTION HEADERS — Cinzel 700 small-caps gold / MedievalSharp section heads")
row("A Threat Within", CINZEL_H, 20, GOLD_DIM, 1, PARCH_DK, 0.03, smallcaps=True, height=38)
row("Description", MEDIEVAL, 17, GOLD_DIM, 1, PARCH_DK, 0.02, smallcaps=True, height=32)

# --- 6. body text on parchment ----------------------------------------------
caption("6 · BODY / QUEST TEXT — EB Garamond 400 15px #FFF4C8 (primary) vs IM FELL English 15px (flavour alt)")
body = ("Deputy Willem is looking for able bodies. Slay 10 Kobold Vermin and")
body2 = "bring me their collars. The Abbey pays well for honest work."
row(body, EBG, 15, IVORY, 0, PARCH, 0.0, height=24, x0=26)
row(body2, EBG, 15, IVORY, 0, PARCH, 0.0, height=24, x0=26)
row(body, IMFELL, 15, (60, 32, 10, 255), 0, PARCH, 0.0, height=24, x0=26)
row(body2, IMFELL_IT, 15, (60, 32, 10, 255), 0, PARCH, 0.0, height=24, x0=26)
caption("   · IM FELL at 13px (legibility floor — ink-splat texture breaks up below ~13px; dark ink on parchment only)")
row("Kobold Camp Cleanup  6/10", IMFELL, 13, (60, 32, 10, 255), 0, PARCH, 0.0, height=22, x0=26)

# --- 7. chat -----------------------------------------------------------------
caption("7 · CHAT LOG — EB Garamond 400 14px, no outline (dark HUD backdrop), class/colour per channel")
row("Say:  For the Alliance!", EBG, 14, IVORY, 0, STRIP, 0.0, height=24)
row("Loot: Item received: Worn Shortsword", EBG, 14, (64, 184, 64, 255), 0, STRIP, 0.0, height=24)
row("System: You are now level 2.", EBG600, 14, GOLD, 0, STRIP, 0.0, height=24)

# --- 8. optional decorative --------------------------------------------------
caption("8 · OPTIONAL FLAVOUR — Grenze Gotisch 700 (level-up banner / tavern sign). Not in the core chain.")
row("Level 2!", GRENZE, 30, GOLD, 1, STRIP, 0.02, height=48)
row("Northshire Vineyards", GRENZE, 20, GOLD_DIM, 1, STRIP, 0.02, smallcaps=True, height=36)

img.save(OUT)
print(f"wrote {OUT}  ({os.path.getsize(OUT)} bytes)")
