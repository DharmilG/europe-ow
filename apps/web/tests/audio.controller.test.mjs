import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clampGain,
  createPortalAudioController,
  mufflingDbToCutoffHz,
} from '../src/audio/audio.controller.ts';

function fakeContext() {
  const gainParam = { value: 1 };
  const freqParam = { value: 20000 };
  const events = [];
  return {
    events,
    gainParam,
    freqParam,
    context: {
      state: 'suspended',
      destination: { kind: 'destination' },
      createGain: () => ({
        gain: gainParam,
        connect: (target) => { events.push(['gain->dest', target.kind]); },
      }),
      createBiquadFilter: () => ({
        type: 'allpass',
        frequency: freqParam,
        connect: () => { events.push(['filter->gain']); },
      }),
      resume: async () => { events.push(['resume']); },
    },
  };
}

test('stays idle and muted until explicit unlock gesture', async () => {
  const fake = fakeContext();
  let created = 0;
  const ctrl = createPortalAudioController(
    { zoneIds: ['hall'], mufflingDb: 16, effectiveDb: 16, gain: 0.1585, occlusion: 'solid' },
    { createContext: () => { created++; return fake.context; } },
  );
  const initial = ctrl.getState();
  assert.equal(initial.state, 'idle');
  assert.equal(initial.muted, true);
  assert.equal(created, 0);

  const unlocked = await ctrl.unlock();
  assert.equal(created, 1);
  assert.equal(unlocked.state, 'ready');
  assert.equal(unlocked.muted, false);
  assert.equal(fake.gainParam.value, 0.1585);
  assert.equal(fake.freqParam.value, mufflingDbToCutoffHz(16));
  assert.deepEqual(fake.events, [['filter->gain'], ['gain->dest', 'destination'], ['resume']]);
});

test('clamps gain and maps zero muffling to open cutoff', () => {
  assert.equal(clampGain(2), 1);
  assert.equal(clampGain(-0.5), 0);
  assert.equal(clampGain(Number.NaN), 0);
  assert.equal(mufflingDbToCutoffHz(0), 20000);
  assert.equal(mufflingDbToCutoffHz(60), 350);
  assert.ok(mufflingDbToCutoffHz(16) < mufflingDbToCutoffHz(0));
  assert.ok(mufflingDbToCutoffHz(16) > mufflingDbToCutoffHz(60));
});

test('degrades cleanly when AudioContext is unavailable or throws', async () => {
  const missing = createPortalAudioController(
    { zoneIds: [], mufflingDb: 0, effectiveDb: 0, gain: 1, occlusion: 'none' },
    { createContext: () => null },
  );
  const state = await missing.unlock();
  assert.equal(state.state, 'unavailable');
  assert.equal(state.muted, true);

  const broken = createPortalAudioController(
    { zoneIds: [], mufflingDb: 0, effectiveDb: 0, gain: 1, occlusion: 'none' },
    { createContext: () => { throw new Error('blocked'); } },
  );
  const brokenState = await broken.unlock();
  assert.equal(brokenState.state, 'unavailable');
  assert.equal(brokenState.muted, true);
});

test('applyMuffling updates unlocked gain and cutoff without leaving muted state', async () => {
  const fake = fakeContext();
  const ctrl = createPortalAudioController(
    { zoneIds: ['hall'], mufflingDb: 16, effectiveDb: 16, gain: 0.1585, occlusion: 'solid' },
    { createContext: () => fake.context },
  );

  const stillMuted = ctrl.applyMuffling({ zoneIds: ['hall'], mufflingDb: 16, effectiveDb: 0, gain: 1, occlusion: 'solid' });
  assert.equal(stillMuted.muted, true);
  assert.equal(stillMuted.gain, 1);
  assert.equal(stillMuted.cutoffHz, 20000);

  await ctrl.unlock();
  assert.equal(fake.gainParam.value, 1);
  assert.equal(fake.freqParam.value, 20000);

  const closed = ctrl.applyMuffling({ zoneIds: ['hall'], mufflingDb: 16, effectiveDb: 16, gain: 0.1585, occlusion: 'solid' });
  assert.equal(closed.gain, 0.1585);
  assert.equal(fake.gainParam.value, 0.1585);
  assert.equal(fake.freqParam.value, mufflingDbToCutoffHz(16));
});

test('playCue stays silent until unlocked and triggers short one-shot oscillator', async () => {
  const fake = fakeContext();
  const played = [];
  fake.context.currentTime = 1;
  fake.context.createOscillator = () => ({
    type: 'sine',
    frequency: { value: 0 },
    connect: () => {},
    start: (t) => played.push(['start', t]),
    stop: (t) => played.push(['stop', t]),
  });
  const ctrl = createPortalAudioController(
    { zoneIds: ['hall'], mufflingDb: 16, effectiveDb: 16, gain: 0.1585, occlusion: 'solid' },
    { createContext: () => fake.context },
  );
  assert.equal(ctrl.playCue('buy'), false);
  await ctrl.unlock();
  assert.equal(ctrl.playCue('buy'), true);
  assert.equal(played.length, 2);
});
