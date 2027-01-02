import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCourtyardMinimapMarkers, worldToNorm } from '../src/ui/minimap.markers.ts';

import { MARKET_QUAY, MARKET_STALL_CENTERS, MARKET_MAP_TRANSFORM, MARKET_WORLD_BOUNDS, MARKET_BUILDINGS, MARKET_QUAY_BUILDINGS, MARKET_ROADS, MARKET_RAILS, MARKET_BRIDGE, MARKET_SHALLOWS, MARKET_QUAY_PAVING, MARKET_CANAL_ACCESS_RECTS, MARKET_BRIDGES, MARKET_SECONDARY_BUILDINGS, MARKET_TRAM_STOP, MARKET_TRAM_SHELTER, MARKET_DOORS } from '../../../packages/worldgen/src/tile/tile.market.fixture.mjs';

test('buildCourtyardMinimapMarkers maps world coords accurately and tracks bretzel proximity', () => {
  const atBretzel = buildCourtyardMinimapMarkers(MARKET_STALL_CENTERS[0].x, MARKET_STALL_CENTERS[0].y);
  assert.equal(atBretzel.markers.length, 4);
  assert.equal(atBretzel.nearBretzelStall, true);
  const bretzel = atBretzel.markers.find((m) => m.id === 'stall-bretzel');
  const player = atBretzel.markers.find((m) => m.id === 'player');
  assert.equal(player.nx, bretzel.nx);
  assert.equal(player.ny, bretzel.ny);

  const far = buildCourtyardMinimapMarkers(-200, 200);
  const farPlayer = far.markers.find((m) => m.id === 'player');
  assert.equal(farPlayer.nx, 0.05);
  assert.equal(farPlayer.ny, 0.05);
  assert.equal(far.nearBretzelStall, false);
});

test('minimap projects the canal and quay areas in the same metre frame as the player', () => {
  const { water } = MARKET_QUAY;
  const atBank = buildCourtyardMinimapMarkers(water.minX, 0);
  const canal = atBank.areas.find(area => area.kind === 'water');
  const player = atBank.markers.find(marker => marker.kind === 'player');
  assert.equal(atBank.nearWaterBank, true);
  assert.equal(player.nx, canal.left);
  assert.ok(player.ny > canal.top && player.ny < canal.top + canal.height);
  assert.equal(atBank.areas.filter(area => area.kind === 'quay').length, 2);
  assert.ok(Math.abs(canal.width / canal.height - 14 / 60) < 0.005);
  assert.equal(buildCourtyardMinimapMarkers(-15, 2).nearWaterBank, false);
  assert.equal(buildCourtyardMinimapMarkers(water.maxX + 1, 0).nearWaterBank, true);
});

test('all 33 scene areas and four markers use the exact shared world projection', () => {
  const snapshot = buildCourtyardMinimapMarkers(42.65, -13);
  const expected = {
    land: [MARKET_QUAY.nearLand, MARKET_QUAY.farLand],
    water: [MARKET_QUAY.water],
    shallow: MARKET_SHALLOWS,
    access: MARKET_CANAL_ACCESS_RECTS,
    quay: MARKET_QUAY_PAVING,
    road: MARKET_ROADS,
    bridge: MARKET_BRIDGES,
    rail: MARKET_RAILS,
    building: [...MARKET_BUILDINGS, ...MARKET_QUAY_BUILDINGS, ...MARKET_SECONDARY_BUILDINGS, ...MARKET_DOORS.map(door => door.bounds), MARKET_TRAM_SHELTER],
    stop: [MARKET_TRAM_STOP],
  };
  assert.equal(snapshot.areas.length, 33);
  const {centerX, centerY, span, usable} = MARKET_MAP_TRANSFORM;
  for (const [kind, rects] of Object.entries(expected)) {
    const areas = snapshot.areas.filter(a => a.kind === kind);
    assert.equal(areas.length, rects.length);
    for (const [i, rect] of rects.entries()) {
      const area = areas[i];
      assert.ok(Math.abs(area.left - (0.5 + (rect.minX - centerX) * usable / span)) < 1e-12);
      assert.ok(Math.abs(area.top - (0.5 - (rect.maxY - centerY) * usable / span)) < 1e-12);
      assert.ok(Math.abs(area.width - (rect.maxX - rect.minX) * usable / span) < 1e-12);
      assert.ok(Math.abs(area.height - (rect.maxY - rect.minY) * usable / span) < 1e-12);
    }
  }
  const player = snapshot.markers.find(m => m.kind === 'player');
  assert.deepEqual({ nx: player.nx, ny: player.ny }, worldToNorm(42.65, -13));
  assert.equal(snapshot.markers.length, 4);
  assert.ok(Math.abs(worldToNorm(MARKET_WORLD_BOUNDS.minX, 0).nx - 0.05) < 1e-12);
  assert.ok(Math.abs(worldToNorm(MARKET_WORLD_BOUNDS.maxX, 0).nx - 0.95) < 1e-12);
});

test('Broglie minimap preserves rotated ENU corners, trade positions and heading',async()=>{const {buildBroglieMinimapMarkers,broglieWorldToNorm}=await import('../src/ui/minimap.markers.ts');const {BROGLIE_SPAWN,BROGLIE_TRADES,BROGLIE_BUILDINGS,broglieCorners}=await import('../../../packages/worldgen/src/tile/tile.broglie.fixture.mjs');const map=buildBroglieMinimapMarkers(BROGLIE_SPAWN.x,BROGLIE_SPAWN.y,BROGLIE_SPAWN.azimuthDeg);assert.equal(map.areas.length,73);assert.equal(map.markers.length,4);assert.equal(map.markers.at(-1).heading,57);for(const [i,t] of BROGLIE_TRADES.entries()){assert.deepEqual({nx:map.markers[i].nx,ny:map.markers[i].ny},broglieWorldToNorm(t.x,t.y));}const opera=map.areas.find(a=>a.label===BROGLIE_BUILDINGS[0].label);assert.match(opera.clipPath,/polygon/);const points=broglieCorners(BROGLIE_BUILDINGS[0]).map(p=>broglieWorldToNorm(p.x,p.y));assert.equal(opera.left,Math.min(...points.map(p=>p.nx)));assert.equal(opera.top,Math.min(...points.map(p=>p.ny)));});
