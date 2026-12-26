# frtile spec — quantized tile (.frtile)

Streamed world geometry unit. Authored by `packages/worldgen`, consumed by
`packages/renderer-webgpu` and `packages/engine-core` collision.

## Quantized vertex layout

| Attribute  | Format | Decode                                        |
|------------|--------|-----------------------------------------------|
| `pos`      | i16x3  | `world = pos * scale + bias + rebaseOriginEcef` |
| `uv`       | u16x2  | normalized against registered `atlasId`        |
| `color_ao` | u8x4   | RGB albedo tint, **A = baked AO** (no runtime AO maps) |
| `mat_flags`| u8     | bit 0–2 material class, 3 wetness-affected, 4 snow-affected, 5 collision, 6 portal-facing, 7 reserved |

## Floating-origin rebasing

- `rebaseOriginEcef` is subtracted at pack time so positions stay in i16
  range; the renderer re-adds the camera-relative origin every frame.
- `originEpoch` increments on every global rebase; mixed-epoch tiles trigger
  a re-pack, never a runtime fixup.
- `tileCoord` (x, y, lod) is the streaming key; `extentMeters` bounds AABB.

## Hooks (all optional)

- **road** — links tile geometry to the traffic network (`networkId`,
  lane mask, splines).
- **water** — surface `levelMeters`, `flow` class (`still|river|canal`),
  optional 2D `flowDir`.
- **weather** — `snowAccum` [0..1] initial accumulation, `wetnessMask` chunk
  reference (PBR wetness), `wind` for particle systems.

## Owners

- Written by `packages/worldgen`; rendered by `packages/renderer-webgpu`
  (`water.surface.wgsl`, `weather.particle.wgsl` read the hooks).
- Style budgets enforced per tile via `schemas/style-lock.schema.json`.
