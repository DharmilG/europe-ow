export interface FrtileVertexJson {
  pos: number[];
  uv?: number[];
  color_ao?: number[];
  mat_flags?: number;
}

export interface FrtileBuildingJson {
  id: string;
  vertices: FrtileVertexJson[];
  indices: number[];
}

export interface FrtileManifestJson {
  magic: string;
  version: number;
  vertexLayout: {
    vertexCount: number;
    pos: { format: string; scale: number; bias: number[] };
    indexType?: string;
  };
  buildings: FrtileBuildingJson[];
}

export interface BuildingMeshData {
  vertexData: Float32Array<ArrayBuffer>;
  /** Parallel to vertexData: stride-2 f32 uv (u16/65535, 0 when absent). */
  uvData: Float32Array<ArrayBuffer>;
  indexData: Uint16Array<ArrayBuffer>;
  indexCount: number;
  vertexCount: number;
  buildingCount: number;
  halfExtentMeters: [number, number, number];
}

const FLOATS_PER_VERTEX = 7;
const MAX_UINT16_INDEX = 65535;

export interface AtlasRegionRect {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AtlasRemapSpec {
  maxSize: number;
  regions: AtlasRegionRect[];
}

// mat_flags class (bits 0-2) → atlas region; roofs sample timber planks.
const REGION_BY_CLASS: Readonly<Record<number, string>> = {
  1: 'trim-brick',
  2: 'trim-timber',
  3: 'trim-timber',
};
const FALLBACK_REGION = 'trim-brick';

function fail(message: string): never {
  throw new Error(`building mesh: ${message}`);
}

interface NormalizedRect { nx: number; ny: number; nw: number; nh: number }

function resolveRegionRects(atlas: AtlasRemapSpec): Map<string, NormalizedRect> {
  if (!Number.isInteger(atlas.maxSize) || atlas.maxSize <= 0) {
    fail(`atlas maxSize must be a positive integer, got ${atlas.maxSize}`);
  }
  const rects = new Map<string, NormalizedRect>();
  for (const region of atlas.regions) {
    rects.set(region.name, {
      nx: region.x / atlas.maxSize,
      ny: region.y / atlas.maxSize,
      nw: region.width / atlas.maxSize,
      nh: region.height / atlas.maxSize,
    });
  }
  for (const required of new Set([...Object.values(REGION_BY_CLASS), FALLBACK_REGION])) {
    if (!rects.has(required)) fail(`atlas region missing: ${required}`);
  }
  return rects;
}

export function buildBuildingMesh(
  manifest: FrtileManifestJson,
  atlas?: AtlasRemapSpec,
): BuildingMeshData {
  if (manifest?.magic !== 'FRTL') fail(`bad magic ${JSON.stringify(manifest?.magic)}, expected FRTL`);
  if (manifest.version !== 1) fail(`unsupported manifest version ${manifest.version}`);
  const pos = manifest.vertexLayout?.pos;
  if (pos?.format !== 'i16x3') fail(`unsupported pos format ${JSON.stringify(pos?.format)}`);
  if (!(pos.scale > 0)) fail(`pos.scale must be > 0, got ${pos.scale}`);
  if (!Array.isArray(manifest.buildings) || manifest.buildings.length === 0) {
    fail('manifest has no buildings');
  }

  const scale = pos.scale;
  const bias = pos.bias ?? [0, 0, 0];
  if (bias.length !== 3) fail('pos.bias must have 3 components');
  const regionRects = atlas ? resolveRegionRects(atlas) : null;

  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];

  for (const building of manifest.buildings) {
    if (!Array.isArray(building.vertices) || building.vertices.length === 0) {
      fail(`building ${building.id}: no vertices`);
    }
    if (building.vertices.length * 2 > MAX_UINT16_INDEX + 1) {
      fail(`building ${building.id}: vertexCount exceeds u16 index space`);
    }
    const base = vertices.length / FLOATS_PER_VERTEX;
    for (const vertex of building.vertices) {
      if (!Array.isArray(vertex.pos) || vertex.pos.length !== 3) {
        fail(`building ${building.id}: vertex pos must be i16x3`);
      }
      const ao = vertex.color_ao;
      if (!Array.isArray(ao) || ao.length !== 4) {
        fail(`building ${building.id}: vertex color_ao must be u8x4`);
      }
      for (let axis = 0; axis < 3; axis++) {
        const meters = vertex.pos[axis] * scale + bias[axis];
        vertices.push(meters);
        if (meters < min[axis]) min[axis] = meters;
        if (meters > max[axis]) max[axis] = meters;
      }
      vertices.push(ao[0] / 255, ao[1] / 255, ao[2] / 255, ao[3] / 255);
      let u = 0;
      let v = 0;
      if (vertex.uv !== undefined) {
        if (!Array.isArray(vertex.uv) || vertex.uv.length !== 2
          || !vertex.uv.every((val) => Number.isInteger(val) && val >= 0 && val <= 65535)) {
          fail(`building ${building.id}: vertex uv must be u16x2`);
        }
        u = vertex.uv[0] / 65535;
        v = vertex.uv[1] / 65535;
      }
      if (regionRects) {
        const flags = vertex.mat_flags ?? 0;
        if (!Number.isInteger(flags) || flags < 0 || flags > 255) {
          fail(`building ${building.id}: vertex mat_flags must be u8`);
        }
        const regionName = REGION_BY_CLASS[flags & 0x07] ?? FALLBACK_REGION;
        const rect = regionRects.get(regionName)!;
        u = rect.nx + u * rect.nw;
        v = rect.ny + v * rect.nh;
      }
      uvs.push(u, v);
    }
    for (const local of building.indices ?? []) {
      const global = base + local;
      if (!Number.isInteger(local) || local < 0 || local >= building.vertices.length) {
        fail(`building ${building.id}: index ${local} out of range`);
      }
      indices.push(global);
    }
  }

  const vertexCount = vertices.length / FLOATS_PER_VERTEX;
  if (vertexCount > MAX_UINT16_INDEX + 1) {
    fail(`total vertexCount ${vertexCount} exceeds u16 index space`);
  }
  const halfExtentMeters: [number, number, number] = [
    Math.max((max[0] - min[0]) / 2, 1),
    Math.max((max[1] - min[1]) / 2, 1),
    Math.max((max[2] - min[2]) / 2, 1),
  ];
  const centerX = (min[0] + max[0]) / 2;
  const centerY = (min[1] + max[1]) / 2;
  const centerZ = (min[2] + max[2]) / 2;
  for (let i = 0; i < vertices.length; i += FLOATS_PER_VERTEX) {
    vertices[i] -= centerX;
    vertices[i + 1] -= centerY;
    vertices[i + 2] -= centerZ;
  }

  return {
    vertexData: new Float32Array(vertices),
    uvData: new Float32Array(uvs),
    indexData: new Uint16Array(indices),
    indexCount: indices.length,
    vertexCount,
    buildingCount: manifest.buildings.length,
    halfExtentMeters,
  };
}

export function withPlazaGroundQuad(mesh: BuildingMeshData, marginMeters = 12): BuildingMeshData {
  const margin = Number.isFinite(marginMeters) && marginMeters >= 0 ? marginMeters : 12;
  const rx = mesh.halfExtentMeters[0] + margin;
  const ry = mesh.halfExtentMeters[1] + margin;
  const z = -mesh.halfExtentMeters[2];
  const base = mesh.vertexCount;
  if (base + 4 > MAX_UINT16_INDEX + 1) fail('plaza quad exceeds u16 index space');

  // Readable warm-stone plaza tint avoids crushed-black ground under the clear pass.
  const quadVerts = [
    -rx, -ry, z, 0.44, 0.46, 0.49, 1.0,
     rx, -ry, z, 0.44, 0.46, 0.49, 1.0,
     rx,  ry, z, 0.38, 0.40, 0.43, 1.0,
    -rx,  ry, z, 0.38, 0.40, 0.43, 1.0,
  ];
  const quadUvs = [0, 0, 1, 0, 1, 1, 0, 1];
  const quadIndices = [base, base + 1, base + 2, base, base + 2, base + 3];

  const vertexData = new Float32Array(mesh.vertexData.length + quadVerts.length);
  vertexData.set(mesh.vertexData);
  vertexData.set(quadVerts, mesh.vertexData.length);

  const uvData = new Float32Array(mesh.uvData.length + quadUvs.length);
  uvData.set(mesh.uvData);
  uvData.set(quadUvs, mesh.uvData.length);

  const indexData = new Uint16Array(mesh.indexData.length + quadIndices.length);
  indexData.set(mesh.indexData);
  indexData.set(quadIndices, mesh.indexData.length);

  return {
    vertexData,
    uvData,
    indexData,
    indexCount: indexData.length,
    vertexCount: base + 4,
    buildingCount: mesh.buildingCount,
    halfExtentMeters: [rx, ry, mesh.halfExtentMeters[2]],
  };
}

export function buildPlayerMarkerVertices(
  x: number,
  y: number,
  z0: number,
  radius = 1.2,
  height = 3.2,
): Float32Array<ArrayBuffer> {
  const z1 = z0 + height;
  return new Float32Array([
    x - radius, y - radius, z0, 0.52, 0.80, 0.25, 1.0,
    x + radius, y - radius, z0, 0.52, 0.80, 0.25, 1.0,
    x + radius, y + radius, z0, 0.52, 0.80, 0.25, 1.0,
    x - radius, y + radius, z0, 0.52, 0.80, 0.25, 1.0,
    x,          y,          z1, 0.96, 0.98, 0.65, 1.0,
  ]);
}

export function withPlayerMarker(
  mesh: BuildingMeshData,
  x: number,
  y: number,
  radius = 1.2,
  height = 3.2,
): BuildingMeshData {
  const base = mesh.vertexCount;
  if (base + 5 > MAX_UINT16_INDEX + 1) fail('player marker exceeds u16 index space');
  const z0 = -mesh.halfExtentMeters[2] + 0.05;
  const verts = buildPlayerMarkerVertices(x, y, z0, radius, height);
  const uvs = [0, 0, 1, 0, 1, 1, 0, 1, 0.5, 0.5];
  const idx = [
    base, base + 1, base + 4,
    base + 1, base + 2, base + 4,
    base + 2, base + 3, base + 4,
    base + 3, base, base + 4,
    base, base + 2, base + 1,
    base, base + 3, base + 2,
  ];
  const vertexData = new Float32Array(mesh.vertexData.length + verts.length);
  vertexData.set(mesh.vertexData);
  vertexData.set(verts, mesh.vertexData.length);
  const uvData = new Float32Array(mesh.uvData.length + uvs.length);
  uvData.set(mesh.uvData);
  uvData.set(uvs, mesh.uvData.length);
  const indexData = new Uint16Array(mesh.indexData.length + idx.length);
  indexData.set(mesh.indexData);
  indexData.set(idx, mesh.indexData.length);
  return {
    vertexData,
    uvData,
    indexData,
    indexCount: indexData.length,
    vertexCount: base + 5,
    buildingCount: mesh.buildingCount,
    halfExtentMeters: mesh.halfExtentMeters,
  };
}

function appendGeometry(
  mesh: BuildingMeshData,
  extraVerts: number[],
  extraUvs: number[],
  extraIndices: number[],
  halfExtentOverride?: [number, number, number],
): BuildingMeshData {
  const vertexData = new Float32Array(mesh.vertexData.length + extraVerts.length);
  vertexData.set(mesh.vertexData);
  vertexData.set(extraVerts, mesh.vertexData.length);
  const uvData = new Float32Array(mesh.uvData.length + extraUvs.length);
  uvData.set(mesh.uvData);
  uvData.set(extraUvs, mesh.uvData.length);
  const indexData = new Uint16Array(mesh.indexData.length + extraIndices.length);
  indexData.set(mesh.indexData);
  indexData.set(extraIndices, mesh.indexData.length);
  return {
    vertexData,
    uvData,
    indexData,
    indexCount: indexData.length,
    vertexCount: vertexData.length / FLOATS_PER_VERTEX,
    buildingCount: mesh.buildingCount,
    halfExtentMeters: halfExtentOverride ?? mesh.halfExtentMeters,
  };
}

export function withCobblestonePlaza(
  mesh: BuildingMeshData,
  marginMeters = 12,
  grid = 4,
): BuildingMeshData {
  const cells = Math.max(1, Math.min(12, Math.floor(grid)));
  const margin = Number.isFinite(marginMeters) && marginMeters >= 0 ? marginMeters : 12;
  const rx = mesh.halfExtentMeters[0] + margin;
  const ry = mesh.halfExtentMeters[1] + margin;
  const z = -mesh.halfExtentMeters[2];
  const stepX = (rx * 2) / cells;
  const stepY = (ry * 2) / cells;

  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let base = mesh.vertexCount;
  if (base + cells * cells * 4 > MAX_UINT16_INDEX + 1) fail('cobblestone plaza exceeds u16 index space');

  for (let gx = 0; gx < cells; gx++) {
    for (let gy = 0; gy < cells; gy++) {
      const x0 = -rx + gx * stepX;
      const y0 = -ry + gy * stepY;
      const x1 = x0 + stepX;
      const y1 = y0 + stepY;
      const warm = (gx + gy) % 2 === 0;
      const r = warm ? 0.50 : 0.41;
      const g = warm ? 0.48 : 0.41;
      const b = warm ? 0.44 : 0.43;
      verts.push(
        x0, y0, z, r, g, b, 1.0,
        x1, y0, z, r, g, b, 1.0,
        x1, y1, z, r, g, b, 1.0,
        x0, y1, z, r, g, b, 1.0,
      );
      uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      base += 4;
    }
  }
  return appendGeometry(mesh, verts, uvs, indices, [rx, ry, mesh.halfExtentMeters[2]]);
}

export function withAlsatianCourtyardProps(mesh: BuildingMeshData): BuildingMeshData {
  const z0 = -mesh.halfExtentMeters[2];
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let base = mesh.vertexCount;

  const pushPitchedCap = (cx: number, cy: number, w: number, d: number, zBase: number, peak: number, rgb: [number, number, number]) => {
    const hw = w * 0.5;
    const hd = d * 0.5;
    const [r, g, b] = rgb;
    verts.push(
      cx - hw, cy - hd, zBase, r * 0.8, g * 0.8, b * 0.8, 1.0,
      cx + hw, cy - hd, zBase, r * 0.8, g * 0.8, b * 0.8, 1.0,
      cx + hw, cy + hd, zBase, r * 0.8, g * 0.8, b * 0.8, 1.0,
      cx - hw, cy + hd, zBase, r * 0.8, g * 0.8, b * 0.8, 1.0,
      cx,      cy - hd, zBase + peak, r, g, b, 1.0,
      cx,      cy + hd, zBase + peak, r, g, b, 1.0,
    );
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1, 0.5, 0, 0.5, 1);
    indices.push(
      base, base + 1, base + 4,
      base + 2, base + 3, base + 5,
      base, base + 4, base + 5, base, base + 5, base + 3,
      base + 1, base + 2, base + 5, base + 1, base + 5, base + 4,
    );
    base += 6;
  };

  // Striped market stall awnings (Bretzel, Bakery, Wine) + central terracotta lantern kiosk.
  pushPitchedCap(6, -2, 8, 5, z0 + 3.4, 2.0, [0.85, 0.28, 0.24]);
  pushPitchedCap(-10, -4, 7, 5, z0 + 4.2, 1.8, [0.88, 0.68, 0.28]);
  pushPitchedCap(16, 10, 7, 5, z0 + 4.2, 1.8, [0.58, 0.20, 0.26]);
  pushPitchedCap(-18, 16, 14, 10, z0 + 12.8, 4.2, [0.76, 0.34, 0.22]);
  pushPitchedCap(0, 24, 18, 9, z0 + 11.2, 3.8, [0.72, 0.31, 0.21]);
  pushPitchedCap(0, 0, 2.4, 2.4, z0 + 1.6, 2.2, [0.82, 0.72, 0.56]);

  if (base > MAX_UINT16_INDEX + 1) fail('courtyard props exceed u16 index space');
  return appendGeometry(mesh, verts, uvs, indices);
}
