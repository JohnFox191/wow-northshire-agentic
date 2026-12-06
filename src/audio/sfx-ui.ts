/**
 * sfx-ui — OWNED EXCLUSIVELY by the L3 worker `sfx-ui-world`.
 * UI / quest / loot earcons. See src/audio/AudioContract.ts. Do not edit any other file.
 *
 * DESIGN RULE (why nothing here looks like a duplicate): the bank in Sfx.ts already sounds for
 * window_open, quest_accept, quest_turnin, coins, levelup, objective_ting, bag_open,
 * loot_pickup and map_open — all mid-range plucks/bells. So every cue below is a SECOND voice
 * in the band those plucks have no energy in: sub-20 ms click transients, sub-200 Hz wood and
 * leather bodies, and bronze partials. Two complementary voices 40–120 ms apart read as ONE
 * designed event; a second copy of the same voice would read as a flange/bug.
 */
import type { AudioModule, AudioRig } from './AudioContract';

/** The HUD's own button classes (src/ui/Runtime.ts el() + ui.css .stone-btn allow-list). */
const HUD = '.stone-btn, .clickable';

export class SfxUi implements AudioModule {
  readonly name = 'sfx-ui';
  private rig: AudioRig | null = null;
  /** Press → panel is one gesture: the tick waits this long to see if a ui.toggle cancels it. */
  private pending: number | null = null;
  private hoverAt = -1e9;
  private hoverPt = { x: 0, y: 0 };
  private movePt = { x: 0, y: 0, t: -1e9 };

  attach(rig: AudioRig): void {
    this.rig = rig;
    const bus = rig.game.bus;
    // capture phase: a HUD pane that stopPropagation()s on pointerdown must not mute the UI.
    document.addEventListener('pointerdown', (e) => {
      if (!(e.target instanceof Element) || !e.target.closest(HUD)) return;
      this.pending = rig.ctx.currentTime + 0.12;    // 120 ms covers a deliberate human press
    }, true);
    document.addEventListener('pointermove', (e) => { this.movePt = { x: e.clientX, y: e.clientY, t: e.timeStamp }; }, { passive: true });
    document.addEventListener('pointerover', (e) => {
      const now = performance.now();
      // texture, not news: one per 90 ms, and only if the pointer is genuinely travelling.
      if (now - this.hoverAt < 90 || now - this.movePt.t > 140) return;
      if (!(e.target instanceof Element) || !e.target.closest(HUD)) return;
      if (Math.hypot(e.clientX - this.hoverPt.x, e.clientY - this.hoverPt.y) < 2) return;
      this.hoverAt = now; this.hoverPt = { x: e.clientX, y: e.clientY };
      if (!rig.muted()) { rig.kit.tone({ type: 'sine', f0: 2900, f1: 3150, dur: 0.006, peak: 0.02, attack: 0.001 }); rig.mark('ux_ui_hover'); }
    }, true);

    bus.on('ui.toggle', (p) => this.panel(p.panel, p.open));
    bus.on('quest.accepted', () => this.questAccept());
    bus.on('quest.turnedIn', () => this.questComplete());
    bus.on('quest.progress', () => this.ting());
    bus.on('levelup', () => this.levelUp());
    bus.on('money.gained', (p) => this.coins(p.copper));
    bus.on('loot.acquired', (p) => this.loot(p.item.quality, p.count));
  }

  /** Drains the deferred press so a click that opened a panel fires ONE cue, not two. */
  update(_dt: number, _now: number): void {
    if (this.pending === null || !this.rig) return;
    const rig = this.rig;
    if (rig.ctx.currentTime < this.pending) return;
    this.pending = null;
    if (rig.muted()) return;
    const k = rig.kit;
    // "hardware", not "beep": the pitch drops inside 12 ms and a 6 ms HF transient leads it.
    k.noiseBurst({ dur: 0.006, peak: 0.05, filter: 'high', f0: 3600, attack: 0.0008 });
    k.tone({ type: 'sine', f0: 1900, f1: 1480, dur: 0.012, peak: 0.06, attack: 0.001 });
    k.tone({ type: 'triangle', f0: 250, f1: 165, dur: 0.022, peak: 0.022, attack: 0.002 }); // chassis
    rig.mark('ux_ui_click');
  }

  /** Soft cloth-over-wood whoosh. Centre pitch by panel (bigger pane → lower frame knock). */
  private panel(kind: string, open: boolean): void {
    const rig = this.rig!;
    this.pending = null;                    // a press that OPENED a pane is one event, not two
    if (rig.muted()) return;
    const f = kind === 'bag' ? 1250 : kind === 'questlog' ? 900 : 620;
    const k = rig.kit, at = 0.01;
    k.whoosh(open ? 0.19 : 0.15, 0.085, { f0: open ? f * 0.55 : f * 1.9, f1: open ? f * 2.1 : f * 0.5, q: 1.1, at });
    k.tone({ type: 'triangle', f0: open ? 168 : 132, f1: open ? 104 : 82, dur: 0.13, peak: 0.05, attack: 0.006, at: at + 0.02 });
    rig.mark('ux_window_panel');
    if (kind === 'bag') open ? this.bagOpen() : this.bagClose();   // bag has a dedicated leather pair
  }

  private questAccept(): void {
    const rig = this.rig!; if (rig.muted()) return;
    const k = rig.kit;
    k.noiseBurst({ dur: 0.055, peak: 0.11, filter: 'high', f0: 3000, f1: 1500, q: 0.8 });   // parchment snap
    // rising D-F#-A-D horn 90 ms behind the bank's harp gliss: saw + sub-octave = brass body.
    [587.33, 739.99, 880, 1174.66].forEach((f, i) => {
      const at = 0.09 + i * 0.1;
      k.tone({ type: 'sawtooth', f0: f, f1: f * 1.01, dur: 0.17, peak: 0.045, attack: 0.014, at });
      k.tone({ type: 'triangle', f0: f / 2, dur: 0.2, peak: 0.03, attack: 0.014, at });
    });
    rig.mark('ux_quest_accept');
  }

  private questComplete(): void {
    const rig = this.rig!; if (rig.muted()) return;
    const k = rig.kit;
    // F#5→A5 falling into the tonic D5: the bank's fanfare ascends, so this one LANDS.
    [739.99, 880, 587.33].forEach((f, i) => {
      const at = 0.02 + i * 0.12;
      k.tone({ type: 'sawtooth', f0: f, f1: f * 0.998, dur: i === 2 ? 0.42 : 0.16, peak: 0.05, attack: 0.012, at });
      k.tone({ type: 'triangle', f0: f / 2, dur: i === 2 ? 0.5 : 0.2, peak: 0.032, attack: 0.012, at });
    });
    // 1174.66 sits above the bank's 880/1108 turn-in bells so the two tails do not beat.
    k.bell(1174.66, 1.7, 0.055, { at: 0.34, rev: 0.6 });
    rig.mark('ux_quest_complete');
  }

  /** ~-16 dB under the turn-in bell: a confirmation you can hear in a busy fight, never over it. */
  private ting(): void {
    const rig = this.rig!; if (rig.muted()) return;
    const k = rig.kit;
    k.tone({ type: 'sine', f0: 2400, f1: 2360, dur: 0.09, peak: 0.02, attack: 0.002, rev: 0.25 });
    k.tone({ type: 'sine', f0: 4800, dur: 0.035, peak: 0.006, attack: 0.002 });
    rig.mark('ux_objective_ting');
  }

  private levelUp(): void {
    const rig = this.rig!; if (rig.muted()) return;
    const k = rig.kit;
    // D-pentatonic ascent on BRONZE (kit.bell) — the bank already plays the saw brass fanfare.
    [587.33, 659.25, 739.99, 880, 1174.66].forEach((f, i) =>
      k.bell(f, 1.15 + i * 0.12, 0.045 - i * 0.002, { at: 0.06 + i * 0.105, pan: -0.25 + i * 0.12, rev: 0.5 }));
    k.noiseBurst({ dur: 1.2, peak: 0.028, filter: 'high', f0: 6200, f1: 3800, attack: 0.35, at: 0.5, rev: 0.5 });
    rig.mark('ux_levelup_chime');
  }

  /** More copper → more coins: 4 (1-9c) / 5 (10-99c) / 7 (100c+), scattered ±0.6, ±12 % pitch. */
  private coins(copper: number): void {
    const rig = this.rig!; if (rig.muted()) return;
    const k = rig.kit;
    const n = copper >= 100 ? 7 : copper >= 10 ? 5 : 4;
    for (let i = 0; i < n; i++) {
      const f = 3300 * (0.88 + Math.random() * 0.24), at = 0.05 + i * 0.05 + Math.random() * 0.02;
      const p = -0.6 + Math.random() * 1.2;
      k.noiseBurst({ dur: 0.012, peak: 0.022, filter: 'high', f0: 5200, attack: 0.001, at, pan: p });
      k.tone({ type: 'sine', f0: f, f1: f * 0.94, dur: 0.055, peak: 0.045, attack: 0.001, at, pan: p });
    }
    rig.mark('ux_coin_jingle');
  }

  /** Quality decides the sparkle: a common drop is dull/low/short, a rare one is bright and rings. */
  private loot(quality: number, count: number): void {
    const rig = this.rig!; if (rig.muted()) return;
    const k = rig.kit;
    for (let i = 0; i < 3; i++)   // cloth rustle: three separate flicks, not one long sweep
      k.noiseBurst({ dur: 0.045, peak: 0.07 - i * 0.014, filter: 'band', f0: 1700 + i * 400, f1: 800, q: 0.9, at: i * 0.055 });
    const q = Math.max(0, Math.min(3, quality | 0));
    const f = [988, 1319, 1760, 2349][q]!;
    k.metal(f, 0.35 + q * 0.42, 0.05 + q * 0.012, { at: 0.11, rev: 0.12 + q * 0.16, partials: q >= 2 ? [1, 2.76, 5.4, 8.93] : [1, 2.76] });
    if (count > 1) k.tone({ type: 'sine', f0: f * 1.5, dur: 0.2, peak: 0.02, at: 0.2 });
    rig.mark('ux_loot_jingle');
  }

  private bagOpen(): void {
    const rig = this.rig!; const k = rig.kit;
    // leather flex LOW (the bank's bag_open is six 1.2-1.8 kHz crinkles — no body at all)…
    k.noiseBurst({ dur: 0.2, peak: 0.09, filter: 'low', f0: 460, f1: 210, q: 0.8, attack: 0.05 });
    k.tone({ type: 'triangle', f0: 126, f1: 92, dur: 0.16, peak: 0.035, attack: 0.01, at: 0.03 });
    for (let i = 0; i < 4; i++)   // …plus contents rattling in the pouch as it swings open
      k.noiseBurst({ dur: 0.02, peak: 0.03, filter: 'band', f0: 1400 + Math.random() * 1200, q: 2.2, at: 0.06 + i * 0.045, pan: -0.4 + Math.random() * 0.8 });
    rig.mark('ux_bag_open');
  }

  private bagClose(): void {
    const rig = this.rig!; const k = rig.kit;
    k.noiseBurst({ dur: 0.13, peak: 0.085, filter: 'band', f0: 950, f1: 300, q: 1.1, attack: 0.03 });   // flap drops
    k.tone({ type: 'triangle', f0: 140, f1: 96, dur: 0.11, peak: 0.045, attack: 0.004, at: 0.08 });       // settled weight
    k.tone({ type: 'sine', f0: 1500, f1: 1420, dur: 0.05, peak: 0.03, attack: 0.001, at: 0.13 });         // clasp
    rig.mark('ux_bag_close');
  }
}
