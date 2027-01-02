#!/usr/bin/env node
import { decodePngRgba } from '../../renderer-webgpu/src/buildings/render.atlas-png.mjs';
import { atlasGutterErrors } from '../../renderer-webgpu/src/buildings/render.atlas-uv.mjs';
import { inflateSync } from 'node:zlib';
// CLI entry for `npm run lint` in packages/asset-lint.
// Validates assets/style-lock.json structurally and checks that every
// referenced LUT has a file under assets/textures/. Exit 1 on any error.
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import {
  checkStyleLock,
  findMissingLuts,
  checkLutEntry,
  checkAtlasEntry,
} from './style-lock.lint.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const lockPath = join(root, 'assets', 'style-lock.json');
const texturesDir = join(root, 'assets', 'textures');

const lock = JSON.parse(await readFile(lockPath, 'utf8'));
const errors = checkStyleLock(lock);
const missingLuts = await findMissingLuts(lock, texturesDir);
for (const id of missingLuts) {
  errors.push(`missing LUT placeholder: ${relative(root, join(texturesDir, `${id}.lut.json`))}`);
}

// Real-field checks on the starter texture entries (Step 3). Files are
// loaded when present; a referenced-but-missing LUT was already reported
// above via findMissingLuts.
const entryChecks = [
  ['retro-base.lut.json', (j) => checkLutEntry(j, { expectedId: 'retro-base', maxColors: lock.palette?.maxColorsPerAtlas })],
  ['water-retro.lut.json', (j) => checkLutEntry(j, { expectedId: 'water-retro' })],

];
for (const [name, check] of entryChecks) {
  let parsed;
  try {
    parsed = JSON.parse(await readFile(join(texturesDir, name), 'utf8'));
  } catch {
    continue;
  }
  for (const e of check(parsed)) errors.push(`${name}: ${e}`);
}

// Enumerate each atlas so introducing a new texture cannot bypass the contract.
const files = await readdir(texturesDir);
for (const name of files.filter(name => name.endsWith('.atlas.json'))) {
  try {
    const id = name.slice(0, -'.atlas.json'.length);
    const parsed = JSON.parse(await readFile(join(texturesDir, name), 'utf8'));
    const issues = checkAtlasEntry(parsed, { expectedId: id });
    if (parsed.maxSize > lock.atlasRules.maxAtlasSize) issues.push('atlas exceeds style-lock size');
    if (!files.includes(`${id}.png`)) issues.push('missing paired atlas PNG');
    if (issues.length === 0) {
      const image = await decodePngRgba(await readFile(join(texturesDir, `${id}.png`)), async bytes => inflateSync(bytes));
      if (image.width !== parsed.maxSize || image.height !== parsed.maxSize) issues.push('PNG dimensions must equal declared square size');
      else issues.push(...atlasGutterErrors(parsed.regions, image.width, image.height, image.rgba));
    }
    for (const issue of issues) errors.push(`${name}: ${issue}`);
  } catch (error) { errors.push(`${name}: ${error.message}`); }
}
for (const name of files.filter(name => name.endsWith('.png'))) {
  if (!files.includes(name.replace(/\.png$/, '.atlas.json'))) errors.push(`${name}: no registered atlas manifest`);
}
if (errors.length > 0) {
  console.error('asset-lint FAILED:');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log('asset-lint ok: style-lock structurally valid, all LUT placeholders present');
