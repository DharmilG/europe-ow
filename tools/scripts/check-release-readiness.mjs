#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export function evaluateReadiness({ emxxAvailable, placeholderAssets, schemaCount, schemaErrors }) {
  const blockers = [];
  if (!emxxAvailable) blockers.push('em++ toolchain unavailable (WASM sim loop gated)');
  if (placeholderAssets.length > 0) {
    blockers.push(`${placeholderAssets.length} placeholder asset(s) awaiting final art approval`);
  }
  if (schemaErrors.length > 0) {
    blockers.push(`${schemaErrors.length} schema validation error(s)`);
  }
  return {
    ready: blockers.length === 0,
    emxxAvailable,
    placeholderAssets,
    schemaCount,
    schemaErrors,
    blockers,
  };
}

function findEmxx() {
  for (const candidate of ['em++', 'em++.bat', 'em++.ps1']) {
    const probe = spawnSync(candidate, ['--version'], { encoding: 'utf8' });
    if (probe.status === 0) return true;
  }
  return false;
}

async function scanPlaceholders() {
  const texturesDir = join(root, 'assets', 'textures');
  const entries = await readdir(texturesDir);
  const placeholders = [];
  for (const name of entries) {
    if (!name.endsWith('.json')) continue;
    const parsed = JSON.parse(await readFile(join(texturesDir, name), 'utf8'));
    if (parsed.status === 'placeholder') placeholders.push(name);
  }
  return placeholders.sort();
}

async function checkSchemas() {
  const schemasDir = join(root, 'schemas');
  const files = (await readdir(schemasDir)).filter((f) => f.endsWith('.schema.json')).sort();
  const errors = [];
  for (const file of files) {
    try {
      JSON.parse(await readFile(join(schemasDir, file), 'utf8'));
    } catch (error) {
      errors.push(`${file}: ${error.message}`);
    }
  }
  return { schemaCount: files.length, schemaErrors: errors };
}

async function main() {
  const strict = process.argv.includes('--strict');
  const emxxAvailable = findEmxx();
  const placeholderAssets = await scanPlaceholders();
  const { schemaCount, schemaErrors } = await checkSchemas();
  const report = evaluateReadiness({ emxxAvailable, placeholderAssets, schemaCount, schemaErrors });

  console.log('release readiness:');
  console.log(`  em++ toolchain: ${report.emxxAvailable ? 'available' : 'missing (WASM gated)'}`);
  console.log(`  schemas: ${report.schemaCount} parsed, ${report.schemaErrors.length} error(s)`);
  console.log(`  placeholder art: ${report.placeholderAssets.length} (${report.placeholderAssets.join(', ') || 'none'})`);
  console.log(`  status: ${report.ready ? 'READY' : `BLOCKED (${report.blockers.length} blocker(s))`}`);
  for (const blocker of report.blockers) console.log(`    - ${blocker}`);

  if (strict && !report.ready) process.exit(1);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await main();
}
