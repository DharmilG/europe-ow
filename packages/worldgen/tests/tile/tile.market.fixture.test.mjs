import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { STRASBOURG_FIXTURE_GEOJSON } from '../../src/tile/tile.fixture.mjs';
import {
  buildMarketCourtyardManifest,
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
