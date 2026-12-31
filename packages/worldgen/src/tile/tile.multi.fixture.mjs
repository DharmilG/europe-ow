import { buildPack } from '../pack/pack.package.mjs';
import { parsePackManifest } from '../pack/pack.read.mjs';

export const MULTI_TILE_PACK_ID = 'multi-tile-test';
export const MULTI_TILE_MANIFEST_CHUNK_ID = 'multi-tile:manifest';
export const MULTI_TILE_MAX_TILES = 64;

export function multiTileChunkId(index) {
  return `multi-tile:tile-${index}`;
}

export function buildSyntheticMultiTilePack({
  createdUtc = '2026-12-28T00:00:00Z',
  tileCount = 4,
} = {}) {
  if (!Number.isInteger(tileCount) || tileCount < 1 || tileCount > MULTI_TILE_MAX_TILES) {
    throw new Error(`tileCount must be an integer 1..${MULTI_TILE_MAX_TILES}, got ${JSON.stringify(tileCount)}`);
  }
  const payloads = new Map();
  const tileChunks = [];
  for (let i = 0; i < tileCount; i++) {
    const id = multiTileChunkId(i);
    const fill = 'abcd'[i % 4];
    const payload = Buffer.from(`tile-${i}:${fill.repeat(256 * (i + 1))}`);
    payloads.set(id, payload);
    tileChunks.push({ id, payload, codec: i % 2 === 0 ? 'zstd' : 'none' });
  }
  const manifestPayload = Buffer.from(
    JSON.stringify({ tileCount, tiles: tileChunks.map((c) => c.id) }),
    'utf8',
  );
  payloads.set(MULTI_TILE_MANIFEST_CHUNK_ID, manifestPayload);

  const pack = buildPack({
    packId: MULTI_TILE_PACK_ID,
    createdUtc,
    chunks: [
      { id: MULTI_TILE_MANIFEST_CHUNK_ID, payload: manifestPayload, codec: 'none' },
      ...tileChunks,
    ],
  });
  return {
    pack,
    summary: parsePackManifest(pack.sidecar),
    tileChunkIds: tileChunks.map((c) => c.id),
    payloads,
  };
}
