# apps/web

Vanilla TypeScript and CSS browser shell. Stage 41 renders the Place Broglie
preview in `slices/strasbourg-market` using the existing WebGPU building pass.
The browser still fetches and decodes `strasbourg-fix` over HTTP 206 as a
regression contract. The real-scale scene is an authored model in the fixed
north-up ENU metre frame, shared by renderer, minimap and collision.

## Ownership and controls

- Input forwarding and the input-driven movement preview share the renderer's
  camera clearance. The Broglie collision grid is built once and rebuilt only
  on a successful door toggle. Normal movement reuses the state and grid
  result buffers. Idle requestAnimationFrame shuts down after settling.
- HUD has exactly two widgets: minimap and currency. The north-up minimap
  mounts static footprint polygons once and updates only the player dot.
- The demo wallet uses integer EUR minor units and the closed save-delta
  reason enum. G toggles two proximity/swing-checked doors. E/F/Q operate
  the three trade chalets. Shift sprint, Space jump, C overview, R reset.
- `?debug=1` or `?view=debug` exposes the existing nine status rows. The dry
  Broglie scene uses the existing building pass, not a new GPU pipeline.

## Build and verify

```sh
npm ci
npm run validate
npm run typecheck
npm test
npm run check:fixture
npm run build:web
node packages/asset-lint/src/run.lint.mjs
```

Node 24+, strict TypeScript and esbuild. Build output goes to gitignored
`dist/apps-web/main.js`. The shell retains the two-widget HUD, no framework
in the render loop, and no approved live C++ simulation, PBF streaming,
player rig, actor schedules/traffic, portal/audio or final external art yet.
