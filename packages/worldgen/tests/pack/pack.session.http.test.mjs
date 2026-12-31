import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStaticServer } from '../../../../tools/scripts/serve-static.mjs';
import {
  buildSyntheticMultiTilePack,
  MULTI_TILE_MANIFEST_CHUNK_ID,
} from '../../src/tile/tile.multi.fixture.mjs';
import { createPackSessionState, stepPackSession } from '../../src/pack/pack.session.mjs';

async function withMultiTileServer(tileCount, run) {
  const dir = await mkdtemp(join(tmpdir(), 'erw-session-http-'));
  const fixture = buildSyntheticMultiTilePack({ tileCount });
  await writeFile(join(dir, 'multi-tile.frpak'), fixture.pack.binary);
  const server = createStaticServer(dir);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/multi-tile.frpak`;
  try {
    return await run({ url, ...fixture });
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
}

test('stepPackSession streams multi-tile zstd/none chunks over real HTTP 206 with pinned eviction', async () => {
  await withMultiTileServer(6, async ({ url, summary, payloads }) => {
    const pinned = [MULTI_TILE_MANIFEST_CHUNK_ID];
    const step1 = await stepPackSession({
      url,
      summary,
      state: createPackSessionState(),
      requestedChunkIds: [MULTI_TILE_MANIFEST_CHUNK_ID, 'multi-tile:tile-0', 'multi-tile:tile-1'],
      pinnedChunkIds: pinned,
      budgetOptions: { maxResidentChunks: 3 },
    });

    assert.equal(step1.state.seq, 1);
    assert.deepEqual(step1.requests.map((r) => r.status), [206]);
    assert.deepEqual(Buffer.from(step1.state.residentChunks.get('multi-tile:tile-0')), payloads.get('multi-tile:tile-0'));
    assert.deepEqual(Buffer.from(step1.state.residentChunks.get('multi-tile:tile-1')), payloads.get('multi-tile:tile-1'));

    // Touch tile-0 so tile-1 becomes the oldest unpinned chunk before tile-2 enters.
    const step2 = await stepPackSession({
      url,
      summary,
      state: step1.state,
      requestedChunkIds: ['multi-tile:tile-0'],
      pinnedChunkIds: pinned,
      budgetOptions: { maxResidentChunks: 3 },
    });
    assert.equal(step2.requests.length, 0);
    assert.deepEqual(step2.fetched, []);

    const step3 = await stepPackSession({
      url,
      summary,
      state: step2.state,
      requestedChunkIds: ['multi-tile:tile-2', 'multi-tile:tile-5'],
      pinnedChunkIds: pinned,
      budgetOptions: { maxResidentChunks: 3 },
    });

    assert.equal(step3.state.seq, 3);
    assert.deepEqual(step3.requests.map((r) => r.status), [206, 206]);
    assert.deepEqual(step3.evicted, ['multi-tile:tile-1', 'multi-tile:tile-0']);
    assert.equal(step3.state.residentChunks.has(MULTI_TILE_MANIFEST_CHUNK_ID), true);
    assert.deepEqual(Buffer.from(step3.state.residentChunks.get('multi-tile:tile-2')), payloads.get('multi-tile:tile-2'));
    assert.deepEqual(Buffer.from(step3.state.residentChunks.get('multi-tile:tile-5')), payloads.get('multi-tile:tile-5'));
  });
});

test('stepPackSession bridges gaps over HTTP 206 and enforces byte budget before refetching', async () => {
  await withMultiTileServer(4, async ({ url, summary, payloads }) => {
    const step1 = await stepPackSession({
      url,
      summary,
      state: createPackSessionState(),
      requestedChunkIds: ['multi-tile:tile-0', 'multi-tile:tile-2', 'multi-tile:tile-3'],
      rangeOptions: { mergeGapBytes: 10_000_000 },
    });

    assert.equal(step1.plan.ranges.length, 1);
    assert.deepEqual(step1.requests.map((r) => r.status), [206]);
    for (const id of ['multi-tile:tile-0', 'multi-tile:tile-2', 'multi-tile:tile-3']) {
      assert.deepEqual(Buffer.from(step1.state.residentChunks.get(id)), payloads.get(id));
    }

    let fetchHits = 0;
    const countingFetch = (u, init) => {
      fetchHits++;
      return fetch(u, init);
    };
    await assert.rejects(
      () => stepPackSession({
        url,
        summary,
        state: step1.state,
        requestedChunkIds: ['multi-tile:tile-1'],
        pinnedChunkIds: ['multi-tile:tile-0', 'multi-tile:tile-2', 'multi-tile:tile-3'],
        budgetOptions: { maxResidentBytes: 16 },
        fetchImpl: countingFetch,
      }),
      /maxResidentBytes/,
    );
    assert.equal(fetchHits, 0);
  });
});
