# Font licence notice — `docs/references/fonts/`

**FRIZ QUADRATA IS NOT USED.** Classic WoW's UI font (Friz Quadrata TT, Frank
Grimm & Klaus Hella) is proprietary commercial software. We never download it,
ship it, or point a CSS `url()` at it. Everything below is SIL OFL 1.1, and every
subset is a **Modified Version** renamed to a `Northshire …` family so that the
Reserved Font Names ("MedievalSharp", "NovaRound", "IM FELL English Roman/Italic")
are not reused — see `rename_derivative.py` and `FONTLOG.txt`.

## Shipped derivatives

| Subset file | Derivative family | Source design | Source URL |
|---|---|---|---|
| `cinzel-subset.woff2` | Northshire Display SemiBold | Cinzel (wght 600) | [google/fonts/ofl/cinzel](https://github.com/google/fonts/tree/main/ofl/cinzel) |
| `cinzel-heavy-subset.woff2` | Northshire Display Bold | Cinzel (wght 700) | idem |
| `medievalsharp-subset.woff2` | Northshire Uncial Regular | MedievalSharp | [google/fonts/ofl/medievalsharp](https://github.com/google/fonts/tree/main/ofl/medievalsharp) |
| `eb-garamond-subset.woff2` | Northshire Text Regular | EB Garamond (wght 400) | [google/fonts/ofl/ebgaramond](https://github.com/google/fonts/tree/main/ofl/ebgaramond) |
| `eb-garamond-600-subset.woff2` | Northshire Text SemiBold | EB Garamond (wght 600) | idem |
| `imfell-subset.woff2` | Northshire Parchment Regular | IM FELL English Roman | [google/fonts/ofl/imfellenglish](https://github.com/google/fonts/tree/main/ofl/imfellenglish) |
| `imfell-italic-subset.woff2` | Northshire Parchment Italic | IM FELL English Italic | idem |
| `grenze-gotisch-subset.woff2` | Northshire Gothic Bold | Grenze Gotisch (wght 700) | [google/fonts/ofl/grenzegotisch](https://github.com/google/fonts/tree/main/ofl/grenzegotisch) |

## Copyright lines (retained verbatim inside every subset's name table, ID 0)

```
Copyright 2020 The Cinzel Project Authors (https://github.com/NDISCOVER/Cinzel)
Copyright (c) 2011, wmk69 (wmk69@o2.pl), with Reserved Font Name MedievalSharp.
Copyright 2017 The EB Garamond Project Authors (https://github.com/octaviopardo/EBGaramond12)
© 2007 Igino Marini (www.iginomarini.com) With Reserved Font Name IM FELL English Roman
Copyright 2020 The Grenze Gotisch Project Authors (https://github.com/Omnibus-Type/Grenze-Gotisch)
```

## When shipping the game (dist/), copy along

1. the `*-subset.woff2` files actually referenced by `ui.css`,
2. this file (`OFL-NOTICE.md`, or a condensed credits line linking to it),
3. the matching `originals/OFL-*.txt` licence texts (OFL condition 2: the licence
   text must accompany any distribution of the font software),
4. `FONTLOG.txt` (documents the derivation; recommended by the OFL-FAQ).

Full licence texts live in `originals/OFL-cinzel.txt`,
`originals/OFL-medievalsharp.txt`, `originals/OFL-ebgaramond.txt`,
`originals/OFL-imfellenglish.txt`, `originals/OFL-grenzegotisch.txt`
(all SIL OPEN FONT LICENSE Version 1.1, 26 February 2007).

Integrity: `MANIFEST.sha256` — `sha256sum -c MANIFEST.sha256`.
