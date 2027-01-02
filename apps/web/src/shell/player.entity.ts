import { POV_NEAR_CLEARANCE_METERS } from '../../../../packages/renderer-webgpu/src/camera/render.clearance.mjs';
import { MARKET_BUILDINGS, MARKET_QUAY, MARKET_DEEP_CHANNEL, MARKET_QUAY_BUILDINGS, MARKET_WADE_DEPTH, MARKET_WORLD_BOUNDS, MARKET_SPAWN, MARKET_CANAL_ACCESS, MARKET_EYE_HEIGHT_METERS, MARKET_FACADE_PROJECTION_METERS, MARKET_BRIDGES, MARKET_BANK_SEGMENTS, MARKET_SECONDARY_BUILDINGS, MARKET_TRAM_SHELTER, MARKET_CANAL_ACCESS_RECTS } from '../../../../packages/worldgen/src/tile/tile.market.fixture.mjs';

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
  elevation: number;
  verticalVelocity: number;
  grounded: boolean;
  coyoteRemaining: number;
  jumpBufferRemaining: number;
  landingCompression: number;
  gaitSpeed: number;
  sprintBlend: number;
  cameraPitch: number;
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
  MARKET_BANK_SEGMENTS.map(({ minY, maxY }) => ({ minX: x - 0.04, maxX: x + 0.04, minY, maxY })));

// The access slopes have vertical side returns. Enter and leave along
// the slope or its shelf end, never through the masonry side.
const rampSides = MARKET_CANAL_ACCESS_RECTS.flatMap(ramp => [ramp.minY, ramp.maxY].map(y => ({
  minX: ramp.minX, maxX: ramp.maxX, minY: y - 0.02, maxY: y + 0.02,
})));
const wetBridgeSides = MARKET_BRIDGES.flatMap(bridge => [bridge.minY, bridge.maxY].map(y => ({
  minX: bridge.minX, maxX: bridge.maxX, minY: y - 0.02, maxY: y + 0.02,
})));
const deepChannelSegments = [
  { ...MARKET_DEEP_CHANNEL, maxY: MARKET_BRIDGES[0].minY },
  { ...MARKET_DEEP_CHANNEL, minY: MARKET_BRIDGES[0].maxY, maxY: MARKET_BRIDGES[1].minY },
  { ...MARKET_DEEP_CHANNEL, minY: MARKET_BRIDGES[1].maxY },
];

export function padAabb(box: Aabb2D, padding: number): Aabb2D {
  return { minX: box.minX - padding, maxX: box.maxX + padding,
    minY: box.minY - padding, maxY: box.maxY + padding };
}

// Keep the circle outside the actual drawn counter/trim and the
// near-plane envelope, including at diagonally approached corners.
export const BUILDING_CAMERA_PADDING = MARKET_FACADE_PROJECTION_METERS + POV_NEAR_CLEARANCE_METERS;
export function cameraObstacleBounds(box: Aabb2D): Aabb2D { return padAabb(box, BUILDING_CAMERA_PADDING); }
export const CANAL_BUILDING_COLLIDERS = [...COURTYARD_COLLIDERS, ...MARKET_QUAY_BUILDINGS, ...MARKET_SECONDARY_BUILDINGS, MARKET_TRAM_SHELTER]
  .map(cameraObstacleBounds);

export const CANAL_COLLIDERS: ReadonlyArray<Aabb2D> = [
  ...CANAL_BUILDING_COLLIDERS, ...bankWalls, ...rampSides,
  ...deepChannelSegments,
];

export function canalGround(x: number, y: number): { inWater: boolean; submerged: boolean; groundOffset: number } {
  const { water } = MARKET_QUAY;
  const bridge = MARKET_BRIDGES.some(b => y >= b.minY && y <= b.maxY);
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
  return { x, y, yawRad: 0, radius, vx: 0, vy: 0, stepAccum: 0, inWater: false, submerged: false, groundOffset: 0, elevation: 0, verticalVelocity: 0, grounded: true, coyoteRemaining: 0.10, jumpBufferRemaining: 0, landingCompression: 0, gaitSpeed: 0, sprintBlend: 0, cameraPitch: 0 };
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
  if (entry >= exit || exit < 0 || entry < 0 || entry > 1) return null;
  return { fraction: entry, normalX, normalY };
}

export function sweepPlayerSlide(
  x: number, y: number, dx: number, dy: number, radius: number, colliders: ReadonlyArray<Aabb2D>,
): { x: number; y: number; collided: boolean } {
  const boxes = colliders.map(box => padAabb(box, radius));
  let collided = false;
  // Recover from an invalid starting position into the complement of
  // the entire union. Pushing against one overlapping AABB at a time
  // can oscillate between a door leaf and its jamb.
  const inside = (px: number, py: number) => boxes.some(box => px > box.minX && px < box.maxX && py > box.minY && py < box.maxY);
  if (inside(x, y)) {
    const candidates = boxes.flatMap(box => [[box.minX - 1e-7, y], [box.maxX + 1e-7, y], [x, box.minY - 1e-7], [x, box.maxY + 1e-7]]);
    const clear = candidates.filter(([px, py]) => !inside(px, py));
    clear.sort((a, b) => Math.hypot(a[0]-x,a[1]-y) - Math.hypot(b[0]-x,b[1]-y) || a[0]-b[0] || a[1]-b[1]);
    if (clear.length) [x, y] = clear[0];
    collided = true;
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

export const JUMP_COYOTE_SECONDS = 0.10;
export const JUMP_BUFFER_SECONDS = 0.12;
export const JUMP_GRAVITY = 14;
export const JUMP_IMPULSE = 4.8;

type VerticalMotion = Pick<PlayerState, 'elevation' | 'verticalVelocity' | 'grounded' |
  'coyoteRemaining' | 'jumpBufferRemaining' | 'landingCompression'>;

// A short input-driven preview step. Small ramp/curb height changes track
// the ground, while a larger downward edge begins a gravity fall.
export function advanceVerticalMotion(
  state: VerticalMotion, floor: number, wetFloor: boolean, dt: number, jumpPressed = false, out?: VerticalMotion,
): VerticalMotion {
  const elapsed = Math.max(0, Math.min(0.05, Number.isFinite(dt) ? dt : 0));
  let { elevation, verticalVelocity, grounded, coyoteRemaining, jumpBufferRemaining, landingCompression } = state;
  landingCompression *= Math.exp(-elapsed * 9);
  if (landingCompression < 0.002) landingCompression = 0;
  jumpBufferRemaining = jumpPressed ? JUMP_BUFFER_SECONDS : Math.max(0, jumpBufferRemaining - elapsed);
  if (grounded && elevation - floor <= 0.30) {
    elevation = floor;
    coyoteRemaining = JUMP_COYOTE_SECONDS;
  } else {
    grounded = false;
    coyoteRemaining = Math.max(0, coyoteRemaining - elapsed);
  }

  // Space is a dry-ground action; an airborne entry into water still
  // falls to the resolved canal floor and uses the existing water drag.
  if (wetFloor) jumpBufferRemaining = 0;
  if (!wetFloor && jumpBufferRemaining > 0 && (grounded || coyoteRemaining > 0)) { grounded=false;verticalVelocity=JUMP_IMPULSE;jumpBufferRemaining=coyoteRemaining=landingCompression=0; }
  if (!grounded) {
    verticalVelocity -= JUMP_GRAVITY * elapsed;
    elevation += verticalVelocity * elapsed;
    if (elevation < floor && verticalVelocity > 0) elevation = floor;
    if (elevation <= floor && verticalVelocity <= 0) {
      landingCompression = Math.min(0.028, -verticalVelocity * 0.007);
      elevation = floor;
      verticalVelocity = 0;
      grounded = true;
      coyoteRemaining = JUMP_COYOTE_SECONDS;
      if (!wetFloor && jumpBufferRemaining > 0) { grounded=false;verticalVelocity=JUMP_IMPULSE;jumpBufferRemaining=coyoteRemaining=landingCompression=0; }
    }
  }
  if (out) { out.elevation=elevation;out.verticalVelocity=verticalVelocity;out.grounded=grounded;out.coyoteRemaining=coyoteRemaining;out.jumpBufferRemaining=jumpBufferRemaining;out.landingCompression=landingCompression;return out; }
  return { elevation, verticalVelocity, grounded, coyoteRemaining, jumpBufferRemaining, landingCompression };
}

export function clearPlayerInput(state: PlayerState): PlayerState {
  return { ...state, vx: 0, vy: 0, jumpBufferRemaining: 0 };
}

export function playerMotionActive(state: PlayerState): boolean {
  return !state.grounded || state.jumpBufferRemaining > 0 || state.landingCompression > 0 || state.gaitSpeed > 0 || state.sprintBlend > 0 || state.cameraPitch !== 0;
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
    dt?: number;
    jumpPressed?: boolean;
    sprintIntent?: boolean;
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
    const wet = options.canal && canalGround(nx, ny).inWater && (state.grounded || state.elevation < -MARKET_QUAY.water.dropMeters);
    const damping = wet ? 0.45 : 1;
    const sx = dx / slices * damping, sy = dy / slices * damping;
    if (options.canal) {
      const belowDeck = canalGround(nx, ny).groundOffset < 0 && (state.grounded || state.elevation < -0.05);
      const resolved = sweepPlayerSlide(nx, ny, sx, sy, state.radius, belowDeck ? [...colliders, ...wetBridgeSides] : colliders);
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
  const ground = options.canal ? canalGround(nx, ny) : { inWater: false, submerged: false, groundOffset: 0 };
  const elapsed = typeof options.dt === 'number' && Number.isFinite(options.dt) ? Math.max(0, Math.min(0.05, options.dt)) : 0;
  const vertical = options.dt === undefined
    ? { elevation: ground.groundOffset, verticalVelocity: 0, grounded: true, coyoteRemaining: JUMP_COYOTE_SECONDS,
        jumpBufferRemaining: 0, landingCompression: 0 }
    : advanceVerticalMotion(state, ground.groundOffset, ground.inWater, elapsed, options.jumpPressed);
  // The actual feet and eye determine water state, including midair entry.
  const inWater = ground.inWater && vertical.elevation < -MARKET_QUAY.water.dropMeters;
  const submerged = inWater && vertical.elevation + MARKET_EYE_HEIGHT_METERS < -MARKET_QUAY.water.dropMeters;
  const stepAccum = state.stepAccum + (vertical.grounded ? dist : 0);
  const stepTriggered = Math.floor(stepAccum / stepDistance) > Math.floor(state.stepAccum / stepDistance);
  const speed = elapsed > 0 && vertical.grounded && !submerged ? dist / elapsed : 0;
  let gaitSpeed = state.gaitSpeed + (speed - state.gaitSpeed) * (1 - Math.exp(-elapsed * 16));
  if (speed < 0.025 && gaitSpeed < 0.025) gaitSpeed = 0;

  // Sprint lens stays independent of grounded gait and jump phase. Use
  // resolved horizontal travel and held intent even during takeoff/landing.
  const horizontalSpeed = elapsed > 0 ? dist / elapsed : 0;
  const sprintTarget = options.sprintIntent && !inWater ? Math.min(1, horizontalSpeed / 5) : 0;
  let sprintBlend = state.sprintBlend + (sprintTarget - state.sprintBlend) * (1 - Math.exp(-elapsed * 10));
  if (sprintTarget === 0 && sprintBlend < 0.002) sprintBlend = 0;
  const stride = computeGait(stepAccum, gaitSpeed, 'pov', !vertical.grounded, vertical.landingCompression);
  const pitchTarget = stride.gaitPitchDeg - 0.32 * sprintBlend;
  let cameraPitch = state.cameraPitch + (pitchTarget - state.cameraPitch) * (1 - Math.exp(-elapsed * 10));
  if (pitchTarget === 0 && Math.abs(cameraPitch) < 0.002) cameraPitch = 0;

  return {
    state: { ...state, x: nx, y: ny, yawRad, vx: movedX, vy: movedY, stepAccum,
      ...ground, ...vertical, inWater, submerged, gaitSpeed, sprintBlend, cameraPitch },
    moved,
    collided,
    stepTriggered,
  };
}

// Broad alternating left/right strides replace the narrow heel impulse.
// The unwrapped phase and its derivatives stay continuous at footfalls.
export function computeGait(stepAccum: number, speed: number, mode: 'pov' | 'overview', airborne = false, landingCompression = 0) {
  const weight = mode === 'pov' && !airborne ? Math.min(1, Math.max(0, speed / 5)) : 0;
  const sprint = weight * Math.min(1, Math.max(0, (speed - 5) / 3));
  const phase = stepAccum / 3.2 * Math.PI * 2;
  const stride = Math.sin(phase);
  const lift = -Math.cos(phase * 2);
  const landing = mode === 'pov' && !airborne ? landingCompression : 0;
  return {
    bobOffset: weight * ((0.022 + sprint * 0.008) * lift - 0.006 * Math.cos(phase)) - landing,
    swayOffset: weight * 0.025 * stride,
    gaitPitchDeg: weight * (0.24 * lift + 0.08 * stride),
    sprintFovDeg: sprint * 7,
  };
}

export function computePlayerCameraGait(state: PlayerState, mode: 'pov' | 'overview') {
  const gait = computeGait(state.stepAccum, state.gaitSpeed, mode, !state.grounded, state.landingCompression);
  return { ...gait, gaitPitchDeg: mode === 'pov' ? state.cameraPitch : 0,
    sprintFovDeg: mode === 'pov' ? state.sprintBlend * 7 : 0 };
}
