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
schemas/                  .schema.json + .spec.md pairs
tools/{ci,scripts}/       CI pipelines and dev scripts
data/                     Gitignored raw GIS & local packs (README committed)
```

## Sign-off decisions (audit pass — binding)

1. **frpak**: `frpak.schema.json` validates `<pack>.frpak.meta.json`
   sidecars; the binary header/chunk-table layout lives in
   `schemas/frpak.spec.md`.
2. **Money**: integer minor units + ISO 4217 code, default `EUR`; closed
   transaction `reason` enum in save-delta.
3. **HUD**: minimap + currency only, both toggleable in settings
   (`hudToggles` is `additionalProperties: false`).
4. **frtile**: `mat_flags` bitmasks 0–7 and floating-origin rebasing math in
   `schemas/frtile.spec.md` are normative.
5. **data/**: gitignored folder kept alive by a committed `data/README.md`
   (no `.gitkeep`).
6. **Style-lock**: single instance at `assets/style-lock.json` (committed
   starter present; see its creation gate in `schemas/style-lock.spec.md`).
7. **Slice gate**: `slices/strasbourg-market/index.html` must not be created
   until the maintainer lifts the gate explicitly.

## Rules

See [AGENTS.md](AGENTS.md) and [.opencode/rules.md](.opencode/rules.md).
Schema ownership and file-suffix conventions:
[schemas/naming-and-layout.spec.md](schemas/naming-and-layout.spec.md).

## Validate schemas

```
node tools/scripts/validate-schemas.mjs
```
