function fail(message) {
  throw new Error(message);
}

export const DEFAULT_MAX_RESIDENT_CHUNKS = 16;
export const DEFAULT_MAX_RESIDENT_BYTES = 16 * 1024 * 1024;

function isNonNegativeInt(value) {
  return Number.isInteger(value) && value >= 0;
}

function uniqueStrings(list, label) {
  if (list === undefined) return [];
  if (!Array.isArray(list) || !list.every((id) => typeof id === 'string' && id !== '')) {
    fail(`${label} must be an array of non-empty strings`);
  }
  const seen = new Set();
  const out = [];
  for (const id of list) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function indexChunks(summary) {
  if (typeof summary !== 'object' || summary === null) fail('pack summary is not an object');
  if (!Array.isArray(summary.chunks)) fail('summary.chunks must be an array');
  const byId = new Map();
  for (const chunk of summary.chunks) {
    if (typeof chunk?.id !== 'string' || chunk.id === '') fail('summary chunk id missing');
    if (byId.has(chunk.id)) fail(`duplicate chunk id in pack summary: ${chunk.id}`);
    if (!isNonNegativeInt(chunk.sizeCompressed)) {
      fail(`chunk ${chunk.id}: sizeCompressed invalid`);
    }
    byId.set(chunk.id, chunk);
  }
  return byId;
}

export function planChunkEviction(summary, options = {}) {
  const byId = indexChunks(summary);
  const maxResidentChunks = options.maxResidentChunks ?? DEFAULT_MAX_RESIDENT_CHUNKS;
  const maxResidentBytes = options.maxResidentBytes ?? DEFAULT_MAX_RESIDENT_BYTES;
  if (!Number.isInteger(maxResidentChunks) || maxResidentChunks < 1) {
    fail(`maxResidentChunks must be an integer >= 1, got ${JSON.stringify(maxResidentChunks)}`);
  }
  if (!Number.isInteger(maxResidentBytes) || maxResidentBytes < 1) {
    fail(`maxResidentBytes must be an integer >= 1, got ${JSON.stringify(maxResidentBytes)}`);
  }

  const residentIds = uniqueStrings(options.residentChunkIds, 'residentChunkIds');
  const requestedIds = uniqueStrings(options.requestedChunkIds, 'requestedChunkIds');
  const pinnedIds = uniqueStrings(options.pinnedChunkIds, 'pinnedChunkIds');
  const lastUsedSeq = options.lastUsedSeq ?? {};

  for (const id of [...residentIds, ...requestedIds, ...pinnedIds]) {
    if (!byId.has(id)) fail(`unknown chunk id: ${id}`);
  }

  const residentSet = new Set(residentIds);
  const pinnedSet = new Set([...pinnedIds, ...requestedIds]);
  const toFetch = requestedIds.filter((id) => !residentSet.has(id));
  const fetchBytes = toFetch.reduce((sum, id) => sum + byId.get(id).sizeCompressed, 0);

  const kept = new Set(residentIds);
  let keptBytes = residentIds.reduce((sum, id) => sum + byId.get(id).sizeCompressed, 0);

  // Tie-break eviction lexically so plans stay deterministic when seq values match.
  const candidates = residentIds
    .filter((id) => !pinnedSet.has(id))
    .sort((a, b) => {
      const seqA = Number.isFinite(lastUsedSeq[a]) ? lastUsedSeq[a] : 0;
      const seqB = Number.isFinite(lastUsedSeq[b]) ? lastUsedSeq[b] : 0;
      if (seqA !== seqB) return seqA - seqB;
      return a < b ? -1 : a > b ? 1 : 0;
    });

  const evicted = [];
  for (const id of candidates) {
    if (kept.size + toFetch.length <= maxResidentChunks && keptBytes + fetchBytes <= maxResidentBytes) {
      break;
    }
    kept.delete(id);
    keptBytes -= byId.get(id).sizeCompressed;
    evicted.push(id);
  }

  const chunkCount = kept.size + toFetch.length;
  const totalBytes = keptBytes + fetchBytes;
  if (chunkCount > maxResidentChunks) {
    fail(`resident plan exceeds maxResidentChunks: ${chunkCount} > ${maxResidentChunks}`);
  }
  if (totalBytes > maxResidentBytes) {
    fail(`resident plan exceeds maxResidentBytes: ${totalBytes} > ${maxResidentBytes}`);
  }

  return {
    packId: summary.packId ?? null,
    resident: [...kept, ...toFetch],
    toFetch,
    evicted,
    keptBytes,
    fetchBytes,
    totalBytes,
    chunkCount,
  };
}
