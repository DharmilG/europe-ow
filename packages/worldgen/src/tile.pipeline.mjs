// Step 5 (Option B) end-to-end fixture pipeline for worldgen:
// GeoJSON fixture -> parsed buildings -> quantized .frtile manifest ->
// .frpak binary + sidecar (in memory, or written via writeFixturePack).
// Deterministic given a fixed createdUtc (asserted in tests).

import { STRASBOURG_FIXTURE_GEOJSON } from './tile.fixture.mjs';
import { parseBuildings } from './tile.parse.mjs';
import { buildTileManifest } from './tile.quantize.mjs';
import { buildPack, writePackFiles } from './pack.package.mjs';

/** Fixture pack id (fits the 16-byte binary header field). */
export const FIXTURE_PACK_ID = 'strasbourg-fix';

export const TILE_MANIFEST_CHUNK_ID = 'strasbourg:tile-manifest';
export const BUILDINGS_GEOJSON_CHUNK_ID = 'strasbourg:buildings-geojson';

/**
 * @param {{ createdUtc: string }} input fixed timestamp for determinism
 * @returns {{ buildings: object[], manifest: object, pack: { binary: Buffer, sidecar: object } }}
 */
export function buildStrasbourgFixturePack({ createdUtc }) {
  const parsed = parseBuildings(STRASBOURG_FIXTURE_GEOJSON);
  const manifest = buildTileManifest(parsed);
  const pack = buildPack({
    packId: FIXTURE_PACK_ID,
    createdUtc,
    chunks: [
      {
        id: TILE_MANIFEST_CHUNK_ID,
        payload: Buffer.from(JSON.stringify(manifest), 'utf8'),
      },
      {
        id: BUILDINGS_GEOJSON_CHUNK_ID,
        payload: Buffer.from(JSON.stringify(STRASBOURG_FIXTURE_GEOJSON), 'utf8'),
      },
    ],
  });
  return { buildings: parsed.buildings, manifest, pack };
}

/**
 * Build the fixture pack and write it under `outDir` (e.g. gitignored
 * packs/strasbourg-fixture). Returns built objects plus file paths.
 *
 * @param {{ outDir: string, createdUtc: string }} input
 */
export async function writeStrasbourgFixturePack({ outDir, createdUtc }) {
  const built = buildStrasbourgFixturePack({ createdUtc });
  const { binaryPath, sidecarPath } = await writePackFiles({
    outDir,
    packId: FIXTURE_PACK_ID,
    createdUtc,
    chunks: [
      {
        id: TILE_MANIFEST_CHUNK_ID,
        payload: Buffer.from(JSON.stringify(built.manifest), 'utf8'),
      },
      {
        id: BUILDINGS_GEOJSON_CHUNK_ID,
        payload: Buffer.from(JSON.stringify(STRASBOURG_FIXTURE_GEOJSON), 'utf8'),
      },
    ],
  });
  return { ...built, binaryPath, sidecarPath };
}
