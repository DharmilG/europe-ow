// Step 5 (Option B) inline GeoJSON building fixture for worldgen.
// Hand-authored stand-in for a Strasbourg OSM extract: 3 building
// footprints (lon/lat rings, CCW, closed) near 7.7521E 48.5850N.
// No real .pbf parsing yet — the parser in tile.parse.mjs consumes this
// exact shape. tools/scripts/check-fixture-pack.mjs also mirrors this
// object to data/strasbourg-fixture.geojson (gitignored) for inspection.

export const STRASBOURG_FIXTURE_GEOJSON = Object.freeze({
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { osm_id: 880001, name: 'Fixture House A', building: 'yes', 'building:levels': 3 },
      geometry: {
        type: 'Polygon',
        // Rectangle, CCW in lon/lat, ring closed (first == last).
        coordinates: [[
          [7.7515, 48.5846],
          [7.7523, 48.5846],
          [7.7523, 48.5850],
          [7.7515, 48.5850],
          [7.7515, 48.5846],
        ]],
      },
    },
    {
      type: 'Feature',
      properties: { osm_id: 880002, name: 'Fixture House B (L-shaped)', building: 'yes', 'building:levels': 2 },
      geometry: {
        type: 'Polygon',
        coordinates: [[
          [7.7527, 48.5846],
          [7.7535, 48.5846],
          [7.7535, 48.5852],
          [7.7531, 48.5852],
          [7.7531, 48.5849],
          [7.7527, 48.5849],
          [7.7527, 48.5846],
        ]],
      },
    },
    {
      type: 'Feature',
      properties: { osm_id: 880003, name: 'Fixture Kiosk', building: 'yes', 'building:levels': 1 },
      geometry: {
        type: 'Polygon',
        coordinates: [[
          [7.7519, 48.5854],
          [7.7525, 48.5854],
          [7.7525, 48.5857],
          [7.7519, 48.5857],
          [7.7519, 48.5854],
        ]],
      },
    },
  ],
});
