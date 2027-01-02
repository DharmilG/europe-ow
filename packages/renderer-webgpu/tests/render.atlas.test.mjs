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
  decodePngRgba,
} from '../src/buildings/render.atlas.ts';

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
  gutterTexels: 2, minFeatureTexels: 2, maxMipLevel: 6,
  regions: [
    { name: 'trim-brick', x: 0, y: 0, width: 64, height: 64 },
    { name: 'trim-timber', x: 128, y: 0, width: 64, height: 64 },
  ],
});

test('summarizes a valid atlas manifest', () => {
  const summary = parseAtlasMetadata(atlas(), 'retro-base');
  assert.equal(summary.atlasId, 'retro-base');
  assert.equal(summary.maxSize, 2048);
  assert.equal(summary.status, 'placeholder');
  assert.equal(summary.regionCount, 2);
  assert.deepEqual(summary.regions[1], { name: 'trim-timber', x: 128, y: 0, width: 64, height: 64 });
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
  assert.throws(() => createAtlasTexture(fake.device, summary, { width: 4, height: 4, rgba }), /exceeds atlas image/);

  assert.throws(
    () => createAtlasTexture(fake.device, summary, { width: 4096, height: 4, rgba: new Uint8Array(10) }),
    /exceeds atlas maxSize/,
  );
  assert.throws(
    () => createAtlasTexture(fake.device, summary, { width: 4, height: 4, rgba: new Uint8Array(10) }),
    /expected 64/,
  );
});

test('binds a decoded image via writeTexture with dimension guards', () => {
  const fake = fakeDevice();
  const summary = parseAtlasMetadata(atlas());
  const rgba = new Uint8Array(2048 * 2048 * 4);
  const binding = createAtlasTextureFromImage(fake.device, summary, { width: 2048, height: 2048, rgba });
  assert.equal(binding.mode, 'image');
  assert.equal(binding.atlasId, 'retro-base');
  const write = fake.writes.find((w) => w.kind === 'writeTexture');
  assert.deepEqual(write.args[3], { width: 2048, height: 2048 });
  const mipWrites = fake.writes.filter(w => w.kind === "writeTexture");
  assert.equal(mipWrites.length, 7);
  assert.deepEqual(mipWrites.at(-1).args[3], {width:32,height:32});

  assert.throws(
    () => createAtlasTextureFromImage(fake.device, summary, { width: 4096, height: 16, rgba: new Uint8Array(16) }),
    /exceeds atlas maxSize/,
  );
  assert.throws(
    () => createAtlasTextureFromImage(fake.device, summary, { width: 100, height: 64, rgba: new Uint8Array(100 * 64 * 4) }),
    /trim-timber exceeds atlas image/,
  );
  assert.throws(
    () => createAtlasTextureFromImage(fake.device, summary, { width: 128, height: 64, rgba: new Uint8Array(10) }),
    /expected 32768/,
  );
});

test('decodeAtlasImage inflates the committed PNG and guards HTTP/stream failures', async () => {
  const pngBytes = await readFile(new URL('../../../assets/textures/retro-base.png', import.meta.url));
  const okFetch = async () => ({
    ok: true,
    status: 200,
    arrayBuffer: async () => Uint8Array.from(pngBytes).buffer,
  });
  const image = await decodeAtlasImage('https://example.invalid/retro-base.png', okFetch);
  assert.equal(image.width, 2048);
  assert.equal(image.height, 2048);
  assert.equal(image.rgba.length, 2048 * 2048 * 4);
  const px = (x, y) => [...image.rgba.subarray((y * 2048 + x) * 4, (y * 2048 + x) * 4 + 4)];
  assert.equal(px(8, 4)[3], 255); // inside trim-brick: opaque
  assert.equal(px(136, 10)[3], 255); // interior timber seam
  assert.deepEqual(px(500, 500), [0, 0, 0, 0]); // outside regions: transparent
  const metadata = JSON.parse(await readFile(new URL('../../../assets/textures/retro-base.atlas.json', import.meta.url), 'utf8'));
  for (const region of metadata.regions) {
    for (let y = region.y; y < region.y + region.height; y++) {
      assert.deepEqual(px(region.x, y), px(region.x + 2, y));
      assert.deepEqual(px(region.x + region.width - 1, y), px(region.x + region.width - 3, y));
    }
    for (let x = region.x; x < region.x + region.width; x++) {
      assert.deepEqual(px(x, region.y), px(x, region.y + 2));
      assert.deepEqual(px(x, region.y + region.height - 1), px(x, region.y + region.height - 3));
    }
  }
  const signBackgrounds = [768, 896, 1024].map(x => px(x + 6, 10));
  assert.equal(new Set(signBackgrounds.map(color => color.join(','))).size, 3);
  for (const x of [768, 896, 1024]) {
    assert.equal(px(x, 20)[3], 255);
    assert.ok(Array.from({ length: 60 }, (_, i) => px(x + i + 2, 22)).some(color => color.join(',') === '242,230,207,255'));
  }

  assert.equal(px(1156, 10)[3], 255); // shutter panel
  assert.notDeepEqual(px(1156, 10), px(1174, 10));
  for (const x of [512, 1280]) {
    for (let i=2;i<62;i++) {
      assert.deepEqual(px(x+2,i),px(x+61,i));
      assert.deepEqual(px(x+i,2),px(x+i,61));
    }
  }
  const waterLut = JSON.parse(await readFile(new URL('../../../assets/textures/water-retro.lut.json', import.meta.url), 'utf8'));
  const rippleColors = new Set();
  for (let y = 0; y < 64; y++) for (let x = 1280; x < 1344; x++) {
    const rgba = px(x, y);
    assert.equal(rgba[3], 255);
    rippleColors.add('#' + rgba.slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join(''));
  }
  assert.deepEqual([...rippleColors].sort(), [...waterLut.colors].sort());


  const missingFetch = async () => ({ ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) });
  await assert.rejects(
    () => decodeAtlasImage('https://example.invalid/nope.png', missingFetch),
    /HTTP 404/,
  );
  await assert.rejects(
    () => decodeAtlasImage('https://example.invalid/retro-base.png', okFetch, null),
    /DecompressionStream unavailable/,
  );
});

test('decodePngRgba rejects bad signatures and truncated data', async () => {
  await assert.rejects(() => decodePngRgba(new Uint8Array([1, 2, 3, 4])), /not a PNG/);
  const pngBytes = await readFile(new URL('../../../assets/textures/retro-base.png', import.meta.url));
  await assert.rejects(
    () => decodePngRgba(Uint8Array.from(pngBytes.subarray(0, 100))),
    /truncated/,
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

test('Broglie cells are registered, periodic where declared and upload seven isolated levels',async()=>{
 const metadata=JSON.parse(await readFile(new URL('../../../assets/textures/retro-base.atlas.json',import.meta.url),'utf8'));
 const summary=parseAtlasMetadata(metadata);assert.equal(summary.regionCount,23);
 for(const name of ['sandstone-vosges','stone-limestone','plaster-alsace-ochre','plaster-alsace-cream','roof-mansard-slate','paver-broglie','cobble-tram','rail-grooved','chalet-wood','chalet-trim'])assert.ok(summary.regions.some(r=>r.name===name));
 const image=await decodePngRgba(await readFile(new URL('../../../assets/textures/retro-base.png',import.meta.url)));
 const fake=fakeDevice();createAtlasTextureFromImage(fake.device,summary,image);
 const writes=fake.writes.filter(w=>w.kind==='writeTexture');assert.equal(writes.length,7);
 const last=writes.at(-1).args[1];for(const r of summary.regions){const i=((r.y/64)*32+r.x/64)*4;assert.equal(last[i+3],255);assert.equal(last[i+7],0);}
});
