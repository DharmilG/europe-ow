import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRuntimeStatusRows } from './status.panel.ts';

const base = {
  probe: null,
  pack: null,
  scene: null,
  zstdDecoderAvailable: false,
  portal: null,
};

test('portal row summarizes loaded fixture counts while staying pending', () => {
  const rows = buildRuntimeStatusRows({
    ...base,
    portal: {
      interiorId: 'strasbourg:market-hall',
      sectorCount: 2,
      portalCount: 1,
      audioZoneCount: 1,
      graphConnected: true,
    },
  });
  const portal = rows.find((r) => r.label === 'portal runtime');
  assert.equal(portal.state, 'pending');
  assert.match(portal.detail, /strasbourg:market-hall/);
  assert.match(portal.detail, /2 sectors/);
  assert.match(portal.detail, /1 portal\(s\)/);
  assert.match(portal.detail, /traversal pending/);
});

test('portal row degrades when the fixture is unavailable', () => {
  const rows = buildRuntimeStatusRows(base);
  const portal = rows.find((r) => r.label === 'portal runtime');
  assert.equal(portal.state, 'pending');
  assert.match(portal.detail, /unavailable/);
});

test('ready runtime keeps portal/audio pending while GPU surfaces run', () => {
  const rows = buildRuntimeStatusRows({
    probe: { state: 'ready', adapterInfo: { vendor: 'test-vendor' } },
    pack: { packId: 'strasbourg-fix', chunkCount: 2, byteLength: 1228 },
    scene: { drew: true, buildingCount: 3, vertexCount: 28, zstdDecoded: true },
    zstdDecoderAvailable: true,
    portal: {
      interiorId: 'strasbourg:market-hall',
      sectorCount: 2,
      portalCount: 1,
      audioZoneCount: 1,
      graphConnected: true,
    },
  });
  assert.equal(rows.length, 8);
  assert.equal(rows.filter((r) => r.state === 'running').length, 4);
  assert.equal(rows.find((r) => r.label === 'audio').state, 'pending');
});
