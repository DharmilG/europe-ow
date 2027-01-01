import { MARKET_BUILDINGS, MARKET_QUAY } from '../../../../packages/worldgen/src/tile/tile.market.fixture.mjs';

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

export const DEFAULT_PLAYER_RADIUS = 0.35;
export const DEFAULT_COURTYARD_BOUNDS = 24;
export const COURTYARD_WALKABLE_BOUNDS: Readonly<Aabb2D> = MARKET_QUAY.nearLand;

// Collision boxes follow the decoded fixture rather than a duplicated survey.
export const COURTYARD_COLLIDERS: ReadonlyArray<Aabb2D> = MARKET_BUILDINGS.map(({ minX, maxX, minY, maxY }) => ({ minX, maxX, minY, maxY }));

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

export function findCourtyardSpawn(colliders = COURTYARD_COLLIDERS, bounds = DEFAULT_COURTYARD_BOUNDS) {
  const clearance = (x: number, y: number) => Math.min(bounds - Math.abs(x), bounds - Math.abs(y), minClearanceMeters(x, y, colliders));
  // Prefer the open west lane, then search deterministically if the fixture changes.
  if (clearance(-15, 2) >= 4) return { x: -15, y: 2, azimuthDeg: 165 };
  for (let x = -bounds; x <= bounds; x += 1) {
    for (let y = -bounds; y <= bounds; y += 1) {
      if (clearance(x, y) >= 4) return { x, y, azimuthDeg: 165 };
    }
  }
  throw new Error('courtyard has no spawn with 4m clearance');
}

export const COURTYARD_SPAWN = Object.freeze(findCourtyardSpawn());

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
    bounds?: number | Readonly<Aabb2D>;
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
  if (typeof bounds === 'number') {
    nx = Math.max(-bounds, Math.min(bounds, nx));
    ny = Math.max(-bounds, Math.min(bounds, ny));
  } else {
    // The entire player circle must remain on dry land, even for a long
    // proposed movement across the canal. Tangential motion is preserved.
    const dryX = Math.max(bounds.minX + state.radius, Math.min(bounds.maxX - state.radius, nx));
    const dryY = Math.max(bounds.minY + state.radius, Math.min(bounds.maxY - state.radius, ny));
    collided ||= dryX !== nx || dryY !== ny;
    nx = dryX;
    ny = dryY;
  }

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

// Distance-driven alternating footfalls: fast heel compression, slower recovery.
export function computeGait(stepAccum: number, speed: number, mode: 'pov' | 'overview') {
  const weight = mode === 'pov' ? Math.min(1, Math.max(0, speed / 5)) : 0;
  const sprint = weight * Math.min(1, Math.max(0, (speed - 5) / 3));
  const phase = ((stepAccum % 3.2) + 3.2) % 3.2 / 3.2;
  const foot = (phase * 2) % 1;
  const heel = Math.max(0, 1 - foot / 0.28) ** 2;
  return {
    bobOffset: weight * (0.045 * Math.sin(Math.PI * foot) - (0.075 + sprint * 0.04) * heel),
    swayOffset: weight * 0.035 * Math.sin(phase * Math.PI * 2),
    gaitPitchDeg: weight * (-0.8 * heel + 0.3 * Math.sin(Math.PI * foot)),
    sprintFovDeg: sprint * 7,
  };
}
