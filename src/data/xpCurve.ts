/**
 * XP needed to leave each level (index 0 = leave L1). **Deliberately COMPRESSED, not
 * Classic-exact**: only L1→2 = 400 matches Classic 1.12 (Classic L2-6 are 900/1400/2100/2800,
 * i.e. +20 % to +44 % above these). Measured against this chain's own payout (12 quests =
 * 2,670 XP plus ~2,800 XP from the kills they demand), the shipped curve lands a full-chain
 * player on level 5 during the Defias/Milly stretch and level 6 only if every branch is
 * cleared — which is where Classic leaves a volunteer too, inside a demo-sized arc.
 * With the raw Classic curve the same run ends mid-L5, so the capstone level never fires.
 * Provenance + the arithmetic: docs/GAMEPLAY_AUDIT.md (GAME-XP1).
 */
export const XP_TO_NEXT = [400, 750, 1100, 1400, 1950, 2650];
export const MAX_LEVEL = 6;
