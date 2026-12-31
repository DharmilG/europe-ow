import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStaticServer, parseRangeHeader } from './serve-static.mjs';
import { buildPack } from '../../packages/worldgen/src/pack/pack.package.mjs';
import { parsePackManifest } from '../../packages/worldgen/src/pack/pack.read.mjs';
import { fetchPlannedChunks } from '../../packages/worldgen/src/pack/pack.fetch.mjs';

const PAYLOADS = {
  'tile:a': Buffer.from('alpha-'.repeat(120)),
  'tile:b': Buffer.from('bravo-'.repeat(120)),
  'tile:c': Buffer.from('charlie-'.repeat(120)),
};

function multiTilePack() {
  const built = buildPack({
    packId: 'rangehttp01',
    createdUtc: '2026-12-28T00:00:00Z',
    chunks: [
      { id: 'tile:a', payload: PAYLOADS['tile:a'], codec: 'zstd' },
      { id: 'tile:b', payload: PAYLOADS['tile:b'], codec: 'none' },
      { id: 'tile:c', payload: PAYLOADS['tile:c'], codec: 'zstd' },
    ],
  });
  return { binary: built.binary, summary: parsePackManifest(built.sidecar) };
}

async function withRangeServer(run) {
  const dir = await mkdtemp(join(tmpdir(), 'erw-range-server-'));
  const { binary, summary } = multiTilePack();
  await writeFile(join(dir, 'range-test.frpak'), binary);
  const server = createStaticServer(dir);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/range-test.frpak`;
  try {
    return await run({ url, binary, summary });
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
}

test('parseRangeHeader handles bounded, open, suffix, and invalid forms', () => {
  assert.deepEqual(parseRangeHeader('bytes=10-19', 100), { start: 10, end: 19 });
  assert.deepEqual(parseRangeHeader('bytes=10-', 100), { start: 10, end: 99 });
  assert.deepEqual(parseRangeHeader('bytes=-25', 100), { start: 75, end: 99 });
  assert.deepEqual(parseRangeHeader('bytes=-250', 100), { start: 0, end: 99 });
  assert.deepEqual(parseRangeHeader('bytes=10-999', 100), { start: 10, end: 99 });
  assert.equal(parseRangeHeader('bytes=100-', 100), 'unsatisfiable');
  assert.equal(parseRangeHeader('bytes=-0', 100), 'unsatisfiable');
  assert.equal(parseRangeHeader('bytes=0-', 0), 'unsatisfiable');
  assert.equal(parseRangeHeader('bytes=19-10', 100), null);
  assert.equal(parseRangeHeader('bytes=0-9,20-29', 100), null);
  assert.equal(parseRangeHeader('items=0-9', 100), null);
  assert.equal(parseRangeHeader(undefined, 100), null);
});

test('serves deterministic multi-chunk 206 ranges that decode zstd+none', async () => {
  await withRangeServer(async ({ url, summary }) => {
    const result = await fetchPlannedChunks({
      url,
      summary,
      chunkIds: ['tile:c', 'tile:a'],
    });
    assert.equal(result.plan.ranges.length, 2);
    assert.deepEqual(result.requests.map((r) => r.status), [206, 206]);
    const chunkA = summary.chunks[0];
    const chunkC = summary.chunks[2];
    assert.equal(result.requests[0].header, `bytes=${chunkA.offset}-${chunkA.offset + chunkA.sizeCompressed - 1}`);
    assert.equal(result.requests[1].header, `bytes=${chunkC.offset}-${chunkC.offset + chunkC.sizeCompressed - 1}`);
    assert.deepEqual(Buffer.from(result.chunks.get('tile:a')), PAYLOADS['tile:a']);
    assert.deepEqual(Buffer.from(result.chunks.get('tile:c')), PAYLOADS['tile:c']);
  });
});

test('bridges gaps into one 206 request over HTTP when mergeGapBytes allows', async () => {
  await withRangeServer(async ({ url, summary }) => {
    const result = await fetchPlannedChunks({
      url,
      summary,
      chunkIds: ['tile:a', 'tile:b', 'tile:c'],
      options: { mergeGapBytes: 10_000_000 },
    });
    assert.equal(result.plan.ranges.length, 1);
    assert.deepEqual(result.requests.map((r) => r.status), [206]);
    const first = summary.chunks[0];
    const last = summary.chunks[2];
    assert.equal(result.requests[0].header, `bytes=${first.offset}-${last.offset + last.sizeCompressed - 1}`);
    assert.deepEqual(Buffer.from(result.chunks.get('tile:b')), PAYLOADS['tile:b']);
  });
});

test('enforces planner bounds before any HTTP request is made', async () => {
  await withRangeServer(async ({ url, summary }) => {
    let hits = 0;
    const countingFetch = (u, init) => {
      hits++;
      return fetch(u, init);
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
    assert.equal(hits, 0);
  });
});

test('raw Range handling: 206 partial, suffix, 416, and ignored garbage', async () => {
  await withRangeServer(async ({ url, binary }) => {
    const partial = await fetch(url, { headers: { Range: 'bytes=10-19' } });
    assert.equal(partial.status, 206);
    assert.equal(partial.headers.get('content-range'), `bytes 10-19/${binary.length}`);
    assert.equal(partial.headers.get('accept-ranges'), 'bytes');
    assert.deepEqual(Buffer.from(await partial.arrayBuffer()), binary.subarray(10, 20));

    const suffix = await fetch(url, { headers: { Range: 'bytes=-8' } });
    assert.equal(suffix.status, 206);
    assert.deepEqual(Buffer.from(await suffix.arrayBuffer()), binary.subarray(binary.length - 8));

    const unsatisfiable = await fetch(url, { headers: { Range: `bytes=${binary.length + 10}-` } });
    assert.equal(unsatisfiable.status, 416);
    assert.equal(unsatisfiable.headers.get('content-range'), `bytes */${binary.length}`);

    const garbage = await fetch(url, { headers: { Range: 'bytes=banana' } });
    assert.equal(garbage.status, 200);
    assert.equal((await garbage.arrayBuffer()).byteLength, binary.length);
  });
});
