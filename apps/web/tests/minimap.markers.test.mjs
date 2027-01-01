import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCourtyardMinimapMarkers } from '../src/ui/minimap.markers.ts';

import { MARKET_QUAY, MARKET_STALL_CENTERS } from '../../../packages/worldgen/src/tile/tile.market.fixture.mjs';

test('buildCourtyardMinimapMarkers maps world coords accurately and tracks bretzel proximity', () => {
  const atBretzel = buildCourtyardMinimapMarkers(MARKET_STALL_CENTERS[0].x, MARKET_STALL_CENTERS[0].y);
  assert.equal(atBretzel.markers.length, 4);
  assert.equal(atBretzel.nearBretzelStall, true);
  const bretzel = atBretzel.markers.find((m) => m.id === 'stall-bretzel');
  const player = atBretzel.markers.find((m) => m.id === 'player');
  assert.equal(player.nx, bretzel.nx);
  assert.equal(player.ny, bretzel.ny);

  const far = buildCourtyardMinimapMarkers(-200, 200);
  const farPlayer = far.markers.find((m) => m.id === 'player');
  assert.equal(farPlayer.nx, 0.05);
  assert.equal(farPlayer.ny, 0.05);
  assert.equal(far.nearBretzelStall, false);
});

test('minimap projects the canal and quay areas in the same metre frame as the player', () => {
  const { water } = MARKET_QUAY;
  const atBank = buildCourtyardMinimapMarkers(water.minX, 0);
  const canal = atBank.areas.find(area => area.kind === 'water');
  const player = atBank.markers.find(marker => marker.kind === 'player');
  assert.equal(atBank.nearWaterBank, true);
  assert.equal(player.nx, canal.left);
  assert.ok(player.ny > canal.top && player.ny < canal.top + canal.height);
  assert.equal(atBank.areas.filter(area => area.kind === 'quay').length, 2);
  assert.ok(Math.abs(canal.width / canal.height - 14 / 60) < 0.005);
  assert.equal(buildCourtyardMinimapMarkers(-15, 2).nearWaterBank, false);
  assert.equal(buildCourtyardMinimapMarkers(water.maxX + 1, 0).nearWaterBank, false);
});
