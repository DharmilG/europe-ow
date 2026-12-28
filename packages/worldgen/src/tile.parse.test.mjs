import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STRASBOURG_FIXTURE_GEOJSON } from './tile.fixture.mjs';
import { parseBuildings } from './tile.parse.mjs';

test('parses the inline Strasbourg fixture', () => {
  const { origin, buildings } = parseBuildings(STRASBOURG_FIXTURE_GEOJSON);
  assert.equal(buildings.length, 3);
  assert.deepEqual(buildings.map((b) => b.id), ['osm:880001', 'osm:880002', 'osm:880003']);
  assert.deepEqual(buildings.map((b) => b.levels), [3, 2, 1]);
  // Rings are returned without the duplicated closing position.
  assert.equal(buildings[0].ring.length, 4);
  assert.equal(buildings[1].ring.length, 6); // L-shape
  assert.ok(buildings[0].name.includes('Fixture House A'));
  assert.ok(buildings[0].bbox.minLon < buildings[0].bbox.maxLon);
  // Origin is the centroid, inside the fixture extent.
  assert.ok(origin.lon > 7.7515 && origin.lon < 7.7535, `origin lon ${origin.lon}`);
  assert.ok(origin.lat > 48.5846 && origin.lat < 48.5857, `origin lat ${origin.lat}`);
});

test('rejects malformed GeoJSON loudly', () => {
  assert.throws(() => parseBuildings({ type: 'Feature' }), /FeatureCollection/);
  assert.throws(
    () => parseBuildings({ type: 'FeatureCollection', features: [] }),
    /no features/,
  );
  const point = {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [7.75, 48.58] } }],
  };
  assert.throws(() => parseBuildings(point), /unsupported geometry/);
});

test('rejects unclosed rings and bad levels', () => {
  const unclosed = structuredClone(STRASBOURG_FIXTURE_GEOJSON);
  unclosed.features[0].geometry.coordinates[0].pop();
  assert.throws(() => parseBuildings(unclosed), /not closed/);

  const badLevels = structuredClone(STRASBOURG_FIXTURE_GEOJSON);
  badLevels.features[0].properties['building:levels'] = 0;
  assert.throws(() => parseBuildings(badLevels), /building:levels/);
});
