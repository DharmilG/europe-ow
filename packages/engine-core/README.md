# packages/engine-core

C++ / Emscripten simulation core — the only owner of game state.

## Ownership

- Tick loop, schedules, NPC/crowd logic (VAT data fed to renderer).
- Portals & interior traversal (`.frint` graphs).
- Collision (`collision.sim.cpp`), floating-origin management (epoch owner).
- Streaming: `.frpak` range reads, chunk decode, OPFS persistence
  (`stream.stream.h/.cpp`).
- Save deltas: apply/replay/compact (`save-delta.schema.json`).

## Inputs / outputs

| Input                    | Source                  |
|--------------------------|-------------------------|
| `.frpak` / `.frtile` / `.frint` | `packs/` (via worldgen or OPFS) |
| Input events             | `apps/web` ABI calls    |
| Style-lock constants     | generated uniform block |

| Output                   | Consumer                |
|--------------------------|-------------------------|
| Flat C ABI (sim state, transforms, clock, wallet) | `apps/web` |
| GPU-visible buffers (VAT, tiles) | `packages/renderer-webgpu` |
| Save deltas              | OPFS                    |

## Non-goals

- No DOM, no WebGPU calls, no network I/O beyond OPFS/fetch-for-packs.
- No UI state; HUD values cross the ABI as plain data.

## Verification

```
node tools/scripts/validate-schemas.mjs   # .frint/.frtile/save-delta schemas
ninja -C build && ctest --test-dir build  # once the build lands
```

Naming: `<domain>.<role>.h/.cpp` (`.sim`, `.stream`, `.types`) — rules.md §3.

*(Scaffolding pass — sources land in a later step.)*
