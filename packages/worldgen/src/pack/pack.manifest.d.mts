export interface MultiTileSessionStepSummary {
  seq: number;
  requested: string[];
  fetched: string[];
  evicted: string[];
  residentCount: number;
  totalBytes: number;
  pinnedRetained: boolean;
}

export interface MultiTileManifestSessionReport {
  packId: string;
  tileCount: number;
  pinnedChunkId: string;
  pinnedRetained: boolean;
  finalResident: string[];
  totalFetched: number;
  totalEvicted: number;
  steps: MultiTileSessionStepSummary[];
}

export declare function runMultiTileManifestSession(options?: {
  tileCount?: number;
  createdUtc?: string;
  maxResidentChunks?: number;
}): Promise<MultiTileManifestSessionReport>;
