import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { STRASBOURG_FIXTURE_GEOJSON } from '../../src/tile/tile.fixture.mjs';
import { parseBuildings } from '../../src/tile/tile.parse.mjs';
import {
  buildTileManifest,
  ecefFromLonLatHeight,
  MAT_FLAGS_GROUND,
  MAT_FLAGS_ROOF,
  QUANTIZATION_SCALE_METERS,
} from '../../src/tile/tile.quantize.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

test('ECEF of the fixture origin has Earth-radius magnitude', () => {
  const [x, y, z] = ecefFromLonLatHeight(48.585, 7.752);
  const magnitude = Math.sqrt(x * x + y * y + z * z);
  assert.ok(magnitude > 6.3e6 && magnitude < 6.4e6, `|ECEF|=${magnitude}`);
});

test('tile manifest validates against frtile.schema.json (ajv)', async () => {
  const schema = JSON.parse(await readFile(join(root, 'schemas', 'frtile.schema.json'), 'utf8'));
  const manifest = buildTileManifest(parseBuildings(STRASBOURG_FIXTURE_GEOJSON));
  const ajv = new Ajv2020({ strict: false, logger: false });
  const validate = ajv.compile(schema);
  assert.ok(validate(manifest), ajv.errorsText(validate.errors));
});

test('quantized buildings: counts, heights, flags, uv/index invariants', () => {
  const manifest = buildTileManifest(parseBuildings(STRASBOURG_FIXTURE_GEOJSON));
  assert.equal(manifest.magic, 'FRTL');
  assert.equal(manifest.vertexLayout.pos.format, 'i16x3');
  assert.equal(manifest.vertexLayout.pos.scale, QUANTIZATION_SCALE_METERS);
  // 4 + 6 + 4 corners, ground+roof each.
  assert.equal(manifest.vertexLayout.vertexCount, 8 + 12 + 8);
  assert.equal(manifest.buildings.length, 3);

  const houseA = manifest.buildings[0];
  const roofZ = houseA.vertices[houseA.vertices.length - 1].pos[2];
  assert.equal(roofZ, Math.round((3 * 3.2) / QUANTIZATION_SCALE_METERS)); // 3 levels
  assert.equal(houseA.vertices[0].mat_flags, MAT_FLAGS_GROUND);
  assert.equal(houseA.vertices[houseA.vertices.length - 1].mat_flags, MAT_FLAGS_ROOF);
  assert.equal(houseA.indices.length, 36); // 2 fans of 2 tris + 4 side quads
  for (const b of manifest.buildings) {
    for (const v of b.vertices) {
      for (const component of v.pos) assert.ok(component >= -32768 && component <= 32767);
      for (const component of v.uv) assert.ok(component >= 0 && component <= 65535);
      assert.equal(v.color_ao.length, 4);
    }
    for (const index of b.indices) assert.ok(index >= 0 && index < b.vertexCount);
  }
  assert.ok(manifest.floatingOrigin.tileCoord.extentMeters > 0);
});
