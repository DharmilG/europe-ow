import { MARKET_QUAY, MARKET_STALL_CENTERS } from '../../../../packages/worldgen/src/tile/tile.market.fixture.mjs';

export interface MinimapMarker {
  id: string;
  label: string;
  kind: 'stall' | 'player';
  nx: number;
  ny: number;
}

export interface MinimapArea {
  kind: 'water' | 'quay';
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
const WORLD_SPAN = farLand.maxX - nearLand.minX;
const WORLD_CENTER_X = (farLand.maxX + nearLand.minX) / 2;
const WORLD_CENTER_Y = (nearLand.minY + nearLand.maxY) / 2;

const STALLS: ReadonlyArray<{ id: string; label: string; x: number; y: number }> = [
  { id: 'stall-bretzel', label: 'Bretzel Stall', ...MARKET_STALL_CENTERS[0] },
  { id: 'stall-bakery', label: 'Bakery Booth', ...MARKET_STALL_CENTERS[1] },
  { id: 'stall-wine', label: 'Wine Stall', ...MARKET_STALL_CENTERS[2] },
];

const STALL_REACH_METERS = 4;

function clampUnit(value: number): number {
  return Math.max(0.05, Math.min(0.95, value));
}

function worldToNorm(x: number, y: number): { nx: number; ny: number } {
  return {
    nx: Number(clampUnit(0.5 + ((x - WORLD_CENTER_X) / WORLD_SPAN) * 0.9).toFixed(3)),
    ny: Number(clampUnit(0.5 - ((y - WORLD_CENTER_Y) / WORLD_SPAN) * 0.9).toFixed(3)),
  };
}

function mapArea(kind: MinimapArea['kind'], label: string, minX: number, maxX: number): MinimapArea {
  const topLeft = worldToNorm(minX, water.maxY);
  const bottomRight = worldToNorm(maxX, water.minY);
  return { kind, label, left: topLeft.nx, top: topLeft.ny,
    width: bottomRight.nx - topLeft.nx, height: bottomRight.ny - topLeft.ny };
}

const AREAS = [
  mapArea('quay', 'Market quay', water.minX - 4, water.minX),
  mapArea('water', 'Canal', water.minX, water.maxX),
  mapArea('quay', 'Opposite quay', water.maxX, water.maxX + 6),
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
    nearWaterBank: tx <= water.minX && water.minX - tx <= 2 && ty >= water.minY && ty <= water.maxY,
    markers: [
      ...STALLS.map((s) => ({ id: s.id, label: s.label, kind: 'stall' as const, ...worldToNorm(s.x, s.y) })),
      { id: 'player', label: 'You', kind: 'player', ...player },
    ],
    nearBretzelStall: dist <= STALL_REACH_METERS,
  };
}
