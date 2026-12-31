import { test } from 'node:test';
import assert from 'node:assert/strict';
import { probeWebGpu, fallbackMessage } from '../src/core/render.device.mjs';

const fakeDevice = { label: 'fake-device' };
const fakeGpuReady = {
  requestAdapter: async () => ({
    info: { vendor: 'test-vendor', architecture: 'fake', device: 'dev0', description: 'Fake Adapter' },
    requestDevice: async () => fakeDevice,
  }),
};

test('missing navigator.gpu → unsupported + fallback message', async () => {
  const result = await probeWebGpu(undefined);
  assert.equal(result.state, 'unsupported');
  assert.equal(result.device, null);
  assert.match(fallbackMessage(result), /not available/);
});

test('null adapter → no-adapter + fallback message', async () => {
  const result = await probeWebGpu({ requestAdapter: async () => null });
  assert.equal(result.state, 'no-adapter');
  assert.match(fallbackMessage(result), /No WebGPU adapter/);
});

test('adapter + device → ready, info normalized, no fallback message', async () => {
  const result = await probeWebGpu(fakeGpuReady);
  assert.equal(result.state, 'ready');
  assert.equal(result.device, fakeDevice);
  assert.equal(result.adapterInfo.vendor, 'test-vendor');
  assert.equal(result.adapterInfo.description, 'Fake Adapter');
  assert.equal(fallbackMessage(result), null);
});

test('stalled adapter request → timed-out error fallback (never hangs)', async () => {
  const result = await probeWebGpu(
    { requestAdapter: () => new Promise(() => {}) }, // never settles
    20,
  );
  assert.equal(result.state, 'error');
  assert.match(result.errorMessage, /timed out after 20ms/);
  assert.match(fallbackMessage(result), /probe failed \(timed out/);
});

test('requestAdapter throwing → error state, never throws', async () => {
  const result = await probeWebGpu({
    requestAdapter: async () => { throw new Error('boom'); },
  });
  assert.equal(result.state, 'error');
  assert.match(result.errorMessage, /boom/);
  assert.match(fallbackMessage(result), /probe failed \(boom\)/);
});
