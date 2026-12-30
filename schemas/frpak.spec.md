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
| 24          | 1    | codec           | u8: 0 = `none` (raw/sentinel), 1 = `zstd`               |
| 25          | 7    | reserved        | zero-filled                              |

Byte-offset index (at `indexOffset`): `indexCount` × (u64 offset + u64
idHash), sorted ascending by offset — enables O(log n) reverse lookup for
"which chunk owns byte N" on range-request paths.

Payload blocks: independent Zstd frames, max `zstdBlockSize` each, never
crossing chunk boundaries.

## Sidecar fields (validated by the JSON Schema)

- `header.zstd.checksum` — `xxh64:<16 hex>`, must equal binary `payloadXxh64`.
- `chunks[].id` — the pre-hash chunk id; its FNV-1a 64 encoding is canonical
  (see "Canonical FNV-1a hash-input encoding" below).
- `index.keyType` — `chunk-id-hash` (default) or `byte-offset`.

## Canonical FNV-1a hash-input encoding (normative, Step 2)

The `idHash` column (chunk table, u64 LE) and the sidecar index are keyed by
FNV-1a 64 over the chunk id. Packagers **must** implement exactly this:

- **Algorithm:** FNV-1a 64-bit. `hash = 0xcbf29ce484222325` (offset basis,
  14695981039346656037); for each byte `b`: `hash ^= b`, then
  `hash = (hash * 0x100000001b3) mod 2^64` (prime 1099511628211).
- **Input bytes:** the chunk `id` string encoded as UTF-8, exactly as it
  appears in the sidecar `chunks[].id`. No NUL terminator, no length prefix,
  no case folding (ids are already restricted to lowercase
  `^[a-z0-9:._-]+$` by the schema, so this is unambiguous ASCII).
- **Output:** u64 written little-endian into the chunk table; in JSON
  sidecars it may be shown as 16 lowercase hex digits, zero-padded.
- **Reference implementation:** `packages/worldgen/src/pack.types.mjs`
  (`fnv1a64` / `fnv1a64Hex`) — the packager and any re-implementation must
  match its test vectors.

Test vectors (must all hold):

| Input      | FNV-1a 64 (hex, big-endian display) |
|------------|--------------------------------------|
| `""`       | `cbf29ce484222325` (offset basis)    |
| `"a"`      | `af63dc4c8601ec8c`                   |
| `"foobar"` | `85944171f73967e8`                   |

Edge cases: duplicate ids in one pack are a packager **error** (hash
collisions between distinct ids are accepted — ids are the identity, the
hash is only an index key); an empty pack (`chunkCount == 0`) has an empty
index and `payloadXxh64` over zero bytes equals the xxh64 of empty input.

### Codec-none packs (Step 5, Option B addendum)

Fixture/early packs may store every chunk with codec `none` (raw payload,
no Zstd yet). For such packs the binary header's `zstdLevel` byte,
`zstdBlockSize`, and `payloadXxh64` fields carry the sentinel value `0`,
and the sidecar **omits** `header.zstd` (including `checksum`) entirely.
Emitting a fabricated checksum is forbidden; when Zstd chunks land, the
level/block-size must be real (≥1024) and `payloadXxh64` must be the true
xxh64 of the concatenated raw payloads. The 16-byte `packId` field also
bounds pack ids in binary packs: packagers must reject ids longer than
16 bytes (the sidecar regex alone does not bound length).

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
