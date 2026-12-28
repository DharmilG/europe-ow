import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSyntheticPbf, makeSingleBuildingPbf, SYNTHETIC_PBF_BBOX } from './tile.pbf.fixture.mjs';
import { parseOsmPbf, readPbfBlobs } from './tile.pbf.mjs';

const close = (a, b) => Math.abs(a - b) < 1e-9;

test('parses synthetic PBF: header bbox, buildings, skip stats', () => {
  const { buildings, headerBbox, stats } = parseOsmPbf(buildSyntheticPbf());
  assert.deepEqual(headerBbox, SYNTHETIC_PBF_BBOX);
  assert.equal(buildings.length, 2);
  assert.deepEqual(buildings.map((b) => b.id), ['osm:201', 'osm:202']);
  assert.deepEqual(buildings.map((b) => b.levels), [3, 1]); // B has no levels tag
  assert.match(buildings[0].name, /Fixture PBF House$/);
  // Ring coords decode to the authored footprint (closing dup stripped).
  assert.equal(buildings[0].ring.length, 4);
  assert.ok(close(buildings[0].ring[0][0], 7.7515) && close(buildings[0].ring[0][1], 48.5846));
  assert.ok(close(buildings[0].ring[2][0], 7.7523) && close(buildings[0].ring[2][1], 48.5850));

  assert.equal(stats.headerBlocks, 1);
  assert.equal(stats.dataBlocks, 2); // second block is zlib-compressed
  assert.equal(stats.denseNodes, 8);
  assert.equal(stats.ways, 4);
  assert.equal(stats.buildings, 2);
  assert.equal(stats.skippedMissingNode, 1); // way 203 references node 999
  assert.equal(stats.skippedNonBuilding, 1); // way 204 highway
});

test('bbox filter keeps only buildings whose centroid is inside', () => {
  const { buildings, stats } = parseOsmPbf(buildSyntheticPbf(), {
    bbox: { minLon: 7.751, maxLon: 7.7525, minLat: 48.584, maxLat: 48.5855 },
  });
  assert.deepEqual(buildings.map((b) => b.id), ['osm:201']);
  assert.equal(stats.skippedOutsideBounds, 1);
});

test('requested bbox outside the OSMHeader bbox is an explicit error', () => {
  assert.throws(
    () => parseOsmPbf(buildSyntheticPbf(), {
      bbox: { minLon: 0, minLat: 0, maxLon: 1, maxLat: 1 },
    }),
    /outside OSMHeader bbox/,
  );
});

test('missing-node way can be promoted to a hard error', () => {
  assert.throws(
    () => parseOsmPbf(buildSyntheticPbf(), { onMissingNode: 'error' }),
    /missing node 999/,
  );
});

test('structural corruption throws with offsets (truncated stream)', () => {
  const bytes = buildSyntheticPbf();
  assert.throws(() => parseOsmPbf(bytes.subarray(0, bytes.length - 5)), /truncated/);
  assert.throws(() => parseOsmPbf(bytes.subarray(0, 10)), /truncated/);
  assert.throws(() => parseOsmPbf(new Uint8Array(0)), /no OSMData blocks/);
});

test('building:levels quirks are clamp-parsed, never fatal (real-extract)', () => {
  const levelsOf = (value) =>
    parseOsmPbf(makeSingleBuildingPbf({ building: 'yes', 'building:levels': value })).buildings[0]?.levels;
  assert.equal(levelsOf('0'), 1); // observed in BBBike Strasbourg (way 15384280)
  assert.equal(levelsOf('2.5'), 3);
  assert.equal(levelsOf('2,5'), 3);
  assert.equal(levelsOf('1;2'), 1); // first-token policy
  assert.equal(levelsOf('abc'), 1);
  assert.equal(levelsOf('4'), 4);
});

test('readPbfBlobs streams blocks one at a time', () => {
  const types = [...readPbfBlobs(buildSyntheticPbf())].map((b) => b.type);
  assert.deepEqual(types, ['OSMHeader', 'OSMData', 'OSMData']);
});
