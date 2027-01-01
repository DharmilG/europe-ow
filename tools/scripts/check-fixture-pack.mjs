#!/usr/bin/env node
// Step 4 integration check: one shared synthetic pack metadata object,
// produced by packages/worldgen and cross-checked against every other
// package's contract in a single run:
//   - worldgen      fixture pack layout + canonical FNV-1a hashes
//   - schemas       sidecar validated against frpak.schema.json (ajv)
//   - engine-core   JS ABI mirror vs C++ sim.types.h (kAbiVersion)
//   - renderer-webgpu planned pass names vs render.capability.ts (TS),
//     device probe/fallback logic (fakes), pass registry vs WGSL source
//     vs clear-pass entry points (Step 5, Option A)
//   - worldgen (Option B): GeoJSON fixture -> .frtile manifest -> .frpak
//     binary+sidecar emitted under gitignored packs/, sidecar ajv-checked
//     and binary header round-tripped from disk
//   - worldgen (Option B/pbf): synthetic PBF bytes -> reader (bounds/stats)
//     -> pipeline pack (buildings-pbf chunk), sidecar ajv + header parse
//   - asset-lint    style-lock + texture LUT/atlas starter entries
// Optional: --write <path> also emits the sidecar JSON there (manual
// inspection / future packager tests). In-memory by default; no writes
// and no index.html generation anywhere.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildSyntheticPack, DEFAULT_FIXTURE_SPECS } from '../../packages/worldgen/src/pack/pack.fixture.mjs';
import { fnv1a64Hex } from '../../packages/worldgen/src/pack/pack.types.mjs';
import { ABI_VERSION, createInitialSimState } from '../../packages/engine-core/src/sim.types.mjs';
import { PLANNED_PASSES, isValidPassName } from '../../packages/renderer-webgpu/src/core/render.types.mjs';
import { probeWebGpu, fallbackMessage } from '../../packages/renderer-webgpu/src/core/render.device.mjs';
import {
  PASS_DESCRIPTORS,
  getPassDescriptor,
  validatePassRegistry,
} from '../../packages/renderer-webgpu/src/core/render.passes.mjs';
import { STRASBOURG_FIXTURE_GEOJSON } from '../../packages/worldgen/src/tile/tile.fixture.mjs';
import {
  buildStrasbourgFixturePack,
  writeStrasbourgFixturePack,
  TILE_MANIFEST_CHUNK_ID,
  BUILDINGS_PBF_CHUNK_ID,
} from '../../packages/worldgen/src/tile/tile.pipeline.mjs';
import { buildSyntheticPbf } from '../../packages/worldgen/src/tile/tile.pbf.fixture.mjs';
import { parseOsmPbf } from '../../packages/worldgen/src/tile/tile.pbf.mjs';
import {
  parsePackHeader,
  readChunkPayload,
  verifyPackPayloads,
  buildPack,
  hasZstdSupport,
} from '../../packages/worldgen/src/pack/pack.package.mjs';
import { STRASBOURG_PORTAL_FIXTURE } from '../../packages/worldgen/src/interior/interior.fixture.mjs';
import { parsePackManifest } from '../../packages/worldgen/src/pack/pack.read.mjs';
import { parsePortalFixture } from '../../packages/worldgen/src/interior/interior.read.mjs';
import { planChunkRanges, rangeHeaderValue } from '../../packages/worldgen/src/pack/pack.plan.mjs';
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
const abiHeaderText = await readFile(join(root, 'packages', 'engine-core', 'src', 'sim.abi.h'), 'utf8');
check('kAbiVersion in sim.types.h matches ABI_VERSION in sim.types.mjs', () => {
  const m = headerText.match(/kAbiVersion\s*=\s*(\d+)/);
  assert(m, 'kAbiVersion not found in sim.types.h');
  assert(Number(m[1]) === ABI_VERSION, `header=${m[1]} js=${ABI_VERSION}`);
});
check('sim.abi.h declares erw_abi_version (extern "C" + EMSCRIPTEN_KEEPALIVE)', () => {
  assert(/extern\s+"C"/.test(abiHeaderText), 'extern "C" missing');
  assert(/erw_abi_version\s*\(\s*(void)?\s*\)/.test(abiHeaderText), 'erw_abi_version declaration missing');
  assert(abiHeaderText.includes('EMSCRIPTEN_KEEPALIVE'), 'keepalive missing');
});
check('initial sim state shape', () => {
  const s = createInitialSimState();
  assert(s.abiVersion === ABI_VERSION && s.originEpoch === 0 && s.day === 0, JSON.stringify(s));
});

// --- renderer-webgpu: planned passes mirror capability.ts --------------
console.log('renderer-webgpu passes:');
{
  const capabilityText = await readFile(
    join(root, 'packages', 'renderer-webgpu', 'src', 'core', 'render.capability.ts'), 'utf8');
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

// --- renderer-webgpu (Step 5): probe/fallback + registry/WGSL wiring ---
try {
  const unsupported = await probeWebGpu(undefined);
  assert(unsupported.state === 'unsupported', `unsupported state=${unsupported.state}`);
  assert(/not available/.test(fallbackMessage(unsupported) ?? ''), 'unsupported fallback wording');
  const fakeDevice = { label: 'integration-fake-device' };
  const ready = await probeWebGpu({
    requestAdapter: async () => ({
      info: { vendor: 'integration-test' },
      requestDevice: async () => fakeDevice,
    }),
  });
  assert(ready.state === 'ready' && ready.device === fakeDevice, 'ready path');
  assert(fallbackMessage(ready) === null, 'ready has no fallback message');
  const stalled = await probeWebGpu({ requestAdapter: () => new Promise(() => {}) }, 20);
  assert(stalled.state === 'error' && /timed out/.test(stalled.errorMessage ?? ''), 'stalled probe degrades to timed-out error');
  console.log('  ok   device probe/fallback logic (unsupported / ready / stalled)');
} catch (e) {
  failures++;
  console.error(`  FAIL device probe/fallback: ${e.message}`);
}
try {
  const registryErrors = validatePassRegistry();
  assert(registryErrors.length === 0, registryErrors.join('; '));
  assert(
    JSON.stringify(PASS_DESCRIPTORS.map((d) => d.name).sort())
      === JSON.stringify([...PLANNED_PASSES].sort()),
    'registry names diverge from PLANNED_PASSES',
  );
  assert(getPassDescriptor('world.surface.wgsl')?.entryPoints.vertex === 'vs_main', 'world entry points');

  const srcDir = join(root, 'packages', 'renderer-webgpu', 'src');
  const wgsl = await readFile(join(srcDir, 'shaders', 'world.surface.wgsl'), 'utf8');
  assert(/@vertex\s+fn vs_main/.test(wgsl) && /@fragment\s+fn fs_main/.test(wgsl), 'WGSL entry points');
  assert(wgsl.includes('vec4<f32>(0.10, 0.13, 0.20, 1.0)'), 'WGSL clear color literal');
  assert(!wgsl.slice(0, wgsl.indexOf('struct WaterUniforms')).includes('@binding'), 'clear entry points must have no bindings');

  const clearPassTs = await readFile(join(srcDir, 'core', 'render.clear-pass.ts'), 'utf8');
  assert(clearPassTs.includes("from '../shaders/world.surface.wgsl'"), 'clear-pass imports the WGSL source');
  assert(
    clearPassTs.includes("entryPoint: 'vs_main'") && clearPassTs.includes("entryPoint: 'fs_main'"),
    'clear-pass entry points match WGSL',
  );
  assert(
    clearPassTs.includes('r: 0.1') && clearPassTs.includes('g: 0.13') && clearPassTs.includes('b: 0.2'),
    'CLEAR_COLOR sync with WGSL fragment',
  );

  const deviceDts = await readFile(join(srcDir, 'core', 'render.device.d.mts'), 'utf8');
  assert(
    deviceDts.includes('export declare function probeWebGpu')
      && deviceDts.includes('DEFAULT_PROBE_TIMEOUT_MS'),
    'render.device.d.mts declarations present',
  );
  const passesDts = await readFile(join(srcDir, 'core', 'render.passes.d.mts'), 'utf8');
  assert(
    passesDts.includes('PASS_DESCRIPTORS') && passesDts.includes('validatePassRegistry'),
    'render.passes.d.mts declarations present',
  );
  console.log('  ok   pass registry + WGSL + clear-pass wiring in sync');
} catch (e) {
  failures++;
  console.error(`  FAIL pass registry/WGSL wiring: ${e.message}`);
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

// --- worldgen (Step 5, Option B): emitted pack artifacts on disk -------
console.log('worldgen OSM fixture pack (Option B):');
try {
  const createdUtc = '2026-12-28T00:00:00Z'; // fixed: deterministic artifacts
  const written = await writeStrasbourgFixturePack({
    outDir: join(root, 'packs', 'strasbourg-fixture'),
    createdUtc,
  });
  // Mirror the inline fixture to gitignored data/ for inspection.
  await writeFile(
    join(root, 'data', 'strasbourg-fixture.geojson'),
    `${JSON.stringify(STRASBOURG_FIXTURE_GEOJSON, null, 2)}\n`,
    'utf8',
  );
  const diskBinary = await readFile(written.binaryPath);
  const diskSidecar = JSON.parse(await readFile(written.sidecarPath, 'utf8'));
  assert(diskBinary.equals(written.pack.binary), 'on-disk binary differs from built pack');

  const { default: Ajv2020 } = await import('ajv/dist/2020.js');
  const ajv = new Ajv2020({ strict: false, allErrors: true, logger: false });
  const sidecarSchema = JSON.parse(await readFile(join(root, 'schemas', 'frpak.schema.json'), 'utf8'));
  const validateSidecar = ajv.compile(sidecarSchema);
  assert(validateSidecar(diskSidecar), ajv.errorsText(validateSidecar.errors));
  console.log('  ok   emitted sidecar validates against frpak.schema.json');

  const parsed = parsePackHeader(diskBinary);
  assert(parsed.magic === 'FRPK' && parsed.version === 1, 'header magic/version');
  assert(parsed.packId === diskSidecar.header.packId, 'packId round-trip');
  assert(parsed.chunkCount === diskSidecar.header.chunkCount, 'chunkCount round-trip');
  assert(diskBinary.length === diskSidecar.header.byteLength, 'byteLength matches file size');
  assert(parsed.indexOffset === diskSidecar.index.offset, 'index offset round-trip');
  assert(parsed.payloadXxh64Hex !== '0000000000000000', 'zstd pack carries a real payload xxh64');
  assert(
    diskSidecar.header.zstd?.checksum === `xxh64:${parsed.payloadXxh64Hex}`,
    'sidecar checksum matches binary payloadXxh64',
  );
  parsed.chunks.forEach((chunk, i) => {
    const sidecarChunk = diskSidecar.chunks[i];
    assert(chunk.offset === sidecarChunk.offset, `chunk ${i} offset`);
    assert(chunk.sizeRaw === sidecarChunk.sizeRaw, `chunk ${i} sizeRaw`);
    assert(chunk.sizeCompressed === sidecarChunk.sizeCompressed, `chunk ${i} sizeCompressed`);
    assert(chunk.codec === sidecarChunk.codec, `chunk ${i} codec`);
    assert(chunk.idHashHex === fnv1a64Hex(sidecarChunk.id), `chunk ${i} FNV-1a idHash`);
  });
  const indexOffsets = parsed.index.map((e) => e.offset);
  assert(
    JSON.stringify(indexOffsets) === JSON.stringify([...indexOffsets].sort((a, b) => a - b)),
    'byte-offset index is sorted',
  );
  console.log('  ok   binary header/chunk-table/index round-trip from disk');

  parsed.chunks.forEach((chunk, i) => {
    const sidecarChunk = diskSidecar.chunks[i];
    const source = sidecarChunk.id === TILE_MANIFEST_CHUNK_ID
      ? Buffer.from(JSON.stringify(written.manifest), 'utf8')
      : Buffer.from(JSON.stringify(STRASBOURG_FIXTURE_GEOJSON), 'utf8');
    const payload = readChunkPayload(diskBinary, chunk);
    assert(Buffer.from(payload).equals(source), `chunk ${i} (${sidecarChunk.id}) payload bytes`);
  });
  const integrityDisk = verifyPackPayloads(diskBinary);
  assert(integrityDisk.payloadXxh64Hex === parsed.payloadXxh64Hex, 'recomputed payload xxh64 matches header');
  console.log('  ok   zstd payload extraction round-trips both chunks from disk');

  const manifestChunk = diskSidecar.chunks.find((c) => c.id === TILE_MANIFEST_CHUNK_ID);
  assert(manifestChunk, 'tile manifest chunk present');
  const payloadManifest = JSON.parse(
    Buffer.from(readChunkPayload(diskBinary, manifestChunk)).toString('utf8'),
  );
  assert(payloadManifest.magic === 'FRTL' && payloadManifest.buildings.length === 3, 'manifest payload tiles');
  assert(
    JSON.stringify(payloadManifest) === JSON.stringify(written.manifest),
    'manifest payload identical to built manifest',
  );
  console.log('  ok   manifest chunk payload parses back to the built .frtile manifest');

  const summary = parsePackManifest(diskSidecar);
  assert(summary.packId === diskSidecar.header.packId, 'loader packId');
  assert(summary.chunkCount === diskSidecar.chunks.length, 'loader chunkCount');
  assert(summary.indexOffset === diskSidecar.index.offset, 'loader indexOffset');
  assert(summary.chunks[0].id === TILE_MANIFEST_CHUNK_ID, 'loader first chunk');
  console.log('  ok   pack-manifest loader summarizes emitted sidecar');

  const rangePlan = planChunkRanges(summary, summary.chunks.map((c) => c.id));
  assert(rangePlan.ranges.length === 1, 'contiguous fixture chunks merge into one range');
  assert(
    rangeHeaderValue(rangePlan.ranges[0]) === `bytes=${summary.chunks[0].offset}-${summary.indexOffset - 1}`,
    'range header covers both chunks',
  );
  console.log(`  ok   bounded range plan: ${rangePlan.ranges.length} range(s), ${rangePlan.totalBytes} B`);
} catch (e) {
  failures++;
  console.error(`  FAIL Option B fixture pack: ${e.message}`);
}

// --- worldgen (vertical slice): portal-sector fixture (frint) ----------
console.log('worldgen portal-sector fixture (frint):');
try {
  const { default: Ajv2020 } = await import('ajv/dist/2020.js');
  const ajv = new Ajv2020({ strict: false, allErrors: true, logger: false });
  const frintSchema = JSON.parse(await readFile(join(root, 'schemas', 'frint.schema.json'), 'utf8'));
  const validateFrint = ajv.compile(frintSchema);
  assert(
    validateFrint(STRASBOURG_PORTAL_FIXTURE),
    ajv.errorsText(validateFrint.errors),
  );
  console.log('  ok   portal fixture validates against frint.schema.json');

  const sectorIds = new Set(STRASBOURG_PORTAL_FIXTURE.sectors.map((s) => s.id));
  for (const portal of STRASBOURG_PORTAL_FIXTURE.portals) {
    assert(sectorIds.has(portal.fromSector) && sectorIds.has(portal.toSector), `portal ${portal.id} references unknown sector`);
    const len = Math.hypot(...portal.plane.normal);
    assert(Math.abs(len - 1) < 1e-6, `portal ${portal.id} normal not unit: ${len}`);
  }
  const adjacency = new Map([...sectorIds].map((id) => [id, []]));
  for (const p of STRASBOURG_PORTAL_FIXTURE.portals) {
    adjacency.get(p.fromSector).push(p.toSector);
    adjacency.get(p.toSector).push(p.fromSector);
  }
  const reached = new Set([STRASBOURG_PORTAL_FIXTURE.sectors[0].id]);
  const queue = [STRASBOURG_PORTAL_FIXTURE.sectors[0].id];
  while (queue.length) {
    for (const next of adjacency.get(queue.shift())) {
      if (!reached.has(next)) { reached.add(next); queue.push(next); }
    }
  }
  assert(reached.size === sectorIds.size, 'portal graph is not connected');
  console.log('  ok   portal graph connected, refs + unit normals valid');

  const portalSummary = parsePortalFixture(STRASBOURG_PORTAL_FIXTURE);
  assert(portalSummary.interiorId === STRASBOURG_PORTAL_FIXTURE.interiorId, 'loader interiorId');
  assert(portalSummary.sectorCount === STRASBOURG_PORTAL_FIXTURE.sectors.length, 'loader sectorCount');
  assert(portalSummary.portalCount === STRASBOURG_PORTAL_FIXTURE.portals.length, 'loader portalCount');
  assert(portalSummary.graphConnected, 'loader reports a connected graph');
  console.log(`  ok   portal loader summary: ${portalSummary.sectorCount} sectors · ${portalSummary.portalCount} portal(s)`);
} catch (e) {
  failures++;
  console.error(`  FAIL portal-sector fixture: ${e.message}`);
}

// --- worldgen (Option B/pbf): synthetic PBF ingest contract ------------
console.log('worldgen PBF ingest (Option B/pbf):');
try {
  const createdUtc = '2026-12-28T00:00:00Z';
  const pbfBytes = buildSyntheticPbf();
  const parsedPbf = parseOsmPbf(pbfBytes);
  assert(parsedPbf.buildings.length === 2, `buildings=${parsedPbf.buildings.length}`);
  assert(
    parsedPbf.buildings[0].id === 'osm:201' && parsedPbf.buildings[1].id === 'osm:202',
    'building ids from ways',
  );
  assert(parsedPbf.headerBbox?.minLon === 7.751 && parsedPbf.headerBbox?.maxLat === 48.586, 'header bbox');
  assert(parsedPbf.stats.skippedMissingNode === 1, 'missing-node skip counted');
  assert(parsedPbf.stats.skippedNonBuilding === 1, 'non-building skip counted');
  assert(parsedPbf.origin && Math.abs(parsedPbf.origin.lon - 7.7525) < 0.01, 'centroid origin');
  console.log('  ok   synthetic PBF parses (buildings, header bbox, skip stats)');

  const built = buildStrasbourgFixturePack({ createdUtc, pbfBytes });
  assert(built.sourceKind === 'pbf', 'sourceKind=pbf');
  assert(
    built.pack.sidecar.chunks.some((c) => c.id === BUILDINGS_PBF_CHUNK_ID),
    'buildings-pbf chunk present',
  );

  const { default: Ajv2020 } = await import('ajv/dist/2020.js');
  const ajv = new Ajv2020({ strict: false, allErrors: true, logger: false });
  const sidecarSchema = JSON.parse(await readFile(join(root, 'schemas', 'frpak.schema.json'), 'utf8'));
  const validatePbfSidecar = ajv.compile(sidecarSchema);
  assert(
    validatePbfSidecar(built.pack.sidecar),
    ajv.errorsText(validatePbfSidecar.errors),
  );
  console.log('  ok   PBF-path sidecar validates against frpak.schema.json');

  const header = parsePackHeader(built.pack.binary);
  assert(header.packId === built.pack.sidecar.header.packId, 'header packId round-trip');
  assert(header.chunkCount === 2, 'header chunkCount');
  const manifestChunk = built.pack.sidecar.chunks.find((c) => c.id === TILE_MANIFEST_CHUNK_ID);
  const payloadManifest = JSON.parse(
    Buffer.from(readChunkPayload(built.pack.binary, manifestChunk)).toString('utf8'),
  );
  assert(
    payloadManifest.buildings.map((b) => b.id).join(',') === 'osm:201,osm:202',
    'manifest payload carries PBF building ids',
  );
  console.log('  ok   PBF pack header round-trips; manifest payload has PBF buildings');

  let boundsThrew = false;
  try {
    parseOsmPbf(pbfBytes, { bbox: { minLon: 0, minLat: 0, maxLon: 1, maxLat: 1 } });
  } catch (e) {
    boundsThrew = /outside OSMHeader bbox/.test(e.message);
  }
  assert(boundsThrew, 'out-of-header bbox must throw explicitly');
  let truncatedThrew = false;
  try {
    parseOsmPbf(pbfBytes.subarray(0, pbfBytes.length - 5));
  } catch (e) {
    truncatedThrew = /truncated/.test(e.message);
  }
  assert(truncatedThrew, 'truncated PBF must throw explicitly');
  console.log('  ok   bounds/truncation errors are explicit (no silent partial ingest)');
} catch (e) {
  failures++;
  console.error(`  FAIL PBF ingest contract: ${e.message}`);
}

// --- worldgen: zstd (codec 1) build -> parse -> decompress -> xxh64 ------
console.log('worldgen zstd pack round-trip (codec 1):');
try {
  if (!hasZstdSupport()) throw new Error('runtime lacks zlib zstd (Node >= 23.8 required)');
  const rawA = Buffer.from('strasbourg-market-payload-'.repeat(300));
  const rawB = Buffer.from(JSON.stringify(STRASBOURG_FIXTURE_GEOJSON), 'utf8');
  const built = buildPack({
    packId: 'zstd-roundtrip',
    createdUtc: '2026-12-28T00:00:00Z',
    chunks: [
      { id: 'zstd:payload-a', payload: rawA, codec: 1 },
      { id: 'zstd:manifest', payload: rawB, codec: 'zstd' },
    ],
  });
  const header = parsePackHeader(built.binary);
  assert(header.chunks.every((c) => c.codec === 'zstd'), 'codec byte must be zstd (1)');
  assert(header.chunks[0].sizeCompressed < header.chunks[0].sizeRaw, 'zstd must shrink repetitive payloads');
  assert(Buffer.from(readChunkPayload(built.binary, header.chunks[0])).equals(rawA), 'chunk A decompresses exactly');
  assert(Buffer.from(readChunkPayload(built.binary, header.chunks[1])).equals(rawB), 'chunk B decompresses exactly');
  const integrityZstd = verifyPackPayloads(built.binary);
  assert(
    built.sidecar.header.zstd.checksum === `xxh64:${integrityZstd.payloadXxh64Hex}`,
    'sidecar checksum equals recomputed raw-payload xxh64',
  );
  console.log('  ok   zstd build -> parse -> decompress -> xxh64 integrity');
} catch (e) {
  failures++;
  console.error(`  FAIL zstd round-trip: ${e.message}`);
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
