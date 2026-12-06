/**
 * The minimap's tracking buttons. Classic ships them OFF — you only see vendor/trainer
 * glyphs after you press the tracking button — so the default state here shows quest
 * icons only, and both map surfaces read this one flag.
 */
let enabled = false;
const listeners = new Set<(on: boolean) => void>();

export function trackingOn(): boolean { return enabled; }

export function setTracking(v: boolean): void {
  if (enabled === v) return;
  enabled = v;
  for (const fn of listeners) fn(v);
}

export function toggleTracking(): void { setTracking(!enabled); }

/** So the button can repaint itself without the map systems polling it. */
export function onTrackingChange(fn: (on: boolean) => void): void { listeners.add(fn); }
