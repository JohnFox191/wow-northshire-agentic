/**
 * tooltip.ts — the single owner of the cursor tooltip (`#tooltip`).
 *
 * WHY THIS FILE EXISTS AS A SHARED CONTRACT (lane: ui-hud-map-polish, Round 3):
 * the tooltip markup used to be private methods on Hud.ts. Hud.ts is touched by more
 * than one lane, so the tooltip surface was lifted out here and Hud.ts now only calls
 * the functions exported below. THAT DELEGATION IS THE CONTRACT:
 *
 *   installTooltip(game)        — called once from Hud.init (owns the #tooltip element)
 *   refreshHoverTooltip()       — called from Hud.update's 10 Hz tick (world hover)
 *   showUnitTooltip(kind, id)   — 'npc' | 'mob' | 'crate'
 *   showItemTooltip(itemId)     — bag cells + any future gear cell
 *   showAbilityTooltip(abilId)  — action-bar slots (installed here, see bindAbilitySlots)
 *   hideTooltip() / isTooltipVisible()
 *
 * Owner of this file + src/ui/tooltip.css: L3 worker `character-sheet-tooltips`.
 * Do not move these functions back into Hud.ts and do not edit Hud.ts for tooltip work.
 */
import type { Game } from '../state/types';
import { RT, byId, el, mobLevelPrefix } from './Runtime';
import { item as itemDef } from '../data/items';
import { ABILITIES } from '../combat/Combat';

export type HoverKind = 'npc' | 'mob' | 'crate';

let tipEl: HTMLElement | null = null;

function mobClassLabel(kind: string): string {
  if (kind.includes('wolf')) return 'Beast';
  if (kind.includes('kobold')) return 'Humanoid';
  return 'Humanoid';
}

function slotLabel(slot: string): string {
  return slot.charAt(0).toUpperCase() + slot.slice(1);
}

/**
 * Real mouse hover needs one more thing: `#ui-root` is `pointer-events:none` and the
 * allow-list in ui.css is only `.clickable / .panel / button`, so bag cells and action-bar
 * slots never received a `mouseenter` at all and BOTH item and ability tooltips were
 * unreachable with a real cursor (measured on the base build: elementFromPoint over a bag
 * slot returns `#game`, and the lane's evidence driver failed both hover rows).
 * Injected here rather than in ui.css/hud2.css because those files belong to sibling lanes.
 * Slots are also the mouse-cast targets the action bar already listens for (mousedown).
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

/** Build/locate the shared tooltip element. Idempotent. */
export function installTooltip(game: Game): void {
  void game;
  const root = byId('ui-root');
  if (!root) return;
  ensureHitStyle();
  tipEl = byId('tooltip');
  if (!tipEl) {
    tipEl = el('div', 'hidden', root);
    tipEl.id = 'tooltip';
  }
  tipEl.classList.add('hidden');
  source = '';
  bindAbilitySlots();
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

/** Position near the cursor (same anchor math Hud always used) and reveal. */
/**
 * Who is showing right now. This is the whole point of the field: `refreshHoverTooltip()`
 * runs on Hud's 10 Hz tick and hides a STALE TOOLTIP when the world raycast finds nothing —
 * and it must only ever hide a tooltip IT owns. The base build stamped every tooltip 'unit'
 * (Hud.ts `tooltipShown = 'unit'` inside showTooltip), so the first tick after a bag-cell
 * mouseenter hid the item tooltip again: two consecutive evidence rows failed red with a
 * visible-then-instantly-cleared tooltip. Hovering a DOM cell now owns the surface.
 */
type TipSource = '' | 'unit' | 'dom';
let source: TipSource = '';

function showTooltipHtml(html: string, from: TipSource): void {
  if (!tipEl) return;
  if (tipEl.innerHTML !== html) tipEl.innerHTML = html;
  tipEl.classList.remove('hidden');
  source = from;
  const g = RT.game;
  const m = g?.input.mouseNDC ?? { x: 0, y: 0 };
  const w = tipEl.offsetWidth || 260;
  const h = tipEl.offsetHeight || 120;
  const x = (m.x * 0.5 + 0.5) * window.innerWidth + 16;
  const y = (-m.y * 0.5 + 0.5) * window.innerHeight + 14;
  tipEl.style.left = `${Math.max(4, Math.min(window.innerWidth - w - 8, x))}px`;
  tipEl.style.top = `${Math.max(4, Math.min(window.innerHeight - h - 8, y))}px`;
}

export function hideTooltip(): void {
  tipEl?.classList.add('hidden');
  source = '';
}

export function isTooltipVisible(): boolean {
  return !!tipEl && !tipEl.classList.contains('hidden');
}

export function tooltipText(): string {
  return tipEl?.innerText ?? '';
}

function showUnitTooltipInternal(kind: HoverKind, id: string): void {
  if (kind === 'npc') {
    const n = RT.npc?.byId(id);
    if (!n) return hideTooltip();
    const def = n.def;
    const quest = RT.quests?.markerList().find((m) => m.npcId === id);
    showTooltipHtml(`
      <div class="tt-name">${def.name}</div>
      <div class="tt-sub">${def.title ? def.title : 'Citizen of Northshire'}</div>
      <div class="tt-sep"></div>
      <div class="tt-interact">Talk to ${def.name}</div>
      ${quest ? `<div class="tt-quest">${quest.kind === 'offer' ? 'A quest awaits.' : 'Wants to speak with you.'}</div>` : ''}
    `, 'unit');
  } else if (kind === 'mob') {
    const m = RT.enemy?.find(id);
    if (!m) return hideTooltip();
    const lvl = RT.combat && m.level > RT.combat.level + 2 ? '??' : String(m.level);
    showTooltipHtml(`
      <div class="tt-name hostile">${mobLevelPrefix(m.level, RT.combat?.level ?? 1)}${m.name}</div>
      <div class="tt-sub">Level ${lvl} ${mobClassLabel(m.kind)}${m.stats.aggression === 'hostile' ? ' · Attacks on sight' : ' · Defensive'}</div>
      <div class="tt-sep"></div>
      <div class="tt-interact attack">Attack ${m.name}</div>
    `, 'unit');
  } else {
    showTooltipHtml('<div class="tt-name">Harvest Crate</div><div class="tt-sub">Milly Osworth\'s grapes</div><div class="tt-sep"></div><div class="tt-interact">Open Crate</div>', 'unit');
  }
}

export function showItemTooltip(itemId: string): void {
  const d = itemDef(itemId);
  showTooltipHtml(`
    <div class="tt-item">${d.name}</div>
    <div class="tt-sub">${['Poor', 'Common', 'Uncommon', 'Rare'][d.quality] ?? 'Common'}${d.equip ? ` · ${slotLabel(d.equip.slot)}` : ' · Item'}</div>
    ${d.equip?.stats ? `<div class="tt-stat">${d.equip.stats}</div>` : ''}
    ${d.desc ? `<div class="tt-desc">${d.desc}</div>` : ''}
    ${d.questItem ? '<div class="tt-quest">Quest Item</div>' : ''}
  `, 'dom');
}

export function showAbilityTooltip(abilityId: string): void {
  const ab = ABILITIES.find((a) => a.id === abilityId);
  if (!ab) return hideTooltip();
  showTooltipHtml(`
    <div class="tt-item">${ab.name}</div>
    <div class="tt-sub">Rage ${ab.rage}${ab.cd > 0 ? ` · ${ab.cd} sec cooldown` : ''}</div>
    <div class="tt-desc">${ab.desc}</div>
  `, 'dom');
}

/** 10 Hz world-hover repaint, driven by Hud.update (RT.hover is the throttled raycast). */
export function showUnitTooltip(kind: HoverKind, id: string): void {
  showUnitTooltipInternal(kind, id);
}

/**
 * 10 Hz world-hover repaint, driven by Hud.update (RT.hover is the throttled raycast).
 * A DOM-owned tooltip (bag cell / action slot) is NEVER cleared here — the mouseleave
 * handler that put it up is the only thing allowed to take it down.
 */
export function refreshHoverTooltip(): void {
  const h = RT.hover;
  if (!h) { if (source === 'unit') hideTooltip(); return; }
  showUnitTooltipInternal(h.type, h.id);
}

/** Test/QA hook so a driver can open a panel tooltip without a trusted mouse move. */
export function setTooltipOpen(on: boolean): void {
  if (!on) hideTooltip();
}
