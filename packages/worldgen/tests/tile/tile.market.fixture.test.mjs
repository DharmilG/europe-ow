import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { STRASBOURG_FIXTURE_GEOJSON } from '../../src/tile/tile.fixture.mjs';
import {
  buildMarketCourtyardManifest,
  MARKET_BUILDINGS,
  STRASBOURG_MARKET_COURTYARD_GEOJSON,
} from '../../src/tile/tile.market.fixture.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

test('market courtyard fixture expands to 8 buildings and validates against frtile.schema.json', async () => {
  assert.equal(STRASBOURG_FIXTURE_GEOJSON.features.length, 3, 'base strasbourg-fix stays untouched');
  assert.equal(STRASBOURG_MARKET_COURTYARD_GEOJSON.features.length, 8);

  const schema = JSON.parse(await readFile(join(root, 'schemas', 'frtile.schema.json'), 'utf8'));
  const ajv = new Ajv2020({ strict: false, logger: false });
  const validate = ajv.compile(schema);

  const manifest = buildMarketCourtyardManifest();
  assert.ok(validate(manifest), ajv.errorsText(validate.errors));
  assert.equal(manifest.buildings.length, 8);
  assert.ok(manifest.vertexLayout.vertexCount > 28);
  const levels = new Set(manifest.buildings.map((b) => b.levels));
  assert.ok(levels.size >= 4, 'courtyard should span at least 4 distinct building heights');
});

test('market uses human-scale booths and clear pedestrian lanes', () => {
  for (const stall of MARKET_BUILDINGS.slice(3, 6)) {
    assert.ok(Math.abs(stall.maxX - stall.minX - 4) <= 0.25);
    assert.ok(Math.abs(stall.maxY - stall.minY - 3) <= 0.25);
    assert.ok(stall.height >= 3 && stall.height <= 3.5);
    for (const other of MARKET_BUILDINGS.filter(box => box !== stall)) {
      const gap = Math.hypot(Math.max(0, stall.minX - other.maxX, other.minX - stall.maxX),
        Math.max(0, stall.minY - other.maxY, other.minY - stall.maxY));
      assert.ok(gap >= 3.75, 'at least four metres, allowing quantization');
    }
  }
  const perimeter = [0, 1, 6, 7].map(i => MARKET_BUILDINGS[i]);
  assert.ok(perimeter.every(b => b.height >= 9.5 && b.height <= 16));
});
