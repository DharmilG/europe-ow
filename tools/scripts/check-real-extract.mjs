#!/usr/bin/env node
// Local-only real-extract smoke check for the OSM PBF reader
// (packages/worldgen/src/tile.pbf.mjs). NOT part of CI: it needs a
// gitignored extract under data/osm/. With no extract present it prints
// download instructions and exits 0 (skip).
//
// Suggested sources (pick one, save as data/osm/strasbourg.osm.pbf):
//   BBBike city extract (~41 MB, updated daily):
//     https://download.bbbike.org/osm/bbbike/Strassburg/Strassburg.osm.pbf
//   Geofabrik Alsace (~127 MB, includes relations):
//     https://download.geofabrik.de/europe/france/alsace/alsace-latest.osm.pbf
//
// Env override: ERW_OSM_PBF=/path/to/file.osm.pbf
// Output: console summary + data/osm/real-extract-report.json (gitignored).
import { readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseHeaderBbox, parseOsmPbf, readPbfBlobs } from '../../packages/worldgen/src/tile/tile.pbf.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
import { BROGLIE_BBOX, BROGLIE_ORIGIN, projectBroglieRing, buildBroglieManifest } from '../../packages/worldgen/src/tile/tile.broglie.fixture.mjs';
const REQUESTED_BBOX = BROGLIE_BBOX;
const CANDIDATES = [
  process.env.ERW_OSM_PBF,
  'data/osm/strasbourg.osm.pbf',
  'data/osm/alsace-latest.osm.pbf',
  'data/osm/bas-rhin-latest.osm.pbf',
].filter(Boolean);

async function firstExisting() {
  for (const candidate of CANDIDATES) {
    try {
      const info = await stat(join(root, candidate));
      if (info.isFile()) return { path: candidate, bytes: info.size };
    } catch { /* keep looking */ }
  }
  return null;
}

const found = await firstExisting();
if (!found) {
  console.log(`FALLBACK: no local PBF; deterministic Broglie manifest (${buildBroglieManifest().buildings.length} buildings).`);
  console.log('Download one, e.g.:');
  console.log('  curl -L -o data/osm/strasbourg.osm.pbf https://download.bbbike.org/osm/bbbike/Strassburg/Strassburg.osm.pbf');
  console.log('then re-run: node tools/scripts/check-real-extract.mjs');
  process.exit(0);
}

const bytes = await readFile(join(root, found.path));
const first = readPbfBlobs(bytes).next();
const headerBbox = !first.done && first.value.type === 'OSMHeader'
  ? parseHeaderBbox(first.value.data)
  : null;
const effectiveBbox = headerBbox ? {
  minLon: Math.max(REQUESTED_BBOX.minLon, headerBbox.minLon),
  minLat: Math.max(REQUESTED_BBOX.minLat, headerBbox.minLat),
  maxLon: Math.min(REQUESTED_BBOX.maxLon, headerBbox.maxLon),
  maxLat: Math.min(REQUESTED_BBOX.maxLat, headerBbox.maxLat),
} : REQUESTED_BBOX;
if (effectiveBbox.minLon >= effectiveBbox.maxLon || effectiveBbox.minLat >= effectiveBbox.maxLat) {
  console.error(`FAIL: requested bbox does not intersect OSMHeader bbox ${JSON.stringify(headerBbox)}`);
  process.exit(1);
}

const started = Date.now();
let result;
try {
  result = parseOsmPbf(bytes, { bbox: effectiveBbox, intersectsBbox: true });
} catch (error) {
  console.error(`FAIL: parsing ${found.path}: ${error.message}`);
  process.exit(1);
}
const elapsedMs = Date.now() - started;

const report = {
  file: found.path,
  bytes: bytes.length,
  headerBbox,
  requestedBbox: REQUESTED_BBOX,
  effectiveBbox,
  elapsedMs,
  origin: BROGLIE_ORIGIN,
  projectedBuildings: result.buildings.map(b=>({id:b.id,ring:projectBroglieRing(b.ring)})),
  stats: result.stats,
  sampleBuildings: result.buildings.slice(0, 3).map((b) => ({
    id: b.id, name: b.name, levels: b.levels, ringPoints: b.ring.length,
  })),
  notes: [
    'Nodes stream across blocks: ways reference nodes from earlier blocks (retention bbox+margin prunes memory; without bbox all nodes are retained).',
    'building:levels in the wild includes "0", decimals and semicolon lists — reader clamps to first numeric token >= 1.',
    'skippedMissingNode with a bbox mostly counts ways whose nodes were pruned outside the retention bbox, not corrupt data.',
    'Relations are counted (stats.relations) but multipolygon buildings carried by relations are not yet resolved.',
  ],
};

await writeFile(
  join(root, 'data', 'osm', 'real-extract-report.json'),
  `${JSON.stringify(report, null, 2)}\n`,
  'utf8',
).catch(() => {});

console.log(`file: ${relative(root, join(root, found.path))} (${bytes.length} bytes) in ${elapsedMs}ms`);
console.log(`headerBbox: ${JSON.stringify(headerBbox)}`);
console.log(`stats: ${JSON.stringify(result.stats)}`);
console.log(`buildings in bbox: ${result.buildings.length}`);
console.log(`report: ${relative(root, join(root, 'data', 'osm', 'real-extract-report.json'))} (gitignored)`);

if (result.buildings.length === 0) {
  console.error('FAIL: no buildings found in requested bbox');
  process.exit(1);
}
console.log('real-extract smoke check passed');
