import { POV_NEAR_CLEARANCE_METERS } from '../../../../packages/renderer-webgpu/src/camera/render.clearance.mjs';
import { MARKET_BUILDINGS, MARKET_QUAY, MARKET_BRIDGE, MARKET_DEEP_CHANNEL, MARKET_QUAY_BUILDINGS, MARKET_WADE_DEPTH, MARKET_WORLD_BOUNDS, MARKET_SPAWN, MARKET_CANAL_ACCESS, MARKET_EYE_HEIGHT_METERS, MARKET_FACADE_PROJECTION_METERS } from '../../../../packages/worldgen/src/tile/tile.market.fixture.mjs';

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
  inWater: boolean;
  submerged: boolean;
  groundOffset: number;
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
export const CANAL_WALKABLE_BOUNDS = MARKET_WORLD_BOUNDS;

// Collision boxes follow the decoded fixture rather than a duplicated survey.
export const COURTYARD_COLLIDERS: ReadonlyArray<Aabb2D> = MARKET_BUILDINGS.map(({ minX, maxX, minY, maxY }) => ({ minX, maxX, minY, maxY }));

// Retaining walls have explicit access bays and a bridge opening,
// so swimmers cannot walk through vertical masonry to reach dry grade.
const bankWalls = [MARKET_QUAY.water.minX, MARKET_QUAY.water.maxX].flatMap(x =>
  [[MARKET_QUAY.water.minY, MARKET_BRIDGE.minY], [MARKET_BRIDGE.maxY, MARKET_CANAL_ACCESS.minY],
    [MARKET_CANAL_ACCESS.maxY, MARKET_QUAY.water.maxY]].map(([minY, maxY]) =>
      ({ minX: x - 0.04, maxX: x + 0.04, minY, maxY })));

function padAabb(box: Aabb2D, padding: number): Aabb2D {
  return { minX: box.minX - padding, maxX: box.maxX + padding,
    minY: box.minY - padding, maxY: box.maxY + padding };
}

// Keep the circle outside the actual drawn counter/trim and the
// near-plane envelope, including at diagonally approached corners.
export const BUILDING_CAMERA_PADDING = MARKET_FACADE_PROJECTION_METERS + POV_NEAR_CLEARANCE_METERS;
export const CANAL_BUILDING_COLLIDERS = [...COURTYARD_COLLIDERS, ...MARKET_QUAY_BUILDINGS]
  .map(box => padAabb(box, BUILDING_CAMERA_PADDING));

export const CANAL_COLLIDERS: ReadonlyArray<Aabb2D> = [
  ...CANAL_BUILDING_COLLIDERS, ...bankWalls,
  { ...MARKET_DEEP_CHANNEL, maxY: MARKET_BRIDGE.minY },
  { ...MARKET_DEEP_CHANNEL, minY: MARKET_BRIDGE.maxY },
];

export function canalGround(x: number, y: number): { inWater: boolean; submerged: boolean; groundOffset: number } {
  const { water } = MARKET_QUAY;
  const bridge = y >= MARKET_BRIDGE.minY && y <= MARKET_BRIDGE.maxY;
  const distance = Math.min(x - water.minX, water.maxX - x);
  if (bridge || distance <= 0 || y < water.minY || y > water.maxY) return { inWater: false, submerged: false, groundOffset: 0 };
  const inAccess = y >= MARKET_CANAL_ACCESS.minY && y <= MARKET_CANAL_ACCESS.maxY;
  const floorDepth = water.dropMeters + MARKET_WADE_DEPTH;
  const groundOffset = -(inAccess ? Math.min(1, distance / MARKET_CANAL_ACCESS.rampMeters) : 1) * floorDepth;
  const inWater = -groundOffset > water.dropMeters;
  return { inWater, submerged: inWater && groundOffset + MARKET_EYE_HEIGHT_METERS < -water.dropMeters, groundOffset };
}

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
  const azimuthDeg = MARKET_SPAWN.azimuthDeg;
  const az = azimuthDeg * Math.PI / 180;
  const clearSightline = (x: number, y: number) => {
    if (clearance(x, y) < 4) return false;
    for (let distance = 0.5; distance <= 6; distance += 0.5) {
      if (clearance(x - Math.cos(az) * distance, y - Math.sin(az) * distance) < 1.2) return false;
    }
    return true;
  };
  if (clearSightline(MARKET_SPAWN.x, MARKET_SPAWN.y)) return { ...MARKET_SPAWN };
  for (let x = -bounds; x <= bounds; x += 1) {
    for (let y = -bounds; y <= bounds; y += 1) {
      if (clearSightline(x, y)) return { x, y, azimuthDeg };
    }
  }
  throw new Error('courtyard has no spawn with 4m clearance and 6m sightline');
}

export const COURTYARD_SPAWN = Object.freeze(findCourtyardSpawn());

export function createPlayerState(
  x = 0,
  y = 0,
  radius = DEFAULT_PLAYER_RADIUS,
): PlayerState {
  return { x, y, yawRad: 0, radius, vx: 0, vy: 0, stepAccum: 0, inWater: false, submerged: false, groundOffset: 0 };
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

interface SweepHit { fraction: number; normalX: number; normalY: number }

// Slab intersection against a radius-expanded collision rectangle. A
// tangent on the boundary is free; an inward motion gets a contact normal.
function sweepBox(x: number, y: number, dx: number, dy: number, box: Aabb2D): SweepHit | null {
  let entry = -Infinity, exit = Infinity;
  let normalX = 0, normalY = 0;
  for (const [position, delta, min, max, axis] of [
    [x, dx, box.minX, box.maxX, 0], [y, dy, box.minY, box.maxY, 1],
  ]) {
    if (Math.abs(delta) < 1e-12) {
      if (position <= min || position >= max) return null;
      continue;
    }
    const first = (min - position) / delta, second = (max - position) / delta;
    const near = Math.min(first, second);
    if (near > entry) {
      entry = near;
      normalX = axis === 0 ? -Math.sign(delta) : 0;
      normalY = axis === 1 ? -Math.sign(delta) : 0;
    }
    exit = Math.min(exit, Math.max(first, second));
  }
  if (entry > exit || exit < 0 || entry < 0 || entry > 1) return null;
  return { fraction: entry, normalX, normalY };
}

export function sweepPlayerSlide(
  x: number, y: number, dx: number, dy: number, radius: number, colliders: ReadonlyArray<Aabb2D>,
): { x: number; y: number; collided: boolean } {
  const boxes = colliders.map(box => padAabb(box, radius));
  let collided = false;
  // Resolve malformed starting overlaps deterministically before sweeping.
  for (let pass = 0; pass < 4; pass++) {
    let adjusted = false;
    for (const box of boxes) {
      if (x <= box.minX || x >= box.maxX || y <= box.minY || y >= box.maxY) continue;
      const distances = [x - box.minX, box.maxX - x, y - box.minY, box.maxY - y];
      const side = distances.indexOf(Math.min(...distances));
      if (side === 0) x = box.minX;
      else if (side === 1) x = box.maxX;
      else if (side === 2) y = box.minY;
      else y = box.maxY;
      adjusted = collided = true;
    }
    if (!adjusted) break;
  }
  // Clip the earliest contact, then project the remaining travel onto
  // its tangent. A second perpendicular contact stops cleanly at corners.
  for (let contact = 0; contact < 4; contact++) {
    let hit: SweepHit | null = null;
    for (const box of boxes) {
      const candidate = sweepBox(x, y, dx, dy, box);
      if (candidate && (!hit || candidate.fraction < hit.fraction)) hit = candidate;
    }
    if (!hit) return { x: x + dx, y: y + dy, collided };
    collided = true;
    x += dx * hit.fraction + hit.normalX * 1e-7;
    y += dy * hit.fraction + hit.normalY * 1e-7;
    dx *= 1 - hit.fraction;
    dy *= 1 - hit.fraction;
    const inward = Math.min(0, dx * hit.normalX + dy * hit.normalY);
    dx -= inward * hit.normalX;
    dy -= inward * hit.normalY;
  }
  return { x, y, collided };
}

export function stepPlayer(
  state: PlayerState,
  options: {
    dx: number;
    dy: number;
    bounds?: number | Readonly<Aabb2D>;
    colliders?: ReadonlyArray<Aabb2D>;
    stepDistance?: number;
    canal?: boolean;
  },
): PlayerStepResult {
  const limit = options.canal ? 200 : Infinity;
  const dx = Number.isFinite(options.dx) ? Math.max(-limit, Math.min(limit, options.dx)) : 0;
  const dy = Number.isFinite(options.dy) ? Math.max(-limit, Math.min(limit, options.dy)) : 0;
  const bounds = options.bounds ?? (options.canal ? CANAL_WALKABLE_BOUNDS : DEFAULT_COURTYARD_BOUNDS);
  const colliders = options.colliders ?? (options.canal ? CANAL_COLLIDERS : []);
  const stepDistance = options.stepDistance ?? 3.2;

  // Short swept steps prevent tunnelling into the deep channel or across
  // the narrow bridge when movement is large (reset and low FPS included).
  const slices = options.canal ? Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.2)) : 1;
  let nx = state.x;
  let ny = state.y;
  let collided = false;
  for (let i = 0; i < slices; i++) {
    const damping = options.canal && canalGround(nx, ny).inWater ? 0.45 : 1;
    const sx = dx / slices * damping, sy = dy / slices * damping;
    if (options.canal) {
      const resolved = sweepPlayerSlide(nx, ny, sx, sy, state.radius, colliders);
      nx = resolved.x;
      ny = resolved.y;
      collided ||= resolved.collided;
    } else {
      nx += sx;
      ny += sy;
      for (const box of colliders) {
        const res = resolveCircleAabb(nx, ny, state.radius, box);
        if (res.collided) {
          nx = res.x;
          ny = res.y;
          collided = true;
        }
      }
    }
    if (typeof bounds === 'number') {
      nx = Math.max(-bounds, Math.min(bounds, nx));
      ny = Math.max(-bounds, Math.min(bounds, ny));
    } else {
      // Keep the entire player circle inside the selected world boundary.
      // The canal-specific deep-channel colliders preserve bank sliding.
      const dryX = Math.max(bounds.minX + state.radius, Math.min(bounds.maxX - state.radius, nx));
      const dryY = Math.max(bounds.minY + state.radius, Math.min(bounds.maxY - state.radius, ny));
      collided ||= dryX !== nx || dryY !== ny;
      nx = dryX;
      ny = dryY;
    }
  }

  const movedX = nx - state.x;
  const movedY = ny - state.y;
  const dist = Math.hypot(movedX, movedY);
  const moved = dist > 1e-4;
  const yawRad = moved ? Math.atan2(movedY, movedX) : state.yawRad;
  let stepAccum = state.stepAccum + dist;
  const stepTriggered = stepAccum >= stepDistance;
  if (stepTriggered) stepAccum %= stepDistance;

  const ground = options.canal ? canalGround(nx, ny) : { inWater: false, submerged: false, groundOffset: 0 };
  return {
    state: { x: nx, y: ny, yawRad, radius: state.radius, vx: movedX, vy: movedY, stepAccum, ...ground },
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
