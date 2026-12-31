import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAtlasMetadata, loadAtlasMetadata } from './render.atlas.ts';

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
