/// <reference types="@webgpu/types" />
// Step 5 (Option A) clear-color pass runtime for packages/renderer-webgpu.
// Creates the pipeline for world.surface.wgsl and draws exactly one
// full-screen triangle — a static clear frame, no render loop, no scene
// geometry. Shader source is bundled as text by esbuild (see
// apps/web/build.mjs); CLEAR_COLOR must match the WGSL fragment return
// (asserted by render.passes.test.mjs / check-fixture-pack.mjs).
import shaderCode from '../shaders/world.surface.wgsl';

/** Clear color — must match `fs_main` in world.surface.wgsl. */
export const CLEAR_COLOR: GPUColorDict = { r: 0.1, g: 0.13, b: 0.2, a: 1 };

/** Pipeline descriptor fragment shared by create + tests/inspection. */
export const CLEAR_PASS_NAME = 'world.surface.wgsl';

/** Build the render pipeline for the clear-color pass on `device`. */
export function createClearPass(
  device: GPUDevice,
  format: GPUTextureFormat,
): GPURenderPipeline {
  const module = device.createShaderModule({
    code: shaderCode,
    label: 'world.surface',
  });
  return device.createRenderPipeline({
    label: 'world.surface clear pass',
    layout: 'auto',
    vertex: { module, entryPoint: 'vs_main' },
    fragment: {
      module,
      entryPoint: 'fs_main',
      targets: [{ format }],
    },
    primitive: { topology: 'triangle-list' },
  });
}

/**
 * Draw the clear pass once into the canvas context's current texture and
 * submit. Single-shot: callers decide if/when to re-draw (no loop here).
 */
export function drawClearPass(
  device: GPUDevice,
  context: GPUCanvasContext,
  pipeline: GPURenderPipeline,
): void {
  const encoder = device.createCommandEncoder();
  const view = context.getCurrentTexture().createView();
  const pass = encoder.beginRenderPass({
    colorAttachments: [
      { view, loadOp: 'clear', clearValue: CLEAR_COLOR, storeOp: 'store' },
    ],
  });
  pass.setPipeline(pipeline);
  pass.draw(3);
  pass.end();
  device.queue.submit([encoder.finish()]);
}
