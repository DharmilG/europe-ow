import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flatBuildingMesh, flatAvatarUpdate } from '../src/buildings/render.flat-mesh.ts';
import { buildBuildingMesh, withPlayerMarker, buildPlayerMarkerVertices, withMarketDoors } from '../src/buildings/render.building-mesh.ts';
import { buildMarketCourtyardManifest } from '../../worldgen/src/tile/tile.market.fixture.mjs';

test('coplanar triangles get identical world normals while shared corners split', () => {
  const positions = [[0,0,0],[1,0,0],[1,0,1],[0,0,1],[1,1,1]];
  const mesh = { vertexData: new Float32Array(positions.flatMap(p => [...p,1,1,1,1])),
    uvData: new Float32Array(10), indexData: new Uint16Array([0,1,2,0,2,3,1,4,2]) };
  const flat = flatBuildingMesh(mesh);
  const normal = i => [...flat.normals.slice(flat.indices[i]*3, flat.indices[i]*3+3)];
  assert.deepEqual(normal(0), normal(3));
  assert.notDeepEqual(normal(0), normal(6));
  assert.notEqual(flat.indices[1], flat.indices[6]);
  assert.equal(flat.indices.length, mesh.indexData.length);
});

test('flat splits retain avatar source identities for in-place updates', () => {
  const base = buildBuildingMesh(buildMarketCourtyardManifest());
  const mesh = withPlayerMarker(base, 0, 0);
  const flat = flatBuildingMesh(mesh);
  const marker = buildPlayerMarkerVertices(2, -3, 0);
  const update = flatAvatarUpdate(flat.sourceIndices, base.vertexCount, marker);
  assert.ok(update.vertices.length > marker.length);
  assert.equal(update.offset % 28, 0);
  for (let i = update.offset / 28; i < flat.sourceIndices.length; i++) {
    const source = flat.sourceIndices[i] - base.vertexCount;
    assert.deepEqual([...update.vertices.slice((i-update.offset/28)*7,(i-update.offset/28+1)*7)], [...marker.slice(source*7,source*7+7)]);
  }
});

 test('door alternatives have distinct index ranges retained before the avatar', () => {
  const base = buildBuildingMesh(buildMarketCourtyardManifest());
  const doors = withMarketDoors(base);
  assert.equal(doors.doorRanges.length, 2);
  assert.equal(doors.doorRanges[0].closedStart, doors.staticIndexCount);
  for (const range of doors.doorRanges) assert.equal(range.openStart - range.closedStart, range.count);
  const avatar = withPlayerMarker(doors, 0, 0);
  assert.deepEqual(avatar.doorRanges, doors.doorRanges);
  assert.equal(flatBuildingMesh(avatar).indices.length, avatar.indexCount);
});

 test('flat triangles never interpolate UVs across material cells', () => {
  const mesh = buildBuildingMesh(buildMarketCourtyardManifest(), {maxSize:2048,regions:[{name:'trim-brick',x:0,y:0,width:64,height:64},{name:'trim-timber',x:128,y:0,width:64,height:64}]});
  const flat = flatBuildingMesh(mesh, 2048);
  let mixedConverted = 0;
  for (let i=0;i<flat.indices.length;i+=3) {
    const uv = [...flat.indices.slice(i,i+3)].map(index => flat.uvs[index*2]);
    if (uv.every(u=>u===-1)) mixedConverted++;
    else assert.equal(new Set(uv.map(u=>Math.floor(u*2048/64))).size,1);
  }
  assert.ok(mixedConverted>0);
});
