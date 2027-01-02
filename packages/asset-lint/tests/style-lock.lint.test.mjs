import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  checkStyleLock,
  findMissingLuts,
  checkLutEntry,
  checkAtlasEntry,
} from '../src/style-lock.lint.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const texturesDir = join(root, 'assets', 'textures');

test('committed assets/style-lock.json passes structural checks', async () => {
  const lock = JSON.parse(await readFile(join(root, 'assets', 'style-lock.json'), 'utf8'));
  assert.deepEqual(checkStyleLock(lock), []);
});

test('all referenced LUT placeholders exist', async () => {
  const lock = JSON.parse(await readFile(join(root, 'assets', 'style-lock.json'), 'utf8'));
  assert.deepEqual(await findMissingLuts(lock, texturesDir), []);
});

test('committed texture starter entries pass real-field checks', async () => {
  const lock = JSON.parse(await readFile(join(root, 'assets', 'style-lock.json'), 'utf8'));
  const retroLut = JSON.parse(await readFile(join(texturesDir, 'retro-base.lut.json'), 'utf8'));
  assert.deepEqual(
    checkLutEntry(retroLut, { expectedId: 'retro-base', maxColors: lock.palette.maxColorsPerAtlas }),
    [],
  );
  const waterLut = JSON.parse(await readFile(join(texturesDir, 'water-retro.lut.json'), 'utf8'));
  assert.deepEqual(checkLutEntry(waterLut, { expectedId: 'water-retro' }), []);
  const atlas = JSON.parse(await readFile(join(texturesDir, 'retro-base.atlas.json'), 'utf8'));
  assert.deepEqual(checkAtlasEntry(atlas, { expectedId: 'retro-base' }), []);
});

test('checkLutEntry/checkAtlasEntry reject malformed entries', () => {
  assert.ok(checkLutEntry({ type: 'lut', id: 'x', colors: [] }, { expectedId: 'x' }).length > 0);
  assert.ok(checkLutEntry({ type: 'lut', id: 'x', colors: ['red'] }, { expectedId: 'x' }).length > 0);
  assert.ok(
    checkLutEntry({ type: 'lut', id: 'y', colors: ['#000000'] }, { expectedId: 'x' }).length > 0,
  );
  const badAtlas = {
    type: 'atlas',
    id: 'a',
    maxSize: 128,
    regions: [
      { name: 'r', x: 0, y: 0, width: 64, height: 64 },
      { name: 'r', x: 100, y: 0, width: 64, height: 64 },
    ],
  };
  const errors = checkAtlasEntry(badAtlas, { expectedId: 'a' });
  assert.ok(errors.some((e) => e.includes('duplicate')));
  assert.ok(errors.some((e) => e.includes('exceeds')));
});

test('checkStyleLock reports missing sections and bad bounds', () => {
  assert.match(checkStyleLock({}).join(' '), /missing section/);
  const bad = {
    texelDensity: { min: 64, max: 8 },
    triBudgets: { building: -1 },
    palette: { lutIds: [] },
    stateParams: {},
  };
  const errors = checkStyleLock(bad);
  assert.ok(errors.some((e) => e.includes('texelDensity')));
  assert.ok(errors.some((e) => e.includes('triBudgets.building')));
  assert.ok(errors.some((e) => e.includes('stateParams.water')));
});

 test('every atlas cell must have isolated aligned gutters and quantized pixels', async () => {
  const atlas = JSON.parse(await readFile(join(texturesDir, 'retro-base.atlas.json'), 'utf8'));
  const shared = structuredClone(atlas); shared.regions[1].x = 64;
  assert.match(checkAtlasEntry(shared).join(' '), /share edges/);
  const thin = structuredClone(atlas); thin.gutterTexels = 1;
  assert.match(checkAtlasEntry(thin).join(' '), /two-texel gutter/);
  const { atlasGutterErrors } = await import('../../renderer-webgpu/src/buildings/render.atlas-uv.mjs');
  const pixels = new Uint8Array(64 * 64 * 4); pixels[0] = 255;
  assert.match(atlasGutterErrors([atlas.regions[0]],64,64,pixels).join(' '), /non-extruded/);
  pixels[0] = 0; pixels[(10*64+10)*4] = 255;
  assert.match(atlasGutterErrors([atlas.regions[0]],64,64,pixels).join(' '), /feature grid/);
});

test('declared tileable cells reject discontinuous source edges',async()=>{const {atlasGutterErrors}=await import('../../renderer-webgpu/src/buildings/render.atlas-uv.mjs');const p=new Uint8Array(64*64*4);for(let y=0;y<64;y++)for(let x=0;x<4;x++)p[(y*64+x)*4]=255;assert.match(atlasGutterErrors([{name:'paver',x:0,y:0,width:64,height:64,tileable:true}],64,64,p).join(' '),/non-periodic/);});
