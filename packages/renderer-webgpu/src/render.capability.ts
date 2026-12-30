export interface WebGpuAdapterInfoLike {
  vendor?: string;
  architecture?: string;
  device?: string;
  description?: string;
}

export interface CapabilityProbe {
  adapterInfo: WebGpuAdapterInfoLike | null;
  float32Filterable?: boolean;
}

export type PassStage = 'surface' | 'particle' | 'compute';

export interface PassDescriptor {
  name: string;
  stage: PassStage;
}

export const WGSL_PASS_PATTERN: RegExp = /^[a-z]+\.[a-z]+\.wgsl$/;

export const DEFAULT_PASS_DESCRIPTORS: readonly PassDescriptor[] = [
  { name: 'world.surface.wgsl', stage: 'surface' },
  { name: 'building.surface.wgsl', stage: 'surface' },
  { name: 'water.surface.wgsl', stage: 'surface' },
  { name: 'weather.particle.wgsl', stage: 'particle' },
  { name: 'crowd.surface.wgsl', stage: 'surface' },
];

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
