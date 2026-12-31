import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { ABI_VERSION } from '../src/sim.types.mjs';

const execFileAsync = promisify(execFile);
const srcDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');

test('ABI source contract: extern "C" export wired to kAbiVersion', async () => {
  const header = await readFile(join(srcDir, 'sim.abi.h'), 'utf8');
  const impl = await readFile(join(srcDir, 'sim.abi.cpp'), 'utf8');
  assert.match(header, /extern\s+"C"/);
  assert.match(header, /erw_abi_version\s*\(\s*(void)?\s*\)/);
  assert.match(header, /__EMSCRIPTEN__/);
  assert.match(header, /EMSCRIPTEN_KEEPALIVE/);
  assert.match(impl, /return\s+erw::engine::kAbiVersion\s*;/);
  // Regression (CI-caught): the TU must include the header defining
  // kAbiVersion, or native/em++ compilation fails with 'erw' undeclared.
  assert.match(impl, /#include\s+"sim\.types\.h"/);
});

// Resolve an em++ executable when the Emscripten SDK is activated
// (engine-core CI does this; plain `npm test` usually has no SDK, in
// which case the WASM execution test below skips gracefully).
function findEmxx() {
  for (const candidate of ['em++', 'em++.bat', 'em++.ps1']) {
    const probe = spawnSync(candidate, ['--version'], { encoding: 'utf8' });
    if (probe.status === 0) return candidate;
  }
  return null;
}
const emxx = findEmxx();

test(
  'emscripten build exports erw_abi_version callable from Node',
  { skip: emxx ? false : 'em++ not available (activate emsdk to run)', timeout: 300000 },
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'erw-abi-'));
    try {
      const out = join(dir, 'erw-abi.mjs');
      await execFileAsync(emxx, [
        '-std=c++20',
        join(srcDir, 'sim.types.cpp'),
        join(srcDir, 'sim.abi.cpp'),
        '-sMODULARIZE=1',
        '-sEXPORTED_FUNCTIONS=["_erw_abi_version"]',
        '-sENVIRONMENT=node',
        '-o', out,
      ], { timeout: 240000 });
      const mod = await import(pathToFileURL(out).href);
      const factory = mod.default ?? mod;
      const instance = await factory();
      // Emscripten exposes C exports under leading-underscore names on
      // the Module instance (ci-caught: unprefixed lookup is undefined).
      const exported = instance.erw_abi_version ?? instance._erw_abi_version;
      assert.equal(typeof exported, 'function', 'erw_abi_version export missing on Module instance');
      assert.equal(exported(), ABI_VERSION);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
);
