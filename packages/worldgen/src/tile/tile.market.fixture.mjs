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
  [880004, 'Bretzel Stall', 1, 2, -11, 6, -8],
  [880005, 'Bakery Booth', 1, -11, -7, -7, -4],
  [880006, 'Wine Stall', 1, 16, 0, 20, 3],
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

// Synthetic adjacent block in the existing market's centered metre frame.
// The 14 m canal separates a 10 m near-bank clearance from a 6 m far quay.
export const MARKET_QUAY = Object.freeze({
  nearLand: Object.freeze({ minX: -36, maxX: 40, minY: -30, maxY: 30 }),
  water: Object.freeze({ minX: 40, maxX: 54, minY: -30, maxY: 30, dropMeters: 0.9 }),
  farLand: Object.freeze({ minX: 54, maxX: 106, minY: -30, maxY: 30 }),
});

const quayLayout = [
  [880009, 'Quay House South', 3, 60, -24, 74, -10],
  [880010, 'Quay House Middle', 4, 60, -6, 74, 6],
  [880011, 'Quay House North', 3, 60, 10, 74, 24],
];

export const STRASBOURG_MARKET_QUAY_GEOJSON = Object.freeze({
  type: 'FeatureCollection',
  features: quayLayout.map(([id, name, levels, minX, minY, maxX, maxY]) =>
    rectFeature(id, name, levels, east(minX), north(minY), east(maxX), north(maxY))),
});

export function buildMarketQuayManifest() {
  return buildTileManifest(parseBuildings(STRASBOURG_MARKET_QUAY_GEOJSON));
}

// The adjacent manifest has its own quantization origin; the renderer places
// its centered XY mesh at this explicit centre in the market frame.
export const MARKET_QUAY_BLOCK_CENTER = Object.freeze({ x: 67, y: 0 });

// Dry land and canal use one metre frame. Shallow shelves extend three
// metres into each bank; the south crossing spans the entire canal.
export const MARKET_WORLD_BOUNDS = Object.freeze({
  minX: MARKET_QUAY.nearLand.minX, maxX: MARKET_QUAY.farLand.maxX,
  minY: MARKET_QUAY.water.minY, maxY: MARKET_QUAY.water.maxY,
});
export const MARKET_SHALLOW_WIDTH = 3;
// Recessed submersible shelves: 0.9 m freeboard, 2.05 m water depth.
export const MARKET_WADE_DEPTH = 2.05;
export const MARKET_CANAL_ACCESS = Object.freeze({ minY: -18, maxY: -8, rampMeters: 1.8 });
export const MARKET_DEEP_DEPTH = 3.2;
export const MARKET_BRIDGE = Object.freeze({
  minX: MARKET_QUAY.water.minX, maxX: MARKET_QUAY.water.maxX, minY: -29, maxY: -25,
});
// The north pedestrian bridge completes a second dry link between banks.
export const MARKET_NORTH_BRIDGE = Object.freeze({
  minX: MARKET_QUAY.water.minX, maxX: MARKET_QUAY.water.maxX, minY: 26, maxY: 29,
});
export const MARKET_BRIDGES = Object.freeze([MARKET_BRIDGE, MARKET_NORTH_BRIDGE]);

// Shared solid bank segments exclude both bridges and the access opening.
export const MARKET_BANK_SEGMENTS = Object.freeze([
  Object.freeze({ minY: MARKET_QUAY.water.minY, maxY: MARKET_BRIDGE.minY }),
  Object.freeze({ minY: MARKET_BRIDGE.maxY, maxY: MARKET_CANAL_ACCESS.minY }),
  Object.freeze({ minY: MARKET_CANAL_ACCESS.maxY, maxY: MARKET_NORTH_BRIDGE.minY }),
  Object.freeze({ minY: MARKET_NORTH_BRIDGE.maxY, maxY: MARKET_QUAY.water.maxY }),
]);
export const MARKET_DEEP_CHANNEL = Object.freeze({
  minX: MARKET_QUAY.water.minX + MARKET_SHALLOW_WIDTH,
  maxX: MARKET_QUAY.water.maxX - MARKET_SHALLOW_WIDTH,
  minY: MARKET_QUAY.water.minY, maxY: MARKET_QUAY.water.maxY,
});

function centeredManifestBounds(manifest, centre) {
  const scale = manifest.vertexLayout.pos.scale;
  const boxes = manifest.buildings.map(building => {
    const xs = building.vertices.map(v => v.pos[0] * scale);
    const ys = building.vertices.map(v => v.pos[1] * scale);
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys),
      height: Math.max(...building.vertices.map(v => v.pos[2] * scale)) };
  });
  const centerX = (Math.min(...boxes.map(b => b.minX)) + Math.max(...boxes.map(b => b.maxX))) / 2;
  const centerY = (Math.min(...boxes.map(b => b.minY)) + Math.max(...boxes.map(b => b.maxY))) / 2;
  return Object.freeze(boxes.map(b => Object.freeze({
    minX: b.minX - centerX + centre.x, maxX: b.maxX - centerX + centre.x,
    minY: b.minY - centerY + centre.y, maxY: b.maxY - centerY + centre.y, height: b.height,
  })));
}
export const MARKET_QUAY_BUILDINGS = centeredManifestBounds(buildMarketQuayManifest(), MARKET_QUAY_BLOCK_CENTER);

// Independent two-house secondary tram square beyond the opposite quay.
// The free courtyard between houses links the tram stop and hall approach.
const secondaryLayout = [
  [880012, 'Secondary Market Hall', 3, 88, -24, 102, -10],
  [880013, 'Secondary Square House', 4, 88, 10, 102, 24],
];
export const STRASBOURG_SECONDARY_GEOJSON = Object.freeze({
  type: 'FeatureCollection',
  features: secondaryLayout.map(([id, name, levels, minX, minY, maxX, maxY]) =>
    rectFeature(id, name, levels, east(minX), north(minY), east(maxX), north(maxY))),
});
export function buildMarketSecondaryManifest() {
  return buildTileManifest(parseBuildings(STRASBOURG_SECONDARY_GEOJSON));
}
export const MARKET_SECONDARY_BLOCK_CENTER = Object.freeze({ x: 95, y: 0 });
export const MARKET_SECONDARY_BUILDINGS = centeredManifestBounds(buildMarketSecondaryManifest(), MARKET_SECONDARY_BLOCK_CENTER);
export const MARKET_TRAM_STOP = Object.freeze({ minX: 79, maxX: 86, minY: -25, maxY: -22 });
export const MARKET_TRAM_SHELTER = Object.freeze({ minX: 80, maxX: 84, minY: -24, maxY: -22.3 });

// Street surfaces in the same centered frame as the decoded building boxes.
// One 4 m shared tram street crosses the canal; 5 m and 6 m quay streets
// connect it to the market lanes and opposite block. Standard gauge 1.435 m.
export const MARKET_ROADS = Object.freeze([
  Object.freeze({ minX: MARKET_WORLD_BOUNDS.minX, maxX: MARKET_WORLD_BOUNDS.maxX, minY: MARKET_BRIDGE.minY, maxY: MARKET_BRIDGE.maxY }),
  Object.freeze({ minX: 31, maxX: 36, minY: MARKET_BRIDGE.maxY, maxY: MARKET_WORLD_BOUNDS.maxY }),
  Object.freeze({ minX: 54, maxX: 60, minY: MARKET_BRIDGE.maxY, maxY: MARKET_WORLD_BOUNDS.maxY }),
]);
export const MARKET_TRAM_GAUGE = 1.435;
const trackY = (MARKET_BRIDGE.minY + MARKET_BRIDGE.maxY) / 2;
export const MARKET_RAILS = Object.freeze([-1, 1].map(side => {
  const y = trackY + side * MARKET_TRAM_GAUGE / 2;
  return Object.freeze({ minX: MARKET_ROADS[0].minX, maxX: MARKET_ROADS[0].maxX, minY: y - 0.045, maxY: y + 0.045 });
}));
export const MARKET_SPAWN = Object.freeze({ x: -15, y: 2, azimuthDeg: 165 });

// Uniform north-up projection, with a five percent margin in a square map.
export const MARKET_MAP_TRANSFORM = Object.freeze({
  centerX: (MARKET_WORLD_BOUNDS.minX + MARKET_WORLD_BOUNDS.maxX) / 2,
  centerY: (MARKET_WORLD_BOUNDS.minY + MARKET_WORLD_BOUNDS.maxY) / 2,
  span: Math.max(MARKET_WORLD_BOUNDS.maxX - MARKET_WORLD_BOUNDS.minX, MARKET_WORLD_BOUNDS.maxY - MARKET_WORLD_BOUNDS.minY),
  usable: 0.9,
});
export const MARKET_QUAY_PAVING = Object.freeze([
  Object.freeze({ ...MARKET_QUAY.nearLand, minX: MARKET_QUAY.water.minX - 4 }),
  Object.freeze({ ...MARKET_QUAY.farLand, maxX: MARKET_QUAY.water.maxX + 6 }),
]);
export const MARKET_SHALLOWS = Object.freeze([
  Object.freeze({ ...MARKET_QUAY.water, maxX: MARKET_DEEP_CHANNEL.minX }),
  Object.freeze({ ...MARKET_QUAY.water, minX: MARKET_DEEP_CHANNEL.maxX }),
]);

export const MARKET_EYE_HEIGHT_METERS = 1.75;

// Maximum street-level facade projection (stall counter depth).
export const MARKET_FACADE_PROJECTION_METERS = 0.22;
// Physical seating allowance, larger than float/quantization roundoff.
export const MARKET_LAYER_EPSILON = 0.016;

// The access rectangles also drive the minimap; grade and water depth
// remain independent of the north-up plan transform.
export const MARKET_CANAL_ACCESS_RECTS = Object.freeze([
  Object.freeze({ minX: MARKET_QUAY.water.minX, maxX: MARKET_QUAY.water.minX + MARKET_CANAL_ACCESS.rampMeters,
    minY: MARKET_CANAL_ACCESS.minY, maxY: MARKET_CANAL_ACCESS.maxY }),
  Object.freeze({ minX: MARKET_QUAY.water.maxX - MARKET_CANAL_ACCESS.rampMeters, maxX: MARKET_QUAY.water.maxX,
    minY: MARKET_CANAL_ACCESS.minY, maxY: MARKET_CANAL_ACCESS.maxY }),
]);

// Roof bays mirror narrow Strasbourg-style frontages without changing
// the collision footprints. Eaves are confined to the reserved projection
// envelope; alternate ridge directions and rises break the uniform skyline.
function roofBays(bounds, index, stall = false, kiosk = false) {
  const width = bounds.maxX - bounds.minX, depth = bounds.maxY - bounds.minY;
  const longX = width >= depth;
  const count = stall || kiosk ? 1 : Math.max(1, Math.round(Math.max(width, depth) / (index % 2 ? 8 : 10)));
  const eave = stall ? 0.10 : [0.12, 0.18, 0.20][index % 3];
  return Object.freeze(Array.from({ length: count }, (_, section) => {
    const segmentX = longX ? width / count : width;
    const segmentY = longX ? depth : depth / count;
    const minX = bounds.minX + (longX ? section * segmentX : 0);
    const minY = bounds.minY + (longX ? 0 : section * segmentY);
    const maxX = longX ? bounds.minX + (section + 1) * segmentX : bounds.maxX;
    const maxY = longX ? bounds.maxY : bounds.minY + (section + 1) * segmentY;
    const ridgeAxis = stall ? 'y' : (index + section) % 3 === 0 ? 'x' : 'y';
    const crossSpan = ridgeAxis === 'x' ? segmentY : segmentX;
    const rise = stall ? 0.8 : kiosk ? 2.4 : Math.min(5.8, Math.max(2.8, crossSpan * [0.42, 0.50, 0.58][(index + section) % 3]));
    return Object.freeze({
      minX: minX - (minX === bounds.minX ? eave : 0),
      maxX: maxX + (maxX >= bounds.maxX - 1e-8 ? eave : 0),
      minY: minY - (minY === bounds.minY ? eave : 0),
      maxY: maxY + (maxY >= bounds.maxY - 1e-8 ? eave : 0),
      baseHeight: bounds.height, rise, ridgeAxis, ridgeFraction: [0.44, 0.5, 0.56][(index + section) % 3],
      eave, stall,
    });
  }));
}

export const MARKET_ROOF_BAYS = Object.freeze(MARKET_BUILDINGS.map((b, i) => roofBays(b, i, i >= 3 && i <= 5, i === 2)));
export const MARKET_QUAY_ROOF_BAYS = Object.freeze(MARKET_QUAY_BUILDINGS.map((b, i) => roofBays(b, i + 8)));

export const MARKET_SECONDARY_ROOF_BAYS = Object.freeze(MARKET_SECONDARY_BUILDINGS.map((b, i) => roofBays(b, i + 11)));

// Small projecting entrance vestibules are attached to the existing solid
// building walls. Their dry recess is traversable when the leaf is open;
// the back wall preserves the gated interior boundary. The generous
// 2.6 m clear opening allows the existing camera collision envelope.
function marketDoor(id, label, axis, face, center) {
  const width = 2.6, depth = 2.9, half = width / 2, outer = face + depth;
  const rect = (a, b, lo, hi) => Object.freeze(axis === 'x'
    ? { minX: a, maxX: b, minY: lo, maxY: hi }
    : { minX: lo, maxX: hi, minY: a, maxY: b });
  const seam = MARKET_LAYER_EPSILON;
  const closed = rect(outer - 0.06, outer + 0.06, center - half - seam, center + half + seam);
  const open = rect(outer - width, outer, center + half - 0.12, center + half + seam);
  return Object.freeze({
    id, label, axis, height: 2.75, roofHeight: 3,
    bounds: rect(face, outer, center - half - 0.16, center + half + 0.16),
    // The structural jambs extend into the parent wall; the map footprint
    // remains the original visible plan. Lintel and cap overhang each
    // other by one epsilon, avoiding coincident side faces.
    lintel: rect(face - seam, outer + seam, center - half - 0.16 - seam, center + half + 0.16 + seam),
    cap: rect(face - seam * 2, outer + seam * 2, center - half - 0.16 - seam * 2, center + half + 0.16 + seam * 2),
    sideWalls: Object.freeze([
      rect(face - seam, outer, center - half - 0.16, center - half),
      rect(face - seam, outer, center + half, center + half + 0.16),
    ]),
    closed, open, x: axis === 'x' ? outer : center, y: axis === 'x' ? center : outer,
    reach: 2.8,
  });
}
export const MARKET_DOORS = Object.freeze([
  marketDoor('west-arcade-door', 'West arcade', 'x', MARKET_BUILDINGS[6].maxX, -6),
  marketDoor('side-hall-door', 'Secondary hall', 'y', MARKET_SECONDARY_BUILDINGS[0].maxY, 95),
]);
