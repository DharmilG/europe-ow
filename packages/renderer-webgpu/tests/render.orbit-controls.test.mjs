import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
const bundle = await build({ entryPoints: [fileURLToPath(new URL('../src/camera/render.orbit-controls.ts', import.meta.url))], bundle: true, format: 'esm', write: false });
const { attachBuildingOrbitControls } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
import {
  DEFAULT_PAN_STEP,
  panOrbitRelative,
  resolveCameraKeyAction,
} from '../src/camera/render.camera.ts';

test('resolveCameraKeyAction handles WASD/Arrows/R and ignores typing targets', () => {
  assert.deepEqual(resolveCameraKeyAction('w'), { type: 'pan', right: 0, forward: DEFAULT_PAN_STEP });
  assert.deepEqual(resolveCameraKeyAction('ArrowDown'), { type: 'pan', right: 0, forward: -DEFAULT_PAN_STEP });
  assert.deepEqual(resolveCameraKeyAction('a'), { type: 'pan', right: -DEFAULT_PAN_STEP, forward: 0 });
  assert.deepEqual(resolveCameraKeyAction('ArrowRight'), { type: 'pan', right: DEFAULT_PAN_STEP, forward: 0 });
  assert.deepEqual(resolveCameraKeyAction('r'), { type: 'reset' });
  assert.deepEqual(resolveCameraKeyAction('c'), { type: 'toggle-camera' });
  assert.deepEqual(resolveCameraKeyAction('C'), { type: 'toggle-camera' });
  assert.deepEqual(resolveCameraKeyAction('j'), { type: 'yaw', deltaDeg: -12 });
  assert.deepEqual(resolveCameraKeyAction('L'), { type: 'yaw', deltaDeg: 12 });
  assert.equal(resolveCameraKeyAction('c', { tagName: 'INPUT' }), null);
  assert.equal(resolveCameraKeyAction('w', { tagName: 'INPUT' }), null);
  assert.equal(resolveCameraKeyAction('d', { tagName: 'SELECT' }), null);
  assert.equal(resolveCameraKeyAction('s', { isContentEditable: true }), null);
  assert.equal(resolveCameraKeyAction('x'), null);

  const start = { azimuthDeg: 0, elevationDeg: 25, distanceScale: 4 };
  const action = resolveCameraKeyAction('w');
  const next = panOrbitRelative(start, action.right, action.forward);
  assert.ok(next.targetX < 0);
});

test('POV yaw settles in four input-triggered frames then stops', () => {
  const canvas = new EventTarget();
  canvas.style = {};
  const frames = [];
  const angles = [];
  globalThis.requestAnimationFrame = (callback) => (frames.push(callback), frames.length);
  globalThis.cancelAnimationFrame = () => {};
  try {
    const controls = attachBuildingOrbitControls(canvas, (orbit) => { angles.push(orbit.azimuthDeg); }, { initialViewMode: 'pov', initialOrbit: { azimuthDeg: 0 } });
    const event = new Event('keydown', { cancelable: true });
    Object.defineProperty(event, 'key', { value: 'e' });
    canvas.dispatchEvent(event);
    for (let i = 0; i < 4; i++) frames.shift()();
    assert.deepEqual(angles, [3, 6, 9, 12]);
    assert.equal(frames.length, 0);
    controls.destroy();
  } finally {
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  }
});

test('held movement accelerates without key repeats, decays on release and clears on blur', () => {
  const canvas = new EventTarget();
  canvas.style = {};
  const frames = [];
  let now = 0;
  const positions = [];
  globalThis.requestAnimationFrame = callback => (frames.push(callback), frames.length);
  globalThis.cancelAnimationFrame = () => {};
  const frame = () => frames.shift()(now += 16.667);
  const key = (type, value) => {
    const event = new Event(type, { cancelable: true });
    Object.defineProperty(event, 'key', { value });
    canvas.dispatchEvent(event);
  };
  try {
    const controls = attachBuildingOrbitControls(canvas, orbit => { positions.push(orbit.targetX ?? 0); }, { initialOrbit: { azimuthDeg: 0 } });
    key('keydown', 'w');
    for (let i = 0; i < 60; i++) frame();
    assert.ok(positions.at(-1) < -4 && positions.at(-1) > -5);
    key('keydown', 'Shift');
    const walked = positions.at(-1);
    for (let i = 0; i < 60; i++) frame();
    assert.ok(walked - positions.at(-1) > 7);
    key('keyup', 'Shift');
    for (let i = 0; i < 60; i++) frame();
    assert.ok(positions.at(-2) - positions.at(-1) < 0.09);
    key('keyup', 'w');
    for (let i = 0; frames.length && i < 90; i++) frame();
    assert.equal(frames.length, 0);
    key('keydown', 'ArrowUp'); frame();
    canvas.dispatchEvent(new Event('blur')); frame();
    assert.equal(frames.length, 0);
    controls.destroy();
  } finally {
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  }
});

import { createPlayerState, stepPlayer, playerMotionActive } from '../../../apps/web/src/shell/player.entity.ts';

test('Space drives finite jump and landing RAF frames and ignores repeated keydowns', () => {
  const canvas = new EventTarget(); canvas.style = {};
  const frames = [];
  let now = 0, state = createPlayerState(), jumps = 0, peak = 0;
  globalThis.requestAnimationFrame = callback => (frames.push(callback), frames.length);
  globalThis.cancelAnimationFrame = () => {};
  const key = repeat => {
    const event = new Event('keydown', { cancelable: true });
    Object.defineProperties(event, { key: { value: ' ' }, repeat: { value: repeat } });
    canvas.dispatchEvent(event);
  };
  try {
    const controls = attachBuildingOrbitControls(canvas, (orbit, mode, dt, jumpPressed) => {
      jumps += Number(jumpPressed);
      state = stepPlayer(state, { dx: 0, dy: 0, dt, jumpPressed }).state;
      peak = Math.max(peak, state.elevation);
      return { targetX: 0, targetY: 0, continueAnimation: playerMotionActive(state) };
    }, { initialViewMode: 'pov' });
    assert.equal(frames.length, 0);
    assert.deepEqual(resolveCameraKeyAction(' '), { type: 'jump' });
    assert.equal(resolveCameraKeyAction(' ', { tagName: 'INPUT' }), null);
    key(false);
    for (let i = 0; frames.length && i < 120; i++) {
      if (i === 10) key(true);
      frames.shift()(now += 16.667);
    }
    assert.equal(jumps, 1);
    assert.ok(peak > 0.65);
    assert.equal(state.grounded, true);
    assert.equal(frames.length, 0);
    controls.destroy();
  } finally {
    delete globalThis.requestAnimationFrame; delete globalThis.cancelAnimationFrame;
  }
});

test('blur and visibilitychange clear queued jump and sprint input', () => {
  const canvas = new EventTarget(); canvas.style = {};
  const doc = new EventTarget();
  const frames = [], seen = [];
  const original = globalThis.document;
  globalThis.document = doc;
  globalThis.requestAnimationFrame = callback => (frames.push(callback), frames.length);
  globalThis.cancelAnimationFrame = () => {};
  let clears = 0, now = 0;
  const key = value => {
    const event = new Event('keydown', { cancelable: true });
    Object.defineProperty(event, 'key', { value });
    canvas.dispatchEvent(event);
  };
  try {
    const controls = attachBuildingOrbitControls(canvas, (orbit,mode,dt,jump,sprint) => { seen.push([jump,sprint]); }, { onClearInput: () => clears++ });
    for (const [target, type] of [[canvas,'blur'], [doc,'visibilitychange']]) {
      key('w'); key('Shift'); key(' ');
      target.dispatchEvent(new Event(type));
      while (frames.length) frames.shift()(now += 16.667);
      assert.deepEqual(seen.at(-1), [false,false]);
      assert.equal(frames.length, 0);
    }
    assert.equal(clears, 2);
    controls.destroy();
  } finally {
    if (original === undefined) delete globalThis.document; else globalThis.document = original;
    delete globalThis.requestAnimationFrame; delete globalThis.cancelAnimationFrame;
  }
});

 test('G and Space use fresh edges, stale held repeats after blur are ignored, reset clears input', () => {
  const canvas=new EventTarget();canvas.style={};const frames=[];let time=0,doors=0,resets=0,jumps=0,sprinting=false;
  globalThis.requestAnimationFrame=cb=>(frames.push(cb),frames.length);globalThis.cancelAnimationFrame=()=>{};
  const key=(type,value,repeat=false)=>{const e=new Event(type,{cancelable:true});Object.defineProperties(e,{key:{value},repeat:{value:repeat}});canvas.dispatchEvent(e);};
  const drain=()=>{for(let i=0;frames.length&&i<120;i++)frames.shift()(time+=16.667);};
  try{
    const c=attachBuildingOrbitControls(canvas,(orbit,mode,dt,jump,sprint)=>{jumps+=Number(jump);sprinting=sprint;},{onDoorToggle:()=>doors++,onReset:()=>resets++});
    key('keydown','g');key('keydown','g');key('keydown','g',true);assert.equal(doors,1);key('keyup','g');key('keydown','g');assert.equal(doors,2);
    key('keydown',' ');key('keydown',' ');drain();assert.equal(jumps,1);
    key('keydown','w');key('keydown','Shift');canvas.dispatchEvent(new Event('blur'));key('keydown','w',true);key('keydown',' ',true);key('keydown','g',true);drain();
    assert.equal(jumps,1);assert.equal(doors,2);assert.equal(sprinting,false);assert.equal(frames.length,0);
    key('keydown','w');key('keydown',' ');key('keydown','r');drain();assert.equal(resets,1);assert.equal(jumps,1);assert.equal(frames.length,0);c.destroy();
  }finally{delete globalThis.requestAnimationFrame;delete globalThis.cancelAnimationFrame;}
});
