import type { PackManifestSummary } from './pack.read.js';
import type { ChunkRangeOptions, ChunkRangePlan } from './pack.plan.js';

export interface RangeFetchResponseLike {
  status: number;
  headers?: { get(name: string): string | null };
  arrayBuffer(): Promise<ArrayBuffer>;
}

export type RangeFetchImpl = (
  url: string,
  init?: { headers?: Record<string, string> },
) => Promise<RangeFetchResponseLike>;

export interface PlannedFetchRequest {
  start: number;
  end: number;
  header: string;
  status: number;
}

export interface PlannedFetchResult {
  plan: ChunkRangePlan;
  chunks: Map<string, Uint8Array>;
  requests: PlannedFetchRequest[];
}

export declare function slicePlannedChunks(
  summary: PackManifestSummary,
  plan: ChunkRangePlan,
  rangeBytes: Uint8Array[],
): Map<string, Uint8Array>;

export declare function fetchPlannedChunks(args: {
  url: string;
  summary: PackManifestSummary;
  chunkIds: string[];
  options?: ChunkRangeOptions;
  fetchImpl?: RangeFetchImpl;
}): Promise<PlannedFetchResult>;
