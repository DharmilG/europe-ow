import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PAN_STEP,
  panOrbitRelative,
  resolveCameraKeyAction,
} from '../src/camera/render.camera.ts';

test('resolveCameraKeyAction handles WASD/Arrows/R and ignores typing targets', () => {
  assert.deepEqual(resolveCameraKeyAction('w'), { type: 'pan', right: 0, forward: DEFAULT_PAN_STEP });
  assert.deepEqual(resolveCameraKeyAction('ArrowDown'), { type: 'pan', right: 0, forward: -DEFAULT_PAN_STEP });
  assert.deepEqual(resolveCameraKeyAction('a'), { type: 'pan', right: -DEFAULT_PAN_STEP, forward: 0 });
  assert.deepEqual(resolveCameraKeyAction('ArrowRight'), { type: 'pan', right: DEFAULT_PAN_STEP, forward: 0 });
  assert.deepEqual(resolveCameraKeyAction('r'), { type: 'reset' });
  assert.deepEqual(resolveCameraKeyAction('c'), { type: 'toggle-camera' });
  assert.deepEqual(resolveCameraKeyAction('C'), { type: 'toggle-camera' });
  assert.deepEqual(resolveCameraKeyAction('j'), { type: 'yaw', deltaDeg: -12 });
  assert.deepEqual(resolveCameraKeyAction('L'), { type: 'yaw', deltaDeg: 12 });
  assert.equal(resolveCameraKeyAction('c', { tagName: 'INPUT' }), null);
  assert.equal(resolveCameraKeyAction('w', { tagName: 'INPUT' }), null);
  assert.equal(resolveCameraKeyAction('d', { tagName: 'SELECT' }), null);
  assert.equal(resolveCameraKeyAction('s', { isContentEditable: true }), null);
  assert.equal(resolveCameraKeyAction('x'), null);

  const start = { azimuthDeg: 0, elevationDeg: 25, distanceScale: 4 };
  const action = resolveCameraKeyAction('w');
  const next = panOrbitRelative(start, action.right, action.forward);
  assert.ok(next.targetX < 0);
});
