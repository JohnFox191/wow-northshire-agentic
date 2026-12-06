import { ITEMS } from '../data/items';
import { NPCS, NPC_PATROLS } from '../data/npcs';
import { QUESTS, QUEST_BY_ID, QUEST_ANY_OF, QUEST_AUTO_EXTRA } from '../data/quests';
import { SPAWNS } from '../data/spawns';
import { loreChains, type LoreChain } from './registry';
import { addCanonProgress } from './canonDialogue';
import './millyEcho';
import './vendorTrainer';
import './wolvesDefias';
import './canonDialogue';

/**
 * Folds every registered lore chain into the shared data arrays. Runs ONCE from main.ts before
 * any system's init(), which is what lets QuestSystem/EnemySystem/NpcSystem keep reading the plain
 * arrays they already read (no second source of truth, no per-system plugin hook).
 *
 * The install is deliberately additive-only and reports every clash: a silently duplicated quest id
 * shows up as two identical tracker rows, which is the kind of defect a screenshot catches and a
 * type-checker never does.
 */
let installed = false;

export function installLoreContent(): void {
  if (installed) return;
  installed = true;
  for (const chain of loreChains()) apply(chain);
  const quests = QUESTS.length;
  console.log(`[lore-content] chains=${loreChains().map((c) => c.key).join(',') || '-'} quests=${quests} spawns=${SPAWNS.length} items=${Object.keys(ITEMS).length} npcs=${NPCS.length}`);
}

function apply(chain: LoreChain): void {
  for (const q of chain.quests ?? []) {
    if (QUEST_BY_ID[q.internal]) {
      console.warn(`[lore-content] ${chain.key}: quest internal "${q.internal}" already registered — skipped`);
      continue;
    }
    QUESTS.push(q);
    QUEST_BY_ID[q.internal] = q;
  }

  for (const [id, def] of Object.entries(chain.items ?? {})) {
    if (ITEMS[id]) {
      console.warn(`[lore-content] ${chain.key}: item "${id}" already registered — skipped`);
      continue;
    }
    ITEMS[id] = def;
  }

  for (const s of chain.spawns ?? []) SPAWNS.push(s);

  for (const n of chain.npcs ?? []) {
    if (NPCS.some((x) => x.id === n.id)) {
      console.warn(`[lore-content] ${chain.key}: npc "${n.id}" already registered — skipped`);
      continue;
    }
    NPCS.push(n);
  }

  for (const [npcId, attach] of Object.entries(chain.npcQuests ?? {})) {
    const npc = NPCS.find((n) => n.id === npcId);
    if (!npc) {
      console.warn(`[lore-content] ${chain.key}: npcQuests targets unknown npc "${npcId}" — skipped`);
      continue;
    }
    npc.quests = mergeList(npc.quests, attach.offers);
    npc.turnIns = mergeList(npc.turnIns, attach.turnIns);
  }

  for (const [npcId, pts] of Object.entries(chain.patrols ?? {})) {
    if (NPC_PATROLS[npcId]) continue;
    NPC_PATROLS[npcId] = pts;
  }

  for (const [internal, ids] of Object.entries(chain.autoRewards ?? {})) {
    QUEST_AUTO_EXTRA[internal] = [...(QUEST_AUTO_EXTRA[internal] ?? []), ...ids];
  }

  for (const [internal, gate] of Object.entries(chain.anyOf ?? {})) {
    if (QUEST_ANY_OF[internal]) continue;
    QUEST_ANY_OF[internal] = gate;
  }

  // Canon dialogue overrides. Progress lines go to a lookup the gossip branch reads; completion
  // lines overwrite a field the turn-in page ALREADY renders, so that half costs no UI change.
  for (const line of chain.canonProgress ?? []) {
    if (!NPCS.some((n) => n.id === line.npcId)) {
      console.warn(`[lore-content] ${chain.key}: canonProgress targets unknown npc "${line.npcId}" — skipped`);
      continue;
    }
    if (!QUEST_BY_ID[line.quest]) {
      console.warn(`[lore-content] ${chain.key}: canonProgress for unknown quest "${line.quest}" — skipped`);
      continue;
    }
    addCanonProgress(line);
  }

  for (const over of chain.canonCompletion ?? []) {
    const q = QUEST_BY_ID[over.quest];
    if (!q) {
      console.warn(`[lore-content] ${chain.key}: canonCompletion for unknown quest "${over.quest}" — skipped`);
      continue;
    }
    if (q.completionText === over.text) continue;
    console.log(`[lore-content] ${chain.key}: completionText "${over.quest}" → canon (${over.source})`);
    q.completionText = over.text;
  }
}

function mergeList(existing: string[] | undefined, extra: string[] | undefined): string[] | undefined {
  if (!extra?.length) return existing;
  return [...(existing ?? []), ...extra.filter((id) => !(existing ?? []).includes(id))];
}
