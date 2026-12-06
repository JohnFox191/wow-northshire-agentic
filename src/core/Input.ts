/**
 * Keyboard/mouse state + per-frame edge detection. Headless-safe: plain window listeners,
 * works with CDP-dispatched events (playwright keyboard/mouse). No pointer lock.
 *
 * CONTRACT PATCH 3H (docs/AUDIT_CONTRACT.md P0-2 / P0-4 / P1-3 / P1-6), re-applied by CI1
 * onto the merged build:
 *  · Edges are OWNER-SCOPED but the legacy one-arg call still means "first caller wins", so
 *    every existing `input.pressed('KeyE')` call keeps compiling and behaving as before.
 *    New code that shares a key passes its own `who` tag and gets exactly one true per frame:
 *        input.pressed('Escape', 'dialogue')   input.pressed('KeyE', 'loot')
 *  · ROUTING RULE (contract, not code): exactly ONE owner may consume a shared key
 *    destructively (`pressed(code)` with no `who`). Every other reader passes its own `who` tag and
 *    gets exactly one true per frame:
 *        input.pressed('Escape', 'dialogue')   input.pressed('KeyE', 'loot')
 *    THE UI FOLLOW-UP NAMED BY THE ORIGINAL PATCH IS DONE: every `pressed()` call site in src/ now
 *    carries an owner tag, so nothing starves anything by accident. Escape additionally has a single
 *    DECISION-MAKING owner — src/ui/EscapeRouter.ts — which peeks the press (non-destructive),
 *    closes the topmost open window (trade > dialogue > loot > quest log > map > bag) or toggles the
 *    Options menu when nothing is open, and then consumes it. Before that, `Hud.update` took Escape
 *    destructively and one key press opened Options ON TOP of the merchant / dialogue / bag / quest
 *    log instead of dismissing them, which is why those windows could not be closed with the key.
 *    KeyE/KeyF/Tab/ability digits keep CombatSystem as their single owner (crate > corpse > npc
 *    dispatch into Loot/Npc/Quest systems).
 *  · Clicks are FRAME-STABLE (read them all day, they clear at endFrame) and each owner may
 *    take only what it claims. Routers MUST skip `dragged` clicks: RMB drag IS the orbit
 *    control, so without this every camera orbit ended in a phantom target/attack (P1-3).
 *  · Keys typed into an <input>/[contenteditable] (boot-card name, chat entry) never reach
 *    the game (P0-4), and Space is no longer preventDefault()ed (P1-6: it still jumps, but
 *    Space can activate a focused button again).
 *  · MODAL GUARD (CI1, extends P0-4 into the merged panels): while the boot card is still
 *    up or any `.panel` is visible (dialogue / quest log / map / bags / loot window), WORLD
 *    MOVEMENT keys (WASD, arrows, Space) are not recorded at all — neither held-state nor
 *    press edge — so a hero never walks behind an open parchment. Panel-admin keys (L/M/B/H/
 *    Tab/E/Escape/digits/Enter) keep flowing so the panels can still open AND close
 *    themselves; a movement key HELD when a panel opens is dropped from the held set.
 */
export interface ClickInfo {
  button: 0 | 2;
  ndc: { x: number; y: number }; // normalized device coords [-1..1]
  world: boolean;                // click on canvas (not on UI overlay)
  /** pointer travelled > 6 px between mousedown and click → camera drag, not an interact */
  dragged: boolean;
}

/** Keys whose browser defaults would eat the input (Tab focus walk, Ctrl-browser shortcuts).
 *  Space deliberately absent (P1-6); Escape cannot be prevented in Chromium and is not listed. */
const PREVENT = ['Tab', 'KeyM', 'KeyL', 'KeyB', 'KeyE', 'KeyF', 'KeyH'];

/** World-control keys suppressed while a UI modal (boot card / .panel) is on screen. */
const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];

/** True when the keyboard event belongs to a form field / contenteditable (name field, chat). */
function isEditableTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable === true;
}

/** True while movement keys must be swallowed: boot card not dismissed, or a visible panel.
 *  `#ui-root.ui-hidden` (H) fades the whole overlay, so panels under it are not a modal. */
function uiModal(): boolean {
  const card = document.getElementById('boot-card');
  if (card && !card.classList.contains('done')) return true;
  const root = document.getElementById('ui-root');
  if (root && root.classList.contains('ui-hidden')) return false;
  return !!document.querySelector('#ui-root .panel:not(.hidden)');
}

export class Input {
  private down = new Set<string>();
  private pressedEdge = new Set<string>();
  private releasedEdge = new Set<string>();
  /** code -> owners that already consumed this frame's edge (P0-2) */
  private edgeOwners = new Map<string, Set<string>>();
  /** clickIndex -> owners that already took that click this frame (P0-2) */
  private clickOwner = new Map<number, Set<string>>();
  private downNdc = new Map<number, { x: number; y: number }>();
  mouseDX = 0;
  mouseDY = 0;
  wheelDelta = 0;
  /** frame-stable: cleared in endFrame(), never by a reader without a `who` tag */
  clicks: ClickInfo[] = [];
  mouseNDC = { x: 0, y: 0 };
  /** right-button held → camera orbit */
  get rmbHeld(): boolean { return this.down.has('MouseRight'); }
  get lmbHeld(): boolean { return this.down.has('MouseLeft'); }

  attach(target: HTMLElement): void {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) {
        // A movement key HELD when a panel pops open must die immediately (held-state purge).
        if (MOVE_KEYS.includes(e.code) && uiModal()) this.down.delete(e.code);
        return;
      }
      if (isEditableTarget(e.target)) return; // P0-4: typing a name/chat must not move the hero
      if (MOVE_KEYS.includes(e.code) && uiModal()) {
        this.down.delete(e.code);             // modal guard (CI1): world keys stop dead
        return;
      }
      this.down.add(e.code);
      this.pressedEdge.add(e.code);
      if (PREVENT.includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      if (isEditableTarget(e.target)) return;
      this.down.delete(e.code);
      this.releasedEdge.add(e.code);
    });
    window.addEventListener('blur', () => { this.down.clear(); });

    const ndc = (e: MouseEvent) => ({
      x: (e.clientX / window.innerWidth) * 2 - 1,
      y: -((e.clientY / window.innerHeight) * 2 - 1),
    });

    target.addEventListener('mousedown', (e) => {
      const b = e.button === 2 ? 'MouseRight' : e.button === 0 ? 'MouseLeft' : `Mouse${e.button}`;
      this.down.add(b);
      this.pressedEdge.add(b);
      this.downNdc.set(e.button, ndc(e));
      if (e.button === 2) e.preventDefault();
    });
    window.addEventListener('mouseup', (e) => {
      const b = e.button === 2 ? 'MouseRight' : e.button === 0 ? 'MouseLeft' : `Mouse${e.button}`;
      this.down.delete(b);
      this.releasedEdge.add(b);
    });
    window.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('mousemove', (e) => {
      this.mouseDX += e.movementX ?? 0;
      this.mouseDY += e.movementY ?? 0;
      this.mouseNDC = ndc(e);
    });

    // P1-3: a click that travelled > 6 px is a camera drag, tag it so routers ignore it.
    const dragged = (e: MouseEvent): boolean => {
      const a = this.downNdc.get(e.button);
      if (!a) return false;
      const n = ndc(e);
      return Math.hypot(n.x - a.x, n.y - a.y) > (6 / window.innerWidth) * 2;
    };
    target.addEventListener('click', (e) => {
      this.clicks.push({ button: 0, ndc: ndc(e), world: true, dragged: dragged(e) });
    });
    target.addEventListener('auxclick', (e) => {
      if (e.button === 2) this.clicks.push({ button: 2, ndc: ndc(e), world: true, dragged: dragged(e) });
    });
    target.addEventListener('wheel', (e) => { this.wheelDelta += e.deltaY; e.preventDefault(); }, { passive: false });
  }

  isDown(code: string): boolean { return this.down.has(code); }
  /**
   * True on the frame the key/button went down.
   * `pressed('KeyE')`            → legacy: the first reader wins and everyone else starves.
   * `pressed('KeyE', 'loot')`    → this owner wins once per frame; other owners still get it.
   */
  pressed(code: string, who = '*'): boolean {
    if (!this.pressedEdge.has(code)) return false;
    if (who === '*') { this.pressedEdge.delete(code); return true; }
    let s = this.edgeOwners.get(code);
    if (!s) { s = new Set(); this.edgeOwners.set(code, s); }
    if (s.has(who)) return false;
    s.add(who);
    return true;
  }
  /** Non-destructive: "is there a fresh press of this key this frame?" (routers, modals) */
  peekPressed(code: string): boolean { return this.pressedEdge.has(code); }
  released(code: string): boolean {
    if (this.releasedEdge.has(code)) { this.releasedEdge.delete(code); return true; }
    return false;
  }
  consumeMouseDelta(): { dx: number; dy: number } {
    const d = { dx: this.mouseDX, dy: this.mouseDY };
    this.mouseDX = 0; this.mouseDY = 0;
    return d;
  }
  consumeWheel(): number { const w = this.wheelDelta; this.wheelDelta = 0; return w; }

  /** Read-only, frame-stable view of this frame's clicks. Never mutates — read it any time.
   *  Routers must filter `dragged` and pick by `button`. */
  frameClicks(): readonly ClickInfo[] { return this.clicks; }
  /**
   * `consumeClicks()`            → legacy single-shot router path (takes everything).
   * `consumeClicks('dialogue')`  → this owner's copy of the clicks it has not already taken.
   */
  consumeClicks(who?: string): ClickInfo[] {
    if (!who) { const c = this.clicks; this.clicks = []; return c; }
    return this.clicks.filter((_, i) => {
      let s = this.clickOwner.get(i);
      if (!s) { s = new Set(); this.clickOwner.set(i, s); }
      if (s.has(who)) return false;
      s.add(who);
      return true;
    });
  }

  /** call at END of every frame */
  endFrame(): void {
    this.pressedEdge.clear();
    this.releasedEdge.clear();
    this.edgeOwners.clear();
    this.clickOwner.clear();
    this.clicks = [];
    this.downNdc.clear();
  }
}
