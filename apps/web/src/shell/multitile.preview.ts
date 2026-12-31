import { planChunkEviction } from '../../../../packages/worldgen/src/pack/pack.budget.mjs';
import type { PackManifestSummary } from '../../../../packages/worldgen/src/pack/pack.read.mjs';

const MANIFEST_ID = 'multi-tile:manifest';
const TILE_IDS = ['multi-tile:tile-0', 'multi-tile:tile-1', 'multi-tile:tile-2', 'multi-tile:tile-3'];

// Browser-safe synthetic summary so apps/web never bundles node:zlib.
const PREVIEW_SUMMARY: PackManifestSummary = {
  packId: 'multi-tile-test',
  createdUtc: '2026-12-28T00:00:00Z',
  byteLength: 4096,
  chunkCount: 5,
  indexOffset: 3800,
  indexCount: 5,
  chunks: [
    { id: MANIFEST_ID, offset: 0, sizeCompressed: 64, sizeRaw: 64, codec: 'none' },
    { id: TILE_IDS[0], offset: 64, sizeCompressed: 128, sizeRaw: 263, codec: 'zstd' },
    { id: TILE_IDS[1], offset: 192, sizeCompressed: 519, sizeRaw: 519, codec: 'none' },
    { id: TILE_IDS[2], offset: 711, sizeCompressed: 128, sizeRaw: 775, codec: 'zstd' },
    { id: TILE_IDS[3], offset: 839, sizeCompressed: 1031, sizeRaw: 1031, codec: 'none' },
  ],
};

export interface MultiTilePreviewState {
  stepIndex: number;
  resident: string[];
  lastUsedSeq: Record<string, number>;
  totalFetched: number;
  totalEvicted: number;
  lastFetched: string[];
  lastEvicted: string[];
  maxResidentChunks: number;
}

export function createMultiTilePreviewState(maxResidentChunks = 3): MultiTilePreviewState {
  return {
    stepIndex: 0,
    resident: [],
    lastUsedSeq: {},
    totalFetched: 0,
    totalEvicted: 0,
    lastFetched: [],
    lastEvicted: [],
    maxResidentChunks,
  };
}

export function stepMultiTilePreview(
  state: MultiTilePreviewState,
  summary: PackManifestSummary = PREVIEW_SUMMARY,
): MultiTilePreviewState {
  const tileId = TILE_IDS[state.stepIndex % TILE_IDS.length];
  const requested = state.stepIndex === 0 ? [MANIFEST_ID, tileId] : [tileId];
  const plan = planChunkEviction(summary, {
    residentChunkIds: state.resident,
    requestedChunkIds: requested,
    pinnedChunkIds: [MANIFEST_ID],
    lastUsedSeq: state.lastUsedSeq,
    maxResidentChunks: state.maxResidentChunks,
  });

  const nextSeq = state.stepIndex + 1;
  const nextLastUsed = { ...state.lastUsedSeq };
  for (const id of plan.evicted) delete nextLastUsed[id];
  for (const id of requested) nextLastUsed[id] = nextSeq;

  return {
    stepIndex: nextSeq,
    resident: plan.resident,
    lastUsedSeq: nextLastUsed,
    totalFetched: state.totalFetched + plan.toFetch.length,
    totalEvicted: state.totalEvicted + plan.evicted.length,
    lastFetched: plan.toFetch,
    lastEvicted: plan.evicted,
    maxResidentChunks: state.maxResidentChunks,
  };
}

export function formatMultiTilePreview(state: MultiTilePreviewState): string {
  if (state.stepIndex === 0) return 'multi-tile idle (opt-in)';
  return `multi-tile step ${state.stepIndex} · fetched ${state.totalFetched} · resident ${state.resident.length}/${state.maxResidentChunks} · evicted ${state.totalEvicted}`;
}
