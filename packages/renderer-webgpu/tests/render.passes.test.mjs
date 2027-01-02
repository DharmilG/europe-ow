import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  PASS_DESCRIPTORS,
  getPassDescriptor,
  validatePassDescriptor,
  validatePassRegistry,
} from '../src/core/render.passes.mjs';
import { PLANNED_PASSES } from '../src/core/render.types.mjs';

test('registry matches the planned pass list and validates clean', () => {
  assert.deepEqual(
    PASS_DESCRIPTORS.map((d) => d.name).sort(),
    [...PLANNED_PASSES].sort(),
  );
  assert.deepEqual(validatePassRegistry(), []);
});

test('world descriptor carries the clear-pass entry points', () => {
  const world = getPassDescriptor('world.surface.wgsl');
  assert.equal(world.stage, 'surface');
  assert.deepEqual(world.entryPoints, { vertex: 'vs_main', fragment: 'fs_main' });
  assert.equal(getPassDescriptor('nope.surface.wgsl'), null);
});

test('building descriptor carries the footprint-pass entry points', async () => {
  const building = getPassDescriptor('building.surface.wgsl');
  assert.equal(building.stage, 'surface');
  assert.deepEqual(building.entryPoints, { vertex: 'vs_main', fragment: 'fs_main' });
  const wgsl = await readFile(new URL('../src/shaders/building.surface.wgsl', import.meta.url), 'utf8');
  assert.match(wgsl, /@vertex\s+fn vs_main/);
  assert.match(wgsl, /@fragment\s+fn fs_main/);
  assert.match(wgsl, /@group\(0\) @binding\(0\) var<uniform> uniforms: Uniforms/);
  assert.match(wgsl, /viewProj: mat4x4<f32>/);
  assert.match(wgsl, /@group\(0\) @binding\(1\) var atlasTex: texture_2d<f32>/);
  assert.match(wgsl, /@group\(0\) @binding\(2\) var atlasSampler: sampler/);
  assert.match(wgsl, /textureSampleLevel\(atlasTex, atlasSampler, clamp\(uv, lowerLo, lowerHi\), lower\)/);
  assert.match(wgsl, /@location\(2\) uv: vec2<f32>/);
  assert.match(wgsl, /@interpolate\(flat\) normal/);
  assert.doesNotMatch(wgsl, /dpdx\(out\.worldPos\)/);
  assert.match(wgsl, /clamp\(uv, lo, hi\)/);
  assert.match(wgsl, /fogColor/);
  assert.match(wgsl, /submergedDistance/);
  assert.match(wgsl, /uniforms.waterFog.rgb/);
});

test('validatePassDescriptor rejects stage/name mismatches', () => {
  const bad = {
    name: 'weather.particle.wgsl',
    stage: 'surface',
    entryPoints: { vertex: 'vs_particle', fragment: 'fs_particle' },
  };
  assert.ok(validatePassDescriptor(bad).some((e) => e.includes('particle')));
  assert.ok(
    validatePassRegistry([bad, bad]).some((e) => e.includes('duplicate')),
  );
});

test('world.surface.wgsl source matches the registry contract', async () => {
  const wgsl = await readFile(new URL('../src/shaders/world.surface.wgsl', import.meta.url), 'utf8');
  assert.match(wgsl, /@vertex\s+fn vs_main/);
  assert.match(wgsl, /@fragment\s+fn fs_main/);
  // Clear color written in the shader (syncs with CLEAR_COLOR in
  // render.clear-pass.ts: r=0.10 g=0.13 b=0.20 a=1.0).
  assert.match(wgsl, /vec4<f32>\(0\.10, 0\.13, 0\.20, 1\.0\)/);
  // Clear entry points keep the binding-free contract; water is separate.
  const clear = wgsl.slice(0, wgsl.indexOf('struct WaterUniforms'));
  assert.doesNotMatch(clear, /@binding|@group/);
  assert.match(wgsl, /@vertex\s+fn vs_water/);
  assert.match(wgsl, /@fragment\s+fn fs_water/);
  assert.match(wgsl, /water.viewProj \* vec4<f32>\(position, 1.0\)/);
  assert.doesNotMatch(wgsl, /\btime\s*:/);
  assert.match(wgsl, /textureSampleLevel\(rippleAtlas, rippleSampler/);
  assert.match(wgsl, /mix\(surface, underside, water.camera.w\)/);
  assert.match(wgsl, /smoothstep\(0.1, water.canal.z, bankDistance\)/);
});
