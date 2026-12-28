// Step 3 build-check implementation of sim.types.h.
// Deliberately trivial: proves the toolchain wiring (C++20, namespace,
// header hygiene) without any Emscripten requirement.
#include "sim.types.h"

namespace erw::engine {

SimState createInitialSimState() { return SimState{}; }

SimState nextOriginEpoch(const SimState& state) {
  SimState next = state;
  ++next.originEpoch;
  return next;
}

}  // namespace erw::engine
