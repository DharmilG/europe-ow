// Step 5 (Option A) runtime pass-descriptor registry for
// packages/renderer-webgpu. Plain ESM so node:test can execute it;
// TS consumers use render.passes.d.mts. Names/stages mirror
// render.capability.ts (DEFAULT_PASS_DESCRIPTORS) — the fixture-pack
// integration check asserts the two lists stay identical.

import { isValidPassName } from './render.types.mjs';

/**
 * @typedef {'surface' | 'particle' | 'compute'} PassStage
 * @typedef {{ name: string, stage: PassStage, entryPoints: { vertex: string, fragment: string } }} PassDescriptor
 */

/** @type {readonly PassDescriptor[]} */
export const PASS_DESCRIPTORS = Object.freeze([
  { name: 'world.surface.wgsl', stage: 'surface', entryPoints: { vertex: 'vs_main', fragment: 'fs_main' } },
  { name: 'building.surface.wgsl', stage: 'surface', entryPoints: { vertex: 'vs_main', fragment: 'fs_main' } },
  { name: 'water.surface.wgsl', stage: 'surface', entryPoints: { vertex: 'vs_main', fragment: 'fs_main' } },
  { name: 'weather.particle.wgsl', stage: 'particle', entryPoints: { vertex: 'vs_particle', fragment: 'fs_particle' } },
  { name: 'crowd.surface.wgsl', stage: 'surface', entryPoints: { vertex: 'vs_main', fragment: 'fs_main' } },
]);

/**
 * @param {string} name
 * @returns {PassDescriptor | null}
 */
export function getPassDescriptor(name) {
  return PASS_DESCRIPTORS.find((d) => d.name === name) ?? null;
}

/**
 * Validate one descriptor: naming rule + stage matches the filename
 * stage suffix + both entry points present.
 * @param {PassDescriptor} descriptor
 * @returns {string[]} errors (empty = valid)
 */
export function validatePassDescriptor(descriptor) {
  const errors = [];
  if (!isValidPassName(descriptor?.name)) {
    errors.push(`invalid pass name: ${JSON.stringify(descriptor?.name)}`);
    return errors;
  }
  if (descriptor.name.endsWith('.particle.wgsl') && descriptor.stage !== 'particle') {
    errors.push(`particle pass must declare stage "particle": ${descriptor.name}`);
  }
  if (descriptor.name.endsWith('.surface.wgsl') && descriptor.stage !== 'surface') {
    errors.push(`surface pass must declare stage "surface": ${descriptor.name}`);
  }
  if (!descriptor.entryPoints?.vertex || !descriptor.entryPoints?.fragment) {
    errors.push(`pass needs vertex+fragment entry points: ${descriptor.name}`);
  }
  return errors;
}

/**
 * Validate a whole registry: per-descriptor checks + unique names.
 * @param {readonly PassDescriptor[]} [list]
 * @returns {string[]} errors (empty = valid)
 */
export function validatePassRegistry(list = PASS_DESCRIPTORS) {
  const errors = [];
  const seen = new Set();
  for (const descriptor of list) {
    errors.push(...validatePassDescriptor(descriptor));
    if (seen.has(descriptor.name)) errors.push(`duplicate pass name: ${descriptor.name}`);
    seen.add(descriptor.name);
  }
  return errors;
}
