import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearPlayerInput,
  computeGait,
  computePlayerCameraGait,
  advanceVerticalMotion, playerMotionActive,
  canalGround,
  CANAL_COLLIDERS,
  CANAL_WALKABLE_BOUNDS,
  BUILDING_CAMERA_PADDING, CANAL_BUILDING_COLLIDERS, sweepPlayerSlide, cameraObstacleBounds,
  COURTYARD_COLLIDERS,
  COURTYARD_WALKABLE_BOUNDS,
  COURTYARD_SPAWN,
  createPlayerState,
  findCourtyardSpawn,
  minClearanceMeters,
  resolveCircleAabb,
  stepPlayer,
} from '../src/shell/player.entity.ts';

test('stepPlayer resolves circle-vs-AABB collision, clamps bounds, and triggers footsteps', () => {
  const stall = { minX: 4, minY: -2, maxX: 10, maxY: 2 };
  const start = createPlayerState(2, 0, 1);

  const hit = stepPlayer(start, { dx: 3, dy: 0, colliders: [stall], bounds: 20 });
  assert.equal(hit.collided, true);
  assert.equal(hit.moved, true);
  assert.ok(hit.state.x <= 3.0001, `player pushed outside stall minX-radius, got ${hit.state.x}`);

  const clamped = stepPlayer(start, { dx: -99, dy: 99, bounds: 15 });
  assert.equal(clamped.state.x, -15);
  assert.equal(clamped.state.y, 15);
  assert.equal(clamped.stepTriggered, true);

  const inside = resolveCircleAabb(7, 0, 1, stall);
  assert.equal(inside.collided, true);
  assert.ok(inside.y === -3 || inside.y === 3 || inside.x === 3 || inside.x === 11);
});

test('spawn search rejects blocked preferred lane and impossible bounds', () => {
  const blocked = [...COURTYARD_COLLIDERS, { minX: -16, maxX: -14, minY: 1, maxY: 3 }];
  const spawn = findCourtyardSpawn(blocked);
  assert.ok(minClearanceMeters(spawn.x, spawn.y, blocked) >= 4);
  assert.throws(() => findCourtyardSpawn([], 3), /no spawn/);
});

test('COURTYARD_SPAWN sits in open plaza with >= 4 m clearance from every building', () => {
  const clearance = minClearanceMeters(COURTYARD_SPAWN.x, COURTYARD_SPAWN.y, COURTYARD_COLLIDERS);
  assert.ok(clearance >= 4, `expected >=4m clearance, got ${clearance.toFixed(1)}m`);
});

test('gait has alternating heel dips, lateral sway and sprint projection kick', () => {
  assert.ok(computeGait(0, 5, 'pov').bobOffset < 0);
  assert.ok(computeGait(0.8, 5, 'pov').swayOffset > 0);
  assert.ok(computeGait(2.4, 5, 'pov').swayOffset < 0);
  assert.equal(computeGait(0, 8, 'pov').sprintFovDeg, 7);
  for (const value of Object.values(computeGait(0.8, 0, 'pov'))) assert.ok(value === 0);
  for (const value of Object.values(computeGait(0.8, 8, 'overview'))) assert.ok(value === 0);
});

test('small held-key steps slide along a wall at human collision radius', () => {
  const box = { minX: 2, maxX: 5, minY: -5, maxY: 5 };
  let player = createPlayerState(1.65, 0);
  for (let i = 0; i < 20; i++) player = stepPlayer(player, { dx: 0.05, dy: 0.05, colliders: [box] }).state;
  assert.ok(Math.abs(player.x - 1.65) < 1e-6);
  assert.ok(player.y > 0.9);
});

test('walk and sprint can reach the near quay but cannot put a player circle over water', () => {
  const bounds = COURTYARD_WALKABLE_BOUNDS;
  const edge = bounds.maxX - createPlayerState().radius;
  for (const speed of [5, 8]) {
    let state = createPlayerState(32, 0);
    for (let frame = 0; frame < 120; frame++) {
      const step = stepPlayer(state, { dx: speed / 60, dy: 0, bounds, colliders: COURTYARD_COLLIDERS });
      state = step.state;
      assert.ok(state.x <= edge);
    }
    assert.equal(state.x, edge);
    const slide = stepPlayer(state, { dx: 0.4, dy: 0.3, bounds });
    assert.equal(slide.collided, true);
    assert.equal(slide.state.x, edge);
    assert.equal(slide.state.y, 0.3);
    const blocked = stepPlayer(slide.state, { dx: 100, dy: 0, bounds });
    assert.equal(blocked.moved, false);
    assert.equal(blocked.state.stepAccum, slide.state.stepAccum);
    assert.equal(blocked.state.vx, 0);
  }
});

test('outer dry bounds also contain the player radius and allow retreat from the bank', () => {
  const bounds = COURTYARD_WALKABLE_BOUNDS;
  const state = createPlayerState(39.65, 0);
  const retreat = stepPlayer(state, { dx: -1, dy: 0, bounds });
  assert.equal(retreat.state.x, 38.65);
  assert.equal(retreat.collided, false);
  const corner = stepPlayer(state, { dx: 100, dy: -100, bounds });
  assert.equal(corner.state.x, bounds.maxX - state.radius);
  assert.equal(corner.state.y, bounds.minY + state.radius);
});

test('walking and sprinting enter both shallow shelves with damping and cannot tunnel through the deep channel', () => {
  const opts = { canal: true, bounds: CANAL_WALKABLE_BOUNDS, colliders: CANAL_COLLIDERS };
  for (const [start, direction] of [[39, 1], [55, -1]]) {
    let player = createPlayerState(start, -13);
    for (let i = 0; i < 90; i++) player = stepPlayer(player, { ...opts, dx: direction * 8 / 60, dy: 0 }).state;
    assert.equal(player.inWater, true);
    assert.ok(Math.abs(player.groundOffset + 2.95) < 1e-9);
    assert.equal(player.submerged, true);
    assert.ok(Math.abs(player.x - (direction > 0 ? 42.65 : 51.35)) < 1e-6);
    const long = stepPlayer(player, { ...opts, dx: direction * 100, dy: 0 });
    assert.ok(Math.abs(long.state.x - player.x) < 1e-6);
    assert.equal(long.collided, true);
    const lateral = stepPlayer(player, { ...opts, dx: 0, dy: 1 });
    assert.ok(Math.abs(lateral.state.y - (-13 + 0.45)) < 1e-6);
    const retreat = stepPlayer(player, { ...opts, dx: -direction * 10, dy: 0 });
    assert.equal(retreat.state.inWater, false);
    assert.equal(retreat.state.submerged, false);
    assert.equal(retreat.state.groundOffset, 0);
  }
});
test('south bridge permits dry traversal to the opposite quay and blocks a deep-side fall', () => {
  const opts = { canal: true, bounds: CANAL_WALKABLE_BOUNDS, colliders: CANAL_COLLIDERS };
  const crossing = stepPlayer(createPlayerState(38, -27), { ...opts, dx: 20, dy: 0 });
  assert.ok(Math.abs(crossing.state.x - 58) < 1e-6);
  assert.equal(crossing.state.inWater, false);
  assert.equal(crossing.state.groundOffset, 0);
  const side = stepPlayer(createPlayerState(47, -27), { ...opts, dx: 0, dy: 10 });
  assert.ok(side.state.y <= -25.35 + 1e-6);
  assert.equal(side.state.inWater, false);
  assert.equal(canalGround(41, 0).inWater, true);
  assert.equal(canalGround(41, -27).groundOffset, 0);
});

test('default spawn has a six metre unobstructed forward street sightline', () => {
  const { x, y, azimuthDeg } = COURTYARD_SPAWN;
  const az = azimuthDeg * Math.PI / 180;
  for (let d = 0; d <= 6; d += 0.25) {
    assert.ok(minClearanceMeters(x - Math.cos(az) * d, y - Math.sin(az) * d, CANAL_COLLIDERS) >= 1.2);
  }
});

test('vertical retaining walls gate entry to ramp openings; submerged eye follows the recessed shelf', () => {
  const blocked = stepPlayer(createPlayerState(39, 0), { canal: true, dx: 10, dy: 0 });
  assert.equal(blocked.state.inWater, false);
  assert.ok(blocked.state.x < 40);
  const ramp = canalGround(40.8, -13);
  assert.equal(ramp.inWater, true);
  assert.equal(ramp.submerged, false);
  assert.equal(canalGround(42.5, -13).submerged, true);
  assert.equal(canalGround(42.5, -27).submerged, false);
});

test('expanded building collision envelope includes player radius and projection clearance', () => {
  const raw = COURTYARD_COLLIDERS[4]; // bakery booth
  const padded = CANAL_BUILDING_COLLIDERS[4];
  assert.ok(Math.abs(raw.minX - padded.minX - BUILDING_CAMERA_PADDING) < 1e-9);
  let player = createPlayerState(raw.minX - 2, (raw.minY + raw.maxY) / 2);
  for (let i = 0; i < 30; i++) player = stepPlayer(player, { canal: true, dx: 0.2, dy: 0 }).state;
  const stop = padded.minX - player.radius;
  assert.ok(Math.abs(player.x - stop) < 1e-6);
  const slide = stepPlayer(player, { canal: true, dx: 0.4, dy: 0.3 });
  assert.ok(Math.abs(slide.state.x - stop) < 1e-6);
  assert.ok(slide.state.y > player.y + 0.29);
  assert.equal(slide.collided, true);
  const retreat = stepPlayer(slide.state, { canal: true, dx: -0.5, dy: 0 });
  assert.ok(retreat.state.x < stop - 0.49);
});

test('swept contacts stop tunnelling, slide tangentially and resolve perpendicular wall normals', () => {
  const vertical = { minX: 2, maxX: 3, minY: -10, maxY: 10 };
  const horizontal = { minX: -10, maxX: 10, minY: 2, maxY: 3 };
  const slide = sweepPlayerSlide(0, 0, 20, 1, 0.35, [vertical]);
  assert.ok(Math.abs(slide.x - 1.65) < 1e-6);
  assert.ok(Math.abs(slide.y - 1) < 1e-6);
  const corner = sweepPlayerSlide(0, 0, 4, 4, 0.35, [vertical, horizontal]);
  assert.ok(Math.abs(corner.x - 1.65) < 1e-6);
  assert.ok(Math.abs(corner.y - 1.65) < 1e-6);
  const away = sweepPlayerSlide(corner.x, corner.y, -1, -1, 0.35, [vertical, horizontal]);
  assert.equal(away.collided, false);
});

test('unwrapped gait distance and periodic heel strike are continuous across former phase resets', () => {
  let state = createPlayerState();
  for (let i = 0; i < 180; i++) state = stepPlayer(state, { dx: 5 / 60, dy: 0, bounds: 100, dt: 1 / 60 }).state;
  assert.ok(Math.abs(state.stepAccum - 15) < 1e-8);
  for (const strike of [1.6, 3.2, 9.6, 16]) {
    const left = computeGait(strike - 1e-5, 8, 'pov');
    const right = computeGait(strike + 1e-5, 8, 'pov');
    for (const key of Object.keys(left)) assert.ok(Math.abs(left[key] - right[key]) < 0.0001);
  }
  const previousSpeed = state.gaitSpeed;
  state = stepPlayer(state, { dx: 0, dy: 0, dt: 1 / 60 }).state;
  assert.ok(state.gaitSpeed > 0 && state.gaitSpeed < previousSpeed);
  for (let i = 0; i < 60; i++) state = stepPlayer(state, { dx: 0, dy: 0, dt: 1 / 60 }).state;
  assert.equal(playerMotionActive(state), false);
  assert.equal(state.gaitSpeed, 0);
});
test('Space launches one dry jump, suppresses air gait, lands and settles', () => {
  let state = createPlayerState();
  let peak = 0, landed = false;
  state = stepPlayer(state, { dx: 0, dy: 0, dt: 1 / 60, jumpPressed: true }).state;
  assert.equal(state.grounded, false);
  for (let i = 0; i < 100; i++) {
    peak = Math.max(peak, state.elevation);
    if (!state.grounded) assert.ok(Object.values(computeGait(state.stepAccum, 8, 'pov', true)).every(v => v === 0));
    state = stepPlayer(state, { dx: 0, dy: 0, dt: 1 / 60 }).state;
    landed ||= state.grounded && state.landingCompression > 0;
  }
  assert.ok(peak > 0.65 && peak < 1);
  assert.ok(landed);
  assert.equal(state.elevation, 0);
  assert.equal(state.grounded, true);
  assert.equal(playerMotionActive(state), false);
});
test('coyote grace and buffered landing launch while wet floors reject jump', () => {
  const start = createPlayerState();
  const fallen = advanceVerticalMotion(start, -1, false, 0.04);
  assert.equal(fallen.grounded, false);
  const late = advanceVerticalMotion(fallen, -1, false, 0.04, true);
  assert.ok(late.verticalVelocity > 0);
  const expired = advanceVerticalMotion(advanceVerticalMotion(fallen, -1, false, 0.05), -1, false, 0.05, true);
  assert.ok(expired.verticalVelocity < 0);
  const falling = { ...start, grounded: false, elevation: 0.05, verticalVelocity: -2, coyoteRemaining: 0 };
  const buffered = advanceVerticalMotion(falling, 0, false, 0.04, true);
  assert.equal(buffered.grounded, false);
  assert.ok(buffered.verticalVelocity > 0);
  const wet = advanceVerticalMotion({ ...start, elevation: -2.95 }, -2.95, true, 0.04, true);
  assert.equal(wet.grounded, true);
  assert.equal(wet.jumpBufferRemaining, 0);
});

test('north bridge connects dry secondary square without clipping through buildings', () => {
  const crossing = stepPlayer(createPlayerState(38, 27.5), { canal: true, dx: 57, dy: 0 });
  assert.ok(Math.abs(crossing.state.x - 95) < 1e-6);
  assert.equal(crossing.state.inWater, false);
  const house = stepPlayer(createPlayerState(95, 27.5), { canal: true, dx: 0, dy: -30 });
  assert.ok(house.state.y > 24.5);
  assert.equal(house.collided, true);
});

test('sprint-jump lens remains continuous and walking jump never acquires sprint FOV', () => {
  for (const sprintIntent of [true, false]) {
    const speed = sprintIntent ? 8 : 5;
    let player = createPlayerState();
    const opts = { dx: speed / 60, dy: 0, dt: 1 / 60, bounds: 100, sprintIntent };
    for (let i = 0; i < 60; i++) player = stepPlayer(player, opts).state;
    let last = computePlayerCameraGait(player, 'pov');
    for (let i = 0; i < 70; i++) {
      player = stepPlayer(player, { ...opts, jumpPressed: i === 0 }).state;
      const gait = computePlayerCameraGait(player, 'pov');
      assert.ok(Math.abs(gait.sprintFovDeg - last.sprintFovDeg) < 0.20);
      assert.ok(Math.abs(gait.gaitPitchDeg - last.gaitPitchDeg) < 0.16);
      if (!player.grounded) assert.ok(gait.bobOffset === 0);
      assert.ok(sprintIntent ? gait.sprintFovDeg > 6.9 : gait.sprintFovDeg === 0);
      last = gait;
    }
    assert.equal(player.grounded, true);
    for (let i = 0; i < 120; i++) player = stepPlayer(player, { dx: 0, dy: 0, dt: 1 / 60 }).state;
    assert.equal(playerMotionActive(player), false);
  }
});

test('water-edge jump returns to submerged shelf and clears buffered launch in water', () => {
  let player = createPlayerState(39, -13);
  for (let i = 0; i < 150; i++) player = stepPlayer(player, { canal: true, dx: 8 / 60, dy: 0, dt: 1 / 60, sprintIntent: true, jumpPressed: i === 0 || i === 75 }).state;
  assert.equal(player.submerged, true);
  assert.equal(player.grounded, true);
  assert.equal(player.jumpBufferRemaining, 0);
  assert.ok(player.sprintBlend < 0.01);
  assert.ok(Math.abs(player.elevation + 2.95) < 1e-6);
});

test('rapid jump buffer at curb landing is consumed once and recovers softly', () => {
  let state = { ...createPlayerState(), grounded: false, elevation: 0.08, verticalVelocity: -2, coyoteRemaining: 0 };
  state = { ...state, ...advanceVerticalMotion(state, 0.025, false, 0.02, true) };
  state = { ...state, ...advanceVerticalMotion(state, 0.025, false, 0.02, true) };
  assert.ok(state.verticalVelocity > 0);
  const impulse = state.verticalVelocity;
  state = { ...state, ...advanceVerticalMotion(state, 0.025, false, 0.02, false) };
  assert.ok(state.verticalVelocity < impulse);
  assert.equal(state.jumpBufferRemaining, 0);
});

test('closed door slab uses the same camera envelope as walls and supports tangential slide', () => {
  const slab = { minX: 5, maxX: 5.12, minY: -1.3, maxY: 1.3 };
  const door = cameraObstacleBounds(slab);
  const hit = sweepPlayerSlide(2, 0, 8, 0.5, 0.35, [door]);
  assert.ok(hit.x <= slab.minX - BUILDING_CAMERA_PADDING - 0.35);
  assert.ok(hit.y > 0);
  assert.equal(hit.collided, true);
});

 test('sprint and walk keep damped lens and pitch at irregular frame rates through landing and release', () => {
  for (const sprint of [false,true]) {
    let p=createPlayerState(), last=computePlayerCameraGait(p,'pov'), launched=false, landed=false;
    for (let i=0;i<180;i++) {
      const dt=[1/120,1/30,1/60,0.05][i%4], moving=i<110;
      p=stepPlayer(p,{dx:moving?(sprint?8:5)*dt:0,dy:0,dt,bounds:100,sprintIntent:sprint&&moving,jumpPressed:i===35}).state;
      const gait=computePlayerCameraGait(p,'pov');
      assert.ok(Math.abs(gait.sprintFovDeg-last.sprintFovDeg)<=7*(1-Math.exp(-10*dt))+0.015);
      assert.ok(Math.abs(gait.gaitPitchDeg-last.gaitPitchDeg)<0.35);
      if(!p.grounded){launched=true;assert.ok(gait.bobOffset===0&&gait.swayOffset===0);}
      if(launched&&p.grounded) landed=true;
      if(i>40&&i<110&&sprint) assert.ok(gait.sprintFovDeg>6.9);
      if(!sprint) assert.equal(gait.sprintFovDeg,0);
      last=gait;
    }
    assert.ok(launched&&landed);
    for(let i=0;i<60;i++)p=stepPlayer(p,{dx:0,dy:0,dt:1/60}).state;
    assert.equal(playerMotionActive(p),false);
  }
});

test('wading cannot climb the bridge side or ramp return and exits both access slopes safely', () => {
  for(const [x,dir] of [[42.5,-1],[51.5,1]]) {
    let p={...createPlayerState(x,-24),groundOffset:-2.95,elevation:-2.95,inWater:true,submerged:true};
    for(let i=0;i<80;i++)p=stepPlayer(p,{canal:true,dx:0,dy:-0.15,dt:0.025,jumpPressed:i===3}).state;
    assert.ok(p.y>=-24.7&&p.submerged&&p.grounded);
    p={...p,y:-13};
    for(let i=0;i<130;i++)p=stepPlayer(p,{canal:true,dx:dir*0.12,dy:0,dt:0.025,jumpPressed:i===2}).state;
    assert.equal(p.inWater,false);assert.equal(p.grounded,true);assert.equal(p.elevation,0);assert.equal(p.jumpBufferRemaining,0);
  }
  const rising={...createPlayerState(),elevation:-0.2,grounded:false,verticalVelocity:0.5,coyoteRemaining:0};
  const atCurb=advanceVerticalMotion(rising,0.025,false,0.01);
  assert.ok(atCurb.elevation>=0.025);
});

test('overlapping colliders recover outside the union regardless of order and clear buffered input', () => {
  const boxes=[{minX:0,maxX:2,minY:-1,maxY:1},{minX:1,maxX:3,minY:-1,maxY:1}];
  const a=sweepPlayerSlide(1.5,0,0,0,0.35,boxes),b=sweepPlayerSlide(1.5,0,0,0,0.35,[...boxes].reverse());
  assert.deepEqual(a,b);assert.ok(Math.abs(a.y)>=1.35);assert.equal(a.collided,true);
  const p=clearPlayerInput({...createPlayerState(),vx:1,vy:2,jumpBufferRemaining:0.12,grounded:false,verticalVelocity:2});
  assert.equal(p.jumpBufferRemaining,0);assert.equal(p.vx,0);assert.equal(p.vy,0);assert.equal(p.verticalVelocity,2);
});

// Broglie uses a rotated promenade frame and a reusable collision grid.
test('Broglie collision grid matches brute-force sliding and crosses curb/rails',async()=>{
 const {build}=await import('esbuild');const bundle=await build({entryPoints:['apps/web/src/shell/player.broglie.ts'],bundle:true,write:false,format:'esm',platform:'node'});const {createBroglieGrid,createBroglieMovement}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
 const {BROGLIE_COLLIDERS,broglieToWorld,worldToBroglie}=await import('../../../packages/worldgen/src/tile/tile.broglie.fixture.mjs');
 const grid=createBroglieGrid(BROGLIE_COLLIDERS),padded=BROGLIE_COLLIDERS.map(cameraObstacleBounds);
 for(const [x,y,dx,dy] of [[-130,0,20,5],[-90,-1,40,8],[0,0,30,-9],[-100,13,40,7],[50,0,0,20]]){const actual=grid.move(x,y,dx,dy),expected=sweepPlayerSlide(x,y,dx,dy,.35,padded);assert.ok(Math.hypot(actual.x-expected.x,actual.y-expected.y)<1e-5);}
 const start=broglieToWorld(-30,11),p=createPlayerState(start.x,start.y),motion=createBroglieMovement();for(let i=0;i<120;i++){const d=broglieToWorld(.01,.1);motion.step(p,d.x,d.y,1/60,i===5,i<60);}assert.ok(worldToBroglie(p.x,p.y).y>20);for(let i=0;i<120;i++)motion.step(p,0,0,1/60,false,false);assert.equal(playerMotionActive(p),false);assert.equal(p.grounded,true);
});
