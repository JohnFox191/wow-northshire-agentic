import type { Game, System } from '../state/types';
import type { Mob } from '../entities/Enemy';
import { anchorY } from '../entities/Enemy';
import { RT, byId, dist2D, el, mobLevelPrefix, project, newScreenPos, type ScreenPos } from './Runtime';
import { NPCS } from '../data/npcs';

const MOB_MAX = 19;        // nameplate cull distance (spec §8: ~19 m)
const NPC_MAX = 14;        // gold friendly label cull — Classic only prints a friendly
                           // name for the unit you target/mouse-over, so this layer is a
                           // courtesy for "who am I walking up to", not a town census
const NP_POOL = 26;
const LABEL_POOL = 26;
const MARK_POOL = 12;
const LABEL_H = 18;
/** B16 de-overlap geometry, in CSS px, measured against the REAL plate footprint
 *  (.np is 150 px wide, name row + hp bar ≈ 30 px tall). A plate whose box collides
 *  with one already claimed rides up a row; two heads within DUP_PX of each other are
 *  the same name twice and the farther one loses.
 *  QA R3 §6: a 4+ mob kobold pack still converged into mush, so the ladder got longer
 *  and finer (9 × 27 px instead of 6 × 30) and the same-head cull is stricter (50 px).
 *  The targeted plate claims a padded rect so neighbours keep a margin around it. */
const NP_PLATE_W = 150;
const NP_H = 30;
const NP_LIFT = 27;
const NP_LIFTS = 9;
const DUP_PX = 50;
const TARGET_PAD = 6;

interface Node<T> { el: HTMLElement; owner: T | null; life: number }
interface Rect { x: number; y: number; w: number; h: number }

const hits = (a: Rect, list: Rect[]): boolean =>
  list.some((c) => c.x < a.x + a.w && a.x < c.x + c.w && c.y < a.y + a.h && a.y < c.y + c.h);
const nearPoint = (x: number, y: number, list: { x: number; y: number }[]): boolean =>
  list.some((c) => Math.abs(c.x - x) < DUP_PX && Math.abs(c.y - y) < DUP_PX);

/**
 * Nameplates — hostile nameplates (red name, level badge, hp ticks, gold bracket when
 * targeted), gold NPC labels, and the bobbing !/? quest markers. All DOM, projected at
 * 10 Hz (plan §12: ≤40 projected nodes, not 60 fps).
 */
export class Nameplates implements System {
  name = 'nameplates';
  game!: Game;
  constructor(game: Game) { this.game = game; }

  private npHost!: HTMLElement;
  private mkHost!: HTMLElement;
  private npPool: Node<Mob>[] = [];
  private labelPool: Node<string>[] = [];
  private markPool: Node<string>[] = [];
  private pos: ScreenPos = newScreenPos();
  private acc = 0;

  init(game: Game): void {
    this.game = game;
    this.npHost = byId('nameplates') ?? el('div', '', byId('ui-root') ?? undefined);
    this.mkHost = byId('markers') ?? el('div', '', byId('ui-root') ?? undefined);

    for (let i = 0; i < NP_POOL; i++) {
      const e = el('div', 'np hidden', this.npHost);
      e.innerHTML = '<div class="np-name"><span class="np-lvl"></span><span class="np-txt"></span></div><div class="np-hp"><i></i></div>';
      this.npPool.push({ el: e, owner: null, life: 0 });
    }
    for (let i = 0; i < LABEL_POOL; i++) {
      const e = el('div', 'npc-label hidden', this.npHost);
      this.labelPool.push({ el: e, owner: null, life: 0 });
    }
    for (let i = 0; i < MARK_POOL; i++) {
      const e = el('div', 'qmarker hidden', this.mkHost);
      this.markPool.push({ el: e, owner: null, life: 0 });
    }
  }

  update(dt: number, _now: number): void {
    if (RT.uiHidden) { this.hideAll(); return; }
    this.acc += dt;
    if (this.acc < 0.1) return;
    this.acc = 0;
    const player = this.game.player;
    if (!player) return;
    const px = player.position.x, pz = player.position.z;
    const level = RT.combat?.level ?? 1;

    // ---- hostile nameplates ----
    const target = RT.combat?.target ?? null;
    const visible = (RT.enemy?.mobs ?? []).filter((m) =>
      m.alive && (m === target || dist2D(m.pos.x, m.pos.z, px, pz) < MOB_MAX));
    // nearest first, but the unit you are fighting always claims its rect first so a
    // body of nearby kobolds can never push your own target's plate off screen (B16)
    visible.sort((a, b) => dist2D(a.pos.x, a.pos.z, px, pz) - dist2D(b.pos.x, b.pos.z, px, pz));
    const ti = target ? visible.indexOf(target) : -1;
    if (ti > 0) visible.unshift(visible.splice(ti, 1)[0]);   // target claims its rect first
    const plateRects: Rect[] = [];
    const plateHeads: { x: number; y: number }[] = [];
    let used = 0;
    for (const mob of visible) {
      if (used >= this.npPool.length) break;
      const slot = this.npPool[used];
      // project at head height first — the plate is a screen-space layer, so world
      // geometry never hides it; only the off-screen frustum does (Classic parity)
      project(this.game, mob.pos.x, mob.pos.y + anchorY(mob) + 0.42, mob.pos.z, this.pos);
      if (!this.pos.onScreen) continue;
      // B16 de-overlap: a plate whose 150×30 box collides with one already claimed rides
      // up a row (so a converged pack reads as a ladder, not mush), and two heads within
      // DUP_PX of each other are the same name twice — the closer mob keeps it.
      if (nearPoint(this.pos.x, this.pos.y, plateHeads)) continue;
      const isTarget = mob === target;
      let y = this.pos.y, placed = false;
      for (let lift = 0; lift <= NP_LIFTS; lift++) {
        const rect = isTarget
          // the targeted plate is drawn scaled-up (emphasis) — claim the bigger footprint
          ? { x: this.pos.x - NP_PLATE_W / 2 - TARGET_PAD, y: y - NP_H - TARGET_PAD, w: NP_PLATE_W + 2 * TARGET_PAD, h: NP_H + TARGET_PAD }
          : { x: this.pos.x - NP_PLATE_W / 2, y: y - NP_H, w: NP_PLATE_W, h: NP_H };
        if (!hits(rect, plateRects)) { plateRects.push(rect); placed = true; break; }
        y -= NP_LIFT;
      }
      if (!placed) continue;
      plateHeads.push({ x: this.pos.x, y: this.pos.y });
      used++;
      slot.owner = mob;
      const targeted = target === mob;
      slot.el.classList.remove('hidden');
      slot.el.classList.toggle('targeted', targeted);
      slot.el.classList.toggle('elite', !!mob.def?.elite);
      const lvl = slot.el.querySelector('.np-lvl') as HTMLElement;
      const txt = slot.el.querySelector('.np-txt') as HTMLElement;
      const bar = slot.el.querySelector('.np-hp i') as HTMLElement;
      const prefix = mobLevelPrefix(mob.level, level);
      // "??" once, in the level chip (the old code printed it twice: "?? ?? Defias Thug")
      lvl.textContent = prefix ? '??' : String(mob.level);
      txt.textContent = mob.name;
      const pct = Math.max(0, Math.min(1, mob.hp / mob.maxHp));
      bar.style.width = `${(pct * 100).toFixed(0)}%`;
      this.placeAt(slot.el, this.pos.x, y);
      slot.el.classList.toggle('near-aggro', mob.aggroed);
    }
    for (let i = used; i < this.npPool.length; i++) {
      const slot = this.npPool[i];
      if (slot.owner) slot.owner = null;
      slot.el.classList.add('hidden');
    }

    // ---- friendly NPC labels (gold, brighter up close) ----
    const npcs = (RT.npc?.npcs ?? []).map((n) => ({ n, d: dist2D(n.pos.x, n.pos.z, px, pz) }))
      .filter((x) => x.d < NPC_MAX)
      .sort((a, b) => a.d - b.d);
    // Classic never prints two friendly names in the same spot. Every NPC in the abbey
    // courtyard projects into one band of sky when you stand at the gate, so each label
    // claims its screen rect and the losers (the farther ones) stay hidden.
    const claimed: { x: number; y: number; w: number; h: number }[] = [];
    for (let i = 0; i < this.labelPool.length; i++) {
      const slot = this.labelPool[i];
      const ent = npcs[i];
      if (!ent) { if (slot.owner) { slot.owner = null; slot.el.classList.add('hidden'); } continue; }
      slot.owner = ent.n.id;
      const def = NPCS.find((d) => d.id === ent.n.id);
      const text = def?.name ?? ent.n.id;
      slot.el.textContent = text;
      this.place(slot.el, ent.n.pos.x, ent.n.pos.y + 2.15, ent.n.pos.z);
      const w = text.length * 7.9 + 12;              // sized for the outlined 13 px label
      const rect = { x: this.pos.x - w / 2, y: this.pos.y - LABEL_H, w, h: LABEL_H };
      if (!this.pos.onScreen || hits(rect, claimed)) {
        slot.el.classList.add('hidden');
        continue;
      }
      claimed.push(rect);
      slot.el.classList.remove('hidden');
      slot.el.classList.toggle('close', ent.d < 6.5);
      slot.el.classList.toggle('questee', !!def && !!RT.quests?.markerList().some((m) => m.npcId === ent.n.id));
    }

    // ---- quest markers (! / ?) ----
    const marks = RT.quests?.markerList() ?? [];
    for (let i = 0; i < this.markPool.length; i++) {
      const slot = this.markPool[i];
      const mk = marks[i];
      if (!mk) { if (slot.owner) { slot.owner = null; slot.el.classList.add('hidden'); } continue; }
      const npc = RT.npc?.byId(mk.npcId);
      if (!npc) { slot.owner = null; slot.el.classList.add('hidden'); continue; }
      slot.owner = mk.npcId;
      slot.el.textContent = mk.kind === 'offer' ? '!' : '?';
      slot.el.className = `qmarker ${mk.kind === 'turnin' ? (mk.ready ? 'turnin ready' : 'turnin') : 'offer'}`;
      this.place(slot.el, npc.pos.x, npc.pos.y + 2.65, npc.pos.z);
    }
  }

  private place(node: HTMLElement, x: number, y: number, z: number): void {
    project(this.game, x, y, z, this.pos);
    if (!this.pos.onScreen) { node.style.visibility = 'hidden'; return; }
    this.placeAt(node, this.pos.x, this.pos.y);
  }

  /** Position an already-projected node (B16 needs to lift it off a claimed rect). */
  private placeAt(node: HTMLElement, x: number, y: number): void {
    node.style.left = `${x.toFixed(0)}px`;
    node.style.top = `${y.toFixed(0)}px`;
    node.style.visibility = 'visible';
  }

  private hideAll(): void {
    for (const s of this.npPool) s.el.classList.add('hidden');
    for (const s of this.labelPool) s.el.classList.add('hidden');
    for (const s of this.markPool) s.el.classList.add('hidden');
  }
}
