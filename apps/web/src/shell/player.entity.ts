export interface Aabb2D {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface PlayerState {
  x: number;
  y: number;
  yawRad: number;
  radius: number;
  vx: number;
  vy: number;
  stepAccum: number;
}

export interface PlayerStepResult {
  state: PlayerState;
  moved: boolean;
  collided: boolean;
  stepTriggered: boolean;
}

export const DEFAULT_PLAYER_RADIUS = 0.8;
export const DEFAULT_COURTYARD_BOUNDS = 84;

export const COURTYARD_SPAWN = Object.freeze({
  x: -42,
  y: -16,
  azimuthDeg: -118,
});

// Audited centered meter-space AABBs from STRASBOURG_MARKET_COURTYARD_GEOJSON.
export const COURTYARD_COLLIDERS: ReadonlyArray<Aabb2D> = Object.freeze([
  { minX: -55.3, maxX: 3.8, minY: -85.6, maxY: -41.4 },
  { minX: 33.0, maxX: 92.0, minY: -85.6, maxY: -19.4 },
  { minX: -25.8, maxX: 18.5, minY: 2.6, maxY: 35.9 },
  { minX: 11.0, maxX: 29.5, minY: -41.4, maxY: -21.6 },
  { minX: -18.5, maxX: 0.0, minY: -30.4, maxY: -10.6 },
  { minX: 36.8, maxX: 55.3, minY: -8.4, maxY: 11.6 },
  { minX: -92.0, maxX: -66.3, minY: -74.6, maxY: 13.9 },
  { minX: -48.0, maxX: 70.0, minY: 52.4, maxY: 85.6 },
]);

export function minClearanceMeters(
  x: number,
  y: number,
  colliders: ReadonlyArray<Aabb2D> = COURTYARD_COLLIDERS,
): number {
  let minD = Infinity;
  for (const box of colliders) {
    const cx = Math.max(box.minX, Math.min(box.maxX, x));
    const cy = Math.max(box.minY, Math.min(box.maxY, y));
    const d = Math.hypot(x - cx, y - cy);
    if (d < minD) minD = d;
  }
  return minD;
}

export function createPlayerState(
  x = 0,
  y = 0,
  radius = DEFAULT_PLAYER_RADIUS,
): PlayerState {
  return { x, y, yawRad: 0, radius, vx: 0, vy: 0, stepAccum: 0 };
}

export function resolveCircleAabb(
  x: number,
  y: number,
  radius: number,
  box: Aabb2D,
): { x: number; y: number; collided: boolean } {
  const cx = Math.max(box.minX, Math.min(box.maxX, x));
  const cy = Math.max(box.minY, Math.min(box.maxY, y));
  const dx = x - cx;
  const dy = y - cy;
  const distSq = dx * dx + dy * dy;
  if (distSq >= radius * radius) return { x, y, collided: false };
  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    return { x: x + (dx / dist) * push, y: y + (dy / dist) * push, collided: true };
  }
  // Center lies inside the box: push out along the shallowest axis.
  const left = Math.abs(x - box.minX);
  const right = Math.abs(box.maxX - x);
  const down = Math.abs(y - box.minY);
  const up = Math.abs(box.maxY - y);
  const minPen = Math.min(left, right, down, up);
  if (minPen === left) return { x: box.minX - radius, y, collided: true };
  if (minPen === right) return { x: box.maxX + radius, y, collided: true };
  if (minPen === down) return { x, y: box.minY - radius, collided: true };
  return { x, y: box.maxY + radius, collided: true };
}

export function stepPlayer(
  state: PlayerState,
  options: {
    dx: number;
    dy: number;
    bounds?: number;
    colliders?: ReadonlyArray<Aabb2D>;
    stepDistance?: number;
  },
): PlayerStepResult {
  const dx = Number.isFinite(options.dx) ? options.dx : 0;
  const dy = Number.isFinite(options.dy) ? options.dy : 0;
  const bounds = options.bounds ?? DEFAULT_COURTYARD_BOUNDS;
  const stepDistance = options.stepDistance ?? 3.2;

  let nx = state.x + dx;
  let ny = state.y + dy;
  let collided = false;
  for (const box of options.colliders ?? []) {
    const res = resolveCircleAabb(nx, ny, state.radius, box);
    if (res.collided) {
      nx = res.x;
      ny = res.y;
      collided = true;
    }
  }
  nx = Math.max(-bounds, Math.min(bounds, nx));
  ny = Math.max(-bounds, Math.min(bounds, ny));

  const movedX = nx - state.x;
  const movedY = ny - state.y;
  const dist = Math.hypot(movedX, movedY);
  const moved = dist > 1e-4;
  const yawRad = moved ? Math.atan2(movedY, movedX) : state.yawRad;
  let stepAccum = state.stepAccum + dist;
  const stepTriggered = stepAccum >= stepDistance;
  if (stepTriggered) stepAccum %= stepDistance;

  return {
    state: { x: nx, y: ny, yawRad, radius: state.radius, vx: movedX, vy: movedY, stepAccum },
    moved,
    collided,
    stepTriggered,
  };
}

export function computeWalkBob(
  stepAccum: number,
  options: {
    active?: boolean;
    mode?: 'pov' | 'overview';
    amplitude?: number;
    cycleMeters?: number;
  } = {},
): number {
  if (!options.active || options.mode !== 'pov') return 0;
  const accum = Number.isFinite(stepAccum) ? stepAccum : 0;
  const amplitude = options.amplitude ?? 0.25;
  const cycleMeters = options.cycleMeters ?? 3.2;
  if (cycleMeters <= 0 || amplitude === 0) return 0;
  const value = Math.sin((accum / cycleMeters) * Math.PI * 2) * amplitude;
  return Object.is(value, -0) ? 0 : value;
}
