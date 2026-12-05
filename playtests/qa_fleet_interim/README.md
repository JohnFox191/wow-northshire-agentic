# QA fleet interim — artifact namespace

Everything this lane produced lives under `playtests/round2/` (and, before that, a couple of
diagnostic wave directories). Nothing else in `playtests/` belongs to this lane.

## What this lane does NOT ship

`playtests/director_b2fix/*` and `playtests/round1/*` arrived on this branch through earlier lane
history. They are the Director's artifacts. They were first moved here as `inherited_*` copies, which
was the **wrong** fix: checked against `origin/main`, all 33 of them are **byte-identical** to main's
copies and none is unique to this branch, so keeping them would have added ~17 MB of duplicate
binaries to the merge for no reason. They are therefore **deleted from this branch** and main's copies
at the original paths are canonical.

Re-checking the Director's pre-flight number the honest way: the overlap he reported was 16 paths, and
the count of `playtests/` paths changed on this branch is 482 — neither figure is the merge-relevant
one. The merge-relevant question is which changed paths exist on **both** sides with different bytes.
After this deletion that number is **0**.

## Two captions inside these artifacts were corrected after opening the images

* the B2/B8 stills — poses that did not contain their subject, replaced by geometry-derived poses;
* the B35 still — it is the demo **end card**, never a bag-HUD screenshot. The B35 verdict rests on
  state and DOM reads, and the sheet caption now says so.
