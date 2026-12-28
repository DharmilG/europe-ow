# apps/web

Vanilla TypeScript + CSS browser shell. The only package allowed to touch
the DOM.

## Ownership

- Input forwarding (keyboard/mouse/gamepad) → WASM ABI.
- HUD: **minimap + currency only**, both toggleable in settings
  (`settings.store.ts` → persisted via save-delta `hudToggles`).
- `style.css` — the single stylesheet; no CSS-in-JS, no framework styles.
- Worker glue: `*.worker.ts` for streaming/decode; main thread never parses
  packs.

## Inputs / outputs

| Input                          | Source                  |
|--------------------------------|-------------------------|
| WASM core ABI                  | `packages/engine-core` build |
| `.frpak` / `.frtile` / `.frint`| OPFS or HTTP (streamed via worker) |
| Style-lock uniform block       | `assets/style-lock.json` (via asset-lint-generated buffer) |

| Output                         | Consumer                |
|--------------------------------|-------------------------|
| Canvas + GPU commands          | `packages/renderer-webgpu` |
| Input events, UI intents       | `packages/engine-core` ABI |

## Non-goals

- No React (or any framework) in the render loop — rules.md §1.
- No simulation logic, no game math, no pack parsing on the main thread.
- No HUD elements beyond minimap + currency; no toasts/dialogs per-frame.

## Toolchain (Step 3 decision)

- **Language/config:** TypeScript, strict, ES2022 + ESM. Base config is the
  root `tsconfig.json` (`moduleResolution: Bundler`, `isolatedModules`);
  `apps/web/tsconfig.json` extends it. `npm run typecheck` runs
  `tsc -p tsconfig.json` (also in CI). Existing `.mjs` test stubs are
  unaffected (`allowJs` stays off; they keep running under `node --test`).
- **Bundler (chosen): esbuild**, wired when the first real entrypoint
  (`src/main.ts` + worker entries) lands. Rationale: single small
  dependency, native TS handling, worker bundling, WASM/asset copying,
  offline-friendly — everything this vanilla shell needs and nothing else.
  Vite was considered and deferred: its dev-server/plugin ecosystem solves
  problems this project does not have (no framework, no HMR requirement).
  Installed in Step 4 with the first entrypoint: `npm run build:web`
  (see `apps/web/build.mjs`) bundles `src/main.ts` to
  `dist/apps-web/main.js` (ESM, browser, ES2022). The build emits JS only —
  no `index.html` anywhere; host pages stay gated (rules.md §6). Revisit
  the bundler choice only if HMR becomes a requirement.

## Pack debug readout (Step 5 vertical slice)

`bootPackDebug(root, url)` in `src/main.ts` fetches a
`.frpak.meta.json` sidecar, parses it with worldgen's
`pack.read.mjs` (`parsePackManifest`, bundled read-only), and renders a
one-shot `<pre class="pack-debug">` summary (`data-pack-manifest` on the
root). Failures degrade to a `pack-debug-error` note naming the fix
command. No pack streaming/render loop — readout only.

## Verification

```
npm run validate      # schemas used by the shell stay valid
npm run typecheck     # tsc strict check over all packages/*/src/**/*.ts
npm test              # node:test stubs (packages only; shell tests land later)
```

*(Shell sources land in a later step; `src/shell.types.ts` is the Step 3
type foundation.)*
