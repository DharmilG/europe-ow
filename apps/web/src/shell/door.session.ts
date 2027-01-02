import { BROGLIE_DOORS, worldToBroglie } from '../../../../packages/worldgen/src/tile/tile.broglie.fixture.mjs';
import { MARKET_DOORS } from '../../../../packages/worldgen/src/tile/tile.market.fixture.mjs';
import { cameraObstacleBounds, DEFAULT_PLAYER_RADIUS } from './player.entity.js';
import type { Aabb2D } from './player.entity.js';

export type DoorState = 'open' | 'closed';

export function createDoorSession(broglie = false) {
  const definitions = broglie ? BROGLIE_DOORS : MARKET_DOORS;
  const local = (x:number,y:number) => broglie ? worldToBroglie(x,y) : {x,y};
  const states: Record<string, DoorState> = Object.fromEntries(definitions.map(door => [door.id, 'closed']));
  let revision = 0;
  const nearest = (x: number, y: number) => {const p=local(x,y);return definitions.find(door => Math.hypot(p.x-door.x,p.y-door.y)<=door.reach);};
  const rawColliders = () => definitions.flatMap(door=>[...door.sideWalls,states[door.id]==='open'?door.open:door.closed]);
  return {
    get revision() { return revision; },
    snapshot: () => ({ ...states }),
    nearest,
    toggle(x: number, y: number, radius = DEFAULT_PLAYER_RADIUS) {
      if (![x, y, radius].every(Number.isFinite) || radius < 0) return false;
      const door = nearest(x, y);
      if (!door) return false;
      const next = states[door.id] === 'closed' ? 'open' : 'closed';
      const p=local(x,y);
      const panel = cameraObstacleBounds({
        minX: Math.min(door.open.minX, door.closed.minX), maxX: Math.max(door.open.maxX, door.closed.maxX),
        minY: Math.min(door.open.minY, door.closed.minY), maxY: Math.max(door.open.maxY, door.closed.maxY),
      });
      // A rotation may not place the swept leaf inside the player's protected circle.
      if (p.x >= panel.minX - radius && p.x <= panel.maxX + radius &&
          p.y >= panel.minY - radius && p.y <= panel.maxY + radius) return false;
      states[door.id] = next;
      revision++;
      return true;
    },
    rawColliders,
    colliders(): Aabb2D[] { return rawColliders().map(cameraObstacleBounds); },
  };
}
