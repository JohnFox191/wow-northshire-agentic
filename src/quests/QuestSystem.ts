import * as THREE from 'three';
import type { Game, QuestDef, QuestStatus, System } from '../state/types';
import { QUESTS, QUEST_BY_ID, QUEST_ANY_OF, QUEST_AUTO_EXTRA } from '../data/quests';
import { NPCS } from '../data/npcs';
import { LANDMARKS } from '../data/layout';
import { RT, el, byId, dist2D, fmtSilver, tmpl } from '../ui/Runtime';

export interface MarkerInfo {
  npcId: string;
  kind: 'offer' | 'turnin';
  ready: boolean;
  quest: string;
}

export interface TrackerQuest {
  internal: string;
  title: string;
  objectives: { text: string; have: number; need: number; done: boolean }[];
}

export interface DialogueView {
  npcId: string;
  npcName: string;
  title?: string;
  gossip: string;
  offers: QuestDef[];
  turnIns: QuestDef[];
  active: QuestDef[];
}

const SOUTH_GATE_RADIUS = 12;

/**
 * QuestSystem — the soul of the build (plan §6). Loads data/quests.ts, runs
 * available → active → completable → done, counts objectives off the event bus,
 * drives !/? markers, the tracker, dialogue offers/turn-ins, and the end card
 * when Marshal McBride's documents reach the south gate.
 */
export class QuestSystem implements System {
  name = 'quests';
  game!: Game;
  constructor(game: Game) { this.game = game; }

  private states = new Map<string, QuestStatus>();
  private progress = new Map<string, Record<string, number>>();
  private markers: MarkerInfo[] = [];
  private endCard!: HTMLElement;
  private endCardShown = false;
  private lastMarkerKey = '';
  private travelChecked = 0;

  init(game: Game): void {
    this.game = game;
    RT.quests = this;

    this.recompute(true);
    this.buildEndCard();

    game.bus.on('mob.died', (p) => this.bump(`kill:${p.kind}`, 1));
    game.bus.on('loot.acquired', (p) => this.bump(`loot:${p.item.id}`, p.count));
    game.bus.on('interact.npc', (p) => this.onNpcInteract(p.npcId));
    game.bus.on('levelup', () => {
      const before = new Set(this.availableList().map((q) => q.internal));
      this.recompute();
      const gained = this.availableList().filter((q) => !before.has(q.internal));
      if (gained.length) game.bus.emit('chat', { channel: 'quest', text: 'New quests available!' });
    });
    game.bus.on('quest.marker.refresh', () => { /* self-driven; hook for other systems */ });
  }

  // ---------------------------------------------------------------- state machine

  status(internal: string): QuestStatus | 'locked' {
    return this.states.get(internal) ?? 'locked';
  }

  def(internal: string): QuestDef | undefined { return QUEST_BY_ID[internal]; }

  private meetsGate(q: QuestDef): boolean {
    if (q.requires) {
      for (const r of q.requires) if (this.status(r) !== 'done') return false;
    }
    // Classic rule: a quest of level N can be taken at N-1, so the chain never dead-ends
    const lvl = Math.max(1, Math.max(q.minLevel, q.requiresLevel ?? 0) - 1);
    const level = RT.combat?.level ?? 1;
    if (level < lvl) return false;
    const anyOf = QUEST_ANY_OF[q.internal];
    if (anyOf) {
      let n = 0;
      for (const id of anyOf.ids) if (this.status(id) === 'done') n++;
      if (n < anyOf.min) return false;
    }
    return true;
  }

  private availableList(): QuestDef[] {
    return QUESTS.filter((q) => this.status(q.internal) === 'available');
  }

  /** re-derives available/done transitions + the marker set */
  private recompute(_silent = false): void {
    for (const q of QUESTS) {
      const cur = this.states.get(q.internal);
      if (cur === 'active' || cur === 'completable' || cur === 'done') continue;
      if (this.meetsGate(q)) {
        if (cur !== 'available') {
          this.states.set(q.internal, 'available');
          this.progress.set(q.internal, {});
        }
      } else if (cur === 'available') {
        this.states.delete(q.internal);
      }
    }
    this.refreshMarkers();
  }

  private refreshMarkers(): void {
    const out: MarkerInfo[] = [];
    const seen = new Set<string>();
    for (const q of QUESTS) {
      const st = this.status(q.internal);
      const giver = NPCS.find((n) => n.id === q.giver);
      const turn = NPCS.find((n) => n.id === q.turnIn);
      if (st === 'available' && giver && !seen.has(`o:${giver.id}`)) {
        seen.add(`o:${giver.id}`);
        out.push({ npcId: giver.id, kind: 'offer', ready: true, quest: q.internal });
      }
      if ((st === 'completable' || st === 'active') && turn && !seen.has(`t:${turn.id}`)) {
        seen.add(`t:${turn.id}`);
        out.push({ npcId: turn.id, kind: 'turnin', ready: st === 'completable', quest: q.internal });
      }
    }
    this.markers = out;
    const key = out.map((m) => `${m.npcId}${m.kind[0]}${m.ready ? 'R' : ''}`).join(',');
    if (key !== this.lastMarkerKey) {
      this.lastMarkerKey = key;
      this.game.bus.emit('quest.marker.refresh', undefined);
    }
  }

  markerList(): MarkerInfo[] { return this.markers; }

  // ---------------------------------------------------------------- accept / turn in

  accept(internal: string): boolean {
    if (this.status(internal) !== 'available') return false;
    const q = QUEST_BY_ID[internal];
    if (!q) return false;
    this.states.set(internal, 'active');
    this.progress.set(internal, {});
    this.game.bus.emit('quest.accepted', { quest: internal });
    this.game.bus.emit('chat', { channel: 'quest', text: `${q.title} accepted.` });
    this.game.bus.emit('sfx', { name: 'quest_accept' });
    this.recompute();
    return true;
  }

  decline(internal: string): void {
    const q = QUEST_BY_ID[internal];
    if (!q) return;
    this.states.set(internal, 'available');
    this.progress.set(internal, {});
    this.game.bus.emit('chat', { channel: 'quest', text: `${q.title} declined.` });
    this.game.bus.emit('sfx', { name: 'window_close' });
    this.recompute();
  }

  // ---------------------------------------------------------------- save/restore hydration
  /**
   * Plant a quest status (done → unlocks the next chain gate through recompute).
   *
   * Added for the B13 save system (docs/SAVE_WIRING_REQUEST.md §5.2, ui-vfx-contract lane):
   * `src/state/save.ts` duck-types `host.forceStatus ?? host.setStatus`, so the method name and
   * the QuestStatus argument are load-bearing, not style. Restoring a session used to leave the
   * book reporting `available` again while the HUD still claimed the quests were done.
   */
  forceStatus(internal: string, status: QuestStatus): boolean {
    const q = QUEST_BY_ID[internal];
    if (!q) return false;
    if (status === 'active' || status === 'completable') {
      this.states.set(internal, status);
      if (!this.progress.has(internal)) this.progress.set(internal, {});
    } else if (status === 'done') {
      this.states.set(internal, 'done');
    } else { // 'available'
      this.states.set(internal, 'available');
      this.progress.set(internal, {});
    }
    this.recompute();
    return true;
  }

  /** Seed objective counters for an ACTIVE quest (tracker shows 6/8, not 0/8).
   *  Deliberately does NOT run checkCompletions: a save whose objectives were already
   *  met is restored as 'completable' by the SaveSystem, so nothing auto-completes here. */
  seedProgress(internal: string, progress: Record<string, number>): boolean {
    const q = QUEST_BY_ID[internal];
    if (!q) return false;
    const p = { ...(this.progress.get(internal) ?? {}) };
    for (const o of q.objectives) {
      const v = progress[o.counter];
      if (typeof v === 'number' && Number.isFinite(v)) p[o.counter] = Math.min(o.need, Math.max(0, Math.round(v)));
    }
    this.progress.set(internal, p);
    return true;
  }

  /** Completes a quest at its turn-in NPC (reward choice already validated by the Dialogue UI). */
  turnIn(internal: string, choiceItem?: string): boolean {
    const q = QUEST_BY_ID[internal];
    if (!q || this.status(internal) !== 'completable') return false;
    this.states.set(internal, 'done');
    this.grantRewards(q, choiceItem);
    this.game.bus.emit('quest.turnedIn', { quest: internal, xp: q.xp, money: q.rewardMoney ?? 0 });
    this.game.bus.emit('chat', { channel: 'quest', text: `${q.title} completed.` });
    this.game.bus.emit('sfx', { name: 'quest_turnin' });
    if (q.rewardMoney) this.game.bus.emit('money.gained', { copper: q.rewardMoney });
    const before = new Set(this.availableList().map((n) => n.internal));
    this.recompute();
    const gained = this.availableList().filter((n) => !before.has(n.internal));
    if (gained.length) this.game.bus.emit('chat', { channel: 'quest', text: 'New quests available!' });
    return true;
  }

  private grantRewards(q: QuestDef, choiceItem?: string): void {
    RT.combat?.addXp(q.xp);
    this.game.bus.emit('chat', {
      channel: 'quest',
      text: `You receive ${q.xp} experience${q.rewardMoney ? ` and ${fmtSilver(q.rewardMoney)}` : ''}.`,
    });
    if (q.rewardChoices?.length) {
      const chosen = q.rewardChoices.find((c) => c.id === choiceItem) ?? q.rewardChoices[0];
      // B35: a reward the player selected in a dialog they completed a quest for is never refused
      // for want of a slot, exactly like a quest item. See Loot.grant's rule (3).
      RT.loot?.grant(chosen.id, 1, { reward: true });
    }
    // automatic extras that ride with any choice (lore §5 Report row: + Northshire Barrel). These
    // carry no questItem flag (northshire_barrel is plain loot by data), so the reward exemption is
    // the ONLY thing keeping them out of the announced-then-destroyed path.
    for (const id of QUEST_AUTO_EXTRA[q.internal] ?? []) RT.loot?.grant(id, 1, { reward: true });
  }

  // ---------------------------------------------------------------- objective counters

  /** is any active quest counting this key? (used by the harvest crates) */
  counterActive(counter: string): boolean {
    for (const q of QUESTS) {
      if (this.status(q.internal) !== 'active') continue;
      if (q.objectives.some((o) => o.counter === counter)) return true;
    }
    return false;
  }

  private bump(counter: string, amount: number): void {
    let touched = false;
    for (const q of QUESTS) {
      if (this.status(q.internal) !== 'active') continue;
      for (const o of q.objectives) {
        if (o.counter !== counter) continue;
        const p = this.progress.get(q.internal) ?? {};
        const have = Math.min(o.need, (p[o.counter] ?? 0) + amount);
        if (have === p[o.counter]) continue;
        p[o.counter] = have;
        this.progress.set(q.internal, p);
        touched = true;
        this.game.bus.emit('quest.progress', { quest: q.internal, counter: o.counter, have, need: o.need });
        this.game.bus.emit('chat', {
          channel: 'quest',
          // Classic joins objective + count with a colon: "Kobold Vermin slain: 8/8 completed."
          text: `${o.text}${o.need > 1 ? `: ${have}/${o.need}` : ''} completed.`,
        });
        this.game.bus.emit('sfx', { name: 'objective_ting' });
      }
    }
    if (touched) this.checkCompletions();
  }

  private checkCompletions(): void {
    for (const q of QUESTS) {
      if (this.status(q.internal) !== 'active') continue;
      const p = this.progress.get(q.internal) ?? {};
      const done = q.objectives.every((o) => (p[o.counter] ?? 0) >= o.need);
      if (!done) continue;
      if (q.turnIn === 'self') {
        this.autoComplete(q);
      } else {
        this.states.set(q.internal, 'completable');
        this.game.bus.emit('quest.completable', { quest: q.internal });
        this.game.bus.emit('chat', { channel: 'quest', text: `${q.title}: ready for turn-in.` });
      }
    }
    this.refreshMarkers();
  }

  private autoComplete(q: QuestDef): void {
    this.states.set(q.internal, 'done');
    this.grantRewards(q, this.pendingChoice(q));
    this.game.bus.emit('quest.turnedIn', { quest: q.internal, xp: q.xp, money: q.rewardMoney ?? 0 });
    this.game.bus.emit('chat', { channel: 'quest', text: `${q.title} completed.` });
    this.game.bus.emit('sfx', { name: 'quest_turnin' });
    if (q.rewardMoney) this.game.bus.emit('money.gained', { copper: q.rewardMoney });
    this.recompute();
    this.showEndCard(q);
  }

  private pendingChoice(q: QuestDef): string | undefined {
    // end-card reward pick happens on the card itself; default to the first item
    return q.rewardChoices?.[0]?.id;
  }

  private onNpcInteract(npcId: string): void {
    for (const q of QUESTS) {
      if (this.status(q.internal) !== 'active') continue;
      for (const o of q.objectives) {
        if (o.counter === `interact:${npcId}`) this.bump(o.counter, 1);
        if (o.counter.startsWith('deliver:') && q.turnIn === npcId) this.bump(o.counter, 1);
      }
    }
    this.recompute();
  }

  // ---------------------------------------------------------------- tracker / debug

  activeList(): TrackerQuest[] {
    const out: TrackerQuest[] = [];
    for (const q of QUESTS) {
      const st = this.status(q.internal);
      if (st !== 'active' && st !== 'completable') continue;
      const p = this.progress.get(q.internal) ?? {};
      out.push({
        internal: q.internal,
        title: q.title,
        objectives: q.objectives.map((o) => {
          const have = p[o.counter] ?? 0;
          return { text: o.text, have, need: o.need, done: have >= o.need };
        }),
      });
    }
    return out;
  }

  /** full log view for the quest log panel + debug API */
  logList(): { internal: string; title: string; status: QuestStatus | 'locked'; objectives: string[] }[] {
    return QUESTS.map((q) => {
      const p = this.progress.get(q.internal) ?? {};
      return {
        internal: q.internal,
        title: q.title,
        status: this.status(q.internal),
        objectives: q.objectives.map((o) => {
          const have = p[o.counter] ?? 0;
          return `${o.text}${o.need > 1 ? ` (${have}/${o.need})` : have >= o.need ? ' (done)' : ''}`;
        }),
      };
    }).filter((q) => q.status !== 'locked');
  }

  debugList(): { internal: string; title: string; status: string; objectives: string[] }[] {
    return this.logList();
  }

  doneCount(): number {
    let n = 0;
    for (const q of QUESTS) if (this.status(q.internal) === 'done') n++;
    return n;
  }

  // ---------------------------------------------------------------- dialogue view

  dialogueFor(npcId: string): DialogueView {
    const def = NPCS.find((n) => n.id === npcId);
    const gossipSrc = def?.gossip ?? [];
    const offers: QuestDef[] = [];
    const turnIns: QuestDef[] = [];
    const active: QuestDef[] = [];
    for (const q of QUESTS) {
      const st = this.status(q.internal);
      if (q.giver === npcId && st === 'available') offers.push(q);
      if (q.turnIn === npcId && (st === 'completable' || st === 'active')) turnIns.push(q);
      if (q.giver === npcId && st === 'active') active.push(q);
    }
    // Milly's Grape Manifest is handed over at the bell tower, not at her wagon
    let gossip = gossipSrc[0] ?? 'Not much to say, citizen.';
    if (npcId === 'neals' && this.status('grape_manifest') === 'completable') gossip = QUEST_BY_ID.grape_manifest?.completionText ?? gossip;
    return {
      npcId,
      npcName: def?.name ?? npcId,
      title: def?.title,
      gossip: tmpl(gossip),
      offers,
      turnIns: turnIns.filter((q) => q.turnIn === npcId),
      active,
    };
  }

  // ---------------------------------------------------------------- end card

  update(dt: number, _now: number): void {
    if (RT.phase !== 'play') return;
    this.travelChecked -= dt;
    if (this.travelChecked > 0) return;
    this.travelChecked = 0.25;
    const p = this.game.player;
    if (!p) return;
    if (this.status('report_to_goldshire') === 'active') {
      const g = LANDMARKS.southGate;
      if (dist2D(p.position.x, p.position.z, g.x, g.z) < SOUTH_GATE_RADIUS) {
        this.bump('travel:south_gate', 1);
      }
    }
  }

  private buildEndCard(): void {
    const root = byId('ui-root');
    if (!root) return;
    this.endCard = el('div', 'endcard hidden', root);
    this.endCard.id = 'endcard';
  }

  private showEndCard(q: QuestDef): void {
    if (this.endCardShown) return;
    this.endCardShown = true;
    RT.phase = 'endcard';
    const c = RT.combat;
    const stats = c?.stats;
    const card = this.endCard;
    card.innerHTML = '';
    const inner = el('div', 'endcard-inner', card);
    el('div', 'endcard-title', inner, 'NORTHSHIRE VALLEY');
    el('div', 'endcard-sub', inner, '— Elwynn Forest —');
    el('div', 'endcard-rule', inner);
    el('p', 'endcard-body', inner,
      // deck CD1 P3: sentence 2 swapped to the drafted Classic-voice alt (was purple prose).
      'Northshire Valley — secured. The kobolds are broken, the wolves thinned, the Defias scattered. Goldshire has word of every threat in this valley.');
    el('p', 'endcard-thanks', inner, `Thank you for playing the demo. ${tmpl(q.completionText)}`);

    const grid = el('div', 'endcard-stats', inner);
    const row = (label: string, value: string) => {
      const r = el('div', 'endcard-stat', grid);
      el('span', 'ecs-label', r, label);
      el('span', 'ecs-value', r, value);
    };
    row('Level reached', String(c?.level ?? 1));
    row('Enemies slain', String(stats?.kills ?? 0));
    row('Quests completed', `${this.doneCount()} of ${QUESTS.length}`);
    row('Coin purse', fmtSilver(RT.loot?.moneyCopper ?? 0));

    if (q.rewardChoices?.length) {
      el('div', 'endcard-reward-h', inner, 'You receive:');
      const picks = el('div', 'endcard-picks', inner);
      for (const it of q.rewardChoices) {
        const b = el('button', 'endcard-pick clickable', picks, it.name);
        b.title = it.desc ?? it.name;
        b.addEventListener('click', () => {
          // B35: this is the OTHER place a player selects a reward, so it needs the same
          // exemption as grantRewards — otherwise the end card can destroy what it just offered.
          RT.loot?.grant(it.id, 1, { reward: true });
          this.game.bus.emit('sfx', { name: 'quest_turnin' });
          for (const s of Array.from(picks.children)) s.classList.remove('chosen');
          b.classList.add('chosen');
        });
      }
    }

    const go = el('button', 'endcard-go clickable', inner, 'Continue adventuring');
    go.addEventListener('click', () => {
      card.classList.add('hidden');
      RT.phase = 'play';
      this.game.bus.emit('game.phase', { phase: 'play' });
      this.game.bus.emit('sfx', { name: 'window_close' });
    });
    card.classList.remove('hidden');
    this.game.bus.emit('game.phase', { phase: 'endcard' });
    this.game.bus.emit('sfx', { name: 'quest_fanfare' });
    this.game.bus.emit('chat', { channel: 'quest', text: 'Report to Goldshire completed.' });
  }

  /** world anchor for the end-card trigger, drawn as an arrow on the minimap */
  static gatePos(): THREE.Vector3 {
    return new THREE.Vector3(LANDMARKS.southGate.x, 0, LANDMARKS.southGate.z);
  }
}
