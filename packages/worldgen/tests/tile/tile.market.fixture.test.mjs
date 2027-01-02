import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { STRASBOURG_FIXTURE_GEOJSON } from '../../src/tile/tile.fixture.mjs';
import {
  buildMarketCourtyardManifest,
  buildMarketQuayManifest,
  MARKET_QUAY,
  MARKET_QUAY_BLOCK_CENTER,
  MARKET_QUAY_BUILDINGS, MARKET_ROADS, MARKET_RAILS, MARKET_TRAM_GAUGE, MARKET_BRIDGE, MARKET_WORLD_BOUNDS,
  MARKET_ROOF_BAYS, MARKET_QUAY_ROOF_BAYS, MARKET_FACADE_PROJECTION_METERS, MARKET_CANAL_ACCESS_RECTS, MARKET_CANAL_ACCESS,
  buildMarketSecondaryManifest, MARKET_SECONDARY_BUILDINGS, MARKET_SECONDARY_ROOF_BAYS, MARKET_BRIDGES, MARKET_TRAM_STOP,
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

test('adjacent block validates independently with clear dry banks and an untouched market fixture', async () => {
  const schema = JSON.parse(await readFile(join(root, 'schemas', 'frtile.schema.json'), 'utf8'));
  const validate = new Ajv2020({ strict: false, logger: false }).compile(schema);
  const market = buildMarketCourtyardManifest();
  const quay = buildMarketQuayManifest();
  assert.ok(validate(quay), JSON.stringify(validate.errors));
  assert.equal(quay.buildings.length, 3);
  assert.equal(market.buildings.length, 8);
  assert.deepEqual(buildMarketCourtyardManifest(), market);
  assert.ok(quay.buildings.every(b => !market.buildings.some(m => m.id === b.id)));
  const { nearLand, water, farLand } = MARKET_QUAY;
  assert.equal(water.maxX - water.minX, 14);
  assert.equal(nearLand.maxX, water.minX);
  assert.equal(farLand.minX, water.maxX);
  assert.ok(nearLand.maxX - Math.max(...MARKET_BUILDINGS.map(b => b.maxX)) >= 10);
  const xs = quay.buildings.flatMap(b => b.vertices.map(v => v.pos[0] * quay.vertexLayout.pos.scale));
  const center = (Math.min(...xs) + Math.max(...xs)) / 2;
  assert.ok(Math.min(...xs) - center + MARKET_QUAY_BLOCK_CENTER.x - farLand.minX >= 5.75);
});

test('shared road and rail layout connects the south bridge without intersecting buildings', () => {
  const [south, near, far] = MARKET_ROADS;
  assert.equal(south.minX, MARKET_WORLD_BOUNDS.minX);
  assert.equal(south.maxX, MARKET_WORLD_BOUNDS.maxX);
  assert.equal(south.minY, MARKET_BRIDGE.minY);
  assert.equal(south.maxY, MARKET_BRIDGE.maxY);
  assert.equal(near.minY, south.maxY);
  assert.equal(far.minY, south.maxY);
  const center = r => (r.minY + r.maxY) / 2;
  assert.ok(Math.abs(center(MARKET_RAILS[1]) - center(MARKET_RAILS[0]) - MARKET_TRAM_GAUGE) < 1e-9);
  for (const rail of MARKET_RAILS) {
    assert.equal(rail.minX, south.minX);
    assert.equal(rail.maxX, south.maxX);
    assert.ok(rail.minY > south.minY && rail.maxY < south.maxY);
  }
  for (const road of MARKET_ROADS) for (const building of [...MARKET_BUILDINGS, ...MARKET_QUAY_BUILDINGS, ...MARKET_SECONDARY_BUILDINGS]) {
    assert.ok(road.maxX <= building.minX || road.minX >= building.maxX ||
      road.maxY <= building.minY || road.minY >= building.maxY, 'street must not overlap a building footprint');
  }
});

test('roof profiles vary ridge axes and rises within the decoded footprint envelope', () => {
  const profiles = [...MARKET_ROOF_BAYS, ...MARKET_QUAY_ROOF_BAYS, ...MARKET_SECONDARY_ROOF_BAYS];
  const buildings = [...MARKET_BUILDINGS, ...MARKET_QUAY_BUILDINGS, ...MARKET_SECONDARY_BUILDINGS];
  assert.equal(profiles.length, buildings.length);
  const roofAxes = new Set(), rises = new Set();
  for (const [i, bays] of profiles.entries()) {
    const b = buildings[i];
    assert.ok(bays.length >= 1);
    for (const bay of bays) {
      roofAxes.add(bay.ridgeAxis);
      rises.add(bay.rise);
      assert.equal(bay.baseHeight, b.height);
      assert.ok(bay.eave <= MARKET_FACADE_PROJECTION_METERS);
      assert.ok(bay.minX >= b.minX - MARKET_FACADE_PROJECTION_METERS && bay.maxX <= b.maxX + MARKET_FACADE_PROJECTION_METERS);
      assert.ok(bay.minY >= b.minY - MARKET_FACADE_PROJECTION_METERS && bay.maxY <= b.maxY + MARKET_FACADE_PROJECTION_METERS);
      assert.ok(bay.ridgeFraction >= 0.44 && bay.ridgeFraction <= 0.56);
    }
  }
  assert.equal(roofAxes.size, 2);
  assert.ok(rises.size >= 5);
  assert.ok(MARKET_ROOF_BAYS[7].length > 1);
  assert.equal(MARKET_CANAL_ACCESS_RECTS.length, 2);
  for (const rect of MARKET_CANAL_ACCESS_RECTS) {
    assert.ok(Math.abs(rect.maxX - rect.minX - MARKET_CANAL_ACCESS.rampMeters) < 1e-9);
    assert.equal(rect.minY, MARKET_CANAL_ACCESS.minY);
    assert.equal(rect.maxY, MARKET_CANAL_ACCESS.maxY);
  }
});

test('secondary frtile manifest validates with unique buildings and two bank links', async () => {
  const schema = JSON.parse(await readFile(join(root, 'schemas', 'frtile.schema.json'), 'utf8'));
  const validate = new Ajv2020({ strict: false, logger: false }).compile(schema);
  const secondary = buildMarketSecondaryManifest();
  assert.ok(validate(secondary), JSON.stringify(validate.errors));
  const [market,quay] = [buildMarketCourtyardManifest(),buildMarketQuayManifest()];
  const ids = [market,quay,secondary].flatMap(m => m.buildings.map(b => b.id));
  assert.equal(new Set(ids).size, 13);
  assert.equal(MARKET_BRIDGES.length, 2);
  assert.ok(MARKET_TRAM_STOP.minY >= MARKET_ROADS[0].maxY);
  assert.ok(MARKET_WORLD_BOUNDS.maxX >= Math.max(...MARKET_SECONDARY_BUILDINGS.map(b=>b.maxX)));
});

 test('door seating anchors extend into parent and keep the visible map bounds unchanged', async () => {
  const { MARKET_DOORS, MARKET_LAYER_EPSILON, MARKET_BUILDINGS, MARKET_SECONDARY_BUILDINGS } = await import('../../src/tile/tile.market.fixture.mjs');
  const e=MARKET_LAYER_EPSILON;
  for(const [i,d] of MARKET_DOORS.entries()) {
    const axis=d.axis, min=axis==='x'?'minX':'minY', max=axis==='x'?'maxX':'maxY';
    const parent=i===0?MARKET_BUILDINGS[6]:MARKET_SECONDARY_BUILDINGS[0];
    assert.equal(d.bounds[min],parent[max]);
    assert.ok(d.sideWalls.every(w=>w[min]<parent[max]));
    assert.ok(d.lintel[max]>d.bounds[max]&&d.cap[max]>d.lintel[max]);
    assert.ok(Math.abs(d.cap[max]-d.bounds[max]-2*e)<1e-8);
    assert.ok(Math.abs(d.bounds[max]-d.bounds[min]-2.9)<1e-8);
  }
});
