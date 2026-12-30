import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fnv1a64, isValidChunkId } from './pack.types.mjs';
import { xxh64 } from './pack.xxhash.mjs';

export const PACK_HEADER_BYTES = 53;
export const PACK_CHUNK_ENTRY_BYTES = 32;
export const PACK_ID_MAX_BYTES = 16;
export const PACK_INDEX_ENTRY_BYTES = 16;

const CODEC_NONE = 0;
const CODEC_ZSTD = 1;
const CODEC_BY_BYTE = new Map([[CODEC_NONE, 'none'], [CODEC_ZSTD, 'zstd']]);
const CODEC_BY_NAME = new Map([...CODEC_BY_BYTE].map(([k, v]) => [v, k]));
const ZSTD_DEFAULT_LEVEL = 3;
const ZSTD_MIN_BLOCK_SIZE = 1024;
const EMPTY_XXH64_HEX = '0000000000000000';

const nodeRequire = createRequire(import.meta.url);
let zlibCache;
function zlibZstd() {
  if (zlibCache === undefined) {
    try {
      const zlib = nodeRequire('node:zlib');
      zlibCache = typeof zlib.zstdCompressSync === 'function' ? zlib : null;
    } catch {
      zlibCache = null;
    }
  }
  return zlibCache;
}

export function hasZstdSupport() {
  return zlibZstd() !== null;
}

function normalizeCodec(codec) {
  if (codec === undefined || codec === null) return CODEC_NONE;
  const num = typeof codec === 'string' ? CODEC_BY_NAME.get(codec.toLowerCase()) : codec;
  if (num !== CODEC_NONE && num !== CODEC_ZSTD) {
    throw new Error(`unknown codec: ${JSON.stringify(codec)}`);
  }
  return num;
}

function validatePackId(packId) {
  if (typeof packId !== 'string' || !/^[a-z0-9-]+$/.test(packId)) {
    throw new Error(`packId must match ^[a-z0-9-]+$, got ${JSON.stringify(packId)}`);
  }
  if (Buffer.byteLength(packId, 'ascii') > PACK_ID_MAX_BYTES) {
    throw new Error(`packId fits in ${PACK_ID_MAX_BYTES} bytes max, got ${packId.length}: ${packId}`);
  }
}

function validateChunks(chunks) {
  if (!Array.isArray(chunks) || chunks.length === 0) {
    throw new Error('chunks must be a non-empty array');
  }
  const seen = new Set();
  for (const chunk of chunks) {
    if (!isValidChunkId(chunk.id)) throw new Error(`invalid chunk id: ${JSON.stringify(chunk.id)}`);
    if (seen.has(chunk.id)) throw new Error(`duplicate chunk id: ${chunk.id}`);
    seen.add(chunk.id);
    if (!(chunk.payload instanceof Uint8Array)) {
      throw new Error(`chunk ${chunk.id}: payload must be a Uint8Array/Buffer`);
    }
  }
}

export function buildPack({ packId, createdUtc, chunks, zstdLevel = ZSTD_DEFAULT_LEVEL }) {
  validatePackId(packId);
  validateChunks(chunks);
  if (typeof createdUtc !== 'string' || Number.isNaN(Date.parse(createdUtc))) {
    throw new Error(`createdUtc must be an ISO date-time string, got ${JSON.stringify(createdUtc)}`);
  }
  if (!Number.isInteger(zstdLevel) || zstdLevel < 1 || zstdLevel > 22) {
    throw new Error(`zstdLevel must be 1-22, got ${JSON.stringify(zstdLevel)}`);
  }

  // Layout: header(53B) -> chunk table(N*32B) -> payloads -> index(N*16B); offsets are absolute byte positions
  const tableStart = PACK_HEADER_BYTES;
  const payloadStart = tableStart + chunks.length * PACK_CHUNK_ENTRY_BYTES;
  let offset = payloadStart;

  const laidOut = [];
  for (const chunk of chunks) {
    const numCodec = normalizeCodec(chunk.codec);
    if (chunk.payload.length === 0 && numCodec !== CODEC_NONE) {
      throw new Error(`chunk ${chunk.id}: empty payload requires codec none (frpak.spec.md)`);
    }
    let stored;
    if (numCodec === CODEC_ZSTD) {
      const zlib = zlibZstd();
      if (!zlib) {
        throw new Error(
          `chunk ${chunk.id}: codec zstd requested but this Node runtime lacks zlib.zstdCompressSync (Node >= 23.8 required); refusing silent fallback`,
        );
      }
      stored = zlib.zstdCompressSync(chunk.payload, { level: zstdLevel });
    } else {
      stored = chunk.payload;
    }
    laidOut.push({
      id: chunk.id,
      idHash: fnv1a64(chunk.id),
      codec: numCodec,
      offset,
      sizeRaw: chunk.payload.length,
      sizeCompressed: stored.length,
      payload: stored,
    });
    offset += stored.length;
  }

  const indexOffset = offset;
  const byteLength = indexOffset + chunks.length * PACK_INDEX_ENTRY_BYTES;
  const anyZstd = laidOut.some((c) => c.codec === CODEC_ZSTD);

  let payloadXxh64 = 0n;
  if (anyZstd) {
    payloadXxh64 = xxh64(Buffer.concat(chunks.map((c) => Buffer.from(c.payload))));
  }

  const binary = Buffer.alloc(byteLength);
  binary.write('FRPK', 0, 4, 'ascii');
  binary.writeUInt32LE(1, 4);
  binary.writeUInt32LE(PACK_HEADER_BYTES, 8);
  binary.writeUInt32LE(chunks.length, 12);
  binary.write(packId, 16, PACK_ID_MAX_BYTES, 'ascii');
  binary.writeUInt8(anyZstd ? zstdLevel : 0, 32);
  binary.writeUInt32LE(anyZstd ? ZSTD_MIN_BLOCK_SIZE : 0, 33);
  binary.writeBigUInt64LE(payloadXxh64, 37);
  binary.writeUInt32LE(indexOffset, 45);
  binary.writeUInt32LE(chunks.length, 49);

  for (let i = 0; i < laidOut.length; i++) {
    const row = tableStart + i * PACK_CHUNK_ENTRY_BYTES;
    const entry = laidOut[i];
    binary.writeBigUInt64LE(entry.idHash, row + 0);
    binary.writeBigUInt64LE(BigInt(entry.offset), row + 8);
    binary.writeUInt32LE(entry.sizeCompressed, row + 16);
    binary.writeUInt32LE(entry.sizeRaw, row + 20);
    binary.writeUInt8(entry.codec, row + 24);
    binary.set(entry.payload, entry.offset);
  }

  const sorted = [...laidOut].sort((a, b) => a.offset - b.offset);
  for (let i = 0; i < sorted.length; i++) {
    const row = indexOffset + i * PACK_INDEX_ENTRY_BYTES;
    binary.writeBigUInt64LE(BigInt(sorted[i].offset), row);
    binary.writeBigUInt64LE(sorted[i].idHash, row + 8);
  }

  const sidecar = {
    magic: 'FRPK',
    version: 1,
    header: {
      packId,
      byteLength,
      chunkCount: chunks.length,
      createdUtc,
      ...(anyZstd && {
        zstd: {
          level: zstdLevel,
          blockSize: ZSTD_MIN_BLOCK_SIZE,
          checksum: `xxh64:${payloadXxh64.toString(16).padStart(16, '0')}`,
        },
      }),
    },
    chunks: laidOut.map(({ id, offset: o, sizeCompressed, sizeRaw, codec }) => ({
      id,
      offset: o,
      sizeCompressed,
      sizeRaw,
      codec: CODEC_BY_BYTE.get(codec),
    })),
    index: {
      offset: indexOffset,
      count: chunks.length,
      keyType: 'byte-offset',
      sorted: true,
    },
  };

  return { binary, sidecar, indexOffset };
}

export function parsePackHeader(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (buffer.length < PACK_HEADER_BYTES) {
    throw new Error(`truncated pack: ${buffer.length} bytes < header ${PACK_HEADER_BYTES}`);
  }
  const magic = buffer.toString('ascii', 0, 4);
  if (magic !== 'FRPK') throw new Error(`bad pack magic: ${JSON.stringify(magic)}`);
  const version = buffer.readUInt32LE(4);
  if (version !== 1) throw new Error(`unsupported pack version: ${version}`);
  const headerSize = buffer.readUInt32LE(8);
  const chunkCount = buffer.readUInt32LE(12);
  const packId = buffer.toString('ascii', 16, 32).replace(/\0.*$/s, '');
  const zstdLevelByte = buffer.readUInt8(32);
  const zstdBlockSize = buffer.readUInt32LE(33);
  const payloadXxh64Hex = buffer.readBigUInt64LE(37).toString(16).padStart(16, '0');
  const indexOffset = buffer.readUInt32LE(45);
  const indexCount = buffer.readUInt32LE(49);

  const tableEnd = headerSize + chunkCount * PACK_CHUNK_ENTRY_BYTES;
  if (tableEnd > buffer.length) throw new Error('truncated chunk table');
  if (indexOffset + indexCount * PACK_INDEX_ENTRY_BYTES > buffer.length) {
    throw new Error('truncated byte-offset index');
  }

  const chunks = [];
  for (let i = 0; i < chunkCount; i++) {
    const row = headerSize + i * PACK_CHUNK_ENTRY_BYTES;
    const codecByte = buffer.readUInt8(row + 24);
    const codec = CODEC_BY_BYTE.get(codecByte);
    if (!codec) throw new Error(`unknown chunk codec byte: ${codecByte}`);
    chunks.push({
      idHashHex: buffer.readBigUInt64LE(row).toString(16).padStart(16, '0'),
      offset: Number(buffer.readBigUInt64LE(row + 8)),
      sizeCompressed: buffer.readUInt32LE(row + 16),
      sizeRaw: buffer.readUInt32LE(row + 20),
      codec,
    });
  }
  const index = [];
  for (let i = 0; i < indexCount; i++) {
    const row = indexOffset + i * PACK_INDEX_ENTRY_BYTES;
    index.push({
      offset: Number(buffer.readBigUInt64LE(row)),
      idHashHex: buffer.readBigUInt64LE(row + 8).toString(16).padStart(16, '0'),
    });
  }

  return {
    magic,
    version,
    headerSize,
    chunkCount,
    packId,
    zstdLevelByte,
    zstdBlockSize,
    payloadXxh64Hex,
    indexOffset,
    indexCount,
    chunks,
    index,
  };
}

export function readChunkPayload(binary, chunk) {
  if (!(binary instanceof Uint8Array)) throw new Error('readChunkPayload: binary must be a Uint8Array/Buffer');
  const { offset, sizeCompressed, sizeRaw, codec } = chunk;
  if (!Number.isInteger(offset) || offset < 0 || offset + sizeCompressed > binary.length) {
    throw new Error(`chunk payload out of bounds: offset=${offset} sizeCompressed=${sizeCompressed} binary=${binary.length}`);
  }
  if (codec === 'none') {
    if (sizeCompressed !== sizeRaw) {
      throw new Error(`codec none chunk: sizeCompressed ${sizeCompressed} != sizeRaw ${sizeRaw}`);
    }
    return binary.subarray(offset, offset + sizeRaw);
  }
  if (codec === 'zstd') {
    const zlib = zlibZstd();
    if (!zlib) {
      throw new Error('codec zstd chunk requires zlib.zstdDecompressSync (Node >= 23.8); refusing silent fallback');
    }
    const raw = zlib.zstdDecompressSync(binary.subarray(offset, offset + sizeCompressed));
    if (raw.length !== sizeRaw) {
      throw new Error(`codec zstd chunk decompressed to ${raw.length} bytes, expected sizeRaw ${sizeRaw}`);
    }
    return raw;
  }
  throw new Error(`unsupported chunk codec: ${JSON.stringify(codec)}`);
}

// Recomputes xxh64 over concatenated raw payloads; sentinel 0 for all-none packs (frpak.spec.md).
export function verifyPackPayloads(binary) {
  const header = parsePackHeader(binary);
  const parts = header.chunks.map((chunk) => Buffer.from(readChunkPayload(binary, chunk)));
  const computed = parts.length === 0 || header.chunks.every((c) => c.codec === 'none')
    ? EMPTY_XXH64_HEX
    : xxh64(Buffer.concat(parts)).toString(16).padStart(16, '0');
  if (computed !== header.payloadXxh64Hex) {
    throw new Error(`payload xxh64 mismatch: header=${header.payloadXxh64Hex} computed=${computed}`);
  }
  return { payloadXxh64Hex: header.payloadXxh64Hex, chunkCount: header.chunkCount };
}

export async function writePackFiles({ outDir, packId, createdUtc, chunks, zstdLevel }) {
  const { binary, sidecar } = buildPack({ packId, createdUtc, chunks, zstdLevel });
  await mkdir(outDir, { recursive: true });
  const binaryPath = join(outDir, `${packId}.frpak`);
  const sidecarPath = join(outDir, `${packId}.frpak.meta.json`);
  await writeFile(binaryPath, binary);
  await writeFile(sidecarPath, JSON.stringify(sidecar), 'utf8');

  return { binaryPath, sidecarPath, binary, sidecar };
}
