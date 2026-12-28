import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fnv1a64, fnv1a64Hex, isValidChunkId } from './pack.types.mjs';

// Canonical vectors from schemas/frpak.spec.md — must never change
// without a spec version bump.
test('FNV-1a 64 canonical test vectors', () => {
  assert.equal(fnv1a64Hex(''), 'cbf29ce484222325');
  assert.equal(fnv1a64Hex('a'), 'af63dc4c8601ec8c');
  assert.equal(fnv1a64Hex('foobar'), '85944171f73967e8');
  assert.equal(fnv1a64('a'), 0xaf63dc4c8601ec8cn);
});

test('chunk id validation mirrors the schema pattern', () => {
  assert.equal(isValidChunkId('strasbourg:tile-0-0.lod0'), true);
  assert.equal(isValidChunkId('Strasbourg'), false); // ids are lowercase
  assert.equal(isValidChunkId('has space'), false);
  assert.equal(isValidChunkId(''), false);
});
