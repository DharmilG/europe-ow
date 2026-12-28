# packages/renderer-webgpu

WebGPU renderer — GPU-side only. No DOM access beyond the canvas, no
simulation state.

## Ownership

- WGSL passes, named `<effect>.<stage>.wgsl` (e.g. `water.surface.wgsl`,
  `weather.particle.wgsl`) — rules.md §3.
- Water & weather rendering driven **only** by style-lock stateParams.
- VAT crowd rendering (data from engine-core).
- HLOD assembly and frustum/portal clipping for interiors.

## Inputs / outputs

| Input                          | Source                  |
|--------------------------------|-------------------------|
| Decoded `.frtile` buffers      | `packages/engine-core`  |
| Portal/sector visibility sets  | `packages/engine-core`  |
| Style-lock uniform block       | `assets/style-lock.json` |
| VAT crowd buffers              | `packages/engine-core`  |

| Output                         | Consumer                |
|--------------------------------|-------------------------|
| Command encoders to the swapchain | WebGPU device (owned here) |

## Non-goals

- No game logic, no save state, no DOM/UI.
- No per-asset weather/water overrides — stateParams is the single source.
- No runtime AO generation (AO arrives baked in `color_ao.a`).

## Verification

```
node tools/scripts/validate-schemas.mjs        # tile/hook schemas
npm run lint:wgsl                              # once tooling lands
```

*(Scaffolding pass — sources land in a later step.)*
