# packages/worldgen

GIS/OSM → parametric kits, texture atlases, and the `.frpak` packager.

## Ownership

- OSM/GIS parsing and filtering into kit instances.
- Parametric kit recipes (`assets/kits/*.recipe.json`): timber, roofs,
  stalls, cars.
- Atlas packing into `assets/textures/` (respecting style-lock texel
  density & palette).
- Packager: emits `.frpak` archives + `<pack>.frpak.meta.json` sidecars,
  `.frtile` tiles (quantization, rebasing origin), `.frint` graphs.

## Inputs / outputs

| Input                    | Source                  |
|--------------------------|-------------------------|
| Raw OSM/GIS extracts     | `data/` (gitignored; see `data/README.md`) |
| Style-lock budgets       | `assets/style-lock.json` |

| Output                   | Consumer                |
|--------------------------|-------------------------|
| `.frpak` + sidecars      | `packs/` → engine-core streaming |
| `.frtile` tiles          | engine-core / renderer-webgpu |
| `.frint` interiors       | engine-core sim         |
| Kit recipes & atlases    | `assets/` (committed)   |

## Non-goals

- No network fetches at build time without a documented script in
  `tools/scripts/` (offline-capable repo).
- No runtime world editing; worldgen is build-time only.
- Never commits anything under `data/` or `packs/`.

## Step 5 (Option B) fixture pipeline

- `tile.fixture.mjs` — inline GeoJSON buildings fixture (no real `.pbf`
  parsing yet). `tools/scripts/check-fixture-pack.mjs` also mirrors it to
  `data/strasbourg-fixture.geojson` (gitignored) for inspection.
- `tile.parse.mjs` — GeoJSON FeatureCollection → validated building
  footprints (ids, levels, bbox, centroid origin).
- `tile.pbf.mjs` — real OSM PBF reader (Blob framing raw+zlib,
  OSMHeader bbox, PrimitiveBlock/DenseNodes/Way, string tables):
  building ways → the same footprint shape as the GeoJSON parser.
  Streaming per-PrimitiveBlock node retention; structural corruption
  throws with offsets, per-object issues (missing nodes, open rings,
  out-of-bounds) are counted in stats. `tile.pbf.fixture.mjs` encodes a
  tiny synthetic PBF for tests — no raw dumps are committed.
- `tile.quantize.mjs` — lon/lat → local meters → quantized `.frtile`
  manifest (i16x3 pos at 0.25 m/unit, u16x2 uv, u8x4 color_ao, u8
  mat_flags, ECEF floating origin, triangulated indices).
- `pack.package.mjs` — `.frpak` binary + sidecar packager and header
  round-trip reader, per `schemas/frpak.spec.md` (codec `none` for now;
  see the Step 5 addendum there for the xxh64 sentinel rule).
- `tile.pipeline.mjs` — glue: GeoJSON fixture **or** PBF bytes
  (`{ pbfBytes, bbox }` options) → manifest → pack, in memory
  (`buildStrasbourgFixturePack`) or written under gitignored `packs/`
  (`writeStrasbourgFixturePack`). PBF packs carry the raw extract chunk
  (`strasbourg:buildings-pbf`); codec stays `none` until Zstd+xxh64.
- `pack.read.mjs` (+ `.d.mts`) — read-only sidecar loader
  (`parsePackManifest`): validates header/chunk/index invariants and
  returns a summary consumed by `apps/web`'s pack debug readout.
- `interior.fixture.mjs` — minimal Strasbourg portal-sector fixture
  (`frint` shape: 2 sectors, 1 portal, prefetch + audio zone), validated
  against `schemas/frint.schema.json` in tests and `check:fixture`.

## Verification

```
npm run validate        # schemas (sidecars/tiles validated by tests + check:fixture)
npm test                # parser / quantize / packager / pipeline unit tests
npm run check:fixture   # emits packs/strasbourg-fixture/* and validates on disk
```

*(Real OSM extracts and Zstd compression land in later steps.)*
