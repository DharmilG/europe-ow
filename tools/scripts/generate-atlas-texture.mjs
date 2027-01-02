#!/usr/bin/env node
// Deterministic retro-base atlas texture: paints the regions declared in
// assets/textures/retro-base.atlas.json (brick courses, timber planks) in
// the retro-base LUT palette tones. Outside regions stays transparent.
import { deflateSync } from 'node:zlib';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const atlas = JSON.parse(
  await readFile(join(root, 'assets', 'textures', 'retro-base.atlas.json'), 'utf8'),
);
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
    const inMortarRow = (y - region.y) % courseH === courseH - 1;
    const offset = row % 2 === 0 ? 0 : brickW / 2;
    for (let x = region.x; x < region.x + region.width; x++) {
      const brickIndex = Math.floor((x - region.x + offset) / brickW);
      const inJoint = (x - region.x + offset) % brickW === 0;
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
      const inSeam = (x - region.x) % plankW === 0;
      if (inSeam) {
        setPx(x, y, TIMBER_SEAM);
      } else {
        const grain = hash2(plank * 31 + 3, y * 3 + (x % plankW) * 101);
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
      setPx(x, y, hash2(x * 3, y * 5) < 0.35 ? b : a);
    }
  }
}

function paintTerracotta(region) {
  const a = hex('#b8563a');
  const b = hex('#9c442c');
  const seam = hex('#5c2618');
  for (let y = region.y; y < region.y + region.height; y++) {
    const row = Math.floor((y - region.y) / 8);
    const inRow = (y - region.y) % 8 === 7;
    const off = (row % 2) * 4;
    for (let x = region.x; x < region.x + region.width; x++) {
      const col = (x - region.x + off) % 8;
      setPx(x, y, inRow || col === 0 ? seam : hash2(x, row * 17) < 0.45 ? b : a);
    }
  }
}

function paintCobble(region) {
  const a = hex('#8b8378');
  const b = hex('#76726c');
  const joint = hex('#4a4642');
  for (let y = region.y; y < region.y + region.height; y++) {
    const row = Math.floor((y - region.y) / 8);
    const inY = (y - region.y) % 8 === 0;
    const off = (row % 2) * 6;
    for (let x = region.x; x < region.x + region.width; x++) {
      const inX = (x - region.x + off) % 12 === 0;
      setPx(x, y, inX || inY ? joint : hash2(x >> 2, y >> 2) < 0.5 ? a : b);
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

const glyphs = {
  A: [14,17,17,31,17,17,17], B: [30,17,17,30,17,17,30], E: [31,16,16,30,16,16,31],
  I: [31,4,4,4,4,4,31], K: [17,18,20,24,20,18,17], L: [16,16,16,16,16,16,31],
  N: [17,25,21,19,17,17,17], R: [30,17,17,30,20,18,17], T: [31,4,4,4,4,4,4],
  W: [17,17,17,21,21,27,17], Y: [17,17,10,4,4,4,4], Z: [31,1,2,4,8,16,31],
};

function paintSign(region, label, background) {
  const ink = hex('#f2e6cf');
  const start = Math.floor((region.width - (label.length * 6 - 1)) / 2);
  for (let y = 0; y < region.height; y++) {
    for (let x = 0; x < region.width; x++) {
      const column = x - start;
      const glyph = glyphs[label[Math.floor(column / 6)]];
      const row = Math.floor((y - 18) / 4);
      const letter = glyph && column >= 0 && column % 6 < 5 && row >= 0 && row < 7 && (glyph[row] & (1 << (4 - column % 6)));
      const border = x < 2 || x >= region.width - 2 || y < 3 || y >= region.height - 3;
      setPx(region.x + x, region.y + y, letter || border ? ink : background);
    }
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
      const u = x * Math.PI * 2 / 64;
      const v = y * Math.PI * 2 / 64;
      const ripple = Math.sin(3 * u + Math.sin(2 * v) * 0.9) + 0.55 * Math.sin(u - 3 * v);
      const index = ripple > 1.42 ? 3 : ripple > 0.65 ? 2 : ripple > -0.65 ? 1 : 0;
      setPx(region.x + x, region.y + y, colors[index]);
    }
  }
}

const painters = new Map([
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
  // Extrude the inner boundary into the reserved one-texel gutter.
  for (let y = region.y; y < region.y + region.height; y++) {
    for (let x = region.x; x < region.x + region.width; x++) {
      const innerX = Math.max(region.x + 1, Math.min(region.x + region.width - 2, x));
      const innerY = Math.max(region.y + 1, Math.min(region.y + region.height - 2, y));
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
