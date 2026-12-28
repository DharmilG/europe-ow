#!/usr/bin/env node
// CLI entry for `npm run lint` in packages/asset-lint.
// Validates assets/style-lock.json structurally and checks that every
// referenced LUT has a file under assets/textures/. Exit 1 on any error.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import { checkStyleLock, findMissingLuts } from './style-lock.lint.mjs';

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

if (errors.length > 0) {
  console.error('asset-lint FAILED:');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log('asset-lint ok: style-lock structurally valid, all LUT placeholders present');
