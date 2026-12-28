// Reference implementation of the canonical frpak chunk-id hash.
// Contract: schemas/frpak.spec.md "Canonical FNV-1a hash-input encoding".
// The packager (Step 3) and any C++/TS re-implementation must match the
// test vectors in pack.types.test.mjs exactly.

/** Chunk id rule (mirrors frpak.schema.json). */
export const CHUNK_ID_PATTERN = /^[a-z0-9:._-]+$/;

const FNV_OFFSET_BASIS = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const MASK_64 = (1n << 64n) - 1n;

/**
 * FNV-1a 64 over the UTF-8 bytes of the input (no NUL, no length prefix).
 * @param {string} input
 * @returns {bigint} unsigned 64-bit hash
 */
export function fnv1a64(input) {
  let hash = FNV_OFFSET_BASIS;
  for (const byte of new TextEncoder().encode(input)) {
    hash ^= BigInt(byte);
    hash = (hash * FNV_PRIME) & MASK_64;
  }
  return hash;
}

/**
 * @param {string} input
 * @returns {string} 16 lowercase hex digits, zero-padded (display form;
 *   the binary chunk table stores the same value little-endian).
 */
export function fnv1a64Hex(input) {
  return fnv1a64(input).toString(16).padStart(16, '0');
}

/** @param {string} id @returns {boolean} */
export function isValidChunkId(id) {
  return typeof id === 'string' && CHUNK_ID_PATTERN.test(id);
}
