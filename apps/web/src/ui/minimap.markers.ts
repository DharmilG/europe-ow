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

const STALLS: ReadonlyArray<{ id: string; label: string; nx: number; ny: number }> = [
  { id: 'stall-bretzel', label: 'Bretzel Stall', nx: 0.54, ny: 0.52 },
  { id: 'stall-bakery', label: 'Bakery Booth', nx: 0.36, ny: 0.44 },
  { id: 'stall-wine', label: 'Wine Stall', nx: 0.68, ny: 0.34 },
];

const PAN_RANGE_METERS = 40;
const STALL_REACH_NORM = 0.28;

function clampUnit(value: number): number {
  return Math.max(0.06, Math.min(0.94, value));
}

export function buildCourtyardMinimapMarkers(
  targetX = 0,
  targetY = 0,
): MinimapSnapshot {
  const tx = Number.isFinite(targetX) ? targetX : 0;
  const ty = Number.isFinite(targetY) ? targetY : 0;
  const px = clampUnit(0.5 + (tx / PAN_RANGE_METERS) * 0.44);
  const py = clampUnit(0.5 - (ty / PAN_RANGE_METERS) * 0.44);
  const bretzel = STALLS[0];
  const dist = Math.hypot(px - bretzel.nx, py - bretzel.ny);
  return {
    markers: [
      ...STALLS.map((s) => ({ ...s, kind: 'stall' as const })),
      { id: 'player', label: 'You', kind: 'player', nx: Number(px.toFixed(3)), ny: Number(py.toFixed(3)) },
    ],
    nearBretzelStall: dist <= STALL_REACH_NORM,
  };
}
