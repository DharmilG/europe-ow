import { POV_NEAR_METERS, POV_MAX_HORIZONTAL_FOV_DEG, POV_MAX_SWAY_METERS, POV_MAX_BOB_METERS } from './render.clearance.mjs';
import { MARKET_EYE_HEIGHT_METERS, MARKET_WORLD_BOUNDS } from '../../../worldgen/src/tile/tile.market.fixture.mjs';

// Pure view/projection math for building.surface.wgsl. No GPU objects and
// no shader imports, so node --test can execute it directly.

export interface CameraOrbit {
  azimuthDeg: number;
  elevationDeg: number;
  distanceScale: number;
  targetX?: number;
  targetY?: number;
  bobOffset?: number;
  groundOffset?: number;
  waterlineOffset?: number;
  swayOffset?: number;
  gaitPitchDeg?: number;
  sprintFovDeg?: number;
  pitchDeg?: number;
}

export type CameraViewMode = 'pov' | 'overview';

export const DEFAULT_ORBIT: Readonly<CameraOrbit> = Object.freeze({
  azimuthDeg: -54,
  elevationDeg: 25,
  distanceScale: 4,
});

export const POV_ORBIT: Readonly<CameraOrbit> = Object.freeze({
  azimuthDeg: -118,
  elevationDeg: 16,
  distanceScale: 2.2,
});

export const OVERVIEW_ORBIT: Readonly<CameraOrbit> = Object.freeze({
  azimuthDeg: -54,
  elevationDeg: 38,
  distanceScale: 4,
});

export function toggleCameraViewMode(mode: CameraViewMode): CameraViewMode {
  return mode === 'pov' ? 'overview' : 'pov';
}

export function orbitForViewMode(
  mode: CameraViewMode,
  current?: Partial<CameraOrbit> | null,
): CameraOrbit {
  const preset = mode === 'pov' ? POV_ORBIT : OVERVIEW_ORBIT;
  const base = normalizeOrbit(current);
  return normalizeOrbit({
    ...base,
    elevationDeg: preset.elevationDeg,
    distanceScale: preset.distanceScale,
  });
}

const ELEVATION_MIN_DEG = 5;
const ELEVATION_MAX_DEG = 85;
const DISTANCE_MIN = 1.5;
const DISTANCE_MAX = 50;
export const TARGET_PAN_MAX = Math.max(200, Math.abs(MARKET_WORLD_BOUNDS.minX), MARKET_WORLD_BOUNDS.maxX);
export const DEFAULT_PAN_STEP = 4;

const toRad = (deg: number) => (deg * Math.PI) / 180;

const DRAG_DEG_PER_PIXEL = 0.25;
const WHEEL_ZOOM_PER_DELTA = 0.001;

export type CameraKeyAction =
  | { type: 'sprint' }
  | { type: 'jump' }
  | { type: 'door' }
  | { type: 'reset' }
  | { type: 'toggle-camera' }
  | { type: 'yaw'; deltaDeg: number }
  | { type: 'pan'; right: number; forward: number }
  | null;

export function resolveCameraKeyAction(
  key: string,
  target?: { tagName?: string; isContentEditable?: boolean } | null,
): CameraKeyAction {
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
    return null;
  }
  if (key === 'Shift') return { type: 'sprint' };
  if (key === ' ' || key === 'Spacebar') return { type: 'jump' };
  if (key.toLowerCase() === 'g') return { type: 'door' };
  if (key === 'r' || key === 'R' || key === '0') return { type: 'reset' };
  if (key === 'c' || key === 'C') return { type: 'toggle-camera' };
  if (key === 'w' || key === 'W' || key === 'ArrowUp') return { type: 'pan', right: 0, forward: DEFAULT_PAN_STEP };
  if (key === 's' || key === 'S' || key === 'ArrowDown') return { type: 'pan', right: 0, forward: -DEFAULT_PAN_STEP };
  if (key === 'a' || key === 'A' || key === 'ArrowLeft') return { type: 'pan', right: -DEFAULT_PAN_STEP, forward: 0 };
  if (key === 'd' || key === 'D' || key === 'ArrowRight') return { type: 'pan', right: DEFAULT_PAN_STEP, forward: 0 };
  if (key === 'j' || key === 'J') return { type: 'yaw', deltaDeg: -12 };
  if (key === 'l' || key === 'L') return { type: 'yaw', deltaDeg: 12 };
  return null;
}

export function resetOrbit(): CameraOrbit {
  return { ...DEFAULT_ORBIT };
}

// Drag right orbits azimuth, drag up raises elevation; result is clamped.
export function orbitFromDrag(
  orbit: Partial<CameraOrbit>,
  deltaXPixels: number,
  deltaYPixels: number,
  mode: CameraViewMode = 'overview',
): CameraOrbit {
  const base = normalizeOrbit(orbit);
  const dx = Number.isFinite(deltaXPixels) ? deltaXPixels : 0;
  const dy = Number.isFinite(deltaYPixels) ? deltaYPixels : 0;
  return normalizeOrbit({
    ...base,
    azimuthDeg: base.azimuthDeg + dx * DRAG_DEG_PER_PIXEL,
    ...(mode === 'pov' ? { pitchDeg: (base.pitchDeg ?? 4) - dy * DRAG_DEG_PER_PIXEL } : { elevationDeg: base.elevationDeg - dy * DRAG_DEG_PER_PIXEL }),
  });
}

export function orbitFromWheel(orbit: Partial<CameraOrbit>, deltaY: number): CameraOrbit {
  const base = normalizeOrbit(orbit);
  const dy = Number.isFinite(deltaY) ? deltaY : 0;
  return normalizeOrbit({
    ...base,
    distanceScale: base.distanceScale * Math.exp(dy * WHEEL_ZOOM_PER_DELTA),
  });
}

export function panOrbitTarget(
  orbit: Partial<CameraOrbit>,
  deltaX: number,
  deltaY: number,
): CameraOrbit {
  const base = normalizeOrbit(orbit);
  const dx = Number.isFinite(deltaX) ? deltaX : 0;
  const dy = Number.isFinite(deltaY) ? deltaY : 0;
  return normalizeOrbit({
    ...base,
    targetX: (base.targetX ?? 0) + dx,
    targetY: (base.targetY ?? 0) + dy,
  });
}

// Forward in world XY points from eye toward target: [-cos(az), -sin(az)].
export function panOrbitRelative(
  orbit: Partial<CameraOrbit>,
  rightStep: number,
  forwardStep: number,
): CameraOrbit {
  const base = normalizeOrbit(orbit);
  const r = Number.isFinite(rightStep) ? rightStep : 0;
  const f = Number.isFinite(forwardStep) ? forwardStep : 0;
  const az = toRad(base.azimuthDeg);
  const fwdX = -Math.cos(az);
  const fwdY = -Math.sin(az);
  const rightX = -Math.sin(az);
  const rightY = Math.cos(az);
  return panOrbitTarget(base, r * rightX + f * fwdX, r * rightY + f * fwdY);
}

export function normalizeOrbit(raw?: Partial<CameraOrbit> | null): CameraOrbit {
  const pick = (value: number | undefined, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  const targetX = clamp(pick(raw?.targetX, 0), -TARGET_PAN_MAX, TARGET_PAN_MAX);
  const targetY = clamp(pick(raw?.targetY, 0), -TARGET_PAN_MAX, TARGET_PAN_MAX);
  const bobOffset = clamp(pick(raw?.bobOffset, 0), -1.5, 1.5);
  return {
    azimuthDeg: pick(raw?.azimuthDeg, DEFAULT_ORBIT.azimuthDeg),
    elevationDeg: clamp(pick(raw?.elevationDeg, DEFAULT_ORBIT.elevationDeg), ELEVATION_MIN_DEG, ELEVATION_MAX_DEG),
    distanceScale: clamp(pick(raw?.distanceScale, DEFAULT_ORBIT.distanceScale), DISTANCE_MIN, DISTANCE_MAX),
    // Omit zero offsets so default orbits keep the original 3-key shape.
    ...(targetX !== 0 ? { targetX } : {}),
    ...(targetY !== 0 ? { targetY } : {}),
    ...(bobOffset !== 0 ? { bobOffset } : {}),
    ...(raw?.groundOffset ? { groundOffset: clamp(pick(raw.groundOffset, 0), -4, 2) } : {}),
    ...(raw?.waterlineOffset !== undefined ? { waterlineOffset: clamp(pick(raw.waterlineOffset, 0), -4, 0) } : {}),
    ...(raw?.swayOffset ? { swayOffset: clamp(pick(raw.swayOffset, 0), -0.15, 0.15) } : {}),
    ...(raw?.gaitPitchDeg ? { gaitPitchDeg: clamp(pick(raw.gaitPitchDeg, 0), -3, 3) } : {}),
    ...(raw?.sprintFovDeg ? { sprintFovDeg: clamp(pick(raw.sprintFovDeg, 0), 0, 10) } : {}),
    ...(raw?.pitchDeg !== undefined ? { pitchDeg: clamp(pick(raw.pitchDeg, 4), -80, 80) } : {}),
  };
}

type Mat4 = Float32Array<ArrayBuffer>;

function mat4Multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      out[col * 4 + row] =
        a[row] * b[col * 4] +
        a[4 + row] * b[col * 4 + 1] +
        a[8 + row] * b[col * 4 + 2] +
        a[12 + row] * b[col * 4 + 3];
    }
  }
  return out;
}

// WebGPU clip depth runs 0..1, view space keeps -Z forward
function mat4Ortho(halfWidth: number, halfHeight: number, near: number, far: number): Mat4 {
  const m = new Float32Array(16);
  m[0] = 1 / halfWidth;
  m[5] = 1 / halfHeight;
  m[10] = 1 / (near - far);
  m[14] = near / (near - far);
  m[15] = 1;
  return m;
}

// WebGPU perspective projection (clip depth 0..1, -Z forward).
function mat4Perspective(fovYRad: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fovYRad * 0.5);
  const m = new Float32Array(16);
  m[0] = f / Math.max(aspect, 0.1);
  m[5] = f;
  m[10] = far / (near - far);
  m[11] = -1;
  m[14] = (far * near) / (near - far);
  return m;
}

function mat4LookAt(
  eye: readonly number[],
  target: readonly number[],
  up: readonly number[],
): Mat4 {
  const sub = (a: readonly number[], b: readonly number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a: readonly number[], b: readonly number[]) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const normalize = (v: readonly number[]) => {
    const len = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / len, v[1] / len, v[2] / len];
  };
  const zAxis = normalize(sub(eye, target));
  const xAxis = normalize(cross(up, zAxis));
  const yAxis = cross(zAxis, xAxis);
  const m = new Float32Array(16);
  m[0] = xAxis[0]; m[1] = yAxis[0]; m[2] = zAxis[0];
  m[4] = xAxis[1]; m[5] = yAxis[1]; m[6] = zAxis[1];
  m[8] = xAxis[2]; m[9] = yAxis[2]; m[10] = zAxis[2];
  m[12] = -dot(xAxis, eye);
  m[13] = -dot(yAxis, eye);
  m[14] = -dot(zAxis, eye);
  m[15] = 1;
  return m;
}

export function viewProjFor(
  halfExtent: readonly [number, number, number],
  width: number,
  height: number,
  rawOrbit?: Partial<CameraOrbit> | null,
): Mat4 {
  const orbit = normalizeOrbit(rawOrbit);
  const extent = Math.max(halfExtent[0], halfExtent[1], 1);
  const bob = orbit.bobOffset ?? 0;
  const district=extent>=140;
  const target = [district?10:orbit.targetX ?? 0, district?7:orbit.targetY ?? 0, halfExtent[2] * 0.5 + bob];
  const distance = orbit.distanceScale * extent;
  const azimuth = toRad(orbit.azimuthDeg);
  const elevation = toRad(orbit.elevationDeg);
  const eye = [
    target[0] + distance * Math.cos(elevation) * Math.cos(azimuth),
    target[1] + distance * Math.cos(elevation) * Math.sin(azimuth),
    target[2] + distance * Math.sin(elevation),
  ];
  const view = mat4LookAt(eye, target, [0, 0, 1]);
  const halfWidth = extent * (district?1.25:1.6);
  const halfHeight = halfWidth * (Math.max(height, 1) / Math.max(width, 1));
  // Keep near plane close enough that low POV angles never slice outer courtyard walls.
  const projection = mat4Ortho(halfWidth, halfHeight, Math.max(1, distance * 0.1), distance * 3);
  return mat4Multiply(projection, view);
}

export const POV_EYE_HEIGHT_METERS = MARKET_EYE_HEIGHT_METERS;
export const POV_FOV_Y_DEG = 62;

// Use the same eye calculation for projection, underwater fog and diagnostics.
export function povEyePosition(halfExtent: readonly [number, number, number], rawOrbit?: Partial<CameraOrbit> | null): [number, number, number] {
  const orbit = normalizeOrbit(rawOrbit);
  const nominal = POV_EYE_HEIGHT_METERS + (orbit.groundOffset ?? 0);
  const bob = Math.max(-POV_MAX_BOB_METERS, Math.min(POV_MAX_BOB_METERS, orbit.bobOffset ?? 0));
  let eyeOffset = nominal + bob;
  if (orbit.waterlineOffset !== undefined) {
    const line = orbit.waterlineOffset;
    eyeOffset = nominal < line ? Math.min(eyeOffset, line - 0.04) : Math.max(eyeOffset, line + 0.04);
  }
  const az = toRad(orbit.azimuthDeg);
  const sway = Math.max(-POV_MAX_SWAY_METERS, Math.min(POV_MAX_SWAY_METERS, orbit.swayOffset ?? 0));
  return [(orbit.targetX ?? 0) - Math.sin(az) * sway,
    (orbit.targetY ?? 0) + Math.cos(az) * sway, -halfExtent[2] + eyeOffset];
}

export function viewProjForMode(
  halfExtent: readonly [number, number, number],
  width: number,
  height: number,
  rawOrbit?: Partial<CameraOrbit> | null,
  mode: CameraViewMode = 'overview',
): Mat4 {
  if (mode !== 'pov') return viewProjFor(halfExtent, width, height, rawOrbit);
  const orbit = normalizeOrbit(rawOrbit);
  const eye = povEyePosition(halfExtent, orbit);
  const [tx, ty, eyeZ] = eye;
  const az = toRad(orbit.azimuthDeg);
  const fwdX = -Math.cos(az);
  const fwdY = -Math.sin(az);
  // Gentle upward look keeps pitched roofs and awnings inside the street-level frame.
  const target = [tx + fwdX * 28, ty + fwdY * 28, eyeZ + 28 * Math.tan(toRad((orbit.pitchDeg ?? 4) + (orbit.gaitPitchDeg ?? 0)))];
  const view = mat4LookAt(eye, target, [0, 0, 1]);
  const aspect = Math.max(width, 1) / Math.max(height, 1);
  const verticalFov = Math.min(toRad(POV_FOV_Y_DEG + (orbit.sprintFovDeg ?? 0)),
    2 * Math.atan(Math.tan(toRad(POV_MAX_HORIZONTAL_FOV_DEG) / 2) / aspect));
  const projection = mat4Perspective(verticalFov, aspect, POV_NEAR_METERS, 420);
  return mat4Multiply(projection, view);
}
