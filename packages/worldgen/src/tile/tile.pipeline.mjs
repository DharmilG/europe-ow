import { STRASBOURG_FIXTURE_GEOJSON } from './tile.fixture.mjs';
import { parseBuildings } from './tile.parse.mjs';
import { parseOsmPbf } from './tile.pbf.mjs';
import { buildTileManifest } from './tile.quantize.mjs';
import { buildPack, writePackFiles } from '../pack/pack.package.mjs';

export const FIXTURE_PACK_ID = 'strasbourg-fix';

export const TILE_MANIFEST_CHUNK_ID = 'strasbourg:tile-manifest';
export const BUILDINGS_GEOJSON_CHUNK_ID = 'strasbourg:buildings-geojson';
export const BUILDINGS_PBF_CHUNK_ID = 'strasbourg:buildings-pbf';

function fixtureChunks(manifest, pbfBytes) {
  return [
    {
      id: TILE_MANIFEST_CHUNK_ID,
      payload: Buffer.from(JSON.stringify(manifest), 'utf8'),
      codec: 'zstd',
    },
    pbfBytes
      ? { id: BUILDINGS_PBF_CHUNK_ID, payload: Buffer.from(pbfBytes), codec: 'zstd' }
      : {
          id: BUILDINGS_GEOJSON_CHUNK_ID,
          payload: Buffer.from(JSON.stringify(STRASBOURG_FIXTURE_GEOJSON), 'utf8'),
          codec: 'zstd',
        },
  ];
}
export function buildStrasbourgFixturePack({ createdUtc, pbfBytes, bbox }) {
  let parsed;
  let pbfStats = null;
  if (pbfBytes) {
    const result = parseOsmPbf(pbfBytes, { bbox });
    if (!result.origin) {
      throw new Error(`PBF ingest produced no buildings (stats: ${JSON.stringify(result.stats)})`);
    }
    parsed = { origin: result.origin, buildings: result.buildings };
    pbfStats = result.stats;
  } else {
    parsed = parseBuildings(STRASBOURG_FIXTURE_GEOJSON);
  }
  const manifest = buildTileManifest(parsed);
  const pack = buildPack({
    packId: FIXTURE_PACK_ID,
    createdUtc,
    chunks: fixtureChunks(manifest, pbfBytes),
  });
  return {
    buildings: parsed.buildings,
    manifest,
    sourceKind: pbfBytes ? 'pbf' : 'geojson',
    pbfStats,
    pack,
  };
}

export async function writeStrasbourgFixturePack({ outDir, createdUtc, pbfBytes, bbox }) {
  const built = buildStrasbourgFixturePack({ createdUtc, pbfBytes, bbox });
  const { binaryPath, sidecarPath } = await writePackFiles({
    outDir,
    packId: FIXTURE_PACK_ID,
    createdUtc,
    chunks: fixtureChunks(built.manifest, pbfBytes),
  });
  return { ...built, binaryPath, sidecarPath };
}
