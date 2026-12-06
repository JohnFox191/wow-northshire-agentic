# `.panel` centring: the containing-block trap, default-fixed and pinned

Routed here by the Director from the vendor/trainer lane's measurement: `src/ui/hud2.css` gave
`.panel` its centring with no geometry of its own, so a centred panel mounted in the wrong place
lands off screen, and their lane had to make its pane own its geometry to survive. The question put
was "document the requirement, or give `.panel` a containing-block default — your surface family owns
which". Answer: **both**, because the default alone would have been an untested claim and the comment
alone would have left the next lane to discover it.

## The mechanism, in one sentence

`top: 50%` / `left: 50%` resolve against the panel's **containing block** — the nearest positioned
ancestor — while `translate(-50%, -50%)` resolves against the panel's own rendered size. Three
declarations, therefore, centre one window perfectly and hang another off the edge depending only on
where it was mounted. Nothing in the CSS says which you got.

## Measured first, on purpose

`tools/panel_anchor_probe.cjs` mounts throwaway `.panel` elements and measures where they land, then
removes them. A host is *created* rather than hunted for, because whether the shipped HUD happens to
have a small positioned corner control is luck and a check that depends on luck is not a guard.

| mount | centre before the rule | centre after |
| --- | --- | --- |
| directly under `#ui-root` | 640, 360 | 640, 360 |
| a 20x20 host inset from the edges | **1050, 570** | 640, 360 |
| a 20x20 host at the bottom-right corner | **1270, 710** | 640, 360 |

The corner row is the vendor lane's defect on demand: `62x60 @ 1239,680` against a 1280x720 viewport
— 21 px past the right edge and 20 px past the bottom, every run.

## The change

`.panel` becomes `position: fixed`. With no transformed ancestor a fixed element's containing block
IS the viewport, so the centring no longer depends on where the window was mounted.

**And it demonstrably moves nothing that ships.** Every live panel rect is identical between the two
builds (`esc-menu 470x451@405,135`, `bigmap 584x631@348,45`), and the two `panels_esc_open.png`
captures are pixel-identical:

```
compare -metric AE css-before/panels_esc_open.png css-after/panels_esc_open.png null:   →  0
```

Zero, not "close" — the same frame from a different CSS build.

## The exception, pinned instead of hoped away

A **transformed ancestor re-captures even a fixed descendant** — the one case the default cannot
rescue, and the shipped tree contains a live example: mounting a `.panel` inside the `#qmarker`
corner control still centres it at (944, 141), *captured by a transformed `div` in its ancestor
chain*. The probe asserts this as behaviour and prints the capturing element, so the row goes red if
the exception ever disappears (the comment can then go) or if the case vanishes from the tree. This
is rule 1 of the comment now on `.panel` in `hud2.css`: mount under `#ui-root`, or, if your host is
animated/scaled, own your geometry the way `#quest-log` does.

## Rows that ship as the guard

(Superseded in part by `fifth-state/README.md`: the single "every visible .panel is centred" row below
was replaced by a per-state row that only demands centring of a panel that does not place itself, after
the vendor pane proved the blanket version would cry wolf. The state list grew from four to eight, and
the probe no longer measures its panels over the boot card.)


| row | behaviour |
| --- | --- |
| `a geometry-less .panel centres on the viewport from any NON-transformed mount` | **RED before** (`inset 1050,570`, `corner 1270,710`), GREEN after — 10/11 → 11/11 |
| `a .panel inside a transformed ancestor is captured by it` | GREEN both sides, with the capturer named: the documented rule as a pinned assertion |

Plus `every visible .panel is centred on the viewport (else it must own its geometry)`, which is a
true statement about today's tree and fails the day someone mounts a window elsewhere and it drifts
silently.

## Regression evidence on the same build

| suite | result |
| --- | --- |
| `tools/ui_lane_evidence.cjs` | 18 PASS / 0 FAIL on `index-1WvkLJBG.js` |
| `drive_choice_labels.cjs` (hud2.css owns the caption geometry) | 38 PASS / 0 FAIL, phase `post-panel-css` |
| `tools/audio_two_surface.cjs` | `[two-surface] PASS` (see `../esc-fader-reread/`) |
| console errors | 0 in all three |

## Artifacts

| file | what it is |
| --- | --- |
| `css-before/evidence.json` | pre-rule run: guarantee row RED with both centres printed |
| `css-before/panels_esc_open.png` | the shipped Options window before the rule |
| `css-after/evidence.json` | post-rule run: 11/11, all three mounts at 640,360 |
| `css-after/panels_esc_open.png` | pixel-identical to the one above (`compare -metric AE` = 0) |
| `final-tip-evidence.json` | the 12-row run on the shipped tip `index-Cenxrx0L.js`, including the per-panel mount row |
| `final-tip-esc.png` | the Options window on that tip |
| `../../../tools/panel_anchor_probe.cjs` | the probe |

(An earlier version of the probe hunted the HUD for a small edge-anchored element instead of making
one. It found a lucky `#qmarker` mid-screen, both synthetic mounts passed, and the trap looked
unreproducible — that run's artifacts are gone, superseded, and the reason the shipped probe builds
its own hostile host rather than depending on what happens to exist.)

## Which shipped windows does the rule actually touch? All 7, and none of them geometrically

The `position: absolute` → `position: fixed` change is geometry-neutral exactly where the two
declarations share a containing block — true for a direct child of `#ui-root`, which is
`position: fixed; inset: 0` with no transform. Rather than read `Loot.ts` and assume, the probe now
asserts it:

    every shipped .panel is a direct child of #ui-root :: 7 panels, all mounted on #ui-root:
      quest-log, dialogue, bigmap, loot-window, bag-pane, esc-menu, trade-window

That row matters because of how this change was received. The official `gameplay_smoke` on this
branch in a Daytona sandbox came back 85/91 with the corpse-loot family red (`clicking a corpse opens
the loot window`, `loot window shows drops`, `loot lands in the bag or purse`, `second kill for the E
loot path`, `kills tracked`, `crate E answers with lore flavour`) — and `#loot-window` IS a `.panel`,
so "the lane owner's CSS broke looting" was the obvious story. It is the wrong one, and the evidence
against it is three independent pieces, in the order a reader should be able to check them:

1. **Mechanism.** All 7 panels are direct children of `#ui-root`, so their containing block is the
   same box under either declaration; there is no geometry for the change to have broken. Row above.
2. **The same run contradicts it.** Loot lands fine LATER in that very run — the chat tail at log
   line 79 reads `You receive loot: Outfitter's Boots … Soft Fur-Lined Shoes`, and the B35 full-bag
   reward row passes two lines later. The loot pipeline works; only the corpse-CLICK step dropped,
   which is the fleet's open `B38 corpse loot clicks silently dropped (~33-38 %)` row, not a window
   that moved.
3. **Ablation, not argument.** Two more cloud legs on the same scenario: this branch with ONLY
   `.panel` reverted to `absolute`, and an `origin/main` control — see the table below.

## Falsifiable

```
# free port, built==served asserted inside the probe
PORT=<free> node tools/panel_anchor_probe.cjs playtests/round3/ui-hud-map-polish/panel-anchor/css-after
    # SUMMARY ... PASS=11 FAIL=0 of 11
git show HEAD~1:src/ui/hud2.css | grep -n "position: absolute; top: 50%"   # the rule that was replaced
```
