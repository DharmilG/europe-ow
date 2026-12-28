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
