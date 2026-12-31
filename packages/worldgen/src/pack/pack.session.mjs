import { planChunkEviction } from './pack.budget.mjs';
import { fetchPlannedChunks } from './pack.fetch.mjs';

function fail(message) {
  throw new Error(message);
}

export function createPackSessionState({ residentChunks = new Map(), lastUsedSeq = {}, seq = 0 } = {}) {
  if (!(residentChunks instanceof Map)) {
    fail('residentChunks must be a Map');
  }
  if (!Number.isInteger(seq) || seq < 0) {
    fail(`seq must be a non-negative integer, got ${JSON.stringify(seq)}`);
  }
  return {
    residentChunks: new Map(residentChunks),
    lastUsedSeq: { ...lastUsedSeq },
    seq,
  };
}

export async function stepPackSession({
  url,
  summary,
  state = createPackSessionState(),
  requestedChunkIds,
  pinnedChunkIds,
  budgetOptions,
  rangeOptions,
  fetchImpl = fetch,
}) {
  if (typeof url !== 'string' || url === '') {
    fail('stepPackSession: url must be a non-empty string');
  }
  if (!Array.isArray(requestedChunkIds) || requestedChunkIds.length === 0) {
    fail('stepPackSession: requestedChunkIds must be a non-empty array');
  }
  if (!(state?.residentChunks instanceof Map)) {
    fail('stepPackSession: state.residentChunks must be a Map');
  }

  // Run eviction planning before any network request so budget breaches fail without fetching.
  const budget = planChunkEviction(summary, {
    residentChunkIds: [...state.residentChunks.keys()],
    requestedChunkIds,
    pinnedChunkIds,
    lastUsedSeq: state.lastUsedSeq,
    ...budgetOptions,
  });

  let fetchedResult = null;
  if (budget.toFetch.length > 0) {
    fetchedResult = await fetchPlannedChunks({
      url,
      summary,
      chunkIds: budget.toFetch,
      options: rangeOptions,
      fetchImpl,
    });
  }

  const nextResident = new Map(state.residentChunks);
  const nextSeqMap = { ...state.lastUsedSeq };
  const nextSeq = (state.seq ?? 0) + 1;

  for (const id of budget.evicted) {
    nextResident.delete(id);
    delete nextSeqMap[id];
  }
  if (fetchedResult) {
    for (const [id, bytes] of fetchedResult.chunks.entries()) {
      nextResident.set(id, bytes);
    }
  }
  for (const id of requestedChunkIds) {
    nextSeqMap[id] = nextSeq;
  }

  return {
    state: {
      residentChunks: nextResident,
      lastUsedSeq: nextSeqMap,
      seq: nextSeq,
    },
    budget,
    plan: fetchedResult?.plan ?? null,
    requests: fetchedResult?.requests ?? [],
    fetched: budget.toFetch,
    evicted: budget.evicted,
    totalBytes: budget.totalBytes,
    chunkCount: budget.chunkCount,
  };
}
