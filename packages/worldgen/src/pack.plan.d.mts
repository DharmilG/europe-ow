import type { PackManifestSummary } from './pack.read.js';

export interface ChunkRange {
  start: number;
  end: number;
  chunkIds: string[];
}

export interface ChunkRangePlan {
  packId: string | null;
  ranges: ChunkRange[];
  totalBytes: number;
  chunkCount: number;
}

export interface ChunkRangeOptions {
  maxRanges?: number;
  maxBytes?: number;
  mergeGapBytes?: number;
}

export declare const DEFAULT_MAX_RANGES: number;
export declare const DEFAULT_MAX_BYTES: number;

export declare function planChunkRanges(
  summary: PackManifestSummary,
  chunkIds: string[],
  options?: ChunkRangeOptions,
): ChunkRangePlan;

export declare function rangeHeaderValue(range: ChunkRange): string;
