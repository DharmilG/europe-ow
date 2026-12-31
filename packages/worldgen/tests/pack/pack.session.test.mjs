import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSyntheticMultiTilePack } from '../../src/tile/tile.multi.fixture.mjs';
import { createPackSessionState, stepPackSession } from '../../src/pack/pack.session.mjs';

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

test('fetches missing chunks across zstd/none, skips resident hits, and evicts deterministically', async () => {
  const { pack, summary, payloads } = buildSyntheticMultiTilePack({ tileCount: 4 });
  const server = rangeAwareServer(pack.binary);
  const url = 'https://example.invalid/multi-tile-test.frpak';

  const step1 = await stepPackSession({
    url,
    summary,
    state: createPackSessionState(),
    requestedChunkIds: ['multi-tile:tile-0', 'multi-tile:tile-1'],
    budgetOptions: { maxResidentChunks: 2 },
    fetchImpl: server.fetchImpl,
  });

  assert.equal(step1.state.seq, 1);
  assert.deepEqual(step1.fetched, ['multi-tile:tile-0', 'multi-tile:tile-1']);
  assert.deepEqual(step1.evicted, []);
  assert.deepEqual(Buffer.from(step1.state.residentChunks.get('multi-tile:tile-0')), payloads.get('multi-tile:tile-0'));
  assert.deepEqual(Buffer.from(step1.state.residentChunks.get('multi-tile:tile-1')), payloads.get('multi-tile:tile-1'));

  const callsAfterStep1 = server.calls.length;
  const step2 = await stepPackSession({
    url,
    summary,
    state: step1.state,
    requestedChunkIds: ['multi-tile:tile-1'],
    budgetOptions: { maxResidentChunks: 2 },
    fetchImpl: server.fetchImpl,
  });

  assert.equal(step2.state.seq, 2);
  assert.deepEqual(step2.fetched, []);
  assert.equal(step2.plan, null);
  assert.equal(server.calls.length, callsAfterStep1, 'resident hit must not refetch');
  assert.equal(step2.state.lastUsedSeq['multi-tile:tile-1'], 2);

  const step3 = await stepPackSession({
    url,
    summary,
    state: step2.state,
    requestedChunkIds: ['multi-tile:tile-2'],
    budgetOptions: { maxResidentChunks: 2 },
    fetchImpl: server.fetchImpl,
  });

  assert.equal(step3.state.seq, 3);
  assert.deepEqual(step3.fetched, ['multi-tile:tile-2']);
  assert.deepEqual(step3.evicted, ['multi-tile:tile-0']);
  assert.equal(step3.state.residentChunks.has('multi-tile:tile-0'), false);
  assert.deepEqual(Buffer.from(step3.state.residentChunks.get('multi-tile:tile-2')), payloads.get('multi-tile:tile-2'));
  assert.equal(step1.state.residentChunks.size, 2, 'prior session state stays unmutated');
});

test('enforces budget and range limits before issuing requests', async () => {
  const { pack, summary } = buildSyntheticMultiTilePack({ tileCount: 3 });
  const server = rangeAwareServer(pack.binary);
  const url = 'https://example.invalid/multi-tile-test.frpak';

  const seeded = await stepPackSession({
    url,
    summary,
    requestedChunkIds: ['multi-tile:tile-0'],
    fetchImpl: server.fetchImpl,
  });
  const callsBefore = server.calls.length;

  await assert.rejects(
    () => stepPackSession({
      url,
      summary,
      state: seeded.state,
      requestedChunkIds: ['multi-tile:tile-1'],
      pinnedChunkIds: ['multi-tile:tile-0'],
      budgetOptions: { maxResidentChunks: 1 },
      fetchImpl: server.fetchImpl,
    }),
    /maxResidentChunks/,
  );
  assert.equal(server.calls.length, callsBefore, 'budget breach must not fetch');

  await assert.rejects(
    () => stepPackSession({
      url,
      summary,
      state: createPackSessionState(),
      requestedChunkIds: ['multi-tile:tile-0', 'multi-tile:tile-2'],
      rangeOptions: { maxRanges: 1 },
      fetchImpl: server.fetchImpl,
    }),
    /maxRanges/,
  );
  assert.equal(server.calls.length, callsBefore, 'range breach must not fetch');
});
