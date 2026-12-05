# forma-vineyards — placement probe (host, no browser)

`placement_probe.ts` re-imports the REAL world math (`groundHeight`, `nearestRoadInfo`,
`riverDist`/`riverHalf`, `ROADS`, `LANDMARKS` from `src/world/Terrain.ts` +
`src/data/layout.ts`) through `probe_entry.ts`, then measures the ten shipped rows of
`src/world/landmarks/Vineyards.ts`: a 3x3 ground grid over each ROTATED footprint
(sink/bury against `y:'ground'`), the distance to the nearest procedural trellis row line,
to the solved barn rect, to the metalled road edge, to the existing Forma camp packs and
to the mob spawn centres. The second block derives each row's `rotY` from the closest
point of the vineyard lane polyline, per the front convention recorded in the file header.

Run it (CPU only, no browser — this host was at load 147 when it ran):

    npx esbuild playtests/round3/world-landmarks-forma/vineyards/placement_probe.ts \
      --bundle --platform=node --format=cjs --outfile=/tmp/probe.cjs && node /tmp/probe.cjs

The barn-site solver in `src/world/Vineyard.ts` is re-implemented line for line in the
earlier survey (`BARN = x 76.25..91.75 z 20.75..31.25` for the solved site at (84,26));
the barn is NOT a constant, so the clearances quoted in the table are relative to that
solved rect.
