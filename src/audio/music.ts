/**
 * music — OWNED EXCLUSIVELY by the L3 worker `ambient-music`.
 * The Elwynn layer over the valley: a lute phrase, a warm pad swell, a harp glissando sting
 * and a 3-note answering motif. See src/audio/AudioContract.ts. Do not edit any other file.
 *
 * THERE IS ALREADY A CLOCK, AND IT IS NOT MINE. AudioEngine.ts runs a 66 bpm D-major pastoral
 * loop (string pad + harp arpeggio every bar + an answering horn on every ODD bar). Two
 * free-running 66 bpm loops in one key is how procedural music turns to mush, so nothing here
 * keeps its own time: every voice is placed on the engine's grid via `rig.musicGrid()`, and a
 * null grid means "the loop is not running", so this module does nothing at all.
 *
 * PHASE-LOCK, PRECISELY: the grid's `barIndex` is the index of the bar that STARTS AT
 * `nextBarAt` (the engine does scheduleBar(nextBar, barIndex++) then nextBar += BAR), so bar
 * N begins at nextBarAt + (N − barIndex)·bar. This module schedules exactly one bar ahead —
 * barIndex + 1 — which is a full bar (~3.6 s) of look-ahead, and a `lastBar` guard makes each
 * bar's voices fire once even if a throttled tab clamps the engine's `nextBar` forward.
 */
import type { AudioModule, AudioRig } from './AudioContract';
import { NAVE, bellWitness } from './ambient';

/** D-major pentatonic in the lute's low-mid register, and one octave up. WHY private:
 *  AudioEngine's MELODY/CHORDS are module-local (not exported) and that file is not mine to
 *  touch, and the contract says a module declares what it needs in its own file. The upper
 *  set is the same six frequencies the engine's MELODY uses, so both voices stay in the
 *  contract's sanctioned note pool (D E F# A B). */
const LUTE_BAND: readonly [number, number] = [300, 600];      // brief: "low-mid register"
const ANSWER_BAND: readonly [number, number] = [587, 1200];   // one octave above the lute
/** Ascending D-major gliss for the harp sting, one octave up so it sits OVER the arpeggio. */
const GLISS = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66];

/** Hand-written 8th-note positions (in beats) rather than random note placement: a lute part
 *  has to have a groove, and a random note every 8th is how "procedural" gets its bad name. */
const LUTE_RHYTHM: readonly number[][] = [
  [0, 1, 1.5, 2, 3],
  [0, 0.5, 1.5, 2, 2.5, 3.5],
  [0, 1, 2, 2.5, 3],
  [0, 0.5, 1, 2, 3, 3.5],
  [0, 1, 1.5, 2.5, 3.5],
  [0, 0.75, 1.5, 2, 3],
];

const mod = (n: number, k: number) => ((n % k) + k) % k;
/** Chord tones of `bar`, octave-folded into `band` — so every note is a tone of the chord
 *  actually sounding under it (a pentatonic-safe note by construction in D major). */
function tonesIn(rig: AudioRig, bar: number, band: readonly [number, number]): number[] {
  const out: number[] = [];
  for (const f of rig.chordAt(bar)) {
    for (const mul of [1, 2, 4, 8]) {
      const n = f * mul;
      if (n >= band[0] && n <= band[1] && !out.some((o) => Math.abs(o - n) < 1)) out.push(n);
    }
  }
  return out.sort((a, b) => a - b);
}

export class MusicBed implements AudioModule {
  readonly name = 'music';
  private rig: AudioRig | null = null;
  /** Bar whose voices are already scheduled. Guards the once-per-bar rule. */
  private lastBar = -99;
  private phrase = 0;   // counts lute phrases, so the melody walks instead of looping one bar

  attach(rig: AudioRig): void {
    this.rig = rig;
  }

  update(_dt: number, _now: number): void {
    const rig = this.rig;
    if (!rig) return;
    const g = rig.musicGrid();
    if (!g) return;                        // no grid yet = do nothing. NEVER free-run.

    const target = g.barIndex + 1;         // schedule one bar ahead, as the contract asks
    if (target === this.lastBar) return;
    this.lastBar = target;

    // Read the mix once per bar (not per note): a music fader at zero means stop scheduling.
    if (rig.levels().music <= 0.001) return;

    const start = g.nextBarAt + g.bar;     // the target bar's own start, on the audio clock
    const at = Math.max(0.03, start - rig.ctx.currentTime);   // kit's `at` is relative to now
    const duck = this.duck(rig);
    const beat = g.beat;

    // The engine's horn answers on ODD bars ⇒ the lute takes the bar AFTER it (even), and the
    // motif answer takes the bar the lute does not play. Two voices, one bar each: the
    // call-and-response the brief asks for, instead of four voices stacked on one beat.
    if (mod(target, 2) === 0) this.lutePhrase(target, at, beat, duck);
    else this.motifAnswer(target, at, beat, duck);

    if (mod(target, 4) === 0) {            // one swell + one sting per 4-bar cycle
      this.padSwell(target, at, g.bar, duck);
      this.harpGliss(at, duck);
    }
  }

  /** The Abbey bell and the nave choir are the loudest, most specific sounds in the valley,
   *  so the Elwynn layer steps back to 60 % of ITS OWN peaks behind them. Scaling our own
   *  peaks is the only polite option: the engine's bus gains are not this module's to touch. */
  private duck(rig: AudioRig): number {
    const bellAge = rig.ctx.currentTime - bellWitness.lastStrikeAt;
    if (bellAge < 3) return 0.6;
    const p = rig.game.player?.position;
    if (p && p.x > NAVE.x0 && p.x < NAVE.x1 && p.z > NAVE.z0 && p.z < NAVE.z1) return 0.6;
    return 1;
  }

  /** The Elwynn lute: 4–7 plucked chord tones over a bar, low-mid register, peak ≤ 0.09.
   *  kit.pluck already supplies the body (triangle fundamental + a soft sine second
   *  partial), and every note is nudged ±6 ms off the grid — a player's fingers are not a
   *  sequencer, and quantised plucks are the fastest way to sound like a ringtone.
   *  Panned +0.2: the engine's harp arpeggio is the wide centre/left voice, so the lute
   *  answers from the other side instead of doubling it. */
  private lutePhrase(bar: number, at: number, beat: number, duck: number): void {
    const rig = this.rig!;
    const tones = tonesIn(rig, bar, LUTE_BAND);
    if (tones.length === 0) return;
    const rhythm = LUTE_RHYTHM[this.phrase % LUTE_RHYTHM.length];
    const root = tones[0];
    let idx = mod(this.phrase, tones.length);
    rhythm.forEach((step, i) => {
      // walk the chord tones by step (with the odd skip) and land on the root at the bar's end
      idx = mod(idx + (i === rhythm.length - 1 ? 0 : i % 2 ? 1 : 2), tones.length);
      const f = i === rhythm.length - 1 ? root : tones[idx];
      // a position between the beats is an 8th: shorter note, so the phrase breathes
      const is8th = Math.floor(step) !== step;
      const human = (Math.random() * 12 - 6) / 1000;         // ±6 ms
      rig.kit.pluck(f, is8th ? 0.3 : 0.52, 0.085 * duck, {
        at: Math.max(0.03, at + step * beat + human),
        pan: 0.2, rev: 0.16, bright: 0.32, kind: 'music',
      });
    });
    this.phrase++;
    rig.mark('mx_lute_phrase');
  }

  /** One slow warm swell per 4-bar cycle: the bar's root and its fifth, both two octaves up,
   *  a hair apart in the stereo field. 1.5 s attack, and the decay is a ramp to 0.0001 (kit's
   *  own envelope) — ramping a gain to literal 0 is what makes pads click. */
  private padSwell(bar: number, at: number, barLen: number, duck: number): void {
    const rig = this.rig!;
    const root = rig.chordAt(bar)[0];
    [[root * 4, -0.25], [root * 6, 0.25]].forEach(([f, pan]) => {
      rig.kit.tone({
        type: 'sine', f0: f, dur: barLen * 2.1, peak: 0.042 * duck,
        attack: 1.5, at, pan, rev: 0.4,
      }, 'music');
    });
    rig.mark('mx_pad_swell');
  }

  /** 6-note ascending sting on the bar's downbeat, 30 ms per note, panned slightly LEFT —
   *  that is where the harp already lives, so the sting reads as the same player strumming. */
  private harpGliss(at: number, duck: number): void {
    const rig = this.rig!;
    GLISS.forEach((f, i) => {
      rig.kit.pluck(f, 0.5, 0.055 * duck, {
        at: Math.max(0.03, at + i * 0.03), pan: -0.28, rev: 0.26, bright: 0.4, kind: 'music',
      });
    });
    rig.mark('mx_harp_gliss');
  }

  /** 3-note horn-ish answer in the bar the lute is silent, one octave up, peak ≤ 0.07. Each
   *  note is lipped down a quarter of a percent (f1 < f0) which is what a horn does at the
   *  end of a note, and the contour is derived from the sounding chord so the answer is
   *  consonant with whatever the engine's pad is holding. */
  private motifAnswer(bar: number, at: number, beat: number, duck: number): void {
    const rig = this.rig!;
    const tones = tonesIn(rig, bar, ANSWER_BAND);
    if (tones.length === 0) return;
    const contour = [0, 2, 1];
    const base = mod(this.phrase + 1, tones.length);
    contour.forEach((c, i) => {
      const f = tones[mod(base + c, tones.length)];
      const human = (Math.random() * 12 - 6) / 1000;
      rig.kit.tone({
        type: 'triangle', f0: f, f1: f * 0.9975, dur: beat * 0.6, peak: 0.065 * duck,
        attack: 0.055, at: Math.max(0.03, at + [0, 0.9, 1.7][i] * beat + human), pan: -0.12, rev: 0.3,
      }, 'music');
    });
    rig.mark('mx_motif_answer');
  }
}
