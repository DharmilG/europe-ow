// Step 5 (Option B) GeoJSON building parser stub for worldgen.
// Consumes the inline fixture shape (and any GeoJSON FeatureCollection
// of building Polygons): validates structure, extracts footprints with
// ids/levels/bboxes, and computes a lon/lat origin (centroid). Real
// OSM .pbf parsing is out of scope here — this is the contract a .pbf
// reader must eventually feed.

/**
 * @typedef {{ id: string, name: string, levels: number,
 *             ring: Array<[number, number]>,
 *             bbox: { minLon: number, minLat: number, maxLon: number, maxLat: number } }} ParsedBuilding
 * @typedef {{ origin: { lon: number, lat: number }, buildings: ParsedBuilding[] }} ParsedBuildings
 */

function fail(message) {
  throw new Error(message);
}

function parseLevels(properties, label) {
  const raw = properties?.['building:levels'] ?? properties?.levels ?? 1;
  const levels = Number(raw);
  if (!Number.isInteger(levels) || levels < 1) {
    fail(`${label}: building:levels must be a positive integer, got ${JSON.stringify(raw)}`);
  }
  return levels;
}

function parseRing(ring, label) {
  if (!Array.isArray(ring) || ring.length < 4) {
    fail(`${label}: polygon ring needs at least 4 positions (closed)`);
  }
  for (const pos of ring) {
    if (!Array.isArray(pos) || pos.length < 2
      || !Number.isFinite(pos[0]) || !Number.isFinite(pos[1])) {
      fail(`${label}: ring position must be [lon, lat] finite numbers, got ${JSON.stringify(pos)}`);
    }
  }
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    fail(`${label}: polygon ring is not closed (first != last position)`);
  }
  return ring.slice(0, -1).map((pos) => [pos[0], pos[1]]);
}

function ringBbox(ring) {
  let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
  for (const [lon, lat] of ring) {
    if (lon < minLon) minLon = lon;
    if (lat < minLat) minLat = lat;
    if (lon > maxLon) maxLon = lon;
    if (lat > maxLat) maxLat = lat;
  }
  return { minLon, minLat, maxLon, maxLat };
}

/**
 * Parse a GeoJSON FeatureCollection of building polygons.
 * MultiPolygon is accepted only with exactly one polygon (fixture stub
 * limitation — larger extracts need the real reader).
 *
 * @param {object} geojson parsed GeoJSON object
 * @returns {ParsedBuildings}
 */
export function parseBuildings(geojson) {
  if (geojson?.type !== 'FeatureCollection' || !Array.isArray(geojson.features)) {
    fail('expected a GeoJSON FeatureCollection with a features array');
  }
  if (geojson.features.length === 0) fail('FeatureCollection has no features');

  const buildings = [];
  let sumLon = 0, sumLat = 0, count = 0;
  geojson.features.forEach((feature, index) => {
    const label = `feature ${index}`;
    const geometry = feature?.geometry;
    let ringCoords;
    if (geometry?.type === 'Polygon') {
      ringCoords = geometry.coordinates?.[0];
    } else if (geometry?.type === 'MultiPolygon') {
      if (!Array.isArray(geometry.coordinates) || geometry.coordinates.length !== 1) {
        fail(`${label}: MultiPolygon with != 1 polygons is unsupported by the fixture parser`);
      }
      ringCoords = geometry.coordinates[0]?.[0];
    } else {
      fail(`${label}: unsupported geometry type ${JSON.stringify(geometry?.type)} (expected Polygon)`);
    }
    const ring = parseRing(ringCoords, label);
    const properties = feature.properties ?? {};
    const id = properties.osm_id !== undefined ? `osm:${properties.osm_id}` : `building-${index}`;
    buildings.push({
      id,
      name: typeof properties.name === 'string' ? properties.name : id,
      levels: parseLevels(properties, label),
      ring,
      bbox: ringBbox(ring),
    });
    for (const [lon, lat] of ring) { sumLon += lon; sumLat += lat; count++; }
  });

  return {
    origin: { lon: sumLon / count, lat: sumLat / count },
    buildings,
  };
}
