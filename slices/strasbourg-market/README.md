# Strasbourg market - Place Broglie

Stage 41 opens the Place Broglie district preview at real-world metre scale.
The fixed WGS84 origin is 48.585088 N, 7.750421 E. World X is east, Y is north
and Z is elevation; the promenade runs at a 57-degree bearing. The 275 x 50 m
square, 24 m raised promenade, 1.435 m tram gauge, and reference landmark
ratios are authored architectural proxies informed by the local OSM extract.
They are not a cadastral survey. The city identifies the square as the Op?ra
forecourt and Christmas market, served by tram lines B, C and F.

- Official reference: https://www.strasbourg.eu/lieu/-/entity/id/686724/place-broglie
- OSM contributors: https://www.openstreetmap.org/way/15804731

The synthetic courtyard and `strasbourg-fix` are frozen regression fixtures.
The browser still range-fetches and decodes the original pack over HTTP 206.
The modeled Broglie scene uses the shared ENU specification, one static
indexed batch, two selected door leaf draws and an overview-only player marker.
The 23-region procedural atlas retains Stage 40 gutters and mip rules.

## Run

```sh
npm ci
npm run check:fixture
npm run build:web
node tools/scripts/serve-static.mjs
```

Open `/slices/strasbourg-market/` for full-bleed game mode. Add `?debug=1`
or `?view=debug` for diagnostics. `WASD`/arrows move, Shift sprints, Space
jumps, J/L or drag turn, C switches overview, R resets, G toggles a nearby
door, and E/F/Q trade at the three market chalets. The bottom-left minimap
uses the same north-up ENU footprints, and currency remains top-right.

## Offline OSM check

`node tools/scripts/check-real-extract.mjs` reads a local gitignored extract
in `data/osm/` (or `ERW_OSM_PBF`), clips to the Broglie WGS84 window and
writes a local ENU report. With no extract it uses the deterministic model.
The preview uses the authored landmark/market layout even when a local
extract is present. Live multi-tile PBF streaming is still gated.

## Gates

Final external art/LUT sign-off, em++ WASM simulation loop, player rig,
live NPC/traffic actors and live portal/audio runtime remain gated.
