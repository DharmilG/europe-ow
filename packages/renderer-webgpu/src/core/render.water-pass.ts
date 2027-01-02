import { guardedAtlasRect } from '../buildings/render.atlas-uv.mjs';
/// <reference types="@webgpu/types" />
import shaderCode from '../shaders/world.surface.wgsl';
import waterLut from '../../../../assets/textures/water-retro.lut.json';
import atlasMetadata from '../../../../assets/textures/retro-base.atlas.json';
import type { AtlasTextureBinding } from '../buildings/render.atlas.js';

export interface WaterSurface {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  z: number;
  shallowWidth?: number;
}

export interface WaterPass {
  surfaceZ: number;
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

// Same deep-water palette entry drives submerged clear and distance fog.
const palette = waterPaletteUniform(waterLut.colors);
export const SUBMERGED_COLOR = Object.freeze({
  r: palette[0],
  g: palette[1],
  b: palette[2],
  a: 1,
});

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

export function waterAtlasRect(atlas: Pick<AtlasTextureBinding, 'mode' | 'atlasId'>): Float32Array<ArrayBuffer> {
  const region = atlasMetadata.regions.find(r => r.name === 'water-ripple');
  if (atlas.mode !== 'image' || atlas.atlasId !== atlasMetadata.id || !region) return new Float32Array([0.5, 0.5, 0, 0]);
  const { nx, ny, nw, nh } = guardedAtlasRect(region, atlasMetadata.maxSize);
  return new Float32Array([nx, ny, nw, nh]);
}

export function createWaterPass(device: GPUDevice, format: GPUTextureFormat, surface: WaterSurface, atlas: AtlasTextureBinding): WaterPass {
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
    depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less', depthBias: 0, depthBiasSlopeScale: 0, depthBiasClamp: 0 },
  });
  const data = waterSurfaceVertices(surface);
  const vertices = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(vertices, 0, data);
  // mat4, four palette vec4s, canal bounds/phase and atlas region.
  const uniforms = device.createBuffer({ size: 176, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(uniforms, 64, palette);
  device.queue.writeBuffer(uniforms, 128, new Float32Array([surface.minX, surface.maxX, surface.shallowWidth ?? 3, 0]));
  device.queue.writeBuffer(uniforms, 144, waterAtlasRect(atlas));
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: uniforms } },
      { binding: 1, resource: atlas.texture.createView() },
      { binding: 2, resource: atlas.sampler },
    ],
  });
  return { pipeline, vertices, uniforms, bindGroup, surfaceZ: surface.z };
}

export function drawWaterPass(
  device: GPUDevice, encoder: GPURenderPassEncoder, pass: WaterPass, viewProj: Float32Array<ArrayBuffer>, phase = 0, submerged = false,
): void {
  device.queue.writeBuffer(pass.uniforms, 0, viewProj);
  device.queue.writeBuffer(pass.uniforms, 140, new Float32Array([phase]));
  device.queue.writeBuffer(pass.uniforms, 160, new Float32Array([0, 0, 0, submerged ? 1 : 0]));
  encoder.setPipeline(pass.pipeline);
  encoder.setBindGroup(0, pass.bindGroup);
  encoder.setVertexBuffer(0, pass.vertices);
  encoder.draw(6);
}
