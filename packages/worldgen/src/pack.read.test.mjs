import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildStrasbourgFixturePack } from './tile.pipeline.mjs';
import { parsePackManifest } from './pack.read.mjs';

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
