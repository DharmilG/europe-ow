import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { MARKET_DOORS } from '../../../packages/worldgen/src/tile/tile.market.fixture.mjs';
import { sweepPlayerSlide, DEFAULT_PLAYER_RADIUS } from '../src/shell/player.entity.ts';
import { buildPreviewSaveDelta, validateSaveDeltaShape } from '../src/ui/snapshot.preview.ts';
const bundle = await build({ entryPoints: ['apps/web/src/shell/door.session.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
const { createDoorSession } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));

test('closed doors block approach, open doors clear the recess and unsafe closing is rejected', () => {
  const session = createDoorSession();
  const door = MARKET_DOORS[0];
  const start = door.x + 1.5;
  const move = () => sweepPlayerSlide(start, door.y, -3, 0, DEFAULT_PLAYER_RADIUS, session.colliders());
  assert.ok(move().x > door.x);
  assert.equal(session.toggle(0, 0), false);
  assert.equal(session.toggle(start, door.y), true);
  assert.ok(move().x < door.x);
  assert.equal(session.toggle(door.x - 1, door.y), false);
  assert.equal(session.snapshot()[MARKET_DOORS[1].id], 'closed');
  const snapshot = buildPreviewSaveDelta({ packId: 'strasbourg-fix', doorStates: session.snapshot() });
  assert.equal(validateSaveDeltaShape(snapshot).valid, true);
  assert.equal(snapshot.doorStates[door.id], 'open');
  assert.equal(validateSaveDeltaShape({...snapshot, doorStates: {'bad door': 'ajar'}}).valid, false);
  assert.equal(session.toggle(start, door.y), true);
  assert.equal(session.revision, 2);
  assert.equal(snapshot.doorStates[door.id], 'open');
});
