import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSyntheticMultiTilePack } from '../../src/tile/tile.multi.fixture.mjs';
import { planChunkEviction } from '../../src/pack/pack.budget.mjs';

test('evicts oldest unpinned chunks deterministically to satisfy maxResidentChunks', () => {
  const { summary } = buildSyntheticMultiTilePack({ tileCount: 4 });
  const plan = planChunkEviction(summary, {
    residentChunkIds: ['multi-tile:tile-0', 'multi-tile:tile-1', 'multi-tile:tile-2'],
    requestedChunkIds: ['multi-tile:tile-3'],
    pinnedChunkIds: ['multi-tile:tile-0'],
    lastUsedSeq: { 'multi-tile:tile-0': 1, 'multi-tile:tile-1': 5, 'multi-tile:tile-2': 5 },
    maxResidentChunks: 2,
  });

  assert.deepEqual(plan.toFetch, ['multi-tile:tile-3']);
  assert.deepEqual(plan.evicted, ['multi-tile:tile-1', 'multi-tile:tile-2']);
  assert.deepEqual(plan.resident, ['multi-tile:tile-0', 'multi-tile:tile-3']);
  assert.equal(plan.chunkCount, 2);
});

test('evicts to satisfy maxResidentBytes and preserves already-resident requests', () => {
  const { summary } = buildSyntheticMultiTilePack({ tileCount: 4 });
  const size = (id) => summary.chunks.find((c) => c.id === id).sizeCompressed;
  const maxResidentBytes = size('multi-tile:tile-3') + size('multi-tile:tile-2');

  const plan = planChunkEviction(summary, {
    residentChunkIds: ['multi-tile:tile-0', 'multi-tile:tile-1', 'multi-tile:tile-2'],
    requestedChunkIds: ['multi-tile:tile-2', 'multi-tile:tile-3'],
    lastUsedSeq: { 'multi-tile:tile-0': 2, 'multi-tile:tile-1': 1, 'multi-tile:tile-2': 3 },
    maxResidentBytes,
  });

  assert.deepEqual(plan.toFetch, ['multi-tile:tile-3']);
  assert.deepEqual(plan.evicted, ['multi-tile:tile-1', 'multi-tile:tile-0']);
  assert.ok(plan.totalBytes <= maxResidentBytes);
  assert.deepEqual(plan.resident, ['multi-tile:tile-2', 'multi-tile:tile-3']);
});

test('rejects unsatisfiable budgets and unknown chunk ids loudly', () => {
  const { summary } = buildSyntheticMultiTilePack({ tileCount: 2 });
  assert.throws(
    () => planChunkEviction(summary, {
      residentChunkIds: ['multi-tile:tile-0'],
      pinnedChunkIds: ['multi-tile:tile-0'],
      requestedChunkIds: ['multi-tile:tile-1'],
      maxResidentChunks: 1,
    }),
    /maxResidentChunks/,
  );
  assert.throws(
    () => planChunkEviction(summary, {
      requestedChunkIds: ['multi-tile:tile-0'],
      maxResidentBytes: 1,
    }),
    /maxResidentBytes/,
  );
  assert.throws(
    () => planChunkEviction(summary, { requestedChunkIds: ['multi-tile:missing'] }),
    /unknown chunk id/,
  );
  assert.throws(
    () => planChunkEviction(summary, { maxResidentChunks: 0 }),
    /maxResidentChunks/,
  );
});
