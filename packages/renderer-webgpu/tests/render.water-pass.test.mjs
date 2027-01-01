import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
  entryPoints: [fileURLToPath(new URL('../src/core/render.water-pass.ts', import.meta.url))],
  bundle: true, format: 'esm', write: false, loader: { '.wgsl': 'text' },
});
const { waterPaletteUniform, waterSurfaceVertices, createWaterPass, drawWaterPass } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));

const surface = { minX: 36, maxX: 50, minY: -30, maxY: 30, z: -9 };

test('water geometry is exactly planar and rejects degenerate bounds', () => {
  const verts = waterSurfaceVertices(surface);
  assert.equal(verts.length, 18);
  assert.deepEqual([verts[0], verts[1], verts[2]], [36, -30, -9]);
  for (let i = 2; i < verts.length; i += 3) assert.equal(verts[i], -9);
  assert.throws(() => waterSurfaceVertices({ ...surface, maxX: 36 }), /positive-area/);
});

test('water pass uploads committed LUT and draws once with shared camera matrix and depth', async () => {
  const lut = JSON.parse(await readFile(new URL('../../../assets/textures/water-retro.lut.json', import.meta.url), 'utf8'));
  const style = JSON.parse(await readFile(new URL('../../../assets/style-lock.json', import.meta.url), 'utf8'));
  assert.equal(lut.id, style.stateParams.water.lutId);
  assert.equal(lut.status, 'placeholder');
  assert.throws(() => waterPaletteUniform(['#123456']), /four RGB/);
  const writes = [], draws = [];
  let descriptor;
  const original = globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage = { VERTEX: 1, COPY_DST: 2, UNIFORM: 4 };
  const device = {
    createShaderModule: value => value,
    createRenderPipeline(value) { descriptor = value; return { getBindGroupLayout: () => ({}) }; },
    createBuffer: value => value,
    createBindGroup: value => value,
    queue: { writeBuffer(buffer, offset, data) { writes.push({ buffer, offset, data }); } },
  };
  try {
    const pass = createWaterPass(device, 'bgra8unorm', surface);
    assert.equal(descriptor.vertex.entryPoint, 'vs_water');
    assert.equal(descriptor.fragment.entryPoint, 'fs_water');
    assert.equal(descriptor.depthStencil.depthWriteEnabled, true);
    assert.equal(writes[1].offset, 64);
    assert.deepEqual(writes[1].data, waterPaletteUniform(lut.colors));
    const camera = new Float32Array(16);
    drawWaterPass(device, {
      setPipeline() {}, setBindGroup() {}, setVertexBuffer() {}, draw(count) { draws.push(count); },
    }, pass, camera);
    assert.equal(writes[2].offset, 0);
    assert.equal(writes[2].data, camera);
    assert.deepEqual(draws, [6]);
  } finally {
    if (original === undefined) delete globalThis.GPUBufferUsage;
    else globalThis.GPUBufferUsage = original;
  }
});
