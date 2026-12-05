# ui-hud-map-polish — peer code review, 2026-12-06
Range reviewed: `git log --oneline f658ba7..4d2f253` (2 commits, first 4c8557f / last 4d2f253)
Build check on the branch: `npx tsc --noEmit` -> (no output, exit 0); `npm run build` -> `✓ 73 modules transformed. ✓ built in 2.73s`
(Unreviewed-delta note: origin/ui-hud-map-polish moved to **7a51712** after my snapshot — +336 src lines (landmarks PropTable/family files) in delta; I ran the pair there: tsc OK, `✓ 79 modules transformed. ✓ built in 4.27s`. The landmarks additions in that delta are NOT reviewed here — dispatch a follow-up pass on them.)

## Findings

1. [P2] The Esc menu ships greybox and LOSES main's content at this head — `src/ui/settings.ts:113-115` (installSettingsMenu)
   Why: `el('div', 'settings-note', grey, 'Options are being installed.');` replaces main's full esc-menu (mute + "Hide UI (H)" button + 3 keybind lines). At this head the menu shows a placeholder note, mute, Close, and one keybind line — the Hide-UI affordance is gone from the menu (the `KeyH` hotkey still works, `Hud.ts:70`). That is the lane's declared contract-skeleton pattern (the L3 `settings-escape-menu` fills `settings-body` later), so P2 not P1 — but unlike the landmarks lane's INVISIBLE skeleton, this one sits in a panel players open within a minute. The smoke contract is preserved deliberately: id `esc-menu`, class, and `#menu-mute` are kept "because tools/gameplay_smoke.cjs asserts Escape opens the menu and clicks #esc-menu #menu-mute" (contract comment, settings.ts:13-16) — verified both exist at head.
   Reproduce: run head, press Esc — read the greybox line; compare with main's menu.
   Fix (owner's to implement): merge only after the settings-escape-menu L3 lands, or restore the old three keybind lines + Hide-UI button in the interim body.

2. [P2] Module-level menu state can desync on re-install — `src/ui/settings.ts:47-49,131-137`
   Why: `let panel/open/built` live at module scope; `installSettingsMenu` hides the panel but never resets `open`. If `Hud.init` ever re-runs in one page life (restart-without-reload pattern), the first Escape then computes `open = !open = false` and the menu refuses to open while `panelOpen('esc-menu')`/`isSettingsMenuOpen()` disagree. Today every restart path reloads the page, so the tail is latent, not current — it's the same silent-trap class as the tooltip `shown` flag, noted once so the settings L3 resets both.
   Reproduce: in-console: call `installSettingsMenu(RT.game)` twice at runtime (simulating re-init) and press Escape.
   Fix (owner's to implement): `open = false;` inside installSettingsMenu.

Verified-good (checked, no finding — this refactor is careful): the tooltip extraction is a BYTE-Faithful port of main's markup (old showTooltip template strings vs `tooltip.ts:104-135` line by line; only additions are `mobLevelPrefix(...)` on hostile names and a slightly larger screen-edge clamp 290/170 vs 270/150); `bindAbilitySlots()` runs from `installTooltip` AFTER `buildActionBar` (Hud.ts:49 → :55) and action slots are built exactly ONCE (grep `buildActionBar()` call sites → one), so the `dataset.tipBound` single-subscription guard never orphans; `this.tooltip` in Hud keeps a byId fallback (`Hud.ts:223`) consistent with tooltip.ts's own element ownership; `ui.toggle` bus event exists on the head (`state/types.ts:150`); `mobLevelPrefix` is implemented in the lane's Runtime.ts:180; settings drives the REAL governor through the documented structural-cast (`setTier`/`tierLock`/`renderScale` + dispatched resize, `applyRenderScale` clamped 0.25..1) and stands the auto-governor down when the player chooses; `toggleSettingsMenu` emits ui.toggle + sfx exactly once per toggle; Escape remains owned by Hud (no double-bind).

## Regression risk vs main
Hud.ts + Runtime.ts are the round's most-collided files (camera lane's merged nameplate/Info-channel work lives in both). merge-tree vs main@9c9f845: CLEAN — main's camera changes landed BEFORE this branch's base, so this lane already contains them; the deleted `slotLabel`/esc-menu block matches exactly what the new modules re-implement. Real risk is the 7a51712 delta (unreviewed landmarks files under src/world/landmarks/** — ownership overlap with the world-landmarks-forma lane's frozen contract! Verify ownership before merging the moved head).

## Disposal / leak audit
| Resource | created-where | disposed-where | verdict |
|---|---|---|---|
| #tooltip element | installTooltip (idempotent byId-first) | permanent | clean |
| ability-slot mouseenter/leave | bindAbilitySlots, guarded by dataset.tipBound | die with slots (built once) | clean |
| esc-menu DOM + listeners | installSettingsMenu, guarded by `built` | permanent | clean |
| bus emissions (ui.toggle/sfx) | toggle call sites | emissions only, no subs added | clean |
| per-frame work | refreshHoverTooltip at existing 10 Hz tick; template strings rebuilt per tick only while hovering (same as main) | — | clean (unchanged cost) |
