import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCourtyardMinimapMarkers } from '../src/ui/minimap.markers.ts';

test('buildCourtyardMinimapMarkers includes 3 stalls, clamped player dot, and bretzel proximity', () => {
  const center = buildCourtyardMinimapMarkers(0, 0);
  assert.equal(center.markers.length, 4);
  assert.equal(center.nearBretzelStall, true);
  const player = center.markers.find((m) => m.id === 'player');
  assert.equal(player.nx, 0.5);
  assert.equal(player.ny, 0.5);

  const far = buildCourtyardMinimapMarkers(-200, 200);
  const farPlayer = far.markers.find((m) => m.id === 'player');
  assert.equal(farPlayer.nx, 0.06);
  assert.equal(farPlayer.ny, 0.06);
  assert.equal(far.nearBretzelStall, false);
});
