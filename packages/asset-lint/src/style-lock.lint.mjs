// Step 2 style-lock lint stub for packages/asset-lint.
// Full budget checks (texel density, tri counts, atlas regions) land with
// real assets in Step 3; this module pins the structural contract:
// required sections, sane bounds, and LUT placeholder presence under
// assets/textures/ (see assets/textures/README.md).

import { access } from 'node:fs/promises';
import { join } from 'node:path';

const REQUIRED_SECTIONS = ['texelDensity', 'triBudgets', 'palette', 'stateParams'];
const REQUIRED_TRI_KEYS = ['building', 'prop', 'vehicle'];

/**
 * Structural checks on a parsed style-lock object.
 * @param {unknown} lock
 * @returns {string[]} human-readable errors (empty = pass)
 */
export function checkStyleLock(lock) {
  const errors = [];
  if (typeof lock !== 'object' || lock === null) return ['style-lock is not an object'];
  for (const key of REQUIRED_SECTIONS) {
    if (!(key in lock)) errors.push(`missing section: ${key}`);
  }
  if (errors.length) return errors;

  const { texelDensity, triBudgets, palette, stateParams } = lock;
  if (!(texelDensity.min < texelDensity.max)) {
    errors.push('texelDensity.min must be < texelDensity.max');
  }
  for (const key of REQUIRED_TRI_KEYS) {
    if (typeof triBudgets[key] !== 'number' || triBudgets[key] < 0) {
      errors.push(`triBudgets.${key} must be a non-negative number`);
    }
  }
  if (!Array.isArray(palette.lutIds) || palette.lutIds.length === 0) {
    errors.push('palette.lutIds must be a non-empty array');
  }
  for (const key of ['water', 'snow', 'rain']) {
    if (typeof stateParams[key] !== 'object' || stateParams[key] === null) {
      errors.push(`stateParams.${key} is required`);
    }
  }
  return errors;
}

/**
 * Referenced LUT ids must have a placeholder/final file
 * `assets/textures/<lutId>.lut.json`.
 * @param {object} lock parsed style-lock
 * @param {string} texturesDir absolute or relative path
 * @returns {Promise<string[]>} lutIds with no file present
 */
export async function findMissingLuts(lock, texturesDir) {
  const missing = [];
  for (const id of lock?.palette?.lutIds ?? []) {
    try {
      await access(join(texturesDir, `${id}.lut.json`));
    } catch {
      missing.push(id);
    }
  }
  // stateParams.water.lutId references a LUT too.
  const waterLut = lock?.stateParams?.water?.lutId;
  if (typeof waterLut === 'string') {
    try {
      await access(join(texturesDir, `${waterLut}.lut.json`));
    } catch {
      if (!missing.includes(waterLut)) missing.push(waterLut);
    }
  }
  return missing;
}
