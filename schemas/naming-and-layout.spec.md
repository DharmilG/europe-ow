# Naming & layout spec — ownership rules

## File suffix → owner map

| Suffix / pattern            | Owner (package)          | Notes                                  |
|-----------------------------|--------------------------|----------------------------------------|
| `*.types.ts`                | `packages/engine-core` (TS glue) | shared TS types, no logic      |
| `*.view.ts`                 | `apps/web`               | DOM rendering only, vanilla TS         |
| `*.store.ts`                | `apps/web`               | mutable UI state (HUD, settings)       |
| `*.worker.ts`               | `apps/web`               | off-main-thread (streaming, decode)    |
| `*.sim.h/.cpp`              | `packages/engine-core`   | simulation logic, C++ only             |
| `*.stream.h/.cpp`           | `packages/engine-core`   | streaming/OPFS, C++ only               |
| `*.types.h`                 | `packages/engine-core`   | POD/struct definitions                 |
| `*.surface.wgsl`            | `packages/renderer-webgpu` | primary render passes                |
| `*.particle.wgsl`           | `packages/renderer-webgpu` | weather/crowd particles              |
| `*.schema.json` / `*.spec.md` | `schemas/`             | JSON Schema Draft 2020-12 + docs, paired |
| `*.lint.mjs`                | `packages/asset-lint`    | budget checks                          |
| `*.recipe.json`             | `assets/kits`            | parametric kit recipes                 |

## Pairing rule

Every `X.schema.json` must have `X.spec.md` in the same directory. Changing
one without the other fails review (`tools/scripts/validate-schemas.mjs`
enforces existence).

## Domain list (closed)

`hud`, `wallet`, `clock`, `settings`, `stream`, `sim`, `portal`, `collision`,
`water`, `weather`, `crowd`, `worldgen`, `pack`, `tile`, `interior`, `audio`,
`save`, `minimap`, `currency`.

New domains must be added here first. No cross-domain role reuse
(`hud.sim.ts` is invalid; simulation never lives in TS).

## Layout ownership

- `apps/web/` — shell only; imports WASM + worker, owns `style.css`.
- `packages/engine-core/` — all simulation; exports a flat C ABI to TS.
- `packages/renderer-webgpu/` — GPU-side only; no DOM, no sim state.
- `packages/worldgen/` — reads `data/`, writes `packs/` (both gitignored).
- `packages/asset-lint/` — reads `schemas/style-lock.schema.json` as config.
- `slices/<name>/` — one scene per folder; `index.html` requires sign-off.
