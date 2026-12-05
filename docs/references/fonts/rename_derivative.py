#!/usr/bin/env python3
"""
rename_derivative.py — OFL "Modified Version" compliance for our webfont subsets.

Why: OFL 1.1 condition 1 + the OFL-FAQ (§3.1, §5.9: "all rebuilds which change
the font data ... are Modified Versions") mean that pinning a weight instance
and subsetting produces a Modified Version. A Modified Version may not carry a
declared Reserved Font Name (RFN). Two of our sources declare RFNs:
  * MedievalSharp   → "MedievalSharp" (OFL.txt) and "NovaRound" (name table ID13)
  * IM FELL English → "IM FELL English Roman" / "IM FELL English Italic"
So every subset is renamed to a game-local "Northshire …" family and the RFNs
are stripped from IDs 1,2,4,5,6,16,17 (plus WWS/compatible 7,8,18,19 dropped
entirely). The ORIGINAL copyright string (ID 0) and licence strings (IDs 13,14)
are preserved, with our derivation note appended — that is exactly what the FAQ
recommends for documenting a derivative.

Cinzel / EB Garamond / Grenze Gotisch declare no RFN, but they are renamed the
same way for uniformity and to keep third-party font branding out of the game's
CSS.

Usage: rename_derivative.py <file.woff2> <family> <subfamily> <psname> <source-note>
"""
import sys
from fontTools.ttLib import TTFont

DERIVATIVE_NOTE = ("Subset, weight-instantiated and renamed for the Northshire "
                   "Valley web demo (2026). Original copyright retained.")


def main(path, family, subfamily, psname, source):
    f = TTFont(path)
    nt = f["name"]

    def cur(nid):
        for r in nt.names:
            if r.nameID == nid:
                return str(r)
        return ""

    def set_all(nid, value):
        for r in [r for r in nt.names if r.nameID == nid]:
            nt.names.remove(r)
        # Windows/BMP (3,1,0x409) + Mac Roman (1,0,0) cover every browser/OS.
        nt.setName(value, nid, 3, 1, 0x409)
        nt.setName(value, nid, 1, 0, 0)

    original_cr = cur(0)
    # ID0: original copyright FIRST (never removed), then our note + source.
    set_all(0, f"{original_cr}\n{DERIVATIVE_NOTE} Source: {source}")
    set_all(1, family)                                    # family
    set_all(2, subfamily)                                 # subfamily
    set_all(3, f"{psname};northshire-subset;1.0")         # unique identifier
    set_all(4, f"{family} {subfamily}")                   # full name
    set_all(5, "1.000;northshire-subset 1.0")             # version
    set_all(6, psname)                                    # PostScript name
    set_all(16, family)                                   # typographic family
    set_all(17, subfamily)                                # typographic subfamily
    for nid in (7, 8, 18, 19):                            # WWS / compatible: may leak parent name
        for r in [r for r in nt.names if r.nameID == nid]:
            nt.names.remove(r)
    desc = cur(10)
    set_all(10, f"{desc}\n{DERIVATIVE_NOTE} Source: {source}".strip())
    f["head"].fontRevision = 1.0
    f.save(path)
    print(f"renamed -> '{family} {subfamily}' ({psname})")


if __name__ == "__main__":
    if len(sys.argv) != 6:
        print(__doc__, file=sys.stderr)
        sys.exit(2)
    main(*sys.argv[1:6])
