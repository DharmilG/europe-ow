import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  viewProjFor,
  normalizeOrbit,
  orbitFromDrag,
  orbitFromWheel,
  panOrbitTarget,
  panOrbitRelative,
  orbitForViewMode,
  toggleCameraViewMode,
  viewProjForMode,
  povEyePosition,
  POV_EYE_HEIGHT_METERS,
  POV_ORBIT,
  OVERVIEW_ORBIT,
  resetOrbit,
  DEFAULT_ORBIT,
  TARGET_PAN_MAX,
} from '../src/camera/render.camera.ts';

const halfExtent = [55, 40, 16];

test('POV drag changes actual projection pitch and clamps both directions', () => {
  const start = { ...POV_ORBIT, targetX: -42, targetY: -16 };
  const up = orbitFromDrag(start, 0, -10000, 'pov');
  const down = orbitFromDrag(start, 0, 10000, 'pov');
  assert.equal(up.pitchDeg, 80);
  assert.equal(down.pitchDeg, -80);
  assert.equal(up.targetX, -42);
  assert.notDeepEqual(viewProjForMode(halfExtent, 1280, 720, up, 'pov'), viewProjForMode(halfExtent, 1280, 720, down, 'pov'));
});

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

test('orbitFromDrag moves azimuth/elevation and clamps', () => {
  const start = resetOrbit();
  const dragged = orbitFromDrag(start, 40, -20);
  assert.equal(dragged.azimuthDeg, start.azimuthDeg + 10);
  assert.equal(dragged.elevationDeg, start.elevationDeg + 5);
  assert.equal(dragged.distanceScale, start.distanceScale);
  // Input orbit is not mutated.
  assert.deepEqual(start, DEFAULT_ORBIT);

  const wild = orbitFromDrag(start, 100000, 100000);
  assert.equal(wild.elevationDeg, 5);
  const wildUp = orbitFromDrag(start, 0, -100000);
  assert.equal(wildUp.elevationDeg, 85);
  assert.deepEqual(orbitFromDrag(start, Number.NaN, Number.POSITIVE_INFINITY), start);

  const panned = { ...start, targetX: -42, targetY: -16 };
  const draggedPanned = orbitFromDrag(panned, 20, -8);
  assert.equal(draggedPanned.targetX, -42);
  assert.equal(draggedPanned.targetY, -16);
  const wheeledPanned = orbitFromWheel(panned, 100);
  assert.equal(wheeledPanned.targetX, -42);
  assert.equal(wheeledPanned.targetY, -16);
});

test('orbitFromWheel zooms distanceScale symmetrically and clamps', () => {
  const start = resetOrbit();
  const out = orbitFromWheel(start, 100);
  assert.ok(out.distanceScale > start.distanceScale);
  const backIn = orbitFromWheel(out, -100);
  assert.ok(Math.abs(backIn.distanceScale - start.distanceScale) < 1e-9);
  assert.equal(out.azimuthDeg, start.azimuthDeg);
  assert.equal(orbitFromWheel(start, 100000).distanceScale, 50);
  assert.equal(orbitFromWheel(start, -100000).distanceScale, 1.5);
  assert.deepEqual(orbitFromWheel(start, Number.NaN), start);
});

test('resetOrbit returns a fresh copy of the default orbit', () => {
  const reset = resetOrbit();
  assert.deepEqual(reset, DEFAULT_ORBIT);
  reset.azimuthDeg = 999;
  assert.notEqual(DEFAULT_ORBIT.azimuthDeg, 999);
});

test('panOrbitTarget moves target within bounds and shifts viewProj', () => {
  const start = resetOrbit();
  const nudged = panOrbitTarget(start, 6, -4);
  assert.equal(nudged.targetX, 6);
  assert.equal(nudged.targetY, -4);
  assert.deepEqual(start, DEFAULT_ORBIT);

  const clamped = panOrbitTarget(nudged, 999, -999);
  assert.equal(clamped.targetX, TARGET_PAN_MAX);
  assert.equal(clamped.targetY, -TARGET_PAN_MAX);

  const ignored = panOrbitTarget(nudged, Number.NaN, Number.POSITIVE_INFINITY);
  assert.deepEqual(ignored, nudged);

  const centered = panOrbitTarget(nudged, -6, 4);
  assert.deepEqual(centered, DEFAULT_ORBIT);

  const baseMat = viewProjFor(halfExtent, 320, 180, start);
  const pannedMat = viewProjFor(halfExtent, 320, 180, nudged);
  assert.notDeepEqual([...pannedMat], [...baseMat]);
});

test('panOrbitRelative moves relative to camera yaw and clamps bounds', () => {
  const east = { azimuthDeg: 0, elevationDeg: 25, distanceScale: 4 };
  const fwdEast = panOrbitRelative(east, 0, 5);
  assert.ok(Math.abs((fwdEast.targetX ?? 0) + 5) < 1e-6);
  assert.ok(Math.abs(fwdEast.targetY ?? 0) < 1e-6);

  const rightEast = panOrbitRelative(east, 5, 0);
  assert.ok(Math.abs(rightEast.targetX ?? 0) < 1e-6);
  assert.ok(Math.abs((rightEast.targetY ?? 0) - 5) < 1e-6);

  const north = { azimuthDeg: 90, elevationDeg: 25, distanceScale: 4 };
  const fwdNorth = panOrbitRelative(north, 0, 5);
  assert.ok(Math.abs(fwdNorth.targetX ?? 0) < 1e-6);
  assert.ok(Math.abs((fwdNorth.targetY ?? 0) + 5) < 1e-6);

  const clamped = panOrbitRelative(east, 999, 999);
  assert.equal(clamped.targetX, -TARGET_PAN_MAX);
  assert.equal(clamped.targetY, TARGET_PAN_MAX);
});

test('toggleCameraViewMode and orbitForViewMode switch POV and overview preserving pan', () => {
  assert.equal(toggleCameraViewMode('pov'), 'overview');
  assert.equal(toggleCameraViewMode('overview'), 'pov');

  const base = { azimuthDeg: 12, targetX: 6, targetY: -4, elevationDeg: 25, distanceScale: 4 };
  const pov = orbitForViewMode('pov', base);
  assert.equal(pov.elevationDeg, POV_ORBIT.elevationDeg);
  assert.equal(pov.distanceScale, POV_ORBIT.distanceScale);
  assert.equal(pov.azimuthDeg, 12);
  assert.equal(pov.targetX, 6);
  assert.equal(pov.targetY, -4);

  const overview = orbitForViewMode('overview', pov);
  assert.equal(overview.elevationDeg, OVERVIEW_ORBIT.elevationDeg);
  assert.equal(overview.distanceScale, OVERVIEW_ORBIT.distanceScale);
  assert.equal(overview.targetX, 6);

  assert.equal(POV_ORBIT.elevationDeg, 16);
  assert.equal(POV_ORBIT.distanceScale, 2.2);
  const bobbed = viewProjFor(halfExtent, 320, 180, { ...pov, bobOffset: 0.25 });
  const flat = viewProjFor(halfExtent, 320, 180, pov);
  assert.notDeepEqual([...bobbed], [...flat]);

  assert.equal(POV_EYE_HEIGHT_METERS, 1.75);
  const perspPov = viewProjForMode(halfExtent, 1280, 720, pov, 'pov');
  const orthoOverview = viewProjForMode(halfExtent, 1280, 720, pov, 'overview');
  assert.notDeepEqual([...perspPov], [...orthoOverview]);
  const wRowNorm = Math.hypot(perspPov[3], perspPov[7], perspPov[11]);
  assert.ok(Math.abs(wRowNorm - 1) < 1e-6, `pov mode uses perspective projection, wRowNorm=${wRowNorm}`);
  assert.equal(orthoOverview[3], 0);
  assert.equal(orthoOverview[7], 0);
  assert.equal(orthoOverview[11], 0);
  assert.equal(orthoOverview[15], 1);
});

test('submerged POV eye follows the shelf and cannot bob across the waterline', () => {
  const half = [80, 30, 8];
  const dry = povEyePosition(half, { targetX: 39, targetY: -13 });
  const submerged = povEyePosition(half, { targetX: 42.65, targetY: -13, groundOffset: -2.95, waterlineOffset: -0.9 });
  assert.ok(Math.abs(dry[2] - (-8 + 1.75)) < 1e-9);
  assert.ok(submerged[2] < -8.9);
  assert.ok(povEyePosition(half, { groundOffset: -2.66, waterlineOffset: -0.9, bobOffset: 0.2 })[2] <= -8.94);
});

import { POV_NEAR_METERS, POV_MAX_HORIZONTAL_FOV_DEG, POV_MAX_SWAY_METERS, POV_MAX_BOB_METERS, POV_NEAR_CLEARANCE_METERS } from '../src/camera/render.clearance.mjs';

test('POV eye bounds exaggerated bob and sway inside the reserved camera envelope', () => {
  const [x, y, z] = povEyePosition([80, 30, 8], { targetX: 3, targetY: 4, azimuthDeg: 90, swayOffset: 100, bobOffset: 100 });
  assert.ok(Math.abs(x - (3 - POV_MAX_SWAY_METERS)) < 1e-9);
  assert.equal(y, 4);
  assert.ok(Math.abs(z - (-8 + 1.75 + POV_MAX_BOB_METERS)) < 1e-9);
  const cornerRadius = POV_NEAR_METERS * Math.hypot(1, Math.tan(POV_MAX_HORIZONTAL_FOV_DEG * Math.PI / 360), Math.tan(72 * Math.PI / 360));
  assert.ok(cornerRadius + POV_MAX_SWAY_METERS < POV_NEAR_CLEARANCE_METERS);
  const wide = viewProjForMode([80, 30, 8], 10000, 720, { azimuthDeg: 0, pitchDeg: 0 }, 'pov');
  assert.ok(wide.every(Number.isFinite));
});
