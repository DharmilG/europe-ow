#!/usr/bin/env node
// Validates schemas/: every *.schema.json parses, is Draft 2020-12,
// has a paired .spec.md, and all required schema files exist.
import { readdir, readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const schemasDir = join(root, 'schemas');

const REQUIRED = [
  'frpak.schema.json', 'frpak.spec.md',
  'frtile.schema.json', 'frtile.spec.md',
  'frint.schema.json', 'frint.spec.md',
  'save-delta.schema.json', 'save-delta.spec.md',
  'style-lock.schema.json', 'style-lock.spec.md',
  'naming-and-layout.spec.md',
];

const DRAFT = 'https://json-schema.org/draft/2020-12/schema';

let failures = 0;
const fail = (msg) => { console.error(`  FAIL ${msg}`); failures++; };
const ok = (msg) => console.log(`  ok   ${msg}`);

// 1. Required files exist
console.log('required files:');
for (const name of REQUIRED) {
  try {
    await readFile(join(schemasDir, name), 'utf8');
    ok(name);
  } catch {
    fail(`missing schemas/${name}`);
  }
}

// 2. Every *.schema.json parses + draft check + spec pairing
console.log('schema files:');
let schemaFiles = [];
try {
  schemaFiles = (await readdir(schemasDir)).filter((f) => f.endsWith('.schema.json'));
} catch {
  fail(`cannot read schemas dir: ${schemasDir}`);
}
for (const file of schemaFiles) {
  const text = await readFile(join(schemasDir, file), 'utf8');
  let json;
  try {
    json = JSON.parse(text);
    ok(`${file} parses`);
  } catch (e) {
    fail(`${file} invalid JSON: ${e.message}`);
    continue;
  }
  if (json.$schema !== DRAFT) fail(`${file} $schema must be ${DRAFT}`);
  else ok(`${file} draft 2020-12`);
  const spec = file.replace(/\.schema\.json$/, '.spec.md');
  try {
    await readFile(join(schemasDir, spec), 'utf8');
    ok(`${file} has paired ${spec}`);
  } catch {
    fail(`${file} missing paired ${spec}`);
  }
  for (const key of ['$id', 'title', 'type']) {
    if (!(key in json)) fail(`${file} missing "${key}"`);
  }
}

// 3. Sign-off instance & placeholder checks (rules.md §0 decisions 5 & 6)
console.log('instance files:');
try {
  const lock = JSON.parse(await readFile(join(root, 'assets', 'style-lock.json'), 'utf8'));
  const needKeys = ['version', 'texelDensity', 'triBudgets', 'palette', 'stateParams'];
  const missing = needKeys.filter((k) => !(k in lock));
  if (missing.length) fail(`assets/style-lock.json missing keys: ${missing.join(', ')}`);
  else ok('assets/style-lock.json parses with required top-level keys');
} catch (e) {
  fail(`assets/style-lock.json missing or invalid: ${e.message}`);
}
try {
  await readFile(join(root, 'data', 'README.md'), 'utf8');
  ok('data/README.md committed placeholder present');
} catch {
  fail('data/README.md missing (required placeholder per sign-off #5)');
}
try {
  await readFile(join(root, 'data', '.gitkeep'), 'utf8');
  fail('data/.gitkeep must not exist (workflow retired by sign-off #5)');
} catch {
  ok('data/.gitkeep retired');
}

if (failures > 0) {
  console.error(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log(`\nall checks passed (${schemaFiles.length} schema files)`);
