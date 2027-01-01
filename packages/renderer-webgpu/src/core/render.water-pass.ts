/// <reference types="@webgpu/types" />
import shaderCode from '../shaders/world.surface.wgsl';
import waterLut from '../../../../assets/textures/water-retro.lut.json';

export interface WaterSurface {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  z: number;
}

export interface WaterPass {
  pipeline: GPURenderPipeline;
  vertices: GPUBuffer;
  uniforms: GPUBuffer;
  bindGroup: GPUBindGroup;
}

export function waterPaletteUniform(colors: readonly string[]): Float32Array<ArrayBuffer> {
  if (colors.length !== 4 || colors.some(color => !/^#[0-9a-f]{6}$/i.test(color))) {
    throw new Error('water LUT requires four RGB hex colors');
  }
  return new Float32Array(colors.flatMap(color => [
    Number.parseInt(color.slice(1, 3), 16) / 255,
    Number.parseInt(color.slice(3, 5), 16) / 255,
    Number.parseInt(color.slice(5, 7), 16) / 255,
    1,
  ]));
}

export function waterSurfaceVertices(surface: WaterSurface): Float32Array<ArrayBuffer> {
  const { minX, maxX, minY, maxY, z } = surface;
  if (![minX, maxX, minY, maxY, z].every(Number.isFinite) || minX >= maxX || minY >= maxY) {
    throw new Error('water surface requires finite positive-area bounds');
  }
  return new Float32Array([
    minX, minY, z, maxX, minY, z, maxX, maxY, z,
    minX, minY, z, maxX, maxY, z, minX, maxY, z,
  ]);
}

export function createWaterPass(device: GPUDevice, format: GPUTextureFormat, surface: WaterSurface): WaterPass {
  const module = device.createShaderModule({ code: shaderCode, label: 'world.surface water' });
  const pipeline = device.createRenderPipeline({
    label: 'world.surface calm water',
    layout: 'auto',
    vertex: {
      module, entryPoint: 'vs_water',
      buffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }],
    },
    fragment: { module, entryPoint: 'fs_water', targets: [{ format }] },
    primitive: { topology: 'triangle-list' },
    depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
  });
  const data = waterSurfaceVertices(surface);
  const vertices = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(vertices, 0, data);
  // mat4 followed by four aligned vec4 palette entries.
  const uniforms = device.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(uniforms, 64, waterPaletteUniform(waterLut.colors));
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: uniforms } }],
  });
  return { pipeline, vertices, uniforms, bindGroup };
}

export function drawWaterPass(
  device: GPUDevice, encoder: GPURenderPassEncoder, pass: WaterPass, viewProj: Float32Array<ArrayBuffer>,
): void {
  device.queue.writeBuffer(pass.uniforms, 0, viewProj);
  encoder.setPipeline(pass.pipeline);
  encoder.setBindGroup(0, pass.bindGroup);
  encoder.setVertexBuffer(0, pass.vertices);
  encoder.draw(6);
}
