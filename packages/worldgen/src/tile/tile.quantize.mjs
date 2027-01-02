// Step 5 (Option B) quantization for worldgen: parsed lon/lat building
// rings -> .frtile manifest (schemas/frtile.schema.json shape) with
// i16x3 quantized positions, u16x2 UVs, u8x4 color+AO, u8 mat_flags.
// Local projection is a documented equirectangular approximation around
// the fixture origin — fine at fixture scale, replaced by a proper
// projection when real OSM extracts land.

/** Meters per quantized unit (pos = round(meters / scale)). */
export const QUANTIZATION_SCALE_METERS = 0.25;
/** Approximate meters per degree latitude. */
export const METERS_PER_DEG_LAT = 110540;
/** Approximate meters per degree longitude at the equator (scaled by cos(lat)). */
export const METERS_PER_DEG_LON_EQUATOR = 111320;
/** Floor-to-floor height used to derive roof Z from building:levels. */
export const FLOOR_HEIGHT_METERS = 3.2;

// mat_flags bitfield (schemas/frtile.spec.md): bits 0-2 class,
// 3 wetness, 4 snow, 5 collision. Ground = masonry(1), roof = roof(3).
export const MAT_FLAGS_GROUND = 0x39; // 1 | 0x08 | 0x10 | 0x20
export const MAT_FLAGS_ROOF = 0x3b; //   3 | 0x08 | 0x10 | 0x20

const COLOR_GROUND = [216, 190, 160, 255]; // alpha = baked AO (255 = none yet)
const COLOR_ROOF = [110, 78, 66, 255];

/**
 * WGS84 lon/lat/height -> ECEF [x, y, z] meters (for floatingOrigin).
 * @param {number} latDeg @param {number} lonDeg @param {number} [heightM]
 * @returns {[number, number, number]}
 */
export function ecefFromLonLatHeight(latDeg, lonDeg, heightM = 0) {
  const a = 6378137.0;
  const f = 1 / 298.257223563;
  const e2 = f * (2 - f);
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const sinLat = Math.sin(lat);
  const n = a / Math.sqrt(1 - e2 * sinLat * sinLat);
  return [
    (n + heightM) * Math.cos(lat) * Math.cos(lon),
    (n + heightM) * Math.cos(lat) * Math.sin(lon),
    (n * (1 - e2) + heightM) * sinLat,
  ];
}

/**
 * @param {[number, number]} lonLat
 * @param {{ lon: number, lat: number }} origin
 * @returns {[number, number]} local meters [east, north]
 */
export function lonLatToLocalMeters([lon, lat], origin) {
  const metersPerDegLon = METERS_PER_DEG_LON_EQUATOR * Math.cos((origin.lat * Math.PI) / 180);
  return [(lon - origin.lon) * metersPerDegLon, (lat - origin.lat) * METERS_PER_DEG_LAT];
}

function quantize(meters) {
  const rounded = Math.round(meters / QUANTIZATION_SCALE_METERS);
  const q = rounded === 0 ? 0 : rounded; // normalize -0 (JSON round-trip safe)
  if (q < -32768 || q > 32767) {
    throw new Error(`quantized position ${q} out of i16 range (${meters}m)`);
  }
  return q;
}

/**
 * Quantize one parsed building: ground ring + roof ring vertices and a
 * triangulated index buffer (roof fan, ground fan reversed, side quads).
 * Ring orientation is assumed CCW in lon/lat (GeoJSON right-hand rule).
 *
 * @param {object} building parsed building from tile.parse.mjs
 * @param {{ lon: number, lat: number }} origin
 */
export function quantizeBuilding(building, origin, project = point => lonLatToLocalMeters(point, origin)) {
  const local = building.ring.map(project);
  const xs = local.map(([x]) => x);
  const ys = local.map(([, y]) => y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const roofQ = quantize(building.heightMeters ?? building.levels * FLOOR_HEIGHT_METERS);
  const n = local.length;

  const uvFor = ([x, y]) => [
    Math.round(((x - minX) / ((maxX - minX) || 1)) * 65535),
    Math.round(((y - minY) / ((maxY - minY) || 1)) * 65535),
  ];

  const vertices = [];
  for (const [x, y] of local) {
    vertices.push({
      pos: [quantize(x), quantize(y), 0],
      uv: uvFor([x, y]),
      color_ao: [...COLOR_GROUND],
      mat_flags: MAT_FLAGS_GROUND,
    });
  }
  for (const [x, y] of local) {
    vertices.push({
      pos: [quantize(x), quantize(y), roofQ],
      uv: uvFor([x, y]),
      color_ao: [...COLOR_ROOF],
      mat_flags: MAT_FLAGS_ROOF,
    });
  }

  const indices = [];
  for (let i = 1; i < n - 1; i++) indices.push(n, n + i, n + i + 1); // roof fan
  for (let i = 1; i < n - 1; i++) indices.push(0, i + 1, i); // ground fan (reversed)
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    indices.push(i, j, n + j, i, n + j, n + i); // side quad
  }

  return {
    id: building.id,
    name: building.name,
    levels: building.levels,
    vertexCount: vertices.length,
    vertices,
    indices,
  };
}

/**
 * Build an .frtile manifest object (schema-shaped) from parsed buildings.
 * @param {{ origin: {lon:number,lat:number}, buildings: object[] }} parsed
 */
export function buildTileManifest(parsed, project) {
  const buildings = parsed.buildings.map((b) => quantizeBuilding(b, parsed.origin, project));
  const vertexCount = buildings.reduce((sum, b) => sum + b.vertexCount, 0);

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const b of buildings) {
    for (const v of b.vertices) {
      const x = v.pos[0] * QUANTIZATION_SCALE_METERS;
      const y = v.pos[1] * QUANTIZATION_SCALE_METERS;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const extentMeters = Math.ceil(Math.max(maxX - minX, maxY - minY));

  return {
    magic: 'FRTL',
    version: 1,
    vertexLayout: {
      vertexCount,
      pos: { format: 'i16x3', scale: QUANTIZATION_SCALE_METERS, bias: [0, 0, 0] },
      uv: { format: 'u16x2' },
      color_ao: { format: 'u8x4', aoChannel: 'a' },
      mat_flags: 'u8',
      indexType: 'u16',
    },
    floatingOrigin: {
      rebaseOriginEcef: ecefFromLonLatHeight(parsed.origin.lat, parsed.origin.lon, 0),
      originEpoch: 0,
      tileCoord: { x: 0, y: 0, lod: 0, extentMeters },
    },
    hooks: {},
    buildings,
  };
}
