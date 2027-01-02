# assets/textures — atlases, trim sheets, weather masks

## Contract (Step 2)

| File pattern          | Meaning                                  |
|-----------------------|------------------------------------------|
| `<lutId>.lut.json`    | Palette/LUT definition referenced by `assets/style-lock.json` |
| `<atlasId>.atlas.json`| Atlas manifest; the final `<atlasId>.png` sits next to it |
| `<name>.mask.png`     | Weather/wetness mask (future)            |

Rules:

- `id` inside each JSON must equal the filename stem.
- `status: "placeholder"` files are stubs — never shipped. Flip to
  `"final"` only when the real palette/atlas lands in the same commit.
- Every `lutId` in `style-lock.json` (`palette.lutIds`,
  `stateParams.water.lutId`) must have a `<lutId>.lut.json` here;
  `packages/asset-lint` fails otherwise (`findMissingLuts`).
- Final LUT `colors` are `"#rrggbb"` strings, length ≤
  `palette.maxColorsPerAtlas` (atlas palettes) — lint enforces when final.
- Atlases must respect `atlasRules.maxAtlasSize` and texel density bounds.

## Current starter entries (Step 3)

Placeholder `status`, but with real fields asset-lint validates
(`checkLutEntry` / `checkAtlasEntry` in `packages/asset-lint`):

- `retro-base.lut.json` — 8-color starter palette (style-lock `palette.lutIds[0]`).
- `water-retro.lut.json` — 4-color starter water palette (`stateParams.water.lutId`).
- `retro-base.atlas.json` — starter manifest with 2 regions (real art lands later).

## Verification

```
npm run validate   # schemas + style-lock instance
npm test           # asset-lint placeholder checks run here too
node packages/asset-lint/src/run.lint.mjs
```

## Stage 40 texture safety contract

All sampled textures register an atlas manifest and matching RGBA PNG. Each
region reserves an isolated, aligned 64?64 cell, with at least one empty
cell separating adjacent regions. `gutterTexels: 2`, `minFeatureTexels: 2`
and `maxMipLevel: 6` are required. Art uses aligned 2?2 source blocks and
extrudes the inner edge into both gutter texels. The linter checks every
manifest and PNG, including the actual pixel data. Runtime generates seven
box-filtered mip levels, clamps each explicit LOD to its safe texel centers
and blends continuously between levels. Use world-anchored coordinates for
water. Geometry layers use physical separation, with zero pipeline depth
bias and strict depth testing. No unregistered sampled image path is allowed.
