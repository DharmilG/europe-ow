import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runMultiTileManifestSession } from '../../../packages/worldgen/src/pack/pack.manifest.mjs';
import {
  createMultiTilePreviewState,
  formatMultiTilePreview,
  stepMultiTilePreview,
} from '../src/shell/multitile.preview.ts';

test('stepMultiTilePreview matches worldgen manifest session fetched/evicted counts', async () => {
  const reference = await runMultiTileManifestSession({ tileCount: 4, maxResidentChunks: 3 });
  let state = createMultiTilePreviewState(3);
  assert.equal(formatMultiTilePreview(state), 'multi-tile idle (opt-in)');

  for (const step of reference.steps) {
    state = stepMultiTilePreview(state);
    assert.deepEqual(state.lastFetched, step.fetched);
    assert.deepEqual(state.lastEvicted, step.evicted);
    assert.equal(state.resident.length, step.residentCount);
  }
  assert.equal(state.totalFetched, reference.totalFetched);
  assert.equal(state.totalEvicted, reference.totalEvicted);
  assert.equal(
    formatMultiTilePreview(state),
    'multi-tile step 4 · fetched 5 · resident 3/3 · evicted 2',
  );
});
