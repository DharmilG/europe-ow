import type { BuildingMeshData } from './render.building-mesh.js';

export interface FlatMesh {
  vertices: Float32Array<ArrayBuffer>;
  uvs: Float32Array<ArrayBuffer>;
  normals: Float32Array<ArrayBuffer>;
  indices: Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer>;
  sourceIndices: Uint32Array<ArrayBuffer>;
}

// Duplicate only vertices shared by non-coplanar faces. A quantized,
// canonical world-space normal is constant across both triangles of a
// planar facade and independent of perspective derivatives or winding.
export function flatBuildingMesh(mesh: BuildingMeshData, atlasSize = 0): FlatMesh {
  const vertices: number[] = [], uvs: number[] = [], normals: number[] = [], indices: number[] = [], sourceIndices: number[] = [];
  const remap = new Map<string, number>();
  const p = mesh.vertexData;
  for (let i = 0; i < mesh.indexData.length; i += 3) {
    const ids = [mesh.indexData[i], mesh.indexData[i + 1], mesh.indexData[i + 2]];
    const a = ids[0] * 7, b = ids[1] * 7, c = ids[2] * 7;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const cross = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const length = Math.hypot(...cross);
    const sign = cross.find(value => Math.abs(value) > 1e-9) ?? 1;
    const normal = length > 1e-9 ? cross.map(value => Math.round(value / length * Math.sign(sign) * 100000) / 100000) : [0, 0, 1];
    // Decoded frtile ground/roof vertices can carry different materials
    // across one wall triangle. Never interpolate between separate cells.
    const cell = (source: number) => {
      const u = mesh.uvData[source * 2], v = mesh.uvData[source * 2 + 1];
      return u < 0 || v < 0 ? 'none' : `${Math.floor(u * atlasSize / 64)},${Math.floor(v * atlasSize / 64)}`;
    };
    const mixed = atlasSize > 0 && ids.some(source => cell(source) !== cell(ids[0]));
    for (const source of ids) {
      const key = source + ':' + normal.join(',') + (mixed ? ':untextured' : '');
      let index = remap.get(key);
      if (index === undefined) {
        index = sourceIndices.length;
        remap.set(key, index);
        sourceIndices.push(source);
        vertices.push(...p.subarray(source * 7, source * 7 + 7));
        uvs.push(...(mixed ? [-1, -1] : mesh.uvData.subarray(source * 2, source * 2 + 2)));
        normals.push(...normal);
      }
      indices.push(index);
    }
  }
  return { vertices: new Float32Array(vertices), uvs: new Float32Array(uvs),
    normals: new Float32Array(normals),
    indices: sourceIndices.length <= 65536 ? new Uint16Array(indices) : new Uint32Array(indices),
    sourceIndices: new Uint32Array(sourceIndices) };
}

// Avatar geometry is last in the indexed stream. Its face-normal splits
// retain original source vertex identities for in-place position updates.
export function flatAvatarUpdate(sourceIndices: Uint32Array, baseVertex: number, marker: Float32Array): { offset: number; vertices: Float32Array<ArrayBuffer> } {
  const first = sourceIndices.findIndex(source => source >= baseVertex);
  if (first < 0) return { offset: 0, vertices: new Float32Array() };
  const vertices = new Float32Array((sourceIndices.length - first) * 7);
  for (let i = first; i < sourceIndices.length; i++) {
    const source = sourceIndices[i] - baseVertex;
    if (source < 0 || source * 7 + 7 > marker.length) throw new Error('avatar must be appended after static mesh faces');
    vertices.set(marker.subarray(source * 7, source * 7 + 7), (i - first) * 7);
  }
  return { offset: first * 7 * 4, vertices };
}

// GPUQueue.writeBuffer requires a four-byte upload length even when the
// logical draw count has an odd number of u16 indices. Padding is never drawn.
export function alignedIndexUpload(indices:Uint16Array<ArrayBuffer>|Uint32Array<ArrayBuffer>){
  if(indices.byteLength%4===0)return indices;
  const padded=new Uint16Array(indices.length+1);padded.set(indices);return padded;
}
