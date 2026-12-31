import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMarketCourtyardManifest } from '../../../packages/worldgen/src/tile/tile.market.fixture.mjs';
import { buildBuildingMesh } from '../../../packages/renderer-webgpu/src/buildings/render.building-mesh.ts';
import { STRASBOURG_FIXTURE_GEOJSON } from '../../../packages/worldgen/src/tile/tile.fixture.mjs';
import { COURTYARD_COLLIDERS } from '../src/shell/player.entity.ts';

test('courtyard manifest builds an 8-building WebGPU mesh without mutating strasbourg-fix', () => {
  const manifest = buildMarketCourtyardManifest();
  const mesh = buildBuildingMesh(manifest);
  assert.equal(mesh.buildingCount, 8);
  assert.ok(mesh.vertexCount > 28);
  assert.ok(mesh.indexCount > 0);
  assert.equal(mesh.uvData.length, mesh.vertexCount * 2);
  assert.ok(mesh.halfExtentMeters.every((v) => Number.isFinite(v) && v >= 1));
  assert.equal(STRASBOURG_FIXTURE_GEOJSON.features.length, 3);
});

test('all eight collision boxes match the centered decoded fixture', () => {
  const manifest = buildMarketCourtyardManifest();
  const mesh = buildBuildingMesh(manifest);
  let offset = 0;
  for (const [i, building] of manifest.buildings.entries()) {
    const xs = [], ys = [];
    for (const vertex of building.vertices) {
      xs.push(mesh.vertexData[offset]);
      ys.push(mesh.vertexData[offset + 1]);
      offset += 7;
    }
    assert.deepEqual(COURTYARD_COLLIDERS[i], { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) });
  }
});
