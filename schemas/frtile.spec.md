# frtile spec — quantized tile (.frtile)

Streamed world geometry unit. Authored by `packages/worldgen`, consumed by
`packages/renderer-webgpu` and `packages/engine-core` collision.

**Sign-off (audit pass):** `mat_flags` bit meanings and the floating-origin
rebasing math below are normative.

## Quantized vertex layout

| Attribute  | Format | Decode                                            |
|------------|--------|---------------------------------------------------|
| `pos`      | i16x3  | `world = pos * scale + bias + rebaseOriginEcef`   |
| `uv`       | u16x2  | `uv_f32 = uv / 65535.0`, mapped inside the registered `atlasId` |
| `color_ao` | u8x4   | RGB albedo tint (linear), **A = baked AO** (`a/255.0`) |
| `mat_flags`| u8     | bitfield, see below                               |

## mat_flags bitfield (normative)

| Bit | Mask  | Meaning                                                            |
|-----|-------|--------------------------------------------------------------------|
| 0–2 | 0x07  | material class: 0 generic, 1 masonry, 2 timber, 3 roof, 4 glass, 5 metal, 6 foliage, 7 reserved |
| 3   | 0x08  | wetness-affected (rain darkens/puddles this surface)               |
| 4   | 0x10  | snow-affected (accumulates snow per style-lock)                    |
| 5   | 0x20  | collision (included in C++ collision mesh)                         |
| 6   | 0x40  | portal-facing (touches a `.frint` portal plane; render last)       |
| 7   | 0x80  | reserved, must be 0 — lint fails if set                            |

Undefined class codes (none today) and bit 7 set are hard lint failures.

## Floating-origin rebasing (normative)

Pack time:

```
store_i16 = round((world_pos - rebaseOriginEcef - bias) / scale)
```

Render time (per frame, camera-relative):

```
render_pos = store_i16 * scale + bias + (rebaseOriginEcef - cameraOrigin)
```

- `scale > 0` and `bias` are per-tile constants stored in the schema;
  `rebaseOriginEcef` is the tile-group origin subtracted so all stored
  positions fit comfortably in i16 (±32 km at 1 m precision — real budgets
  are per-LOD, not per-tile-extent).
- The renderer never stores absolute world positions in JS; only the C++
  sim owns the origin. `originEpoch` increments on every global rebase;
  tiles from mixed epochs trigger a re-pack, never a runtime fixup.
- `tileCoord` (x, y, lod) is the streaming key; `extentMeters` bounds the AABB.
- `save-delta` player positions are stored in the *current* epoch's local
  frame and re-based on load if the epoch advanced.

## Hooks (all optional)

- **road** — links tile geometry to the traffic network: `networkId`
  (required), `laneMask` bitmask of usable lanes, `splineRefs` chunk ids.
- **water** — surface `levelMeters` (required), `flow` class
  (`still|river|canal`), optional 2D `flowDir` (normalized at pack time;
  lint fails zero vectors paired with `flow != still`).
- **weather** — `snowAccum` [0..1] initial accumulation, `wetnessMask`
  chunk reference (PBR wetness), `wind` for particle systems. Values are
  initial seeds; runtime state comes from the style-lock, never per-asset.

## Owners

- Written by `packages/worldgen`; rendered by `packages/renderer-webgpu`
  (`water.surface.wgsl`, `weather.particle.wgsl` read the hooks).
- Style budgets enforced per tile via `schemas/style-lock.schema.json`
  (instance: `assets/style-lock.json`).
