/**
 * SavePrompt — the Classic "resume this character?" card (lane ui-vfx/B).
 *
 * WHY IT CAN LIVE WITHOUT ANY CORE EDIT: everything it needs comes from three places it is allowed
 * to touch — (1) the storage helpers exported by src/state/save.ts (`readSaveHeader`, so it can ask
 * "is there a character on disk?" with no Game facade at all), (2) `window.__northshireSave`, the
 * sanctioned debug lever SaveSystem installs by default (so a bare `SavePrompt.init()` with NO
 * arguments works), and (3) the shared frame language already in src/ui.css (`.panel`, `.pane-title`,
 * `.stone-btn` + its `.complete` / `.decline` variants). It appends its own node into `#ui-root` and
 * its own scoped `<style>`; it never edits ui.css / hud2.css / vfx.css, which belong to sibling lanes.
 *
 * Two safety rules learned from the boot flow:
 *  · It DEFERS until the BootCard is dismissed (`#boot-card.done`). BootCard listens for a click
 *    ANYWHERE and that click is the gesture AudioEngine needs — two full-screen cards on screen at
 *    once would eat it. The gate is a MutationObserver + a 250 ms poll, so it cannot deadlock.
 *  · The backdrop is `pointer-events: none`; only the card itself (a `.panel`) and its buttons accept
 *    clicks, so a dismissed prompt can never leave an invisible click shield over the valley.
 *
 * Copy notes: money goes through `fmtMoney` from src/ui/Runtime.ts so the purse stays in the
 * UI-polish canon ("25 Silver 0 Copper"), and the character name is `PLAYER_NAME`.
 *
 * Wiring (docs/SAVE_WIRING_REQUEST.md §2) is one line in main.ts:  SavePrompt.init({ save, nosave });
 */
import type { SaveData, SaveSystem } from '../state/save';
import { deleteSaveBlob, readSaveHeader } from '../state/save';
import { PLAYER_NAME, RT, byId, el, fmtMoney } from './Runtime';

/** The slice of SaveSystem the card actually calls. Duck-typed so a worker/test can hand in a fake. */
export interface SavePromptTarget {
  applyNow(opts?: { teleport?: boolean; announce?: boolean; force?: boolean }): boolean;
  wipe(persist?: boolean): void;
  pending?(): SaveData | null;
}

export interface SavePromptOptions {
  /** the live SaveSystem; omitted → resolved from `window.__northshireSave.system` at click time. */
  save?: SavePromptTarget | null;
  /** skip the storage read and pretend nothing is on disk (?nosave=1). */
  nosave?: boolean;
  /** where to append. Default `#ui-root`, falling back to `document.body`. */
  root?: HTMLElement | null;
  /** show at once instead of waiting for the BootCard (used by tools/save_selftest.cjs). */
  immediate?: boolean;
  /** force the card even in a `?headless=1` run (QA screenshots). */
  force?: boolean;
  /** called after a successful Resume, before the card hides. Returning false keeps the card up. */
  onResume?: (data: SaveData) => boolean | void;
  /** called after the save has been deleted. */
  onDelete?: (data: SaveData) => void;
}

export const SAVE_PROMPT_ID = 'save-prompt';
const STYLE_ID = 'save-prompt-css';

/** scoped skin: the shared frame language does the panel/buttons, this only lays out the card */
const CSS = `
#${SAVE_PROMPT_ID} {
  position: absolute; inset: 0; z-index: 52; display: flex; align-items: center; justify-content: center;
  pointer-events: none; /* only the card and its buttons are clickable (ui.css allow-lists .panel/button) */
  font-family: Georgia, 'Times New Roman', serif;
}
#${SAVE_PROMPT_ID}.hidden { display: none; }
.save-card {
  width: 372px; padding: 0 22px 18px; text-align: center; color: var(--ivory);
  background-color: #241b12;
  box-shadow: inset 0 0 0 1px rgba(201, 161, 60, .45), inset 0 0 26px rgba(0, 0, 0, .55), 0 12px 40px rgba(0, 0, 0, .8);
}
.save-card .pane-title { font-size: 17px; padding-top: 12px; }
.save-rule { height: 2px; background: linear-gradient(90deg, transparent, var(--gold), transparent); margin: 0 0 12px; }
.save-who { display: flex; align-items: center; gap: 11px; text-align: left; margin-bottom: 10px; }
.save-crest {
  position: relative; width: 44px; height: 44px; flex: 0 0 auto; border-radius: 50%;
  background: radial-gradient(circle at 38% 32%, #4f7fd0, #22406e 60%, #16294a);
  box-shadow: 0 0 0 2px var(--gold), 0 0 0 4px #0a0806, inset 0 0 10px rgba(0, 0, 0, .6);
}
.save-crest::after {
  content: '✚'; position: absolute; inset: 0; display: grid; place-items: center;
  color: var(--gold-bright); font-size: 19px; text-shadow: 1px 1px 0 #000;
}
.save-lvl {
  position: absolute; right: -5px; bottom: -5px; width: 19px; height: 19px; border-radius: 3px;
  background: linear-gradient(180deg, #2b2419, #14110c); border: 1px solid var(--gold);
  color: var(--gold-bright); font-size: 11px; line-height: 17px; text-align: center;
}
.save-name { font-size: 15px; color: #fff4c8; text-shadow: 1px 1px 0 #000; }
.save-class { font-size: 10.5px; color: #b8ae94; letter-spacing: .06em; margin-top: 2px; }
.save-stats {
  display: grid; grid-template-columns: auto 1fr; gap: 2px 12px; justify-content: center; text-align: left;
  font-size: 11.5px; color: #cfc4a6; margin: 0 auto 12px; max-width: 300px;
}
.save-stats b { color: #9d9683; font-weight: normal; text-align: right; letter-spacing: .04em; }
.save-stats span { color: #e8dfc4; }
.save-quote { font-size: 11px; font-style: italic; color: #9d9683; margin: 0 0 13px; line-height: 1.45; }
.save-btns { display: flex; flex-wrap: wrap; gap: 8px 10px; justify-content: center; align-items: center; }
/* the arm-delete warning gets the line ABOVE the buttons, not a squeezed column beside them */
.save-confirm { flex: 1 1 100%; font-size: 12px; color: #ffd9d9; margin: 2px 0 4px; line-height: 1.5; }
.save-btns .stone-btn { min-width: 116px; }
.save-warn { font-size: 11px; color: #ff8a8a; margin-top: 9px; min-height: 13px; }
.save-quip { font-size: 10.5px; color: #8f8670; margin-top: 10px; letter-spacing: .05em; }
`;

const params = (): URLSearchParams | null =>
  typeof location === 'undefined' ? null : new URLSearchParams(location.search);

/** "just now" / "4 minutes ago" / "yesterday" — Classic keeps save stamps human. */
function agoLabel(savedAt: number): string {
  if (!savedAt) return 'unknown';
  const sec = Math.max(0, Math.round((Date.now() - savedAt) / 1000));
  if (sec < 45) return 'just now';
  if (sec < 5_400) return `${Math.round(sec / 60)} minutes ago`;
  if (sec < 86_400) return `${Math.round(sec / 3_600)} hours ago`;
  const days = Math.round(sec / 86_400);
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  try { return new Date(savedAt).toLocaleDateString(); } catch { return 'a long time ago'; }
}

export class SavePrompt {
  /** the single card the game ever shows (init() is idempotent) */
  private static singleton: SavePrompt | null = null;

  private readonly opts: SavePromptOptions;
  private root: HTMLElement;
  private overlay: HTMLElement | null = null;
  private btns: HTMLElement | null = null;
  private observer: MutationObserver | null = null;
  private poll: number | null = null;
  private unsubBus: (() => void) | null = null;
  private data: SaveData | null = null;
  private chosen = false;
  private shown = false;
  private disposed = false;

  private constructor(opts: SavePromptOptions) {
    this.opts = opts;
    this.root = opts.root ?? byId('ui-root') ?? document.body;
  }

  // ------------------------------------------------------------------- static

  /**
   * Shows the card if — and only if — a *valid* save blob is on disk. Returns null (having touched no
   * DOM at all) when there is nothing to resume, when `?nosave=1` is set, or in a `?headless=1` run
   * without `?saveprompt=1`.
   */
  static init(opts: SavePromptOptions = {}): SavePrompt | null {
    if (SavePrompt.singleton && !SavePrompt.singleton.disposed) return SavePrompt.singleton;
    const url = params();
    const nosave = opts.nosave ?? url?.get('nosave') === '1';
    if (nosave) return null;
    const data = readSaveHeader();
    if (!data) return null;                                   // nothing on disk → no DOM at all
    const headless = url?.get('headless') === '1' || !!RT.game?.headless;
    if (headless && !opts.force && url?.get('saveprompt') !== '1') return null;

    const p = new SavePrompt(opts);
    p.data = data;
    SavePrompt.singleton = p;
    if (opts.immediate || p.bootDismissed()) p.show();
    else p.awaitBoot();
    return p;
  }

  /** the live card, or null (main.ts/Hud may want to re-open it from the Esc menu). */
  static current(): SavePrompt | null {
    return SavePrompt.singleton && !SavePrompt.singleton.disposed ? SavePrompt.singleton : null;
  }

  /** True when there is a resumable character sitting in storage (cheap, no DOM, no Game). */
  static hasSave(): boolean {
    return readSaveHeader() !== null;
  }

  static dispose(): void {
    SavePrompt.singleton?.dispose();
    SavePrompt.singleton = null;
  }

  // ------------------------------------------------------------------ gating

  /** BootCard marks itself `.done` (hud2.css: `#boot-card.done { display: none }`) on first click. */
  private bootDismissed(): boolean {
    const card = byId('boot-card');
    if (!card) return true;
    if (card.classList.contains('done') || card.classList.contains('hidden')) return true;
    try { return getComputedStyle(card).display === 'none'; } catch { return false; }
  }

  private awaitBoot(): void {
    const card = byId('boot-card');
    if (card && typeof MutationObserver !== 'undefined') {
      this.observer = new MutationObserver(() => { if (this.bootDismissed()) this.reveal(); });
      this.observer.observe(card, { attributes: true, attributeFilter: ['class', 'style'] });
    }
    // Belt and braces: the bus row BootCard emits, plus a slow poll so a missing observer or a
    // boot card that is removed from the DOM outright cannot leave the prompt invisible forever.
    const bus = RT.game?.bus;
    if (bus) {
      const off = bus.on('game.phase', (p) => { if (p?.phase && p.phase !== 'boot') this.reveal(); });
      this.unsubBus = () => { try { off(); } catch { /* noop */ } };
    }
    if (typeof window !== 'undefined') {
      this.poll = window.setInterval(() => { if (this.bootDismissed()) this.reveal(); }, 250);
    }
  }

  private reveal(): void {
    if (this.disposed || this.shown) return;
    if (!this.bootDismissed()) return;
    this.show();
  }

  // -------------------------------------------------------------------- build

  private show(): void {
    if (this.shown || this.disposed) return;
    this.shown = true;
    if (this.observer) { this.observer.disconnect(); this.observer = null; }
    if (this.poll !== null && typeof window !== 'undefined') { window.clearInterval(this.poll); this.poll = null; }
    const data = this.data ?? readSaveHeader();
    if (!data) { this.dispose(); return; }
    this.installStyle();
    if (!byId(SAVE_PROMPT_ID)) this.build(data);
    const node = byId(SAVE_PROMPT_ID);
    if (node) node.classList.remove('hidden');
    const resume = byId('save-resume');
    try { resume?.focus(); } catch { /* headless focus is a no-op */ }
  }

  private installStyle(): void {
    if (byId(STYLE_ID) || typeof document === 'undefined') return;
    const s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }

  private build(data: SaveData): void {
    const overlay = el('div', '', this.root);
    overlay.id = SAVE_PROMPT_ID;
    this.overlay = overlay;
    const card = el('div', 'save-card panel clickable', overlay);
    el('div', 'pane-title', card, 'Resume This Character?');
    el('div', 'save-rule', card);

    const who = el('div', 'save-who', card);
    const crest = el('div', 'save-crest', who);
    el('span', 'save-lvl', crest, String(data.level));
    const idn = el('div', '', who);
    el('div', 'save-name', idn, PLAYER_NAME);
    el('div', 'save-class', idn, `Warrior · Level ${data.level} · Elwynn Forest`);

    const stats = el('div', 'save-stats', card);
    const row = (k: string, v: string) => {
      el('b', '', stats, k);
      el('span', '', stats, v);
    };
    row('Quests completed', String(data.completed.length));
    row('Quests in progress', String(data.active.length));
    row('Bag', data.bag.length ? `${data.bag.reduce((n, b) => n + b.count, 0)} item(s)` : 'Empty');
    row('Purse', fmtMoney(data.money));
    row('Saved', agoLabel(data.savedAt));

    el('div', 'save-quote', card,
      '“Back already? The kobolds haven’t gone quiet, and neither has Deputy Willem.”');

    this.btns = el('div', 'save-btns', card);
    const warn = el('div', 'save-warn', card);
    warn.id = 'save-warn';
    el('div', 'save-quip', card, 'Northshire Valley · Classic 1.12');
    this.buildActions();
  }

  /** The two specced buttons. Split out so "Keep" can restore them without rebuilding the card. */
  private buildActions(): void {
    const btns = this.btns;
    if (!btns) return;
    btns.innerHTML = '';
    const resume = el('button', 'stone-btn complete clickable', btns, 'Resume');
    resume.id = 'save-resume';
    const del = el('button', 'stone-btn decline clickable', btns, 'Delete');
    del.id = 'save-delete';
    resume.addEventListener('click', (e) => { e.stopPropagation(); this.resume(); });
    del.addEventListener('click', (e) => { e.stopPropagation(); this.armDelete(); });
  }

  /** Classic makes destructive clicks confirm twice. The card keeps its size; only the row swaps. */
  private armDelete(): void {
    const btns = this.btns;
    if (!btns) return;
    btns.innerHTML = '';
    el('div', 'save-confirm', btns, 'Delete this character\u2019s progress? This cannot be undone.');
    const row = el('div', 'save-btns', btns);
    const yes = el('button', 'stone-btn release clickable', row, 'Delete forever');
    yes.id = 'save-confirm-delete';
    const no = el('button', 'stone-btn clickable', row, 'Keep');
    no.id = 'save-cancel-delete';
    yes.addEventListener('click', (e) => { e.stopPropagation(); this.removeSave(); });
    no.addEventListener('click', (e) => { e.stopPropagation(); this.buildActions(); });
    this.warnLine('');
  }

  // ----------------------------------------------------------------- actions

  /** Resolve the system to talk to: the injected handle first, then the sanctioned debug lever. */
  private target(): SavePromptTarget | null {
    const injected = this.opts.save;
    if (injected) return injected;
    const handle = typeof window !== 'undefined' ? window.__northshireSave : undefined;
    if (handle?.system) return handle.system as SaveSystem;
    return null;
  }

  private warnLine(text: string): void {
    const w = byId('save-warn');
    if (w) w.textContent = text;
  }

  private resume(): void {
    if (this.chosen) return;
    const data = this.data ?? readSaveHeader();
    if (!data) { this.dispose(); return; }
    const sys = this.target();
    if (!sys) {
      // The card is showing but nobody wired the system in — say so instead of eating the click.
      this.warnLine('Save system is not running — nothing to restore.');
      return;
    }
    let ok = false;
    try { ok = sys.applyNow(); } catch { ok = false; }
    if (!ok) { this.warnLine('That save could not be restored.'); return; }
    this.chosen = true;
    if (this.opts.onResume && this.opts.onResume(data) === false) { this.chosen = false; return; }
    this.dispose();   // the choice is made: the card leaves the DOM entirely
  }

  private removeSave(): void {
    const data = this.data ?? readSaveHeader();
    const sys = this.target();
    if (sys) { try { sys.wipe(); } catch { /* fall through to the storage lever below */ } }
    else deleteSaveBlob();                       // no system wired: still honour the button
    this.chosen = true;
    if (data && this.opts.onDelete) this.opts.onDelete(data);
    this.dispose();   // the choice is made: the card leaves the DOM entirely
  }

  // ------------------------------------------------------------------ teardown

  private hide(): void {
    const node = byId(SAVE_PROMPT_ID);
    if (node) node.classList.add('hidden');
  }

  /** Remove the card, its style tag, its observers and its bus subscription. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.hide();
    this.overlay?.remove();
    this.overlay = null;
    const style = byId(STYLE_ID);
    if (style) style.remove();
    if (this.observer) { this.observer.disconnect(); this.observer = null; }
    if (this.poll !== null && typeof window !== 'undefined') { window.clearInterval(this.poll); this.poll = null; }
    if (this.unsubBus) { try { this.unsubBus(); } catch { /* noop */ } this.unsubBus = null; }
    if (SavePrompt.singleton === this) SavePrompt.singleton = null;
  }
}
