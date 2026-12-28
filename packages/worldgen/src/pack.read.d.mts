// Type declarations for pack.read.mjs. Kept in sync with the .mjs export
// by tools/scripts/check-fixture-pack.mjs.

export interface PackManifestChunk {
  id: string;
  offset: number;
  sizeCompressed: number;
  sizeRaw: number;
  codec: 'none' | 'zstd';
}

export interface PackManifestSummary {
  packId: string;
  byteLength: number;
  chunkCount: number;
  createdUtc: string;
  chunks: PackManifestChunk[];
  indexOffset: number;
  indexCount: number;
}

/** Validate a parsed .frpak.meta.json sidecar object; throws on invariant breaks. */
export declare function parsePackManifest(sidecar: unknown): PackManifestSummary;
