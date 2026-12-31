/// <reference types="@webgpu/types" />
// Atlas metadata contract for assets/textures/<id>.atlas.json. Mirrors the
// asset-lint checkAtlasEntry rules so runtime and lint agree; real texture
// sampling lands later, this only validates + summarizes the manifest.

export interface AtlasRegionMetadata {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AtlasMetadataSummary {
  atlasId: string;
  maxSize: number;
  status: string;
  regionCount: number;
  regions: AtlasRegionMetadata[];
}

function fail(message: string): never {
  throw new Error(`atlas metadata: ${message}`);
}

export function parseAtlasMetadata(input: unknown, expectedId?: string): AtlasMetadataSummary {
  if (typeof input !== 'object' || input === null) fail('not an object');
  const atlas = input as Record<string, unknown>;
  if (atlas.type !== 'atlas') fail(`type must be "atlas", got ${JSON.stringify(atlas.type)}`);
  if (typeof atlas.id !== 'string' || atlas.id === '') fail('id missing');
  if (expectedId !== undefined && atlas.id !== expectedId) {
    fail(`id must equal filename stem "${expectedId}", got ${JSON.stringify(atlas.id)}`);
  }
  if (!Number.isInteger(atlas.maxSize) || (atlas.maxSize as number) <= 0) {
    fail(`maxSize must be a positive integer, got ${JSON.stringify(atlas.maxSize)}`);
  }
  const maxSize = atlas.maxSize as number;
  if (!Array.isArray(atlas.regions)) fail('regions must be an array');

  const names = new Set<string>();
  const regions: AtlasRegionMetadata[] = atlas.regions.map((raw, i) => {
    const region = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
    const label = typeof region.name === 'string' && region.name !== '' ? region.name : `region ${i}`;
    if (typeof region.name !== 'string' || region.name === '') fail(`${label} is missing a name`);
    if (names.has(region.name)) fail(`duplicate region name: ${region.name}`);
    names.add(region.name);
    const { x, y, width, height } = region;
    if (
      ![x, y, width, height].every((v) => Number.isInteger(v))
      || (width as number) <= 0
      || (height as number) <= 0
      || (x as number) < 0
      || (y as number) < 0
    ) {
      fail(`region ${label} has invalid geometry`);
    }
    if ((x as number) + (width as number) > maxSize || (y as number) + (height as number) > maxSize) {
      fail(`region ${label} exceeds maxSize ${maxSize}`);
    }
    return {
      name: region.name,
      x: x as number,
      y: y as number,
      width: width as number,
      height: height as number,
    };
  });

  return {
    atlasId: atlas.id,
    maxSize,
    status: typeof atlas.status === 'string' ? atlas.status : 'unknown',
    regionCount: regions.length,
    regions,
  };
}

export async function loadAtlasMetadata(
  url: string,
  fetchImpl: typeof fetch = fetch,
  expectedId?: string,
): Promise<AtlasMetadataSummary> {
  const response = await fetchImpl(url);
  if (!response.ok) throw new Error(`atlas metadata: HTTP ${response.status} fetching ${url}`);
  return parseAtlasMetadata((await response.json()) as unknown, expectedId);
}

export type AtlasTextureMode = 'image' | 'placeholder-fallback';

export interface AtlasTextureBinding {
  texture: GPUTexture;
  sampler: GPUSampler;
  mode: AtlasTextureMode;
  atlasId: string;
}

export interface AtlasImageData {
  width: number;
  height: number;
  rgba: Uint8Array<ArrayBuffer>;
}

function uploadTexture(
  device: GPUDevice,
  width: number,
  height: number,
  rgba: Uint8Array<ArrayBuffer>,
): GPUTexture {
  const texture = device.createTexture({
    size: [width, height],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  device.queue.writeTexture(
    { texture, origin: [0, 0] },
    rgba,
    { bytesPerRow: width * 4, rowsPerImage: height },
    { width, height },
  );
  return texture;
}

function linearSampler(device: GPUDevice): GPUSampler {
  return device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    addressModeU: 'clamp-to-edge',
    addressModeV: 'clamp-to-edge',
  });
}

// White 1x1 fallback multiplies to identity — sampling stays wired without
// pretending placeholder metadata is final art.
export function createPlaceholderAtlasTexture(device: GPUDevice): AtlasTextureBinding {
  return {
    texture: uploadTexture(device, 1, 1, new Uint8Array([255, 255, 255, 255])),
    sampler: linearSampler(device),
    mode: 'placeholder-fallback',
    atlasId: 'placeholder-fallback',
  };
}

export function createAtlasTexture(
  device: GPUDevice,
  summary: AtlasMetadataSummary,
  image?: AtlasImageData,
): AtlasTextureBinding {
  if (!image) {
    const fallback = createPlaceholderAtlasTexture(device);
    return { ...fallback, atlasId: summary.atlasId };
  }
  const { width, height, rgba } = image;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    fail(`image dimensions must be positive integers, got ${width}x${height}`);
  }
  if (width > summary.maxSize || height > summary.maxSize) {
    fail(`image ${width}x${height} exceeds atlas maxSize ${summary.maxSize}`);
  }
  if (rgba.length !== width * height * 4) {
    fail(`image rgba has ${rgba.length} bytes, expected ${width * height * 4}`);
  }
  return {
    texture: uploadTexture(device, width, height, rgba),
    sampler: linearSampler(device),
    mode: 'image',
    atlasId: summary.atlasId,
  };
}

export function destroyAtlasTexture(binding: AtlasTextureBinding): void {
  binding.texture.destroy();
}

export interface LoadedAtlas {
  summary: AtlasMetadataSummary;
  image: AtlasImageData | null;
}

export type InflateImpl = (compressed: Uint8Array<ArrayBuffer>) => Promise<Uint8Array<ArrayBuffer>>;

export async function inflateDeflate(compressed: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const streamCtor = (globalThis as { DecompressionStream?: typeof DecompressionStream }).DecompressionStream;
  if (typeof streamCtor !== 'function') fail('DecompressionStream unavailable in this runtime');
  const stream = new Blob([compressed]).stream().pipeThrough(new streamCtor('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function paeth(left: number, up: number, upLeft: number): number {
  const p = left + up - upLeft;
  const pa = Math.abs(p - left);
  const pb = Math.abs(p - up);
  const pc = Math.abs(p - upLeft);
  if (pa <= pb && pa <= pc) return left;
  if (pb <= pc) return up;
  return upLeft;
}

// Minimal PNG reader: 8-bit RGBA (color type 6), non-interlaced only.
export async function decodePngRgba(
  bytes: Uint8Array,
  inflateImpl: InflateImpl | null = inflateDeflate,
): Promise<AtlasImageData> {
  if (inflateImpl === null) fail('DecompressionStream unavailable in this runtime');
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 8 || signature.some((b, i) => bytes[i] !== b)) fail('not a PNG file');
  let width = 0;
  let height = 0;
  const idatParts: Uint8Array[] = [];
  let offset = 8;
  let sawIend = false;
  while (offset + 12 <= bytes.length) {
    const length = new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const dataStart = offset + 8;
    if (dataStart + length + 4 > bytes.length) fail(`truncated PNG chunk ${type}`);
    if (type === 'IHDR') {
      const view = new DataView(bytes.buffer, bytes.byteOffset + dataStart, length);
      width = view.getUint32(0);
      height = view.getUint32(4);
      const [bitDepth, colorType, compression, filterMethod, interlace] = [...bytes.subarray(dataStart + 8, dataStart + 13)];
      if (bitDepth !== 8 || colorType !== 6 || compression !== 0 || filterMethod !== 0 || interlace !== 0) {
        fail(`unsupported PNG format: depth=${bitDepth} type=${colorType} interlace=${interlace}`);
      }
    } else if (type === 'IDAT') {
      idatParts.push(bytes.subarray(dataStart, dataStart + length));
    } else if (type === 'IEND') {
      sawIend = true;
      break;
    }
    offset = dataStart + length + 4;
  }
  if (!sawIend) fail('truncated PNG: no IEND chunk');
  if (width < 1 || height < 1) fail('PNG IHDR missing');

  const compressed = new Uint8Array(idatParts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of idatParts) {
    compressed.set(part, at);
    at += part.length;
  }
  const inflated = await inflateImpl(compressed);
  const rowBytes = width * 4;
  const expected = height * (rowBytes + 1);
  if (inflated.length !== expected) {
    fail(`PNG scanline data ${inflated.length} bytes, expected ${expected}`);
  }
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (rowBytes + 1);
    const filter = inflated[rowStart];
    const row = inflated.subarray(rowStart + 1, rowStart + 1 + rowBytes);
    const prevStart = (y - 1) * rowBytes;
    for (let i = 0; i < rowBytes; i++) {
      const left = i >= 4 ? rgba[y * rowBytes + i - 4] : 0;
      const up = y > 0 ? rgba[prevStart + i] : 0;
      const upLeft = y > 0 && i >= 4 ? rgba[prevStart + i - 4] : 0;
      let predictor = 0;
      if (filter === 1) predictor = left;
      else if (filter === 2) predictor = up;
      else if (filter === 3) predictor = Math.floor((left + up) / 2);
      else if (filter === 4) predictor = paeth(left, up, upLeft);
      else if (filter !== 0) fail(`unsupported PNG row filter ${filter}`);
      rgba[y * rowBytes + i] = (row[i] + predictor) & 0xff;
    }
  }
  return { width, height, rgba };
}

export function createAtlasTextureFromImage(
  device: GPUDevice,
  summary: AtlasMetadataSummary,
  image: AtlasImageData,
): AtlasTextureBinding {
  const { width, height, rgba } = image;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    fail(`image dimensions must be positive integers, got ${width}x${height}`);
  }
  if (width > summary.maxSize || height > summary.maxSize) {
    fail(`image ${width}x${height} exceeds atlas maxSize ${summary.maxSize}`);
  }
  if (rgba.length !== width * height * 4) {
    fail(`image rgba has ${rgba.length} bytes, expected ${width * height * 4}`);
  }
  for (const region of summary.regions) {
    if (region.x + region.width > width || region.y + region.height > height) {
      fail(`region ${region.name} exceeds atlas image ${width}x${height}`);
    }
  }
  return {
    texture: uploadTexture(device, width, height, rgba),
    sampler: linearSampler(device),
    mode: 'image',
    atlasId: summary.atlasId,
  };
}

export async function decodeAtlasImage(
  url: string,
  fetchImpl: typeof fetch = fetch,
  inflateImpl: InflateImpl | null = inflateDeflate,
): Promise<AtlasImageData> {
  const response = await fetchImpl(url);
  if (!response.ok) throw new Error(`atlas image: HTTP ${response.status} fetching ${url}`);
  return decodePngRgba(new Uint8Array(await response.arrayBuffer()), inflateImpl);
}
