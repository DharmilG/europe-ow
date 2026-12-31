import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLANNED_PASSES, WGSL_PASS_PATTERN, isValidPassName } from '../src/core/render.types.mjs';

test('planned passes all satisfy the naming pattern', () => {
  for (const pass of PLANNED_PASSES) assert.match(pass, WGSL_PASS_PATTERN);
});

test('isValidPassName accepts <effect>.<stage>.wgsl only', () => {
  assert.equal(isValidPassName('water.surface.wgsl'), true);
  assert.equal(isValidPassName('water.wgsl'), false);
  assert.equal(isValidPassName('Water.Surface.wgsl'), false);
  assert.equal(isValidPassName('water.surface.ts'), false);
  assert.equal(isValidPassName(42), false);
});
