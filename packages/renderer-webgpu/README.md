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

## Step 5 (Option A) status

- `render.device.mjs` (+ `.d.mts`): runtime adapter/device probe with a
  bounded timeout and single-source fallback wording. Injectable `gpu`
  parameter so `node --test` exercises every branch with fakes.
- `render.passes.mjs` (+ `.d.mts`): pass-descriptor registry mirroring
  `render.capability.ts`; `world.surface.wgsl` is the first real shader
  (clear-color full-screen triangle, no scene geometry).
- `render.clear-pass.ts`: pipeline creation + single-shot draw, imported
  by `apps/web` behind the probe. No render loop anywhere yet.
- `@webgpu/types` (root devDependency) provides GPU globals for TS;
  wildcard `*.wgsl` text imports are declared in `render.wgsl.d.ts` and
  bundled by esbuild's text loader.

## Verification

```
npm run validate        # tile/hook schemas (+ ajv)
npm run typecheck       # strict tsc incl. WGSL/GPU types
npm test                # probe + pass-registry + shader-source tests
npm run check:fixture   # cross-package probe/fallback/passes assertions
```

*(Real scene passes land in later steps.)*
