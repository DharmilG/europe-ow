import { decodePngRgba, inflateDeflate } from './render.atlas-png.mjs';
import type { InflateImpl } from './render.atlas-png.mjs';
export { decodePngRgba, inflateDeflate };
export type { InflateImpl };
import { ATLAS_MAX_MIP, atlasSafetyErrors, atlasGutterErrors } from './render.atlas-uv.mjs';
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
  tileable?: boolean;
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
      ...(region.tileable === true ? {tileable:true} : {}),
    };
  });

  const safety = atlasSafetyErrors(atlas);
  if (safety.length) fail(safety.join("; "));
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
  maxMip = 0,
): GPUTexture {
  const texture = device.createTexture({
    size: [width, height],
    format: 'rgba8unorm',
    mipLevelCount: maxMip + 1,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  // Box filter aligned cells without ever mixing neighbouring materials.
  let level = rgba;
  for (let mip = 0; mip <= maxMip; mip++) {
    device.queue.writeTexture({ texture, origin: [0, 0], mipLevel: mip }, level,
      { bytesPerRow: width * 4, rowsPerImage: height }, { width, height });
    if (mip === maxMip) break;
    const next = new Uint8Array(width * height);
    const nextWidth = width / 2, nextHeight = height / 2;
    for (let y = 0; y < nextHeight; y++) for (let x = 0; x < nextWidth; x++) {
      const src = (y * 2 * width + x * 2) * 4;
      const dst = (y * nextWidth + x) * 4;
      for (let c = 0; c < 4; c++) next[dst+c] = Math.round((level[src+c]+level[src+c+4]+level[src+c+width*4]+level[src+c+width*4+4])/4);
    }
    level = next; width = nextWidth; height = nextHeight;
  }
  return texture;
}

function linearSampler(device: GPUDevice): GPUSampler {
  return device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    lodMaxClamp: ATLAS_MAX_MIP,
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
  return createAtlasTextureFromImage(device, summary, image);
}

export function destroyAtlasTexture(binding: AtlasTextureBinding): void {
  binding.texture.destroy();
}

export interface LoadedAtlas {
  summary: AtlasMetadataSummary;
  image: AtlasImageData | null;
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
  if (width !== summary.maxSize || height !== summary.maxSize) fail("atlas image must match its declared square size");
  const gutters = atlasGutterErrors(summary.regions, width, height, rgba);
  if (gutters.length) fail(gutters.join("; "));
  return {
    texture: uploadTexture(device, width, height, rgba, ATLAS_MAX_MIP),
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
