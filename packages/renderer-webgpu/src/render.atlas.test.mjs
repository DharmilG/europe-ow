import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseAtlasMetadata,
  loadAtlasMetadata,
  createAtlasTexture,
  createPlaceholderAtlasTexture,
  destroyAtlasTexture,
} from './render.atlas.ts';

globalThis.GPUTextureUsage = { TEXTURE_BINDING: 4, COPY_DST: 8 };

function fakeDevice() {
  const writes = [];
  let destroyed = 0;
  const device = {
    createTexture(desc) {
      writes.push({ kind: 'createTexture', desc });
      return {
        width: desc.size[0],
        height: desc.size[1],
        createView: () => ({ kind: 'view' }),
        destroy() {
          destroyed++;
        },
      };
    },
    createSampler(desc) {
      writes.push({ kind: 'createSampler', desc });
      return { kind: 'sampler' };
    },
    queue: {
      writeTexture(...args) {
        writes.push({ kind: 'writeTexture', args });
      },
    },
  };
  return { device, writes, get destroyed() { return destroyed; } };
}

const atlas = () => ({
  id: 'retro-base',
  type: 'atlas',
  status: 'placeholder',
  maxSize: 2048,
  regions: [
    { name: 'trim-brick', x: 0, y: 0, width: 64, height: 64 },
    { name: 'trim-timber', x: 64, y: 0, width: 64, height: 64 },
  ],
});

test('summarizes a valid atlas manifest', () => {
  const summary = parseAtlasMetadata(atlas(), 'retro-base');
  assert.equal(summary.atlasId, 'retro-base');
  assert.equal(summary.maxSize, 2048);
  assert.equal(summary.status, 'placeholder');
  assert.equal(summary.regionCount, 2);
  assert.deepEqual(summary.regions[1], { name: 'trim-timber', x: 64, y: 0, width: 64, height: 64 });
});

test('rejects atlas invariant breaks loudly', () => {
  const badType = atlas();
  badType.type = 'lut';
  assert.throws(() => parseAtlasMetadata(badType), /type must be "atlas"/);

  assert.throws(() => parseAtlasMetadata(atlas(), 'other-atlas'), /filename stem/);

  const badSize = atlas();
  badSize.maxSize = 0;
  assert.throws(() => parseAtlasMetadata(badSize), /maxSize/);

  const duplicate = atlas();
  duplicate.regions[1].name = 'trim-brick';
  assert.throws(() => parseAtlasMetadata(duplicate), /duplicate region name/);

  const overflow = atlas();
  overflow.regions[0].x = 2048 - 32;
  assert.throws(() => parseAtlasMetadata(overflow), /exceeds maxSize/);

  const unnamed = atlas();
  delete unnamed.regions[0].name;
  assert.throws(() => parseAtlasMetadata(unnamed), /missing a name/);
});

test('loadAtlasMetadata fetches and validates through an injected fetch', async () => {
  const okFetch = async () => ({ ok: true, status: 200, json: async () => atlas() });
  const summary = await loadAtlasMetadata('https://example.invalid/retro-base.atlas.json', okFetch, 'retro-base');
  assert.equal(summary.atlasId, 'retro-base');

  const missingFetch = async () => ({ ok: false, status: 404, json: async () => ({}) });
  await assert.rejects(
    () => loadAtlasMetadata('https://example.invalid/nope.json', missingFetch),
    /HTTP 404/,
  );
});

test('placeholder fallback uploads a 1x1 white texel without fabricating art', () => {
  const fake = fakeDevice();
  const binding = createPlaceholderAtlasTexture(fake.device);
  assert.equal(binding.mode, 'placeholder-fallback');
  assert.equal(binding.atlasId, 'placeholder-fallback');
  const write = fake.writes.find((w) => w.kind === 'writeTexture');
  assert.deepEqual([...write.args[1]], [255, 255, 255, 255]);
  assert.deepEqual(write.args[3], { width: 1, height: 1 });

  const summary = parseAtlasMetadata(atlas());
  const bound = createAtlasTexture(fake.device, summary);
  assert.equal(bound.mode, 'placeholder-fallback');
  assert.equal(bound.atlasId, 'retro-base');

  destroyAtlasTexture(bound);
  assert.equal(fake.destroyed, 1);
});

test('image uploads are validated against maxSize and rgba length', () => {
  const fake = fakeDevice();
  const summary = parseAtlasMetadata(atlas());
  const rgba = new Uint8Array(4 * 4 * 4);
  const binding = createAtlasTexture(fake.device, summary, { width: 4, height: 4, rgba });
  assert.equal(binding.mode, 'image');
  assert.equal(binding.atlasId, 'retro-base');

  assert.throws(
    () => createAtlasTexture(fake.device, summary, { width: 4096, height: 4, rgba: new Uint8Array(10) }),
    /exceeds atlas maxSize/,
  );
  assert.throws(
    () => createAtlasTexture(fake.device, summary, { width: 4, height: 4, rgba: new Uint8Array(10) }),
    /expected 64/,
  );
});
