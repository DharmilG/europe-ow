// Step 5 (Option B) .frpak packager + header reader for worldgen.
// Binary layout is normative in schemas/frpak.spec.md: 53-byte header,
// 32-byte chunk-table entries, contiguous payloads, sorted byte-offset
// index. This packager emits codec 'none' chunks (payloads stored raw);
// zstd compression lands with the real pipeline. Consequently the
// header's zstd level/block-size bytes and payloadXxh64 field carry the
// documented 0 sentinel (see the Step 5 addendum in frpak.spec.md) —
// never a fabricated checksum.

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fnv1a64, fnv1a64Hex, isValidChunkId } from './pack.types.mjs';

/** Header size in bytes when fixed fields end (reserved area is zero). */
export const PACK_HEADER_BYTES = 53;
/** Chunk-table entry size in bytes. */
export const PACK_CHUNK_ENTRY_BYTES = 32;
/** packId field width in the binary header (NUL-padded ASCII). */
export const PACK_ID_MAX_BYTES = 16;

const CODEC_NONE = 0;
const CODEC_BY_BYTE = new Map([[0, 'none'], [1, 'zstd']]);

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

/**
 * Build a .frpak binary + sidecar manifest in memory.
 *
 * @param {{ packId: string, createdUtc: string,
 *           chunks: Array<{ id: string, payload: Uint8Array }> }} input
 * @returns {{ binary: Buffer, sidecar: object }}
 */
export function buildPack({ packId, createdUtc, chunks }) {
  validatePackId(packId);
  validateChunks(chunks);
  if (typeof createdUtc !== 'string' || Number.isNaN(Date.parse(createdUtc))) {
    throw new Error(`createdUtc must be an ISO date-time string, got ${JSON.stringify(createdUtc)}`);
  }

  const tableStart = PACK_HEADER_BYTES;
  const payloadStart = tableStart + chunks.length * PACK_CHUNK_ENTRY_BYTES;
  let offset = payloadStart;
  const laidOut = chunks.map((chunk) => {
    const entry = {
      id: chunk.id,
      idHash: fnv1a64(chunk.id),
      offset,
      sizeRaw: chunk.payload.length,
      sizeCompressed: chunk.payload.length, // codec 'none'
      payload: chunk.payload,
    };
    offset += chunk.payload.length;
    return entry;
  });
  const indexOffset = offset;
  const byteLength = indexOffset + laidOut.length * 16;

  const binary = Buffer.alloc(byteLength);
  binary.write('FRPK', 0, 4, 'ascii');
  binary.writeUInt32LE(1, 4); // version
  binary.writeUInt32LE(PACK_HEADER_BYTES, 8); // headerSize
  binary.writeUInt32LE(laidOut.length, 12); // chunkCount
  binary.write(packId, 16, PACK_ID_MAX_BYTES, 'ascii'); // NUL-padded (alloc zeroes)
  binary.writeUInt8(0, 32); // zstdLevel sentinel (no zstd chunks)
  binary.writeUInt32LE(0, 33); // zstdBlockSize sentinel
  binary.writeBigUInt64LE(0n, 37); // payloadXxh64 sentinel (see header comment)
  binary.writeUInt32LE(indexOffset, 45);
  binary.writeUInt32LE(laidOut.length, 49);

  laidOut.forEach((entry, i) => {
    const row = tableStart + i * PACK_CHUNK_ENTRY_BYTES;
    binary.writeBigUInt64LE(entry.idHash, row + 0);
    binary.writeBigUInt64LE(BigInt(entry.offset), row + 8);
    binary.writeUInt32LE(entry.sizeCompressed, row + 16);
    binary.writeUInt32LE(entry.sizeRaw, row + 20);
    binary.writeUInt8(CODEC_NONE, row + 24);
    binary.set(entry.payload, entry.offset);
  });

  const sorted = [...laidOut].sort((a, b) => a.offset - b.offset);
  sorted.forEach((entry, i) => {
    const row = indexOffset + i * 16;
    binary.writeBigUInt64LE(BigInt(entry.offset), row + 0);
    binary.writeBigUInt64LE(entry.idHash, row + 8);
  });

  const sidecar = {
    magic: 'FRPK',
    version: 1,
    header: {
      packId,
      byteLength,
      chunkCount: laidOut.length,
      createdUtc,
    },
    chunks: laidOut.map(({ id, offset: o, sizeCompressed, sizeRaw }) => ({
      id,
      offset: o,
      sizeCompressed,
      sizeRaw,
      codec: 'none',
    })),
    index: {
      offset: indexOffset,
      count: laidOut.length,
      keyType: 'byte-offset',
      sorted: true,
    },
  };
  return { binary, sidecar };
}

/**
 * Round-trip reader: parse header, chunk table, and index from a built
 * .frpak buffer. Throws on bad magic/version or truncated sections.
 *
 * @param {Uint8Array} input
 */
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
  if (indexOffset + indexCount * 16 > buffer.length) throw new Error('truncated byte-offset index');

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
    const row = indexOffset + i * 16;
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

/**
 * Build a pack and write `<packId>.frpak` + `<packId>.frpak.meta.json`
 * under `outDir` (created recursively). Returns paths + built objects.
 */
export async function writePackFiles({ outDir, packId, createdUtc, chunks }) {
  const { binary, sidecar } = buildPack({ packId, createdUtc, chunks });
  await mkdir(outDir, { recursive: true });
  const binaryPath = join(outDir, `${packId}.frpak`);
  const sidecarPath = join(outDir, `${packId}.frpak.meta.json`);
  await writeFile(binaryPath, binary);
  await writeFile(sidecarPath, `${JSON.stringify(sidecar, null, 2)}\n`, 'utf8');
  return { binaryPath, sidecarPath, binary, sidecar };
}
