# frpak spec — pack archive (.frpak)

Binary archive written by `packages/worldgen` (packager), streamed by
`packages/engine-core` (`stream.stream.cpp`) over OPFS/HTTP range requests.

## On-disk layout

| Section        | Order | Contents                                            |
|----------------|-------|-----------------------------------------------------|
| Header         | 0     | magic `FRPK`, version u32, packId, byteLength, chunkCount, zstd level/blockSize/xxh64 |
| Chunk table    | 1     | per chunk: id, byte offset, sizeCompressed, sizeRaw, codec (`zstd`\|`none`) |
| Payload blocks | 2     | Zstd-compressed blocks, max `blockSize` each         |
| Byte-offset index | 3  | sorted u64 offsets + id hashes for O(log n) seeks   |

## Rules

- Chunks are independently decompressible — no cross-chunk window backrefs.
- Index is mandatory even for single-chunk packs; `keyType` is
  `chunk-id-hash` (default) or `byte-offset`.
- `checksum` covers the concatenated raw payload (xxh64).
- The JSON Schema validates the *manifest sidecar* (`<pack>.frpak.meta.json`)
  emitted next to the binary, not the binary itself.

## Owners

- Written by: `packages/worldgen` (packager).
- Read by: `packages/engine-core` streaming (`stream.stream.h/.cpp`).
- Validated by: `tools/scripts/validate-schemas.mjs`, `packages/asset-lint`.
