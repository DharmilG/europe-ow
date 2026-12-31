// Step 2 contract stub for packages/renderer-webgpu.
// Real passes are WGSL (<effect>.<stage>.wgsl, rules.md §3); this module
// pins the naming rule and the planned first-pass list so tooling and
// asset-lint can agree before any shader exists.

/** WGSL pass file naming: `<effect>.<stage>.wgsl`, lowercase identifiers. */
export const WGSL_PASS_PATTERN = /^[a-z]+\.[a-z]+\.wgsl$/;

/** Planned Step 3 passes (not yet authored). */
export const PLANNED_PASSES = Object.freeze([
  'world.surface.wgsl',
  'building.surface.wgsl',
  'water.surface.wgsl',
  'weather.particle.wgsl',
  'crowd.surface.wgsl',
]);

/** @param {string} name @returns {boolean} */
export function isValidPassName(name) {
  return typeof name === 'string' && WGSL_PASS_PATTERN.test(name);
}
