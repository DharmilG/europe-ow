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

## Verification

```
node tools/scripts/validate-schemas.mjs   # schemas used by the shell stay valid
tsc --noEmit                              # once tsconfig lands
```

*(Scaffolding pass — sources land in a later step.)*
