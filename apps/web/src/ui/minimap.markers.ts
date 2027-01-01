import { MARKET_STALL_CENTERS } from '../../../../packages/worldgen/src/tile/tile.market.fixture.mjs';

export interface MinimapMarker {
  id: string;
  label: string;
  kind: 'stall' | 'player';
  nx: number;
  ny: number;
}

export interface MinimapSnapshot {
  markers: MinimapMarker[];
  nearBretzelStall: boolean;
}

const WORLD_HALF_X = 30;
const WORLD_HALF_Y = 24;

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
    nx: Number(clampUnit(0.5 + (x / (WORLD_HALF_X * 2)) * 0.9).toFixed(3)),
    ny: Number(clampUnit(0.5 - (y / (WORLD_HALF_Y * 2)) * 0.9).toFixed(3)),
  };
}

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
    markers: [
      ...STALLS.map((s) => ({ id: s.id, label: s.label, kind: 'stall' as const, ...worldToNorm(s.x, s.y) })),
      { id: 'player', label: 'You', kind: 'player', ...player },
    ],
    nearBretzelStall: dist <= STALL_REACH_METERS,
  };
}
