import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRuntimeStatusRows } from '../src/ui/status.panel.ts';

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
  assert.equal(rows.length, 9);
  assert.equal(rows.filter((r) => r.state === 'running').length, 4);
  assert.equal(rows.find((r) => r.label === 'audio').state, 'pending');
  // Atlas stays pending even in a fully-ready runtime (no sampling yet).
  const atlasRow = rows.find((r) => r.label === 'atlas textures');
  assert.equal(atlasRow.state, 'pending');
  assert.match(atlasRow.detail, /metadata unavailable/);
});

test('atlas row summarizes loaded metadata while staying pending', () => {
  const rows = buildRuntimeStatusRows({
    ...base,
    atlas: { atlasId: 'retro-base', regionCount: 2, maxSize: 2048, status: 'placeholder' },
  });
  const atlasRow = rows.find((r) => r.label === 'atlas textures');
  assert.equal(atlasRow.state, 'pending');
  assert.match(atlasRow.detail, /retro-base/);
  assert.match(atlasRow.detail, /2 regions/);
  assert.match(atlasRow.detail, /bind pending/);
});

test('atlas row distinguishes bound image, placeholder fallback, and unbound metadata', () => {
  const atlas = { atlasId: 'retro-base', regionCount: 2, maxSize: 2048, status: 'placeholder' };

  const bound = buildRuntimeStatusRows({ ...base, atlas: { ...atlas, mode: 'image' } })
    .find((r) => r.label === 'atlas textures');
  assert.equal(bound.state, 'running');
  assert.match(bound.detail, /bound \(sampling active\)/);

  const fallback = buildRuntimeStatusRows({ ...base, atlas: { ...atlas, mode: 'placeholder-fallback' } })
    .find((r) => r.label === 'atlas textures');
  assert.equal(fallback.state, 'pending');
  assert.match(fallback.detail, /placeholder fallback bound/);
  assert.match(fallback.detail, /sampling pending/);
});

test('water mode is reported inside the existing building row without inflating status counts', () => {
  const scene = { drew: true, buildingCount: 11, vertexCount: 10000, zstdDecoded: true, waterMode: 'textured' };
  const atlas = { atlasId: 'retro-base', regionCount: 11, maxSize: 2048, status: 'placeholder', mode: 'image' };
  const ready = buildRuntimeStatusRows({ ...base, probe: { state: 'ready' }, pack: { packId: 'strasbourg-fix', chunkCount: 2, byteLength: 1228 }, scene, atlas, zstdDecoderAvailable: true });
  assert.equal(ready.filter(r => r.state === 'running').length, 5);
  assert.equal(ready.filter(r => r.state === 'pending').length, 4);
  assert.match(ready.find(r => r.label === 'building pass').detail, /water textured/);
  const fallback = buildRuntimeStatusRows({ ...base, probe: { state: 'no-adapter' }, pack: { packId: 'strasbourg-fix', chunkCount: 2, byteLength: 1228 }, scene: { ...scene, drew: false, waterMode: 'skipped' }, atlas: { ...atlas, mode: null }, zstdDecoderAvailable: true });
  assert.equal(fallback.filter(r => r.state === 'running').length, 3);
  assert.equal(fallback.filter(r => r.state === 'pending').length, 6);
  assert.match(fallback.find(r => r.label === 'building pass').detail, /water skipped/);
});

test('Place Broglie diagnostics retain nine status rows and identify the modeled scene',()=>{const rows=buildRuntimeStatusRows({probe:{state:'ready'},pack:{packId:'strasbourg-fix',chunkCount:2,byteLength:1228},scene:{drew:true,sceneName:'Place Broglie',buildingCount:63,vertexCount:65140,zstdDecoded:true},zstdDecoderAvailable:true,portal:null,atlas:{atlasId:'retro-base',regionCount:23,maxSize:2048,status:'placeholder',mode:'image'}});assert.equal(rows.filter(r=>r.state==='running').length,5);assert.equal(rows.length,9);assert.match(rows.find(r=>r.label==='building pass').detail,/Place Broglie/);});
