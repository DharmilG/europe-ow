import { STRASBOURG_FIXTURE_GEOJSON } from './tile.fixture.mjs';
import { parseBuildings } from './tile.parse.mjs';
import { buildTileManifest } from './tile.quantize.mjs';

function rectFeature(osmId, name, levels, minLon, minLat, maxLon, maxLat) {
  return {
    type: 'Feature',
    properties: { osm_id: osmId, name, building: 'yes', 'building:levels': levels },
    geometry: {
      type: 'Polygon',
      coordinates: [[
        [minLon, minLat],
        [maxLon, minLat],
        [maxLon, maxLat],
        [minLon, maxLat],
        [minLon, minLat],
      ]],
    },
  };
}

export const STRASBOURG_MARKET_COURTYARD_GEOJSON = Object.freeze({
  type: 'FeatureCollection',
  features: [
    ...STRASBOURG_FIXTURE_GEOJSON.features,
    rectFeature(880004, 'Bretzel Stall', 1, 7.7524, 48.5850, 7.75265, 48.58518),
    rectFeature(880005, 'Bakery Booth', 2, 7.7520, 48.5851, 7.75225, 48.58528),
    rectFeature(880006, 'Wine Stall', 2, 7.75275, 48.5853, 7.7530, 48.58548),
    rectFeature(880007, 'West Arcade', 5, 7.7510, 48.5847, 7.75135, 48.5855),
    rectFeature(880008, 'North Townhouse', 4, 7.7516, 48.58585, 7.7532, 48.58615),
  ],
});

export function buildMarketCourtyardManifest() {
  return buildTileManifest(parseBuildings(STRASBOURG_MARKET_COURTYARD_GEOJSON));
}
