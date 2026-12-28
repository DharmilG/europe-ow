// Step 5 (Option C) implementation of the minimal C ABI export.
// See sim.abi.h — the single source of truth is kAbiVersion in sim.types.h.
#include "sim.abi.h"

#include "sim.types.h"  // for erw::engine::kAbiVersion

std::uint32_t erw_abi_version(void) { return erw::engine::kAbiVersion; }
