/**
 * footsteps — OWNED EXCLUSIVELY by the L3 worker `sfx-ui-world`.
 * Surface-aware walking (grass / dirt / cobble / stone / wood / water). See AudioContract.
 * Do not edit any other file.
 */
import type { AudioModule, AudioRig } from './AudioContract';

export class Footsteps implements AudioModule {
  readonly name = 'footsteps';
  private rig: AudioRig | null = null;

  attach(rig: AudioRig): void {
    this.rig = rig;
  }

  update(_dt: number, _now: number): void {
    void this.rig;
  }
}
