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
  BUILDINGS_PBF_CHUNK_ID,
} from './tile.pipeline.mjs';
import { buildSyntheticPbf } from './tile.pbf.fixture.mjs';
import { parsePackHeader } from './pack.package.mjs';

const CREATED = '2026-12-28T00:00:00Z';

test('pipeline builds a deterministic two-chunk fixture pack', () => {
  const first = buildStrasbourgFixturePack({ createdUtc: CREATED });
  const second = buildStrasbourgFixturePack({ createdUtc: CREATED });
  assert.ok(first.pack.binary.equals(second.pack.binary), 'same input → identical binary');

  assert.equal(first.buildings.length, 3);
  assert.equal(first.manifest.magic, 'FRTL');
  assert.equal(first.sourceKind, 'geojson');
  assert.equal(first.pbfStats, null);
  assert.deepEqual(
    first.pack.sidecar.chunks.map((c) => c.id),
    [TILE_MANIFEST_CHUNK_ID, BUILDINGS_GEOJSON_CHUNK_ID],
  );

  const parsed = parsePackHeader(first.pack.binary);
  assert.equal(parsed.packId, FIXTURE_PACK_ID);
  assert.equal(parsed.chunkCount, 2);
});

test('pbfBytes path: synthetic PBF ingest produces manifest + pbf chunk pack', () => {
  const pbfBytes = buildSyntheticPbf();
  const built = buildStrasbourgFixturePack({ createdUtc: CREATED, pbfBytes });
  assert.equal(built.sourceKind, 'pbf');
  assert.equal(built.pbfStats.buildings, 2);
  assert.deepEqual(built.buildings.map((b) => b.id), ['osm:201', 'osm:202']);
  assert.equal(built.manifest.buildings.length, 2);
  assert.deepEqual(
    built.pack.sidecar.chunks.map((c) => c.id),
    [TILE_MANIFEST_CHUNK_ID, BUILDINGS_PBF_CHUNK_ID],
  );
  const parsed = parsePackHeader(built.pack.binary);
  assert.equal(parsed.packId, FIXTURE_PACK_ID);
  assert.equal(parsed.chunkCount, 2);

  // Deterministic for a fixed createdUtc, and bbox-filterable.
  const again = buildStrasbourgFixturePack({ createdUtc: CREATED, pbfBytes });
  assert.ok(built.pack.binary.equals(again.pack.binary));
  const filtered = buildStrasbourgFixturePack({
    createdUtc: CREATED,
    pbfBytes,
    bbox: { minLon: 7.751, maxLon: 7.7525, minLat: 48.584, maxLat: 48.5855 },
  });
  assert.deepEqual(filtered.buildings.map((b) => b.id), ['osm:201']);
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
