# PERF_NOTICE_PATCH — recolour + de-accumulate the auto-quality notices (B17/B24)

**Requester:** perf-render lane (Round 2b performance task).
**Owner of the target files:** ui-vfx-contract lane / Director (`src/ui/**`, `src/state/types.ts`).
**Why it is a patch request, not my commit:** the recolour touches `src/state/types.ts` (the frozen
chat `channel` union), `src/ui/hud2.css` (channel colour), and `src/ui/Chat.ts` (render path). None
are in my lane (`src/world/**`, `src/core/Game.ts`, `src/world/Ctx.ts`, `src/core/Input.ts`,
`src/vfx/VfxSystem.ts`, `tools/perf/**`, `docs/PERF_*`). I own the *accumulation* half and shipped it.

## What Round 2 confirmed is real (two defects in one notice)

The governor (`Game.setTier`) emits one chat line each time the tier changes:
`Auto-quality: … (render %, far, dressing)`. Round 2 confirmed:

1. **It renders error-red.** `hud2.css:109` is `.ch-system { color:#ff5b4a; }` and the notice is
   emitted on `channel: 'system'` — the ONLY always-visible (All/General) channel is the red system
   channel, so an informational "quality was auto-adjusted" message reads as a crash/error to the
   player. (B24 recolour.)
2. **It accumulates.** A settling cascade (full→low→minimal) plus later combat dips re-entering a
   known tier stack duplicate red lines in the log. (B24 accumulation.)

## The accumulation half — SHIPPED by this lane (in-lane, no UI file touched)

`src/core/Game.ts` now announces each tier **at most once per session** via a
`private noticeShown = new Set<QualityTier>()` guard around the `bus.emit('chat', …)`. A settle
cascade emits ≤3 distinct lines and a later dip into an already-announced tier emits none. The
functional bus events (`quality.changed`, `quality.tier`) are unchanged — only the chat notice is
throttled. No UI file needed for this.

## The recolour half — NEEDS the UI lane (apply as-is)

Give the governor its own informational channel so it is not red and can replace-in-place.

### 1. `src/state/types.ts` — add `'info'` to the chat channel union

```diff
-  'chat': { channel: 'system' | 'combat' | 'quest' | 'loot' | 'say' | 'mob'; text: string };
+  'chat': { channel: 'system' | 'combat' | 'quest' | 'loot' | 'say' | 'mob' | 'info'; text: string };
```

### 2. `src/ui/hud2.css` — an informational, muted tone (reuse the parchment combat neutral)

```diff
 .ch-system { color: #ff5b4a; }
+.ch-info   { color: #b9c4cf; font-style: italic; }   /* informational grey, not error-red */
```

### 3. `src/ui/Chat.ts` — show `info` under All + General, and de-accumulate in place

```diff
 const TABS = [
-  { id: 'all',     label: 'All',     show: ['system', 'combat', 'quest', 'loot', 'say', 'mob'] },
-  { id: 'general', label: 'General', show: ['system', 'quest', 'say', 'mob'] },
+  { id: 'all',     label: 'All',     show: ['system', 'combat', 'quest', 'loot', 'say', 'mob', 'info'] },
+  { id: 'general', label: 'General', show: ['system', 'quest', 'say', 'mob', 'info'] },
```

Optional (belt-and-braces de-accumulation, on top of my per-session throttle): in `push`, before
appending an `info` line, drop the previous `info` line so only the latest auto-quality notice is
ever on screen:

```diff
   private push(channel: Channel, text: string): void {
     const last = this.lines[this.lines.length - 1];
     if (last && last.channel === channel && last.text === text) return;   // no "Me run!" spam
+    if (channel === 'info') {                                              // quality notices replace, never stack
+      for (let i = this.lines.length - 1; i >= 0; i--) {
+        if (this.lines[i]!.channel === 'info') { this.lines.splice(i, 1); break; }
+      }
+    }
     this.lines.push({ channel, text });
```

Then re-render the body (the existing `render()` path) OR keep it simple and rely on my per-session
throttle which already guarantees ≤3 notices ever.

### 4. `src/core/Game.ts` — flip the governor to the new channel (perf lane applies on merge)

Once `'info'` is a valid union member, I change the one string (my lane, no risk):

```diff
-      this.bus.emit('chat', { channel: 'system', text: tier === 'minimal' ? 'Auto-quality: …' … });
+      this.bus.emit('chat', { channel: 'info',   text: tier === 'minimal' ? 'Auto-quality: …' … });
```

I have left it on `'system'` so `tsc` stays green until this patch lands; flipping it is a
one-word change I will make the moment `'info'` exists in the union.

## Acceptance

- `npx tsc --noEmit` green with the union change.
- A forced settle (`?tier=full` then let the governor drop, or the Daytona adaptive run) shows the
  auto-quality line in **grey italic under the General tab**, not red, and never more than the three
  tier announcements in a session.
