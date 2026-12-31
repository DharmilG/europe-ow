import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildStrasbourgFixturePack } from '../../src/tile/tile.pipeline.mjs';
import { STRASBOURG_FIXTURE_GEOJSON } from '../../src/tile/tile.fixture.mjs';
import { parsePackManifest, extractChunkPayload, zstdDecoderAvailable } from '../../src/pack/pack.read.mjs';
import { buildPack } from '../../src/pack/pack.package.mjs';

const sidecar = () =>
  structuredClone(
    buildStrasbourgFixturePack({ createdUtc: '2026-12-28T00:00:00Z' }).pack.sidecar,
  );

test('parses the emitted Strasbourg fixture sidecar', () => {
  const summary = parsePackManifest(sidecar());
  assert.equal(summary.packId, 'strasbourg-fix');
  assert.equal(summary.chunkCount, 2);
  assert.equal(summary.chunks.length, 2);
  assert.ok(summary.byteLength > summary.indexOffset);
  assert.deepEqual(
    summary.chunks.map((c) => c.id),
    ['strasbourg:tile-manifest', 'strasbourg:buildings-geojson'],
  );
});

test('rejects invariant breaks loudly', () => {
  const badMagic = sidecar();
  badMagic.magic = 'NOPE';
  assert.throws(() => parsePackManifest(badMagic), /bad pack manifest magic/);

  const badCount = sidecar();
  badCount.header.chunkCount = 99;
  assert.throws(() => parsePackManifest(badCount), /chunk count mismatch/);

  const outOfBounds = sidecar();
  outOfBounds.chunks[0].offset = outOfBounds.header.byteLength + 1;
  assert.throws(() => parsePackManifest(outOfBounds), /extends beyond/);

  const overlapping = sidecar();
  overlapping.chunks[1].offset = overlapping.chunks[0].offset;
  assert.throws(() => parsePackManifest(overlapping), /overlap or are unsorted/);

  const badIndex = sidecar();
  badIndex.index.count = 7;
  assert.throws(() => parsePackManifest(badIndex), /index count mismatch/);
});

test('extractChunkPayload decodes the emitted zstd fixture manifest and bounds-checks', () => {
  const built = buildStrasbourgFixturePack({ createdUtc: '2026-12-28T00:00:00Z' });
  const summary = parsePackManifest(built.pack.sidecar);
  const manifestChunk = summary.chunks[0];
  assert.equal(manifestChunk.codec, 'zstd');
  const payload = extractChunkPayload(built.pack.binary, manifestChunk);
  const decoded = JSON.parse(new TextDecoder().decode(payload));
  assert.equal(decoded.magic, 'FRTL');

  const outOfBounds = { ...manifestChunk, offset: summary.byteLength - 1 };
  assert.throws(() => extractChunkPayload(built.pack.binary, outOfBounds), /out of bounds/);

  assert.throws(
    () => extractChunkPayload(new Uint8Array(16), { offset: 0, sizeCompressed: 1, sizeRaw: 1, codec: 'zstd' }),
    /codec zstd chunk failed to decode/,
  );
});

test('extractChunkPayload round-trips a built zstd pack (none slices stay exact)', () => {
  const result = buildPack({
    packId: 'extract01',
    createdUtc: '2026-12-28T00:00:00Z',
    chunks: [{ id: 'extract:chunk', payload: Buffer.from('extract-me'), codec: 'none' }],
  });
  const summary = parsePackManifest(result.sidecar);
  const payload = extractChunkPayload(result.binary, summary.chunks[0]);
  assert.equal(new TextDecoder().decode(payload), 'extract-me');
});

test('extractChunkPayload decompresses codec-zstd chunks in portable (browser) mode', () => {
  const rawA = Buffer.from('strasbourg-market-zstd-'.repeat(200));
  const rawB = Buffer.from(JSON.stringify(STRASBOURG_FIXTURE_GEOJSON), 'utf8');
  const result = buildPack({
    packId: 'extractzstd01',
    createdUtc: '2026-12-28T00:00:00Z',
    chunks: [
      { id: 'zstd:payload-a', payload: rawA, codec: 'zstd' },
      { id: 'zstd:manifest', payload: rawB, codec: 'zstd' },
    ],
  });
  assert.equal(zstdDecoderAvailable(), true);
  const summary = parsePackManifest(result.sidecar);
  assert.equal(
    Buffer.from(extractChunkPayload(result.binary, summary.chunks[0])).equals(rawA),
    true,
  );
  assert.equal(
    Buffer.from(extractChunkPayload(result.binary, summary.chunks[1])).equals(rawB),
    true,
  );
});

test('extractChunkPayload rejects corrupt zstd frames explicitly', () => {
  const result = buildPack({
    packId: 'extractcorrupt01',
    createdUtc: '2026-12-28T00:00:00Z',
    chunks: [{ id: 'zstd:corrupt', payload: Buffer.from('payload-bytes-'.repeat(20)), codec: 'zstd' }],
  });
  const summary = parsePackManifest(result.sidecar);
  const corrupted = Uint8Array.from(result.binary);
  corrupted.set([0x00, 0xff, 0x13], summary.chunks[0].offset);
  assert.throws(
    () => extractChunkPayload(corrupted, summary.chunks[0]),
    /zstd/,
  );
});
