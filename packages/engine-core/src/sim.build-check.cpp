// Step 3 native build-check executable (NOT built under Emscripten).
// Returns non-zero if the ABI stub invariants break, so `ctest` can gate
// the C++ toolchain wiring before any real sim code exists.
#include "sim.types.h"

int main() {
  const erw::engine::SimState initial = erw::engine::createInitialSimState();
  if (initial.abiVersion != erw::engine::kAbiVersion) return 1;
  if (initial.originEpoch != erw::engine::kInitialOriginEpoch) return 2;
  const erw::engine::SimState next = erw::engine::nextOriginEpoch(initial);
  if (next.originEpoch != initial.originEpoch + 1) return 3;
  if (initial.originEpoch != erw::engine::kInitialOriginEpoch) return 4;  // input untouched
  return 0;
}
