# data/ — local working data (gitignored)

This README is the only committed file in `data/`. It exists so the folder
survives a fresh clone; everything else here is ignored by `.gitignore`.

## What belongs here

| Path pattern        | Produced by        | Consumed by              |
|---------------------|--------------------|--------------------------|
| `data/gis/**`       | you (OSM/GIS export tools) | `packages/worldgen` |
| `data/osm/*.pbf`    | you (Geofabrik extracts)   | `packages/worldgen` |
| `data/cache/**`     | `packages/worldgen` (intermediate) | itself |
| `data/packs/**`     | `packages/worldgen` packager | `packages/engine-core` streaming |

`packs/` at the repo root is also gitignored and may be used as an
alternative pack output root — pick one location per machine and stay
consistent.

## Rules

- **Never commit** anything in `data/` except this README.
- Raw OSM/GIS extracts are licensed data (ODbL etc.); keeping them out of
  git is both a size and a licensing decision.
- Worldgen must read *only* from `data/` — no network fetches at build time
  without a documented script in `tools/scripts/`.

## Getting started

1. Download a `.pbf` extract (e.g. Strasbourg from Geofabrik) into
   `data/osm/`.
2. Run the worldgen packager (lands in a later step) to emit packs and
   tiles. Nothing in this folder is required for engine/renderer builds.

## Real-extract smoke check (Step 5, Option B/pbf)

`node tools/scripts/check-real-extract.mjs` parses a local extract with
`packages/worldgen/src/tile.pbf.mjs` (bbox = Strasbourg centre). No
extract present → prints download instructions and exits 0 (skip).
With one present it writes `data/osm/real-extract-report.json`.

Download (gitignored, never commit):
`curl -L -o data/osm/strasbourg.osm.pbf https://download.bbbike.org/osm/bbbike/Strassburg/Strassburg.osm.pbf`
(BBBike city extract, ~41 MB; a Geofabrik Alsace extract also works via
`ERW_OSM_PBF` or the `alsace-latest.osm.pbf` filename.)

Quirks recorded from the 2026-12-28 run against that BBBike file
(40,986,317 bytes, 465 blobs):

- **Cross-block node references are the norm.** Writers emit all nodes
  before ways; per-block node retention yielded 0 buildings vs 309k
  missing-node skips. Retention now persists across blocks, pruned to
  bbox+0.02° margin (1,250,147 of 3,179,378 nodes retained).
- **Header bbox is sint64 nanodegrees — confirmed**
  (7.55…8.038 / 48.434…48.724 for this extract).
- **`building:levels` values like `"0"` occur** (way 15384280 aborted a
  strict parser) — reader now applies a first-numeric-token, clamp ≥ 1
  policy instead of throwing.
- **Result:** 64,860 buildings in bbox, 509,150 ways total parsed in
  ~5 s; every resolved building way was a closed ring (0 open-ring
  skips). `skippedMissingNode` is high (199k) mainly because ways
  *outside* the retention bbox lose their nodes to pruning — read it as
  "outside retention", not corruption, whenever a bbox is set.
- **Relations: 0 in this BBBike extract** (custom extracts may drop
  them). Geofabrik extracts do carry relations, including multipolygon
  buildings the reader counts (`stats.relations`) but does not yet
  resolve — that path is still untested against real data.
- Node tags are parsed but discarded for retention; ways are the only
  geometry source so far.
