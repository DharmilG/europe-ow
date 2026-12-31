import { test } from 'node:test';
import assert from 'node:assert/strict';
import { xxh64, xxh64Hex } from '../../src/pack/pack.xxhash.mjs';

const VECTORS = [
  ['empty', new Uint8Array(0), 0n, 'ef46db3751d8e999'],
  ['a', 'a', 0n, 'd24ec4f1a98c6e5b'],
  ['hello world', 'hello world', 0n, '45ab6734b21e6968'],
  ['quick-brown-fox', 'The quick brown fox jumps over the lazy dog', 0n, '0b242d361fda71bc'],
  ['pattern32', Uint8Array.from({ length: 32 }, (_, i) => i), 0n, 'cbf59c5116ff32b4'],
  ['pattern100', Uint8Array.from({ length: 100 }, (_, i) => (i * 7) % 256), 0n, '8e2272c08247d5db'],
  ['hello-world-seed42', 'hello world', 42n, '69c2b68f9d9352a1'],
];

test('xxh64 matches official reference vectors', () => {
  for (const [name, input, seed, expected] of VECTORS) {
    assert.equal(xxh64Hex(input, seed), expected, name);
    assert.equal(xxh64(input, seed), BigInt(`0x${expected}`), name);
  }
});

test('xxh64Hex format and input handling', () => {
  assert.match(xxh64Hex('x'), /^[0-9a-f]{16}$/);
  assert.equal(xxh64Hex(Buffer.from('hello world')), xxh64Hex('hello world'));
  assert.throws(() => xxh64(42), /Uint8Array|string/);
});
