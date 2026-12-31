import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STRASBOURG_PORTAL_FIXTURE } from '../../src/interior/interior.fixture.mjs';
import { parsePortalFixture } from '../../src/interior/interior.read.mjs';
import {
  computeAudioMuffling,
  evaluatePortalState,
  stepPortalTraversal,
} from '../../src/interior/interior.traverse.mjs';

const parse = (mutate) => {
  const copy = structuredClone(STRASBOURG_PORTAL_FIXTURE);
  if (mutate) mutate(copy);
  return parsePortalFixture(copy);
};

test('evaluates default Strasbourg fixture deterministically', () => {
  const summary = parse();
  const state = evaluatePortalState(summary);
  assert.equal(state.interiorId, 'strasbourg:market-hall');
  assert.equal(state.activeSectorId, 'market-floor');
  assert.equal(state.audio.mufflingDb, 16);
  assert.equal(state.audio.effectiveDb, 16);
  assert.equal(state.audio.gain, 0.1585);
  assert.equal(state.audio.occlusion, 'solid');
  assert.equal(state.audio.reverbPreset, 'small-room');
  assert.equal(state.transitions.length, 1);
  assert.equal(state.transitions[0].allowed, true);
  assert.equal(state.transitions[0].toSectorId, 'back-room');
  assert.equal(state.transitions[0].audio.effectiveDb, 8);
});

test('computes audio muffling across door states and unzoned sectors', () => {
  const summary = parse((f) => {
    f.audioZones = [{
      id: 'front-only',
      sectorIds: ['market-floor'],
      mufflingDb: 12,
      occlusion: 'thin',
    }];
  });
  const open = computeAudioMuffling(summary, 'market-floor', { doorState: 'open' });
  assert.equal(open.effectiveDb, 0);
  assert.equal(open.gain, 1);

  const animated = computeAudioMuffling(summary, 'market-floor', { doorState: 'animated' });
  assert.equal(animated.effectiveDb, 6);
  assert.equal(animated.gain, 0.5012);

  const closed = computeAudioMuffling(summary, 'market-floor', { doorState: 'closed' });
  assert.equal(closed.effectiveDb, 12);
  assert.equal(closed.occlusion, 'thin');

  const unzoned = computeAudioMuffling(summary, 'back-room');
  assert.deepEqual(unzoned.zoneIds, []);
  assert.equal(unzoned.gain, 1);
  assert.equal(unzoned.occlusion, 'none');
});

test('enforces closed doors and one-way portal direction', () => {
  const summary = parse((f) => {
    f.portals[0].oneWay = true;
    f.portals[0].doorState = 'open';
  });

  const forward = stepPortalTraversal(summary, {
    fromSectorId: 'market-floor',
    portalId: 'door-market',
  });
  assert.equal(forward.allowed, true);
  assert.equal(forward.reason, 'ok');
  assert.equal(forward.audio.effectiveDb, 0);

  const reverse = stepPortalTraversal(summary, {
    fromSectorId: 'back-room',
    portalId: 'door-market',
  });
  assert.equal(reverse.allowed, false);
  assert.equal(reverse.reason, 'one-way');
  assert.equal(reverse.audio.effectiveDb, 16);

  const closed = stepPortalTraversal(summary, {
    fromSectorId: 'market-floor',
    portalId: 'door-market',
    doorState: 'closed',
  });
  assert.equal(closed.allowed, false);
  assert.equal(closed.reason, 'closed');
  assert.equal(closed.audio.effectiveDb, 16);
});

test('rejects unknown sectors, portals, and bad door states', () => {
  const summary = parse();
  assert.throws(() => evaluatePortalState(summary, { activeSectorId: 'ghost' }), /unknown sector/);
  assert.throws(() => stepPortalTraversal(summary, { fromSectorId: 'market-floor', portalId: 'missing' }), /unknown portal/);
  assert.throws(() => computeAudioMuffling(summary, 'market-floor', { doorState: 'ajar' }), /doorState/);
});

test('clamps gain across extreme muffling bounds and keeps open doors unmuffled', () => {
  const maxMuffled = parse((f) => {
    f.audioZones = [{ id: 'vault', sectorIds: ['market-floor'], mufflingDb: 60, occlusion: 'solid' }];
  });
  const closed = computeAudioMuffling(maxMuffled, 'market-floor', { doorState: 'closed' });
  assert.equal(closed.effectiveDb, 60);
  assert.ok(closed.gain > 0 && closed.gain <= 1);
  assert.equal(closed.gain, 0.001);

  const open = computeAudioMuffling(maxMuffled, 'market-floor', { doorState: 'open' });
  assert.equal(open.effectiveDb, 0);
  assert.equal(open.gain, 1);

  const zeroZone = parse((f) => {
    f.audioZones = [{ id: 'open-air', sectorIds: ['market-floor'], mufflingDb: 0, occlusion: 'none' }];
  });
  const zero = computeAudioMuffling(zeroZone, 'market-floor', { doorState: 'closed' });
  assert.equal(zero.effectiveDb, 0);
  assert.equal(zero.gain, 1);
});
