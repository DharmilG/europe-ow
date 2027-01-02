import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { MARKET_DOORS } from '../../../packages/worldgen/src/tile/tile.market.fixture.mjs';
import { sweepPlayerSlide, DEFAULT_PLAYER_RADIUS, BUILDING_CAMERA_PADDING, CANAL_COLLIDERS } from '../src/shell/player.entity.ts';
import { POV_NEAR_METERS, POV_MAX_HORIZONTAL_FOV_DEG, POV_MAX_SWAY_METERS, POV_NEAR_CLEARANCE_METERS } from '../../../packages/renderer-webgpu/src/camera/render.clearance.mjs';
import { povEyePosition } from '../../../packages/renderer-webgpu/src/camera/render.camera.ts';
import { buildPreviewSaveDelta, validateSaveDeltaShape } from '../src/ui/snapshot.preview.ts';
const bundle = await build({ entryPoints: ['apps/web/src/shell/door.session.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
const { createDoorSession } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));

test('closed doors block approach, open doors clear the recess and unsafe closing is rejected', () => {
  const session = createDoorSession();
  const door = MARKET_DOORS[0];
  const start = door.x + 1.5;
  const move = () => sweepPlayerSlide(start, door.y, -3, 0, DEFAULT_PLAYER_RADIUS, session.colliders());
  assert.ok(move().x > door.x);
  assert.equal(session.toggle(0, 0), false);
  assert.equal(session.toggle(start, door.y), true);
  assert.ok(move().x < door.x);
  assert.equal(session.toggle(door.x - 1, door.y), false);
  assert.equal(session.snapshot()[MARKET_DOORS[1].id], 'closed');
  const snapshot = buildPreviewSaveDelta({ packId: 'strasbourg-fix', doorStates: session.snapshot() });
  assert.equal(validateSaveDeltaShape(snapshot).valid, true);
  assert.equal(snapshot.doorStates[door.id], 'open');
  assert.equal(validateSaveDeltaShape({...snapshot, doorStates: {'bad door': 'ajar'}}).valid, false);
  assert.equal(session.toggle(start, door.y), true);
  assert.equal(session.revision, 2);
  assert.equal(snapshot.doorStates[door.id], 'open');
});

 test('both doors maintain near-plane clearance through corner slides and occupied toggles', () => {
  const session=createDoorSession();
  for(const door of MARKET_DOORS){
    const xAxis=door.axis==='x', sx=door.x+(xAxis?1.6:0), sy=door.y+(xAxis?0:1.6);
    const motion=(dx,dy)=>sweepPlayerSlide(sx,sy,dx,dy,DEFAULT_PLAYER_RADIUS,[...CANAL_COLLIDERS,...session.colliders()]);
    const closed=motion(xAxis?-4:0,xAxis?0:-4);
    const plane=xAxis?door.closed.maxX:door.closed.maxY;
    assert.ok((xAxis?closed.x:closed.y)>=plane+BUILDING_CAMERA_PADDING+DEFAULT_PLAYER_RADIUS-1e-6);
    assert.equal(session.toggle(sx,sy),true);
    const entered=motion(xAxis?-3:0,xAxis?0:-3);
    assert.ok((xAxis?entered.x:entered.y)<(xAxis?door.x:door.y));
    assert.equal(session.toggle(entered.x,entered.y),false);
    const slide=motion(xAxis?-3:0.9,xAxis?0.9:-3);
    for(const box of session.colliders()) assert.ok(slide.x<=box.minX-DEFAULT_PLAYER_RADIUS+1e-6||slide.x>=box.maxX+DEFAULT_PLAYER_RADIUS-1e-6||slide.y<=box.minY-DEFAULT_PLAYER_RADIUS+1e-6||slide.y>=box.maxY+DEFAULT_PLAYER_RADIUS-1e-6);
    assert.equal(session.toggle(sx,sy),true);
  }
  assert.equal(session.revision,4);
  assert.equal(session.toggle(MARKET_DOORS[0].x,MARKET_DOORS[0].y,NaN),false);
});

 test('maximum sprint near-plane corners and sway remain outside a closed door during strafe', () => {
  const door=MARKET_DOORS[0], session=createDoorSession();
  const stopped=sweepPlayerSlide(door.x+2,door.y,-8,0.15,DEFAULT_PLAYER_RADIUS,session.colliders());
  const h=POV_NEAR_METERS*Math.tan(POV_MAX_HORIZONTAL_FOV_DEG*Math.PI/360);
  const v=POV_NEAR_METERS*Math.tan(72*Math.PI/360);
  assert.ok(Math.hypot(POV_NEAR_METERS,h,v)+POV_MAX_SWAY_METERS<POV_NEAR_CLEARANCE_METERS);
  for(let az=0;az<360;az+=15) for(const sway of [-POV_MAX_SWAY_METERS,POV_MAX_SWAY_METERS]) {
    const eye=povEyePosition([36,30,8],{targetX:stopped.x,targetY:stopped.y,azimuthDeg:az,swayOffset:sway,sprintFovDeg:7});
    assert.ok(eye[0]-Math.hypot(POV_NEAR_METERS,h,v)>door.closed.maxX);
  }
});

test('real Broglie doors use rotated proximity and raw collision leaf updates',async()=>{const {BROGLIE_DOORS,broglieToWorld}=await import('../../../packages/worldgen/src/tile/tile.broglie.fixture.mjs');const session=createDoorSession(true);for(const d of BROGLIE_DOORS){const sign=d.id==='hotel-ville-door'?1:-1;const p=broglieToWorld(d.x,d.y+sign*1.8),inside=broglieToWorld(d.x,d.y-sign*.8);assert.equal(session.nearest(p.x,p.y).id,d.id);assert.ok(session.toggle(p.x,p.y));assert.ok(session.rawColliders().includes(d.open)||session.rawColliders().some(r=>JSON.stringify(r)===JSON.stringify(d.open)));assert.equal(session.toggle(inside.x,inside.y),false);assert.ok(session.toggle(p.x,p.y));}assert.equal(session.revision,4);const snap=buildPreviewSaveDelta({packId:'strasbourg-fix',doorStates:session.snapshot()});assert.ok(validateSaveDeltaShape(snap).valid);});
