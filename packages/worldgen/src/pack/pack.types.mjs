export const CHUNK_ID_PATTERN = /^[a-z0-9:._-]+$/;

const FNV_OFFSET_BASIS = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const MASK_64 = (1n << 64n) - 1n;

export function fnv1a64(input) {
  let hash = FNV_OFFSET_BASIS;
  for (const byte of new TextEncoder().encode(input)) {
    hash ^= BigInt(byte);
    hash = (hash * FNV_PRIME) & MASK_64;
  }
  return hash;
}

export function fnv1a64Hex(input) {
  return fnv1a64(input).toString(16).padStart(16, '0');
}

export function isValidChunkId(id) {
  return typeof id === 'string' && CHUNK_ID_PATTERN.test(id);
}
