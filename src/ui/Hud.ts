import type { Game, System } from '../state/types';
import { RT, byId, clamp, el, fmtMoney, PLAYER_NAME } from './Runtime';
import { iconURL, portraitURL, qualityBorder } from './icons';
import { item as itemDef } from '../data/items';
// B25: the bag row's cell count comes from the loot system's own constant, not a number
// this file remembers (Loot enforces it on grant, the save system clamps to it too).
import { BAG_CAPACITY } from '../combat/Loot';

const SLOT = 36;

/**
 * Hud — the Classic 1.12 shell (lore §8): player frame (canvas portrait sigil, green HP,
 * orange rage, level circle), target frame, 2×6 action bar with cooldown sweeps + GCD
 * flash, segmented blue XP bar, buff row, 6-slot bag bar with real loot icons and coin
 * purse, live quest tracker, cursor tooltips, the death overlay, hit vignette and the
 * Esc menu-lite. H hides the whole overlay.
 */
export class Hud implements System {
  name = 'hud';
  game!: Game;
  constructor(game: Game) { this.game = game; }

  private slotEls: HTMLElement[] = [];
  private xpFill!: HTMLElement; private xpText!: HTMLElement;
  private hpFill!: HTMLElement; private hpText!: HTMLElement; private rageFill!: HTMLElement; private rageText!: HTMLElement;
  private levelBadge!: HTMLElement;
  private targetFrame!: HTMLElement; private tName!: HTMLElement; private tLevel!: HTMLElement;
  private tHpFill!: HTMLElement; private tHpText!: HTMLElement; private tPortrait!: HTMLElement; private tCast?: HTMLElement;
  private tClass?: HTMLElement;
  private tracker!: HTMLElement;
  private bagSlots: HTMLElement[] = [];
  private bagSlotHost?: HTMLElement;
  private moneyEl!: HTMLElement;
  private buffRow!: HTMLElement;
  private tooltip!: HTMLElement;
  private death!: HTMLElement;
  private menu!: HTMLElement;
  private vignette!: HTMLElement;
  private gcdFlash = 0;
  private acc = 0;
  private tooltipShown = '';

  init(game: Game): void {
    this.game = game;
    this.buildPlayerFrame();
    this.buildTargetFrame();
    this.buildActionBar();
    this.buildXpBar();
    this.buildBuffRow();
    this.buildBagBar();
    this.buildTracker();
    this.buildOverlays();

    game.bus.on('combat.playerHit', () => this.flashHit());
    game.bus.on('levelup', () => this.flashHit(false));
    // B27 lesson: at SwiftShader frame rates a 10 Hz update tick can be 300 ms of real
    // time, so quest-window oracles read a stale tracker. Repaint the tracker on the bus
    // event that changed it — the frame tick stays as a backstop, not the trigger.
    for (const ev of ['quest.accepted', 'quest.progress', 'quest.completable', 'quest.turnedIn'] as const) {
      game.bus.on(ev, () => this.refreshTracker());
    }
  }

  update(dt: number, _now: number): void {
    const inp = this.game.input;
    if (inp.pressed('KeyH')) this.toggleUi();
    if (inp.pressed('Escape')) this.toggleMenu();

    if (RT.uiHidden) return;
    this.acc += dt;
    if (this.gcdFlash > 0) {
      this.gcdFlash -= dt;
      if (this.gcdFlash <= 0) for (const s of this.slotEls) s.classList.remove('gcd');
    }
    if (this.acc < 0.1) return;
    this.acc = 0;
    this.refreshFrames();
    this.refreshActionBar();
    this.refreshXp();
    this.refreshBuffs();
    this.refreshBag();
    this.refreshTracker();
    this.refreshTooltip();
    this.refreshDeath();
  }

  // ---------------------------------------------------------------- build

  private buildPlayerFrame(): void {
    const f = byId('player-frame');
    if (!f) return;
    f.classList.add('unit-frame');
    f.innerHTML = '';
    const portrait = el('div', 'uf-portrait', f);
    portrait.style.backgroundImage = `url(${portraitURL('player', 64)})`;
    this.levelBadge = el('div', 'uf-level', portrait, '1');
    const bars = el('div', 'uf-bars', f);
    el('div', 'uf-name', bars, PLAYER_NAME);
    this.hpFill = bar(bars, 'hp', 'Health');
    this.hpText = bars.querySelector('.hp .bar-text') as HTMLElement;
    this.rageFill = bar(bars, 'rage', 'Rage');
    this.rageText = bars.querySelector('.rage .bar-text') as HTMLElement;
    el('div', 'uf-class', bars, 'Warrior');
  }

  private buildTargetFrame(): void {
    const f = byId('target-frame');
    if (!f) return;
    this.targetFrame = f;
    f.classList.add('unit-frame', 'target-frame', 'hidden');
    f.innerHTML = '';
    this.tPortrait = el('div', 'uf-portrait small', f);
    const bars = el('div', 'uf-bars', f);
    const line = el('div', 'uf-name', bars);
    this.tLevel = el('span', 'tf-level', line, '');
    this.tName = el('span', 'tf-name', line, '');
    this.tHpFill = bar(bars, 'hp hostile', 'Health');
    this.tHpText = bars.querySelector('.hp .bar-text') as HTMLElement;
    // B9: Classic's target frame carries a "Level N <classification>" line under the bar
    this.tClass = el('div', 'tf-class', bars, '');
    const cast = el('div', 'tf-cast hidden', bars);
    el('span', 'bar-text', cast, '');
    this.tCast = cast;
  }

  private buildActionBar(): void {
    const host = byId('action-bars');
    if (!host) return;
    host.innerHTML = '';
    const combat = RT.combat;
    const abilities = combat ? combat.abilityStates().map((s) => s.def) : [];
    for (let row = 0; row < 2; row++) {
      const r = el('div', `bar-row row-${row}`, host);
      for (let i = 0; i < 6; i++) {
        const idx = row * 6 + i;
        const ab = abilities[idx];
        const slot = el('div', ab ? 'slot filled' : 'slot', r);
        slot.style.width = `${SLOT}px`; slot.style.height = `${SLOT}px`;
        if (ab) {
          slot.dataset.ability = ab.id;
          slot.style.backgroundImage = `url(${iconURL(ab.icon, 48)})`;
          slot.title = `${ab.name}\n${ab.desc}`;
          el('span', 'slot-key', slot, String(i + 1));
          if (ab.rage > 0) el('span', 'slot-cost', slot, `${ab.rage}`);
          const cd = el('div', 'slot-cd', slot);
          cd.style.display = 'none';
          const click = () => RT.combat?.useAbility(ab.id);
          slot.addEventListener('mousedown', (e) => { if (e.button === 0) { e.preventDefault(); click(); } });
        }
        this.slotEls.push(slot);
      }
      // Classic 1.12 ships a single bar — the second row only appears once it has spells
      if (!r.querySelector('.slot.filled')) r.classList.add('bar-row-empty');
    }
  }

  private buildXpBar(): void {
    const xp = byId('xp-bar');
    if (!xp) return;
    xp.innerHTML = '';
    this.xpFill = el('div', 'xp-fill', xp);
    this.xpText = el('div', 'xp-text', xp, 'XP: 0/400');
  }

  private buildBuffRow(): void {
    this.buffRow = byId('buff-row') ?? el('div', '', byId('ui-root') ?? undefined);
    this.buffRow.innerHTML = '';
  }

  private buildBagBar(): void {
    const host = byId('bag-bar');
    if (!host) return;
    host.innerHTML = '';
    const slots = el('div', 'bag-slots', host);
    this.bagSlotHost = slots;
    this.renderBagSlots(this.bagCapacity());
    this.moneyEl = el('div', 'money', host, '0 Copper');
    const b = el('button', 'bag-toggle clickable', host, 'B');
    b.title = 'Bags (B)';
    b.addEventListener('click', () => RT.loot?.toggleBag());
  }

  /**
   * B25: one constant owns bag capacity — `Loot.ts` enforces `BAG_CAPACITY` when it
   * grants items, so the bag bar renders exactly that many cells (plus any overflow the
   * bag is already holding, which is what a player would see in Classic's bag pane).
   * The row can never be narrower than the loot system's real capacity again.
   */
  private bagCapacity(): number {
    const inHand = RT.loot?.bag?.length ?? 0;
    return Math.max(BAG_CAPACITY, inHand);
  }

  private renderBagSlots(cap: number): void {
    const host = this.bagSlotHost;
    if (!host) return;
    host.innerHTML = '';
    this.bagSlots = [];
    for (let i = 0; i < cap; i++) {
      const s = el('div', 'bag-slot', host);
      this.bagSlots.push(s);
      s.addEventListener('mouseenter', () => {
        const item = RT.loot?.bag[i];
        if (item) this.showItemTooltip(item.item);
      });
      s.addEventListener('mouseleave', () => this.hideTooltip());
    }
    host.dataset.cap = String(cap);
  }

  private buildTracker(): void {
    this.tracker = byId('quest-tracker') ?? el('div', '', byId('ui-root') ?? undefined);
    this.tracker.innerHTML = '';
  }

  private buildOverlays(): void {
    const root = byId('ui-root');
    if (!root) return;
    this.tooltip = byId('tooltip') ?? el('div', 'hidden', root);
    this.tooltip.classList.add('hidden');

    this.vignette = el('div', 'vignette hidden', root);
    this.vignette.id = 'hit-vignette';

    this.death = el('div', 'death-overlay hidden', root);
    this.death.id = 'death-overlay';
    const inner = el('div', 'death-inner', this.death);
    el('div', 'death-title', inner, 'You have died.');
    el('p', 'death-sub', inner, 'The Light still flickers. Deputy Willem would like a word with you regardless.');
    const rel = el('button', 'stone-btn release clickable', inner, 'Release Spirit');
    rel.addEventListener('click', () => RT.combat?.release());

    this.menu = el('div', 'esc-menu hidden', root);
    this.menu.id = 'esc-menu';
    el('div', 'pane-title', this.menu, 'Northshire Valley');
    const mute = el('button', 'stone-btn clickable', this.menu, 'Sound: On');
    mute.id = 'menu-mute';
    mute.addEventListener('click', () => {
      const on = RT.audio?.toggleMute() ?? false;
      mute.textContent = on ? 'Sound: Muted' : 'Sound: On';
    });
    const hide = el('button', 'stone-btn clickable', this.menu, 'Hide UI (H)');
    hide.addEventListener('click', () => { this.toggleUi(); this.toggleMenu(false); });
    const quit = el('button', 'stone-btn clickable', this.menu, 'Close menu');
    quit.addEventListener('click', () => this.toggleMenu(false));
    const keys = el('div', 'esc-keys', this.menu);
    el('div', '', keys, 'WASD move · Shift run · Right-drag camera');
    el('div', '', keys, 'Tab target · Right-click attack · E talk / loot');
    el('div', '', keys, '1-6 abilities · L quests · M map · B bags');
  }

  // ---------------------------------------------------------------- refresh

  private refreshFrames(): void {
    const c = RT.combat;
    if (!c || !this.hpFill || !this.rageFill || !this.levelBadge) return;
    const hpPct = clamp(c.playerHp / c.playerHpMax, 0, 1);
    this.hpFill.style.width = `${(hpPct * 100).toFixed(1)}%`;
    this.hpText.textContent = `${Math.round(c.playerHp)} / ${c.playerHpMax}`;
    const rp = clamp(c.playerRage / c.rageMax, 0, 1);
    this.rageFill.style.width = `${(rp * 100).toFixed(1)}%`;
    this.rageText.textContent = c.playerRage > 0 ? `${Math.round(c.playerRage)}` : '';
    this.levelBadge.textContent = String(c.level);

    const t = c.target;
    if (!this.targetFrame) return;
    if (!t || !t.alive) {
      this.targetFrame.classList.add('hidden');
      return;
    }
    this.targetFrame.classList.remove('hidden');
    // Classic renders "??" in the level badge for mobs that outscaled you by 3+
    const outscaled = t.level > c.level + 2;
    this.tLevel.textContent = outscaled ? '??' : `${t.level}`;
    this.tName.textContent = t.name;
    const pct = clamp(t.hp / t.maxHp, 0, 1);
    this.tHpFill.style.width = `${(pct * 100).toFixed(0)}%`;
    this.tHpText.textContent = `${Math.round(t.hp)} / ${t.maxHp}`;
    const kind = t.stats.kind === 'wolf' ? 'beast' : t.stats.kind === 'kobold' ? 'kobold' : 'humanoid';
    this.tPortrait.style.backgroundImage = `url(${portraitURL(kind, 48)})`;
    if (this.tClass) this.tClass.textContent = `${outscaled ? 'Level ??' : `Level ${t.level}`} ${mobClassLabel(t.stats.kind)}`;
    if (this.tCast) {
      this.tCast.classList.toggle('hidden', !(t.dotLeft > 0));
      const txt = this.tCast.querySelector('.bar-text');
      if (txt) txt.textContent = t.dotLeft > 0 ? `Rend ${t.dotLeft.toFixed(0)} sec` : '';
    }
  }
  private refreshActionBar(): void {
    const c = RT.combat;
    if (!c) return;
    const states = c.abilityStates();
    for (let i = 0; i < this.slotEls.length; i++) {
      const slot = this.slotEls[i];
      const st = states[i];
      if (!st) continue;
      slot.classList.toggle('disabled', !st.usable);
      slot.classList.toggle('active', st.active);
      const cd = slot.querySelector('.slot-cd') as HTMLElement | null;
      if (!cd) continue;
      if (st.cdRemaining > 0.05 && st.cdTotal > 0) {
        // B9: a real Classic cooldown is a radial sweep — the icon darkens from the top
        // clockwise and the darkened wedge shrinks as the cooldown runs out. The whole
        // icon keeps a faint dim so the slot reads "locked" even at the last degrees.
        const frac = clamp(st.cdRemaining / st.cdTotal, 0, 1);
        const deg = (frac * 360).toFixed(0);
        cd.style.display = 'block';
        cd.style.background =
          `conic-gradient(from 0deg, rgba(4,6,9,.80) ${deg}deg, rgba(4,6,9,.16) ${deg}deg 360deg)`;
        cd.textContent = st.cdRemaining > 1.5 ? Math.ceil(st.cdRemaining).toString() : '';
      } else if (c.gcdRemaining > 0.05) {
        // GCD: Classic's global cooldown is a whisper, not a white-out (B9 legibility)
        cd.style.display = 'none';
        cd.style.background = '';
        cd.textContent = '';
      } else {
        cd.style.display = 'none';
        cd.style.background = '';
        cd.textContent = '';
      }
      if (st.def.maxCharges) {
        let badge = slot.querySelector('.slot-charges');
        if (!badge) badge = el('span', 'slot-charges', slot, '');
        badge.textContent = String(c.healingCharges);
      }
      if (!st.usable && st.reason) slot.title = `${st.def.name}\n${st.reason}`;
      else slot.title = `${st.def.name}\n${st.def.desc}`;
    }
    if (c.gcdRemaining > 0.05 && this.gcdFlash <= 0) {
      this.gcdFlash = 0.14;
      for (const s of this.slotEls) s.classList.add('gcd');
    }
  }

  private refreshXp(): void {
    const c = RT.combat;
    if (!c || !this.xpFill) return;
    const pct = c.xpProgress;
    this.xpFill.style.width = `${(pct * 100).toFixed(2)}%`;
    this.xpText.textContent = c.level >= 6
      ? `Level ${c.level} — experience banked`
      : `XP: ${Math.floor(c.xp)}/${c.xpToNext}`;
  }

  private refreshBuffs(): void {
    const c = RT.combat;
    if (!c || !this.buffRow) return;
    const buffs: { icon: string; label: string; tip: string }[] = [];
    if (c.heroicReady) buffs.push({ icon: 'heroic', label: '', tip: 'Heroic Strike: your next swing deals an extra 6 damage.' });
    // UI-1: bandage charges are NOT a buff — Classic never shows an idle item charge in
    // the aura row (the Bandage slot already wears its charge count). Only real auras.
    if (c.fighting) buffs.push({ icon: 'autoattack', label: '', tip: 'In combat.' });
    const rend = c.target && c.target.dotLeft > 0 ? c.target : null;
    if (rend) buffs.push({ icon: 'rend', label: String(rend.dotLeft), tip: `Rend — ${rend.dotLeft} sec remaining on ${rend.name}.` });
    const sig = buffs.map((b) => b.icon + b.label).join('|');
    if (this.buffRow.dataset.sig === sig) return;
    this.buffRow.dataset.sig = sig;
    this.buffRow.innerHTML = '';
    for (const b of buffs) {
      const cell = el('div', 'buff-icon', this.buffRow);
      cell.style.backgroundImage = `url(${iconURL(b.icon, 32)})`;
      cell.title = b.tip;
      if (b.label) el('span', 'buff-dur', cell, b.label);
    }
  }

  private refreshBag(): void {
    const l = RT.loot;
    if (!l || !this.moneyEl) return;
    // B25: if the loot system's capacity changed (or its bag outgrew what we drew),
    // redraw the row to match before mirroring the contents.
    const cap = this.bagCapacity();
    if (this.bagSlotHost && this.bagSlotHost.dataset.cap !== String(cap)) this.renderBagSlots(cap);
    const icons = l.bagIconKeys();
    for (let i = 0; i < this.bagSlots.length; i++) {
      const slot = this.bagSlots[i];
      const it = icons[i];
      if (!it) {
        if (slot.dataset.item) { slot.dataset.item = ''; slot.className = 'bag-slot'; slot.style.backgroundImage = ''; slot.textContent = ''; }
        continue;
      }
      slot.dataset.item = it.name;
      slot.className = 'bag-slot filled';
      slot.style.borderColor = qualityBorder(it.quality);
      slot.style.backgroundImage = `url(${iconURL(it.icon, 40)})`;
      slot.textContent = it.count > 1 ? String(it.count) : '';
    }
    this.moneyEl.textContent = fmtMoney(l.moneyCopper);
  }

  private refreshTracker(): void {
    if (!this.tracker) return;
    const list = RT.quests?.activeList() ?? [];
    const sig = JSON.stringify(list);
    if (this.tracker.dataset.sig === sig) return;
    this.tracker.dataset.sig = sig;
    this.tracker.innerHTML = '';
    el('div', 'qt-head', this.tracker, 'Quests');
    if (!list.length) { el('div', 'qt-empty', this.tracker, 'No quests.'); return; }
    const MAX_TRACK = 6;
    for (const q of list.slice(0, MAX_TRACK)) {
      const block = el('div', 'qt-quest', this.tracker);
      el('div', 'qt-title', block, q.title);
      for (const o of q.objectives) {
        const line = el('div', `qt-obj${o.done ? ' done' : ''}`, block);
        el('span', 'qt-check', line, o.done ? '✓' : '·');
        el('span', '', line, o.need > 1 ? `${o.text}: ${o.have}/${o.need}` : o.text);
      }
    }
    // Lane D's overflow affordance (.qt-more lives in hud2.css): six tracked quests is
    // already more than a player can read at 1280×720, the rest is a count.
    if (list.length > MAX_TRACK) el('div', 'qt-more', this.tracker, `+${list.length - MAX_TRACK} more`);
  }

  private refreshTooltip(): void {
    const h = RT.hover;
    if (!h) { if (this.tooltipShown === 'unit') this.hideTooltip(); return; }
    if (h.type === 'npc') {
      const n = RT.npc?.byId(h.id);
      if (!n) return this.hideTooltip();
      const def = n.def;
      const quest = RT.quests?.markerList().find((m) => m.npcId === h.id);
      this.showTooltip(`
        <div class="tt-name">${def.name}</div>
        <div class="tt-sub">${def.title ? def.title : 'Citizen of Northshire'}</div>
        <div class="tt-sep"></div>
        <div class="tt-interact">Talk to ${def.name}</div>
        ${quest ? `<div class="tt-quest">${quest.kind === 'offer' ? 'A quest awaits.' : 'Wants to speak with you.'}</div>` : ''}
      `);
    } else if (h.type === 'mob') {
      const m = RT.enemy?.find(h.id);
      if (!m) return this.hideTooltip();
      const lvl = RT.combat && m.level > RT.combat.level + 2 ? '??' : String(m.level);
      this.showTooltip(`
        <div class="tt-name hostile">${m.name}</div>
        <div class="tt-sub">Level ${lvl} ${mobClassLabel(m.kind)}${m.stats.aggression === 'hostile' ? ' · Attacks on sight' : ' · Defensive'}</div>
        <div class="tt-sep"></div>
        <div class="tt-interact attack">Attack ${m.name}</div>
      `);
    } else if (h.type === 'crate') {
      this.showTooltip(`<div class="tt-name">Harvest Crate</div><div class="tt-sub">Milly Osworth's grapes</div><div class="tt-sep"></div><div class="tt-interact">Open Crate</div>`);
    }
  }

  private showItemTooltip(itemId: string): void {
    const d = itemDef(itemId);
    this.showTooltip(`
      <div class="tt-item">${d.name}</div>
      <div class="tt-sub">${['Poor', 'Common', 'Uncommon', 'Rare'][d.quality] ?? 'Common'}${d.equip ? ` · ${slotLabel(d.equip.slot)}` : ' · Item'}</div>
      ${d.equip?.stats ? `<div class="tt-stat">${d.equip.stats}</div>` : ''}
      ${d.desc ? `<div class="tt-desc">${d.desc}</div>` : ''}
      ${d.questItem ? '<div class="tt-quest">Quest Item</div>' : ''}
    `);
  }

  private showTooltip(html: string): void {
    if (!this.tooltip) return;
    if (this.tooltip.innerHTML !== html) this.tooltip.innerHTML = html;
    this.tooltip.classList.remove('hidden');
    this.tooltipShown = 'unit';
    const m = this.game.input.mouseNDC;
    const x = (m.x * 0.5 + 0.5) * window.innerWidth + 16;
    const y = (-m.y * 0.5 + 0.5) * window.innerHeight + 14;
    this.tooltip.style.left = `${Math.min(window.innerWidth - 270, x)}px`;
    this.tooltip.style.top = `${Math.min(window.innerHeight - 150, y)}px`;
  }

  private hideTooltip(): void {
    this.tooltip?.classList.add('hidden');
    this.tooltipShown = '';
  }

  private refreshDeath(): void {
    if (!this.death) return;
    const dead = !!RT.combat?.playerDead;
    this.death.classList.toggle('hidden', !dead);
  }

  private flashHit(red = true): void {
    if (!this.vignette) return;
    this.vignette.classList.toggle('red', red);
    this.vignette.classList.remove('flash');
    void this.vignette.offsetWidth;
    this.vignette.classList.add('flash');
  }

  // ---------------------------------------------------------------- toggles

  private toggleUi(): void {
    RT.uiHidden = !RT.uiHidden;
    byId('ui-root')?.classList.toggle('ui-hidden', RT.uiHidden);
    this.game.bus.emit('sfx', { name: RT.uiHidden ? 'window_close' : 'window_open' });
  }

  toggleMenu(force?: boolean): void {
    if (!this.menu) return;
    const open = force ?? this.menu.classList.contains('hidden');
    this.menu.classList.toggle('hidden', !open);
    this.game.bus.emit('sfx', { name: open ? 'window_open' : 'window_close' });
  }

  /** used by the debug harness + tests: is a given panel open? */
  panelOpen(id: string): boolean {
    const el2 = byId(id);
    return !!el2 && !el2.classList.contains('hidden');
  }
}

function bar(parent: HTMLElement, kind: string, label: string): HTMLElement {
  const wrap = el('div', `bar ${kind}`, parent);
  const fill = el('i', 'bar-fill', wrap);
  el('span', 'bar-text', wrap, '');
  wrap.setAttribute('aria-label', label);
  return fill;
}

function mobClassLabel(kind: string): string {
  if (kind.includes('wolf')) return 'Beast';
  if (kind.includes('kobold')) return 'Humanoid';
  return 'Humanoid';
}

function slotLabel(slot: string): string {
  return slot.charAt(0).toUpperCase() + slot.slice(1);
}

export const HUD_SLOT_SIZE = SLOT;
