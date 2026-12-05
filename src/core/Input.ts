/**
 * Keyboard/mouse state + per-frame edge detection. Headless-safe: plain window listeners,
 * works with CDP-dispatched events (playwright keyboard/mouse). No pointer lock.
 */
export interface ClickInfo {
  button: 0 | 2;
  ndc: { x: number; y: number }; // normalized device coords [-1..1]
  world: boolean;                // click on canvas (not on UI overlay)
}

export class Input {
  private down = new Set<string>();
  private pressedEdge = new Set<string>();
  private releasedEdge = new Set<string>();
  mouseDX = 0;
  mouseDY = 0;
  wheelDelta = 0;
  clicks: ClickInfo[] = [];
  mouseNDC = { x: 0, y: 0 };
  /** right-button held → camera orbit */
  get rmbHeld(): boolean { return this.down.has('MouseRight'); }
  get lmbHeld(): boolean { return this.down.has('MouseLeft'); }

  attach(target: HTMLElement): void {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.down.add(e.code);
      this.pressedEdge.add(e.code);
      if (['Tab', 'Space', 'KeyM', 'KeyL', 'KeyB', 'KeyE', 'KeyF', 'KeyH'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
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

    target.addEventListener('click', (e) => {
      this.clicks.push({ button: 0, ndc: ndc(e), world: true });
    });
    target.addEventListener('auxclick', (e) => {
      if (e.button === 2) this.clicks.push({ button: 2, ndc: ndc(e), world: true });
    });
    target.addEventListener('wheel', (e) => { this.wheelDelta += e.deltaY; e.preventDefault(); }, { passive: false });
  }

  isDown(code: string): boolean { return this.down.has(code); }
  /** true once on the frame the key/button went down */
  pressed(code: string): boolean {
    if (this.pressedEdge.has(code)) { this.pressedEdge.delete(code); return true; }
    return false;
  }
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
  consumeClicks(): ClickInfo[] { const c = this.clicks; this.clicks = []; return c; }

  /** call at END of every frame */
  endFrame(): void {
    this.pressedEdge.clear();
    this.releasedEdge.clear();
  }
}
