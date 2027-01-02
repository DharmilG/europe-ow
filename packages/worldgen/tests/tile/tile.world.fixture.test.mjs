import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMarketWorldFrame, MARKET_WORLD_BLOCKS, MARKET_WORLD_LINKS, MARKET_LANES, MARKET_NPC_SCHEDULES, MARKET_INTERIOR_HOOK } from '../../src/tile/tile.world.fixture.mjs';
import { STRASBOURG_PORTAL_FIXTURE } from '../../src/interior/interior.fixture.mjs';
import { MARKET_WORLD_BOUNDS, MARKET_ROADS } from '../../src/tile/tile.market.fixture.mjs';

test('connected preview graph, hook, NPC schedules and traffic lanes are deterministic', () => {
  assert.equal(MARKET_WORLD_BLOCKS.length, 3);
  assert.equal(MARKET_WORLD_LINKS.length, 3);
  for (const link of MARKET_WORLD_LINKS) {
    assert.ok(MARKET_WORLD_BLOCKS.includes(link.from));
    assert.ok(MARKET_WORLD_BLOCKS.includes(link.to));
  }
  assert.equal(MARKET_INTERIOR_HOOK.interiorId, STRASBOURG_PORTAL_FIXTURE.interiorId);
  assert.ok(STRASBOURG_PORTAL_FIXTURE.portals.some(p => p.id === MARKET_INTERIOR_HOOK.portalId && p.fromSector === MARKET_INTERIOR_HOOK.sectorId));
  const a = buildMarketWorldFrame(480);
  assert.deepEqual(a, buildMarketWorldFrame(1920));
  assert.notDeepEqual(a, buildMarketWorldFrame(495));
  assert.equal(a.actors.length, MARKET_NPC_SCHEDULES.length);
  assert.equal(a.lanes.length, MARKET_LANES.length);
  for (const minute of [0, 360, 480, 495, 1020, 1080, 1439]) {
    const frame = buildMarketWorldFrame(minute);
    for (const lane of frame.lanes) {
      assert.ok(MARKET_ROADS.some(r => lane.at.x >= r.minX && lane.at.x <= r.maxX && lane.at.y >= r.minY && lane.at.y <= r.maxY));
    }
    for (const actor of frame.actors) {
      assert.ok(actor.minute <= minute);
      assert.ok(actor.at.x >= MARKET_WORLD_BOUNDS.minX && actor.at.x <= MARKET_WORLD_BOUNDS.maxX);
    }
  }
  assert.throws(() => buildMarketWorldFrame(0.5), /integer/);
});
