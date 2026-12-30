// Step 3 WebGPU capability & pass-descriptor stubs for
// packages/renderer-webgpu. Pure types + pure helpers: no GPU device is
// requested here (that lands with the renderer bootstrap in Step 4).
//
// Deliberately dependency-free: @webgpu/types is not installed yet, so the
// capability surface is described structurally. When the types package
// lands, these interfaces become aliases/constraints over GPUAdapterInfo
// rather than parallel definitions — keep field names aligned with the
// WebGPU spec (vendor/architecture/device/description).

export interface WebGpuAdapterInfoLike {
  vendor?: string;
  architecture?: string;
  device?: string;
  description?: string;
}

/** Result of probing adapter capabilities (all optional until a device exists). */
export interface CapabilityProbe {
  adapterInfo: WebGpuAdapterInfoLike | null;
  /** True when the adapter advertises float32-filterable textures. */
  float32Filterable?: boolean;
}

export type PassStage = 'surface' | 'particle' | 'compute';

/** One WGSL pass: `<effect>.<stage>.wgsl` (rules.md §3). */
export interface PassDescriptor {
  name: string;
  stage: PassStage;
}

/** WGSL pass file naming rule, shared with render.types.mjs. */
export const WGSL_PASS_PATTERN: RegExp = /^[a-z]+\.[a-z]+\.wgsl$/;

/** Planned first passes (mirrors PLANNED_PASSES in render.types.mjs). */
export const DEFAULT_PASS_DESCRIPTORS: readonly PassDescriptor[] = [
  { name: 'world.surface.wgsl', stage: 'surface' },
  { name: 'building.surface.wgsl', stage: 'surface' },
  { name: 'water.surface.wgsl', stage: 'surface' },
  { name: 'weather.particle.wgsl', stage: 'particle' },
  { name: 'crowd.surface.wgsl', stage: 'surface' },
];

/**
 * Normalize an unknown adapter-info-like object to the structural subset
 * we consume. Non-object input yields an empty probe (never throws).
 */
export function normalizeAdapterInfo(raw: unknown): CapabilityProbe {
  if (typeof raw !== 'object' || raw === null) {
    return { adapterInfo: null };
  }
  const record = raw as Record<string, unknown>;
  const pick = (key: string): string | undefined =>
    typeof record[key] === 'string' ? (record[key] as string) : undefined;
  return {
    adapterInfo: {
      vendor: pick('vendor'),
      architecture: pick('architecture'),
      device: pick('device'),
      description: pick('description'),
    },
  };
}

/** @returns human-readable problems (empty array = valid descriptor). */
export function validatePassDescriptor(descriptor: PassDescriptor): string[] {
  const errors: string[] = [];
  if (!WGSL_PASS_PATTERN.test(descriptor.name)) {
    errors.push(`pass name must match <effect>.<stage>.wgsl: ${descriptor.name}`);
  }
  if (descriptor.name.endsWith('.particle.wgsl') && descriptor.stage !== 'particle') {
    errors.push(`particle pass must declare stage "particle": ${descriptor.name}`);
  }
  if (descriptor.name.endsWith('.surface.wgsl') && descriptor.stage !== 'surface') {
    errors.push(`surface pass must declare stage "surface": ${descriptor.name}`);
  }
  return errors;
}
