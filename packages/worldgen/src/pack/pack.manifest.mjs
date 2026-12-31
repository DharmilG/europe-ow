import { buildSyntheticMultiTilePack, MULTI_TILE_MANIFEST_CHUNK_ID } from '../tile/tile.multi.fixture.mjs';
import { createPackSessionState, stepPackSession } from './pack.session.mjs';

function inMemoryRangeFetch(bytes) {
  return async (_url, init) => {
    const match = /^bytes=(\d+)-(\d+)$/.exec(init?.headers?.Range ?? '');
    if (!match) {
      return {
        status: 200,
        headers: { get: () => null },
        arrayBuffer: async () => Uint8Array.from(bytes).buffer,
      };
    }
    const start = Number(match[1]);
    const end = Number(match[2]);
    const body = Uint8Array.from(bytes.subarray(start, end + 1));
    return {
      status: 206,
      headers: {
        get: (name) => (name.toLowerCase() === 'content-range' ? `bytes ${start}-${end}/${bytes.length}` : null),
      },
      arrayBuffer: async () => body.buffer,
    };
  };
}

export async function runMultiTileManifestSession({
  tileCount = 4,
  createdUtc = '2026-12-28T00:00:00Z',
  maxResidentChunks = 3,
} = {}) {
  const fixture = buildSyntheticMultiTilePack({ tileCount, createdUtc });
  const url = 'https://local.invalid/multi-tile-test.frpak';
  const fetchImpl = inMemoryRangeFetch(fixture.pack.binary);
  const pinned = [MULTI_TILE_MANIFEST_CHUNK_ID];
  const steps = [];
  let state = createPackSessionState();

  const batches = fixture.tileChunkIds.map((id, i) => (
    i === 0 ? [MULTI_TILE_MANIFEST_CHUNK_ID, id] : [id]
  ));

  for (const requestedChunkIds of batches) {
    const step = await stepPackSession({
      url,
      summary: fixture.summary,
      state,
      requestedChunkIds,
      pinnedChunkIds: pinned,
      budgetOptions: { maxResidentChunks },
      fetchImpl,
    });
    steps.push({
      seq: step.state.seq,
      requested: [...requestedChunkIds],
      fetched: [...step.fetched],
      evicted: [...step.evicted],
      residentCount: step.chunkCount,
      totalBytes: step.totalBytes,
      pinnedRetained: step.state.residentChunks.has(MULTI_TILE_MANIFEST_CHUNK_ID),
    });
    state = step.state;
  }

  return {
    packId: fixture.summary.packId,
    tileCount,
    pinnedChunkId: MULTI_TILE_MANIFEST_CHUNK_ID,
    pinnedRetained: state.residentChunks.has(MULTI_TILE_MANIFEST_CHUNK_ID),
    finalResident: [...state.residentChunks.keys()],
    totalFetched: steps.reduce((sum, s) => sum + s.fetched.length, 0),
    totalEvicted: steps.reduce((sum, s) => sum + s.evicted.length, 0),
    steps,
  };
}
