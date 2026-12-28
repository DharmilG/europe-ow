#pragma once

// Step 5 (Option C) minimal flat C ABI export for packages/engine-core.
// One function only: erw_abi_version(). It must always agree with
// kAbiVersion (sim.types.h) and ABI_VERSION (sim.types.mjs) — asserted by
// sim.abi.test.mjs and tools/scripts/check-fixture-pack.mjs. More ABI
// functions land with the real core; keep this header to plain C types.
#include <cstdint>

#if defined(__EMSCRIPTEN__)
#include <emscripten.h>
#define ERW_ABI_EXPORT EMSCRIPTEN_KEEPALIVE
#else
#define ERW_ABI_EXPORT
#endif

#ifdef __cplusplus
extern "C" {
#endif

/** ABI version of the engine-core WASM/C boundary (see kAbiVersion). */
ERW_ABI_EXPORT std::uint32_t erw_abi_version(void);

#ifdef __cplusplus
}  // extern "C"
#endif
