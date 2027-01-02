import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { guardedAtlasRect } from '../src/buildings/render.atlas-uv.mjs';
import assert from 'node:assert/strict';
import { buildMarketCourtyardManifest, buildMarketQuayManifest, MARKET_QUAY, MARKET_BUILDINGS, MARKET_BRIDGE, MARKET_ROADS, MARKET_RAILS, MARKET_QUAY_BUILDINGS, MARKET_ROOF_BAYS, MARKET_QUAY_ROOF_BAYS, MARKET_BRIDGES, MARKET_SECONDARY_ROOF_BAYS, MARKET_SECONDARY_BUILDINGS, buildMarketSecondaryManifest, MARKET_TRAM_STOP, MARKET_DOORS, MARKET_LAYER_EPSILON } from '../../worldgen/src/tile/tile.market.fixture.mjs';
import {
  buildBuildingMesh,
  buildPlayerMarkerVertices,
  withAlsatianCourtyardProps,
  withCobblestonePlaza,
  withPlazaGroundQuad,
  withPlayerMarker,
  withMarketQuay,
  withMarketStreets,
  withMarketDoors,
} from '../src/buildings/render.building-mesh.ts';

const manifest = () => ({
  magic: 'FRTL',
  version: 1,
  vertexLayout: { vertexCount: 4, pos: { format: 'i16x3', scale: 0.25, bias: [0, 0, 0] }, indexType: 'u16' },
  buildings: [
    {
      id: 'osm:1',
      vertices: [
        { pos: [0, 0, 0], color_ao: [216, 190, 160, 255] },
        { pos: [40, 0, 0], color_ao: [216, 190, 160, 255] },
        { pos: [40, 80, 128], color_ao: [110, 78, 66, 255] },
        { pos: [0, 80, 128], color_ao: [110, 78, 66, 255] },
      ],
      indices: [0, 1, 2, 0, 2, 3],
    },
    {
      id: 'osm:2',
      vertices: [
        { pos: [400, 400, 0], color_ao: [216, 190, 160, 255] },
        { pos: [440, 400, 32], color_ao: [216, 190, 160, 255] },
        { pos: [400, 440, 32], color_ao: [110, 78, 66, 255] },
      ],
      indices: [0, 1, 2],
    },
  ],
});

test('decodes i16 quantized positions to centered meter-space f32', () => {
  const mesh = buildBuildingMesh(manifest());
  assert.equal(mesh.vertexCount, 7);
  assert.equal(mesh.buildingCount, 2);
  assert.equal(mesh.indexCount, 9);
  assert.equal(mesh.vertexData.length, 7 * 7);
  // x range 0..440 * 0.25 = 0..110 -> centered half-extent 55
  assert.equal(mesh.halfExtentMeters[0], 55);
  // z range 0..128 * 0.25 = 0..32 -> half-extent 16
  assert.equal(mesh.halfExtentMeters[2], 16);
  // first vertex was min corner -> centered at -halfExtent
  assert.equal(mesh.vertexData[0], -55);
  // color decode: 216/255, 190/255, 160/255, ao 255/255
  const color = mesh.vertexData.slice(3, 7);
  assert.ok(Math.abs(color[0] - 216 / 255) < 1e-6);
  assert.ok(Math.abs(color[3] - 1) < 1e-6);
});

test('rebases per-building indices into one u16 index buffer', () => {
  const mesh = buildBuildingMesh(manifest());
  // building 2 base = 4; its indices [0,1,2] -> [4,5,6]
  assert.deepEqual([...mesh.indexData.slice(6)], [4, 5, 6]);
});

test('rejects malformed manifests loudly', () => {
  const badMagic = manifest();
  badMagic.magic = 'NOPE';
  assert.throws(() => buildBuildingMesh(badMagic), /bad magic/);

  const badFormat = manifest();
  badFormat.vertexLayout.pos.format = 'f32x3';
  assert.throws(() => buildBuildingMesh(badFormat), /pos format/);

  const badIndex = manifest();
  badIndex.buildings[0].indices = [0, 1, 99];
  assert.throws(() => buildBuildingMesh(badIndex), /out of range/);

  const badColor = manifest();
  delete badColor.buildings[0].vertices[0].color_ao;
  assert.throws(() => buildBuildingMesh(badColor), /color_ao/);
});

test('decodes u16 uv into a parallel normalized uv buffer; absent uv is zero', () => {
  const withUv = manifest();
  withUv.buildings[0].vertices[0].uv = [0, 65535];
  withUv.buildings[0].vertices[1].uv = [32768, 16384];
  const mesh = buildBuildingMesh(withUv);
  assert.equal(mesh.uvData.length, mesh.vertexCount * 2);
  assert.equal(mesh.uvData[0], 0);
  assert.equal(mesh.uvData[1], 1);
  assert.ok(Math.abs(mesh.uvData[2] - 32768 / 65535) < 1e-6);
  // Vertices without uv (building 2) decode to (0, 0).
  assert.equal(mesh.uvData[8], 0);
  assert.equal(mesh.uvData[9], 0);

  const badUv = manifest();
  badUv.buildings[0].vertices[0].uv = [0, 70000];
  assert.throws(() => buildBuildingMesh(badUv), /u16x2/);
});

const ATLAS_REMAP = {
  maxSize: 2048,
  regions: [
    { name: 'trim-brick', x: 0, y: 0, width: 64, height: 64 },
    { name: 'trim-timber', x: 128, y: 0, width: 64, height: 64 },
  ],
};

test('remaps uv into atlas regions by mat_flags material class', () => {
  const withFlags = manifest();
  const [[v0, v1, v2]] = [withFlags.buildings[0].vertices];
  // masonry(1) at uv (1,0) -> brick rect right edge
  v0.mat_flags = 0x39;
  v0.uv = [65535, 0];
  // roof(3) at uv (0,1) -> timber rect bottom-left
  v1.mat_flags = 0x3b;
  v1.uv = [0, 65535];
  // timber(2) at uv (0,0) -> timber rect origin
  v2.mat_flags = 0x32;
  v2.uv = [0, 0];

  const mesh = buildBuildingMesh(withFlags, ATLAS_REMAP);
  const brickW = 61.5 / 2048;
  const timberX = 130.5 / 2048;
  assert.ok(Math.abs(mesh.uvData[0] - brickW) < 1e-9, `brick u=${mesh.uvData[0]}`);
  assert.equal(mesh.uvData[1], 2.5 / 2048);
  assert.equal(mesh.uvData[2], timberX);
  assert.ok(Math.abs(mesh.uvData[3] - brickW) < 1e-9, `timber v=${mesh.uvData[3]}`);
  assert.equal(mesh.uvData[4], timberX);
  assert.equal(mesh.uvData[5], 2.5 / 2048);

  // Without an atlas spec, uv passes through normalized but unmapped.
  const plain = buildBuildingMesh(withFlags);
  assert.equal(plain.uvData[0], 1);

  const missingRegion = { maxSize: 2048, regions: [ATLAS_REMAP.regions[0]] };
  assert.throws(() => buildBuildingMesh(withFlags, missingRegion), /atlas region missing: trim-timber/);
});

test('withPlazaGroundQuad appends a centered ground quad without altering buildingCount', () => {
  const base = buildBuildingMesh(manifest());
  const withPlaza = withPlazaGroundQuad(base, 10);
  assert.equal(withPlaza.buildingCount, base.buildingCount);
  assert.equal(withPlaza.vertexCount, base.vertexCount + 4);
  assert.equal(withPlaza.indexCount, base.indexCount + 6);
  assert.equal(withPlaza.uvData.length, withPlaza.vertexCount * 2);
  assert.equal(withPlaza.halfExtentMeters[0], base.halfExtentMeters[0] + 10);
  assert.equal(withPlaza.halfExtentMeters[1], base.halfExtentMeters[1] + 10);
  assert.equal(withPlaza.halfExtentMeters[2], base.halfExtentMeters[2]);
  const quadRed = withPlaza.vertexData[base.vertexCount * 7 + 3];
  assert.ok(quadRed >= 0.35 && quadRed <= 0.6, `plaza tint should stay readable, got ${quadRed}`);

  const withAvatar = withPlayerMarker(withPlaza, 2, -3);
  assert.equal(withAvatar.buildingCount, base.buildingCount);
  assert.equal(withAvatar.vertexCount, withPlaza.vertexCount + 5);
  assert.equal(withAvatar.indexCount, withPlaza.indexCount + 18);
  assert.equal(withAvatar.povIndexCount, withPlaza.indexCount);
  assert.deepEqual([...withAvatar.uvData.slice(-10)], Array(10).fill(-1));

  const movedVerts = buildPlayerMarkerVertices(5, -6, 0.05);
  assert.equal(movedVerts.length, 35);
  assert.equal(movedVerts[28], 5);
  assert.equal(movedVerts[29], -6);
});

test('withCobblestonePlaza and withAlsatianCourtyardProps add grid tiles, pitched roofs, and stall awnings', () => {
  const base = buildBuildingMesh(buildMarketCourtyardManifest());
  const plaza = withCobblestonePlaza(base, 12, 4);
  assert.equal(plaza.buildingCount, base.buildingCount);
  assert.equal(plaza.vertexCount, base.vertexCount + 16 * 4);
  assert.equal(plaza.indexCount, base.indexCount + 16 * 6);

  const props = withAlsatianCourtyardProps(plaza);
  assert.equal(props.buildingCount, base.buildingCount);
  assert.ok(props.vertexCount > plaza.vertexCount);
  assert.ok(props.indexCount > plaza.indexCount);
  assert.ok(props.vertexCount - plaza.vertexCount > 1000);
  assert.ok(props.indexData.every(index => index < props.vertexCount));
  assert.ok(props.uvData.includes(1154.5 / 2048));
  for (const offset of [768, 896, 1024]) {
    const u = (offset + 2.5) / 2048;
    assert.ok(props.uvData.includes(u), `missing sign region at ${offset}`);
  }
});

test('quay framing preserves the market vertices and leaves a recessed open canal', () => {
  const market = withAlsatianCourtyardProps(withCobblestonePlaza(buildBuildingMesh(buildMarketCourtyardManifest()), 6, 12));
  const quay = withMarketQuay(market);
  assert.equal(quay.buildingCount, 13);
  assert.deepEqual(quay.vertexData.slice(0, market.vertexData.length), market.vertexData);
  assert.equal(quay.halfExtentMeters[2], market.halfExtentMeters[2]);
  assert.ok(quay.halfExtentMeters[0] >= MARKET_QUAY.farLand.maxX);
  assert.ok(quay.indexData.every(i => i < quay.vertexCount));
  const adjacentCount = buildMarketQuayManifest().vertexLayout.vertexCount;
  for (let i = market.vertexCount; i < market.vertexCount + adjacentCount; i++) {
    assert.ok(quay.vertexData[i * 7] >= MARKET_QUAY.farLand.minX + 5.75);
  }
  const water = MARKET_QUAY.water;
  for (let i = market.vertexCount; i < quay.vertexCount; i++) {
    const x = quay.vertexData[i * 7];
    const y = quay.vertexData[i * 7 + 1];
    const z = quay.vertexData[i * 7 + 2];
    assert.ok(x <= water.minX || x >= water.maxX || z < -market.halfExtentMeters[2] ||
      MARKET_BRIDGES.some(b => y >= b.minY && y <= b.maxY), 'only bridge geometry may cross above the canal');
  }
  const avatar = withPlayerMarker(quay, -15, 2);
  assert.equal(avatar.povIndexCount, quay.indexCount);
});

test('street surfaces and twin rail heads match the exact shared metre rectangles', () => {
  const raw = buildBuildingMesh(buildMarketCourtyardManifest());
  const market = withAlsatianCourtyardProps(withCobblestonePlaza(raw, 6, 12));
  const quay = withMarketQuay(market);
  const street = withMarketStreets(quay);
  assert.deepEqual(street.vertexData.slice(0, quay.vertexData.length), quay.vertexData);
  assert.equal(street.buildingCount, 13);
  const rects = [];
  for (let i = quay.vertexCount * 7; i < street.vertexData.length; i += 28) {
    const xs = [0, 7, 14, 21].map(j => street.vertexData[i + j]);
    const ys = [1, 8, 15, 22].map(j => street.vertexData[i + j]);
    rects.push({minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys)});
  }
  const same = (a, b) => Object.keys(a).every(k => Math.abs(a[k] - b[k]) < 0.00001);
  for (const rect of [...MARKET_ROADS, ...MARKET_RAILS]) assert.ok(rects.some(r => same(r, rect)));
  assert.ok(street.indexData.every(i => i < street.vertexCount));
  const adjacent = buildMarketQuayManifest();
  let offset = market.vertexCount * 7;
  for (const [index, building] of adjacent.buildings.entries()) {
    const points = building.vertices.map((_, i) => [quay.vertexData[offset + i * 7], quay.vertexData[offset + i * 7 + 1]]);
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    assert.ok(same({ minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }, MARKET_QUAY_BUILDINGS[index]));
    offset += building.vertices.length * 7;
  }
});

test('actual mesh includes each shared roof ridge, recessed floor and bridge without index overflow', () => {
  const raw = buildBuildingMesh(buildMarketCourtyardManifest());
  const market = withAlsatianCourtyardProps(withCobblestonePlaza(raw, 6, 12));
  const quay = withMarketQuay(market);
  const ground = -raw.halfExtentMeters[2];
  for (const bay of [...MARKET_ROOF_BAYS, ...MARKET_QUAY_ROOF_BAYS, ...MARKET_SECONDARY_ROOF_BAYS].flat()) {
    const swap = bay.ridgeAxis === 'x';
    const cross = swap ? bay.minY + (bay.maxY - bay.minY) * bay.ridgeFraction : bay.minX + (bay.maxX - bay.minX) * bay.ridgeFraction;
    const point = swap ? [bay.minX, cross, ground + bay.baseHeight + bay.rise] : [cross, bay.minY, ground + bay.baseHeight + bay.rise];
    let found = false;
    for (let i = 0; i < quay.vertexData.length; i += 7) {
      if (point.every((v, axis) => Math.abs(v - quay.vertexData[i + axis]) < 0.00002)) { found = true; break; }
    }
    assert.ok(found, 'shared roof ridge must be in mesh');
  }
  assert.ok(quay.indexData.every(i => i < quay.vertexCount));
  assert.ok(quay.indexCount / 3 <= 60000, 'tile LOD0 budget');
  let recessed = false, dryBridge = false;
  for (let i = market.vertexData.length; i < quay.vertexData.length; i += 7) {
    const [x,y,z] = quay.vertexData.slice(i,i+3);
    if (x > MARKET_QUAY.water.minX && x < MARKET_QUAY.water.maxX) {
      if (z < ground - 2.9) recessed = true;
      if (y >= MARKET_BRIDGE.minY && y <= MARKET_BRIDGE.maxY && Math.abs(z-ground)<1e-6) dryBridge = true;
    }
  }
  assert.ok(recessed && dryBridge);
});

test('guarded bounds keep all textured courtyard and quay vertices inside registered interior texels', async () => {
  const atlas = JSON.parse(await readFile(new URL('../../../assets/textures/retro-base.atlas.json', import.meta.url), 'utf8'));
  const registered = atlas.regions.map(r => guardedAtlasRect(r, atlas.maxSize));
  const raw = buildBuildingMesh(buildMarketCourtyardManifest(), atlas);
  const mesh = withMarketStreets(withMarketQuay(withAlsatianCourtyardProps(withCobblestonePlaza(raw, 6, 12)), atlas));
  for (let i = 0; i < mesh.uvData.length; i += 2) {
    const u = mesh.uvData[i], v = mesh.uvData[i + 1];
    if (u < 0 && v < 0) continue;
    assert.ok(registered.some(r => u >= r.nx - 1e-7 && u <= r.nx+r.nw+1e-7 && v >= r.ny-1e-7 && v <= r.ny+r.nh+1e-7), 'UV must stay in a guarded region');
  }
  assert.ok(mesh.vertexCount < 65536);
  assert.ok(mesh.indexCount / 3 <= 60000);
});

test('projecting roof returns seat to the wall and sleeper strips reach road grade', () => {
  const raw = buildBuildingMesh(buildMarketCourtyardManifest());
  const market = withAlsatianCourtyardProps(withCobblestonePlaza(raw, 6, 12));
  const ground = -raw.halfExtentMeters[2];
  const bay = MARKET_ROOF_BAYS[0][0];
  const wall = MARKET_BUILDINGS[0];
  const contains = (mesh, point) => {
    for (let i = 0; i < mesh.vertexData.length; i += 7) if (point.every((v, axis) => Math.abs(v - mesh.vertexData[i+axis]) < 1e-5)) return true;
    return false;
  };
  const underside = ground + bay.baseHeight - 0.10;
  assert.ok(contains(market, [bay.minX, bay.minY, underside]));
  // The returned soffit reaches the decoded wall plane at the same grade.
  assert.ok(contains(market, [wall.minX, bay.minY, underside]) || contains(market, [bay.minX, wall.minY, underside]));
  const mesh = withMarketStreets(withMarketQuay(market));
  const x = MARKET_ROADS[0].minX + 0.4, y = MARKET_RAILS[0].minY - 0.22;
  assert.ok(contains(mesh, [x, y, ground + 0.025]));
  assert.ok(contains(mesh, [x, y, ground + 0.035]));
});

test('secondary block vertices, north bridge and tram platform are seated in shared coordinates', () => {
  const market = withAlsatianCourtyardProps(withCobblestonePlaza(buildBuildingMesh(buildMarketCourtyardManifest()), 6, 12));
  const world = withMarketQuay(market);
  const quay = buildMarketQuayManifest();
  let offset = (market.vertexCount + quay.vertexLayout.vertexCount) * 7;
  for (const [i, building] of buildMarketSecondaryManifest().buildings.entries()) {
    const xs = [], ys = [];
    for (const _ of building.vertices) { xs.push(world.vertexData[offset]); ys.push(world.vertexData[offset+1]); offset += 7; }
    const b = MARKET_SECONDARY_BUILDINGS[i];
    assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], [b.minX,b.maxX,b.minY,b.maxY]);
  }
  const ground = -world.halfExtentMeters[2];
  const bridge = MARKET_BRIDGES[1];
  let dryBridge = false, platform = false;
  for (let i = market.vertexCount * 7; i < world.vertexData.length; i += 7) {
    const [x,y,z] = world.vertexData.slice(i,i+3);
    if (x > bridge.minX && x < bridge.maxX && y >= bridge.minY && y <= bridge.maxY && Math.abs(z-ground)<1e-6) dryBridge = true;
    if (x === MARKET_TRAM_STOP.minX && y === MARKET_TRAM_STOP.minY && Math.abs(z-(ground+0.06))<1e-5) platform = true;
  }
  assert.ok(dryBridge && platform);
});

 test('vestibule jambs, lintels and caps overlap structurally with distinct exposed planes', () => {
  const raw = buildBuildingMesh(buildMarketCourtyardManifest());
  const base = withMarketStreets(withMarketQuay(withAlsatianCourtyardProps(withCobblestonePlaza(raw,6,12))));
  const mesh = withMarketDoors(base);
  const ground = -raw.halfExtentMeters[2], epsilon = MARKET_LAYER_EPSILON;
  const points = [];
  for(let i=base.vertexCount*7;i<mesh.vertexData.length;i+=7) points.push(mesh.vertexData.slice(i,i+3));
  const has = (x,y,z) => points.some(p=>Math.abs(p[0]-x)<1e-5&&Math.abs(p[1]-y)<1e-5&&Math.abs(p[2]-z)<1e-5);
  for (const door of MARKET_DOORS) {
    for (const jamb of door.sideWalls) {
      assert.ok(has(jamb.minX,jamb.minY,ground-epsilon));
      assert.ok(has(jamb.minX,jamb.minY,ground+door.height+epsilon));
    }
    assert.ok(has(door.lintel.minX,door.lintel.minY,ground+door.height-epsilon));
    assert.ok(has(door.cap.minX,door.cap.minY,ground+door.roofHeight-epsilon));
    assert.ok(has(door.closed.minX,door.closed.minY,ground-epsilon));
  }
  assert.equal(mesh.doorRanges.length,2);
  assert.ok(mesh.indexCount/3<=60000);
});

test('adjacent plaza cells share identical edge coordinates and tint', () => {
  const raw = buildBuildingMesh(buildMarketCourtyardManifest());
  const plaza = withCobblestonePlaza(raw,6,12);
  const cell = n => Array.from({length:4},(_,i)=>[...plaza.vertexData.slice((raw.vertexCount+n*4+i)*7,(raw.vertexCount+n*4+i+1)*7)]);
  for(let x=0;x<12;x++) for(let y=0;y<12;y++) {
    const c=cell(x*12+y);
    if(y<11){const next=cell(x*12+y+1);assert.deepEqual(c[2],next[1]);assert.deepEqual(c[3],next[0]);}
    if(x<11){const next=cell((x+1)*12+y);assert.deepEqual(c[1],next[0]);assert.deepEqual(c[2],next[3]);}
  }
});

 test('near-bank stone cells use the same five-metre row anchors as plaza', () => {
  const raw=buildBuildingMesh(buildMarketCourtyardManifest());
  const plaza=withAlsatianCourtyardProps(withCobblestonePlaza(raw,6,12));
  const quay=withMarketQuay(plaza);
  const edge=new Set();
  for(let i=plaza.vertexData.length;i<quay.vertexData.length;i+=7)if(Math.abs(quay.vertexData[i]-36)<1e-6&&Math.abs(quay.vertexData[i+2]+raw.halfExtentMeters[2])<1e-6)edge.add(quay.vertexData[i+1]);
  for(let y=-30;y<=30;y+=5)assert.ok(edge.has(y));
});
