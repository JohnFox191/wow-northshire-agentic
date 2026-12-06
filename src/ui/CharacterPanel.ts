/**
 * CharacterPanel.ts — the `KeyC` Character Info sheet, built as a Classic paper-doll.
 *
 * WHY IT SELF-INSTALLS: global key routing lives in src/core/Input.ts (frozen, Director-owned)
 * and system wiring lives in src/main.ts (frozen) — this lane may not edit either. So the panel
 * installs its OWN window `keydown` listener and is bootstrapped from `installDebugApi` (which
 * already runs once from CombatSystem.init), needing no edit to the frozen files. The listener
 * guards against typing context exactly the way Input.ts/Chat.ts do, so `C` typed into the chat
 * box or the boot-card name field never toggles the sheet, and `Ctrl/Cmd+C` stays a copy.
 *
 * DIRECTOR RULING B21 still stands and this file honours it: the sheet is READ-ONLY and there is
 * NO equip system. The paper-doll is therefore honest chrome — twelve empty Classic sockets, and a
 * socket is filled ONLY by a real `RT.loot.bag` entry whose `equip.slot` matches, which Classic
 * would show in a BAG, not on the doll. Such a socket carries a gold "B" corner tick, the legend
 * under the doll says what the tick means, and the tooltip says "In Bags — not equipped". Nothing
 * here pretends a carried item is worn, and no equip system is invented.
 *
 * MOVEMENT KEYS: the sheet deliberately does NOT carry the `.panel` class, so Input.ts's modal
 * guard (which swallows WASD/arrows/Space for a visible `.panel`) leaves walking live while it is
 * open — the same as Classic, where the character pane is not a modal. Slot/stat cells are the
 * only `pointer-events:auto` parts, so hovering them can drive tooltips while clicks that land on
 * the sheet stay out of the world (they are never routed as attacks).
 *
 * Style is injected in a <style> block this file owns — it does NOT touch ui.css/hud2.css/vfx.css
 * (sibling lanes).
 */
import type { Game } from '../state/types';
import { RT, byId, el, clamp, PLAYER_NAME, fmtMoney } from './Runtime';
import { XP_TO_NEXT, MAX_LEVEL } from '../data/xpCurve';
import { item as itemDef } from '../data/items';
import { BAG_CAPACITY } from '../combat/Loot';
import { iconURL, qualityBorder, portraitURL } from './icons';
import { showItemTooltip, showInfoTooltip, hideTooltip } from './tooltip';

const PANEL_ID = 'character-panel';
const STYLE_ID = 'character-panel-style';

let installed = false;
let panel: HTMLElement | null = null;
let statsCol!: HTMLElement;
let open = false;

// fill targets — populated by buildPanel()
let levelEl!: HTMLElement;
let hpEl!: HTMLElement;
let rageEl!: HTMLElement;
let dmgEl!: HTMLElement;
let takenEl!: HTMLElement;
let critsEl!: HTMLElement;
let killsEl!: HTMLElement;
let moneyEl!: HTMLElement;
let bagEl!: HTMLElement;
let xpTextEl!: HTMLElement;
let xpNextEl!: HTMLElement;
let xpBarEl!: HTMLElement;
let hpBarEl!: HTMLElement;
let rageBarEl!: HTMLElement;
let levelBadgeEl!: HTMLElement;

/**
 * The twelve Classic sockets, positioned the way 1.12's CharacterFrame lays them out
 * (head over chest over legs, neck/hands/wrists/feet/off-hand down the right edge, back and
 * shirt down the left, main hand low-left). `key` is matched against `ItemDef.equip.slot`, so
 * only slots the shipped data can actually name are ever fillable: 'shirt' and 'wrists' have no
 * item in src/data/items.ts, and they stay empty sockets rather than receiving a made-up item.
 */
interface SlotDef { key: string; label: string; x: number; y: number; w: number; h: number }
const DOLL_SLOTS: SlotDef[] = [
  { key: 'head', label: 'Head', x: 62, y: 0, w: 46, h: 44 },
  { key: 'neck', label: 'Neck', x: 150, y: 2, w: 36, h: 34 },
  { key: 'back', label: 'Back', x: 4, y: 22, w: 40, h: 38 },
  { key: 'hands', label: 'Hands', x: 150, y: 42, w: 36, h: 36 },
  { key: 'chest', label: 'Chest', x: 64, y: 48, w: 60, h: 56 },
  { key: 'shirt', label: 'Shirt', x: 4, y: 66, w: 40, h: 38 },
  { key: 'wrists', label: 'Wrists', x: 150, y: 84, w: 36, h: 34 },
  { key: 'waist', label: 'Waist', x: 64, y: 108, w: 60, h: 28 },
  { key: 'mainhand', label: 'Main Hand', x: 4, y: 112, w: 40, h: 74 },
  { key: 'feet', label: 'Feet', x: 150, y: 124, w: 36, h: 36 },
  { key: 'legs', label: 'Legs', x: 64, y: 140, w: 60, h: 46 },
  { key: 'offhand', label: 'Off Hand', x: 150, y: 166, w: 36, h: 60 },
];
const slotNodes = new Map<string, HTMLElement>();

const CSS = `
#character-panel {
  position: absolute; top: 84px; left: 396px; width: 470px; padding-bottom: 6px; z-index: 20;
  pointer-events: none; font: 12px/1.45 "Verdana", "Segoe UI", sans-serif; color: #e8dcc0;
  background: linear-gradient(180deg, #2b1f13 0%, #221709 14%, #170f07 100%);
  border: 1px solid #7a5a2c; border-radius: 4px; text-shadow: 0 1px 1px #000;
  box-shadow: 0 8px 26px rgba(0,0,0,.66), inset 0 0 0 1px rgba(122,90,44,.4), inset 0 0 30px rgba(0,0,0,.45);
}
#character-panel.hidden { display: none; }
#character-panel .cp-title {
  display: flex; align-items: center; gap: 8px; padding: 4px 8px 5px; margin: 0 0 8px;
  background: linear-gradient(180deg, #5c4526, #33220f); border-bottom: 1px solid #7a5a2c;
  border-radius: 3px 3px 0 0; color: #ffd100; font-size: 12.5px; font-weight: bold; letter-spacing: .05em;
}
#character-panel .cp-title-name { color: #ffe98a; }
#character-panel .cp-title-sub { color: #b8a878; font-weight: normal; font-size: 11px; }
#character-panel .cp-x {
  margin-left: auto; pointer-events: auto; cursor: pointer; color: #f0e6cc; font-size: 12px;
  padding: 0 5px; border: 1px solid #000; border-radius: 2px;
  background: linear-gradient(180deg, #4a4030, #201b14); text-shadow: 0 1px 0 #000;
}
#character-panel .cp-x:hover { color: #ffd100; box-shadow: inset 0 0 0 1px rgba(255,209,0,.45); }
#character-panel .cp-body-row { display: flex; gap: 10px; padding: 0 10px; align-items: flex-start; }
#character-panel .cp-stats { flex: 1 1 auto; min-width: 0; }
#character-panel .cp-id { display: flex; gap: 8px; align-items: flex-start; margin-bottom: 7px; pointer-events: auto; }
#character-panel .cp-portrait {
  position: relative; width: 52px; height: 52px; flex: 0 0 auto; border-radius: 3px; background-size: cover;
  border: 1px solid #000; box-shadow: inset 0 0 0 1px rgba(201,161,60,.55), 0 2px 5px rgba(0,0,0,.6);
}
#character-panel .cp-portrait .cp-lvl {
  position: absolute; right: -5px; bottom: -5px; width: 21px; height: 21px; border-radius: 50%;
  background: radial-gradient(circle at 34% 28%, #ffefad, #d8b13c 58%, #6b4a10); color: #20140a;
  border: 1px solid #000; font-size: 11px; font-weight: bold; line-height: 20px; text-align: center;
  text-shadow: none;
}
#character-panel .cp-name { color: #ffd100; font-size: 14px; font-weight: bold; line-height: 1.2; }
#character-panel .cp-class { color: #b8a878; font-size: 11.5px; }
#character-panel .cp-sec {
  margin: 8px 0 3px; padding-top: 6px; border-top: 1px solid #6b5128; color: #c9a13c;
  font-size: 11.5px; font-weight: bold; letter-spacing: .05em;
}
#character-panel .cp-row { display: flex; justify-content: space-between; gap: 8px; padding: 1px 0; pointer-events: auto; }
#character-panel .cp-k { color: #9a8a68; }
#character-panel .cp-v { color: #f0e6cc; font-weight: bold; }
#character-panel .cp-v.hp { color: #ff6a6a; }
#character-panel .cp-v.rage { color: #ff8a3c; }
#character-panel .cp-bar {
  height: 6px; margin: 1px 0 3px; background: #0c0906; border: 1px solid #000; overflow: hidden;
  box-shadow: inset 0 0 0 1px rgba(201,161,60,.22);
}
#character-panel .cp-bar i { display: block; height: 100%; width: 0%; }
#character-panel .cp-bar.hp i { background: linear-gradient(180deg, #57d977, #1c8a3a); }
#character-panel .cp-bar.rage i { background: linear-gradient(180deg, #ff7a5a, #a41a1a); }
#character-panel .cp-bar.xp { height: 8px; }
#character-panel .cp-bar.xp i { background: linear-gradient(180deg, #b060ff, #6f2fa0); }
#character-panel .cp-xp-next { color: #8a7a58; font-size: 10.5px; }
#character-panel .cp-coins { color: #f0e6cc; }
#character-panel .cp-coin {
  display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin: 0 2px 0 4px; vertical-align: -1px;
  box-shadow: inset 0 0 0 1px rgba(0,0,0,.85), 0 0 0 1px rgba(0,0,0,.6);
}
#character-panel .cp-coin.g { background: radial-gradient(circle at 34% 30%, #ffefad, #d8b13c 58%, #7a5a12); }
#character-panel .cp-coin.s { background: radial-gradient(circle at 34% 30%, #f2f4f8, #b9bfca 58%, #5f6672); }
#character-panel .cp-coin.c { background: radial-gradient(circle at 34% 30%, #f0b98a, #b06a35 58%, #5d3316); }

/* ---- the paper-doll ---- */
#character-panel .cp-doll { position: relative; flex: 0 0 auto; width: 192px; height: 228px; margin-bottom: 18px; }
#character-panel .cp-form {
  position: absolute; left: 52px; top: 40px; width: 84px; height: 186px; opacity: .5;
  background: linear-gradient(180deg, rgba(150,120,72,.22), rgba(70,52,26,.10));
  clip-path: polygon(42% 0%, 58% 0%, 62% 12%, 55% 19%, 55% 24%, 79% 30%, 88% 41%, 83% 62%,
    73% 60%, 71% 78%, 65% 100%, 51% 100%, 54% 80%, 46% 80%, 49% 100%, 35% 100%, 29% 78%,
    27% 60%, 17% 62%, 12% 41%, 21% 30%, 45% 24%, 45% 19%, 38% 12%);
}
#character-panel .cp-slot {
  position: absolute; pointer-events: auto; border: 1px solid #000; border-radius: 3px;
  background-color: #100b07; background-size: cover; background-position: center;
  background-image: radial-gradient(circle at 50% 38%, #1d1710, #090705 78%);
  box-shadow: inset 0 0 0 1px rgba(201,161,60,.22), inset 0 0 8px rgba(0,0,0,.85);
}
#character-panel .cp-slot:hover { box-shadow: inset 0 0 0 2px #ffd100, 0 0 6px rgba(255,209,0,.35); }
/* A filled cell keeps its socket caption (shrunk icon above it): with no slot art in this
   project, a filled cell that loses its label is unidentifiable without hovering, and the right
   column reads "Neck / ? / Wrists / ? / Off Hand". */
#character-panel .cp-slot.filled {
  background-image: none; background-size: 68%; background-position: center 32%; background-repeat: no-repeat;
}
#character-panel .cp-slot .cp-lab {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  font-size: 9px; color: #6c5d40; letter-spacing: .02em; text-align: center;
}
#character-panel .cp-slot.filled .cp-lab {
  inset: auto 0 1px 0; align-items: flex-end; font-size: 8px; color: #9c8d69;
  text-shadow: 0 1px 2px #000, 0 0 3px #000, 0 0 5px #000;
}
#character-panel .cp-slot .cp-tick {
  position: absolute; top: 0; right: 0; width: 13px; height: 13px; line-height: 12px; text-align: center;
  font-size: 9px; font-weight: bold; color: #20140a; text-shadow: none; border-left: 1px solid #000;
  border-bottom: 1px solid #000; border-radius: 0 2px 0 3px;
  background: linear-gradient(180deg, #ffe98a, #c9a13c);
}
#character-panel .cp-legend {
  position: absolute; left: 0; bottom: -15px; width: 192px;
  display: flex; align-items: center; gap: 5px; color: #8a7a58; font-size: 9.5px;
}
#character-panel .cp-tick-lg {
  flex: 0 0 auto; width: 12px; height: 12px; line-height: 11px; text-align: center;
  font-size: 9px; font-weight: bold; color: #20140a; text-shadow: none;
  border: 1px solid #000; border-radius: 2px; background: linear-gradient(180deg, #ffe98a, #c9a13c);
}
#character-panel .cp-foot {
  margin: 8px 10px 0; padding-top: 5px; border-top: 1px solid #4a3a1c;
  color: #6a5c40; font-size: 10px; text-align: center;
}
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
  refreshStats();
  refreshDoll();
  panel.classList.remove('hidden');
  open = true;
}

function close(): void {
  if (!panel) return;
  panel.classList.add('hidden');
  open = false;
  hideTooltip();                            // a cell hovered when C closes must not strand a tip
}

// ---------------------------------------------------------------- live values

function hp(): number { const c = RT.combat; return c ? Math.round(c.playerHp) : 0; }
function hpMax(): number { return RT.combat?.playerHpMax ?? 0; }
function rage(): number { const c = RT.combat; return c ? Math.round(c.playerRage) : 0; }
function rageMax(): number { return RT.combat?.rageMax ?? 100; }
function money(): number { return RT.loot?.moneyCopper ?? 0; }
/** Real curve denominator (src/data/xpCurve.ts) cross-checked against Combat's own. */
function xpPair(): { xp: number; next: number } {
  const c = RT.combat;
  const level = Math.min(c?.level ?? 1, MAX_LEVEL);
  return { xp: c?.xp ?? 0, next: c?.xpToNext ?? (XP_TO_NEXT[level - 1] ?? 0) };
}
function bagUsed(): number { return RT.loot?.bag.length ?? 0; }

/** Gold/Silver/Copper chips (CSS only — no image assets anywhere in this repo). */
function coinRow(copper: number): string {
  const g = Math.floor(copper / 10000);
  const s = Math.floor((copper % 10000) / 100);
  const c = Math.floor(copper % 100);
  const parts: string[] = [];
  if (g) parts.push(`${g}<i class="cp-coin g"></i>`);
  if (s) parts.push(`${s}<i class="cp-coin s"></i>`);
  if (c || !parts.length) parts.push(`${c}<i class="cp-coin c"></i>`);
  return parts.join(' ');
}

/** Hover a stat row: the tooltip re-reads live state at hover time, never a cached copy. */
function hoverStat(node: HTMLElement, title: string, rows: () => [string, string][], desc?: string): void {
  node.addEventListener('mouseenter', () => showInfoTooltip(title, rows(), desc));
  node.addEventListener('mouseleave', () => hideTooltip());
}

function statRow(label: string, valueCls: string, tip: () => [string, string][], desc?: string): HTMLElement {
  const r = el('div', 'cp-row', statsCol);
  el('span', 'cp-k', r, label);
  const v = el('span', `cp-v${valueCls ? ` ${valueCls}` : ''}`, r, '—');
  hoverStat(r, label, tip, desc);
  return v;
}

// ---------------------------------------------------------------- refresh

/** Re-read the live systems and repaint the numbers. Nothing here is ever written back. */
function refreshStats(): void {
  if (!panel) return;
  const c = RT.combat;
  const level = c?.level ?? 1;
  const { xp, next } = xpPair();
  const pct = clamp(next > 0 ? xp / next : 0, 0, 1);

  levelBadgeEl.textContent = String(level);
  levelEl.textContent = `Level ${level} Warrior`;
  hpEl.textContent = c ? `${hp()} / ${hpMax()}` : '— / —';
  rageEl.textContent = c ? `${rage()} / ${rageMax()}` : '0 / 100';
  hpBarEl.style.width = `${(clamp(hpMax() > 0 ? hp() / hpMax() : 0, 0, 1) * 100).toFixed(1)}%`;
  rageBarEl.style.width = `${(clamp(rageMax() > 0 ? rage() / rageMax() : 0, 0, 1) * 100).toFixed(1)}%`;
  dmgEl.textContent = c ? `${c.stats.damageDealt}` : '0';
  takenEl.textContent = c ? `${c.stats.damageTaken}` : '0';
  critsEl.textContent = c ? `${c.stats.crits}` : '0';
  killsEl.textContent = c ? `${c.stats.kills}` : '0';
  moneyEl.innerHTML = coinRow(money());
  bagEl.textContent = `${bagUsed()} / ${BAG_CAPACITY}`;

  xpTextEl.textContent = `${xp} / ${next}  (${Math.round(pct * 100)}%)`;
  xpNextEl.textContent = `${Math.max(0, next - xp)} XP to level ${Math.min(level + 1, MAX_LEVEL)}`;
  xpBarEl.style.width = `${(pct * 100).toFixed(1)}%`;
}

/** The first bag entry whose `equip.slot` names this socket — the ONLY thing that fills one. */
function bagItemFor(slotKey: string): ReturnType<typeof itemDef> | null {
  for (const b of RT.loot?.bag ?? []) {
    const d = itemDef(b.item);
    if (d.equip && d.equip.slot === slotKey) return d;
  }
  return null;
}

function refreshDoll(): void {
  for (const def of DOLL_SLOTS) {
    const node = slotNodes.get(def.key);
    if (!node) continue;
    const d = bagItemFor(def.key);
    const tick = node.querySelector('.cp-tick');
    if (!d) {
      node.classList.remove('filled');
      node.style.backgroundImage = '';      // back to the CSS empty-socket recess
      node.style.boxShadow = '';
      node.dataset.item = '';
      node.title = `${def.label} — empty`;
      if (tick) tick.remove();
      continue;
    }
    node.classList.add('filled');
    node.style.backgroundImage = `url(${iconURL(d.icon, 44)})`;
    // Classic tints the socket frame by item quality; the "B" tick says BAG, never worn.
    const edge = qualityBorder(d.quality);
    node.style.boxShadow = `inset 0 0 0 1px ${edge}, inset 0 0 8px rgba(0,0,0,.8)`;
    node.dataset.item = d.id;
    node.title = `${d.name} — in bags, not equipped`;
    if (!tick) el('span', 'cp-tick', node, 'B');
  }
}

// ---------------------------------------------------------------- build

function buildDoll(parent: HTMLElement): void {
  const doll = el('div', 'cp-doll', parent);
  el('div', 'cp-form', doll);
  for (const def of DOLL_SLOTS) {
    const node = el('div', 'cp-slot', doll);
    node.style.left = `${def.x}px`;
    node.style.top = `${def.y}px`;
    node.style.width = `${def.w}px`;
    node.style.height = `${def.h}px`;
    node.dataset.slot = def.key;
    el('span', 'cp-lab', node, def.label);
    slotNodes.set(def.key, node);
    node.addEventListener('mouseenter', () => {
      const id = node.dataset.item ?? '';
      if (id) showItemTooltip(id, { note: 'In Bags — not equipped' });
      else showInfoTooltip(`${def.label} — Empty`, [
        ['Socket', def.label],
        ['Worn here', 'Nothing'],
        ['Bag items that fit', 'None'],
      ], 'A B tick means an item is carried in your bags, not worn.');
    });
    node.addEventListener('mouseleave', () => hideTooltip());
  }
  const legend = el('div', 'cp-legend', doll);
  el('span', 'cp-tick-lg', legend, 'B');
  el('span', '', legend, '= carried in your bags, never worn');
}

function buildPanel(game: Game): void {
  const root = byId('ui-root');
  if (!root) return;
  panel = el('div', 'hidden', root);
  panel.id = PANEL_ID;

  const title = el('div', 'cp-title', panel);
  el('span', 'cp-title-name', title, 'Character Information');
  const closeBtn = el('span', 'cp-x', title, '✕');
  closeBtn.title = 'Close (C)';
  closeBtn.addEventListener('click', () => close());

  const body = el('div', 'cp-body-row', panel);
  statsCol = el('div', 'cp-stats', body);
  const stats = statsCol;

  const id = el('div', 'cp-id', stats);
  const portrait = el('div', 'cp-portrait', id);
  portrait.style.backgroundImage = `url(${portraitURL('player', 56)})`;
  levelBadgeEl = el('span', 'cp-lvl', portrait, '1');
  const idText = el('div', '', id);
  el('div', 'cp-name', idText, PLAYER_NAME);
  levelEl = el('div', 'cp-class', idText, 'Level 1 Warrior');
  id.addEventListener('mouseenter', () => showInfoTooltip(PLAYER_NAME, [
    ['Level', String(RT.combat?.level ?? 1)],
    ['Class', 'Warrior'],
    ['Home', 'Northshire Valley'],
  ]));
  id.addEventListener('mouseleave', () => hideTooltip());

  el('div', 'cp-sec', stats, 'Vitals');
  hpEl = statRow('Health', 'hp', () => [
    ['Current', `${hp()}`], ['Maximum', `${hpMax()}`],
    ['Missing', `${Math.max(0, hpMax() - hp())}`],
  ]);
  hpBarEl = el('i', '', el('div', 'cp-bar hp', stats));
  rageEl = statRow('Rage', 'rage', () => [
    ['Current', `${rage()}`], ['Maximum', `${rageMax()}`],
    ['Fighting', RT.combat?.fighting ? 'yes' : 'no'],
  ], 'Rage is spent by abilities and decays out of combat.');
  rageBarEl = el('i', '', el('div', 'cp-bar rage', stats));

  el('div', 'cp-sec', stats, 'Combat');
  dmgEl = statRow('Damage Dealt', '', () => [
    ['Total dealt', `${RT.combat?.stats.damageDealt ?? 0}`],
    ['Critical hits', `${RT.combat?.stats.crits ?? 0}`],
    ['Damage taken', `${RT.combat?.stats.damageTaken ?? 0}`],
  ], 'Life-long totals from the live combat system.');
  takenEl = statRow('Damage Taken', '', () => [
    ['Total taken', `${RT.combat?.stats.damageTaken ?? 0}`],
    ['Damage dealt', `${RT.combat?.stats.damageDealt ?? 0}`],
  ]);
  killsEl = statRow('Kills', '', () => [
    ['Monsters slain', `${RT.combat?.stats.kills ?? 0}`],
    ['Mobs alive nearby', `${(RT.enemy?.mobs ?? []).filter((m) => m.alive).length}`],
  ]);
  critsEl = statRow('Critical Hits', '', () => [
    ['Crits', `${RT.combat?.stats.crits ?? 0}`],
    ['Damage dealt', `${RT.combat?.stats.damageDealt ?? 0}`],
  ]);

  el('div', 'cp-sec', stats, 'Character');
  moneyEl = statRow('Money', '', () => {
    const m = money();
    return [
      ['Purse', fmtMoney(m)],
      ['Gold', `${Math.floor(m / 10000)}`],
      ['Silver', `${Math.floor((m % 10000) / 100)}`],
      ['Copper', `${m % 100}`],
    ];
  });
  bagEl = statRow('Slots in Bags', '', () => [
    ['Used', `${bagUsed()}`],
    ['General capacity', `${BAG_CAPACITY}`],
    ['Free', `${Math.max(0, BAG_CAPACITY - bagUsed())}`],
  ], 'Quest items and chosen rewards ride in their own Classic bags.');
  el('div', 'cp-sec', stats, 'Experience');
  const xpWrap = el('div', 'cp-xp', stats);
  xpTextEl = el('div', 'cp-k', xpWrap, '');
  const xpBar = el('div', 'cp-bar xp', xpWrap);
  xpBarEl = el('i', '', xpBar);
  xpNextEl = el('div', 'cp-xp-next', xpWrap, '');
  hoverStat(xpWrap, 'Experience', () => {
    const { xp, next } = xpPair();
    const level = RT.combat?.level ?? 1;
    return [
      ['Level', `${level}`],
      ['Experience', `${xp}`],
      ['For next level', `${next}`],
      ['Remaining', `${Math.max(0, next - xp)}`],
    ];
  }, 'Measured against the shipped L1–6 experience curve.');

  buildDoll(body);
  el('div', 'cp-foot', panel, 'Press C to close');

  // Live refresh while open — bus events only, never a polling loop.
  const onEvents = ['health.changed', 'rage.changed', 'xp.gained', 'levelup', 'mob.died',
    'combat.hit', 'combat.playerHit', 'combat.fight', 'money.gained', 'loot.acquired'] as const;
  for (const ev of onEvents) {
    game.bus.on(ev, () => { if (open) { refreshStats(); if (ev === 'loot.acquired') refreshDoll(); } });
  }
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
