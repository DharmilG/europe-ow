import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildStrasbourgFixturePack,
  writeStrasbourgFixturePack,
  FIXTURE_PACK_ID,
  TILE_MANIFEST_CHUNK_ID,
  BUILDINGS_GEOJSON_CHUNK_ID,
} from './tile.pipeline.mjs';
import { parsePackHeader } from './pack.package.mjs';

const CREATED = '2026-12-28T00:00:00Z';

test('pipeline builds a deterministic two-chunk fixture pack', () => {
  const first = buildStrasbourgFixturePack({ createdUtc: CREATED });
  const second = buildStrasbourgFixturePack({ createdUtc: CREATED });
  assert.ok(first.pack.binary.equals(second.pack.binary), 'same input → identical binary');

  assert.equal(first.buildings.length, 3);
  assert.equal(first.manifest.magic, 'FRTL');
  assert.deepEqual(
    first.pack.sidecar.chunks.map((c) => c.id),
    [TILE_MANIFEST_CHUNK_ID, BUILDINGS_GEOJSON_CHUNK_ID],
  );

  const parsed = parsePackHeader(first.pack.binary);
  assert.equal(parsed.packId, FIXTURE_PACK_ID);
  assert.equal(parsed.chunkCount, 2);
});

test('writeStrasbourgFixturePack writes parseable artifacts to disk', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'erw-fixture-pack-'));
  try {
    const { binaryPath, sidecarPath, manifest } = await writeStrasbourgFixturePack({
      outDir: dir,
      createdUtc: CREATED,
    });
    const binary = await readFile(binaryPath);
    const sidecar = JSON.parse(await readFile(sidecarPath, 'utf8'));
    assert.equal(binary.length, sidecar.header.byteLength);
    const parsed = parsePackHeader(binary);
    // The manifest chunk payload round-trips back to the same tiles.
    const manifestChunk = sidecar.chunks.find((c) => c.id === TILE_MANIFEST_CHUNK_ID);
    const payload = JSON.parse(
      binary.subarray(manifestChunk.offset, manifestChunk.offset + manifestChunk.sizeRaw).toString('utf8'),
    );
    assert.deepEqual(payload, manifest);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
