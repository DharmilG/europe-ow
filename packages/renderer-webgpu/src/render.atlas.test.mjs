import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  parseAtlasMetadata,
  loadAtlasMetadata,
  createAtlasTexture,
  createAtlasTextureFromImage,
  createPlaceholderAtlasTexture,
  destroyAtlasTexture,
  decodeAtlasImage,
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
      copyExternalImageToTexture(...args) {
        writes.push({ kind: 'copyExternalImageToTexture', args });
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

test('binds a decoded image via copyExternalImageToTexture with dimension guards', () => {
  const fake = fakeDevice();
  const summary = parseAtlasMetadata(atlas());
  const binding = createAtlasTextureFromImage(fake.device, summary, { width: 2048, height: 2048 });
  assert.equal(binding.mode, 'image');
  assert.equal(binding.atlasId, 'retro-base');
  const copy = fake.writes.find((w) => w.kind === 'copyExternalImageToTexture');
  assert.deepEqual(copy.args[2], [2048, 2048]);

  assert.throws(
    () => createAtlasTextureFromImage(fake.device, summary, { width: 4096, height: 16 }),
    /exceeds atlas maxSize/,
  );
  assert.throws(
    () => createAtlasTextureFromImage(fake.device, summary, { width: 100, height: 64 }),
    /trim-timber exceeds atlas image/,
  );
});

test('decodeAtlasImage guards createImageBitmap and HTTP failures', async () => {
  const fakeBitmap = { width: 2048, height: 2048 };
  const okFetch = async () => ({ ok: true, status: 200, blob: async () => ({ kind: 'blob' }) });
  const previous = globalThis.createImageBitmap;
  globalThis.createImageBitmap = async () => fakeBitmap;
  try {
    assert.equal(await decodeAtlasImage('https://example.invalid/atlas.png', okFetch), fakeBitmap);
  } finally {
    if (previous === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = previous;
  }

  const missingFetch = async () => ({ ok: false, status: 404, blob: async () => ({}) });
  globalThis.createImageBitmap = async () => fakeBitmap;
  try {
    await assert.rejects(
      () => decodeAtlasImage('https://example.invalid/nope.png', missingFetch),
      /HTTP 404/,
    );
  } finally {
    delete globalThis.createImageBitmap;
  }
  await assert.rejects(
    () => decodeAtlasImage('https://example.invalid/atlas.png', okFetch),
    /createImageBitmap unavailable/,
  );
});

test('committed retro-base.png is a PNG matching the atlas metadata', async () => {
  const png = await readFile(new URL('../../../assets/textures/retro-base.png', import.meta.url));
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.toString('ascii', 12, 16), 'IHDR');
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const summary = parseAtlasMetadata(atlas());
  assert.equal(width, summary.maxSize);
  assert.equal(height, summary.maxSize);
  assert.equal(png[24], 8);
  assert.equal(png[25], 6);
});
