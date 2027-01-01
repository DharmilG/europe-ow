import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCourtyardMinimapMarkers } from '../src/ui/minimap.markers.ts';

import { MARKET_STALL_CENTERS } from '../../../packages/worldgen/src/tile/tile.market.fixture.mjs';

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
