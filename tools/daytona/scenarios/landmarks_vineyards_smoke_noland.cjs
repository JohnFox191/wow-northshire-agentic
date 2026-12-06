// landmarks_vineyards_smoke_noland.cjs — the SAME smoke run as
// landmarks_vineyards_smoke.cjs with the landmark packs ablated out (?noland=1), so a smoke
// failure can be ATTRIBUTED instead of asserted: if the identical rows fail with the packs
// gone, this lane's props are not what broke them.
//
// Why a file instead of --scenario-env SMOKE_EXTRA_QUERY=noland=1: run_playtest.py PARSES
// --scenario-env (line 577) but never reads a.scenario_env anywhere, so the flag is dead and
// my l3-vineyards-6 "ablation" ran the plain URL (its 3b_smoke.json url proves it: no
// noland=1). That is a harness bug worth its own ticket; meanwhile the ablation is hard-coded.
process.env.SMOKE_EXTRA_QUERY = 'noland=1';
require('./landmarks_vineyards_smoke.cjs');
