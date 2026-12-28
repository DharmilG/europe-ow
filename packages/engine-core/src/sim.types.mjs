// Step 2 ABI-surface stub for packages/engine-core.
// The real core is C++ (Emscripten); this module pins the constants and
// pure helpers the future flat C ABI must agree with. No sim logic here.
// Naming: <domain>.<role>.types.mjs is the interim JS mirror of the future
// <domain>.<role>.types.ts (see schemas/naming-and-layout.spec.md).

/** WASM ABI version exported to apps/web. Bump on any ABI break. */
export const ABI_VERSION = 1;

/** Origin epochs start at 0 and increment on every global rebase. */
export const INITIAL_ORIGIN_EPOCH = 0;

/**
 * @typedef {{ abiVersion: number, originEpoch: number, day: number, secondsOfDay: number }} SimState
 */

/** @returns {SimState} a fresh state matching save-delta defaults. */
export function createInitialSimState() {
  return {
    abiVersion: ABI_VERSION,
    originEpoch: INITIAL_ORIGIN_EPOCH,
    day: 0,
    secondsOfDay: 0,
  };
}

/**
 * Pure epoch transition: a rebase never mutates the old state.
 * @param {SimState} state
 * @returns {SimState}
 */
export function nextOriginEpoch(state) {
  return { ...state, originEpoch: state.originEpoch + 1 };
}
