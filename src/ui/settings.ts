/**
 * settings.ts — the Escape-menu contract + the Classic Options window (lane: ui-hud-map-polish, R3).
 *
 * WHY THIS FILE EXISTS AS A SHARED CONTRACT: the Esc key is routed by src/ui/EscapeRouter.ts, which
 * falls back to `Hud.toggleMenu()` when no window is open (it used to be `inp.pressed('Escape')` read
 * inside Hud.update, which starved every other window that wanted the key). Hud.ts is edited by more
 * than one lane, so the menu CONTENT lives here instead and Hud.ts now only calls the two functions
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
 *   · Escape must still close it. Movement while open is the ONE behaviour this file owns and
 *     changed on purpose (ROUND 3 below): the window is a `.panel`, so Input.ts's modal guard
 *     freezes WASD/arrows/Space behind it and purges a key held when it opens — which is what
 *     "the menu must never trap movement keys" was really protecting (no hero steering blind).
 *
 * ROUND 3 (written by this file's owner). The greybox body is now a three-page Options
 * window — Controls · Audio · Graphics — with a title-bar ✕ and an Okay button (see the note
 * at the footer: it used to be labelled "Quit to Game" while doing nothing of the kind).
 * Two decisions are deliberate and reported, not accidental:
 *   1. `#esc-menu` ALSO carries the `panel` class, so Input.ts's modal guard swallows
 *      WASD/arrows/Space while the window is open (Classic freezes movement behind the
 *      Options panel, and the guard already purges a movement key held when it opens).
 *   2. The window opens on the AUDIO page, because the shipped smoke contract clicks
 *      `#esc-menu #menu-mute` straight after Escape without touching a tab.
 * Every number shown is READ OFF THE RUNNING ENGINE: the Graphics page reads the live
 * governor (`Game.renderScale/tierLock/setTier` + `quality.*`) and the renderer's real
 * backing store; the Audio page reads `AudioEngine.debugState()`. Nothing prints a
 * quality label the governor does not actually hold.
 *
 * Style is injected in a <style> block this file owns (the CharacterPanel pattern) — it
 * does NOT touch ui.css / hud2.css (sibling lanes).
 */
import type { Game, QualityTier } from '../state/types';
import type { LevelKind } from '../audio/AudioContract';
import type { FxToggles, ResolutionPreset } from '../core/Game';
import type { MeshBvhStats } from '../world/MeshCollisionBVH';
import { RT, byId, el, clamp } from './Runtime';

/**
 * SANCTIONED ESCAPE HATCH (src/state/types.ts header): this lane's own bus row, declared
 * from MY file, so the master-volume slider has somewhere to speak. The payload shape is
 * the Director's contract of record for the audio lane (`level` 0..1 + `muted`), NOT one I
 * invented. The audio lane subscribes to it on its own branch; src/audio/** on THIS branch
 * has no subscriber yet, so the Audio page measures whether the emit was applied instead of
 * claiming it was.
 */
declare module '../state/types' {
  interface BusEvents { 'ui.volume': { level: number; muted: boolean } }
}

export interface SettingsHost {
  game: Game;
  /** the live auto-quality governor — read it, never fake it */
  quality: () => QualityRead;
  /** apply a graphics tier for real: Game.setTier + freeze (or hand back) the governor */
  setTier(tier: QualityTier, lock: boolean): void;
  /** apply an internal render scale for real (public field + a resize event re-sizes the buffer) */
  setRenderScale(v: number): void;
}

/**
 * The frozen `Game` CONTRACT type (src/state/types.ts) declares only {quality, renderer, ...}.
 * src/core/Game.ts additionally exposes PUBLIC members the graphics options must drive:
 * `renderScale`, `setTier()` and `tierLock`. Same structural-cast idiom Runtime.ts already
 * uses for `setTimeOfDay`, guarded so a build without the governor is simply inert.
 */
interface GovernorView {
  renderScale: number;
  tierLock: boolean;
  dressLevel?: 0 | 1 | 2;
  sway?: boolean;
  maxResolution?: ResolutionPreset;
  fx?: FxToggles;
  setTier?: (tier: QualityTier) => void;
  setResolutionPreset?: (p: ResolutionPreset) => void;
  setFx?: (patch: Partial<FxToggles>) => void;
  applyViewport?: () => void;
}
const gov = (): GovernorView | null => RT.game as unknown as GovernorView | null;

interface PlayerCtrlView {
  swapAD?: boolean;
  setSwapAD?: (v: boolean) => void;
}
interface WorldBvhView {
  meshCollisionEnabled?: boolean;
  meshBvhStats?: () => MeshBvhStats;
}

/** Everything the Graphics page prints, read live. `buffer` is the renderer's real backing store. */
export interface QualityRead {
  tier: QualityTier;
  renderScale: number;
  lowFx: boolean;
  grass: boolean;
  fps: number;
  /** true when the player froze the tier (false = the auto-governor owns it) */
  locked: boolean;
  dressLevel: number;
  sway: boolean;
  buffer: { w: number; h: number };
}

type PageId = 'controls' | 'audio' | 'graphics';
const TIER_LABEL: Record<QualityTier, string> = { full: 'Full', low: 'Reduced', minimal: 'Minimal' };
/** Game.setTier's own pixel ladder (src/core/Game.ts): full 1 · low 0.85 · minimal 0.40. */
const SCALE_MIN = 0.40;
const SCALE_MAX = 2.00;
const RES_PRESETS: Array<{ id: ResolutionPreset; label: string; sub: string }> = [
  { id: '720p', label: '720p', sub: '1280×720' },
  { id: '1080p', label: '1080p', sub: 'default' },
  { id: '1440p', label: '1440p', sub: '2560×1440' },
  { id: '4k', label: '4K', sub: '3840×2160' },
  { id: 'native', label: 'Native', sub: 'screen DPR' },
];
const FX_ROWS: Array<{ key: keyof FxToggles; label: string }> = [
  { key: 'grass', label: 'Grass & Foliage' },
  { key: 'sway', label: 'Wind Sway & Banners' },
  { key: 'fog', label: 'Fog & Waterfall Mist' },
  { key: 'campGlow', label: 'Campfire Glow' },
  { key: 'waterRipples', label: 'Water Ripples' },
  { key: 'particles', label: 'Combat Particles' },
  { key: 'cameraShake', label: 'Camera Shake' },
  { key: 'meshCollision', label: 'OBB/BVH Mesh Collision' },
];
const EXTRA_AUDIO: Array<{ kind: Exclude<LevelKind, 'master'>; label: string }> = [
  { kind: 'music', label: 'Music Volume' },
  { kind: 'ambient', label: 'Ambience Volume' },
  { kind: 'sfx', label: 'Effects Volume' },
];

let panel: HTMLElement | null = null;
let open = false;
let built = false;
let GAME: Game | null = null;
let page: PageId = 'audio';
let tick = 0;

const pageEls: Partial<Record<PageId, HTMLElement>> = {};
const tabEls: Partial<Record<PageId, HTMLElement>> = {};
const tierBtns = new Map<string, HTMLElement>();
const resBtns = new Map<ResolutionPreset, HTMLElement>();
const fxBtns = new Map<keyof FxToggles, HTMLElement>();
const extraVolInputs = new Map<Exclude<LevelKind, 'master'>, { input: HTMLInputElement; val: HTMLElement }>();
let swapAdBtn: HTMLElement | null = null;
let swapAdHint: HTMLElement | null = null;
let liveEls: Record<string, HTMLElement> = {};
let audioEls: Record<string, HTMLElement> = {};
let muteBtn: HTMLElement | null = null;
let scaleInput: HTMLInputElement | null = null;
let volInput: HTMLInputElement | null = null;
let abilityList: HTMLElement | null = null;
let abilitiesBuilt = false;
let volLabel: HTMLElement | null = null;
/** The last value this window put on the bus, and whether the engine visibly followed it. */
let emitted: { level: number; muted: boolean; beforeMaster: number | null } | null = null;
let appliedToEngine = false;

/** Live read of the governor + the renderer's real buffer. Every field off the RUNNING Game. */
export function readQuality(): QualityRead {
  const g = RT.game;
  const q = gov();
  const c = g?.renderer?.domElement;
  return {
    tier: g?.quality.tier ?? 'full',
    renderScale: q?.renderScale ?? 1,
    lowFx: g?.quality.lowFx ?? false,
    grass: g?.quality.grass ?? true,
    fps: g?.quality.fps ?? 0,
    locked: q?.tierLock ?? false,
    dressLevel: q?.dressLevel ?? 0,
    sway: q?.sway ?? true,
    buffer: { w: c?.width ?? 0, h: c?.height ?? 0 },
  };
}

/**
 * Real tier change through the governor's own public seam. `lock` is the player's choice:
 * true freezes the tier (the auto-governor stands down), false hands control BACK to it,
 * starting from the tier named here.
 */
export function applyTier(tier: QualityTier, lock: boolean): void {
  const q = gov();
  if (!q || typeof q.setTier !== 'function') return;
  q.setTier(tier);
  q.tierLock = lock;
}

/**
 * Real render-scale change. `Game.renderScale` is public; the backing store is resized by
 * Game.applyViewport(), which is private but runs on the window `resize` listener, so a
 * dispatched resize event is the supported way to land the new value.
 */
export function applyRenderScale(v: number): void {
  const q = gov();
  if (!q) return;
  const s = Math.max(SCALE_MIN, Math.min(SCALE_MAX, v));
  q.renderScale = s;
  q.tierLock = true;                              // the player owns the pixels now
  if (typeof q.applyViewport === 'function') q.applyViewport();
  else window.dispatchEvent(new Event('resize'));
}

export function audioMuted(): boolean {
  return RT.audio?.isMuted ?? false;
}

export function toggleAudioMute(): boolean {
  return RT.audio?.toggleMute() ?? false;
}

/** Put this window's volume intent on the bus (Director's contract: level 0..1 + muted).
 *  The master gain is sampled IMMEDIATELY BEFORE the emit so `volumeIsApplied()` can tell
 *  whether the engine RESPONDED, rather than guessing at the engine's own base level. */
function emitVolume(level: number, muted: boolean): void {
  const before = RT.audio?.debugState?.().gains?.master;
  emitted = { level, muted, beforeMaster: typeof before === 'number' ? before : null };
  GAME?.bus.emit('ui.volume', { level, muted });
}

/**
 * Did the audio engine take the intent? Measured, never assumed — but measured DIRECTLY now.
 *
 * The old test could only watch the master GAIN move, because the frozen bus exposes no listener
 * count and this lane does not poke at private maps. A change detector is the right shape when the
 * level is the only thing you can see, and it did prove a listener exists (the audio lane: 10/10 of
 * this window's emits moved the gain). Its weakness is the no-op: re-emit the level the engine
 * already holds, nothing moves, and the row falls back to whatever verdict was last true — which is
 * how a WORKING control ended up labelled "audio bus pending" for a whole session.
 *
 * So: if the engine stores the level it was given, compare against that. `getLevels().master`
 * equal to what I emitted is positive proof of application, and unlike gain-movement it cannot
 * false-negative on a change that did not need to move anything. Gain-movement stays as the
 * fallback for a build whose engine exposes no level read.
 */
function volumeIsApplied(): boolean {
  if (!emitted) return false;
  const lv = RT.audio?.getLevels?.().master;
  if (typeof lv === 'number' && lv >= 0) {
    if (Math.abs(lv - emitted.level) <= 0.005) return true;    // the engine holds exactly what I sent
    appliedToEngine = false;                                   // and if it holds something else, say so
  }
  const g = RT.audio?.debugState?.().gains?.master;
  if (typeof g !== 'number' || g < 0) return appliedToEngine;
  if (emitted.beforeMaster === null) return appliedToEngine;
  if (Math.abs(g - emitted.beforeMaster) > 0.01) return true;   // the engine answered
  return appliedToEngine;                                        // nothing moved: keep the verdict
}

// ---------------------------------------------------------------- CSS (owned by this file)

const CSS = `
#esc-menu {
  position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
  width: 500px; max-height: 90vh; display: flex; flex-direction: column;
  padding: 0; margin: 0; text-align: left; z-index: 44; pointer-events: auto;
  font-size: 12.5px; color: #e9dcbe; border: 1px solid #0a0806; border-radius: 5px;
  background-image:
    linear-gradient(180deg, rgba(255,255,255,.06), rgba(0,0,0,.34)),
    linear-gradient(180deg, #3d3427 0%, #251e15 52%, #14110c 100%);
  box-shadow: inset 0 0 0 1px rgba(201,161,60,.34), 0 10px 32px rgba(0,0,0,.68);
}
#esc-menu .esc-bar {
  display: flex; align-items: center; gap: 8px; padding: 7px 9px 6px;
  border-bottom: 1px solid #0a0806; border-radius: 5px 5px 0 0;
  background-image: linear-gradient(180deg, #4c3f29, #2b2216 70%, #211a11);
}
#esc-menu .esc-title {
  flex: 1 1 auto; color: #ffd100; font-size: 14px; letter-spacing: .13em;
  text-shadow: 0 1px 0 #000, 0 0 8px rgba(255,209,0,.22);
}
#esc-menu .esc-sub { color: #a4936c; font-size: 10.5px; letter-spacing: .06em; }
#esc-menu .esc-x {
  width: 21px; height: 21px; line-height: 18px; text-align: center; flex: 0 0 auto;
  border: 1px solid #000; border-radius: 3px; background: #6d1f1f; color: #ffd9d9;
  font-size: 12px; cursor: pointer; box-shadow: inset 0 1px 0 rgba(255,255,255,.2);
}
#esc-menu .esc-x:hover { background: #8d2a2a; }
#esc-menu .esc-tabs { display: flex; gap: 3px; padding: 7px 9px 0; }
#esc-menu .esc-tab {
  flex: 0 0 auto; font-family: inherit; font-size: 12px; letter-spacing: .05em; padding: 4px 13px 5px;
  cursor: pointer; color: #c2b28c; border: 1px solid #000; border-bottom: none; border-radius: 4px 4px 0 0;
  background-image: linear-gradient(180deg, #2c2519, #191410);
}
#esc-menu .esc-tab:hover { color: #f2e5bd; }
#esc-menu .esc-tab.sel {
  color: #ffd100; box-shadow: inset 0 0 0 1px rgba(201,161,60,.4);
  background-image: linear-gradient(180deg, #6d5a31, #3a2f1b);
}
#esc-menu #settings-body {
  min-height: 336px; overflow-y: auto; flex: 1 1 auto; padding: 9px 12px 12px; border-top: 1px solid #000;
  background: rgba(9,8,6,.42); box-shadow: inset 0 1px 0 rgba(201,161,60,.14);
}
#esc-menu .esc-fx-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 5px 8px; margin-top: 4px; }
#esc-menu .esc-fx-grid .esc-check { width: 100%; min-width: 0; font-size: 11.5px; padding: 4px 6px 4px 24px; }
#esc-menu .esc-page { display: none; }
#esc-menu .esc-page.sel { display: block; }
#esc-menu .esc-sec {
  margin: 9px 0 5px; padding-bottom: 2px; color: #c9a227; font-size: 10.5px;
  letter-spacing: .16em; text-transform: uppercase; border-bottom: 1px solid rgba(201,161,60,.26);
}
#esc-menu .esc-sec:first-child { margin-top: 2px; }
#esc-menu .esc-opt { display: flex; align-items: center; gap: 10px; padding: 4px 0; }
#esc-menu .esc-opt-l { flex: 1 1 auto; }
#esc-menu .esc-v { color: #ffe98a; font-variant-numeric: tabular-nums; }
#esc-menu .esc-note { margin: 4px 0 2px; color: #9c8f6d; font-size: 10.5px; line-height: 1.35; }
#esc-menu .esc-warn { color: #e0a23c; }
#esc-menu .esc-key { display: flex; align-items: baseline; gap: 9px; padding: 1px 0; }
#esc-menu .ek {
  flex: 0 0 82px; text-align: center; font: 10.5px/1.5 ui-monospace, "DejaVu Sans Mono", monospace;
  color: #ffe98a; background: #0e0c09; border: 1px solid #000; border-radius: 3px; padding: 1px 5px;
  box-shadow: inset 0 0 0 1px rgba(201,161,60,.22);
}
#esc-menu .ed { color: #ddd0ae; }
#esc-menu .esc-cols { display: flex; gap: 14px; }
#esc-menu .esc-cols > div { flex: 1 1 0; min-width: 0; }
#esc-menu .esc-btns { display: flex; gap: 6px; }
#esc-menu .esc-tier {
  flex: 1 1 0; display: inline-block; width: auto; margin: 0; padding: 5px 4px; text-align: center;
  font-family: inherit; font-size: 12px;
}
#esc-menu .esc-tier.sel {
  color: #fff6cf; box-shadow: inset 0 0 0 1px rgba(255,209,0,.6), 0 2px 4px rgba(0,0,0,.55);
  background-image: linear-gradient(180deg, #7a6420, #4a3a10 60%, #2e240a);
}
#esc-menu .esc-tier small { display: block; color: #a99b74; font-size: 9.5px; letter-spacing: .04em; }
#esc-menu .esc-range { -webkit-appearance: none; appearance: none; width: 210px; height: 17px; background: transparent; cursor: pointer; }
#esc-menu .esc-range::-webkit-slider-runnable-track {
  height: 9px; border: 1px solid #000; border-radius: 2px;
  background: linear-gradient(180deg, #0d0b08, #241d15); box-shadow: inset 0 0 0 1px rgba(201,161,60,.24);
}
#esc-menu .esc-range::-webkit-slider-thumb {
  -webkit-appearance: none; width: 13px; height: 17px; margin-top: -5px; border: 1px solid #000;
  border-radius: 2px; background: linear-gradient(180deg, #e6c877, #8a6b22);
}
#esc-menu .esc-range::-moz-range-track {
  height: 9px; border: 1px solid #000; border-radius: 2px;
  background: linear-gradient(180deg, #0d0b08, #241d15);
}
#esc-menu .esc-range::-moz-range-thumb {
  width: 12px; height: 16px; border: 1px solid #000; border-radius: 2px;
  background: linear-gradient(180deg, #e6c877, #8a6b22);
}
#esc-menu .esc-check {
  flex: 0 0 auto; width: auto; min-width: 128px; margin: 0; text-align: left; font-family: inherit;
  font-size: 12px; padding: 4px 8px 4px 26px; position: relative;
}
#esc-menu .esc-check::before {
  content: '\\2610'; position: absolute; left: 7px; top: 3px; font-size: 13px; color: #c9a227;
}
#esc-menu .esc-check.on::before { content: '\\2611'; color: #ffd100; }
#esc-menu .esc-live, #esc-menu .esc-live-a {
  margin-top: 9px; padding: 6px 9px; border-radius: 3px; border: 1px solid #000;
  background: rgba(8,7,5,.6); box-shadow: inset 0 0 0 1px rgba(201,161,60,.18);
}
#esc-menu .elr { display: flex; justify-content: space-between; gap: 12px; padding: 1px 0; }
#esc-menu .elk { color: #9a8a68; }
#esc-menu .elv { color: #f0e4c4; font-variant-numeric: tabular-nums; }
#esc-menu .elv.hi { color: #ffe98a; }
#esc-menu .esc-foot {
  display: flex; align-items: center; gap: 10px; padding: 8px 12px 10px; border-top: 1px solid #0a0806;
}
#esc-menu .esc-foot .esc-quit {
  flex: 0 0 auto; display: inline-block; width: auto; margin: 0; padding: 5px 18px; font-family: inherit;
}
#esc-menu .esc-hint { flex: 1 1 auto; text-align: right; color: #8f8365; font-size: 10.5px; }
`;

function ensureStyle(): void {
  if (byId('esc-menu-style')) return;
  const s = document.createElement('style');
  s.id = 'esc-menu-style';
  s.textContent = CSS;
  document.head.appendChild(s);
}

// ---------------------------------------------------------------- small builders

function liveRow(host: HTMLElement, key: string, label: string, els: Record<string, HTMLElement>): HTMLElement {
  const r = el('div', 'elr', host);
  el('span', 'elk', r, label);
  const v = el('span', 'elv', r, '—');
  els[key] = v;
  return v;
}

function keyRow(host: HTMLElement, key: string, desc: string): void {
  const r = el('div', 'esc-key', host);
  el('span', 'ek', r, key);
  el('span', 'ed', r, desc);
}

/**
 * Controls page. Movement/camera/panel rows are the bindings that actually ship
 * (src/core/Input.ts MOVE_KEYS, src/entities/PlayerAvatar.ts, src/combat/Combat.ts + Loot.ts,
 * src/ui/{Hud,QuestLog,BigMap,Chat}.ts, CharacterPanel.ts). Ability rows are read from
 * `__WOW_DEBUG__.gm.keys()` at open time, never copied, so this page cannot drift from the
 * shipped keymap.
 */
function buildControls(body: HTMLElement): HTMLElement {
  const p = el('div', 'esc-page', body);
  p.dataset.page = 'controls';
  const cols = el('div', 'esc-cols', p);
  const left = el('div', '', cols);
  el('div', 'esc-sec', left, 'Movement');
  keyRow(left, 'W A S D', 'Walk (arrows work too)');
  keyRow(left, 'Shift', 'Sprint');
  keyRow(left, 'Space', 'Jump');
  const adRow = el('div', 'esc-opt', left);
  swapAdBtn = el('button', 'stone-btn clickable esc-check', adRow, 'Swap A / D Keys');
  swapAdBtn.id = 'ctrl-swap-ad';
  swapAdBtn.addEventListener('click', () => {
    const pl = RT.game?.player as unknown as PlayerCtrlView | null;
    if (pl && typeof pl.setSwapAD === 'function') pl.setSwapAD(!pl.swapAD);
    refreshControls();
  });
  swapAdHint = el('div', 'esc-note', left, 'Default: A = Left · D = Right');
  el('div', 'esc-sec', left, 'Camera');
  keyRow(left, 'RMB drag', 'Orbit the camera');
  keyRow(left, 'Wheel', 'Zoom in / out');
  keyRow(left, 'Mouse', 'Track-turn');

  const right = el('div', '', cols);
  el('div', 'esc-sec', right, 'Combat & interaction');
  keyRow(right, 'Tab', 'Cycle target');
  keyRow(right, 'E / F', 'Talk · loot · interact');
  keyRow(right, '1 – 6', 'Abilities (keyring below)');
  el('div', 'esc-sec', right, 'Interface');
  keyRow(right, 'Enter', 'Type in chat');
  keyRow(right, 'Esc', 'This window');
  keyRow(right, 'L', 'Quest log');
  keyRow(right, 'M', 'Map');
  keyRow(right, 'B', 'Bags');
  keyRow(right, 'C', 'Character info');
  keyRow(right, 'H', 'Hide / show interface');

  el('div', 'esc-sec', left, 'Ability keyring (live from the keymap)');
  abilityList = el('div', '', left);
  el('div', 'esc-note', p, 'Movement is frozen while this window is open — like Classic.');
  return p;
}

function buildAudio(body: HTMLElement): HTMLElement {
  const p = el('div', 'esc-page', body);
  p.dataset.page = 'audio';
  el('div', 'esc-sec', p, 'Sound');

  const row = el('div', 'esc-opt', p);
  el('div', 'esc-opt-l', row, 'Mute Sound');
  muteBtn = el('button', 'stone-btn clickable esc-check', row, 'Sound: On');
  muteBtn.id = 'menu-mute';                                  // smoke contract id — do not rename
  muteBtn.addEventListener('click', () => { refreshMute(); refresh(); });

  const vrow = el('div', 'esc-opt', p);
  volLabel = el('div', 'esc-opt-l', vrow, 'Master Volume');
  volInput = el('input', 'esc-range', vrow) as HTMLInputElement;
  volInput.type = 'range';
  volInput.min = '0';
  volInput.max = '100';
  volInput.step = '1';
  volInput.value = '90';
  volInput.dataset.vol = 'master';
  audioEls.volVal = el('span', 'esc-v', vrow, '—');
  volInput.addEventListener('input', () => {
    // The player's literal intent, read off the slider. NOT currentLevel(): that defers to the
    // engine whenever the slider is not the focused element, and a pointer drag does not reliably
    // focus a range input — deferring mid-drag would discard the gesture the player just made.
    emitVolume(clamp(parseFloat(volInput!.value) / 100, 0, 1), audioMuted());
    refreshAudio();
  });

  // Channel sliders (Music / Ambience / Effects) wired directly to AudioEngine.setLevels
  for (const ch of EXTRA_AUDIO) {
    const crow = el('div', 'esc-opt', p);
    el('div', 'esc-opt-l', crow, ch.label);
    const inp = el('input', 'esc-range', crow) as HTMLInputElement;
    inp.type = 'range';
    inp.min = '0';
    inp.max = '100';
    inp.step = '1';
    inp.value = '80';
    inp.dataset.vol = ch.kind;
    const val = el('span', 'esc-v', crow, '—');
    inp.addEventListener('input', () => {
      const lv = clamp(parseFloat(inp.value) / 100, 0, 1);
      RT.audio?.setLevels?.({ [ch.kind]: lv });
      val.textContent = `${inp.value}%`;
      refreshAudio();
    });
    extraVolInputs.set(ch.kind, { input: inp, val });
  }
  el('div', 'esc-note', p, 'Mute Sound drives the real engine (AudioEngine.toggleMute). The '
    + 'slider puts { level, muted } on the ui.volume bus; the row below reports whether the '
    + 'engine took it (measured: the level it now holds, gain movement as fallback — not a name '
    + 'match). This fader and the audio chip are the same number: both read and write the '
    + 'engine\'s master level, and this one re-reads it every time it is refreshed.');

  el('div', 'esc-sec', p, 'Audio engine (read back live)');
  const live = el('div', 'esc-live-a', p);
  liveRow(live, 'state', 'Engine', audioEls);
  liveRow(live, 'gain', 'master gain', audioEls);
  liveRow(live, 'music', 'music gain', audioEls);
  liveRow(live, 'amb', 'ambience gain', audioEls);
  liveRow(live, 'sfx', 'sfx gain', audioEls);
  liveRow(live, 'emit', 'ui.volume emitted', audioEls);
  liveRow(live, 'bus', 'ui.volume listener', audioEls);
  return p;
}

function buildGraphics(body: HTMLElement): HTMLElement {
  const p = el('div', 'esc-page', body);
  p.dataset.page = 'graphics';
  el('div', 'esc-sec', p, 'Quality');
  const btns = el('div', 'esc-btns', p);
  const mk = (key: string, label: string, sub: string): void => {
    const b = el('button', 'stone-btn clickable esc-tier', btns) as HTMLElement;
    b.dataset.tier = key;
    el('span', '', b, label);
    el('small', '', b, sub);
    b.addEventListener('click', () => {
      if (key === 'auto') applyTier(readQuality().tier, false);      // governor takes over
      else applyTier(key as QualityTier, true);
      refresh();
    });
    tierBtns.set(key, b);
  };
  mk('full', 'Full', 'tier: full');
  mk('low', 'Reduced', 'tier: low');
  mk('minimal', 'Minimal', 'tier: minimal');
  mk('auto', 'Automatic', 'governor owns it');
  el('div', 'esc-note', p, 'Picking a tier locks it so the choice sticks; Automatic unlocks '
    + 'the fps-driven governor and it takes the tier back.');

  el('div', 'esc-sec', p, 'Viewport Resolution (up to 4K)');
  const rbtns = el('div', 'esc-btns', p);
  for (const rp of RES_PRESETS) {
    const rb = el('button', 'stone-btn clickable esc-tier', rbtns);
    rb.dataset.res = rp.id;
    el('span', '', rb, rp.label);
    el('small', '', rb, rp.sub);
    rb.addEventListener('click', () => {
      gov()?.setResolutionPreset?.(rp.id);
      refresh();
    });
    resBtns.set(rp.id, rb);
  }
  const srow = el('div', 'esc-opt', p);
  el('div', 'esc-opt-l', srow, 'Fine render scale');
  scaleInput = el('input', 'esc-range', srow) as HTMLInputElement;
  scaleInput.type = 'range';
  scaleInput.min = String(SCALE_MIN);
  scaleInput.max = String(SCALE_MAX);
  scaleInput.step = '0.05';
  scaleInput.value = '1';
  scaleInput.dataset.scale = '1';
  scaleInput.addEventListener('input', () => {
    applyRenderScale(parseFloat(scaleInput!.value));
    refresh();
  });
  liveEls.scaleBtn = el('span', 'esc-v', srow, '—');

  el('div', 'esc-sec', p, 'FX Quality & Mesh Collision');
  const fxGrid = el('div', 'esc-fx-grid', p);
  for (const row of FX_ROWS) {
    const fb = el('button', 'stone-btn clickable esc-check', fxGrid, row.label);
    fb.dataset.fx = row.key;
    fb.addEventListener('click', () => {
      const cur = gov()?.fx?.[row.key] ?? true;
      gov()?.setFx?.({ [row.key]: !cur });
      refresh();
    });
    fxBtns.set(row.key, fb);
  }

  el('div', 'esc-sec', p, 'What the renderer is running at (live)');
  const live = el('div', 'esc-live', p);
  liveRow(live, 'tier', 'Quality tier', liveEls);
  liveRow(live, 'governor', 'Governor', liveEls);
  liveRow(live, 'scale', 'Resolution · scale', liveEls);
  liveRow(live, 'buffer', 'Render buffer', liveEls);
  liveRow(live, 'css', 'Viewport (CSS)', liveEls);
  liveRow(live, 'mpx', 'Pixels per frame', liveEls);
  liveRow(live, 'fps', 'Governor fps', liveEls);
  liveRow(live, 'grass', 'Grass · sway', liveEls);
  liveRow(live, 'dress', 'Dressing · OBB/BVH', liveEls);
  return p;
}

// ---------------------------------------------------------------- refresh (all reads are live)

/** The window's current volume intent, in 0..1 (seeded from the engine's own master gain). */
function currentLevel(): number {
  if (volInput && document.activeElement === volInput) return clamp(parseFloat(volInput.value) / 100, 0, 1);
  // Not being dragged: the engine is the authority, and the authority is `levels.master`, not the
  // scaled gain. Reading the gain here would emit 0.9x of what the player sees on the fader.
  const lv = RT.audio?.getLevels?.().master;
  if (typeof lv === 'number' && lv >= 0 && volInput) {
    const pct = Math.round(lv * 100);
    if (parseFloat(volInput.value) / 100 !== lv) volInput.value = String(pct);
    return lv;
  }
  if (volInput) return clamp(parseFloat(volInput.value) / 100, 0, 1);
  // Last resort, and knowingly imprecise: a build with no slider AND no getLevels() only exposes
  // the scaled gain, so this returns a gain where a level is wanted (0.9x low). Both are gone on
  // the shipped tree; it stays so the page is inert rather than wrong-loud on an engine-less boot.
  const g = RT.audio?.debugState?.().gains;
  return g && g.master >= 0 ? g.master : 1;
}

/**
 * Mute is REAL: it calls AudioEngine.toggleMute() and the page then reads `isMuted` back.
 * The bus row carries the same intent so a subscribing engine can apply it too.
 */
function refreshMute(): boolean {
  const muted = toggleAudioMute();
  emitVolume(currentLevel(), audioMuted());
  if (muteBtn) {
    muteBtn.textContent = muted ? 'Sound: Muted' : 'Sound: On';   // smoke regex reads this
    muteBtn.classList.toggle('on', muted);
  }
  return muted;
}

function refreshControls(): void {
  const pl = RT.game?.player as unknown as PlayerCtrlView | null;
  const swapped = !!pl?.swapAD;
  if (swapAdBtn) swapAdBtn.classList.toggle('on', swapped);
  if (swapAdHint) {
    swapAdHint.textContent = swapped
      ? 'Swapped: A = Right · D = Left (legacy inverted)'
      : 'Default: A = Left · D = Right';
  }
}

function refreshAbilities(): void {
  if (abilitiesBuilt || !abilityList) return;
  const keys = typeof window.__WOW_DEBUG__?.gm?.keys === 'function' ? window.__WOW_DEBUG__.gm.keys() : [];
  abilityList.innerHTML = '';
  if (!keys.length) {
    el('div', 'esc-note esc-warn', abilityList, 'Ability keymap not readable on this build.');
    return;
  }
  for (const a of keys) keyRow(abilityList, a.key, `${a.name}`);
  abilitiesBuilt = true;
}

function refreshAudio(): void {
  const muted = audioMuted();
  if (muteBtn && muteBtn.textContent !== (muted ? 'Sound: Muted' : 'Sound: On')) {
    muteBtn.textContent = muted ? 'Sound: Muted' : 'Sound: On';
    muteBtn.classList.toggle('on', muted);
  }
  const a = RT.audio?.debugState?.() ?? null;
  const g = a?.gains ?? null;
  const f = (n: number | undefined): string => (n === undefined || n < 0 ? '—' : n.toFixed(3));
  audioEls.state.textContent = a
    ? `${a.enabled ? 'enabled' : 'disabled'} · ctx ${a.ctx}${a.headless ? ' · headless boot' : ''}`
    : 'no audio engine on this build';
  audioEls.gain.textContent = g ? f(g.master) : '—';
  audioEls.music.textContent = g ? f(g.music) : '—';
  audioEls.amb.textContent = g ? f(g.amb) : '—';
  audioEls.sfx.textContent = g ? f(g.sfx) : '—';
  appliedToEngine = volumeIsApplied();
  audioEls.emit.textContent = !emitted ? 'nothing emitted yet'
    : `level ${emitted.level.toFixed(2)} · muted ${emitted.muted}`;
  audioEls.bus.textContent = !emitted ? 'untested until you move the slider'
    : appliedToEngine ? 'applied by the audio engine'
      : 'no listener applied it';
  if (volLabel) {
    // The label is not where a verdict belongs, and before the first emit it had no verdict to
    // print — yet it read "audio bus pending", which advertised a defect that does not exist
    // (the audio lane: 10/10 of this window's emits moved the master gain). The two `ui.volume`
    // live rows above already carry the measurement; the label only accuses the ENGINE when an
    // emit actually went un-applied, which is a claim this function can see.
    const unapplied = !!emitted && !appliedToEngine;
    volLabel.textContent = unapplied ? 'Master Volume (engine did not apply it)' : 'Master Volume';
    volLabel.classList.toggle('esc-warn', unapplied);
  }
  if (volInput && audioEls.volVal) {
    // Seed from the engine's LEVEL, never its GAIN. `gains.master` is `MASTER_BASE (0.9) * level`
    // (src/audio/AudioEngine.ts:126), so the previous seed printed the player's 85 % as "77" and
    // 75 % as "67" — measured by the audio lane in tools/audio_two_surface.cjs, which reads the
    // authoritative `levels.master` and therefore disagreed with this slider by exactly 0.9x.
    // getLevels() is the same read the audio lane's own chip uses (src/audio/AudioOptions.ts:66
    // and its `value !== pct` guard at :126, copied here because it is what lets a re-read coexist
    // with a drag in progress). The old `!emitted` latch is gone: it froze this window at the last
    // value the player touched HERE, which is how a level change made from the chip stayed invisible.
    const lv = RT.audio?.getLevels?.().master;
    if (document.activeElement !== volInput && typeof lv === 'number' && lv >= 0) {
      const pct = String(Math.round(lv * 100));
      if (volInput.value !== pct) volInput.value = pct;
    }
    audioEls.volVal.textContent = `${volInput.value}%`;
  }
  const levels = RT.audio?.getLevels?.();
  for (const [kind, r] of extraVolInputs) {
    const lv = levels?.[kind];
    if (document.activeElement !== r.input && typeof lv === 'number' && lv >= 0) {
      const pct = String(Math.round(lv * 100));
      if (r.input.value !== pct) r.input.value = pct;
    }
    r.val.textContent = `${r.input.value}%`;
  }
}

function refresh(): void {
  if (!panel) return;
  const q = readQuality();
  const cw = typeof window.innerWidth === 'number' ? window.innerWidth : 0;
  const ch = typeof window.innerHeight === 'number' ? window.innerHeight : 0;
  const g = gov();
  const resPreset = g?.maxResolution ?? '1080p';
  const bvh = (RT.game?.world as unknown as WorldBvhView | null)?.meshBvhStats?.();
  liveEls.tier.textContent = `${TIER_LABEL[q.tier]} (${q.tier})`;
  liveEls.tier.classList.toggle('hi', true);
  liveEls.governor.textContent = q.locked ? 'Locked by you' : 'Automatic (fps-driven)';
  liveEls.scale.textContent = `${resPreset} · ${q.renderScale.toFixed(2)}×`;
  liveEls.buffer.textContent = `${q.buffer.w}x${q.buffer.h}`;
  liveEls.buffer.classList.toggle('hi', true);
  liveEls.css.textContent = `${cw}x${ch}`;
  liveEls.mpx.textContent = `${((q.buffer.w * q.buffer.h) / 1e6).toFixed(2)} Mpx`;
  liveEls.fps.textContent = `${q.fps}`;
  liveEls.grass.textContent = `${q.grass ? 'grass on' : 'grass off'} · sway ${q.sway ? 'on' : 'off'}`;
  liveEls.dress.textContent = bvh?.enabled
    ? `L${q.dressLevel} · BVH ON (${bvh.obbs} OBB, ${bvh.tris} tris, ${bvh.buildMs}ms)`
    : `L${q.dressLevel} · BVH OFF (nav grid only)`;
  if (liveEls.scaleBtn) liveEls.scaleBtn.textContent = `${q.renderScale.toFixed(2)}× → ${q.buffer.w}x${q.buffer.h}`;
  if (scaleInput && document.activeElement !== scaleInput) scaleInput.value = q.renderScale.toFixed(2);
  tierBtns.forEach((b, key) => {
    const sel = key === 'auto' ? !q.locked : q.locked && q.tier === key;
    b.classList.toggle('sel', sel);
  });
  resBtns.forEach((b, key) => b.classList.toggle('sel', key === resPreset));
  fxBtns.forEach((b, key) => b.classList.toggle('on', g?.fx?.[key] ?? true));
  if (page === 'audio') refreshAudio();
  if (page === 'controls') { refreshControls(); refreshAbilities(); }
}

// ---------------------------------------------------------------- shell

function showPage(id: PageId): void {
  page = id;
  (Object.keys(pageEls) as PageId[]).forEach((k) => pageEls[k]?.classList.toggle('sel', k === id));
  (Object.keys(tabEls) as PageId[]).forEach((k) => tabEls[k]?.classList.toggle('sel', k === id));
  refresh();
}

/** Panel shell builder. Called once from Hud.init. */
export function installSettingsMenu(game: Game): void {
  GAME = game;
  const root = byId('ui-root');
  if (!root) return;
  ensureStyle();
  let p = byId('esc-menu');
  if (!p) {
    p = el('div', 'esc-menu hidden', root);
    p.id = 'esc-menu';
  }
  panel = p;
  // `.panel` is a decision, not an accident: it puts the Options window under Input.ts's
  // modal guard, so WASD/arrows/Space stop at an open menu (see the file header).
  panel.classList.add('hidden', 'panel');
  if (built) return;
  built = true;

  panel.innerHTML = '';
  const bar = el('div', 'esc-bar', panel);
  el('div', 'esc-title', bar, 'Options');
  el('div', 'esc-sub', bar, 'Northshire Valley');
  const x = el('button', 'esc-x clickable', bar, '✕');
  x.title = 'Close';
  x.addEventListener('click', () => toggleSettingsMenu(false));

  const tabs = el('div', 'esc-tabs', panel);
  const tab = (id: PageId, label: string): void => {
    const t = el('button', 'esc-tab clickable', tabs, label);
    t.dataset.tab = id;
    t.addEventListener('click', () => showPage(id));
    tabEls[id] = t;
  };
  tab('controls', 'Controls');
  tab('audio', 'Audio');
  tab('graphics', 'Graphics');

  const body = el('div', '', panel);
  body.id = 'settings-body';
  pageEls.controls = buildControls(body);
  pageEls.audio = buildAudio(body);
  pageEls.graphics = buildGraphics(body);

  const foot = el('div', 'esc-foot', panel);
  // Named after what it DOES. It used to read "Quit to Game" while its handler was only
  // toggleSettingsMenu(false) — a player pressing it would expect their session to end and
  // nothing would happen. There is no login phase to quit back to, and every control in this
  // window is already applied live, so the honest label is Classic's own: Okay closes the
  // Options panel. (The smoke contract never touches this button; it clicks #menu-mute.)
  const ok = el('button', 'stone-btn clickable esc-quit', foot, 'Okay');
  ok.addEventListener('click', () => toggleSettingsMenu(false));
  el('div', 'esc-hint', foot, 'Esc closes · movement is frozen while open');

  showPage('audio');                                          // smoke contract opens on the mute toggle
}

export function settingsBody(): HTMLElement | null {
  return byId('settings-body');
}

export function toggleSettingsMenu(force?: boolean): void {
  if (!panel) return;
  open = force ?? !open;
  panel.classList.toggle('hidden', !open);
  if (open) {
    refreshAbilities();
    refresh();
    if (!tick) tick = window.setInterval(() => { if (open) refresh(); }, 300);
  } else if (tick) {
    window.clearInterval(tick);
    tick = 0;
  }
  GAME?.bus.emit('ui.toggle', { panel: 'menu', open });
  GAME?.bus.emit('sfx', { name: open ? 'window_open' : 'window_close' });
}

export function isSettingsMenuOpen(): boolean {
  return open;
}
