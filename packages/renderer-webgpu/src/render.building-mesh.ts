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

function fail(message: string): never {
  throw new Error(`building mesh: ${message}`);
}

export function buildBuildingMesh(manifest: FrtileManifestJson): BuildingMeshData {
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
      if (vertex.uv !== undefined) {
        if (!Array.isArray(vertex.uv) || vertex.uv.length !== 2
          || !vertex.uv.every((v) => Number.isInteger(v) && v >= 0 && v <= 65535)) {
          fail(`building ${building.id}: vertex uv must be u16x2`);
        }
        uvs.push(vertex.uv[0] / 65535, vertex.uv[1] / 65535);
      } else {
        uvs.push(0, 0);
      }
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
