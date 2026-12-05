# QA fleet interim — artifact namespace

Everything the `qa-fleet-interim` lane produced, kept under one prefix so it cannot collide with
another lane at merge time (the Director's pre-flight found 16 add/add overlaps on `playtests/`
paths; they are now under this directory).

* `../round2/` — this lane's Round-2 gate artifacts: `contact_sheet.jpg`, `analysis/`, and
  `fleet/<wave>/<row>/telemetry.json` plus the stills each row produced.
* `inherited_director_b2fix/`, `inherited_round1/` — files that arrived on this branch from earlier
  lane work and are **the Director's artifacts, not this lane's evidence**. They are kept here rather
  than deleted so nothing is silently destroyed, but main's copies at the original paths are canonical.

Two captions inside these artifacts were corrected after looking at the images themselves:
the B2/B8 stills (poses that did not contain their subject) and the B35 still, which is the demo
end card and never was a bag-HUD screenshot.
