
## Lane health (load-stamped per the OPS broadcast)

`node tools/gameplay_smoke.cjs http://127.0.0.1:4561/` on this branch: **87/87 ADMISSIBLE · 1 UNMEASURABLE · 0 console errors**.
The served artifact was asserted first (`curl :4561` returned `assets/index-iEMMbj4T.js` = the name in `dist/assets`).
UNMEASURABLE is the fps row only: this host runs load 130-170 with many lanes, so 9-10 fps is a HOST measurement,
not a verdict — fps adjudication belongs in a Daytona sandbox.
