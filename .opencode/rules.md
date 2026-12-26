# europe-retro-world — repo rules

Canonical policy for humans and agents. `AGENTS.md` mirrors this summary.

## 1. Architecture

- C++ (Emscripten/WASM) simulation core owns: tick loop, schedules, portals,
  collision, streaming, OPFS persistence.
- The browser shell (`apps/web`) is a **thin** TypeScript + WebGPU layer:
  input forwarding, HUD, settings, draw submission. No simulation logic.
- **No React in the render loop.** No framework reconcilers inside per-frame
  code paths. HUD/settings are vanilla TS + CSS. A framework may only wrap
  the shell if it never touches per-frame state (currently: not used).

## 2. Folder layout (no numeric prefixes — ever)

```
.opencode/                Rules & agent config
apps/web/                 Vanilla TS + CSS shell
packages/engine-core/     C++ sim, portals, schedules, OPFS
packages/renderer-webgpu/ WGSL passes, water, weather, VAT crowds, HLOD
packages/worldgen/        GIS/OSM -> parametric kits, atlases, packager
packages/asset-lint/      CI budget & style-lock checks
slices/strasbourg-market/ Content slice (clean name, no numbers)
assets/kits/              Modular meshes/recipes (timber, roofs, stalls, cars)
assets/textures/          Atlases, trim sheets, weather masks
assets/audio/             Ambience, interior muffling, SFX
schemas/                  .schema.json + .spec.md pairs
tools/ci/  tools/scripts/ CI pipelines & dev scripts
data/                     Gitignored raw GIS & local packs
```

- Adding a folder requires a rules.md edit in the same commit.
- Ban list: `01-*`, `v2-*`, `new-*`, `final-*`, `copy of …`.

## 3. Naming conventions (explicit role suffixes, no dump files)

| Kind   | Pattern                | Examples                                   |
|--------|------------------------|--------------------------------------------|
| TS     | `<domain>.<role>.ts`   | `hud.view.ts`, `wallet.store.ts`, `stream.worker.ts`, `clock.types.ts` |
| CSS    | `style.css` (per app/ slice) | `apps/web/style.css`                |
| C++    | `<domain>.<role>.h/.cpp` | `sim.sim.cpp`, `stream.stream.h`, `collision.sim.cpp`, `portal.types.h` |
| WGSL   | `<effect>.<stage>.wgsl`  | `water.surface.wgsl`, `weather.particle.wgsl` |
| Schema | `<name>.schema.json` + `<name>.spec.md` | `frpak.schema.json`, `frpak.spec.md` |

Forbidden: `utils.ts`, `helpers.cpp`, `misc.wgsl`, `everything.json`,
`temp*`, `backup*`. One role per file; split instead of dumping.

## 4. HUD rules

- HUD surface is exactly: **minimap + currency**, nothing else.
- Both are **toggleable in settings**; state persists in the save delta
  (`schemas/save-delta.schema.json` → `hudToggles`).
- No dialogs, toasts, or overlays in the render loop; they mount on demand.

## 5. Style-lock rules

Assets must satisfy `schemas/style-lock.schema.json` and pass
`packages/asset-lint`:

- **Atlases:** textures belong to a registered atlas; no standalone albedo
  textures. Trim sheets share UV conventions.
- **Baked AO:** AO is baked into `color_ao.a` in tiles; no runtime AO maps.
- **Weather/water state:** driven by parameters in the style-lock
  (wetness, snow accumulation, rain rate); no per-asset weather hacks.
- Budgets: texel density bounds, tri budgets, palette/LUT constraints.

## 6. Protected paths

- `slices/strasbourg-market/index.html` — **do not create yet.** Scaffolding
  pass only; the slice lands in a later step.
- `schemas/*.schema.json` — changes require updating the paired `.spec.md`
  and running `tools/scripts/validate-schemas.mjs`.

## 7. Ignored paths

`data/`, `packs/`, `dist/`, `build/` never enter git. Worldgen reads raw GIS
from `data/`, writes packs to `packs/`.
