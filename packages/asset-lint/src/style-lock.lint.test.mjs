import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { checkStyleLock, findMissingLuts } from './style-lock.lint.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const texturesDir = join(root, 'assets', 'textures');

test('committed assets/style-lock.json passes structural checks', async () => {
  const lock = JSON.parse(await readFile(join(root, 'assets', 'style-lock.json'), 'utf8'));
  assert.deepEqual(checkStyleLock(lock), []);
});

test('all referenced LUT placeholders exist', async () => {
  const lock = JSON.parse(await readFile(join(root, 'assets', 'style-lock.json'), 'utf8'));
  assert.deepEqual(await findMissingLuts(lock, texturesDir), []);
});

test('checkStyleLock reports missing sections and bad bounds', () => {
  assert.match(checkStyleLock({}).join(' '), /missing section/);
  const bad = {
    texelDensity: { min: 64, max: 8 },
    triBudgets: { building: -1 },
    palette: { lutIds: [] },
    stateParams: {},
  };
  const errors = checkStyleLock(bad);
  assert.ok(errors.some((e) => e.includes('texelDensity')));
  assert.ok(errors.some((e) => e.includes('triBudgets.building')));
  assert.ok(errors.some((e) => e.includes('stateParams.water')));
});
