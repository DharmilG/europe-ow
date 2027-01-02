import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorldPreview } from '../src/shell/world.preview.ts';
import { MARKET_INTERIOR_HOOK } from '../../../packages/worldgen/src/tile/tile.world.fixture.mjs';

test('world preview steps only on demand and exposes proximity-gated portal hook data', () => {
  const preview = createWorldPreview();
  const boot = preview.snapshot(-15, 2);
  assert.equal(boot.minute, 480);
  assert.equal(boot.near, false);
  assert.deepEqual(preview.snapshot(-15, 2), boot);
  const hook = MARKET_INTERIOR_HOOK;
  const near = preview.snapshot(hook.x, hook.y, 'open');
  assert.equal(near.near, true);
  assert.equal(near.transition.allowed, true);
  assert.equal(near.transition.toSectorId, 'back-room');
  assert.equal(preview.snapshot(hook.x, hook.y, 'closed').transition.allowed, false);
  preview.step();
  assert.equal(preview.snapshot(hook.x, hook.y).minute, 495);
});
