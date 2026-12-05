# B34 — grey mottled "rectangle" in the sky

**Build provenance: branch build of `perf-render`** (before = `0154a13` with the Sky fix stashed,
after = this commit). Same pose (east/riverside, pitched up ~30° so the sky shows), same build
except the one Sky.ts diff, so the pair is clean.

## Root cause
The overcast is ONE `InstancedMesh` of 20 near-flat, heavily stretched cloud cards (up to 60×16 m)
tilted ~7° from horizontal and yawed, drawn `fog:false, depthWrite:false, opacity 0.55`. Each card
uses a 128² alpha texture built with `blobWrap`, which **tiles its blobs across the texture borders**.
So the puff filled the quad right out to its rectangular edge — there was no transparent margin.
Viewed from below against the sky, a stretched card therefore foreshortened into a **mottled grey
ROUGHLY-RECTANGLE** with a hard flat boundary (the card's edge), not a soft cloud. That is exactly
the "broken geometry / mis-sampled far-plane sprite" read, present regardless of time of day.

## Fix (zero new draws)
After drawing the blobs, multiply the cloud alpha by a radial `destination-in` vignette
(opaque centre → fully transparent at radius 64 = the quad border). Every card now fades to zero
alpha at its own border, so a rectangular silhouette is geometrically impossible at any
orientation or stretch; each card composites as a soft oval billow. Same InstancedMesh, same
material, same 20 transforms — no new draw calls, no new program.

## Evidence
- `cloud_edge_before_after.png` — upper-left sky, colour/contrast stretched so the near-white
  overcast is legible. LEFT (before): a cloud with a flat rectangular left edge and boxy outline.
  RIGHT (after): a soft rounded billow with no straight edge. This is the fix in one image.
- `before_upperleft_raw.png` / `after_upperleft_raw.png` — the same crop un-stretched.
- `sky_full_before_top_after_bottom.png` — full 1280×720 frames for context.
