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
