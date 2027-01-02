/// <reference types="@webgpu/types" />
// Building-footprint pass for building.surface.wgsl: uploads the decoded
// frtile mesh into vertex/index buffers, drives it with one viewProj
// uniform, and draws single-shot (no render loop) on top of the clear
// color from render.clear-pass.ts.
import shaderCode from '../shaders/building.surface.wgsl';
import { flatBuildingMesh, flatAvatarUpdate, alignedIndexUpload } from './render.flat-mesh.js';
import { createWaterPass, drawWaterPass, SUBMERGED_COLOR } from '../core/render.water-pass.js';
import type { WaterPass, WaterSurface } from '../core/render.water-pass.js';
import { CLEAR_COLOR } from '../core/render.clear-pass.js';
import { buildPlayerMarkerVertices } from './render.building-mesh.js';
import type { BuildingMeshData, DoorDrawRange } from './render.building-mesh.js';
import { DEFAULT_ORBIT, viewProjForMode, povEyePosition } from '../camera/render.camera.js';
import type { CameraOrbit, CameraViewMode } from '../camera/render.camera.js';
import { createPlaceholderAtlasTexture } from './render.atlas.js';
import type { AtlasTextureBinding } from './render.atlas.js';

export const BUILDING_PASS_NAME = 'building.surface.wgsl';

export interface BuildingPass {
  pipeline: GPURenderPipeline;
  vertexBuffer: GPUBuffer;
  uvBuffer: GPUBuffer;
  normalBuffer: GPUBuffer;
  indexFormat: GPUIndexFormat;
  sourceIndices: Uint32Array;
  indexBuffer: GPUBuffer;
  uniformBuffer: GPUBuffer;
  bindGroup: GPUBindGroup;
  atlas: AtlasTextureBinding;
  indexCount: number;
  staticIndexCount: number;
  doorRanges: DoorDrawRange[];
  openDoors: Set<string>;
  povIndexCount: number;
  halfExtentMeters: [number, number, number];
  depthTexture: GPUTexture | null;
  water: WaterPass | null;
}

export function createBuildingPass(
  device: GPUDevice,
  format: GPUTextureFormat,
  mesh: BuildingMeshData,
  atlasBinding?: AtlasTextureBinding,
  waterSurface?: WaterSurface,
): BuildingPass {
  const atlas = atlasBinding ?? createPlaceholderAtlasTexture(device);
  const flat = flatBuildingMesh(mesh, atlas.mode === "image" ? atlas.texture.width : 0);
  const module = device.createShaderModule({ code: shaderCode, label: 'building.surface' });
  const pipeline = device.createRenderPipeline({
    label: 'building.surface pass',
    layout: 'auto',
    vertex: {
      module,
      entryPoint: 'vs_main',
      buffers: [
        {
          arrayStride: 7 * 4,
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x3' },
            { shaderLocation: 1, offset: 12, format: 'float32x4' },
          ],
        },
        {
          arrayStride: 2 * 4,
          attributes: [{ shaderLocation: 2, offset: 0, format: 'float32x2' }],
        },
        { arrayStride: 12, attributes: [{ shaderLocation: 3, offset: 0, format: 'float32x3' }] },
      ],
    },
    fragment: { module, entryPoint: 'fs_main', targets: [{ format }] },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
    depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less', depthBias: 0, depthBiasSlopeScale: 0, depthBiasClamp: 0 },
  });
  const vertexBuffer = device.createBuffer({
    size: Math.ceil(flat.vertices.byteLength / 4) * 4,
    usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(vertexBuffer, 0, flat.vertices);
  const uvBuffer = device.createBuffer({
    size: Math.ceil(flat.uvs.byteLength / 4) * 4,
    usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(uvBuffer, 0, flat.uvs);
  const normalBuffer = device.createBuffer({ size: flat.normals.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(normalBuffer, 0, flat.normals);
  const indexBuffer = device.createBuffer({
    size: Math.ceil(flat.indices.byteLength / 4) * 4,
    usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(indexBuffer, 0, alignedIndexUpload(flat.indices));
  const uniformBuffer = device.createBuffer({
    size: 96,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: uniformBuffer } },
      { binding: 1, resource: atlas.texture.createView() },
      { binding: 2, resource: atlas.sampler },
    ],
  });
  return {
    pipeline,
    vertexBuffer,
    uvBuffer,
    normalBuffer,
    indexFormat: flat.indices instanceof Uint32Array ? 'uint32' : 'uint16',
    sourceIndices: flat.sourceIndices,
    indexBuffer,
    uniformBuffer,
    bindGroup,
    atlas,
    indexCount: mesh.indexCount,
    staticIndexCount: mesh.staticIndexCount ?? mesh.indexCount,
    doorRanges: mesh.doorRanges ?? [],
    openDoors: new Set(),
    povIndexCount: mesh.povIndexCount ?? mesh.indexCount,
    halfExtentMeters: mesh.halfExtentMeters,
    depthTexture: null,
    water: waterSurface ? createWaterPass(device, format, waterSurface, atlas) : null,
  };
}

export function updatePlayerMarkerVertices(
  device: GPUDevice,
  pass: BuildingPass,
  baseVertexCount: number,
  x: number,
  y: number,
  z0: number,
): void {
  const verts = buildPlayerMarkerVertices(x, y, z0);
  const update = flatAvatarUpdate(pass.sourceIndices, baseVertexCount, verts);
  if (update.vertices.length) device.queue.writeBuffer(pass.vertexBuffer, update.offset, update.vertices);
}

export function drawBuildingPass(
  device: GPUDevice,
  context: GPUCanvasContext,
  pass: BuildingPass,
  orbit: Partial<CameraOrbit> | null = null,
  viewMode: CameraViewMode = 'overview',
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
  const viewProj = viewProjForMode(
    pass.halfExtentMeters,
    colorTexture.width,
    colorTexture.height,
    orbit ?? DEFAULT_ORBIT,
    viewMode,
  );
  device.queue.writeBuffer(pass.uniformBuffer, 0, viewProj);
  const eye = viewMode === 'pov' ? povEyePosition(pass.halfExtentMeters, orbit) : [orbit?.targetX ?? 0, orbit?.targetY ?? 0, -pass.halfExtentMeters[2]];
  const submerged = viewMode === 'pov' && !!pass.water &&
    orbit?.waterlineOffset !== undefined && eye[2] < pass.water.surfaceZ;
  device.queue.writeBuffer(pass.uniformBuffer, 64, new Float32Array([
    ...eye, submerged ? 1 : 0, SUBMERGED_COLOR.r, SUBMERGED_COLOR.g, SUBMERGED_COLOR.b, pass.halfExtentMeters[0]>=140?330:150,
  ]));

  const encoder = device.createCommandEncoder();
  const renderPass = encoder.beginRenderPass({
    colorAttachments: [
      { view: colorTexture.createView(), loadOp: 'clear', clearValue: submerged ? SUBMERGED_COLOR : CLEAR_COLOR, storeOp: 'store' },
    ],
    depthStencilAttachment: {
      view: depth.createView(),
      depthClearValue: 1,
      depthLoadOp: 'clear',
      depthStoreOp: 'store',
    },
  });
  if (pass.water) drawWaterPass(device, renderPass, pass.water, viewProj, 0, submerged);
  renderPass.setPipeline(pass.pipeline);
  renderPass.setBindGroup(0, pass.bindGroup);
  renderPass.setVertexBuffer(0, pass.vertexBuffer);
  renderPass.setVertexBuffer(1, pass.uvBuffer);
  renderPass.setVertexBuffer(2, pass.normalBuffer);
  renderPass.setIndexBuffer(pass.indexBuffer, pass.indexFormat);
  if (pass.doorRanges.length) {
    renderPass.drawIndexed(pass.staticIndexCount);
    for (const door of pass.doorRanges) renderPass.drawIndexed(door.count, 1, pass.openDoors.has(door.id) ? door.openStart : door.closedStart);
    if (viewMode !== 'pov' && pass.indexCount > pass.povIndexCount) renderPass.drawIndexed(pass.indexCount - pass.povIndexCount, 1, pass.povIndexCount);
  } else renderPass.drawIndexed(viewMode === 'pov' ? pass.povIndexCount : pass.indexCount);
  renderPass.end();
  device.queue.submit([encoder.finish()]);
}
