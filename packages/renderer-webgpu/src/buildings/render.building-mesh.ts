import { guardedAtlasRect } from './render.atlas-uv.mjs';
import type { MarketRoofBay } from '../../../worldgen/src/tile/tile.market.fixture.mjs';
import { buildMarketQuayManifest, MARKET_BUILDINGS, MARKET_QUAY, MARKET_QUAY_BLOCK_CENTER, MARKET_WADE_DEPTH, MARKET_ROADS, MARKET_RAILS, MARKET_QUAY_BUILDINGS, MARKET_WORLD_BOUNDS, MARKET_QUAY_PAVING, MARKET_SHALLOWS, MARKET_CANAL_ACCESS, MARKET_CANAL_ACCESS_RECTS, MARKET_DEEP_DEPTH, MARKET_ROOF_BAYS, MARKET_QUAY_ROOF_BAYS, MARKET_BRIDGES, MARKET_BANK_SEGMENTS, buildMarketSecondaryManifest, MARKET_SECONDARY_BLOCK_CENTER, MARKET_SECONDARY_BUILDINGS, MARKET_SECONDARY_ROOF_BAYS, MARKET_TRAM_STOP, MARKET_TRAM_SHELTER, MARKET_DOORS, MARKET_LAYER_EPSILON } from '../../../worldgen/src/tile/tile.market.fixture.mjs';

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

export interface DoorDrawRange { id: string; closedStart: number; openStart: number; count: number }

export interface BuildingMeshData {
  vertexData: Float32Array<ArrayBuffer>;
  /** Parallel to vertexData: stride-2 f32 uv (u16/65535, 0 when absent). */
  uvData: Float32Array<ArrayBuffer>;
  indexData: Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer>;
  indexCount: number;
  /** Index count before the optional third-person avatar is appended. */
  povIndexCount?: number;
  staticIndexCount?: number;
  doorRanges?: DoorDrawRange[];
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
    rects.set(region.name, guardedAtlasRect(region, atlas.maxSize));
  }
  for (const required of new Set([...Object.values(REGION_BY_CLASS), FALLBACK_REGION])) {
    if (!rects.has(required)) fail(`atlas region missing: ${required}`);
  }
  return rects;
}

// Procedural registered strips are 64px squares in retro-base.
function proceduralUV(region: number, count = 4): number[] {
  const { nx, ny, nw, nh } = guardedAtlasRect({ x: region * 2, y: 0, width: 64, height: 64 }, 2048);
  const hiX = nx + nw, hiY = ny + nh;
  return count === 3 ? [nx, hiY, hiX, hiY, nx + nw / 2, ny] :
    [nx, hiY, hiX, hiY, hiX, ny, nx, ny];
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
  const quadUvs = proceduralUV(256);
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
  radius = 0.35,
  height = 1.75,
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
  radius = 0.35,
  height = 1.75,
): BuildingMeshData {
  const base = mesh.vertexCount;

  const z0 = -mesh.halfExtentMeters[2] + 0.05;
  const verts = buildPlayerMarkerVertices(x, y, z0, radius, height);
  // Negative UVs explicitly mark vertex-colored geometry in the shader.
  const uvs = Array(10).fill(-1);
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
  const indexData = base + 5 > MAX_UINT16_INDEX + 1 || mesh.indexData instanceof Uint32Array ? new Uint32Array(mesh.indexData.length + idx.length) : new Uint16Array(mesh.indexData.length + idx.length);
  indexData.set(mesh.indexData);
  indexData.set(idx, mesh.indexData.length);
  return {
    vertexData,
    uvData,
    indexData,
    indexCount: indexData.length,
    povIndexCount: mesh.indexCount,
    staticIndexCount: mesh.staticIndexCount,
    doorRanges: mesh.doorRanges,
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
      const x1 = -rx + (gx + 1) * stepX;
      const y1 = -ry + (gy + 1) * stepY;
      const r = 0.48, g = 0.46, b = 0.43;
      verts.push(
        x0, y0, z, r, g, b, 1.0,
        x1, y0, z, r, g, b, 1.0,
        x1, y1, z, r, g, b, 1.0,
        x0, y1, z, r, g, b, 1.0,
      );
      uvs.push(...proceduralUV(256));
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      base += 4;
    }
  }
  return appendGeometry(mesh, verts, uvs, indices, [rx, ry, mesh.halfExtentMeters[2]]);
}

type FacadeBox = { minX: number; maxX: number; minY: number; maxY: number; height: number };
type SurfaceWriter = (points: number[][], color: number[], region?: number) => void;

// Two textured slopes, closed gables, a narrow ridge cap and projecting
// fascia/soffit bands. Rotation is in plan, so alternating roof axes
// share the same decoded wall bounds and street-level collision envelope.
function roofBay(bay: MarketRoofBay, ground: number, surface: SurfaceWriter, variation: number, walls: FacadeBox) {
  const swap = bay.ridgeAxis === 'x';
  const crossMin = swap ? bay.minY : bay.minX, crossMax = swap ? bay.maxY : bay.maxX;
  const alongMin = swap ? bay.minX : bay.minY, alongMax = swap ? bay.maxX : bay.maxY;
  const ridge = crossMin + (crossMax - crossMin) * bay.ridgeFraction;
  const z = ground + bay.baseHeight;
  const peak = z + bay.rise;
  const p = (cross: number, along: number, height: number) => swap ? [along, cross, height] : [cross, along, height];
  const roofColor = [[1, 0.88, 0.76], [0.84, 0.77, 0.73], [1, 0.95, 0.83]][variation % 3];
  const region = bay.stall ? 320 : 192;
  surface([p(crossMin, alongMin, z), p(ridge, alongMin, peak), p(ridge, alongMax, peak), p(crossMin, alongMax, z)], roofColor, region);
  surface([p(ridge, alongMin, peak), p(crossMax, alongMin, z), p(crossMax, alongMax, z), p(ridge, alongMax, peak)], roofColor, region);
  for (const along of [alongMin, alongMax]) {
    const wallMin = swap ? walls.minX : walls.minY, wallMax = swap ? walls.maxX : walls.maxY;
    const internal = along > wallMin && along < wallMax;
    const face = internal ? along + (along === alongMin ? MARKET_LAYER_EPSILON : -MARKET_LAYER_EPSILON) : along;
    surface([p(crossMin, face, z - MARKET_LAYER_EPSILON), p(crossMax, face, z - MARKET_LAYER_EPSILON), p(ridge, face, peak)], bay.stall ? roofColor : [0.88, 0.78, 0.64], bay.stall ? 320 : 128);
    if (!bay.stall && !internal) {
      const depth = along === alongMin ? -MARKET_LAYER_EPSILON * 2 : MARKET_LAYER_EPSILON * 2;
      surface([p(crossMin, face + depth, z), p(crossMin + 0.15, face + depth, z), p(ridge + 0.04, face + depth, peak), p(ridge - 0.10, face + depth, peak)], [0.28, 0.17, 0.11]);
      surface([p(crossMax - 0.15, face + depth, z), p(crossMax, face + depth, z), p(ridge + 0.10, face + depth, peak), p(ridge - 0.04, face + depth, peak)], [0.28, 0.17, 0.11]);
    }
  }
  // Close every projecting eave back to the decoded wall plane. The
  // tapered bay itself supplies the two sloped roof faces and gables.
  const underside = z - 0.10;
  const wallCrossMin = swap ? walls.minY : walls.minX;
  const wallCrossMax = swap ? walls.maxY : walls.maxX;
  const wallAlongMin = swap ? walls.minX : walls.minY;
  const wallAlongMax = swap ? walls.maxX : walls.maxY;
  const fascia = bay.stall ? [0.48, 0.34, 0.23] : [0.30, 0.19, 0.12];
  for (const [cross, wall] of [[crossMin, wallCrossMin], [crossMax, wallCrossMax]]) {
    if (Math.abs(cross - wall) > bay.eave + 1e-6) continue;
    surface([p(cross, alongMin, z), p(cross, alongMax, z), p(cross, alongMax, underside), p(cross, alongMin, underside)], fascia);
    surface([p(cross, alongMin, underside), p(cross, alongMax, underside), p(wall, alongMax, underside), p(wall, alongMin, underside)], fascia);
  }
  for (const [along, wall] of [[alongMin, wallAlongMin], [alongMax, wallAlongMax]]) {
    if (Math.abs(along - wall) > bay.eave + 1e-6) continue;
    surface([p(crossMin, along, z), p(crossMax, along, z), p(crossMax, along, underside), p(crossMin, along, underside)], fascia);
    const innerMin = Math.max(crossMin, wallCrossMin), innerMax = Math.min(crossMax, wallCrossMax);
    surface([p(innerMin, along, underside), p(innerMax, along, underside), p(innerMax, wall, underside), p(innerMin, wall, underside)], fascia);
  }
  if (!bay.stall) {
    // Ridge trim conforms to each roof slope instead of hovering over it.
    for (const cross of [ridge - 0.09, ridge + 0.09]) {
      const width = cross < ridge ? ridge - crossMin : crossMax - ridge;
      const height = peak - bay.rise * 0.09 / width + MARKET_LAYER_EPSILON;
      surface([p(ridge, alongMin, peak + MARKET_LAYER_EPSILON), p(cross, alongMin, height),
        p(cross, alongMax, height), p(ridge, alongMax, peak + MARKET_LAYER_EPSILON)], [0.64, 0.30, 0.20]);
    }
  }
}

// Repeated ~3 m bays use the same plaster, dark timber, window and roof trim
// throughout the market and quay. Sloping braces make the colombage legible
// on every exposed side, including the south tram street.
function articulateAlsatianFacades(b: FacadeBox, ground: number, surface: SurfaceWriter) {
  for (const vertical of [false, true]) for (const outward of [-1, 1]) {
    const length = vertical ? b.maxY - b.minY : b.maxX - b.minX;
    const bays = Math.max(1, Math.round(length / 3));
    const span = length / bays;
    const point = (u: number, z: number, depth: number) => vertical
      ? [(outward > 0 ? b.maxX : b.minX) + outward * depth, b.minY + u, ground + z]
      : [b.minX + u, (outward > 0 ? b.maxY : b.minY) + outward * depth, ground + z];
    const panel = (left: number, right: number, bottom: number, top: number, depth: number, color: number[], region?: number) => {
      surface([point(left, bottom, depth), point(right, bottom, depth), point(right, top, depth), point(left, top, depth)], color, region);
    };
    const seatedPanel = (left: number, right: number, bottom: number, top: number, depth: number, color: number[], region?: number) => {
      panel(left, right, bottom, top, depth, color, region);
      const rear = -MARKET_LAYER_EPSILON;
      for (const u of [left, right]) {
        surface([point(u, bottom, rear), point(u, bottom, depth), point(u, top, depth), point(u, top, rear)], color);
      }
      for (const z of [bottom, top]) {
        surface([point(left, z, rear), point(right, z, rear), point(right, z, depth), point(left, z, depth)], color);
      }
    };
    const timber = [0.25, 0.15, 0.10];
    const ledge = (bottom: number, top: number, depth: number, color: number[]) => {
      seatedPanel(0, length, bottom, top, depth, color);
    };
    const plaster = [[1, 0.94, 0.81], [0.92, 0.79, 0.66], [0.86, 0.91, 0.80]];
    for (let bay = 0; bay < bays; bay++) {
      const start = bay * span, end = (bay + 1) * span;
      // Wrap the plaster around each corner to meet the perpendicular skin.
      panel(start === 0 ? -MARKET_LAYER_EPSILON : start, end === length ? length + MARKET_LAYER_EPSILON : end, -MARKET_LAYER_EPSILON, b.height, MARKET_LAYER_EPSILON, plaster[Math.floor(bay / 3) % plaster.length], 128);
      for (let floor = 0; floor < Math.round(b.height / 3.2); floor++) {
        const z = floor * 3.2;
        panel(start, start + 0.14, z, Math.min(z + 3.2, b.height), 0.07, timber);
        const center = (start + end) / 2;
        if (floor === 0) {
          // Recessed door or display bay within a visible timber pilaster,
          // lintel, lower kick panel and stone sill. Keep all trim <= 0.22 m.
          seatedPanel(start + 0.18, end - 0.18, 0.10, 2.60, 0.10, timber);
          const door = bay % 3 === 1;
          if (door) {
            seatedPanel(center - 0.56, center + 0.56, 0.02, 2.30, 0.12, [0.62, 0.49, 0.36], 64);
            panel(center - 0.08, center + 0.08, 1.0, 1.14, 0.17, [0.70, 0.51, 0.23]);
          } else {
            panel(start + 0.36, end - 0.36, 0.78, 2.28, 0.12, [0.92, 0.97, 1], 576);
            panel(start + 0.34, end - 0.34, 0.18, 0.75, 0.14, [0.62, 0.49, 0.36], 64);
            seatedPanel(start + 0.25, end - 0.25, 0.69, 0.79, 0.20, [0.66, 0.59, 0.49]);
          }
          panel(start + 0.18, start + 0.34, 0.1, 2.60, 0.18, timber);
          panel(end - 0.34, end - 0.18, 0.1, 2.60, 0.18, timber);
          panel(start + 0.34, end - 0.34, 2.38, 2.60, 0.19, [0.46, 0.29, 0.17]);
        } else {
          panel(center - 0.64, center + 0.64, z + 0.82, z + 2.36, 0.09, [1, 1, 1], 576);
          seatedPanel(center - 0.73, center + 0.73, z + 0.73, z + 0.85, 0.15, timber);
        }
        // Diagonal brace below the window/above the lintel. Each is a
        // narrow quad on the facade, never protruding into the lane.
        const braceLeft = bay % 2 === 0 ? start + 0.15 : center + 0.65;
        const braceRight = bay % 2 === 0 ? center - 0.65 : end - 0.15;
        const high = Math.min(z + 3.05, b.height);
        if (braceRight > braceLeft + 0.15) {
          surface([point(braceLeft, z + 2.42, 0.055), point(braceLeft + 0.11, z + 2.42, 0.055),
            point(braceRight, high, 0.055), point(braceRight - 0.11, high, 0.055)], timber);
        }
      }
    }
    for (let floor = 0; floor < Math.round(b.height / 3.2); floor++) {
      const z = floor * 3.2;
      panel(0, length, z, z + 0.16, 0.08, timber);
    }
    panel(length - 0.14, length, 0, b.height, 0.096, timber);
    ledge(2.77, 2.94, 0.20, [0.62, 0.52, 0.40]);
    ledge(b.height - 0.23, b.height - 0.06, 0.18, [0.56, 0.41, 0.29]);
  }
}

export function withAlsatianCourtyardProps(mesh: BuildingMeshData): BuildingMeshData {
  const z0 = -mesh.halfExtentMeters[2];
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let base = mesh.vertexCount;

  const surface = (points: number[][], color: number[], region?: number) => {
    for (const point of points) verts.push(...point, ...color, 1);
    if (region === undefined) uvs.push(...Array(points.length * 2).fill(-1));
    else uvs.push(...proceduralUV(region, points.length));
    indices.push(base, base + 1, base + 2);
    if (points.length === 4) indices.push(base, base + 2, base + 3);
    base += points.length;
  };
  const box = (x: number, y: number, w: number, d: number, bottom: number, top: number, color: number[]) => {
    const corners = [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
    for (let i = 0; i < 4; i++) {
      const a = corners[i], b = corners[(i + 1) % 4];
      surface([[...a, z0 + bottom], [...b, z0 + bottom], [...b, z0 + top], [...a, z0 + top]], color);
    }
    surface(corners.map(p => [...p, z0 + top]), color);
  };

  const pushPitchedCap = (
    cx: number,
    cy: number,
    w: number,
    d: number,
    zBase: number,
    peak: number,
    rgb: readonly number[],
    region = 192,
  ) => {
    const hw = w * 0.5;
    const hd = d * 0.5;
    const [r, g, b] = rgb;
    const rect = guardedAtlasRect({ x: region * 2, y: 0, width: 64, height: 64 }, 2048);
    const uMin = rect.nx, uMax = rect.nx + rect.nw, uMid = rect.nx + rect.nw / 2;
    const vMin = rect.ny, vMax = rect.ny + rect.nh;
    verts.push(
      cx - hw, cy - hd, zBase, r * 0.85, g * 0.85, b * 0.85, 1.0,
      cx + hw, cy - hd, zBase, r * 0.85, g * 0.85, b * 0.85, 1.0,
      cx + hw, cy + hd, zBase, r * 0.85, g * 0.85, b * 0.85, 1.0,
      cx - hw, cy + hd, zBase, r * 0.85, g * 0.85, b * 0.85, 1.0,
      cx,      cy - hd, zBase + peak, r, g, b, 1.0,
      cx,      cy + hd, zBase + peak, r, g, b, 1.0,
    );
    uvs.push(
      uMin, vMin, uMax, vMin, uMax, vMax, uMin, vMax,
      uMid, vMin, uMid, vMax,
    );
    indices.push(
      base, base + 1, base + 4,
      base + 2, base + 3, base + 5,
      base, base + 4, base + 5, base, base + 5, base + 3,
      base + 1, base + 2, base + 5, base + 1, base + 5, base + 4,
    );
    base += 6;
  };

  for (const [i, bays] of MARKET_ROOF_BAYS.entries()) {
    for (const [section, bay] of bays.entries()) roofBay(bay, z0, surface, i + section, MARKET_BUILDINGS[i]);
  }
  // Lantern attached to the kiosk corner, keeping the pedestrian lane clear.
  const kiosk = MARKET_BUILDINGS[2];
  // Decoded wall triangles intentionally avoid mixed atlas cells. Give
  // the kiosk a continuous brick skin with joined, seated corners.
  const k = MARKET_LAYER_EPSILON;
  const corners = [[kiosk.minX-k,kiosk.minY-k],[kiosk.maxX+k,kiosk.minY-k],[kiosk.maxX+k,kiosk.maxY+k],[kiosk.minX-k,kiosk.maxY+k]];
  for(let i=0;i<corners.length;i++) {
    const a=corners[i], b=corners[(i+1)%corners.length];
    surface([[...a,z0-k],[...b,z0-k],[...b,z0+kiosk.height],[...a,z0+kiosk.height]], [0.86,0.76,0.65], 0);
  }
  const lanternX = kiosk.maxX - 0.5, lanternY = kiosk.minY;
  box(lanternX, lanternY - 0.18, 0.12, 0.18, 2.2, 2.35, [0.21, 0.18, 0.16]);
  box(lanternX - 0.05, lanternY - 0.18, 0.22, 0.18, 1.85, 2.2, [0.95, 0.76, 0.37]);
  pushPitchedCap(lanternX + 0.06, lanternY - 0.09, 0.26, 0.26, z0 + 2.2, 0.15, [0.45, 0.34, 0.23]);

  const stalls = MARKET_BUILDINGS.slice(3, 6).map((box, i) => ({
    x: box.minX, y: box.maxY, width: box.maxX - box.minX, depth: box.maxY - box.minY,
    height: box.height, sign: 384 + i * 64,
    trim: [[0.55, 0.25, 0.15], [0.72, 0.49, 0.19], [0.38, 0.18, 0.32]][i],
  }));
  for (const stall of stalls) {
    // Projecting counter and shelf; they remain within the player's collision radius.
    box(stall.x + 0.25, stall.y, stall.width - 0.5, 0.22, 0.85, 1.05, stall.trim);
    box(stall.x - 0.22, stall.y - stall.depth + 0.25, 0.22, stall.depth - 0.5, 0.85, 1.05, stall.trim);
    for (const west of [true, false]) {
      const faceLength = west ? stall.depth : stall.width;
      const quad = (left: number, right: number, bottom: number, top: number, depth: number, color: number[], region?: number) => {
        for (const [u, z] of [[left, bottom], [right, bottom], [right, top], [left, top]]) {
          const x = west ? stall.x - depth : stall.x + faceLength - u;
          const y = west ? stall.y - u : stall.y + depth;
          verts.push(x, y, z0 + z, ...color, 1);
        }
        if (region === undefined) uvs.push(-1, -1, -1, -1, -1, -1, -1, -1);
        else uvs.push(...proceduralUV(region));
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
        base += 4;
      };
      quad(0, faceLength, 0, stall.height, 0.025, [1, 1, 1], 128);
      quad(0, faceLength, 0, 0.15, 0.05, stall.trim);
      quad(0, 0.15, 0, stall.height, 0.066, stall.trim);
      quad(faceLength - 0.15, faceLength, 0, stall.height, 0.066, stall.trim);
      quad(faceLength * 0.4, faceLength * 0.6, 0, 2.25, 0.082, stall.trim);
      for (const left of [0.2, faceLength * 0.65]) {
        quad(left, left + 0.8, 0.65, 2.25, 0.098, stall.trim);
        quad(left + 0.2, left + 0.7, 0.85, 2.05, 0.114, [0.16, 0.24, 0.32]);
        quad(left + 0.35, left + 0.45, 0.85, 2.05, 0.130, stall.trim);
      }
      quad(faceLength / 2 - 0.9, faceLength / 2 + 0.9, 2.45, 2.95, 0.08, [1, 1, 1], stall.sign);
    }
  }

  for (const i of [0, 1, 6, 7]) {
    articulateAlsatianFacades(MARKET_BUILDINGS[i], z0, surface);
  }

  if (base > MAX_UINT16_INDEX + 1) fail('courtyard props exceed u16 index space');
  return appendGeometry(mesh, verts, uvs, indices);
}

// Append the independently quantized adjacent block in the market's frame.
// Preserve the original plaza Z datum so the player eye and avatar stay grounded.
export function withMarketQuay(mesh: BuildingMeshData, atlas?: AtlasRemapSpec): BuildingMeshData {
  const manifest = buildMarketQuayManifest() as unknown as FrtileManifestJson;
  const adjacent = buildBuildingMesh(manifest, atlas);
  const z0 = -mesh.halfExtentMeters[2];
  const { x, y } = MARKET_QUAY_BLOCK_CENTER;
  const verts = Array.from(adjacent.vertexData);
  const uvs = Array.from(adjacent.uvData);
  const indices = Array.from(adjacent.indexData, index => index + mesh.vertexCount);
  for (let offset = 0; offset < verts.length; offset += FLOATS_PER_VERTEX) {
    verts[offset] += x;
    verts[offset + 1] += y;
    verts[offset + 2] += z0 + adjacent.halfExtentMeters[2];
  }
  const secondary = buildBuildingMesh(buildMarketSecondaryManifest() as unknown as FrtileManifestJson, atlas);
  const secondaryBase = mesh.vertexCount + adjacent.vertexCount;
  const fromSecondary = Array.from(secondary.vertexData);
  for (let offset = 0; offset < fromSecondary.length; offset += FLOATS_PER_VERTEX) {
    fromSecondary[offset] += MARKET_SECONDARY_BLOCK_CENTER.x;
    fromSecondary[offset + 1] += MARKET_SECONDARY_BLOCK_CENTER.y;
    fromSecondary[offset + 2] += z0 + secondary.halfExtentMeters[2];
  }
  verts.push(...fromSecondary);
  uvs.push(...secondary.uvData);
  for (const index of secondary.indexData) indices.push(index + secondaryBase);
  let base = secondaryBase + secondary.vertexCount;
  const quad = (points: number[][], color: number[], region?: number) => {
    for (const point of points) verts.push(...point, ...color, 1);
    if (region === undefined) uvs.push(...Array(points.length * 2).fill(-1));
    else uvs.push(...proceduralUV(region, points.length));
    indices.push(base, base + 1, base + 2);
    if (points.length === 4) indices.push(base, base + 2, base + 3);
    base += points.length;
  };

  const { water, farLand } = MARKET_QUAY;
  const paving = [0.48, 0.46, 0.43];
  // Existing plaza ends at x=36; extend its dry paving to the near bank.
  for (const land of [MARKET_QUAY_PAVING[0], farLand]) {
    for (let left = land.minX; left < land.maxX; left += 4) {
      for (let bottom = land.minY; bottom < land.maxY; bottom += 5) {
        const right = Math.min(left + 4, land.maxX);
        const top = Math.min(bottom + 5, land.maxY);
        quad([[left, bottom, z0], [right, bottom, z0], [right, top, z0], [left, top, z0]], paving, 256);
      }
    }
  }
  // Recessed canal. Masonry retaining faces run from street grade to
  // shelf floor, interrupted only by the access ramps and south bridge.
  const access = MARKET_CANAL_ACCESS;
  const floor = z0 - water.dropMeters - MARKET_WADE_DEPTH;
  const deepFloor = z0 - water.dropMeters - MARKET_DEEP_DEPTH;
  for (const [bank, direction] of [[water.minX, 1], [water.maxX, -1]]) {
    const rampEnd = direction > 0 ? MARKET_CANAL_ACCESS_RECTS[0].maxX : MARKET_CANAL_ACCESS_RECTS[1].minX;
    const shelfEnd = direction > 0 ? MARKET_SHALLOWS[0].maxX : MARKET_SHALLOWS[1].minX;
    const stone = [0.66, 0.58, 0.48];
    for (const { minY: bottom, maxY: top } of MARKET_BANK_SEGMENTS) {
      quad([[bank, bottom, floor], [bank, top, floor], [bank, top, z0], [bank, bottom, z0]], stone, 0);
      quad([[bank, bottom, floor], [shelfEnd, bottom, floor], [shelfEnd, top, floor], [bank, top, floor]], [0.57, 0.50, 0.43], 256);
      const coping = bank - direction * 0.25;
      quad([[bank, bottom, z0 + 0.02], [coping, bottom, z0 + 0.02], [coping, top, z0 + 0.02], [bank, top, z0 + 0.02]], [0.68, 0.63, 0.54]);
    }
    quad([[bank, access.minY, z0], [rampEnd, access.minY, floor], [rampEnd, access.maxY, floor], [bank, access.maxY, z0]], stone, 256);
    quad([[rampEnd, access.minY, floor], [shelfEnd, access.minY, floor], [shelfEnd, access.maxY, floor], [rampEnd, access.maxY, floor]], [0.57, 0.50, 0.43], 256);
    // Close the vertical edges of the sloped access bay.
    for (const y of [access.minY, access.maxY]) {
      quad([[bank, y, z0], [rampEnd, y, floor], [bank, y, floor]], stone, 0);
    }
    for (const crossing of MARKET_BRIDGES) quad([[bank, crossing.minY, floor], [shelfEnd, crossing.minY, floor], [shelfEnd, crossing.maxY, floor], [bank, crossing.maxY, floor]], [0.57, 0.50, 0.43], 256);
    quad([[shelfEnd, water.minY, floor], [shelfEnd, water.maxY, floor], [shelfEnd, water.maxY, deepFloor], [shelfEnd, water.minY, deepFloor]], [0.45, 0.42, 0.36], 0);
  }
  quad([[MARKET_SHALLOWS[0].maxX, water.minY, deepFloor], [MARKET_SHALLOWS[1].minX, water.minY, deepFloor],
    [MARKET_SHALLOWS[1].minX, water.maxY, deepFloor], [MARKET_SHALLOWS[0].maxX, water.maxY, deepFloor]], [0.42, 0.40, 0.36], 256);

  // Both crossings are dry, seated on the quays with stone deck edges.
  for (const bridge of MARKET_BRIDGES) {
    for (let start = bridge.minX; start < bridge.maxX; start += 2) {
      const end = Math.min(start + 2, bridge.maxX);
      quad([[start, bridge.minY, z0], [end, bridge.minY, z0], [end, bridge.maxY, z0], [start, bridge.maxY, z0]], [0.62, 0.57, 0.49], 256);
    }
    for (const edge of [bridge.minY, bridge.maxY]) {
      quad([[bridge.minX, edge, z0 - 0.3], [bridge.maxX, edge, z0 - 0.3], [bridge.maxX, edge, z0], [bridge.minX, edge, z0]], [0.57, 0.48, 0.38], 0);
    }
  }

  for (const [i, bounds] of MARKET_QUAY_BUILDINGS.entries()) {
    for (const [section, bay] of MARKET_QUAY_ROOF_BAYS[i].entries()) roofBay(bay, z0, quad, i + section + 8, bounds);
    articulateAlsatianFacades(bounds, z0, quad);
  }

  for (const [i, bounds] of MARKET_SECONDARY_BUILDINGS.entries()) {
    for (const [section, bay] of MARKET_SECONDARY_ROOF_BAYS[i].entries()) roofBay(bay, z0, quad, i + section + 11, bounds);
    articulateAlsatianFacades(bounds, z0, quad);
  }
  const platform = MARKET_TRAM_STOP;
  const shelter = MARKET_TRAM_SHELTER;
  const top = z0 + 0.06;
  quad([[platform.minX, platform.minY, top], [platform.maxX, platform.minY, top], [platform.maxX, platform.maxY, top], [platform.minX, platform.maxY, top]], [0.72, 0.62, 0.46], 256);
  const corners = [[platform.minX, platform.minY], [platform.maxX, platform.minY], [platform.maxX, platform.maxY], [platform.minX, platform.maxY]];
  for (let i = 0; i < 4; i++) {
    const a = corners[i], b = corners[(i + 1) % 4];
    quad([[...a, z0], [...b, z0], [...b, top], [...a, top]], [0.64, 0.52, 0.38]);
  }
  const shelterCorners = [[shelter.minX, shelter.minY], [shelter.maxX, shelter.minY], [shelter.maxX, shelter.maxY], [shelter.minX, shelter.maxY]];
  for (let i = 0; i < 4; i++) {
    const a = shelterCorners[i], b = shelterCorners[(i + 1) % 4];
    quad([[...a, top], [...b, top], [...b, z0 + 2.35], [...a, z0 + 2.35]], [0.80, 0.85, 0.88], 576);
  }
  quad(shelterCorners.map(p => [...p, z0 + 2.35]), [0.58, 0.31, 0.20], 192);

  if (base > MAX_UINT16_INDEX + 1) fail('quay exceeds u16 index space');
  const combined = appendGeometry(mesh, verts, uvs, indices, [Math.max(Math.abs(MARKET_WORLD_BOUNDS.minX), MARKET_WORLD_BOUNDS.maxX), Math.max(Math.abs(MARKET_WORLD_BOUNDS.minY), MARKET_WORLD_BOUNDS.maxY), mesh.halfExtentMeters[2]]);
  return { ...combined, buildingCount: mesh.buildingCount + adjacent.buildingCount + secondary.buildingCount };
}

// Road overlays have physically distinct heights above the plaza/bridge. All source
// rectangles are shared with the minimap; rail heads use 1.435 m gauge.
export function withMarketStreets(mesh: BuildingMeshData): BuildingMeshData {
  const ground = -mesh.halfExtentMeters[2];
  const verts: number[] = [], uvs: number[] = [], indices: number[] = [];
  let base = mesh.vertexCount;
  const rect = (b: { minX: number; maxX: number; minY: number; maxY: number }, z: number, rgb: number[]) => {
    for (const [x, y] of [[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]]) {
      verts.push(x, y, ground + z, ...rgb, 1);
    }
    uvs.push(...Array(8).fill(-1));
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    base += 4;
  };
  const seatedStrip = (b: { minX: number; maxX: number; minY: number; maxY: number }, bottom: number, top: number, rgb: number[]) => {
    rect(b, top, rgb);
    const corners = [[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]];
    for (let i = 0; i < 4; i++) {
      const a = corners[i], c = corners[(i + 1) % 4];
      for (const [x, y, z] of [[...a, bottom], [...c, bottom], [...c, top], [...a, top]]) {
        verts.push(x, y, ground + z, ...rgb, 1);
      }
      uvs.push(...Array(8).fill(-1));
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      base += 4;
    }
  };
  const curb = [0.58, 0.56, 0.49];
  for (const [i, road] of MARKET_ROADS.entries()) {
    seatedStrip(road, 0, 0.025, [0.27, 0.29, 0.31]);
    if (i === 0) {
      for (const y of [road.minY, road.maxY - 0.14]) seatedStrip({ ...road, minY: y, maxY: y + 0.14 }, 0.025, 0.055, curb);
      for (let x = road.minX + 0.4; x < road.maxX - 0.4; x += 1.6) {
        seatedStrip({ minX: x, maxX: x + 0.18, minY: MARKET_RAILS[0].minY - 0.22, maxY: MARKET_RAILS[1].maxY + 0.22 }, 0.025, 0.035, [0.36, 0.32, 0.28]);
      }
    } else {
      for (const x of [road.minX, road.maxX - 0.14]) seatedStrip({ ...road, minX: x, maxX: x + 0.14 }, 0.025, 0.055, curb);
      const center = (road.minX + road.maxX) / 2;
      for (let y = road.minY + 1; y < road.maxY - 1; y += 5) {
        rect({ minX: center - 0.055, maxX: center + 0.055, minY: y, maxY: y + 2 }, 0.035, [0.76, 0.75, 0.67]);
      }
    }
  }
  for (const rail of MARKET_RAILS) {
    seatedStrip({ ...rail, minY: rail.minY - 0.035, maxY: rail.maxY + 0.035 }, 0.025, 0.045, [0.13, 0.14, 0.15]);
    seatedStrip(rail, 0.045, 0.055, [0.66, 0.68, 0.70]);
  }
  if (base > MAX_UINT16_INDEX + 1) fail('street exceeds u16 index space');
  return appendGeometry(mesh, verts, uvs, indices);
}

// Door variants share the static mesh and indexed draw; the renderer selects
// one leaf per vestibule. Both are seated on grade with explicit returns.
export function withMarketDoors(mesh: BuildingMeshData): BuildingMeshData {
  const z0 = -mesh.halfExtentMeters[2];
  const verts: number[] = [], uvs: number[] = [], indices: number[] = [];
  let base = mesh.vertexCount;
  const quad = (points: number[][], color: number[], region: number) => {
    for (const p of points) verts.push(...p, ...color, 1);
    uvs.push(...proceduralUV(region));
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    base += 4;
  };
  const box = (b: { minX: number; maxX: number; minY: number; maxY: number }, bottom: number, top: number, rgb: number[], region: number) => {
    const corners = [[b.minX,b.minY],[b.maxX,b.minY],[b.maxX,b.maxY],[b.minX,b.maxY]];
    for (let i = 0; i < 4; i++) {
      const a = corners[i], c = corners[(i + 1) % 4];
      quad([[...a,z0+bottom],[...c,z0+bottom],[...c,z0+top],[...a,z0+top]], rgb, region);
    }
    quad(corners.map(p => [...p,z0+top]), rgb, region);
    quad([...corners].reverse().map(p => [...p,z0+bottom]), rgb, region);
  };
  for (const door of MARKET_DOORS) {
    for (const wall of door.sideWalls) box(wall, -MARKET_LAYER_EPSILON, door.height + MARKET_LAYER_EPSILON, [0.89,0.81,0.66], 128);
    box(door.lintel, door.height - MARKET_LAYER_EPSILON, door.roofHeight, [0.64,0.43,0.31], 64);
    box(door.cap, door.roofHeight - MARKET_LAYER_EPSILON, door.roofHeight + 0.16, [0.83,0.61,0.48], 192);
  }
  const staticIndexCount = mesh.indexCount + indices.length;
  const doorRanges: DoorDrawRange[] = [];
  for (const door of MARKET_DOORS) {
    const closedStart = mesh.indexCount + indices.length;
    box(door.closed, -MARKET_LAYER_EPSILON, door.height, [0.62,0.43,0.29], 64);
    const openStart = mesh.indexCount + indices.length;
    box(door.open, -MARKET_LAYER_EPSILON, door.height, [0.62,0.43,0.29], 64);
    doorRanges.push({ id: door.id, closedStart, openStart, count: openStart - closedStart });
  }
  if (base > MAX_UINT16_INDEX + 1) fail('door vestibules exceed u16 index space');
  return { ...appendGeometry(mesh, verts, uvs, indices), staticIndexCount, doorRanges };
}
