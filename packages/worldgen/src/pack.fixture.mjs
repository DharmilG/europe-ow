// Step 3 synthetic fixture packager for packages/worldgen.
// Builds a deterministic in-memory .frpak manifest (no file I/O, no real
// payloads) so the sidecar contract in schemas/frpak.spec.md can be
// tested before the real packager exists. If this output ever disagrees
// with frpak.schema.json / the binary layout, the fixture is wrong —
// fix the fixture (or, with sign-off, the spec), never both silently.

import { fnv1a64Hex, isValidChunkId } from './pack.types.mjs';

/** Binary header size in bytes (frpak.spec.md layout, minimum header). */
export const FIXTURE_HEADER_BYTES = 53;
/** Chunk-table entry size in bytes (frpak.spec.md layout). */
export const FIXTURE_CHUNK_ENTRY_BYTES = 32;

/**
 * @typedef {{ id: string, sizeRaw: number }} ChunkSpec
 * @typedef {{ id: string, idHash: string, offset: number, sizeRaw: number, sizeCompressed: number, codec: 'none' }} FixtureChunk
 */

/**
 * Build a synthetic manifest: contiguous payloads after header+table,
 * byte-offset index sorted ascending. Codec is always 'none' in the
 * fixture (sizeCompressed == sizeRaw) — compression lands with the real
 * packager and does not change offsets logic.
 *
 * @param {ChunkSpec[]} specs non-empty, unique valid ids
 * @returns {{header: object, chunks: FixtureChunk[], index: object}}
 */
export function buildSyntheticPack(specs) {
  if (!Array.isArray(specs) || specs.length === 0) {
    throw new Error('buildSyntheticPack: specs must be a non-empty array');
  }
  const seen = new Set();
  for (const spec of specs) {
    if (!isValidChunkId(spec.id)) throw new Error(`invalid chunk id: ${spec.id}`);
    if (seen.has(spec.id)) throw new Error(`duplicate chunk id: ${spec.id}`);
    seen.add(spec.id);
    if (!Number.isInteger(spec.sizeRaw) || spec.sizeRaw < 0) {
      throw new Error(`sizeRaw must be a non-negative integer for ${spec.id}`);
    }
  }

  let offset = FIXTURE_HEADER_BYTES + specs.length * FIXTURE_CHUNK_ENTRY_BYTES;
  const chunks = specs.map((spec) => {
    const chunk = {
      id: spec.id,
      idHash: fnv1a64Hex(spec.id),
      offset,
      sizeRaw: spec.sizeRaw,
      sizeCompressed: spec.sizeRaw,
      codec: 'none',
    };
    offset += spec.sizeRaw;
    return chunk;
  });

  return {
    header: {
      packId: 'fixture-synthetic',
      byteLength: offset,
      chunkCount: chunks.length,
      createdUtc: '2026-12-28T00:00:00Z',
    },
    chunks,
    index: {
      offset,
      count: chunks.length,
      keyType: 'byte-offset',
      sorted: true,
      entries: chunks.map((c) => ({ offset: c.offset, idHash: c.idHash })),
    },
  };
}

/** Default two-chunk fixture used by the tests (deterministic bytes). */
export const DEFAULT_FIXTURE_SPECS = Object.freeze([
  { id: 'fixture:tile-a', sizeRaw: 128 },
  { id: 'fixture:tile-b', sizeRaw: 64 },
]);
