# frpak spec — pack archive (.frpak)

Binary archive written by `packages/worldgen` (packager), streamed by
`packages/engine-core` (`stream.stream.cpp`) over OPFS/HTTP range requests.

**Sign-off (audit pass):** the JSON Schema (`frpak.schema.json`) validates the
**manifest sidecar** `<pack>.frpak.meta.json` emitted next to the binary —
never the binary itself. The binary layout below is the C++ side contract.

## Binary layout (little-endian)

| Offset | Size            | Field              | Notes                                    |
|--------|-----------------|--------------------|------------------------------------------|
| 0      | 4               | magic              | ASCII `FRPK` (0x46 0x52 0x50 0x4B)       |
| 4      | 4               | version            | u32 LE, currently 1                      |
| 8      | 4               | headerSize         | u32 LE, bytes from 0 to start of chunk table |
| 12     | 4               | chunkCount         | u32 LE                                   |
| 16     | 16              | packId             | NUL-padded UTF-8, matches sidecar `header.packId` |
| 32     | 1               | zstdLevel          | u8, 1–22                                 |
| 33     | 4               | zstdBlockSize      | u32 LE, ≥1024                            |
| 37     | 8               | payloadXxh64       | u64 LE over concatenated *raw* payloads  |
| 45     | 4               | indexOffset        | u32 LE, absolute byte offset of the index |
| 49     | 4               | indexCount         | u32 LE, == `chunkCount`                  |
| 53     | (headerSize−53) | reserved           | zero-filled; readers must skip           |

Chunk table follows the header, `chunkCount` entries of 32 bytes each:

| Rel. offset | Size | Field           | Notes                                    |
|-------------|------|-----------------|------------------------------------------|
| 0           | 8    | idHash          | u64 FNV-1a of chunk id (see sidecar)     |
| 8           | 8    | offset          | u64 LE absolute byte offset of payload   |
| 16          | 4    | sizeCompressed  | u32 LE                                   |
| 20          | 4    | sizeRaw         | u32 LE                                   |
| 24          | 1    | codec           | u8: 0 = `zstd`, 1 = `none`               |
| 25          | 7    | reserved        | zero-filled                              |

Byte-offset index (at `indexOffset`): `indexCount` × (u64 offset + u64
idHash), sorted ascending by offset — enables O(log n) reverse lookup for
"which chunk owns byte N" on range-request paths.

Payload blocks: independent Zstd frames, max `zstdBlockSize` each, never
crossing chunk boundaries.

## Sidecar fields (validated by the JSON Schema)

- `header.zstd.checksum` — `xxh64:<16 hex>`, must equal binary `payloadXxh64`.
- `chunks[].id` — the pre-hash chunk id; packagers must document the FNV-1a
  64 input encoding (UTF-8, no NUL) next to every emitted pack.
- `index.keyType` — `chunk-id-hash` (default) or `byte-offset`.

## Rules & edge cases

- Chunks are independently decompressible — no cross-chunk window backrefs.
  Lint rejects packs whose chunk `sizeCompressed` spans neighbors.
- Empty chunks (`sizeRaw == 0`) are legal; codec must then be `none`.
- `indexOffset == 0` in an unfinished pack marks the index as absent;
  finished packs always carry an index, even single-chunk ones.
- Readers must treat `version > 1` as unsupported, not "best effort".
- Streaming reads never decompress beyond the requested chunk; range
  requests target `[offset, offset + sizeCompressed)`.

## Owners

- Written by: `packages/worldgen` (packager).
- Read by: `packages/engine-core` streaming (`stream.stream.h/.cpp`).
- Validated by: `tools/scripts/validate-schemas.mjs` (sidecar), `packages/asset-lint`.
