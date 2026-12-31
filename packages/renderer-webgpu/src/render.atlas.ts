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

export interface AtlasImageSource {
  width: number;
  height: number;
}

export interface LoadedAtlas {
  summary: AtlasMetadataSummary;
  image: ImageBitmap | null;
}

export function createAtlasTextureFromImage(
  device: GPUDevice,
  summary: AtlasMetadataSummary,
  image: AtlasImageSource,
): AtlasTextureBinding {
  const { width, height } = image;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    fail(`image dimensions must be positive integers, got ${width}x${height}`);
  }
  if (width > summary.maxSize || height > summary.maxSize) {
    fail(`image ${width}x${height} exceeds atlas maxSize ${summary.maxSize}`);
  }
  for (const region of summary.regions) {
    if (region.x + region.width > width || region.y + region.height > height) {
      fail(`region ${region.name} exceeds atlas image ${width}x${height}`);
    }
  }
  const texture = device.createTexture({
    size: [width, height],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  device.queue.copyExternalImageToTexture(
    { source: image as ImageBitmap },
    { texture },
    [width, height],
  );
  return {
    texture,
    sampler: linearSampler(device),
    mode: 'image',
    atlasId: summary.atlasId,
  };
}

export async function decodeAtlasImage(
  url: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ImageBitmap> {
  const decode = (globalThis as { createImageBitmap?: typeof createImageBitmap }).createImageBitmap;
  if (typeof decode !== 'function') {
    fail('createImageBitmap unavailable in this runtime');
  }
  const response = await fetchImpl(url);
  if (!response.ok) throw new Error(`atlas image: HTTP ${response.status} fetching ${url}`);
  return decode(await response.blob());
}
