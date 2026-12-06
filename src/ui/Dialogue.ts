import type { Game, System, NpcDef } from '../state/types';
import { RT, byId, el, dist2D, fmtSilver, tmpl } from './Runtime';
import { iconURL, portraitURL, qualityBorder } from './icons';
import { canonProgressLine } from '../content/canonDialogue';

const CLOSE_DISTANCE = 15;

/**
 * Dialogue — the NPC window: portrait frame + verbatim gossip, quest offers with the
 * Classic Accept/Decline stone buttons, and turn-ins with the reward block, item-choice
 * radios and the Complete button (coin chime + XP + bag delivery live in QuestSystem).
 */
export class Dialogue implements System {
  name = 'dialogue';
  game!: Game;
  constructor(game: Game) { this.game = game; }

  private panel!: HTMLElement;
  private body!: HTMLElement;
  private npcId: string | null = null;
  private openQuest: string | null = null;
  private mode: 'gossip' | 'offer' | 'turnin' = 'gossip';
  private choice: string | null = null;

  init(game: Game): void {
    this.game = game;
    const panel = byId('dialogue');
    if (!panel) return;
    this.panel = panel;
    panel.innerHTML = '';
    const head = el('div', 'dlg-head', panel);
    this.headPortrait = el('div', 'dlg-portrait', head);
    const names = el('div', 'dlg-names', head);
    this.headName = el('div', 'dlg-name', names, '');
    this.headTitle = el('div', 'dlg-title', names, '');
    const x = el('button', 'pane-close clickable', head, '✕');
    x.addEventListener('click', () => this.close());
    this.body = el('div', 'dlg-body', panel);
    this.panel.classList.add('hidden');

    game.bus.on('interact.npc', (p) => this.open(p.npcId));
  }

  private headPortrait!: HTMLElement;
  private headName!: HTMLElement;
  private headTitle!: HTMLElement;

  update(dt: number, _now: number): void {
    void dt;
    if (!this.npcId || !this.game.input) return;
    // Escape belongs to src/ui/EscapeRouter.ts (one destructive owner per shared key): this used to
    // read it untagged, which did nothing but compete with Hud for a key that never reached here.
    const npc = RT.npc?.byId(this.npcId);
    const p = this.game.player;
    if (npc && p && dist2D(npc.pos.x, npc.pos.z, p.position.x, p.position.z) > CLOSE_DISTANCE) this.close();
  }

  get isOpen(): boolean { return !!this.npcId; }

  open(npcId: string): void {
    const q = RT.quests;
    const npc = RT.npc?.byId(npcId);
    if (!q || !npc || !this.panel) return;
    this.npcId = npcId;
    RT.openNpcId = npcId;
    this.openQuest = null;
    this.mode = 'gossip';
    this.choice = null;
    const def = npc.def as NpcDef;
    this.headName.textContent = def.name;
    this.headTitle.textContent = def.title ?? roleTitle(def.role);
    (this.headPortrait as HTMLElement).style.backgroundImage = `url(${portraitURL(portraitKind(def), 64)})`;
    this.panel.classList.remove('hidden');
    this.render();
  }

  close(): void {
    if (!this.npcId) return;
    this.npcId = null;
    RT.openNpcId = null;
    this.panel?.classList.add('hidden');
    this.game.bus.emit('sfx', { name: 'window_close' });
  }

  private render(): void {
    const q = RT.quests;
    if (!q || !this.npcId || !this.body) return;
    const view = q.dialogueFor(this.npcId);
    this.body.innerHTML = '';

    // ---- quest rows first (Classic: the quest line is the headline) ----
    const rows: { internal: string; kind: 'offer' | 'turnin' | 'progress'; title: string }[] = [];
    for (const d of view.turnIns) rows.push({ internal: d.internal, kind: d.turnIn === this.npcId && q.status(d.internal) === 'completable' ? 'turnin' : 'progress', title: d.title });
    for (const d of view.offers) rows.push({ internal: d.internal, kind: 'offer', title: d.title });

    if (rows.length) {
      const list = el('div', 'dlg-quests', this.body);
      for (const r of rows) {
        const row = el('button', `dq clickable ${r.kind}${this.openQuest === r.internal ? ' sel' : ''}`, list);
        el('span', `dq-mark ${r.kind}`, row, r.kind === 'offer' ? '!' : r.kind === 'turnin' ? '?' : '…');
        el('span', 'dq-title', row, r.title);
        if (r.kind === 'turnin') el('span', 'dq-tag', row, 'Ready for turn-in');
        else if (r.kind === 'progress') el('span', 'dq-tag', row, 'In progress');
        row.addEventListener('click', () => {
          this.openQuest = r.internal;
          this.mode = r.kind === 'offer' ? 'offer' : r.kind === 'turnin' ? 'turnin' : 'gossip';
          this.choice = RT.quests?.def(r.internal)?.rewardChoices?.[0]?.id ?? null;
          this.render();
          this.game.bus.emit('sfx', { name: 'page_turn' });
        });
      }
    }

    // ---- conversation text ----
    const def = q.def(this.openQuest ?? '');
    if (this.mode === 'offer' && def) {
      el('div', 'qd-title dlg-qtitle', this.body, def.title);
      el('p', 'qd-text dlg-text', this.body, tmpl(def.offerText));
      el('div', 'qd-h', this.body, 'Objectives');
      for (const o of def.objectives) el('div', 'qd-obj', this.body, o.text);
      el('div', 'qd-h', this.body, 'Rewards');
      const rw = el('div', 'qd-rewards', this.body);
      const line = el('div', 'qd-rw-line', rw);
      el('span', 'qd-rw-xp', line, `${def.xp} XP`);
      if (def.rewardMoney) el('span', 'qd-rw-coin', line, fmtSilver(def.rewardMoney));
      if (def.rewardChoices?.length) {
        const icons = el('div', 'qd-choice', rw);
        for (const it of def.rewardChoices) {
          const cell = el('div', 'choice-cell', icons);
          cell.style.backgroundImage = `url(${iconURL(it.icon, 40)})`;
          cell.style.borderColor = qualityBorder(it.quality);
          cell.title = it.name;
        }
      }
      const btns = el('div', 'dlg-btns', this.body);
      const accept = el('button', 'stone-btn accept clickable', btns, 'Accept');
      const decline = el('button', 'stone-btn decline clickable', btns, 'Decline');
      accept.addEventListener('click', () => {
        if (RT.quests?.accept(def.internal)) this.close();
      });
      decline.addEventListener('click', () => {
        RT.quests?.decline(def.internal);
        this.close();
      });
    } else if (this.mode === 'turnin' && def) {
      el('div', 'qd-title dlg-qtitle', this.body, def.title);
      el('p', 'qd-text dlg-text', this.body, tmpl(def.completionText));
      el('div', 'qd-h', this.body, 'You will receive:');
      const rw = el('div', 'qd-rewards', this.body);
      const line = el('div', 'qd-rw-line', rw);
      el('span', 'qd-rw-xp', line, `${def.xp} XP`);
      if (def.rewardMoney) el('span', 'qd-rw-coin', line, fmtSilver(def.rewardMoney));
      el('span', 'qd-rw-rep', line, 'reputation');
      if (def.rewardChoices?.length) {
        el('div', 'qd-choice-h', rw, 'Choose your reward:');
        const picks = el('div', 'qd-choice picks', rw);
        for (const it of def.rewardChoices) {
          const cell = el('button', `choice-cell clickable${this.choice === it.id ? ' chosen' : ''}`, picks);
          cell.style.backgroundImage = `url(${iconURL(it.icon, 40)})`;
          cell.style.borderColor = qualityBorder(it.quality);
          el('span', 'choice-name', cell, it.name);
          cell.title = `${it.name}${it.equip ? ` — ${it.equip.stats ?? ''}` : ''}`;
          cell.addEventListener('click', () => {
            this.choice = it.id;
            for (const s of Array.from(picks.children)) s.classList.remove('chosen');
            cell.classList.add('chosen');
            this.game.bus.emit('sfx', { name: 'page_turn' });
          });
        }
      }
      const btns = el('div', 'dlg-btns', this.body);
      const done = el('button', 'stone-btn complete clickable', btns, 'Complete');
      done.addEventListener('click', () => {
        if (RT.quests?.turnIn(def.internal, this.choice ?? undefined)) {
          this.game.bus.emit('sfx', { name: 'coins' });
          this.close();
        }
      });
      const later = el('button', 'stone-btn clickable', btns, 'Later');
      later.addEventListener('click', () => this.close());
    } else {
      // plain gossip (+ in-progress notes)
      el('p', 'dlg-text', this.body, view.gossip);
      // lore-quests-npcs: Classic's PROGRESS line — what a quest-giver says while you are working
      // for them. data/quests.ts has no place for it (its `progressText` is a counter prefix,
      // "Red Burlap Bandana: ") and nothing in src/ui ever read that field, so a player holding
      // 4 of 8 bandanas heard the exact same greeting as one holding none. The lines and their
      // wiki sources live in content/canonDialogue.ts; this is the whole UI half of that seam.
      const canon = canonProgressLine(this.npcId, view.active.map((a) => a.internal));
      if (canon) el('p', 'dlg-text dlg-progress', this.body, tmpl(canon));
      if (view.active.length) {
        for (const d of view.active) {
          const t = q.activeList().find((x) => x.internal === d.internal);
          if (!t) continue;
          const box = el('div', 'dlg-active', this.body);
          el('div', 'dlg-active-h', box, `${d.title} (in progress)`);
          for (const o of t.objectives) {
            el('div', `qd-obj${o.done ? ' done' : ''}`, box,
              o.need > 1 ? `${o.text}: ${o.have}/${o.need}` : o.text);
          }
        }
      }
      const btns = el('div', 'dlg-btns', this.body);
      const closeBtn = el('button', 'stone-btn clickable', btns, 'Farewell');
      closeBtn.addEventListener('click', () => this.close());
    }
  }
}

function roleTitle(role: NpcDef['role']): string {
  switch (role) {
    case 'deputy': return 'Deputy of the Northshire Watch';
    case 'marshal': return 'Marshal of the Elwynn Brigade';
    case 'pelter': return 'Pelter';
    case 'farmer': return 'Vineyard Owner';
    case 'monk': return 'Brotherhood of Northshire';
    case 'vendor': return 'Vendor';
    case 'trainer_war': return 'Warrior Trainer';
    case 'trainer_pri': return 'Priest Trainer';
    case 'trainer_hun': return 'Hunter Trainer';
    case 'trainer_pal': return 'Paladin Trainer';
    case 'warlock': return 'Warlock Trainer';
    case 'demon': return 'Demon Trainer';
    case 'traveler': return 'Traveler';
    case 'wounded': return 'Wounded Trainee';
    case 'guard': return 'Stormwind Infantry';
    default: return '';
  }
}

/** Which procedural portrait palette an NPC should use. */
function portraitKind(def: NpcDef): string {
  switch (def.role) {
    case 'guard': return 'guard';
    case 'marshal': case 'trainer_war': return 'marshal';
    case 'monk': case 'trainer_pal': return 'monk';
    case 'farmer': case 'pelter': case 'vendor': case 'traveler': return 'farmer';
    case 'trainer_pri': case 'warlock': case 'flavor': return 'mage';
    case 'demon': return 'rogue';
    case 'deputy': return 'player';
    default: return 'default';
  }
}
