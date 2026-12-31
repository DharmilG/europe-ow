import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fnv1a64Hex } from '../../src/pack/pack.types.mjs';
import {
  buildSyntheticPack,
  DEFAULT_FIXTURE_SPECS,
  FIXTURE_CHUNK_ENTRY_BYTES,
  FIXTURE_HEADER_BYTES,
} from '../../src/pack/pack.fixture.mjs';

test('synthetic pack layout: header + table, then contiguous payloads', () => {
  const pack = buildSyntheticPack(DEFAULT_FIXTURE_SPECS);
  const firstOffset = FIXTURE_HEADER_BYTES + 2 * FIXTURE_CHUNK_ENTRY_BYTES;
  assert.equal(pack.chunks[0].offset, firstOffset);
  assert.equal(pack.chunks[1].offset, firstOffset + 128);
  assert.equal(pack.header.byteLength, firstOffset + 128 + 64);
  assert.equal(pack.index.offset, pack.header.byteLength);
  assert.equal(pack.header.chunkCount, 2);
});

test('synthetic pack hashes use the canonical FNV-1a encoding', () => {
  const pack = buildSyntheticPack(DEFAULT_FIXTURE_SPECS);
  for (const chunk of pack.chunks) {
    assert.equal(chunk.idHash, fnv1a64Hex(chunk.id));
    assert.match(chunk.idHash, /^[0-9a-f]{16}$/);
  }
});

test('index entries are sorted by offset and mirror the chunks', () => {
  const pack = buildSyntheticPack(DEFAULT_FIXTURE_SPECS);
  const offsets = pack.index.entries.map((e) => e.offset);
  assert.deepEqual(offsets, [...offsets].sort((a, b) => a - b));
  assert.deepEqual(pack.index.entries.map((e) => e.idHash), pack.chunks.map((c) => c.idHash));
});

test('invalid specs are rejected loudly', () => {
  assert.throws(() => buildSyntheticPack([]), /non-empty/);
  assert.throws(() => buildSyntheticPack([{ id: 'Bad Id', sizeRaw: 1 }]), /invalid chunk id/);
  assert.throws(
    () => buildSyntheticPack([{ id: 'a', sizeRaw: 1 }, { id: 'a', sizeRaw: 2 }]),
    /duplicate chunk id/,
  );
  assert.throws(() => buildSyntheticPack([{ id: 'a', sizeRaw: -1 }]), /sizeRaw/);
});
