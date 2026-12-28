// Step 5 (Option A) runtime WebGPU adapter/device probe for
// packages/renderer-webgpu. Plain ESM + JSDoc so node:test (CI Node 20)
// can execute it; TS consumers use render.device.d.mts declarations.
// The `gpu` argument is injectable so tests use fakes — production code
// passes `navigator.gpu` (see apps/web/src/main.ts).

/**
 * @typedef {'ready' | 'no-adapter' | 'unsupported' | 'error'} ProbeState
 * @typedef {{ vendor?: string, architecture?: string, device?: string, description?: string }} AdapterInfoLike
 * @typedef {{ state: ProbeState, adapterInfo: AdapterInfoLike | null, device: object | null, errorMessage?: string }} DeviceProbeResult
 */

/** @param {unknown} adapter @returns {AdapterInfoLike | null} */
function readAdapterInfo(adapter) {
  if (typeof adapter !== 'object' || adapter === null) return null;
  const info = adapter.info;
  if (typeof info !== 'object' || info === null) return {};
  const pick = (key) => (typeof info[key] === 'string' ? info[key] : undefined);
  return {
    vendor: pick('vendor'),
    architecture: pick('architecture'),
    device: pick('device'),
    description: pick('description'),
  };
}

/** Default budget for adapter+device acquisition before degrading. */
export const DEFAULT_PROBE_TIMEOUT_MS = 2500;

/**
 * Probe WebGPU: unsupported → no-adapter → ready (adapter + device
 * acquired). Never throws; failures are reported via the result state.
 * Adapter/device requests are raced against a timeout because they can
 * stall indefinitely in GPU-less/headless environments (observed in
 * headless Edge) — a stall degrades to the `error` fallback state.
 *
 * @param {object | undefined | null} gpu the `navigator.gpu` object
 * @param {number} [timeoutMs] acquisition budget (tests pass small values)
 * @returns {Promise<DeviceProbeResult>}
 */
export async function probeWebGpu(gpu, timeoutMs = DEFAULT_PROBE_TIMEOUT_MS) {
  if (!gpu || typeof gpu.requestAdapter !== 'function') {
    return { state: 'unsupported', adapterInfo: null, device: null };
  }
  const acquire = (async () => {
    try {
      const adapter = await gpu.requestAdapter();
      if (!adapter) {
        return { state: 'no-adapter', adapterInfo: null, device: null };
      }
      const adapterInfo = readAdapterInfo(adapter);
      const device = await adapter.requestDevice();
      return { state: 'ready', adapterInfo, device: device ?? null };
    } catch (error) {
      return {
        state: 'error',
        adapterInfo: null,
        device: null,
        errorMessage: error instanceof Error ? error.message : String(error),
      };
    }
  })();
  let timer;
  const timedOut = new Promise((resolve) => {
    timer = setTimeout(
      () => resolve({
        state: 'error',
        adapterInfo: null,
        device: null,
        errorMessage: `timed out after ${timeoutMs}ms waiting for adapter/device`,
      }),
      timeoutMs,
    );
  });
  try {
    return await Promise.race([acquire, timedOut]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Human-readable fallback message for non-ready states, else null.
 * This is the single source of fallback wording for the slice page.
 *
 * @param {DeviceProbeResult} result
 * @returns {string | null}
 */
export function fallbackMessage(result) {
  switch (result.state) {
    case 'ready':
      return null;
    case 'unsupported':
      return 'WebGPU is not available in this browser — showing the shell without GPU rendering.';
    case 'no-adapter':
      return 'No WebGPU adapter is available on this device — showing the shell without GPU rendering.';
    case 'error':
      return `WebGPU probe failed (${result.errorMessage ?? 'unknown error'}) — showing the shell without GPU rendering.`;
    default:
      return 'WebGPU state unknown — showing the shell without GPU rendering.';
  }
}
