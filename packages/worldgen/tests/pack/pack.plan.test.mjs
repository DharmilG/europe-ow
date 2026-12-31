import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildStrasbourgFixturePack } from '../../src/tile/tile.pipeline.mjs';
import { parsePackManifest } from '../../src/pack/pack.read.mjs';
import { planChunkRanges, rangeHeaderValue } from '../../src/pack/pack.plan.mjs';

const syntheticSummary = () => ({
  packId: 'synthetic-multi',
  byteLength: 2000,
  chunkCount: 3,
  chunks: [
    { id: 'tile:a', offset: 0, sizeCompressed: 100, sizeRaw: 100, codec: 'zstd' },
    { id: 'tile:b', offset: 300, sizeCompressed: 100, sizeRaw: 100, codec: 'zstd' },
    { id: 'tile:c', offset: 1000, sizeCompressed: 50, sizeRaw: 50, codec: 'none' },
  ],
});

test('plans the emitted fixture pack as one merged range', () => {
  const built = buildStrasbourgFixturePack({ createdUtc: '2026-12-28T00:00:00Z' });
  const summary = parsePackManifest(built.pack.sidecar);
  const plan = planChunkRanges(summary, summary.chunks.map((c) => c.id).reverse());
  assert.equal(plan.packId, 'strasbourg-fix');
  assert.equal(plan.chunkCount, 2);
  assert.equal(plan.ranges.length, 1);
  const [first, last] = summary.chunks;
  assert.equal(plan.ranges[0].start, first.offset);
  assert.equal(plan.ranges[0].end, last.offset + last.sizeCompressed);
  assert.deepEqual(plan.ranges[0].chunkIds, [first.id, last.id]);
  assert.equal(plan.totalBytes, plan.ranges[0].end - plan.ranges[0].start);
});

test('keeps gapped chunks separate until mergeGapBytes bridges them', () => {
  const summary = syntheticSummary();
  const split = planChunkRanges(summary, ['tile:a', 'tile:b']);
  assert.equal(split.ranges.length, 2);
  assert.equal(split.totalBytes, 200);

  const bridged = planChunkRanges(summary, ['tile:b', 'tile:a'], { mergeGapBytes: 200 });
  assert.equal(bridged.ranges.length, 1);
  assert.deepEqual(bridged.ranges[0], { start: 0, end: 400, chunkIds: ['tile:a', 'tile:b'] });
  assert.equal(bridged.totalBytes, 400);

  const unbridged = planChunkRanges(summary, ['tile:a', 'tile:b'], { mergeGapBytes: 199 });
  assert.equal(unbridged.ranges.length, 2);
});

test('merges overlapping chunk windows and dedupes requested ids', () => {
  const summary = syntheticSummary();
  summary.chunks[1].offset = 50;
  summary.chunks[1].sizeCompressed = 100;
  const plan = planChunkRanges(summary, ['tile:a', 'tile:a', 'tile:b']);
  assert.equal(plan.chunkCount, 2);
  assert.equal(plan.ranges.length, 1);
  assert.equal(plan.totalBytes, 150);
});

test('enforces maxRanges and maxBytes bounds loudly', () => {
  const summary = syntheticSummary();
  assert.throws(
    () => planChunkRanges(summary, ['tile:a', 'tile:b', 'tile:c'], { maxRanges: 2 }),
    /exceeds maxRanges: 3 > 2/,
  );
  assert.throws(
    () => planChunkRanges(summary, ['tile:a', 'tile:b'], { maxBytes: 150 }),
    /exceeds maxBytes: 200 > 150/,
  );
  assert.throws(
    () => planChunkRanges(summary, ['tile:a'], { maxRanges: 0 }),
    /maxRanges/,
  );
});

test('rejects unknown ids, empty requests, and out-of-pack chunks', () => {
  const summary = syntheticSummary();
  assert.throws(() => planChunkRanges(summary, ['tile:missing']), /unknown chunk id/);
  assert.throws(() => planChunkRanges(summary, []), /non-empty/);
  summary.chunks[2].offset = 1990;
  assert.throws(() => planChunkRanges(summary, ['tile:c']), /extends beyond pack byteLength/);
});

test('rangeHeaderValue renders an inclusive HTTP Range', () => {
  assert.equal(rangeHeaderValue({ start: 117, end: 922, chunkIds: ['x'] }), 'bytes=117-921');
  assert.equal(rangeHeaderValue({ start: 0, end: 1, chunkIds: ['x'] }), 'bytes=0-0');
  assert.throws(() => rangeHeaderValue({ start: 10, end: 10, chunkIds: [] }), /invalid byte range/);
});
