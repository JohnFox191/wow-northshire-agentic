/**
 * settings.ts — the Escape-menu contract (lane: ui-hud-map-polish, Round 3).
 *
 * WHY THIS FILE EXISTS AS A SHARED CONTRACT: the Esc key is routed by Hud.ts
 * (`inp.pressed('Escape') → this.toggleMenu()`). Hud.ts is edited by more than one lane,
 * so the menu CONTENT lives here instead and Hud.ts now only calls the two functions
 * below. THAT DELEGATION IS THE CONTRACT:
 *
 *   installSettingsMenu(game)   — called once from Hud.init (builds the panel)
 *   toggleSettingsMenu(force?)  — called from Hud.toggleMenu (Esc / debug drivers)
 *   isSettingsMenuOpen()
 *
 * STABILITY RULES other lanes rely on (do not break them):
 *   · the panel keeps id `esc-menu` and class `esc-menu`, and the mute button keeps id
 *     `menu-mute`, because tools/gameplay_smoke.cjs asserts `Escape opens the menu` and
 *     clicks `#esc-menu #menu-mute`;
 *   · Escape must still close it, and the menu must never trap movement keys.
 *
 * Owner of this file (including its injected CSS): L3 worker `settings-escape-menu`.
 */
import type { Game, QualityTier } from '../state/types';
import { RT, byId, el } from './Runtime';

export interface SettingsHost {
  game: Game;
  /** the live auto-quality governor — read it, never fake it */
  quality: () => { tier: QualityTier; renderScale: number; lowFx: boolean; grass: boolean; fps: number };
  /** apply a graphics tier for real: Game.setTier + freeze the governor so the choice sticks */
  setTier(tier: QualityTier, lock: boolean): void;
  /** apply an internal render scale for real (public field + a resize event re-sizes the buffer) */
  setRenderScale(v: number): void;
}

/**
 * The frozen `Game` CONTRACT type (src/state/types.ts) declares only {quality, renderer, ...}.
 * src/core/Game.ts additionally exposes three PUBLIC members the graphics options must drive:
 * `renderScale`, `setTier()` and `tierLock`. Same structural-cast idiom Runtime.ts already
 * uses for `setTimeOfDay`, guarded so a build without the governor is simply inert.
 */
interface GovernorView {
  renderScale: number;
  tierLock: boolean;
  setTier?: (tier: QualityTier) => void;
}
const gov = (): GovernorView | null => RT.game as unknown as GovernorView | null;

let panel: HTMLElement | null = null;
let open = false;
let built = false;

/** Live read of the governor. Every field is read off the RUNNING Game object. */
export function readQuality(): { tier: QualityTier; renderScale: number; lowFx: boolean; grass: boolean; fps: number } {
  const g = RT.game;
  const q = gov();
  return {
    tier: g?.quality.tier ?? 'full',
    renderScale: q?.renderScale ?? 1,
    lowFx: g?.quality.lowFx ?? false,
    grass: g?.quality.grass ?? true,
    fps: g?.quality.fps ?? 0,
  };
}

/** Real tier change through the governor's own public seam, optionally frozen by the player. */
export function applyTier(tier: QualityTier, lock: boolean): void {
  const q = gov();
  if (!q || typeof q.setTier !== 'function') return;
  q.setTier(tier);
  if (lock) q.tierLock = true;                 // player chose it: the auto-governor stands down
}

/**
 * Real render-scale change. `Game.renderScale` is public; the backing store is resized by
 * Game.applyViewport(), which is private but runs on the window `resize` listener, so a
 * dispatched resize event is the supported way to land the new value.
 */
export function applyRenderScale(v: number): void {
  const q = gov();
  if (!q) return;
  const s = Math.max(0.25, Math.min(1, v));
  q.renderScale = s;
  q.tierLock = true;
  window.dispatchEvent(new Event('resize'));
}

export function audioMuted(): boolean {
  return RT.audio?.isMuted ?? false;
}

export function toggleAudioMute(): boolean {
  return RT.audio?.toggleMute() ?? false;
}

/** Panel shell builder. The L3 worker fills the pages between the header and the footer. */
export function installSettingsMenu(game: Game): void {
  void game;
  const root = byId('ui-root');
  if (!root) return;
  let p = byId('esc-menu');
  if (!p) {
    p = el('div', 'esc-menu hidden', root);
    p.id = 'esc-menu';
  }
  panel = p;
  panel.classList.add('hidden');
  if (built) return;
  built = true;

  panel.innerHTML = '';
  el('div', 'pane-title', panel, 'Game Menu');
  const body = el('div', 'settings-body', panel);
  body.id = 'settings-body';
  // Placeholder content until the L3 worker replaces it (greybox, never a dead menu).
  const grey = el('div', 'settings-grey', body);
  el('div', 'settings-note', grey, 'Options are being installed.');
  const mute = el('button', 'stone-btn clickable', panel, 'Sound: On');
  mute.id = 'menu-mute';
  mute.addEventListener('click', () => {
    mute.textContent = toggleAudioMute() ? 'Sound: Muted' : 'Sound: On';
  });
  const quit = el('button', 'stone-btn clickable', panel, 'Close menu');
  quit.addEventListener('click', () => toggleSettingsMenu(false));
  el('div', 'esc-keys', panel, 'WASD move · Shift run · Right-drag camera · Tab target · E talk / loot');
}

export function settingsBody(): HTMLElement | null {
  return byId('settings-body');
}

export function toggleSettingsMenu(force?: boolean): void {
  if (!panel) return;
  open = force ?? !open;
  panel.classList.toggle('hidden', !open);
  RT.game?.bus.emit('ui.toggle', { panel: 'menu', open });
  RT.game?.bus.emit('sfx', { name: open ? 'window_open' : 'window_close' });
}

export function isSettingsMenuOpen(): boolean {
  return open;
}
