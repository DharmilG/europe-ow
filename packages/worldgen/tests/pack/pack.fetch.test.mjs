import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPack } from '../../src/pack/pack.package.mjs';
import { parsePackManifest } from '../../src/pack/pack.read.mjs';
import { planChunkRanges } from '../../src/pack/pack.plan.mjs';
import { fetchPlannedChunks, slicePlannedChunks } from '../../src/pack/pack.fetch.mjs';

const PAYLOADS = {
  'tile:a': Buffer.from('alpha-'.repeat(120)),
  'tile:b': Buffer.from('bravo-'.repeat(120)),
  'tile:c': Buffer.from('charlie-'.repeat(120)),
};

function multiTilePack() {
  const built = buildPack({
    packId: 'rangefetch01',
    createdUtc: '2026-12-28T00:00:00Z',
    chunks: [
      { id: 'tile:a', payload: PAYLOADS['tile:a'], codec: 'zstd' },
      { id: 'tile:b', payload: PAYLOADS['tile:b'], codec: 'none' },
      { id: 'tile:c', payload: PAYLOADS['tile:c'], codec: 'zstd' },
    ],
  });
  return { binary: built.binary, summary: parsePackManifest(built.sidecar) };
}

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

function fullPackServer(bytes) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, header: init.headers.Range });
    return {
      status: 200,
      headers: { get: () => null },
      arrayBuffer: async () => Uint8Array.from(bytes).buffer,
    };
  };
  return { calls, fetchImpl };
}

test('fetches a deterministic multi-range plan and decodes zstd+none chunks', async () => {
  const { binary, summary } = multiTilePack();
  const server = rangeAwareServer(binary);

  const result = await fetchPlannedChunks({
    url: 'https://example.invalid/rangefetch01.frpak',
    summary,
    chunkIds: ['tile:c', 'tile:a'],
    fetchImpl: server.fetchImpl,
  });

  assert.equal(result.plan.ranges.length, 2);
  assert.equal(result.plan.chunkCount, 2);
  const [first, second] = summary.chunks.filter((c) => c.id !== 'tile:b');
  assert.deepEqual(result.plan.ranges[0].chunkIds, ['tile:a']);
  assert.deepEqual(result.plan.ranges[1].chunkIds, ['tile:c']);
  assert.deepEqual(
    server.calls.map((c) => c.header),
    [`bytes=${first.offset}-${first.offset + first.sizeCompressed - 1}`, `bytes=${second.offset}-${second.offset + second.sizeCompressed - 1}`],
  );
  assert.deepEqual(result.requests.map((r) => r.status), [206, 206]);
  assert.deepEqual(Buffer.from(result.chunks.get('tile:a')), PAYLOADS['tile:a']);
  assert.deepEqual(Buffer.from(result.chunks.get('tile:c')), PAYLOADS['tile:c']);

  // Determinism: an identical second run issues identical requests.
  const again = rangeAwareServer(binary);
  await fetchPlannedChunks({
    url: 'https://example.invalid/rangefetch01.frpak',
    summary,
    chunkIds: ['tile:c', 'tile:a'],
    fetchImpl: again.fetchImpl,
  });
  assert.deepEqual(again.calls, server.calls);
});

test('falls back to a validated full-pack 200 and slices locally', async () => {
  const { binary, summary } = multiTilePack();
  const server = fullPackServer(binary);

  const result = await fetchPlannedChunks({
    url: 'https://example.invalid/rangefetch01.frpak',
    summary,
    chunkIds: ['tile:a', 'tile:c'],
    fetchImpl: server.fetchImpl,
  });

  assert.deepEqual(result.requests.map((r) => r.status), [200]);
  assert.equal(server.calls.length, 1);
  assert.deepEqual(Buffer.from(result.chunks.get('tile:a')), PAYLOADS['tile:a']);
  assert.deepEqual(Buffer.from(result.chunks.get('tile:c')), PAYLOADS['tile:c']);
});

test('bridges chunk gaps into a single request when mergeGapBytes allows', async () => {
  const { binary, summary } = multiTilePack();
  const server = rangeAwareServer(binary);

  const result = await fetchPlannedChunks({
    url: 'https://example.invalid/rangefetch01.frpak',
    summary,
    chunkIds: ['tile:a', 'tile:b', 'tile:c'],
    options: { mergeGapBytes: 10_000_000 },
    fetchImpl: server.fetchImpl,
  });

  assert.equal(result.plan.ranges.length, 1);
  assert.equal(server.calls.length, 1);
  assert.deepEqual(result.requests.map((r) => r.status), [206]);
  const first = summary.chunks[0];
  const last = summary.chunks[2];
  assert.equal(
    server.calls[0].header,
    `bytes=${first.offset}-${last.offset + last.sizeCompressed - 1}`,
  );
  assert.deepEqual(Buffer.from(result.chunks.get('tile:b')), PAYLOADS['tile:b']);
});

test('rejects mismatched 206 responses, truncation, and HTTP errors', async () => {
  const { binary, summary } = multiTilePack();
  const url = 'https://example.invalid/rangefetch01.frpak';
  const chunkA = summary.chunks[0];

  const wrongRangeFetch = async () => ({
    status: 206,
    headers: { get: () => `bytes 0-9/${binary.length}` },
    arrayBuffer: async () => new ArrayBuffer(10),
  });
  await assert.rejects(
    () => fetchPlannedChunks({ url, summary, chunkIds: ['tile:a'], fetchImpl: wrongRangeFetch }),
    /does not match requested/,
  );

  const noHeaderFetch = async () => ({
    status: 206,
    headers: { get: () => null },
    arrayBuffer: async () => new ArrayBuffer(chunkA.sizeCompressed),
  });
  await assert.rejects(
    () => fetchPlannedChunks({ url, summary, chunkIds: ['tile:a'], fetchImpl: noHeaderFetch }),
    /missing Content-Range/,
  );

  const truncatedFetch = async () => ({
    status: 206,
    headers: {
      get: () => `bytes ${chunkA.offset}-${chunkA.offset + chunkA.sizeCompressed - 1}/${binary.length}`,
    },
    arrayBuffer: async () => new ArrayBuffer(4),
  });
  await assert.rejects(
    () => fetchPlannedChunks({ url, summary, chunkIds: ['tile:a'], fetchImpl: truncatedFetch }),
    /expected \d+$/,
  );

  const errorFetch = async () => ({
    status: 500,
    headers: { get: () => null },
    arrayBuffer: async () => new ArrayBuffer(0),
  });
  await assert.rejects(
    () => fetchPlannedChunks({ url, summary, chunkIds: ['tile:a'], fetchImpl: errorFetch }),
    /HTTP 500/,
  );
});

test('rejects a short 200 body and bound-breaching plans before fetching', async () => {
  const { binary, summary } = multiTilePack();
  const url = 'https://example.invalid/rangefetch01.frpak';

  const shortFetch = async () => ({
    status: 200,
    headers: { get: () => null },
    arrayBuffer: async () => Uint8Array.from(binary.subarray(0, 32)).buffer,
  });
  await assert.rejects(
    () => fetchPlannedChunks({ url, summary, chunkIds: ['tile:a'], fetchImpl: shortFetch }),
    /expected byteLength/,
  );

  let calls = 0;
  const countingFetch = async () => {
    calls++;
    throw new Error('must not be called');
  };
  await assert.rejects(
    () => fetchPlannedChunks({
      url,
      summary,
      chunkIds: ['tile:a', 'tile:c'],
      options: { maxRanges: 1 },
      fetchImpl: countingFetch,
    }),
    /exceeds maxRanges/,
  );
  assert.equal(calls, 0);
});

test('slicePlannedChunks validates window lengths before decoding', () => {
  const { binary, summary } = multiTilePack();
  const plan = planChunkRanges(summary, ['tile:a', 'tile:b']);
  const windows = plan.ranges.map((range) => binary.subarray(range.start, range.end));
  const chunks = slicePlannedChunks(summary, plan, windows);
  assert.deepEqual(Buffer.from(chunks.get('tile:b')), PAYLOADS['tile:b']);

  const shortWindow = Uint8Array.from(windows[0].subarray(0, windows[0].length - 2));
  assert.throws(
    () => slicePlannedChunks(summary, plan, [shortWindow, ...windows.slice(1)]),
    /expected \d+$/,
  );
});
