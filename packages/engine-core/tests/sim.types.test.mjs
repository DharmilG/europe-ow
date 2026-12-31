import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ABI_VERSION,
  INITIAL_ORIGIN_EPOCH,
  createInitialSimState,
  nextOriginEpoch,
} from '../src/sim.types.mjs';

test('ABI version is pinned at 1 for the first WASM build', () => {
  assert.equal(ABI_VERSION, 1);
});

test('initial state matches save-delta defaults', () => {
  assert.deepEqual(createInitialSimState(), {
    abiVersion: 1,
    originEpoch: INITIAL_ORIGIN_EPOCH,
    day: 0,
    secondsOfDay: 0,
  });
});

test('nextOriginEpoch bumps epoch without mutating input', () => {
  const s = createInitialSimState();
  const next = nextOriginEpoch(s);
  assert.equal(next.originEpoch, s.originEpoch + 1);
  assert.equal(s.originEpoch, INITIAL_ORIGIN_EPOCH);
});
