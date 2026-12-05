/**
 * CharacterPanel.ts — B21: the `KeyC` Character Info panel (READ-ONLY).
 *
 * WHY IT SELF-INSTALLS: global key routing lives in src/core/Input.ts (frozen, Director-owned)
 * and system wiring lives in src/main.ts (frozen) — this lane may not edit either. So the panel
 * installs its OWN window `keydown` listener and is bootstrapped from `installDebugApi` (which
 * already runs once from CombatSystem.init), needing no edit to the frozen files. The listener
 * guards against typing context exactly the way Input.ts/Chat.ts do, so `C` typed into the chat
 * box or the boot-card name field never toggles the sheet.
 *
 * DIRECTOR RULING (docs/BASELINE_DIRECTOR_CHECK.md "B21 decided"): this is a READ-ONLY Character
 * Info sheet — Name · level · class, Health, Rage, Damage, Kills, and Experience against the REAL
 * curve (src/data/xpCurve.ts), plus the six known abilities. NO equipment paperdoll: ItemDef has
 * an `equip` field but no equipping system ships, so a paperdoll would be a false surface.
 *
 * Style is injected in a <style> block this file owns — it does NOT touch ui.css/hud2.css/vfx.css
 * (sibling lanes). The sheet is appended into #ui-root and is click-through (pointer-events:none).
 */
import type { Game } from '../state/types';
import { RT, byId, el, clamp, PLAYER_NAME } from './Runtime';
import { XP_TO_NEXT, MAX_LEVEL } from '../data/xpCurve';

const PANEL_ID = 'character-panel';
const STYLE_ID = 'character-panel-style';

let installed = false;
let panel: HTMLElement | null = null;
let open = false;

// fill targets — populated by buildPanel()
let nameEl!: HTMLElement;
let levelEl!: HTMLElement;
let hpEl!: HTMLElement;
let rageEl!: HTMLElement;
let dmgEl!: HTMLElement;
let killsEl!: HTMLElement;
let xpTextEl!: HTMLElement;
let xpNextEl!: HTMLElement;
let xpBarEl!: HTMLElement;
let abilityListEl!: HTMLElement;

const CSS = `
#character-panel {
  position: absolute; top: 74px; left: 130px; width: 320px; padding: 12px 14px 14px;
  z-index: 20; pointer-events: none;
  font: 13px/1.4 "Verdana", "Segoe UI", sans-serif; color: #e8dcc0;
  background: linear-gradient(180deg, #241a10, #1b130b);
  border: 1px solid #7a5a2c; border-radius: 4px;
  box-shadow: 0 6px 22px rgba(0,0,0,.6), inset 0 0 0 1px rgba(120,90,40,.35);
  text-shadow: 0 1px 1px #000;
}
#character-panel.hidden { display: none; }
#character-panel .cp-head {
  display: flex; align-items: baseline; gap: 8px; padding-bottom: 7px; margin-bottom: 8px;
  border-bottom: 1px solid #6b5128;
}
#character-panel .cp-name { color: #ffd100; font-size: 15px; font-weight: bold; }
#character-panel .cp-level { color: #b8a878; font-size: 12px; }
#character-panel .cp-row { display: flex; justify-content: space-between; padding: 2px 0; }
#character-panel .cp-k { color: #9a8a68; }
#character-panel .cp-v { color: #f0e6cc; font-weight: bold; }
#character-panel .cp-xp { margin-top: 8px; }
#character-panel .cp-xp-bar {
  height: 8px; margin-top: 3px; background: #2a2016; border: 1px solid #6b5128; border-radius: 2px;
  overflow: hidden;
}
#character-panel .cp-xp-fill { height: 100%; width: 0%; background: linear-gradient(180deg,#b060ff,#6f2fa0); }
#character-panel .cp-xp-next { color: #9a8a68; font-size: 11px; margin-top: 2px; }
#character-panel .cp-abilities-h {
  margin: 10px 0 4px; padding-top: 7px; border-top: 1px solid #6b5128;
  color: #c9a13c; font-size: 12px; font-weight: bold; letter-spacing: .04em;
}
#character-panel .cp-abilities { margin: 0; padding: 0; list-style: none; }
#character-panel .cp-ability { padding: 2px 0; }
#character-panel .cp-ability b { color: #e8dcc0; }
#character-panel .cp-ability-desc { color: #8a7a58; font-size: 11px; display: block; padding-left: 8px; }
#character-panel .cp-foot { margin-top: 9px; color: #6a5c40; font-size: 10px; text-align: center; }
`;

function ensureStyle(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  s.textContent = CSS;
  (document.head || document.documentElement).appendChild(s);
}

/** Same editable-target guard Input.ts's isEditableTarget + Chat.ts's textFocus use. */
function editable(t: EventTarget | null): boolean {
  const e = t as HTMLElement | null;
  if (!e || !e.tagName) return false;
  return e.tagName === 'INPUT' || e.tagName === 'TEXTAREA' || e.tagName === 'SELECT'
    || e.isContentEditable === true || e.id === 'chat-input';
}

function onKey(e: KeyboardEvent): void {
  // Leave a real copy shortcut (Ctrl/Cmd/C) alone; only a bare KeyC toggles the sheet.
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key !== 'c' && e.key !== 'C') return;
  if (editable(e.target)) return;          // typing `c` in chat / name field must not toggle
  if (RT.textFocus) return;
  if (RT.phase !== 'play') return;         // don't pop it over the parchment boot card
  toggle();
  e.preventDefault();
}

function toggle(): void {
  if (open) close(); else show();
}

function show(): void {
  if (!panel) return;
  refresh();
  panel.classList.remove('hidden');
  open = true;
}

function close(): void {
  if (!panel) return;
  panel.classList.add('hidden');
  open = false;
}

/** Re-read the live systems and repaint. Public surface stays READ-ONLY. */
function refresh(): void {
  if (!panel) return;
  const c = RT.combat;
  const level = c?.level ?? 1;
  const idx = Math.min(level, MAX_LEVEL) - 1;
  const curveNext = XP_TO_NEXT[idx] ?? 0;                 // the REAL curve (xpCurve.ts)
  const xp = c?.xp ?? 0;
  const xpNext = c?.xpToNext ?? curveNext;                // what Combat actually uses
  const pct = clamp(xpNext > 0 ? xp / xpNext : 0, 0, 1);

  nameEl.textContent = PLAYER_NAME;
  levelEl.textContent = `Level ${level} Warrior`;
  hpEl.textContent = c ? `${Math.round(c.playerHp)} / ${c.playerHpMax}` : '— / —';
  rageEl.textContent = c ? `${Math.round(c.playerRage)} / ${c.rageMax}` : '0 / 100';
  dmgEl.textContent = c ? `${c.stats.damageDealt}` : '0';   // total damage dealt
  killsEl.textContent = c ? `${c.stats.kills}` : '0';

  xpTextEl.textContent = `Experience: ${xp} / ${curveNext} (${Math.round(pct * 100)}%)`;
  xpNextEl.textContent = `${Math.max(0, xpNext - xp)} XP to level ${Math.min(level + 1, MAX_LEVEL)}`;
  xpBarEl.style.width = `${(pct * 100).toFixed(1)}%`;

  abilityListEl.innerHTML = '';
  const states = c ? c.abilityStates() : [];
  for (const st of states) {
    const li = el('li', 'cp-ability', abilityListEl);
    el('b', '', li, st.def.name);
    el('span', 'cp-ability-desc', li, st.def.desc);
  }
}

function buildPanel(game: Game): void {
  const root = byId('ui-root');
  if (!root) return;
  panel = el('div', 'hidden', root);
  panel.id = PANEL_ID;

  const head = el('div', 'cp-head', panel);
  nameEl = el('span', 'cp-name', head, PLAYER_NAME);
  levelEl = el('span', 'cp-level', head, '');

  const row = (label: string, v: HTMLElement): void => {
    const r = el('div', 'cp-row', panel as HTMLElement);
    el('span', 'cp-k', r, label);
    r.appendChild(v);
  };
  dmgEl = el('span', 'cp-v');
  killsEl = el('span', 'cp-v');
  hpEl = el('span', 'cp-v');
  rageEl = el('span', 'cp-v');
  row('Damage', dmgEl);
  row('Kills', killsEl);
  row('Health', hpEl);
  row('Rage', rageEl);

  const xpWrap = el('div', 'cp-xp', panel);
  xpTextEl = el('div', 'cp-k', xpWrap, '');
  const bar = el('div', 'cp-xp-bar', xpWrap);
  xpBarEl = el('div', 'cp-xp-fill', bar);
  xpNextEl = el('div', 'cp-xp-next', xpWrap, '');

  el('div', 'cp-abilities-h', panel, 'Abilities');
  abilityListEl = el('ul', 'cp-abilities', panel);
  el('div', 'cp-foot', panel, 'Press C to close');

  // Live refresh while open — only keys the contract BusEvents guarantees.
  game.bus.on('xp.gained', () => { if (open) refresh(); });
  game.bus.on('levelup', () => { if (open) refresh(); });
  game.bus.on('mob.died', () => { if (open) refresh(); });
}

/** Idempotent bootstrap — called once from installDebugApi (Runtime.ts). */
export function installCharacterPanel(game: Game): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  ensureStyle();
  buildPanel(game);
  window.addEventListener('keydown', onKey);
}

/** Test/QA hook: programmatically open/close the sheet (used by the evidence driver). */
export function setCharacterPanelOpen(on: boolean): void {
  if (on) show(); else close();
}
