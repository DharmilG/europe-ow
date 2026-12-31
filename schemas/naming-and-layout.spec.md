# Naming & layout spec — ownership rules

## File suffix → owner map

| Suffix / pattern            | Owner (package)          | Notes                                  |
|-----------------------------|--------------------------|----------------------------------------|
| `*.types.ts`                | `apps/web` (shared)      | shared TS types, no logic              |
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
| `*.types.mjs`               | owning package           | Step 2 interim JS mirror of future `*.types.ts` (see edge cases) |
| `*.d.mts`                   | owning package           | TS declarations for a runtime `.mjs` module (same stem); pair must stay in sync |
| `*.surface.wgsl` / `*.particle.wgsl` | `packages/renderer-webgpu` | WGSL shader source, bundled as text by esbuild (`*.wgsl` wildcard declared in `render.wgsl.d.ts`) |
| `*.lint.mjs` / `run.lint.mjs` | `packages/asset-lint`  | budget checks + CLI entry              |
| `*.test.mjs`                | owning package           | `node:test` suites under mirrored `tests/` folders (Stage 20 layout) |
| `<lutId>.lut.json`          | `assets/textures`        | palette/LUT referenced by style-lock   |
| `<atlasId>.atlas.json`      | `assets/textures`        | atlas manifest (`.png` beside it when final) |
| `*.frpak.meta.json`         | `packs/` (gitignored)    | frpak sidecar validated by `frpak.schema.json` |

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

- `apps/web/` — shell only; `src/main.ts` build entry plus `src/audio/`,
  `src/ui/`, `src/shell/`, and `tests/`. Owns `style.css`.
- `packages/engine-core/` — all simulation (`src/`); tests under `tests/`.
  Exports a flat C ABI to TS.
- `packages/renderer-webgpu/` — GPU-side only; `src/shaders/`, `src/camera/`,
  `src/buildings/`, `src/core/`, and `tests/`. No DOM, no sim state.
- `packages/worldgen/` — `src/pack/`, `src/tile/`, `src/interior/`, and
  mirrored `tests/pack/`, `tests/tile/`, `tests/interior/` (plus
  `tests/save-delta.snapshot.test.mjs`). Reads `data/`, writes `packs/`
  (both gitignored).
- `packages/asset-lint/` — `src/` budget checks and `tests/`; reads
  `assets/style-lock.json` (validated by `schemas/style-lock.schema.json`).
- `slices/<name>/` — one scene per folder; `index.html` requires sign-off.

## Edge cases

- A `.ts` file may have at most one role suffix; compound roles are split
  (`stream.worker.ts` + `stream.types.ts`, never `stream.all.ts`).
- Test files use the same domain: `<domain>.<role>.test.mjs` (or `.test.ts`)
  under the package's mirrored `tests/` folder (Stage 20 layout) — still no
  `utils.test.ts` catch-alls.
- Generated files must live under `dist/` or `packs/` (gitignored) or carry a
  header `// generated from <source> — do not edit`.
- The domain list applies to all languages; a C++ `wallet.sim.cpp` and a TS
  `wallet.store.ts` may coexist (different roles, same domain).
- **Step 2 interim (JS stubs):** packages carry dependency-free ESM
  `<domain>.<role>.types.mjs` entrypoints and `<domain>.<role>.types.test.mjs`
  tests *before* the TypeScript toolchain (tsconfig/bundler) lands in Step 3.
  Migration is 1:1 (`.mjs` → `.ts`, same stem); test vectors — notably the
  FNV-1a vectors in `packages/worldgen` — must survive the migration unchanged.
- `<lutId>.lut.json` / `<atlasId>.atlas.json` ids must equal their filename
  stems; `status: "placeholder"` files are never shipped (see
  `assets/textures/README.md`).

## Sign-off decisions encoded here (audit pass)

1. `frpak.schema.json` validates `<pack>.frpak.meta.json` sidecars only.
2. Money = integer minor units + ISO 4217 code, default `EUR`; closed
   `reason` enum in save-delta.
3. HUD = minimap + currency only (`additionalProperties: false`).
4. `frtile.spec.md` bitmasks 0–7 and rebasing math are normative.
5. `data/` keeps a committed `README.md` instead of `.gitkeep`.
6. `assets/style-lock.json` is the single style-lock instance path.
7. `slices/strasbourg-market/index.html` remains gated until explicit
   sign-off.
