# europe-retro-world

Open-source, offline-capable retro-3D browser game engine. European urban
environments rendered with a WebGPU shell on top of a C++ (Emscripten/WASM)
simulation core.

## Architecture

- **C++ / WASM core** — simulation, portals, schedules, streaming, OPFS
  (`packages/engine-core`)
- **WebGPU renderer** — WGSL passes, water, weather, VAT crowds, HLOD
  (`packages/renderer-webgpu`)
- **Worldgen** — GIS/OSM → parametric kits, atlases, packager
  (`packages/worldgen`)
- **Asset lint** — CI budget & style-lock checks (`packages/asset-lint`)
- **Browser shell** — vanilla TS + CSS, no React in the render loop
  (`apps/web`)

## Layout

```
apps/web/                 Browser shell (vanilla TS + CSS)
packages/engine-core/     C++ / Emscripten sim, portals, schedules, OPFS
packages/renderer-webgpu/ WGSL passes, water, weather, VAT crowds, HLOD
packages/worldgen/        GIS/OSM -> parametric kits, atlases, packager
packages/asset-lint/      CI budget & style-lock checks
slices/                   Content slices (one folder per city scene)
assets/{kits,textures,audio}/
schemas/                  Binary & JSON schemas (.frpak, .frtile, .frint, saves)
tools/{ci,scripts}/       CI pipelines and dev scripts
data/                     Gitignored raw GIS & local packs
```

## Rules

See [AGENTS.md](AGENTS.md) and [.opencode/rules.md](.opencode/rules.md).
Schema ownership and file-suffix conventions:
[schemas/naming-and-layout.spec.md](schemas/naming-and-layout.spec.md).

## Validate schemas

```
node tools/scripts/validate-schemas.mjs
```
