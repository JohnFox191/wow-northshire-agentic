#!/usr/bin/env bash
# Before/after control for the Esc fader fix — same probe, same worktree, ONE source file swapped.
#
# Two rules this script exists to enforce, both learned the hard way on this very fix:
#
#  1. NO `git stash`. The first version of this control did `git stash push -- src/ui/settings.ts`
#     … `git stash pop`, and it failed twice in two ways. `git stash` is repository-global, not
#     per-worktree, so in a repo with this many lanes a pop can restore another lane's WIP (there
#     was a `fix-loot-quests-mine` stash sitting one slot below mine while this ran); and if the
#     stashed file is edited while the control runs, the pop refuses and the script keeps going —
#     it then built a PRE-FIX tree and labelled its output `after-fix`. A mislabelled artifact is
#     worse than no artifact, so this version copies the file aside and back, and never trusts a
#     restore it has not re-measured.
#  2. A label is only worth what its bundle proves. Each phase resolves the bundle it actually
#     built and passes it to the probe runner as `EXPECT=`; the probe runner refuses to measure
#     unless the port answers with exactly that bundle. The after phase additionally re-builds and
#     requires the SAME bundle as phase one, which is the check that would have caught the failure
#     above: equal bundle names means the restore really restored.
#
# Usage:  bash before_after_fader.sh            (from any checkout of this branch)
#         BASE_REV=<rev> bash before_after_fader.sh   # pre-fix revision, default: this branch's base
set -uo pipefail
R="${REPO:-$(git -C "$(dirname "$0")/../../.." rev-parse --show-toplevel)}"
cd "$R"
HERE="$(cd "$(dirname "$0")" && pwd)"
SCRATCH="${SCRATCH:-/tmp/opencode/esc_fader_control}"
BASE_REV="${BASE_REV:-dc1babf}"                      # the commit this fix was authored against
mkdir -p "$SCRATCH"
F=src/ui/settings.ts

# markers that distinguish the two source states, chosen from the code not from a comment
PRE_MARKER='!emitted && g && g.master >= 0'
FIX_MARKER='getLevels?.().master'

die() { echo "!! $* :: ABORTING before any labelled measurement" >&2; exit 7; }

build_bundle() { npm run build >"$1" 2>&1 || die "npm run build failed (see $1)"
  ls dist/assets | grep -o 'index-[A-Za-z0-9_-]*\.js' | head -1; }

# ---- phase 0: the tree as it stands (must be the FIXED source) -------------------------------
cp "$F" "$SCRATCH/settings_fixed.ts" || die "cannot save $F"
grep -q "$FIX_MARKER" "$SCRATCH/settings_fixed.ts" || die "$F has no $FIX_MARKER — this is not the fixed tree"
FIXED_BUNDLE=$(build_bundle "$SCRATCH/build_fixed.log") || exit 7
echo "PHASE fixed   source=$(md5sum $SCRATCH/settings_fixed.ts | cut -c1-12) bundle=$FIXED_BUNDLE"

# ---- phase 1: the pre-fix source, taken from a REVISION, not from a stash ---------------------
git show "$BASE_REV:$F" > "$SCRATCH/settings_prefix.ts" || die "git show $BASE_REV:$F failed"
grep -q "$PRE_MARKER" "$SCRATCH/settings_prefix.ts" || die "$BASE_REV:$F is not the pre-fix source"
grep -q "$FIX_MARKER" "$SCRATCH/settings_prefix.ts" && die "$BASE_REV:$F already contains the fix"
cp "$SCRATCH/settings_prefix.ts" "$F"
PRE_BUNDLE=$(build_bundle "$SCRATCH/build_prefix.log") || { cp "$SCRATCH/settings_fixed.ts" "$F"; exit 7; }
[ "$PRE_BUNDLE" != "$FIXED_BUNDLE" ] || { cp "$SCRATCH/settings_fixed.ts" "$F"; die "pre-fix build equals the fixed build"; }
echo "PHASE pre-fix source=$BASE_REV:$F bundle=$PRE_BUNDLE"

# Run the before measurement FIRST, so a crash later cannot leave the fixed tree unlabelled.
bash "$HERE/run_two_surface.sh" before-fix "EXPECT=$PRE_BUNDLE" || BEFORE_RC=$?
echo "before-fix probe rc=${BEFORE_RC:-0} (FAIL is the expected outcome here)"

# ---- phase 2: put it back, and PROVE it is back -----------------------------------------------
cp "$SCRATCH/settings_fixed.ts" "$F" || die "cannot restore $F"
cmp -s "$F" "$SCRATCH/settings_fixed.ts" || die "restored $F differs from what was saved"
RESTORED_BUNDLE=$(build_bundle "$SCRATCH/build_restored.log") || exit 7
[ "$RESTORED_BUNDLE" = "$FIXED_BUNDLE" ] || die "restore produced $RESTORED_BUNDLE, expected $FIXED_BUNDLE"
echo "PHASE restored bundle=$RESTORED_BUNDLE (equals the fixed build — restore proven)"

bash "$HERE/run_two_surface.sh" after-fix "EXPECT=$FIXED_BUNDLE"
echo "after-fix rc=$? (PASS is the expected outcome here)"
echo "artifacts: $HERE/before-fix/  $HERE/after-fix/"
