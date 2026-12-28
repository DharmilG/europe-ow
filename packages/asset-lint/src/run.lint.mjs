#!/usr/bin/env node
// CLI entry for `npm run lint` in packages/asset-lint.
// Validates assets/style-lock.json structurally and checks that every
// referenced LUT has a file under assets/textures/. Exit 1 on any error.
import { readFile } from 'node:fs/promises';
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
  ['retro-base.atlas.json', (j) => checkAtlasEntry(j, { expectedId: 'retro-base' })],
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

if (errors.length > 0) {
  console.error('asset-lint FAILED:');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log('asset-lint ok: style-lock structurally valid, all LUT placeholders present');
