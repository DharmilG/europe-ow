import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MULTI_TILE_MANIFEST_CHUNK_ID } from '../../src/tile/tile.multi.fixture.mjs';
import { runMultiTileManifestSession } from '../../src/pack/pack.manifest.mjs';

test('runMultiTileManifestSession is deterministic and tracks fetch/eviction counts', async () => {
  const first = await runMultiTileManifestSession({ tileCount: 4, maxResidentChunks: 3 });
  const second = await runMultiTileManifestSession({ tileCount: 4, maxResidentChunks: 3 });

  assert.deepEqual(first, second);
  assert.equal(first.packId, 'multi-tile-test');
  assert.equal(first.pinnedChunkId, MULTI_TILE_MANIFEST_CHUNK_ID);
  assert.equal(first.pinnedRetained, true);
  assert.equal(first.totalFetched, 5);
  assert.equal(first.totalEvicted, 2);
  assert.deepEqual(first.steps.map((s) => s.evicted), [
    [],
    [],
    ['multi-tile:tile-0'],
    ['multi-tile:tile-1'],
  ]);
  assert.deepEqual(first.finalResident, [
    MULTI_TILE_MANIFEST_CHUNK_ID,
    'multi-tile:tile-2',
    'multi-tile:tile-3',
  ]);
});

test('runMultiTileManifestSession retains pinned manifest even under tight chunk budget', async () => {
  const report = await runMultiTileManifestSession({ tileCount: 3, maxResidentChunks: 2 });
  assert.equal(report.pinnedRetained, true);
  assert.ok(report.steps.every((s) => s.pinnedRetained && s.residentCount <= 2));
  assert.equal(report.totalFetched, 4);
  assert.equal(report.totalEvicted, 2);
  assert.deepEqual(report.finalResident, [MULTI_TILE_MANIFEST_CHUNK_ID, 'multi-tile:tile-2']);
});
