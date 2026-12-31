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

export declare function parsePackManifest(sidecar: unknown): PackManifestSummary;

export declare function extractChunkPayload(
  packBytes: Uint8Array,
  chunk: PackManifestChunk,
): Uint8Array;

export declare function zstdDecoderAvailable(): boolean;
