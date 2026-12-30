import { test } from 'node:test';
import assert from 'node:assert/strict';
import { viewProjFor, normalizeOrbit, DEFAULT_ORBIT } from './render.camera.ts';

const halfExtent = [55, 40, 16];

function project(m, [x, y, z]) {
  const clip = [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
    m[3] * x + m[7] * y + m[11] * z + m[15],
  ];
  return [clip[0] / clip[3], clip[1] / clip[3], clip[2] / clip[3]];
}

test('frames the whole mesh inside clip space from the default orbit', () => {
  const m = viewProjFor(halfExtent, 320, 180);
  const corners = [
    [-55, -40, 0], [55, -40, 0], [-55, 40, 0], [55, 40, 0],
    [0, 0, 32], [0, 0, 0],
  ];
  for (const corner of corners) {
    const [x, y, z] = project(m, corner);
    assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), `corner ${corner}`);
    assert.ok(Math.abs(x) <= 1 && Math.abs(y) <= 1, `corner ${corner} outside clip: ${x},${y}`);
    assert.ok(z >= 0 && z <= 1, `depth ${z} outside 0..1`);
  }
});

test('orbit params move the viewpoint without breaking framing', () => {
  const center = viewProjFor(halfExtent, 320, 180);
  const fromEast = viewProjFor(halfExtent, 320, 180, { azimuthDeg: 0 });
  assert.notDeepEqual([...fromEast], [...center]);
  for (const m of [center, fromEast, viewProjFor(halfExtent, 320, 180, { elevationDeg: 80 })]) {
    for (const value of m) assert.ok(Number.isFinite(value));
  }
});

test('normalizeOrbit clamps degenerate and non-finite input', () => {
  assert.deepEqual(normalizeOrbit({ elevationDeg: 200, distanceScale: 0.01 }), {
    azimuthDeg: DEFAULT_ORBIT.azimuthDeg,
    elevationDeg: 85,
    distanceScale: 1.5,
  });
  assert.deepEqual(normalizeOrbit({ azimuthDeg: Number.NaN, elevationDeg: Number.NaN }), {
    azimuthDeg: DEFAULT_ORBIT.azimuthDeg,
    elevationDeg: DEFAULT_ORBIT.elevationDeg,
    distanceScale: DEFAULT_ORBIT.distanceScale,
  });
  assert.deepEqual(normalizeOrbit(null), DEFAULT_ORBIT);
});
