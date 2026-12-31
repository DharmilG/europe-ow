import type { PackManifestSummary } from './pack.read.js';
import type { ChunkEvictionOptions, ChunkEvictionPlan } from './pack.budget.mjs';
import type { ChunkRangeOptions, ChunkRangePlan } from './pack.plan.js';
import type { PlannedFetchRequest, RangeFetchImpl } from './pack.fetch.mjs';

export interface PackSessionState {
  residentChunks: Map<string, Uint8Array>;
  lastUsedSeq: Record<string, number>;
  seq: number;
}

export interface PackSessionStepResult {
  state: PackSessionState;
  budget: ChunkEvictionPlan;
  plan: ChunkRangePlan | null;
  requests: PlannedFetchRequest[];
  fetched: string[];
  evicted: string[];
  totalBytes: number;
  chunkCount: number;
}

export declare function createPackSessionState(options?: {
  residentChunks?: Map<string, Uint8Array>;
  lastUsedSeq?: Record<string, number>;
  seq?: number;
}): PackSessionState;

export declare function stepPackSession(args: {
  url: string;
  summary: PackManifestSummary;
  state?: PackSessionState;
  requestedChunkIds: string[];
  pinnedChunkIds?: string[];
  budgetOptions?: Omit<ChunkEvictionOptions, 'residentChunkIds' | 'requestedChunkIds' | 'pinnedChunkIds' | 'lastUsedSeq'>;
  rangeOptions?: ChunkRangeOptions;
  fetchImpl?: RangeFetchImpl;
}): Promise<PackSessionStepResult>;
