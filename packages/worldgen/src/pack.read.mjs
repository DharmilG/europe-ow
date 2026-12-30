import { decompress as fzstdDecompress } from 'fzstd';

function fail(message) {
  throw new Error(message);
}

function isNonNegativeInt(value) {
  return Number.isInteger(value) && value >= 0;
}

export function parsePackManifest(sidecar) {
  if (typeof sidecar !== 'object' || sidecar === null) fail('pack manifest is not an object');
  if (sidecar.magic !== 'FRPK') fail(`bad pack manifest magic: ${JSON.stringify(sidecar.magic)}`);
  if (sidecar.version !== 1) fail(`unsupported pack manifest version: ${JSON.stringify(sidecar.version)}`);

  const header = sidecar.header;
  if (typeof header !== 'object' || header === null) fail('pack manifest header missing');
  if (typeof header.packId !== 'string' || header.packId === '') fail('pack manifest header.packId missing');
  if (!isNonNegativeInt(header.byteLength)) fail('header.byteLength must be a non-negative integer');
  if (!isNonNegativeInt(header.chunkCount)) fail('header.chunkCount must be a non-negative integer');
  if (typeof header.createdUtc !== 'string' || Number.isNaN(Date.parse(header.createdUtc))) {
    fail('header.createdUtc must be an ISO date-time string');
  }

  if (!Array.isArray(sidecar.chunks)) fail('pack manifest chunks must be an array');
  if (sidecar.chunks.length !== header.chunkCount) {
    fail(`chunk count mismatch: header=${header.chunkCount} chunks=${sidecar.chunks.length}`);
  }
  const chunks = sidecar.chunks.map((chunk, i) => {
    if (typeof chunk?.id !== 'string' || chunk.id === '') fail(`chunk ${i}: id missing`);
    if (!isNonNegativeInt(chunk.offset)) fail(`chunk ${i} (${chunk.id}): offset invalid`);
    if (!isNonNegativeInt(chunk.sizeRaw)) fail(`chunk ${i} (${chunk.id}): sizeRaw invalid`);
    if (!isNonNegativeInt(chunk.sizeCompressed)) fail(`chunk ${i} (${chunk.id}): sizeCompressed invalid`);
    if (chunk.codec !== 'none' && chunk.codec !== 'zstd') fail(`chunk ${i} (${chunk.id}): unsupported codec ${JSON.stringify(chunk.codec)}`);
    if (chunk.offset + chunk.sizeCompressed > header.byteLength) {
      fail(`chunk ${i} (${chunk.id}) extends beyond pack byteLength`);
    }
    return {
      id: chunk.id,
      offset: chunk.offset,
      sizeCompressed: chunk.sizeCompressed,
      sizeRaw: chunk.sizeRaw,
      codec: chunk.codec,
    };
  });
  for (let i = 1; i < chunks.length; i++) {
    const prev = chunks[i - 1];
    if (chunks[i].offset < prev.offset + prev.sizeCompressed) {
      fail(`chunks overlap or are unsorted at index ${i} (${prev.id} -> ${chunks[i].id})`);
    }
  }

  const index = sidecar.index;
  if (typeof index !== 'object' || index === null) fail('pack manifest index missing');
  if (!isNonNegativeInt(index.offset)) fail('index.offset invalid');
  if (index.count !== header.chunkCount) {
    fail(`index count mismatch: index=${index.count} header=${header.chunkCount}`);
  }
  if (index.keyType !== 'byte-offset' && index.keyType !== 'chunk-id-hash') {
    fail(`unsupported index keyType: ${JSON.stringify(index.keyType)}`);
  }
  if (index.offset + index.count * 16 > header.byteLength && header.chunkCount > 0) {
    fail('byte-offset index extends beyond pack byteLength');
  }

  return {
    packId: header.packId,
    byteLength: header.byteLength,
    chunkCount: header.chunkCount,
    createdUtc: header.createdUtc,
    chunks,
    indexOffset: index.offset,
    indexCount: index.count,
  };
}

// Portable payload access (browser-safe): codec none is a subarray, zstd
// goes through the bundled pure-JS decoder (browsers ship no zstd).
export function extractChunkPayload(packBytes, chunk) {
  if (!(packBytes instanceof Uint8Array)) fail('extractChunkPayload: packBytes must be a Uint8Array');
  const { offset, sizeCompressed, sizeRaw, codec } = chunk ?? {};
  if (!Number.isInteger(offset) || offset < 0 || offset + sizeCompressed > packBytes.length) {
    fail(`chunk payload out of bounds: offset=${offset} sizeCompressed=${sizeCompressed} pack=${packBytes.length}`);
  }
  if (codec === 'none') {
    if (sizeCompressed !== sizeRaw) fail(`codec none chunk: sizeCompressed ${sizeCompressed} != sizeRaw ${sizeRaw}`);
    return packBytes.subarray(offset, offset + sizeRaw);
  }
  if (codec === 'zstd') {
    if (sizeCompressed === 0) fail('codec zstd chunk is empty');
    let raw;
    try {
      raw = fzstdDecompress(packBytes.subarray(offset, offset + sizeCompressed));
    } catch (error) {
      fail(`codec zstd chunk failed to decode: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!(raw instanceof Uint8Array)) fail('codec zstd chunk decoder returned no data');
    if (raw.length !== sizeRaw) {
      fail(`codec zstd chunk decompressed to ${raw.length} bytes, expected sizeRaw ${sizeRaw}`);
    }
    return raw;
  }
  fail(`unsupported chunk codec: ${JSON.stringify(codec)}`);
}

export function zstdDecoderAvailable() {
  return typeof fzstdDecompress === 'function';
}
