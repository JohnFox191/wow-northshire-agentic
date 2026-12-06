import type { ItemDef, NpcDef, QuestDef, SpawnDef, Vec2 } from '../state/types';

/**
 * lore-quests-npcs CONTENT CONTRACT (shared with the live lanes only through additive pushes).
 *
 * data/quests.ts, data/spawns.ts, data/items.ts and data/npcs.ts are SHARED with the live
 * `fix-loot-quests-mine` and `gameplay-data` lanes: this lane never restructures or re-gates them.
 * A content chain therefore declares its additions here, in its own file under src/content/, and
 * content/install.ts folds them into the same arrays the systems already read (QuestSystem iterates
 * `QUESTS`, EnemySystem iterates `SPAWNS`, icons read `ITEMS`) at boot, before any system's init().
 *
 * A child of this lane edits ONLY its own chain file. Two chains may not use the same `internal`
 * quest id, item id or npc id: the installer keeps the first registration and reports the clash on
 * the console instead of silently doubling a marker.
 *
 * Objective counters the engine actually counts (see state/types QuestObjective + QuestSystem.init):
 *   kill:<mobKind> · loot:<itemId> · interact:<npcId> · deliver:<itemId> · travel:<landmark>
 * Anything else can be offered but never completes — do not invent a counter.
 */
export interface LoreChain {
  /** stable, human-readable lane key, e.g. 'wolves-defias' (used in the install log) */
  key: string;
  /** new quests, appended to QUESTS/QUEST_BY_ID */
  quests?: QuestDef[];
  /** new items, added to ITEMS (icons come from the procedural painter in ui/icons.ts) */
  items?: Record<string, ItemDef>;
  /** new mob packs, appended to SPAWNS (EnemySystem spawns them with the existing respawn rules) */
  spawns?: SpawnDef[];
  /** brand-new NPCs, appended to NPCS (markers/turn-ins derive from `quests`, not from these) */
  npcs?: NpcDef[];
  /** attach existing-chain quests to an existing NPC's roster row (npcId → quest internals) */
  npcQuests?: Record<string, { offers?: string[]; turnIns?: string[] }>;
  /** guard/militia patrol loops keyed by NpcDef.id, lerped by NpcSystem */
  patrols?: Record<string, Vec2[]>;
  /** fixed rewards that ride along with any reward choice (QuestSystem.QUEST_AUTO_EXTRA) */
  autoRewards?: Record<string, string[]>;
  /** "any N of these branches done" gates the frozen QuestDef cannot express (QuestSystem.QUEST_ANY_OF) */
  anyOf?: Record<string, { ids: string[]; min: number }>;
  /**
   * Canon dialogue the shipped rows never carried. Two kinds, and both are DATA overrides:
   *
   *  · `canonProgress` — the Classic quest page's `==Progress==` line, spoken by `npcId` while
   *    `quest` is active and NOT yet completable. `data/quests.ts` `progressText` is a counter
   *    prefix ("Red Burlap Bandana: "), and `Dialogue.ts` never reads it, so before this seam a
   *    player mid-quest got the same greeting as before the quest. Rendered by the gossip branch
   *    through content/canonDialogue.ts.
   *  · `canonCompletion` — replaces `QUEST_BY_ID[quest].completionText` at install time (the
   *    turn-in page already renders that field, so this half needs no UI change).
   *
   * `source` is mandatory because these are canon claims: the repo's rule is that a canon line
   * without a citation is an authored line, and authored lines are tagged [A], not passed off as
   * verbatim. Every row here was pulled from the wiki's own API (action=parse, prop=wikitext).
   */
  canonProgress?: { npcId: string; quest: string; text: string; source: string }[];
  canonCompletion?: { quest: string; text: string; source: string }[];
}

const CHAINS: LoreChain[] = [];

export function registerLoreChain(chain: LoreChain): void {
  CHAINS.push(chain);
}

export function loreChains(): readonly LoreChain[] {
  return CHAINS;
}
