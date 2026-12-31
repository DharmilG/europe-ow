const MASK64 = (1n << 64n) - 1n;
const PRIME64_1 = 0x9e3779b185ebca87n;
const PRIME64_2 = 0xc2b2ae3d27d4eb4fn;
const PRIME64_3 = 0x165667b19e3779f9n;
const PRIME64_4 = 0x85ebca77c2b2ae63n;
const PRIME64_5 = 0x27d4eb2f165667c5n;

const rotl = (x, r) => ((x << BigInt(r)) | (x >> BigInt(64 - r))) & MASK64;
const round = (acc, input) => {
  let a = (acc + input * PRIME64_2) & MASK64;
  a = rotl(a, 31);
  return (a * PRIME64_1) & MASK64;
};
const mergeRound = (hash, val) => {
  const v = round(0n, val);
  return ((hash ^ v) * PRIME64_1 + PRIME64_4) & MASK64;
};

function read64LE(bytes, offset) {
  return new DataView(bytes.buffer, bytes.byteOffset + offset, 8).getBigUint64(0, true);
}
function read32LE(bytes, offset) {
  return new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0, true);
}

export function xxh64(input, seed = 0n) {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  if (!(bytes instanceof Uint8Array)) {
    throw new TypeError('xxh64 input must be a string or Uint8Array');
  }
  const len = bytes.length;
  const seed64 = BigInt(seed) & MASK64;
  let pos = 0;
  let hash;

  if (len >= 32) {
    let v1 = (seed64 + PRIME64_1 + PRIME64_2) & MASK64;
    let v2 = (seed64 + PRIME64_2) & MASK64;
    let v3 = seed64;
    let v4 = (seed64 - PRIME64_1) & MASK64;
    for (; pos + 32 <= len; pos += 32) {
      v1 = round(v1, read64LE(bytes, pos));
      v2 = round(v2, read64LE(bytes, pos + 8));
      v3 = round(v3, read64LE(bytes, pos + 16));
      v4 = round(v4, read64LE(bytes, pos + 24));
    }
    hash = (rotl(v1, 1) + rotl(v2, 7) + rotl(v3, 12) + rotl(v4, 18)) & MASK64;
    hash = mergeRound(hash, v1);
    hash = mergeRound(hash, v2);
    hash = mergeRound(hash, v3);
    hash = mergeRound(hash, v4);
  } else {
    hash = (seed64 + PRIME64_5) & MASK64;
  }

  hash = (hash + BigInt(len)) & MASK64;
  while (pos + 8 <= len) {
    const k = round(0n, read64LE(bytes, pos));
    hash ^= k;
    hash = (rotl(hash, 27) * PRIME64_1 + PRIME64_4) & MASK64;
    pos += 8;
  }
  if (pos + 4 <= len) {
    hash ^= (BigInt(read32LE(bytes, pos)) * PRIME64_1) & MASK64;
    hash = (rotl(hash, 23) * PRIME64_2 + PRIME64_3) & MASK64;
    pos += 4;
  }
  while (pos < len) {
    hash ^= (BigInt(bytes[pos]) * PRIME64_5) & MASK64;
    hash = (rotl(hash, 11) * PRIME64_1) & MASK64;
    pos++;
  }

  hash ^= hash >> 33n;
  hash = (hash * PRIME64_2) & MASK64;
  hash ^= hash >> 29n;
  hash = (hash * PRIME64_3) & MASK64;
  hash ^= hash >> 32n;
  return hash & MASK64;
}

export function xxh64Hex(input, seed = 0n) {
  return xxh64(input, seed).toString(16).padStart(16, '0');
}
