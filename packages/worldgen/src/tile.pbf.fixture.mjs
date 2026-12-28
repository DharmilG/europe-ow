// Tiny synthetic OSM PBF encoder used only by tests / check:fixture to
// exercise the real reader in tile.pbf.mjs. Builds a valid 3-block PBF
// (OSMHeader + 2 OSMData blocks, second zlib-compressed) with 8 nodes,
// 2 building ways, 1 highway way (non-building), and 1 building way
// referencing a missing node (must be skipped + counted, not fatal).
// Granularity 100, offsets 0 — coordinates are exact multiples.

import { deflateSync } from 'node:zlib';

function uvarintBytes(value) {
  let v = BigInt(value);
  const out = [];
  do {
    let byte = Number(v & 0x7fn);
    v >>= 7n;
    if (v !== 0n) byte |= 0x80;
    out.push(byte);
  } while (v !== 0n);
  return Uint8Array.from(out);
}

function zigzag(value) {
  const v = BigInt(Math.trunc(value));
  return v >= 0n ? v * 2n : -v * 2n - 1n;
}

function concat(parts) {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.length; }
  return out;
}

const fieldVarint = (field, value) =>
  concat([uvarintBytes(field * 8 + 0), uvarintBytes(value)]);
const fieldSInt = (field, value) =>
  concat([uvarintBytes(field * 8 + 0), uvarintBytes(zigzag(value))]);
const fieldBytes = (field, bytes) =>
  concat([uvarintBytes(field * 8 + 2), uvarintBytes(bytes.length), bytes]);
const packedSInt = (field, values) =>
  fieldBytes(field, concat(values.map((v) => uvarintBytes(zigzag(v)))));
const packedUInt = (field, values) =>
  fieldBytes(field, concat(values.map((v) => uvarintBytes(v))));
const utf8 = (s) => Buffer.from(s, 'utf8');

function deltas(values) {
  const out = [];
  let prev = 0;
  for (const value of values) { out.push(value - prev); prev = value; }
  return out;
}

function encodeDenseNodes(nodes, stringIndex) {
  const keysVals = [];
  for (const node of nodes) {
    for (const [key, val] of Object.entries(node.tags ?? {})) {
      keysVals.push(stringIndex.get(key), stringIndex.get(val));
    }
    keysVals.push(0);
  }
  const GRANULARITY = 100;
  const toInt = (deg) => Math.round((deg * 1e9) / GRANULARITY);
  return concat([
    packedSInt(1, deltas(nodes.map((n) => n.id))),
    packedSInt(8, deltas(nodes.map((n) => toInt(n.lat)))),
    packedSInt(9, deltas(nodes.map((n) => toInt(n.lon)))),
    packedUInt(10, keysVals),
  ]);
}

function encodeWay(way, stringIndex) {
  return concat([
    fieldSInt(1, way.id),
    packedUInt(2, Object.keys(way.tags).map((k) => stringIndex.get(k))),
    packedUInt(3, Object.values(way.tags).map((v) => stringIndex.get(v))),
    packedSInt(8, deltas(way.nodes)),
  ]);
}

function encodeBlock({ nodes, ways }) {
  const strings = [''];
  const stringIndex = new Map([['', 0]]);
  const intern = (s) => {
    if (!stringIndex.has(s)) { stringIndex.set(s, strings.length); strings.push(s); }
  };
  for (const obj of [...nodes, ...ways]) {
    for (const [k, v] of Object.entries(obj.tags ?? {})) { intern(k); intern(v); }
  }
  const stringTable = concat(strings.map((s) => fieldBytes(1, utf8(s))));
  const group = concat([
    fieldBytes(2, encodeDenseNodes(nodes, stringIndex)),
    ...ways.map((way) => fieldBytes(3, encodeWay(way, stringIndex))),
  ]);
  return concat([
    fieldBytes(1, stringTable),
    fieldBytes(2, group),
    fieldVarint(17, 100), // granularity
  ]);
}

function encodeBlob(blockBytes, { compress }) {
  return compress
    ? fieldBytes(3, deflateSync(blockBytes)) // Blob.zlib_data = 3
    : concat([fieldVarint(1, blockBytes.length), fieldBytes(2, blockBytes)]); // raw_size=1, raw=2
}

function frameBlock(type, blobBytes) {
  const header = concat([fieldBytes(1, utf8(type)), fieldVarint(3, blobBytes.length)]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(header.length, 0);
  return concat([length, header, blobBytes]);
}

/** Header bbox baked into the synthetic file (nanodegrees). */
export const SYNTHETIC_PBF_BBOX = Object.freeze({
  minLon: 7.751, maxLon: 7.754, minLat: 48.584, maxLat: 48.586,
});

const NODES_A = [
  { id: 101, lon: 7.7515, lat: 48.5846 },
  { id: 102, lon: 7.7523, lat: 48.5846 },
  { id: 103, lon: 7.7523, lat: 48.5850 },
  { id: 104, lon: 7.7515, lat: 48.5850 },
];
const NODES_B = [
  { id: 105, lon: 7.7527, lat: 48.5846 },
  { id: 106, lon: 7.7535, lat: 48.5846 },
  { id: 107, lon: 7.7535, lat: 48.5852 },
  { id: 108, lon: 7.7527, lat: 48.5852 },
];

/**
 * Build a one-building PBF with caller-supplied way tags (quirk
 * regressions: building:levels spellings, etc.). Way id is 301 on the
 * NODES_A footprint.
 */
export function makeSingleBuildingPbf(tags) {
  const block = encodeBlock({
    nodes: NODES_A,
    ways: [{ id: 301, nodes: [101, 102, 103, 104, 101], tags }],
  });
  return frameBlock('OSMData', encodeBlob(block, { compress: false }));
}

/** Build the tiny synthetic .osm.pbf byte stream (Uint8Array). */
export function buildSyntheticPbf() {
  const bbox = SYNTHETIC_PBF_BBOX;
  const toNano = (deg) => Math.round(deg * 1e9);
  const headerBlock = fieldBytes(1, concat([
    fieldSInt(1, toNano(bbox.minLon)),
    fieldSInt(2, toNano(bbox.maxLon)),
    fieldSInt(3, toNano(bbox.maxLat)),
    fieldSInt(4, toNano(bbox.minLat)),
  ]));

  const block1 = encodeBlock({
    nodes: NODES_A,
    ways: [
      {
        id: 201,
        nodes: [101, 102, 103, 104, 101],
        tags: { building: 'yes', name: 'Fixture PBF House', 'building:levels': '3' },
      },
      { id: 203, nodes: [101, 999, 102, 999, 101], tags: { building: 'yes' } }, // missing node 999
    ],
  });
  const block2 = encodeBlock({
    nodes: NODES_B,
    ways: [
      { id: 202, nodes: [105, 106, 107, 108, 105], tags: { building: 'house', name: 'Fixture PBF House B' } },
      { id: 204, nodes: [105, 106, 107, 108, 105], tags: { highway: 'residential' } },
    ],
  });

  return concat([
    frameBlock('OSMHeader', encodeBlob(headerBlock, { compress: false })),
    frameBlock('OSMData', encodeBlob(block1, { compress: false })),
    frameBlock('OSMData', encodeBlob(block2, { compress: true })),
  ]);
}
