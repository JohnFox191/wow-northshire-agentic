import type { Game, System } from '../state/types';
import type { QuestDef } from '../state/types';
import { RT, byId, el, fmtSilver, tmpl } from './Runtime';
import { iconURL, qualityBorder } from './icons';

/**
 * QuestLog (L) — parchment two-column log (lore §8): gold quest list on the left, torn
 * parchment detail on the right with objectives (green when complete), the reward block
 * and the item-choice radios. Also flags "new quests available!".
 */
export class QuestLog implements System {
  name = 'questlog';
  game!: Game;
  constructor(game: Game) { this.game = game; }

  open = false;
  private panel!: HTMLElement;
  private listEl!: HTMLElement;
  private detailEl!: HTMLElement;
  private countEl!: HTMLElement;
  private selected: string | null = null;

  init(game: Game): void {
    this.game = game;
    const panel = byId('quest-log');
    if (!panel) return;
    this.panel = panel;
    panel.innerHTML = '';
    const head = el('div', 'pane-title ql-head', panel);
    el('span', 'ql-title-text', head, 'Quest Log');
    this.countEl = el('span', 'ql-count', head, 'Quests: 0/12');
    const x = el('button', 'pane-close clickable', head, '✕');
    x.addEventListener('click', () => this.setOpen(false));
    const cols = el('div', 'ql-cols', panel);
    this.listEl = el('div', 'ql-list', cols);
    this.detailEl = el('div', 'ql-detail', cols);
    this.setOpen(false);

    for (const ev of ['quest.accepted', 'quest.progress', 'quest.completable', 'quest.turnedIn', 'levelup', 'loot.acquired'] as const) {
      game.bus.on(ev, () => { if (this.open) this.refresh(); });
    }
  }

  update(): void {
    if (this.game.input.pressed('KeyL', 'questlog')) this.setOpen(!this.open);
  }

  setOpen(v: boolean): void {
    this.open = v;
    if (!this.panel) return;
    this.panel.classList.toggle('hidden', !v);
    this.game.bus.emit('ui.toggle', { panel: 'questlog', open: v });
    if (v) {
      this.game.bus.emit('sfx', { name: 'quest_log_open' });
      this.refresh();
    }
  }

  private entries(): QuestDef[] {
    const q = RT.quests;
    if (!q) return [];
    const order: Record<string, number> = { completable: 0, active: 1, available: 2, done: 3 };
    return q.logList()
      .filter((e) => order[e.status] !== undefined)
      .sort((a, b) => order[a.status] - order[b.status])
      .map((e) => q.def(e.internal))
      .filter((d): d is QuestDef => !!d);
  }

  private refresh(): void {
    const q = RT.quests;
    if (!q || !this.listEl) return;
    const list = this.entries();
    const tracked = list.filter((d) => ['active', 'completable'].includes(q.status(d.internal))).length;
    this.countEl.textContent = `Quests: ${tracked}/12`;

    this.listEl.innerHTML = '';
    if (!list.length) {
      el('div', 'ql-empty', this.listEl, 'No quests. Speak with Deputy Willem at the abbey gate.');
    }
    let autoPick = this.selected;
    for (const def of list) {
      const status = q.status(def.internal);
      const row = el('button', `ql-row st-${status}${autoPick === def.internal ? ' sel' : ''} clickable`, this.listEl);
      el('span', 'ql-row-icon', row, status === 'available' ? '!' : status === 'completable' ? '?' : '·');
      el('span', 'ql-row-title', row, def.title);
      el('span', 'ql-row-tag', row, status === 'available' ? 'Available' : status === 'completable' ? 'Ready' : status === 'done' ? 'Done' : `L${def.minLevel}`);
      row.addEventListener('click', () => { this.selected = def.internal; this.refresh(); this.game.bus.emit('sfx', { name: 'page_turn' }); });
      if (!autoPick && status !== 'done') autoPick = def.internal;
    }
    if (!this.selected || !list.some((d) => d.internal === this.selected)) this.selected = autoPick;
    this.renderDetail(list.find((d) => d.internal === this.selected) ?? null);
  }

  private renderDetail(def: QuestDef | null): void {
    const q = RT.quests;
    if (!this.detailEl || !q) return;
    this.detailEl.innerHTML = '';
    if (!def) { el('div', 'ql-empty', this.detailEl, 'Select a quest.'); return; }
    const status = q.status(def.internal);
    const tracker = q.activeList().find((t) => t.internal === def.internal);

    el('div', 'qd-title', this.detailEl, def.title);
    const meta = el('div', 'qd-meta', this.detailEl);
    el('span', '', meta, `Level ${def.minLevel}`);
    el('span', '', meta, status === 'done' ? 'Completed' : status === 'completable' ? 'Ready for turn-in' : status === 'active' ? 'In progress' : 'Available');

    const giverName = RT.npc?.byId(def.giver)?.def.name ?? def.giver;
    el('p', 'qd-lede', this.detailEl, `${giverName} wants you to:`);
    el('p', 'qd-goal', this.detailEl, def.goalText);

    el('div', 'qd-h', this.detailEl, 'Description');
    el('p', 'qd-text', this.detailEl, tmpl(def.offerText));

    if (tracker || status === 'done') {
      el('div', 'qd-h', this.detailEl, 'Progress');
      const obj = tracker?.objectives ?? def.objectives.map((o) => ({ text: o.text, have: o.need, need: o.need, done: true }));
      for (const o of obj) {
        const line = el('div', `qd-obj${o.done ? ' done' : ''}`, this.detailEl);
        el('span', 'qd-check', line, o.done ? '✓' : '·');
        el('span', '', line, o.need > 1 ? `${o.text}: ${o.have}/${o.need}` : o.text);
      }
    }

    el('div', 'qd-h', this.detailEl, 'Rewards');
    el('p', 'qd-rw-intro', this.detailEl, 'You will receive:');
    const rw = el('div', 'qd-rewards', this.detailEl);
    const xpRow = el('div', 'qd-rw-line', rw);
    el('span', 'qd-rw-xp', xpRow, `${def.xp} XP`);
    if (def.rewardMoney) el('span', 'qd-rw-coin', xpRow, fmtSilver(def.rewardMoney));
    if (def.rewardChoices?.length) {
      const icons = el('div', 'qd-choice', rw);
      for (const it of def.rewardChoices) {
        const cell = el('div', 'choice-cell', icons);
        cell.style.backgroundImage = `url(${iconURL(it.icon, 40)})`;
        cell.style.borderColor = qualityBorder(it.quality);
        cell.title = `${it.name}${it.equip ? `\n${it.equip.stats ?? ''}` : ''}`;
        el('span', 'choice-name', cell, it.name);
      }
      el('div', 'qd-choice-hint', rw, 'Choice of one item');
    }

    if (status === 'completable') {
      const hint = el('div', 'qd-turn', this.detailEl,
        `Return to ${RT.npc?.byId(def.turnIn)?.def.name ?? 'your quest giver'} to complete this quest.`);
      hint.classList.add('turnin-hint');
    }
  }
}
