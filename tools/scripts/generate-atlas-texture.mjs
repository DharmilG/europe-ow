#!/usr/bin/env node
// Deterministic retro-base atlas texture: paints the regions declared in
// assets/textures/retro-base.atlas.json (brick courses, timber planks) in
// the retro-base LUT palette tones. Outside regions stays transparent.
import { deflateSync } from 'node:zlib';
import { readFile, writeFile } from 'node:fs/promises';
import { atlasSafetyErrors, ATLAS_GUTTER } from '../../packages/renderer-webgpu/src/buildings/render.atlas-uv.mjs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const atlas = JSON.parse(
  await readFile(join(root, 'assets', 'textures', 'retro-base.atlas.json'), 'utf8'),
);
const errors = atlasSafetyErrors(atlas);
if (errors.length) throw new Error(errors.join("; "));
const SIZE = atlas.maxSize;
if (!Number.isInteger(SIZE) || SIZE <= 0) throw new Error(`atlas maxSize invalid: ${SIZE}`);

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const BRICK_A = hex('#a97c50');
const BRICK_B = hex('#8f6844');
const BRICK_DARK = hex('#6b4f3a');
const MORTAR = hex('#d9c9a8');
const TIMBER_A = hex('#6b4f3a');
const TIMBER_B = hex('#7d5a40');
const TIMBER_SEAM = hex('#3a2e39');

const pixels = new Uint8Array(SIZE * SIZE * 4); // transparent black outside regions
function setPx(x, y, [r, g, b]) {
  const i = (y * SIZE + x) * 4;
  pixels[i] = r;
  pixels[i + 1] = g;
  pixels[i + 2] = b;
  pixels[i + 3] = 255;
}

function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function paintBrick(region) {
  const courseH = 8;
  const brickW = 16;
  for (let y = region.y; y < region.y + region.height; y++) {
    const row = Math.floor((y - region.y) / courseH);
    const inMortarRow = (y - region.y) % courseH >= courseH - 2;
    const offset = row % 2 === 0 ? 0 : brickW / 2;
    for (let x = region.x; x < region.x + region.width; x++) {
      const brickIndex = Math.floor((x - region.x + offset) / brickW);
      const inJoint = (x - region.x + offset) % brickW < 2;
      if (inMortarRow || inJoint) {
        setPx(x, y, MORTAR);
      } else {
        const shade = hash2(brickIndex * 7 + 1, row * 13 + 5);
        setPx(x, y, shade < 0.18 ? BRICK_DARK : brickIndex % 2 === 0 ? BRICK_A : BRICK_B);
      }
    }
  }
}

function paintTimber(region) {
  const plankW = 8;
  for (let y = region.y; y < region.y + region.height; y++) {
    for (let x = region.x; x < region.x + region.width; x++) {
      const plank = Math.floor((x - region.x) / plankW);
      const inSeam = (x - region.x) % plankW < 2;
      if (inSeam) {
        setPx(x, y, TIMBER_SEAM);
      } else {
        const grain = hash2(plank * 31 + 3, Math.floor(y / 4) * 3 + Math.floor((x % plankW) / 2) * 101);
        setPx(x, y, grain < 0.08 ? TIMBER_SEAM : plank % 2 === 0 ? TIMBER_A : TIMBER_B);
      }
    }
  }
}

function paintPlaster(region) {
  const a = hex('#efe2c6');
  const b = hex('#e3d1ac');
  for (let y = region.y; y < region.y + region.height; y++) {
    for (let x = region.x; x < region.x + region.width; x++) {
      setPx(x, y, hash2(Math.floor(x / 4) * 3, Math.floor(y / 4) * 5) < 0.35 ? b : a);
    }
  }
}

function paintTerracotta(region) {
  const a = hex('#b8563a');
  const b = hex('#9c442c');
  const seam = hex('#5c2618');
  for (let y = region.y; y < region.y + region.height; y++) {
    const row = Math.floor((y - region.y) / 8);
    const inRow = (y - region.y) % 8 >= 6;
    const off = (row % 2) * 4;
    for (let x = region.x; x < region.x + region.width; x++) {
      const col = (x - region.x + off) % 8;
      setPx(x, y, inRow || col < 2 ? seam : hash2(Math.floor(x / 2), row * 17) < 0.45 ? b : a);
    }
  }
}

function paintCobble(region) {
  const a = hex('#8b8378');
  const b = hex('#76726c');
  const joint = hex('#4a4642');
  // The guarded 60px interior repeats six ten-texel courses and five
  // twelve-texel stones. Duplicate the end blocks at the tile seam.
  for (let y = region.y; y < region.y + region.height; y++) {
    const localY = Math.max(0, Math.min(58, y - region.y - 2));
    const v = localY >= 58 ? 0 : localY;
    const row = Math.floor(v / 10);
    for (let x = region.x; x < region.x + region.width; x++) {
      const localX = Math.max(0, Math.min(58, x - region.x - 2));
      const u = localX >= 58 ? 0 : localX;
      const column = Math.floor((u + row % 2 * 6) / 12);
      const inJoint = v % 10 < 2 || (u + row % 2 * 6) % 12 < 2;
      setPx(x, y, inJoint ? joint : hash2(column, row) < 0.5 ? a : b);
    }
  }
}

function paintAwning(region) {
  const red = hex('#c9483b');
  const cream = hex('#f2e6cf');
  for (let y = region.y; y < region.y + region.height; y++) {
    for (let x = region.x; x < region.x + region.width; x++) {
      const stripe = Math.floor((x - region.x) / 8) % 2 === 0;
      setPx(x, y, stripe ? red : cream);
    }
  }
}

// A compact 3x5 alphabet uses 2x6 texel strokes. Seven letters fit a
// 60px guarded region without relying on one-pixel horizontal strokes.
const glyphs = {
  C: [3,4,4,4,3], H: [5,5,7,5,5], S: [3,4,2,1,6], D: [6,5,5,5,6], M: [5,7,7,5,5], A: [2,5,7,5,5], B: [6,5,6,5,6], E: [7,4,6,4,7], I: [7,2,2,2,7],
  K: [5,5,6,5,5], L: [4,4,4,4,7], N: [5,7,7,7,5], R: [6,5,6,5,5],
  T: [7,2,2,2,2], W: [5,5,7,7,5], Y: [5,5,2,2,2], Z: [7,1,2,4,7],
};
function paintSign(region, label, background) {
  const ink = hex('#f2e6cf');
  const start = Math.floor((region.width - (label.length * 8 - 2)) / 4) * 2;
  for (let y = 0; y < region.height; y++) for (let x = 0; x < region.width; x++) {
    const column = x - start;
    const glyph = glyphs[label[Math.floor(column / 8)]];
    const row = Math.floor((y - 16) / 6);
    const letter = glyph && column >= 0 && column % 8 < 6 && row >= 0 && row < 5 && (glyph[row] & (1 << (2 - Math.floor(column % 8 / 2))));
    const border = x < 4 || x >= region.width - 4 || y < 4 || y >= region.height - 4;
    setPx(region.x + x, region.y + y, letter || border ? ink : background);
  }
}

function paintWindow(region) {
  const timber = hex('#6b4f3a');
  const glass = hex('#3a4a58');
  const shutter = hex('#76726c');
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const frame = x < 3 || x > 60 || y < 3 || y > 60 || Math.abs(x - 32) < 2 || Math.abs(y - 32) < 2;
      setPx(region.x + x, region.y + y, frame ? timber : x < 13 || x > 50 ? shutter : glass);
    }
  }
}

const waterLut = JSON.parse(await readFile(join(root, 'assets', 'textures', 'water-retro.lut.json'), 'utf8'));
function paintWaterRipple(region) {
  const colors = waterLut.colors.map(hex);
  // Periodic, low-frequency elongated ripples; all texels are LUT colors.
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const u = Math.max(0, Math.min(58, x - 2)) * Math.PI * 2 / 58;
      const v = Math.max(0, Math.min(58, y - 2)) * Math.PI * 2 / 58;
      const ripple = Math.sin(3 * u + Math.sin(2 * v) * 0.9) + 0.55 * Math.sin(u - 3 * v);
      const index = ripple > 1.42 ? 3 : ripple > 0.65 ? 2 : ripple > -0.65 ? 1 : 0;
      setPx(region.x + x, region.y + y, colors[index]);
    }
  }
}

// Broad two-texel strokes, ashlar mortar and low-contrast painterly
// shading retain the PS2 silhouette at all seven texture levels.
function broglieMaterial(region, palette, mode) {
  const colors=palette.map(hex);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++) {
    const u=Math.floor(Math.max(0,Math.min(58,x-2))/2)*2;
    const v=Math.floor(Math.max(0,Math.min(58,y-2))/2)*2;
    const row=Math.floor(v/12), column=Math.floor((u+(row%2)*8)/16);
    const tone=hash2(Math.floor(u/6),Math.floor(v/6))>.55?1:0;
    let index=tone;
    if(mode==='ashlar') index=v%12<2||(u+(row%2)*8)%16<2?2:hash2(column,row)>.6?1:0;
    if(mode==='paving') index=v%10<2||(u+(Math.floor(v/10)%2)*6)%12<2?2:tone;
    if(mode==='slate') index=u%12<2||v%10<2?2:tone;
    if(mode==='wood') index=u%10<2?2:hash2(Math.floor(u/10),Math.floor(v/8))>.5?1:0;
    if(mode==='rail') index=u<10||u>48?2:u<20||u>38?1:0;
    if(mode==='festive') index=(Math.floor(u/8)%2)?1:0;
    if(mode==='window') index=u<8||u>50||v<6||v>52||Math.abs(u-30)<3||Math.abs(v-28)<3?2: v>30?1:0;
    setPx(region.x+x,region.y+y,colors[index]);
  }
}
const broglieMaterials = [
 ['sandstone-vosges',['#c98f78','#b87965','#966253'],'ashlar'],
 ['stone-limestone',['#e1c9a7','#d3b997','#a68e73'],'ashlar'],
 ['plaster-alsace-ochre',['#cda36c','#ba905e','#806044'],'plaster'],
 ['plaster-alsace-cream',['#e6d4b4','#d9c4a4','#aa947b'],'plaster'],
 ['roof-mansard-slate',['#59616b','#68717a','#3b414a'],'slate'],
 ['paver-broglie',['#b7b3aa','#a4a199','#77756e'],'paving'],
 ['cobble-tram',['#747779','#65686b','#4c4d50'],'paving'],
 ['rail-grooved',['#a9afb2','#6d747a','#373b40'],'rail'],
 ['chalet-wood',['#8c5735','#a46c43','#583b2c'],'wood'],
 ['chalet-trim',['#b44235','#eee0bd','#6b3f32'],'festive'],
 ['window-evening',['#e3a75a','#f4cf81','#503b36'],'window'],
];
const painters = new Map([
  ...broglieMaterials.map(([name,palette,mode])=>[name,region=>broglieMaterial(region,palette,mode)]),
  ['sign-market', region => {
    const ink=hex('#f2e6cf'),background=hex('#593527'),lines=['CHRIST','KINDELS','MARIK'];
    for(let y=0;y<64;y++)for(let x=0;x<64;x++){
      const line=Math.floor((y-8)/16),row=Math.floor(((y-8)%16)/2),label=lines[line];
      const col=x-(label?Math.floor((64-(label.length*8-2))/4)*2:0),glyph=label&&glyphs[label[Math.floor(col/8)]];
      const lit=glyph&&row>=0&&row<5&&col>=0&&col%8<6&&(glyph[row]&(1<<(2-Math.floor(col%8/2))));
      setPx(region.x+x,region.y+y,lit?ink:background);
    }
  }],
  ['window-shutter', paintWindow],
  ['water-ripple', paintWaterRipple],
  ['trim-brick', paintBrick],
  ['trim-timber', paintTimber],
  ['plaster-cream', paintPlaster],
  ['roof-terracotta', paintTerracotta],
  ['plaza-cobble', paintCobble],
  ['awning-striped', paintAwning],
  ['sign-bretzel', region => paintSign(region, 'BRETZEL', hex('#6b4f3a'))],
  ['sign-bakery', region => paintSign(region, 'BAKERY', hex('#8f6844'))],
  ['sign-wine', region => paintSign(region, 'WINE', hex('#3a2e39'))],
]);
for (const region of atlas.regions) {
  const paint = painters.get(region.name);
  if (!paint) throw new Error(`no painter for atlas region: ${region.name}`);
  paint(region);
  // Every procedural material lives on a two-texel source grid. This
  // also quantizes glyph strokes and palette ripples before the mip chain.
  for (let y = region.y; y < region.y + region.height; y += 2) {
    for (let x = region.x; x < region.x + region.width; x += 2) {
      const i = (y * SIZE + x) * 4;
      const color = pixels.slice(i, i + 4);
      for (const offset of [4, SIZE * 4, SIZE * 4 + 4]) pixels.set(color, i + offset);
    }
  }
  if (region.tileable) {
    for(let i=2;i<62;i++) {
      for(const x of [60,61]) {const source=((region.y+i)*SIZE+region.x+2)*4;pixels.set(pixels.subarray(source,source+4),((region.y+i)*SIZE+region.x+x)*4);}
      for(const y of [60,61]) {const source=((region.y+2)*SIZE+region.x+i)*4;pixels.set(pixels.subarray(source,source+4),((region.y+y)*SIZE+region.x+i)*4);}
    }
    // Corner is shared by both periodic edges.
    const source=((region.y+2)*SIZE+region.x+2)*4;
    for(const y of [60,61])for(const x of [60,61])pixels.set(pixels.subarray(source,source+4),((region.y+y)*SIZE+region.x+x)*4);
  }
  // Extrude the inner boundary into the reserved two-texel gutter.
  for (let y = region.y; y < region.y + region.height; y++) {
    for (let x = region.x; x < region.x + region.width; x++) {
      const innerX = Math.max(region.x + ATLAS_GUTTER, Math.min(region.x + region.width - ATLAS_GUTTER - 1, x));
      const innerY = Math.max(region.y + ATLAS_GUTTER, Math.min(region.y + region.height - ATLAS_GUTTER - 1, y));
      if (innerX === x && innerY === y) continue;
      const index = (innerY * SIZE + innerX) * 4;
      pixels.set(pixels.subarray(index, index + 4), (y * SIZE + x) * 4);
    }
  }
}

const stride = SIZE * 4 + 1;
const raw = Buffer.alloc(stride * SIZE);
for (let y = 0; y < SIZE; y++) {
  raw[y * stride] = 0; // filter: none
  Buffer.from(pixels.buffer, y * SIZE * 4, SIZE * 4).copy(raw, y * stride + 1);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // color type RGBA

const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);

const outPath = join(root, 'assets', 'textures', `${atlas.id}.png`);
await writeFile(outPath, png);
console.log(`wrote ${outPath}: ${SIZE}x${SIZE} RGBA PNG, ${png.length} bytes`);
