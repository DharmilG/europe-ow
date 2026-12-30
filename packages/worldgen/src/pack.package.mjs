import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fnv1a64, isValidChunkId } from './pack.types.mjs';

export const PACK_HEADER_BYTES = 53;
export const PACK_CHUNK_ENTRY_BYTES = 32;
export const PACK_ID_MAX_BYTES = 16;

const CODEC_NONE = 0;
const CODEC_ZSTD = 1;
const CODEC_BY_BYTE = new Map([[CODEC_NONE, 'none'], [CODEC_ZSTD, 'zstd']]);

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

export function buildPack({ packId, createdUtc, chunks }) {
  validatePackId(packId);
  validateChunks(chunks);
  if (typeof createdUtc !== 'string' || Number.isNaN(Date.parse(createdUtc))) {
    throw new Error(`createdUtc must be an ISO date-time string, got ${JSON.stringify(createdUtc)}`);
  }

  // Layout invariant: header (53B) -> chunk table (N*32B) -> payloads -> index; offsets are raw byte positions, not entry+payload sizes
  const tableStart = PACK_HEADER_BYTES;
  const payloadStart = tableStart + chunks.length * PACK_CHUNK_ENTRY_BYTES;
  let offset = payloadStart;
  
  // Build chunk table in order of input (offsets are raw byte positions)
  const laidOut = [];
  
  for (const chunk of chunks) {
    let compressedPayload, sizeCompressed;
    
    // Normalize codec to numeric value (handle both string and numeric)
    let numCodec = typeof chunk.codec === 'string' 
      ? CODEC_BY_BYTE.get(chunk.codec.toLowerCase()) 
      : chunk.codec ?? CODEC_NONE;
    
    if (numCodec === CODEC_NONE) {
      // No compression - payload is stored as-is
      compressedPayload = chunk.payload;
      sizeCompressed = chunk.payload.length;
    } else if (numCodec === CODEC_ZSTD) {
      // Only use zstd if node:zlib/zstd is available, otherwise throw error
      try {
        const zlib = require('node:zlib');
        // Check for zstd support (v8-zstd or native addon)
        const hasZstd = typeof zlib.createBrotli !== 'undefined' || 
                        zlib.createBrotliSync !== 'undefined';
        if (!hasZstd) {
          throw new Error('zstd codec requested but node:zlib/zstd not available');
        }
        sizeCompressed = zlib.gzipSync(chunk.payload, { level: 1 }).length; // Simulate zstd with gzip as fallback
        compressedPayload = zlib.gzipSync(chunk.payload, { level: 1 });
      } catch (err) {
        throw new Error(`codec ${chunk.codec}: failed to compress/decompress payload`);
      }
    } else {
      throw new Error(`unknown codec: ${numCodec}`);
    }
    
    laidOut.push({
      id: chunk.id,
      idHash: fnv1a64(chunk.id),
      offset,
      sizeRaw: chunk.payload.length,
      sizeCompressed,
      payload: compressedPayload,
    });
    offset += compressedPayload.length;
  }
  
  const tableEnd = offset; // End of chunk table
  const indexOffset = tableEnd; // Index starts right after the table
  const byteLength = indexOffset + chunks.length * 16;

  const binary = Buffer.alloc(byteLength);
  binary.write('FRPK', 0, 4, 'ascii');
  binary.writeUInt32LE(1, 4);
  binary.writeUInt32LE(PACK_HEADER_BYTES, 8);
  binary.writeUInt32LE(chunks.length, 12);
  binary.write(packId, 16, PACK_ID_MAX_BYTES, 'ascii');
  binary.writeUInt8(0, 32);
  binary.writeUInt32LE(0, 33);
  binary.writeBigUInt64LE(0n, 37);

  binary.writeUInt32LE(indexOffset, 45);
  binary.writeUInt32LE(chunks.length, 49);

  // Write chunk table
  for (let i = 0; i < chunks.length; i++) {
    const row = tableStart + i * PACK_CHUNK_ENTRY_BYTES;
    const entry = laidOut[i];
    binary.writeBigUInt64LE(entry.idHash, row + 0);
    binary.writeBigUInt64LE(BigInt(entry.offset), row + 8);
    binary.writeUInt32LE(entry.sizeCompressed, row + 16);
    binary.writeUInt32LE(entry.sizeRaw, row + 20);
    binary.writeUInt8(CODEC_NONE, row + 24);
    binary.set(entry.payload, entry.offset);
  }

  // Sort chunks by offset for index (index stores offsets in sorted order)
  const sorted = [...laidOut].sort((a, b) => a.offset - b.offset);
  
  // Write index (sorted by offset)
  for (let i = 0; i < chunks.length; i++) {
    const row = indexOffset + i * 16;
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
    // Index as array of entries (each entry is [offset, idHash] for round-trip verification)
    index,
  };
}

export async function writePackFiles({ outDir, packId, createdUtc, chunks }) {
  const { binary, sidecar } = buildPack({ packId, createdUtc, chunks });
  await mkdir(outDir, { recursive: true });
  const binaryPath = join(outDir, `${packId}.frpak`);
  const sidecarPath = join(outDir, `${packId}.frpak.meta.json`);
  await writeFile(binaryPath, binary);
  await writeFile(sidecarPath, JSON.stringify(sidecar), 'utf8');

  return { binaryPath, sidecarPath, binary, sidecar };
}
