# DESIGN DECISIONS LOG (orchestrator rulings — binding for Phase 3 merge & Phase 5 polish)

> Supplements docs/GAME_DESIGN_AND_PLAN.md where research overruled it. Latest evidence in docs/references/NOTES_*.md.

| # | Date | Topic | Ruling | Evidence |
|---|---|---|---|---|
| D1 | R1-prep | Bridge material | **WOOD arched footbridges** (not stone arch) at both river crossings. Timber palette `#A57A38/#8A652D/#6B4A1E`, rise:span ≈1:6, deck = road+0.4 m, capped posts 0.95 m, twin rails 0.75 m. | Explorer-F screenshot verification; stone-hybrid fallback documented in NOTES_WATER_BRIDGES.md §bridge |
| D2 | R1-prep | River crossing | **Wading allowed**: isWalkable returns true in river, movement speed ×0.55, splash VFX + audio duck; no fords needed, mountains/gate are the real barriers. Contract patch: World gets `inRiver(x,z)`, PlayerAvatar consumes. World.isWalkable semantics updated (river no longer false). | NOTES_WATER_BRIDGES.md fordability: Classic engine allowed crossing anywhere; also eliminates playtest softlock risk |
| D3 | R1-prep | Water color | Use F's sampled green-grey ladder (shallow `#5B6A52` → signature `#455A55` → deep `#374C45`), NOT palette.ts water blues. Update: PAL.water → 0x455a55, waterDeep → 0x374c45 at merge (I own palette edits). | ImageMagick samples in NOTES_WATER_BRIDGES.md |
| D4 | R1-prep | Waterfall | 2-3 semi-transparent tan veil ribbons over rounded granite collars, thin mist α≤0.15, pool DEAD CALM downstream. Falls audio 60 m notice / 25 m full. | NOTES_WATER_BRIDGES.md |
| D5 | R1-prep | Ability name | 'Healing Aid' → rename **`Bandage`** pending copy-deck cross-ref (content QA proposing same). | CONTENT_COPY_DECK proposal + Classic plausibility |
| D6 | R1-prep | Abbey stone color | **WARM CREAM ashlar** in sun `#F6DC9D`/`#C99D69`, cool `#8e959f`→`#5B6060` only in shadow crevices; roof `#B04729/#C0532C`; glass cobalt `#2E86C8`/teal `#49A8BE` + fleur gold `#D4A72C`. palette.ts stoneLight stays for shadow side; new PAL keys stoneWarmA/B added at merge. Abbey interior centre = **octagonal rotunda** (canon), tower = 5 tiers; room order per NOTES_ARCH_ABBEY.md §2. | Explorer-D fresh histograms of wiki interiors + Notre-Dame rose ref; overrides grey-limestone first read |
| D7 | R1-prep | Contract patch | Auditor P0-P1s ship as ONE contract-patch branch (3H) merged AFTER 3A/3B: additive facade handles, per-owner pressed edges, CROSSINGS table (also fixes vineyard-road river-lock P0#3 — vineyard/Defias chain would be hard-locked!), boot-card input guard, fx.shake/player.died events, #end-card/#loot-window/#menu containers. Merge-time wiring: World.isWalkable delegates to crossings helper; spawn nudged 11.4 m onto cobble (layout spawn → (-6,52)). | docs/AUDIT_CONTRACT.md 8-step order |
| D8 | R1-prep | Kobold fur | PAL.koboldFur → darker **`#633b21`** (measured from renders). Guard tabard `#2f457c` confirms bannerBlue. Recognition rule: ONE oversized silhouette prop per mob (candle-in-paw, bandana knot-tail ribbon, tower shield, mustache box). | NOTES_MODEL_SHAPES.md [M] measurements |
| D9 | R1-prep | Wounded Trainees | Keep as Cata-era-adjacent ambience ONLY (kneeling/lying bandaged figures); never quest-givers. Wounded linked-pair wolf aggro = Young+Mangy canonical (we implement Young-pair packId). | NOTES_MODEL_SHAPES.md era notes |


