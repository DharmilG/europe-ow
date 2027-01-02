import { MARKET_BRIDGES, MARKET_ROADS, MARKET_RAILS, MARKET_STALL_CENTERS, MARKET_TRAM_STOP,
  MARKET_SECONDARY_BUILDINGS } from './tile.market.fixture.mjs';

// Explicit, deterministic preview contracts for a future WASM world engine.
// No clock, RNG or autonomous traffic runtime is started by this module.
export const MARKET_WORLD_BLOCKS = Object.freeze(['market', 'opposite-quay', 'secondary-square']);
export const MARKET_WORLD_LINKS = Object.freeze([
  ...MARKET_BRIDGES.map((bridge, i) => Object.freeze({ id: i ? 'north-footbridge' : 'south-tram-bridge', from: 'market', to: 'opposite-quay', bounds: bridge })),
  Object.freeze({ id: 'secondary-street', from: 'opposite-quay', to: 'secondary-square', bounds: MARKET_ROADS[0] }),
]);

const hall = MARKET_SECONDARY_BUILDINGS[0];
export const MARKET_INTERIOR_HOOK = Object.freeze({
  id: 'secondary-hall-entry', interiorId: 'strasbourg:market-hall',
  portalId: 'door-market', sectorId: 'market-floor',
  x: (hall.minX + hall.maxX) / 2, y: hall.maxY + 1.5, reachMeters: 2.5,
});

const tramY = (MARKET_RAILS[0].minY + MARKET_RAILS[1].maxY) / 2;
const road = MARKET_ROADS[1];
const stopX = (MARKET_TRAM_STOP.minX + MARKET_TRAM_STOP.maxX) / 2;
const roadX = (road.minX + road.maxX) / 2;
const point = (x, y) => Object.freeze({ x, y });
export const MARKET_LANES = Object.freeze([
  Object.freeze({ id: 'tram-south', kind: 'tram', from: point(MARKET_RAILS[0].minX, tramY),
    to: point(MARKET_RAILS[0].maxX, tramY), stop: point(stopX, tramY), cycleMinutes: 12 }),
  Object.freeze({ id: 'quay-service', kind: 'traffic', from: point(roadX, road.minY), to: point(roadX, road.maxY), cycleMinutes: 8 }),
]);

export const MARKET_NPC_SCHEDULES = Object.freeze([
  Object.freeze({ id: 'vendor-bretzel', entries: Object.freeze([
    Object.freeze({ minute: 0, activity: 'off-duty', at: point(95, 0) }),
    Object.freeze({ minute: 360, activity: 'sell', at: MARKET_STALL_CENTERS[0] }),
    Object.freeze({ minute: 1080, activity: 'return', at: point(MARKET_INTERIOR_HOOK.x, MARKET_INTERIOR_HOOK.y) }),
  ]) }),
  Object.freeze({ id: 'quay-pedestrian', entries: Object.freeze([
    Object.freeze({ minute: 0, activity: 'rest', at: point(83, 0) }),
    Object.freeze({ minute: 480, activity: 'commute', at: point(stopX, -23.5) }),
    Object.freeze({ minute: 1020, activity: 'market', at: MARKET_STALL_CENTERS[1] }),
  ]) }),
  Object.freeze({ id: 'hall-worker', entries: Object.freeze([
    Object.freeze({ minute: 0, activity: 'off-duty', at: point(95, 0) }),
    Object.freeze({ minute: 420, activity: 'hall', at: point(MARKET_INTERIOR_HOOK.x, MARKET_INTERIOR_HOOK.y) }),
    Object.freeze({ minute: 1140, activity: 'commute', at: point(stopX, -23.5) }),
  ]) }),
]);

export function buildMarketWorldFrame(minute) {
  if (!Number.isSafeInteger(minute)) throw new Error('world preview minute must be an integer');
  const dayMinute = ((minute % 1440) + 1440) % 1440;
  const actors = MARKET_NPC_SCHEDULES.map(schedule => ({
    id: schedule.id, ...schedule.entries.findLast(entry => entry.minute <= dayMinute),
  }));
  const lanes = MARKET_LANES.map(lane => {
    const progress = (dayMinute % lane.cycleMinutes) / lane.cycleMinutes * 2;
    const fraction = progress <= 1 ? progress : 2 - progress;
    const at = { x: lane.from.x + (lane.to.x - lane.from.x) * fraction,
      y: lane.from.y + (lane.to.y - lane.from.y) * fraction };
    return { id: lane.id, kind: lane.kind, at, direction: progress <= 1 ? 'outbound' : 'return',
      atStop: !!lane.stop && Math.hypot(at.x - lane.stop.x, at.y - lane.stop.y) <= 7 };
  });
  return { minute: dayMinute, actors, lanes };
}
