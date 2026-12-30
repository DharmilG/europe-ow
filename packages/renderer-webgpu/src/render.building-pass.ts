/// <reference types="@webgpu/types" />
// Building-footprint pass for building.surface.wgsl: uploads the decoded
// frtile mesh into vertex/index buffers, drives it with one viewProj
// uniform, and draws single-shot (no render loop) on top of the clear
// color from render.clear-pass.ts.
import shaderCode from './building.surface.wgsl';
import { CLEAR_COLOR } from './render.clear-pass.js';
import type { BuildingMeshData } from './render.building-mesh.js';

export const BUILDING_PASS_NAME = 'building.surface.wgsl';

export interface BuildingPass {
  pipeline: GPURenderPipeline;
  vertexBuffer: GPUBuffer;
  indexBuffer: GPUBuffer;
  uniformBuffer: GPUBuffer;
  bindGroup: GPUBindGroup;
  indexCount: number;
  halfExtentMeters: [number, number, number];
  depthTexture: GPUTexture | null;
}

type Mat4 = Float32Array<ArrayBuffer>;

function mat4Multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      out[col * 4 + row] =
        a[row] * b[col * 4] +
        a[4 + row] * b[col * 4 + 1] +
        a[8 + row] * b[col * 4 + 2] +
        a[12 + row] * b[col * 4 + 3];
    }
  }
  return out;
}

function mat4Ortho(halfWidth: number, halfHeight: number, near: number, far: number): Mat4 {
  const m = new Float32Array(16);
  m[0] = 1 / halfWidth;
  m[5] = 1 / halfHeight;
  // WebGPU depth runs 0..1 (frpak/frtile passes keep view-space -Z forward)
  m[10] = 1 / (near - far);
  m[14] = near / (near - far);
  m[15] = 1;
  return m;
}

function mat4LookAt(
  eye: readonly number[],
  target: readonly number[],
  up: readonly number[],
): Mat4 {
  const sub = (a: readonly number[], b: readonly number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a: readonly number[], b: readonly number[]) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const normalize = (v: readonly number[]) => {
    const len = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / len, v[1] / len, v[2] / len];
  };
  const zAxis = normalize(sub(eye, target));
  const xAxis = normalize(cross(up, zAxis));
  const yAxis = cross(zAxis, xAxis);
  const m = new Float32Array(16);
  m[0] = xAxis[0]; m[1] = yAxis[0]; m[2] = zAxis[0];
  m[4] = xAxis[1]; m[5] = yAxis[1]; m[6] = zAxis[1];
  m[8] = xAxis[2]; m[9] = yAxis[2]; m[10] = zAxis[2];
  m[12] = -dot(xAxis, eye);
  m[13] = -dot(yAxis, eye);
  m[14] = -dot(zAxis, eye);
  m[15] = 1;
  return m;
}

function viewProjFor(
  halfExtent: readonly [number, number, number],
  width: number,
  height: number,
): Mat4 {
  const extent = Math.max(halfExtent[0], halfExtent[1], 1);
  const eye = [extent * 2.2, -extent * 3.0, halfExtent[2] * 3 + extent];
  const target = [0, 0, halfExtent[2] * 0.5];
  const view = mat4LookAt(eye, target, [0, 0, 1]);
  const halfWidth = extent * 1.6;
  const halfHeight = halfWidth * (height / Math.max(width, 1));
  const distance = Math.hypot(...sub3(eye, target));
  const projection = mat4Ortho(halfWidth, halfHeight, distance / 2, distance * 2);
  return mat4Multiply(projection, view);
}

function sub3(a: readonly number[], b: readonly number[]): [number, number, number] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function createBuildingPass(
  device: GPUDevice,
  format: GPUTextureFormat,
  mesh: BuildingMeshData,
): BuildingPass {
  const module = device.createShaderModule({ code: shaderCode, label: 'building.surface' });
  const pipeline = device.createRenderPipeline({
    label: 'building.surface pass',
    layout: 'auto',
    vertex: {
      module,
      entryPoint: 'vs_main',
      buffers: [{
        arrayStride: 7 * 4,
        attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'float32x4' },
        ],
      }],
    },
    fragment: { module, entryPoint: 'fs_main', targets: [{ format }] },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
    depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
  });
  const vertexBuffer = device.createBuffer({
    size: Math.ceil(mesh.vertexData.byteLength / 4) * 4,
    usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(vertexBuffer, 0, mesh.vertexData);
  const indexBuffer = device.createBuffer({
    size: Math.ceil(mesh.indexData.byteLength / 4) * 4,
    usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(indexBuffer, 0, mesh.indexData);
  const uniformBuffer = device.createBuffer({
    size: 64,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: uniformBuffer } }],
  });
  return {
    pipeline,
    vertexBuffer,
    indexBuffer,
    uniformBuffer,
    bindGroup,
    indexCount: mesh.indexCount,
    halfExtentMeters: mesh.halfExtentMeters,
    depthTexture: null,
  };
}

export function drawBuildingPass(
  device: GPUDevice,
  context: GPUCanvasContext,
  pass: BuildingPass,
): void {
  const colorTexture = context.getCurrentTexture();
  let depth = pass.depthTexture;
  if (!depth || depth.width !== colorTexture.width || depth.height !== colorTexture.height) {
    depth?.destroy();
    depth = device.createTexture({
      size: [colorTexture.width, colorTexture.height],
      format: 'depth24plus',
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
    pass.depthTexture = depth;
  }
  const viewProj = viewProjFor(pass.halfExtentMeters, colorTexture.width, colorTexture.height);
  device.queue.writeBuffer(pass.uniformBuffer, 0, viewProj);

  const encoder = device.createCommandEncoder();
  const renderPass = encoder.beginRenderPass({
    colorAttachments: [
      { view: colorTexture.createView(), loadOp: 'clear', clearValue: CLEAR_COLOR, storeOp: 'store' },
    ],
    depthStencilAttachment: {
      view: depth.createView(),
      depthClearValue: 1,
      depthLoadOp: 'clear',
      depthStoreOp: 'store',
    },
  });
  renderPass.setPipeline(pass.pipeline);
  renderPass.setBindGroup(0, pass.bindGroup);
  renderPass.setVertexBuffer(0, pass.vertexBuffer);
  renderPass.setIndexBuffer(pass.indexBuffer, 'uint16');
  renderPass.drawIndexed(pass.indexCount);
  renderPass.end();
  device.queue.submit([encoder.finish()]);
}
