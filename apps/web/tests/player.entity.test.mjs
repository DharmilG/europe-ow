import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeWalkBob,
  COURTYARD_COLLIDERS,
  COURTYARD_SPAWN,
  createPlayerState,
  findCourtyardSpawn,
  minClearanceMeters,
  resolveCircleAabb,
  stepPlayer,
} from '../src/shell/player.entity.ts';

test('stepPlayer resolves circle-vs-AABB collision, clamps bounds, and triggers footsteps', () => {
  const stall = { minX: 4, minY: -2, maxX: 10, maxY: 2 };
  const start = createPlayerState(2, 0, 1);

  const hit = stepPlayer(start, { dx: 3, dy: 0, colliders: [stall], bounds: 20 });
  assert.equal(hit.collided, true);
  assert.equal(hit.moved, true);
  assert.ok(hit.state.x <= 3.0001, `player pushed outside stall minX-radius, got ${hit.state.x}`);

  const clamped = stepPlayer(start, { dx: -99, dy: 99, bounds: 15 });
  assert.equal(clamped.state.x, -15);
  assert.equal(clamped.state.y, 15);
  assert.equal(clamped.stepTriggered, true);

  const inside = resolveCircleAabb(7, 0, 1, stall);
  assert.equal(inside.collided, true);
  assert.ok(inside.y === -3 || inside.y === 3 || inside.x === 3 || inside.x === 11);
});

test('spawn search rejects blocked preferred lane and impossible bounds', () => {
  const blocked = [...COURTYARD_COLLIDERS, { minX: -43, maxX: -41, minY: -17, maxY: -15 }];
  const spawn = findCourtyardSpawn(blocked);
  assert.ok(minClearanceMeters(spawn.x, spawn.y, blocked) >= 20);
  assert.throws(() => findCourtyardSpawn([], 10), /no spawn/);
});

test('COURTYARD_SPAWN sits in open plaza with >= 20 m clearance from every building', () => {
  const clearance = minClearanceMeters(COURTYARD_SPAWN.x, COURTYARD_SPAWN.y, COURTYARD_COLLIDERS);
  assert.ok(clearance >= 20, `expected >=20m clearance, got ${clearance.toFixed(1)}m`);
});

test('computeWalkBob is active only while moving in pov mode', () => {
  assert.equal(computeWalkBob(0.8, { active: false, mode: 'pov' }), 0);
  assert.equal(computeWalkBob(0.8, { active: true, mode: 'overview' }), 0);
  assert.equal(computeWalkBob(0, { active: true, mode: 'pov' }), 0);
  assert.ok(Math.abs(computeWalkBob(0.8, { active: true, mode: 'pov', amplitude: 0.25, cycleMeters: 3.2 }) - 0.25) < 1e-6);
  assert.ok(Math.abs(computeWalkBob(2.4, { active: true, mode: 'pov', amplitude: 0.25, cycleMeters: 3.2 }) + 0.25) < 1e-6);
});
