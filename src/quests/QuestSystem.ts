import type { Game, System, QuestStatus } from '../state/types';

/**
 * STUB (implementer 3b implements fully): the heart of the game.
 * Loads data/quests.ts; tracks per-quest state; listens to kill/loot/interact/travel events;
 * drives !/? markers over NPCs (via bus 'quest.marker.refresh'), tracker panel, quest log (L),
 * dialogue windows w/ verbatim text (lore §5), reward choices, XP/money grants, end card at
 * Report to Goldshire south-gate trigger.
 * Public API (frozen): status(questInternal), activeList().
 */
export class QuestSystem implements System {
  name = 'quests';
  game!: Game;  constructor(game: Game) { this.game = game; }

  private states = new Map<string, QuestStatus>();

  init(game: Game): void { this.game = game; }
  update(_dt: number, _now: number): void { /* 3b */ }

  status(internal: string): QuestStatus | 'locked' { return this.states.get(internal) ?? 'locked'; }
  activeList(): { internal: string; title: string; objectives: { text: string; have: number; need: number }[] }[] { return []; }
}
