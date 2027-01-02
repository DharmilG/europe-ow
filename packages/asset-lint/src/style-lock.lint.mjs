import { atlasSafetyErrors } from '../../renderer-webgpu/src/buildings/render.atlas-uv.mjs';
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

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

/**
 * Validate a parsed `<lutId>.lut.json` entry (contract:
 * assets/textures/README.md). Starter entries must carry at least one
 * real color even while `status` is still "placeholder".
 * @param {unknown} lut parsed JSON
 * @param {{expectedId?: string, maxColors?: number}} opts
 * @returns {string[]} errors (empty = pass)
 */
export function checkLutEntry(lut, { expectedId, maxColors } = {}) {
  const errors = [];
  if (typeof lut !== 'object' || lut === null) return ['lut entry is not an object'];
  if (lut.type !== 'lut') errors.push(`lut.type must be "lut", got ${JSON.stringify(lut.type)}`);
  if (expectedId !== undefined && lut.id !== expectedId) {
    errors.push(`lut.id must equal filename stem "${expectedId}", got ${JSON.stringify(lut.id)}`);
  }
  if (!Array.isArray(lut.colors) || lut.colors.length === 0) {
    errors.push('lut.colors must be a non-empty array');
  } else {
    for (const color of lut.colors) {
      if (typeof color !== 'string' || !HEX_COLOR.test(color)) {
        errors.push(`lut color must be "#rrggbb", got ${JSON.stringify(color)}`);
      }
    }
    if (typeof maxColors === 'number' && lut.colors.length > maxColors) {
      errors.push(`lut.colors has ${lut.colors.length} entries, max is ${maxColors}`);
    }
  }
  return errors;
}

/**
 * Validate a parsed `<atlasId>.atlas.json` entry: rectangular regions,
 * unique names, all inside the `maxSize` square.
 * @param {unknown} atlas parsed JSON
 * @param {{expectedId?: string}} opts
 * @returns {string[]} errors (empty = pass)
 */
export function checkAtlasEntry(atlas, { expectedId } = {}) {
  const errors = [];
  if (typeof atlas !== 'object' || atlas === null) return ['atlas entry is not an object'];
  if (atlas.type !== 'atlas') errors.push(`atlas.type must be "atlas", got ${JSON.stringify(atlas.type)}`);
  if (expectedId !== undefined && atlas.id !== expectedId) {
    errors.push(`atlas.id must equal filename stem "${expectedId}", got ${JSON.stringify(atlas.id)}`);
  }
  if (!Number.isInteger(atlas.maxSize) || atlas.maxSize <= 0) {
    errors.push('atlas.maxSize must be a positive integer');
    return errors;
  }
  if (!Array.isArray(atlas.regions)) {
    errors.push('atlas.regions must be an array');
    return errors;
  }
  const names = new Set();
  for (const region of atlas.regions) {
    const label = typeof region?.name === 'string' ? region.name : '<unnamed>';
    if (typeof region?.name !== 'string' || region.name === '') {
      errors.push('atlas region is missing a name');
    } else if (names.has(region.name)) {
      errors.push(`duplicate atlas region name: ${region.name}`);
    } else {
      names.add(region.name);
    }
    const { x, y, width, height } = region ?? {};
    if (![x, y, width, height].every(Number.isInteger) || width <= 0 || height <= 0 || x < 0 || y < 0) {
      errors.push(`atlas region ${label} has invalid geometry`);
    } else if (x + width > atlas.maxSize || y + height > atlas.maxSize) {
      errors.push(`atlas region ${label} exceeds maxSize ${atlas.maxSize}`);
    }
  }
  errors.push(...atlasSafetyErrors(atlas));
  return errors;
}
