import { parseBuildings } from './tile.parse.mjs';
import { METERS_PER_DEG_LAT, METERS_PER_DEG_LON_EQUATOR, buildTileManifest } from './tile.quantize.mjs';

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

// Synthetic Strasbourg-style square, not surveyed GIS. Metres: 4 x 3 m
// vendor huts, 10 to 12 m deep perimeter houses, 3.2 m storeys and
// clear pedestrian lanes of at least 4 m between the interior buildings.
const layout = [
  [880001, 'South House A', 3, -19, -24, -4, -14],
  [880002, 'South House B', 4, 10, -24, 30, -12],
  [880003, 'Central Kiosk', 1, -2, 2, 2, 6],
  [880004, 'Bretzel Stall', 1, 2, -12, 6, -9],
  [880005, 'Bakery Booth', 1, -10, -8, -6, -5],
  [880006, 'Wine Stall', 1, 15, 2, 19, 5],
  [880007, 'West Arcade', 5, -30, -24, -20, 12],
  [880008, 'North Townhouse', 4, -20, 14, 30, 24],
];
const lon = 7.752;
const lat = 48.585;
const east = x => lon + x / (METERS_PER_DEG_LON_EQUATOR * Math.cos(lat * Math.PI / 180));
const north = y => lat + y / METERS_PER_DEG_LAT;

export const STRASBOURG_MARKET_COURTYARD_GEOJSON = Object.freeze({
  type: 'FeatureCollection',
  features: layout.map(([id, name, levels, minX, minY, maxX, maxY]) =>
    rectFeature(id, name, levels, east(minX), north(minY), east(maxX), north(maxY))),
});

export function buildMarketCourtyardManifest() {
  return buildTileManifest(parseBuildings(STRASBOURG_MARKET_COURTYARD_GEOJSON));
}

// All consumers use the same decoded and centered coordinates as the renderer.
const manifest = buildMarketCourtyardManifest();
const scale = manifest.vertexLayout.pos.scale;
const boxes = manifest.buildings.map(building => {
  const xs = building.vertices.map(v => v.pos[0] * scale);
  const ys = building.vertices.map(v => v.pos[1] * scale);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys),
    height: Math.max(...building.vertices.map(v => v.pos[2] * scale)) };
});
const centerX = (Math.min(...boxes.map(b => b.minX)) + Math.max(...boxes.map(b => b.maxX))) / 2;
const centerY = (Math.min(...boxes.map(b => b.minY)) + Math.max(...boxes.map(b => b.maxY))) / 2;
export const MARKET_BUILDINGS = Object.freeze(boxes.map(b => Object.freeze({
  minX: b.minX - centerX, maxX: b.maxX - centerX,
  minY: b.minY - centerY, maxY: b.maxY - centerY, height: b.height,
})));
export const MARKET_STALL_CENTERS = Object.freeze(MARKET_BUILDINGS.slice(3, 6).map(b => Object.freeze({
  x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2,
})));
