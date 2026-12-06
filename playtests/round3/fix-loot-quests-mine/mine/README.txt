Echo Ridge Mine — round-3 walkability + lantern-light evidence (lane fix-loot-quests-mine, worker mine-walk-r3)

FINAL ARTIFACT UNDER TEST
  branch mine-walk-r3, commits 9f07eb7 (walkability + lanterns) 7ad9b5b (warm rock)
  9a08cdd (3.3 m crown) c027c07 (sealed bay joints)   base origin/main = 9c9f845
  served bundle assets/index-DkZdy1js.js, page reports window.__northshire.build = c027c07
  BEFORE artifact: pre-fix build off f181f65, bundle assets/index-66RvGKhS.js, build f181f65
  (the walk tools ABORT unless the served HTML names dist/index.html's bundle, that bundle's
  sha256 equals dist's bytes, and the page's own build string equals the expected sha)

THE WALK (real keyboard events, no state pokes; walk_before.json / walk_after.json .walk)
  BEFORE  reachedChamber false, end (5.741, 0.944, -101.948), interior kinds seen [0,2],
          one 145.0 s stall episode at (5.74,-101.69) (isWalkable true, position frozen),
          maxYJump 1.44 m at the mouth (heightAt 2.535 = MOUTH_FLOOR over a 0.7 m apron)
  AFTER   reachedChamber true in 21.2 s of walking (9.6 s on the same build at lower host load),
          end (8.242, -3.965, -120.498), interior kinds seen [0,2,1],
          totalStalledSeconds 0, maxYJump 0.66 m, console errors []
  STATIC walk mouth->chamber (tools/r3mine_probe.cjs bakes the real World nav grid and calls the
  real World.heightAt): maxYJump 14.835 -> 0.696, blocked steps 17.25 m in -> none,
  mouth threshold step 1.376 -> 0.233 m, doorway step 0.106 -> 0.232 m (the corridor now stops
  descending AT the doorway), interior cells whose own 2 m patch jumped > 1.5 m: 19 -> 0,
  lateral launch heights out of the drift (heightAt answering the ridge over your head) up to
  24.86 m -> none inside the nav footprint.

CAUSE VERDICTS (numbers in probe_before.json / probe_after.json)
  1 nav chain break ........ REFUTED. An unbroken 4-connected walkable chain mouth (8,-96) ->
    chamber (8,-124) already existed. The real nav defect is the 2 m cell vs 2.1 m ribbon
    mismatch (19 interior launch cells) and a 1-2 cell wide drift whose dead centre (8,-108)
    was not walkable.
  2 descent/doorway ........ DEAD CODE + A FALSE COMMENT. tunFloorAtS/DESCENT_S had no callers;
    the analytic step at the real doorway (s=24.96 of TUN_LEN 25.35) was 0.106 m, not the
    "3 m hang / 38.8 m path" the comment claimed. The genuine visual defect: one flat slab per
    polyline segment, up to 0.76 m off the ramp actually walked. Now bay-quantised so the
    analytic floor IS the visible slab.
  3 mouth threshold ........ REAL. The polyline's round start cap hung 2.1 m of MOUTH_FLOOR out
    over the yard apron: 1.376 m step at z=-94.25, 2 m before the door. Now 0.233 m.
  4 lateral launch ......... REAL and primary. Cave floor ended 2.1 m off the centreline while the
    corridor was 4.4 m wide; beyond it heightAt answered the ridge (4.6 m at s=3, 24.9 m at
    s=22). Shell widened to 5.8 m with floor overhang + a shadow floor keyed to the nav lattice.

ABBEE FRAME COST OF THE 4 LANTERNS (12 s windows in ONE page, canonical Abbey frame; host load
average 152 / 126 / 115 on 24 cores during these runs, so fps is noise-limited)
  before build (0 mine lights): ON 5.83 / OFF 6.83 / ON-again 5.90, calls 368, tris 121,042
  after  build (4 mine lights): ON 5.82 / OFF 4.91 / ON-again 4.49, calls 368, tris 122,792
  run at 9a08cdd .............. ON 4.75 / OFF 5.24 / ON-again 6.24, calls 368
  Read: the lanterns are worth about 0.5 fps (OFF 5.24 -> ON 4.75 in the pair that resolves);
  the Abbey is ~1 fps slower overall after the fix for reasons the lights do not explain (more
  triangles in the merged drift shell, and this host was at load 1xx). Draw calls are identical,
  368 before and after; that is the only deterministic number here.

VISUAL FOLD-INS AND FIXES MEASURED HERE
  warm rock (atmosphere lane): same camera, colour forced back to the shipped plain white —
    full frame mean 37.9 -> 46.9, wall band mean 42.8 -> 52.5 (+23%). fold_albedo_pair.jpg
  sealed bay joints: the drift wall carried a pale blue band. It was not a surface — hiding each
    of the scene's 177 materials in a fixed framing, hiding the river group (after_07/08) and
    hiding every Line/Points/Sprite left it unchanged. It is the sky seen through the slit where
    two bay boxes hinge apart on the outer side of a bend. Overlapping the bays closes it:
    50x300 rect over the joint mean 0.2537 -> 0.1947, max 0.8745 -> 0.7020. after_11_*.jpg
  3.3 m crown: PlayerAvatar forces camDist 3.9 in a kind-2 interior and puts the eye at about
    feet + 3.24 m, so with the shipped 2.65 m ceiling the follow camera rode above the roof for
    the whole drift (f0030/f0034 of the before recording = a screenful of rock).

OPEN, NOT OWNED BY THIS LANE
  The follow camera still buries the geometry for ~2 s while crossing the threshold (it is 3.9 m
  behind the hero, outside the mouth): after_03 of the 9a08cdd run shows it. Needs camera
  collision / an interior eye offset in src/entities/PlayerAvatar.ts.

RERUN THESE
  cd <worktree> && npx tsc --noEmit && npm run build
  node tools/r3mine_probe.cjs --json /tmp/probe.json                     # static, no browser
  npx vite preview --host 127.0.0.1 --port 4318 --strictPort &
  node tools/r3mine_walk.cjs --url http://127.0.0.1:4318/ --dist dist --sha $(git rev-parse --short HEAD) \
    --out /tmp/walk.json --dir /tmp --tag check --video --abbey           # must print "all assertions PASS"
  node tools/r3mine_albedo.cjs --url http://127.0.0.1:4318/ --dir /tmp   # 4 gain materials live
  node tools/r3mine_matfind.cjs --url http://127.0.0.1:4318/ --x 6.6 --z -105.5 --fx 8.4 --fz -113 \
    --rect 100,215,50,300 --out /tmp/matfind                              # names a stray surface
