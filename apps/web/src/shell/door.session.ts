import { MARKET_DOORS } from '../../../../packages/worldgen/src/tile/tile.market.fixture.mjs';
import { cameraObstacleBounds, DEFAULT_PLAYER_RADIUS } from './player.entity.js';
import type { Aabb2D } from './player.entity.js';

export type DoorState = 'open' | 'closed';

export function createDoorSession() {
  const states: Record<string, DoorState> = Object.fromEntries(MARKET_DOORS.map(door => [door.id, 'closed']));
  let revision = 0;
  const nearest = (x: number, y: number) => MARKET_DOORS.find(door => Math.hypot(x - door.x, y - door.y) <= door.reach);
  return {
    get revision() { return revision; },
    snapshot: () => ({ ...states }),
    nearest,
    toggle(x: number, y: number, radius = DEFAULT_PLAYER_RADIUS) {
      if (![x, y, radius].every(Number.isFinite) || radius < 0) return false;
      const door = nearest(x, y);
      if (!door) return false;
      const next = states[door.id] === 'closed' ? 'open' : 'closed';
      const panel = cameraObstacleBounds({
        minX: Math.min(door.open.minX, door.closed.minX), maxX: Math.max(door.open.maxX, door.closed.maxX),
        minY: Math.min(door.open.minY, door.closed.minY), maxY: Math.max(door.open.maxY, door.closed.maxY),
      });
      // A rotation may not place the swept leaf inside the player's protected circle.
      if (x >= panel.minX - radius && x <= panel.maxX + radius &&
          y >= panel.minY - radius && y <= panel.maxY + radius) return false;
      states[door.id] = next;
      revision++;
      return true;
    },
    colliders(): Aabb2D[] {
      return MARKET_DOORS.flatMap(door => [...door.sideWalls, states[door.id] === 'open' ? door.open : door.closed].map(cameraObstacleBounds));
    },
  };
}
