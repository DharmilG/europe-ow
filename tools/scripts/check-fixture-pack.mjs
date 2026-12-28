#!/usr/bin/env node
// Step 4 integration check: one shared synthetic pack metadata object,
// produced by packages/worldgen and cross-checked against every other
// package's contract in a single run:
//   - worldgen      fixture pack layout + canonical FNV-1a hashes
//   - schemas       sidecar validated against frpak.schema.json (ajv)
//   - engine-core   JS ABI mirror vs C++ sim.types.h (kAbiVersion)
//   - renderer-webgpu planned pass names vs render.capability.ts (TS)
//   - asset-lint    style-lock + texture LUT/atlas starter entries
// Optional: --write <path> also emits the sidecar JSON there (manual
// inspection / future packager tests). In-memory by default; no writes
// and no index.html generation anywhere.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildSyntheticPack, DEFAULT_FIXTURE_SPECS } from '../../packages/worldgen/src/pack.fixture.mjs';
import { fnv1a64Hex } from '../../packages/worldgen/src/pack.types.mjs';
import { ABI_VERSION, createInitialSimState } from '../../packages/engine-core/src/sim.types.mjs';
import { PLANNED_PASSES, isValidPassName } from '../../packages/renderer-webgpu/src/render.types.mjs';
import {
  checkStyleLock,
  findMissingLuts,
  checkLutEntry,
  checkAtlasEntry,
} from '../../packages/asset-lint/src/style-lock.lint.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
let failures = 0;
const check = (label, fn) => {
  try {
    fn();
    console.log(`  ok   ${label}`);
  } catch (e) {
    failures++;
    console.error(`  FAIL ${label}: ${e.message}`);
  }
};
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

// --- worldgen: synthetic pack -> frpak sidecar shape -------------------
console.log('worldgen fixture pack:');
const fixture = buildSyntheticPack(DEFAULT_FIXTURE_SPECS);
const sidecar = {
  magic: 'FRPK',
  version: 1,
  header: { ...fixture.header },
  chunks: fixture.chunks.map(({ id, offset, sizeCompressed, sizeRaw, codec }) =>
    ({ id, offset, sizeCompressed, sizeRaw, codec })),
  index: {
    offset: fixture.index.offset,
    count: fixture.index.count,
    keyType: fixture.index.keyType,
  },
};
check('chunk ids hash with canonical FNV-1a', () => {
  for (const c of fixture.chunks) assert(c.idHash === fnv1a64Hex(c.id), `hash mismatch for ${c.id}`);
});
check('payload offsets are contiguous after header+table', () => {
  for (let i = 1; i < fixture.chunks.length; i++) {
    const prev = fixture.chunks[i - 1];
    assert(fixture.chunks[i].offset === prev.offset + prev.sizeRaw, `gap before ${fixture.chunks[i].id}`);
  }
});

// --- schemas: ajv full validation of the sidecar -----------------------
console.log('schema validation (ajv):');
{
  let Ajv2020;
  try {
    ({ default: Ajv2020 } = await import('ajv/dist/2020.js'));
  } catch {
    failures++;
    console.error('  FAIL ajv not installed — run: npm install');
  }
  if (Ajv2020) {
    const ajv = new Ajv2020({ strict: false, allErrors: true, logger: false });
    const schema = JSON.parse(await readFile(join(root, 'schemas', 'frpak.schema.json'), 'utf8'));
    const validate = ajv.compile(schema);
    if (validate(sidecar)) console.log('  ok   sidecar validates against frpak.schema.json');
    else {
      failures++;
      console.error(`  FAIL sidecar invalid: ${ajv.errorsText(validate.errors)}`);
    }
  }
}

// --- engine-core: JS ABI mirror vs C++ header --------------------------
console.log('engine-core ABI:');
const headerText = await readFile(join(root, 'packages', 'engine-core', 'src', 'sim.types.h'), 'utf8');
check('kAbiVersion in sim.types.h matches ABI_VERSION in sim.types.mjs', () => {
  const m = headerText.match(/kAbiVersion\s*=\s*(\d+)/);
  assert(m, 'kAbiVersion not found in sim.types.h');
  assert(Number(m[1]) === ABI_VERSION, `header=${m[1]} js=${ABI_VERSION}`);
});
check('initial sim state shape', () => {
  const s = createInitialSimState();
  assert(s.abiVersion === ABI_VERSION && s.originEpoch === 0 && s.day === 0, JSON.stringify(s));
});

// --- renderer-webgpu: planned passes mirror capability.ts --------------
console.log('renderer-webgpu passes:');
{
  const capabilityText = await readFile(
    join(root, 'packages', 'renderer-webgpu', 'src', 'render.capability.ts'), 'utf8');
  const tsPasses = [...capabilityText.matchAll(/'([a-z]+\.[a-z]+\.wgsl)'/g)].map((m) => m[1]).sort();
  const jsPasses = [...PLANNED_PASSES].sort();
  try {
    assert(JSON.stringify(tsPasses) === JSON.stringify(jsPasses),
      `capability.ts=${tsPasses.join(',')} vs render.types.mjs=${jsPasses.join(',')}`);
    console.log('  ok   planned passes match between .mjs and .ts stubs');
  } catch (e) {
    failures++;
    console.error(`  FAIL planned passes diverge: ${e.message}`);
  }
  for (const pass of PLANNED_PASSES) {
    if (!isValidPassName(pass)) {
      failures++;
      console.error(`  FAIL invalid pass name: ${pass}`);
    }
  }
}

// --- asset-lint: style-lock + texture starter entries ------------------
console.log('asset-lint (style-lock + textures):');
const lock = JSON.parse(await readFile(join(root, 'assets', 'style-lock.json'), 'utf8'));
const texturesDir = join(root, 'assets', 'textures');
check('style-lock structurally valid', () => {
  const errs = checkStyleLock(lock);
  assert(errs.length === 0, errs.join('; '));
});
{
  const missing = await findMissingLuts(lock, texturesDir);
  if (missing.length === 0) console.log('  ok   no referenced LUT is missing');
  else {
    failures++;
    console.error(`  FAIL missing LUTs: ${missing.join(', ')}`);
  }
  const retroLut = JSON.parse(await readFile(join(texturesDir, 'retro-base.lut.json'), 'utf8'));
  const waterLut = JSON.parse(await readFile(join(texturesDir, 'water-retro.lut.json'), 'utf8'));
  const atlas = JSON.parse(await readFile(join(texturesDir, 'retro-base.atlas.json'), 'utf8'));
  const entryErrors = [
    ...checkLutEntry(retroLut, { expectedId: 'retro-base', maxColors: lock.palette.maxColorsPerAtlas }),
    ...checkLutEntry(waterLut, { expectedId: 'water-retro' }),
    ...checkAtlasEntry(atlas, { expectedId: 'retro-base' }),
  ];
  if (entryErrors.length === 0) console.log('  ok   texture starter entries valid (status=placeholder, fields=real)');
  else {
    failures++;
    console.error(`  FAIL texture entries: ${entryErrors.join('; ')}`);
  }
}

// --- optional sidecar emission -----------------------------------------
const writeIdx = process.argv.findIndex((a) => a === '--write' || a.startsWith('--write='));
if (writeIdx >= 0) {
  const arg = process.argv[writeIdx];
  const out = arg.includes('=') ? arg.split('=')[1] : process.argv[writeIdx + 1];
  if (!out) {
    console.error('--write needs a path argument');
    process.exit(2);
  }
  await writeFile(resolve(out), `${JSON.stringify(sidecar, null, 2)}\n`, 'utf8');
  console.log(`wrote sidecar: ${out}`);
}

console.log(`fixture pack: ${sidecar.header.packId} chunks=${sidecar.header.chunkCount} bytes=${sidecar.header.byteLength} indexOffset=${sidecar.index.offset}`);
if (failures > 0) {
  console.error(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('\nintegration check passed (worldgen + schemas + engine-core + renderer-webgpu + asset-lint)');
