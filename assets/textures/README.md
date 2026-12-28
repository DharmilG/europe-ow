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

## Current placeholders

- `retro-base.lut.json` — base palette (style-lock `palette.lutIds[0]`).
- `water-retro.lut.json` — water palette (`stateParams.water.lutId`).
- `retro-base.atlas.json` — first atlas manifest (regions land later).

## Verification

```
npm run validate   # schemas + style-lock instance
npm test           # asset-lint placeholder checks run here too
node packages/asset-lint/src/run.lint.mjs
```
