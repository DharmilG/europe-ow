/// <reference types="@webgpu/types" />
// Type declarations for render.device.mjs (runtime probe). Kept in sync
// with the .mjs exports by tools/scripts/check-fixture-pack.mjs.
import type { WebGpuAdapterInfoLike } from './render.capability.js';

export type ProbeState = 'ready' | 'no-adapter' | 'unsupported' | 'error';

export interface DeviceProbeResult {
  state: ProbeState;
  adapterInfo: WebGpuAdapterInfoLike | null;
  device: GPUDevice | null;
  errorMessage?: string;
}

/** Default adapter/device acquisition budget for probeWebGpu, in ms. */
export declare const DEFAULT_PROBE_TIMEOUT_MS: number;

/** Probe WebGPU via an injectable `navigator.gpu`-like object. Never throws; stalls degrade to the `error` state after `timeoutMs`. */
export declare function probeWebGpu(
  gpu: GPU | undefined | null,
  timeoutMs?: number,
): Promise<DeviceProbeResult>;

/** Fallback wording for non-ready states; null when ready. */
export declare function fallbackMessage(result: DeviceProbeResult): string | null;
