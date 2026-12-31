import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STRASBOURG_PORTAL_FIXTURE } from '../../../packages/worldgen/src/interior/interior.fixture.mjs';
import { parsePortalFixture } from '../../../packages/worldgen/src/interior/interior.read.mjs';
import {
  createPortalPreviewState,
  setPortalPreviewDoor,
  traversePortalPreview,
} from '../src/shell/portal.session.ts';

const parse = (mutate) => {
  const copy = structuredClone(STRASBOURG_PORTAL_FIXTURE);
  if (mutate) mutate(copy);
  return parsePortalFixture(copy);
};

test('traversal updates active sector and audio muffling on allowed moves', () => {
  const summary = parse();
  let state = createPortalPreviewState(summary);
  assert.equal(state.activeSectorId, 'market-floor');
  assert.equal(state.audio.effectiveDb, 16);

  state = setPortalPreviewDoor(summary, state, 'open');
  assert.equal(state.activeSectorId, 'market-floor');
  assert.equal(state.audio.effectiveDb, 0);
  assert.equal(state.audio.gain, 1);

  state = traversePortalPreview(summary, state);
  assert.equal(state.allowed, true);
  assert.equal(state.lastReason, 'ok');
  assert.equal(state.activeSectorId, 'back-room');
  assert.equal(state.audio.gain, 1);

  state = traversePortalPreview(summary, state);
  assert.equal(state.activeSectorId, 'market-floor');
});

test('blocked closed and one-way attempts keep active sector unchanged', () => {
  const summary = parse((f) => {
    f.portals[0].oneWay = true;
    f.portals[0].doorState = 'open';
  });
  let state = createPortalPreviewState(summary);
  state = setPortalPreviewDoor(summary, state, 'closed');
  state = traversePortalPreview(summary, state);
  assert.equal(state.allowed, false);
  assert.equal(state.lastReason, 'closed');
  assert.equal(state.activeSectorId, 'market-floor');
  assert.equal(state.audio.effectiveDb, 16);

  state = setPortalPreviewDoor(summary, state, 'open');
  state = traversePortalPreview(summary, state);
  assert.equal(state.activeSectorId, 'back-room');

  state = traversePortalPreview(summary, state);
  assert.equal(state.allowed, false);
  assert.equal(state.lastReason, 'one-way');
  assert.equal(state.activeSectorId, 'back-room');
  assert.equal(state.audio.effectiveDb, 16);
});
