/**
 * music — OWNED EXCLUSIVELY by the L3 worker `ambient-music`.
 * Procedural Elwynn bed: lute phrases, warm pad swell, harp glissando, answering motif.
 * See src/audio/AudioContract.ts. Do not edit any other file.
 */
import type { AudioModule, AudioRig } from './AudioContract';

export class MusicBed implements AudioModule {
  readonly name = 'music';
  private rig: AudioRig | null = null;

  attach(rig: AudioRig): void {
    this.rig = rig;
  }

  update(_dt: number, _now: number): void {
    void this.rig;
  }
}
