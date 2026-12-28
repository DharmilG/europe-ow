#pragma once

// Step 3 ABI-surface stub for packages/engine-core.
// Mirrors packages/engine-core/src/sim.types.mjs exactly; when the real
// C++ core lands, this header is the single source of truth and the .mjs
// mirror is regenerated/checked against it.
#include <cstdint>

namespace erw::engine {

// WASM ABI version exported to apps/web. Bump on any ABI break.
inline constexpr std::uint32_t kAbiVersion = 1;

// Origin epochs start at 0 and increment on every global rebase.
inline constexpr std::uint32_t kInitialOriginEpoch = 0;

// POD mirror of the save-delta/world-clock defaults. Layout is private to
// the engine; the TS shell only ever sees values through the flat C ABI.
struct SimState {
  std::uint32_t abiVersion{kAbiVersion};
  std::uint32_t originEpoch{kInitialOriginEpoch};
  std::uint32_t day{0};
  double secondsOfDay{0.0};
};

// Pure constructors/transitions (no globals, no I/O).
SimState createInitialSimState();
SimState nextOriginEpoch(const SimState& state);

}  // namespace erw::engine
