import type { PackManifestSummary } from './pack.read.js';

export interface ChunkEvictionOptions {
  residentChunkIds?: string[];
  requestedChunkIds?: string[];
  pinnedChunkIds?: string[];
  lastUsedSeq?: Record<string, number>;
  maxResidentChunks?: number;
  maxResidentBytes?: number;
}

export interface ChunkEvictionPlan {
  packId: string | null;
  resident: string[];
  toFetch: string[];
  evicted: string[];
  keptBytes: number;
  fetchBytes: number;
  totalBytes: number;
  chunkCount: number;
}

export declare const DEFAULT_MAX_RESIDENT_CHUNKS: number;
export declare const DEFAULT_MAX_RESIDENT_BYTES: number;

export declare function planChunkEviction(
  summary: PackManifestSummary,
  options?: ChunkEvictionOptions,
): ChunkEvictionPlan;
