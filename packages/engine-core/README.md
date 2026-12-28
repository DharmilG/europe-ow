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

## ABI notes (Step 3 stub)

- `src/sim.types.h` is the C++ mirror of `src/sim.types.mjs` today; when
  the real core lands the header becomes the single source of truth and
  the `.mjs` mirror is checked against it. `kAbiVersion`/`ABI_VERSION`
  must match across the boundary; bump both on any break.
- The TS shell only ever sees values through a flat C ABI (no structs by
  value across the WASM boundary in the final design). `SimState` here is
  an internal POD, not the wire format.
- CI (`.github/workflows/engine-core.yml`, canonical copy in
  `tools/ci/engine-core.yml`, path-filtered to this package) runs the
  native CMake build-check **and** an Emscripten compile-only check
  (`em++ -std=c++20 -c src/sim.types.cpp` via the official emsdk repo,
  `latest`, unpinned).
- `src/sim.abi.h/.cpp` exports the first flat C ABI function,
  `erw_abi_version()` (extern "C", `EMSCRIPTEN_KEEPALIVE` under
  Emscripten). `src/sim.abi.test.mjs` asserts the source contract
  everywhere and, when em++ is available (engine-core CI), links a
  MODULARIZE=node module and calls it from Node.

## Verification

```
npm run validate    # .frint/.frtile/save-delta schemas
npm test            # ABI mirror checks (sim.types.test.mjs)

# Native C++ build-check (needs CMake 3.20+; CI runs this on push/PR):
cmake -S packages/engine-core -B build/engine-core
cmake --build build/engine-core
ctest --test-dir build/engine-core

# Emscripten compile-only (needs emsdk activated):
em++ -std=c++20 -I packages/engine-core/src -c packages/engine-core/src/sim.types.cpp -o /tmp/sim.types.o
```

Naming: `<domain>.<role>.h/.cpp` (`.sim`, `.stream`, `.types`) — rules.md §3.
Build-check TU: `src/sim.build-check.cpp` (native only, never under Emscripten).

*(Real sim sources land in a later step.)*
