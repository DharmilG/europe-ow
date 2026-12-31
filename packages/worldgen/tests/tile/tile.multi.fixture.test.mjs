import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSyntheticMultiTilePack,
  multiTileChunkId,
  MULTI_TILE_MANIFEST_CHUNK_ID,
} from '../../src/tile/tile.multi.fixture.mjs';
import { fetchPlannedChunks } from '../../src/pack/pack.fetch.mjs';

function rangeAwareServer(bytes) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const header = init.headers.Range;
    calls.push({ url, header });
    const match = /^bytes=(\d+)-(\d+)$/.exec(header);
    const start = Number(match[1]);
    const end = Number(match[2]);
    const body = Uint8Array.from(bytes.subarray(start, end + 1));
    return {
      status: 206,
      headers: {
        get: (name) => (name.toLowerCase() === 'content-range' ? `bytes ${start}-${end}/${bytes.length}` : null),
      },
      arrayBuffer: async () => body.buffer,
    };
  };
  return { calls, fetchImpl };
}

test('builds a deterministic multi-tile pack with alternating codecs', () => {
  const first = buildSyntheticMultiTilePack();
  const second = buildSyntheticMultiTilePack();
  assert.ok(first.pack.binary.equals(second.pack.binary), 'same input → identical binary');
  assert.equal(first.summary.packId, 'multi-tile-test');
  assert.deepEqual(first.tileChunkIds, [0, 1, 2, 3].map(multiTileChunkId));
  assert.deepEqual(
    first.summary.chunks.map((c) => [c.id, c.codec]),
    [
      [MULTI_TILE_MANIFEST_CHUNK_ID, 'none'],
      ['multi-tile:tile-0', 'zstd'],
      ['multi-tile:tile-1', 'none'],
      ['multi-tile:tile-2', 'zstd'],
      ['multi-tile:tile-3', 'none'],
    ],
  );
  assert.throws(() => buildSyntheticMultiTilePack({ tileCount: 0 }), /tileCount/);
  assert.throws(() => buildSyntheticMultiTilePack({ tileCount: 65 }), /tileCount/);
});

test('fetches a planned multi-range subset over 206 and decodes zstd+none', async () => {
  const { pack, summary, payloads } = buildSyntheticMultiTilePack();
  const server = rangeAwareServer(pack.binary);

  const result = await fetchPlannedChunks({
    url: 'https://example.invalid/multi-tile-test.frpak',
    summary,
    chunkIds: ['multi-tile:tile-3', 'multi-tile:tile-1'],
    fetchImpl: server.fetchImpl,
  });

  assert.equal(result.plan.ranges.length, 2);
  assert.deepEqual(result.requests.map((r) => r.status), [206, 206]);
  assert.deepEqual(result.plan.ranges.flatMap((r) => r.chunkIds), ['multi-tile:tile-1', 'multi-tile:tile-3']);
  assert.deepEqual(Buffer.from(result.chunks.get('multi-tile:tile-1')), payloads.get('multi-tile:tile-1'));
  assert.deepEqual(Buffer.from(result.chunks.get('multi-tile:tile-3')), payloads.get('multi-tile:tile-3'));
});

test('gap-bridging collapses all tiles into one range; bounds reject pre-fetch', async () => {
  const { pack, summary, tileChunkIds, payloads } = buildSyntheticMultiTilePack();
  const server = rangeAwareServer(pack.binary);
  const url = 'https://example.invalid/multi-tile-test.frpak';

  const merged = await fetchPlannedChunks({
    url,
    summary,
    chunkIds: tileChunkIds,
    options: { mergeGapBytes: 10_000_000 },
    fetchImpl: server.fetchImpl,
  });
  assert.equal(merged.plan.ranges.length, 1);
  assert.equal(server.calls.length, 1);
  for (const id of tileChunkIds) {
    assert.deepEqual(Buffer.from(merged.chunks.get(id)), payloads.get(id));
  }

  const callsBefore = server.calls.length;
  await assert.rejects(
    () => fetchPlannedChunks({
      url,
      summary,
      chunkIds: ['multi-tile:tile-0', 'multi-tile:tile-2'],
      options: { maxRanges: 1 },
      fetchImpl: server.fetchImpl,
    }),
    /exceeds maxRanges/,
  );
  assert.equal(server.calls.length, callsBefore, 'bound breach must not issue requests');
});
