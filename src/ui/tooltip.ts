/**
 * tooltip.ts — the single owner of the cursor tooltip (`#tooltip`) and of its styling.
 *
 * WHY THIS FILE EXISTS AS A SHARED CONTRACT (lane: ui-hud-map-polish, Round 3):
 * the tooltip markup used to be private methods on Hud.ts. Hud.ts is touched by more
 * than one lane, so the tooltip surface was lifted out here and Hud.ts now only calls
 * the functions exported below. THAT DELEGATION IS THE CONTRACT:
 *
 *   installTooltip(game)        — called once from Hud.init (owns the #tooltip element + CSS)
 *   refreshHoverTooltip()       — called from Hud.update's 10 Hz tick (world hover + live repaint)
 *   showUnitTooltip(kind, id)   — 'npc' | 'mob' | 'crate'
 *   showItemTooltip(itemId, o?) — bag cells, the character sheet's paper-doll, loot windows
 *   showAbilityTooltip(abilId)  — action-bar slots (installed here, see bindAbilitySlots)
 *   showInfoTooltip(title, rows)— plain labelled rows for the character sheet's stats
 *   hideTooltip() / isTooltipVisible() / tooltipText()
 *
 * Round 3 polish (this file only): Classic 1.12 item/ability anatomy (quality-coloured name,
 * `Quality · Slot`, real stat lines, stack/sell/quest rows, gold-silver-copper chips, LIVE
 * cooldown + uses-left + real refusal reason on abilities, live HP% on hostile units), a
 * cursor pin so a DOM cell's tooltip is not stomped by the 10 Hz world-hover repaint, and
 * two-axis viewport clamping with a left/up flip. Style is injected from a <style> block this
 * file owns — it does NOT edit ui.css / hud2.css (sibling lanes). `#tooltip` and every `.tt-*`
 * class name tools/gameplay_smoke.cjs asserts (`tooltip appears on hover`, `tooltip names the
 * creature`) are kept.
 */
import type { Game } from '../state/types';
import { RT, byId, el, QUALITY_COLOR, fmtMoney, mobLevelPrefix } from './Runtime';
import { item as itemDef } from '../data/items';
import { ABILITIES } from '../combat/Combat';

export type HoverKind = 'npc' | 'mob' | 'crate';

const STYLE_ID = 'wow-tooltip-style';
/** Keep this many CSS px of the tooltip inside the viewport on both axes. */
const EDGE = 8;

let tipEl: HTMLElement | null = null;
/**
 * WHO owns the surface right now — the fix that must never regress. `refreshHoverTooltip()`
 * runs on Hud's 10 Hz tick and hides a stale tooltip when the world raycast finds nothing, and
 * it may only ever hide a tooltip IT owns ('unit'). The base build stamped every tooltip 'unit',
 * so the first tick after a bag-cell mouseenter hid the item tooltip again. A DOM cell ('dom')
 * owns the surface until mouseleave.
 */
type TipSource = '' | 'unit' | 'dom';
let source: TipSource = '';
/**
 * A tooltip PINNED to a DOM cell (bag slot, paper-doll socket, action slot, stat row).
 * While a pin is set the world-hover raycast result is ignored — otherwise a mob standing
 * behind the open character sheet would overwrite the item tooltip 10 times a second.
 * `repaint` re-builds the markup so a pinned tooltip can show LIVE state (cooldowns, rage).
 */
let pin: { kind: 'ability' | 'item' | 'info'; key: string; repaint: () => void } | null = null;

const STYLE = `
#tooltip {
  position: absolute; z-index: 30; pointer-events: none; max-width: 280px;
  padding: 7px 9px 8px; border-radius: 2px;
  font: 12px/1.35 "Verdana", "Segoe UI", sans-serif; color: #e8e4d4;
  background: linear-gradient(180deg, rgba(24,17,10,.97), rgba(11,8,6,.97));
  border: 1px solid #8a6a2f;
  box-shadow: inset 0 0 0 1px #000, inset 0 0 12px rgba(0,0,0,.5), 0 4px 14px rgba(0,0,0,.72);
  text-shadow: 0 1px 1px #000;
}
#tooltip .tt-name { color: #fff; font-size: 13px; }
#tooltip .tt-name.hostile { color: #ff5b4a; }
#tooltip .tt-name.friendly { color: #4dff5c; }
#tooltip .tt-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
#tooltip .tt-item { color: #fff; font-size: 13px; }
#tooltip .tt-key { color: #6f6650; font-size: 10px; letter-spacing: .04em; }
#tooltip .tt-sub { color: #9d9683; font-size: 11px; margin-bottom: 2px; }
#tooltip .tt-stat { color: #1eff00; font-size: 11.5px; }
#tooltip .tt-armor { color: #f0e9d2; font-size: 11.5px; }
#tooltip .tt-dmg { color: #fff; font-size: 11.5px; }
#tooltip .tt-muted { color: #8d856c; font-size: 11px; }
#tooltip .tt-desc { color: #b8ae94; font-size: 11px; font-style: italic; margin-top: 3px; }
#tooltip .tt-text { color: #ded7c0; font-size: 11.5px; margin-top: 2px; }
#tooltip .tt-quest { color: #ffd94a; font-size: 11.5px; margin-top: 3px; }
#tooltip .tt-note { color: #ffd94a; font-size: 11px; margin-top: 3px; }
#tooltip .tt-warn { color: #ff6a6a; font-size: 11px; margin-top: 3px; }
#tooltip .tt-cool { color: #ffd94a; font-size: 11.5px; margin-top: 3px; }
#tooltip .tt-sep { height: 1px; background: rgba(201, 161, 60, .35); margin: 5px 0; }
#tooltip .tt-interact { color: #4dff5c; }
#tooltip .tt-interact.attack { color: #ff6a6a; }
#tooltip .tt-kv { display: flex; justify-content: space-between; gap: 10px; font-size: 11.5px; }
#tooltip .tt-kv b { color: #f0e6cc; font-weight: bold; }
#tooltip .tt-kv span { color: #9d9683; }
#tooltip .tt-price { display: flex; align-items: center; gap: 5px; margin-top: 4px; font-size: 11px; color: #b8ae94; }
#tooltip .tt-price .tt-coins { margin-left: auto; color: #f0e6cc; }
#tooltip .tt-coin {
  display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin: 0 2px 0 5px;
  vertical-align: -1px; box-shadow: inset 0 0 0 1px rgba(0,0,0,.85), 0 0 0 1px rgba(0,0,0,.6);
}
#tooltip .tt-coin.g { background: radial-gradient(circle at 34% 30%, #ffefad, #d8b13c 58%, #7a5a12); }
#tooltip .tt-coin.s { background: radial-gradient(circle at 34% 30%, #f2f4f8, #b9bfca 58%, #5f6672); }
#tooltip .tt-coin.c { background: radial-gradient(circle at 34% 30%, #f0b98a, #b06a35 58%, #5d3316); }
#tooltip .tt-hp { display: flex; align-items: center; gap: 6px; margin-top: 3px; font-size: 11px; color: #cfc7ae; }
#tooltip .tt-hp-bar {
  flex: 1 1 auto; height: 6px; min-width: 70px; background: #07070a;
  border: 1px solid #000; box-shadow: inset 0 0 0 1px rgba(201,161,60,.25); overflow: hidden;
}
#tooltip .tt-hp-bar i { display: block; height: 100%; background: linear-gradient(180deg, #ff6a6a, #b01c1c); }
#tooltip .tt-hp-bar.friendly i { background: linear-gradient(180deg, #57d977, #1c8a3a); }
`;

const QUALITY_NAME = ['Poor', 'Common', 'Uncommon', 'Rare'];

/** Classic writes these two-word slot names out in full on the item's second line. */
const SLOT_LABEL: Record<string, string> = {
  head: 'Head', neck: 'Neck', back: 'Back', chest: 'Chest', shirt: 'Shirt',
  legs: 'Legs', feet: 'Feet', hands: 'Hands', wrists: 'Wrists', waist: 'Waist',
  mainhand: 'Main Hand', offhand: 'Off Hand',
};

function mobClassLabel(kind: string): string {
  if (kind.includes('wolf')) return 'Beast';
  if (kind.includes('kobold')) return 'Humanoid';
  return 'Humanoid';
}

function slotLabel(slot: string): string {
  return SLOT_LABEL[slot] ?? (slot.charAt(0).toUpperCase() + slot.slice(1));
}

/**
 * `ItemDef.equip.stats` is a free-text string authored in src/data/items.ts (never a number
 * field), so the only honest thing is to re-lay it out, not to re-derive it: "DPS 4.8" becomes
 * the damage line, "+40 Armor" the armour line, "+2 Stamina" stays a green bonus. No
 * min/max damage, no attack speed and no `Requires Level` are printed, because `ItemDef`
 * carries none of those numbers and inventing them would be a fabricated tooltip.
 */
function statLines(stats: string): string {
  const out: string[] = [];
  for (const part of stats.split(/\s*,\s*/)) {
    const dps = /^DPS\s+([\d.]+)/i.exec(part);
    if (dps) { out.push(`<div class="tt-dmg">Damage: ${dps[1]} per second</div>`); continue; }
    const armor = /^\+?([\d.]+)\s*Armor$/i.exec(part);
    if (armor) { out.push(`<div class="tt-armor">Armor: +${armor[1]}</div>`); continue; }
    out.push(`<div class="tt-stat">${part}</div>`);
  }
  return out.join('');
}

/** Gold/Silver/Copper chips + the same amount spelled out by fmtMoney (Runtime.ts). */
function priceRow(copper: number, label: string): string {
  const g = Math.floor(copper / 10000);
  const s = Math.floor((copper % 10000) / 100);
  const c = Math.floor(copper % 100);
  const chips: string[] = [];
  if (g) chips.push(`${g}<span class="tt-coin g"></span>`);
  if (s) chips.push(`${s}<span class="tt-coin s"></span>`);
  if (c || !chips.length) chips.push(`${c}<span class="tt-coin c"></span>`);
  return `<div class="tt-price"><span>${label}</span><span class="tt-coins" title="${fmtMoney(copper)}">${chips.join(' ')}</span></div>`;
}

/** Build/locate the shared tooltip element + inject this file's stylesheet. Idempotent. */
export function installTooltip(game: Game): void {
  void game;
  const root = byId('ui-root');
  if (!root) return;
  ensureStyle();
  ensureHitStyle();
  tipEl = byId('tooltip');
  if (!tipEl) {
    tipEl = el('div', 'hidden', root);
    tipEl.id = 'tooltip';
  }
  tipEl.classList.add('hidden');
  source = '';
  pin = null;
  bindAbilitySlots();
}

/**
 * Real mouse hover needs one more thing: `#ui-root` is `pointer-events:none` and the
 * allow-list in ui.css is only `.clickable / .panel / button`, so bag cells and action-bar
 * slots never received a `mouseenter` at all and BOTH item and ability tooltips were
 * unreachable with a real cursor (measured on the base build: elementFromPoint over a bag
 * slot returns `#game`). Injected here rather than in ui.css/hud2.css because those files
 * belong to sibling lanes. (Lane tip b9c988b — keep.)
 */
const HIT_STYLE_ID = 'ui-hit-regions';
function ensureHitStyle(): void {
  if (typeof document === 'undefined' || document.getElementById(HIT_STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = HIT_STYLE_ID;
  s.textContent = `
#bag-bar .bag-slot, #action-bars .slot.filled { pointer-events: auto; }
`;
  (document.head || document.documentElement).appendChild(s);
}

function ensureStyle(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  s.textContent = STYLE;
  (document.head || document.documentElement).appendChild(s);
}

/**
 * Ability icons live in Hud-built action-bar slots; rather than edit Hud.ts, the
 * tooltip system binds its own mouseenter/mouseleave onto every `.slot[data-ability]`.
 * Safe to call repeatedly (a bound flag keeps it single-subscription).
 */
function bindAbilitySlots(): void {
  const host = byId('action-bars');
  if (!host) return;
  for (const s of Array.from(host.querySelectorAll<HTMLElement>('.slot[data-ability]'))) {
    if (s.dataset.tipBound) continue;
    s.dataset.tipBound = '1';
    const id = s.dataset.ability ?? '';
    s.addEventListener('mouseenter', () => showAbilityTooltip(id));
    s.addEventListener('mouseleave', () => hideTooltip());
  }
}

/**
 * Position near the cursor and reveal, clamped on BOTH axes to the live viewport: if the
 * box would run off the right/bottom edge it flips to the other side of the cursor, then
 * is pinned inside the margin, so a tooltip can never be pushed off-screen at 1280×720.
 * `from` is the ownership stamp — see TipSource; only 'unit' may be cleared by the tick.
 */
function showTooltipHtml(html: string, from: TipSource): void {
  if (!tipEl) return;
  if (tipEl.innerHTML !== html) tipEl.innerHTML = html;
  tipEl.classList.remove('hidden');
  source = from;
  const g = RT.game;
  const m = g?.input.mouseNDC ?? { x: 0, y: 0 };
  const mx = (m.x * 0.5 + 0.5) * window.innerWidth;
  const my = (-m.y * 0.5 + 0.5) * window.innerHeight;
  const w = tipEl.offsetWidth || 260;
  const h = tipEl.offsetHeight || 120;
  let x = mx + 16;
  let y = my + 14;
  if (x + w > window.innerWidth - EDGE) x = mx - w - 14;
  if (y + h > window.innerHeight - EDGE) y = my - h - 12;
  tipEl.style.left = `${Math.max(EDGE, Math.min(x, window.innerWidth - w - EDGE))}px`;
  tipEl.style.top = `${Math.max(EDGE, Math.min(y, window.innerHeight - h - EDGE))}px`;
}

export function hideTooltip(): void {
  tipEl?.classList.add('hidden');
  source = '';
  pin = null;
}

export function isTooltipVisible(): boolean {
  return !!tipEl && !tipEl.classList.contains('hidden');
}

export function tooltipText(): string {
  return tipEl?.innerText ?? '';
}

/** Show markup and remember what the cursor is over, so the 10 Hz tick can repaint it live. */
function showPinned(kind: 'ability' | 'item' | 'info', key: string, html: string, repaint: () => void): void {
  pin = { kind, key, repaint };
  showTooltipHtml(html, 'dom');
}

export function showUnitTooltip(kind: HoverKind, id: string): void {
  if (kind === 'npc') {
    const n = RT.npc?.byId(id);
    if (!n) return hideTooltip();
    const def = n.def;
    const quest = RT.quests?.markerList().find((m) => m.npcId === id);
    showTooltipHtml(`
      <div class="tt-name friendly">${def.name}</div>
      <div class="tt-sub">${def.title ? def.title : 'Citizen of Northshire'}</div>
      <div class="tt-sep"></div>
      <div class="tt-interact">Talk to ${def.name}</div>
      ${quest ? `<div class="tt-quest">${quest.kind === 'offer' ? 'A quest awaits.' : 'Wants to speak with you.'}</div>` : ''}
    `, 'unit');
  } else if (kind === 'mob') {
    const m = RT.enemy?.find(id);
    if (!m) return hideTooltip();
    const lvl = RT.combat && m.level > RT.combat.level + 2 ? '??' : String(m.level);
    // Live HP: MobHandle carries hp/maxHp and Hud's nameplate already reads them, so the
    // tooltip can honestly show the same number (Classic's own tooltip has no HP line —
    // this is the lane's readable-aggro polish, driven by real state, never a fixed value).
    const pct = m.maxHp > 0 ? Math.max(0, Math.min(100, Math.round((m.hp / m.maxHp) * 100))) : 0;
    showTooltipHtml(`
      <div class="tt-name hostile">${mobLevelPrefix(m.level, RT.combat?.level ?? 1)}${m.name}</div>
      <div class="tt-sub">Level ${lvl} ${mobClassLabel(m.kind)}${m.stats.aggression === 'hostile' ? ' · Attacks on sight' : ' · Defensive'}</div>
      <div class="tt-hp"><span>Health ${pct}%</span><span class="tt-hp-bar"><i style="width:${pct}%"></i></span></div>
      <div class="tt-sep"></div>
      <div class="tt-interact attack">Attack ${m.name}</div>
    `, 'unit');
  } else {
    showTooltipHtml('<div class="tt-name">Harvest Crate</div><div class="tt-sub">Milly Osworth\'s grapes</div><div class="tt-sep"></div><div class="tt-interact">Open Crate</div>', 'unit');
  }
}

export function showItemTooltip(itemId: string, opts?: { note?: string; label?: string }): void {
  const build = (): string => {
    const d = itemDef(itemId);
    const quality = QUALITY_NAME[d.quality] ?? 'Common';
    const color = QUALITY_COLOR[d.quality] ?? '#ffffff';
    const kindLine = opts?.label ?? `${quality} · ${d.equip ? slotLabel(d.equip.slot) : 'Item'}`;
    return `
      <div class="tt-item" style="color:${color}">${d.name}</div>
      <div class="tt-sub">${kindLine}</div>
      ${d.equip?.stats ? statLines(d.equip.stats) : ''}
      ${d.stack && d.stack > 1 ? `<div class="tt-sub">Stackable: ${d.stack}</div>` : ''}
      ${d.desc ? `<div class="tt-desc">${d.desc}</div>` : ''}
      ${d.questItem ? '<div class="tt-quest">Quest Item</div>' : ''}
      ${d.value ? priceRow(d.value, 'Sell Price:') : ''}
      ${opts?.note ? `<div class="tt-note">${opts.note}</div>` : ''}
    `;
  };
  showPinned('item', itemId, build(), () => showTooltipHtml(build(), 'dom'));
}

/** Labelled key/value rows for a non-item surface (the character sheet's stats). */
export function showInfoTooltip(title: string, rows: [string, string][], desc?: string): void {
  const build = (): string => `
    <div class="tt-item">${title}</div>
    <div class="tt-sep"></div>
    ${rows.map(([k, v]) => `<div class="tt-kv"><span>${k}</span><b>${v}</b></div>`).join('')}
    ${desc ? `<div class="tt-desc">${desc}</div>` : ''}
  `;
  showPinned('info', title, build(), () => showTooltipHtml(build(), 'dom'));
}

export function showAbilityTooltip(abilityId: string): void {
  const ab = ABILITIES.find((a) => a.id === abilityId);
  if (!ab) return hideTooltip();
  const build = (): string => {
    const st = RT.combat?.abilityStates().find((s) => s.def.id === abilityId);
    const meta: string[] = [];
    if (ab.rage > 0) meta.push(`${ab.rage} Rage`);
    if (ab.cd > 0) meta.push(`${ab.cd} sec cooldown`);
    if (ab.maxCharges) meta.push(`${ab.maxCharges} charges`);
    // LIVE state off the same CombatSystem.abilityStates() flag Hud greys the slot with:
    // remaining seconds while its own cooldown runs, the GCD otherwise, and the system's
    // real refusal reason ("Not enough Rage", "No uses left") when the slot is greyed.
    const lines: string[] = [];
    if (st) {
      if (st.cdRemaining > 0.05) lines.push(`<div class="tt-cool">Cooldown: ${st.cdRemaining.toFixed(1)} sec</div>`);
      else if (st.cdRemaining <= 0.05 && RT.combat && RT.combat.gcdRemaining > 0.05) {
        lines.push(`<div class="tt-cool">Global Cooldown: ${RT.combat.gcdRemaining.toFixed(1)} sec</div>`);
      }
      if (ab.maxCharges) lines.push(`<div class="tt-note">Uses left: ${st.charges} of ${ab.maxCharges}</div>`);
      if (!st.usable && st.reason && !/^\d/.test(st.reason) && st.reason !== 'Global Cooldown') {
        lines.push(`<div class="tt-warn">${st.reason}</div>`);
      }
    }
    return `
      <div class="tt-head"><span class="tt-item">${ab.name}</span><span class="tt-key">Key ${ab.key}</span></div>
      ${meta.length ? `<div class="tt-sub">${meta.join(' · ')}</div>` : '<div class="tt-sub">No cost</div>'}
      <div class="tt-text">${ab.desc}</div>
      ${lines.join('')}
    `;
  };
  showPinned('ability', abilityId, build(), () => showTooltipHtml(build(), 'dom'));
}

/**
 * 10 Hz repaint, driven by Hud.update. Two jobs:
 *  · while the cursor is PINNED to a DOM cell, re-render that cell (live cooldowns, live
 *    stats) and leave the world-hover raycast alone;
 *  · otherwise follow RT.hover — show the unit under the cursor, hide when it is empty.
 */
export function refreshHoverTooltip(): void {
  if (pin) {
    if (!isTooltipVisible()) pin = null;
    else pin.repaint();
    return;
  }
  const h = RT.hover;
  if (!h) { if (source === 'unit') hideTooltip(); return; }
  showUnitTooltip(h.type, h.id);
}

/** Test/QA hook so a driver can open a panel tooltip without a trusted mouse move. */
export function setTooltipOpen(on: boolean): void {
  if (!on) hideTooltip();
}
