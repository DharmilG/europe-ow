function fail(message) {
  throw new Error(message);
}

export const DEFAULT_MAX_RANGES = 32;
export const DEFAULT_MAX_BYTES = 16 * 1024 * 1024;

function isNonNegativeInt(value) {
  return Number.isInteger(value) && value >= 0;
}

function readOptions(options) {
  const opts = options ?? {};
  const maxRanges = opts.maxRanges ?? DEFAULT_MAX_RANGES;
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  const mergeGapBytes = opts.mergeGapBytes ?? 0;
  if (!Number.isInteger(maxRanges) || maxRanges < 1) fail(`maxRanges must be an integer >= 1, got ${JSON.stringify(maxRanges)}`);
  if (!Number.isInteger(maxBytes) || maxBytes < 1) fail(`maxBytes must be an integer >= 1, got ${JSON.stringify(maxBytes)}`);
  if (!isNonNegativeInt(mergeGapBytes)) fail(`mergeGapBytes must be a non-negative integer, got ${JSON.stringify(mergeGapBytes)}`);
  return { maxRanges, maxBytes, mergeGapBytes };
}

export function planChunkRanges(summary, chunkIds, options) {
  if (typeof summary !== 'object' || summary === null) fail('pack summary is not an object');
  if (!isNonNegativeInt(summary.byteLength)) fail('summary.byteLength must be a non-negative integer');
  if (!Array.isArray(summary.chunks)) fail('summary.chunks must be an array');
  if (!Array.isArray(chunkIds) || chunkIds.length === 0 || !chunkIds.every((id) => typeof id === 'string' && id !== '')) {
    fail('chunkIds must be a non-empty array of strings');
  }
  const { maxRanges, maxBytes, mergeGapBytes } = readOptions(options);

  const byId = new Map();
  for (const chunk of summary.chunks) {
    if (typeof chunk?.id !== 'string' || chunk.id === '') fail('summary chunk id missing');
    if (byId.has(chunk.id)) fail(`duplicate chunk id in pack summary: ${chunk.id}`);
    if (!isNonNegativeInt(chunk.offset) || !isNonNegativeInt(chunk.sizeCompressed)) {
      fail(`chunk ${chunk.id}: offset/sizeCompressed invalid`);
    }
    if (chunk.offset + chunk.sizeCompressed > summary.byteLength) {
      fail(`chunk ${chunk.id} extends beyond pack byteLength`);
    }
    byId.set(chunk.id, chunk);
  }

  const selected = [];
  const seen = new Set();
  for (const id of chunkIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const chunk = byId.get(id);
    if (!chunk) fail(`unknown chunk id: ${id}`);
    selected.push(chunk);
  }
  selected.sort((a, b) => a.offset - b.offset);

  const ranges = [];
  for (const chunk of selected) {
    const start = chunk.offset;
    const end = chunk.offset + chunk.sizeCompressed;
    const last = ranges[ranges.length - 1];
    if (last && start - last.end <= mergeGapBytes) {
      last.end = Math.max(last.end, end);
      last.chunkIds.push(chunk.id);
    } else {
      ranges.push({ start, end, chunkIds: [chunk.id] });
    }
  }

  const totalBytes = ranges.reduce((sum, range) => sum + (range.end - range.start), 0);
  if (ranges.length > maxRanges) {
    fail(`range plan exceeds maxRanges: ${ranges.length} > ${maxRanges} (${selected.length} chunks)`);
  }
  if (totalBytes > maxBytes) {
    fail(`range plan exceeds maxBytes: ${totalBytes} > ${maxBytes} (${selected.length} chunks)`);
  }

  return { packId: summary.packId ?? null, ranges, totalBytes, chunkCount: selected.length };
}

export function rangeHeaderValue(range) {
  if (!range || !isNonNegativeInt(range.start) || !isNonNegativeInt(range.end) || range.end <= range.start) {
    fail(`invalid byte range: ${JSON.stringify(range)}`);
  }
  return `bytes=${range.start}-${range.end - 1}`;
}
