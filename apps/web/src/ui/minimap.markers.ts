import { MARKET_QUAY, MARKET_STALL_CENTERS, MARKET_MAP_TRANSFORM, MARKET_QUAY_PAVING, MARKET_SHALLOWS, MARKET_ROADS, MARKET_RAILS, MARKET_BUILDINGS, MARKET_QUAY_BUILDINGS, MARKET_CANAL_ACCESS_RECTS, MARKET_BRIDGES, MARKET_SECONDARY_BUILDINGS, MARKET_TRAM_STOP, MARKET_TRAM_SHELTER, MARKET_DOORS } from '../../../../packages/worldgen/src/tile/tile.market.fixture.mjs';

export interface MinimapMarker {
  id: string;
  label: string;
  kind: 'stall' | 'player';
  nx: number;
  ny: number;
}

export interface MinimapArea {
  kind: 'land' | 'water' | 'quay' | 'shallow' | 'access' | 'road' | 'bridge' | 'rail' | 'building' | 'stop';
  label: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface MinimapSnapshot {
  areas: MinimapArea[];
  nearWaterBank: boolean;
  markers: MinimapMarker[];
  nearBretzelStall: boolean;
}

const { nearLand, water, farLand } = MARKET_QUAY;
const { centerX, centerY, span, usable } = MARKET_MAP_TRANSFORM;

const STALLS: ReadonlyArray<{ id: string; label: string; x: number; y: number }> = [
  { id: 'stall-bretzel', label: 'Bretzel Stall', ...MARKET_STALL_CENTERS[0] },
  { id: 'stall-bakery', label: 'Bakery Booth', ...MARKET_STALL_CENTERS[1] },
  { id: 'stall-wine', label: 'Wine Stall', ...MARKET_STALL_CENTERS[2] },
];

const STALL_REACH_METERS = 4;

function clampUnit(value: number): number {
  const margin = (1 - usable) / 2;
  // Keep the original exact endpoints for out-of-fixture debug callers.
  return Math.max(0.05, Math.min(1 - margin, value));
}

export function worldToNorm(x: number, y: number): { nx: number; ny: number } {
  return {
    nx: clampUnit(0.5 + ((x - centerX) / span) * usable),
    ny: clampUnit(0.5 - ((y - centerY) / span) * usable),
  };
}

type Rect = Readonly<{ minX: number; maxX: number; minY: number; maxY: number }>;
function mapArea(kind: MinimapArea['kind'], label: string, rect: Rect): MinimapArea {
  const topLeft = worldToNorm(rect.minX, rect.maxY);
  const bottomRight = worldToNorm(rect.maxX, rect.minY);
  return { kind, label, left: topLeft.nx, top: topLeft.ny,
    width: bottomRight.nx - topLeft.nx, height: bottomRight.ny - topLeft.ny };
}

const AREAS = [
  mapArea('land', 'Market land', nearLand),
  mapArea('land', 'Opposite block', farLand),
  mapArea('water', 'Canal', water),
  ...MARKET_SHALLOWS.map((rect, i) => mapArea('shallow', i ? 'Opposite shallows' : 'Market shallows', rect)),
  ...MARKET_CANAL_ACCESS_RECTS.map((rect, i) => mapArea('access', i ? 'Opposite canal access' : 'Market canal access', rect)),
  ...MARKET_QUAY_PAVING.map((rect, i) => mapArea('quay', i ? 'Opposite quay' : 'Market quay', rect)),
  ...MARKET_ROADS.map((rect, i) => mapArea('road', ['South tram street', 'Market quay street', 'Opposite quay street'][i], rect)),
  ...MARKET_BRIDGES.map((rect, i) => mapArea('bridge', i ? 'North crossing' : 'South crossing', rect)),
  ...MARKET_RAILS.map((rect, i) => mapArea('rail', 'Tram rail ' + (i + 1), rect)),
  ...MARKET_BUILDINGS.map((rect, i) => mapArea('building', ['South house A', 'South house B', 'Kiosk', 'Bretzel stall', 'Bakery booth', 'Wine stall', 'West arcade', 'North townhouse'][i], rect)),
  ...MARKET_QUAY_BUILDINGS.map((rect, i) => mapArea('building', 'Quay house ' + (i + 1), rect)),
  ...MARKET_SECONDARY_BUILDINGS.map((rect, i) => mapArea('building', i ? 'Secondary square house' : 'Market hall hook', rect)),
  ...MARKET_DOORS.map(door => mapArea('building', door.label + ' entry', door.bounds)),
  mapArea('stop', 'Tram platform', MARKET_TRAM_STOP),
  mapArea('building', 'Tram shelter', MARKET_TRAM_SHELTER),
];

export function buildCourtyardMinimapMarkers(
  targetX = 0,
  targetY = 0,
): MinimapSnapshot {
  const tx = Number.isFinite(targetX) ? targetX : 0;
  const ty = Number.isFinite(targetY) ? targetY : 0;
  const player = worldToNorm(tx, ty);
  const bretzel = STALLS[0];
  const dist = Math.hypot(tx - bretzel.x, ty - bretzel.y);
  return {
    areas: AREAS,
    nearWaterBank: Math.min(Math.abs(tx - water.minX), Math.abs(tx - water.maxX)) <= 2 && ty >= water.minY && ty <= water.maxY,
    markers: [
      ...STALLS.map((s) => ({ id: s.id, label: s.label, kind: 'stall' as const, ...worldToNorm(s.x, s.y) })),
      { id: 'player', label: 'You', kind: 'player', ...player },
    ],
    nearBretzelStall: dist <= STALL_REACH_METERS,
  };
}
