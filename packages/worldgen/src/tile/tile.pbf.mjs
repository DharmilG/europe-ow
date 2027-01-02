import { inflateSync } from 'node:zlib';

function zigzagDecode(u) {
  const value = (u >> 1n) ^ -(u & 1n);
  const n = Number(value);
  if (!Number.isSafeInteger(n)) throw new Error(`sint value out of safe range: ${value}`);
  return n;
}

function readUvarint(buf, pos, end) {
  let result = 0n;
  let shift = 0n;
  for (let i = 0; i < 10; i++) {
    if (pos >= end) throw new Error(`truncated varint at offset ${pos}`);
    const byte = buf[pos++];
    result |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return { value: result, next: pos };
    shift += 7n;
  }
  throw new Error(`varint too long at offset ${pos}`);
}

function parseFields(buf, start, end, context) {
  const fields = [];
  let pos = start;
  while (pos < end) {
    const tagOffset = pos;
    const tag = readUvarint(buf, pos, end);
    pos = tag.next;
    const field = Number(tag.value >> 3n);
    const wire = Number(tag.value & 7n);
    if (field <= 0) throw new Error(`${context}: invalid field number at offset ${tagOffset}`);
    if (wire === 0) {
      const v = readUvarint(buf, pos, end);
      pos = v.next;
      fields.push({ field, wire, uvarint: v.value });
    } else if (wire === 2) {
      const len = readUvarint(buf, pos, end);
      pos = len.next;
      const size = Number(len.value);
      if (pos + size > end) throw new Error(`${context}: truncated length-delimited field at offset ${tagOffset}`);
      fields.push({ field, wire, bytes: buf.subarray(pos, pos + size) });
      pos += size;
    } else if (wire === 5 || wire === 1) {
      const size = wire === 5 ? 4 : 8;
      if (pos + size > end) throw new Error(`${context}: truncated fixed-width field at offset ${tagOffset}`);
      fields.push({ field, wire, bytes: buf.subarray(pos, pos + size) });
      pos += size;
    } else {
      throw new Error(`${context}: unsupported wire type ${wire} at offset ${tagOffset}`);
    }
  }
  return fields;
}

function packedUvarints(bytes, context) {
  const out = [];
  let pos = 0;
  while (pos < bytes.length) {
    const v = readUvarint(bytes, pos, bytes.length);
    out.push(v.value);
    pos = v.next;
  }
  void context;
  return out;
}

const packedSInts = (bytes) => packedUvarints(bytes).map(zigzagDecode);
const packedUInts = (bytes) => packedUvarints(bytes).map((v) => Number(v));

export function* readPbfBlobs(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
  let offset = 0;
  while (offset < buf.length) {
    if (offset + 4 > buf.length) throw new Error(`truncated blob header length at offset ${offset}`);
    const headerLength = buf.readUInt32BE(offset);
    const headerStart = offset + 4;
    const headerEnd = headerStart + headerLength;
    if (headerEnd > buf.length) throw new Error(`truncated blob header at offset ${offset}`);
    const headerFields = parseFields(buf, headerStart, headerEnd, `BlobHeader at ${offset}`);
    const typeField = headerFields.find((f) => f.field === 1 && f.wire === 2);
    const sizeField = headerFields.find((f) => f.field === 3 && f.wire === 0);
    if (!typeField) throw new Error(`BlobHeader at offset ${offset} missing type`);
    if (!sizeField) throw new Error(`BlobHeader at offset ${offset} missing datasize`);
    const type = typeField.bytes.toString('utf8');
    const dataSize = Number(sizeField.uvarint);
    const blobEnd = headerEnd + dataSize;
    if (blobEnd > buf.length) throw new Error(`truncated blob data at offset ${offset} (type ${type})`);

    const blobFields = parseFields(buf, headerEnd, blobEnd, `Blob at ${offset}`);
    const rawField = blobFields.find((f) => f.field === 2 && f.wire === 2);
    const zlibField = blobFields.find((f) => f.field === 3 && f.wire === 2);
    const rawSizeField = blobFields.find((f) => f.field === 1 && f.wire === 0);
    let data;
    if (rawField) {
      data = rawField.bytes;
    } else if (zlibField) {
      try {
        data = inflateSync(zlibField.bytes);
      } catch (error) {
        throw new Error(`zlib inflate failed for blob at offset ${offset}: ${error.message}`);
      }
    } else {
      throw new Error(`Blob at offset ${offset} has neither raw nor zlib data`);
    }
    if (rawSizeField && Number(rawSizeField.uvarint) !== data.length) {
      throw new Error(`Blob at offset ${offset}: raw_size ${rawSizeField.uvarint} != decoded ${data.length}`);
    }
    yield { type, data: Buffer.from(data), offset };
    offset = blobEnd;
  }
}

export function parseHeaderBbox(data) {
  const fields = parseFields(data, 0, data.length, 'OSMHeader');
  const bboxField = fields.find((f) => f.field === 1 && f.wire === 2);
  if (!bboxField) return null;
  const bboxFields = parseFields(bboxField.bytes, 0, bboxField.bytes.length, 'OSMHeader.BBox');
  const sint = (field) => {
    const f = bboxFields.find((x) => x.field === field && x.wire === 0);
    return f ? zigzagDecode(f.uvarint) / 1e9 : null;
  };
  const bbox = { minLon: sint(1), maxLon: sint(2), maxLat: sint(3), minLat: sint(4) };
  return Object.values(bbox).every((v) => v !== null) ? bbox : null;
}

function stringAt(strings, index, context) {
  if (!Number.isInteger(index) || index < 0 || index >= strings.length) {
    throw new Error(`${context}: string table index ${index} out of range (size ${strings.length})`);
  }
  return strings[index];
}

function parseDenseNodes(bytes, nodes, strings, block, stats, context, retentionBbox) {
  const fields = parseFields(bytes, 0, bytes.length, context);
  const ids = fields.filter((f) => f.field === 1 && f.wire === 2).flatMap((f) => packedSInts(f.bytes));
  const lats = fields.filter((f) => f.field === 8 && f.wire === 2).flatMap((f) => packedSInts(f.bytes));
  const lons = fields.filter((f) => f.field === 9 && f.wire === 2).flatMap((f) => packedSInts(f.bytes));
  const keysVals = fields.filter((f) => f.field === 10 && f.wire === 2).flatMap((f) => packedUInts(f.bytes));
  if (ids.length !== lats.length || ids.length !== lons.length) {
    throw new Error(`${context}: dense node id/lat/lon counts diverge (${ids.length}/${lats.length}/${lons.length})`);
  }
  let id = 0, lat = 0, lon = 0, kv = 0;
  ids.forEach((idDelta, i) => {
    id += idDelta;
    lat += lats[i];
    lon += lons[i];
    const tags = {};
    while (kv < keysVals.length) {
      const keyIndex = keysVals[kv++];
      if (keyIndex === 0) break;
      if (kv >= keysVals.length) throw new Error(`${context}: dense keys_vals truncated at node ${i}`);
      const valIndex = keysVals[kv++];
      tags[stringAt(strings, keyIndex, context)] = stringAt(strings, valIndex, context);
    }
    const nodeLon = (block.lonOffset + lon * block.granularity) * 1e-9;
    const nodeLat = (block.latOffset + lat * block.granularity) * 1e-9;
    if (!retentionBbox
      || (nodeLon >= retentionBbox.minLon && nodeLon <= retentionBbox.maxLon
        && nodeLat >= retentionBbox.minLat && nodeLat <= retentionBbox.maxLat)) {
      nodes.set(id, [nodeLon, nodeLat]);
    }
    void tags;
    stats.denseNodes++;
  });
}

function parseWay(bytes, strings, nodes, options, stats, buildings, context) {
  const fields = parseFields(bytes, 0, bytes.length, context);
  const idField = fields.find((f) => f.field === 1 && f.wire === 0);
  if (!idField) throw new Error(`${context}: way missing id`);
  const wayId = zigzagDecode(idField.uvarint);
  stats.ways++;
  const keys = fields.filter((f) => f.field === 2 && f.wire === 2).flatMap((f) => packedUInts(f.bytes));
  const vals = fields.filter((f) => f.field === 3 && f.wire === 2).flatMap((f) => packedUInts(f.bytes));
  if (keys.length !== vals.length) throw new Error(`${context}: way ${wayId} keys/vals count mismatch`);
  const tags = {};
  keys.forEach((keyIndex, i) => {
    tags[stringAt(strings, keyIndex, context)] = stringAt(strings, vals[i], context);
  });
  if (!('building' in tags) || tags.building === 'no') {
    stats.skippedNonBuilding++;
    return;
  }

  const nodeDeltas = fields.filter((f) => f.field === 8 && f.wire === 2).flatMap((f) => packedSInts(f.bytes));
  let nodeId = 0;
  const ring = [];
  for (const delta of nodeDeltas) {
    nodeId += delta;
    const node = nodes.get(nodeId);
    if (!node) {
      if (options.onMissingNode === 'error') throw new Error(`${context}: way ${wayId} references missing node ${nodeId}`);
      stats.skippedMissingNode++;
      return;
    }
    ring.push([node[0], node[1]]);
  }
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (!first || first[0] !== last[0] || first[1] !== last[1]) {
    stats.skippedOpenRing++;
    return;
  }
  const openRing = ring.slice(0, -1);
  let sumLon = 0, sumLat = 0;
  let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
  for (const [lon, lat] of openRing) {
    sumLon += lon; sumLat += lat;
    if (lon < minLon) minLon = lon;
    if (lat < minLat) minLat = lat;
    if (lon > maxLon) maxLon = lon;
    if (lat > maxLat) maxLat = lat;
  }
  const bbox = options.bbox;
  if (bbox) {
    const centroidLon = sumLon / openRing.length;
    const centroidLat = sumLat / openRing.length;
    if (options.intersectsBbox ? (maxLon < bbox.minLon || minLon > bbox.maxLon || maxLat < bbox.minLat || minLat > bbox.maxLat)
      : (centroidLon < bbox.minLon || centroidLon > bbox.maxLon || centroidLat < bbox.minLat || centroidLat > bbox.maxLat)) {
      stats.skippedOutsideBounds++;
      return;
    }
  }
  let levels = 1;
  if ('building:levels' in tags) {
    const match = String(tags['building:levels']).match(/\d+(?:[.,]\d+)?/);
    if (match) {
      levels = Math.max(1, Math.round(parseFloat(match[0].replace(',', '.'))));
    }
  }
  buildings.push({
    id: `osm:${wayId}`,
    name: tags.name ?? `osm:${wayId}`,
    levels,
    ring: openRing,
    bbox: { minLon, minLat, maxLon, maxLat },
  });
  stats.buildings++;
}
export function parseOsmPbf(input, options = {}) {
  const bbox = options.bbox ?? null;
  if (bbox) {
    for (const [key, value] of Object.entries(bbox)) {
      if (!Number.isFinite(value)) throw new Error(`invalid bbox ${key}: ${value}`);
    }
    if (!(bbox.minLon < bbox.maxLon && bbox.minLat < bbox.maxLat)) {
      throw new Error(`invalid bbox (min must be < max): ${JSON.stringify(bbox)}`);
    }
  }
  const stats = {
    blobCount: 0, dataBlocks: 0, headerBlocks: 0, unknownBlobs: 0,
    denseNodes: 0, retainedNodes: 0, relations: 0, ways: 0, buildings: 0,
    skippedNonBuilding: 0, skippedOpenRing: 0,
    skippedMissingNode: 0, skippedOutsideBounds: 0,
  };
  const margin = options.retentionMarginDeg ?? 0.02;
  if (!(margin >= 0)) throw new Error(`invalid retentionMarginDeg: ${margin}`);
  const retentionBbox = bbox ? {
    minLon: bbox.minLon - margin, maxLon: bbox.maxLon + margin,
    minLat: bbox.minLat - margin, maxLat: bbox.maxLat + margin,
  } : null;
  const nodes = new Map(); // persists across blocks (see doc comment)
  let headerBbox = null;
  const buildings = [];

  for (const blob of readPbfBlobs(input)) {
    stats.blobCount++;
    if (blob.type === 'OSMHeader') {
      stats.headerBlocks++;
      headerBbox = parseHeaderBbox(blob.data);
      if (bbox && headerBbox) {
        const inside = bbox.minLon >= headerBbox.minLon && bbox.maxLon <= headerBbox.maxLon
          && bbox.minLat >= headerBbox.minLat && bbox.maxLat <= headerBbox.maxLat;
        if (!inside) {
          throw new Error(`requested bbox ${JSON.stringify(bbox)} is outside OSMHeader bbox ${JSON.stringify(headerBbox)}`);
        }
      }
      continue;
    }
    if (blob.type !== 'OSMData') {
      stats.unknownBlobs++;
      continue;
    }
    stats.dataBlocks++;

    const blockFields = parseFields(blob.data, 0, blob.data.length, `PrimitiveBlock at ${blob.offset}`);
    const strings = [];
    for (const f of blockFields.filter((x) => x.field === 1 && x.wire === 2)) {
      for (const s of parseFields(f.bytes, 0, f.bytes.length, 'StringTable')) {
        if (s.field === 1 && s.wire === 2) strings.push(s.bytes.toString('utf8'));
      }
    }
    const block = { granularity: 100, latOffset: 0, lonOffset: 0 };
    for (const f of blockFields) {
      if (f.field === 17 && f.wire === 0) block.granularity = Number(f.uvarint);
      if (f.field === 18 && f.wire === 0) block.latOffset = zigzagDecode(f.uvarint);
      if (f.field === 19 && f.wire === 0) block.lonOffset = zigzagDecode(f.uvarint);
    }
    if (block.granularity <= 0) throw new Error(`PrimitiveBlock at ${blob.offset}: granularity must be > 0`);

    for (const groupField of blockFields.filter((x) => x.field === 2 && x.wire === 2)) {
      const group = parseFields(groupField.bytes, 0, groupField.bytes.length, 'PrimitiveGroup');
      if (group.some((f) => f.field === 1)) {
        throw new Error('legacy Node records (PrimitiveGroup field 1) are unsupported; DenseNodes expected');
      }
      for (const dense of group.filter((x) => x.field === 2 && x.wire === 2)) {
        parseDenseNodes(dense.bytes, nodes, strings, block, stats, 'DenseNodes', retentionBbox);
      }
      for (const way of group.filter((x) => x.field === 3 && x.wire === 2)) {
        parseWay(way.bytes, strings, nodes, options, stats, buildings, 'Way');
      }
      stats.relations += group.filter((x) => x.field === 5).length;
    }
  }
  stats.retainedNodes = nodes.size;
  if (stats.dataBlocks === 0) {
    throw new Error('no OSMData blocks found in PBF stream');
  }
  let origin = null;
  if (buildings.length > 0) {
    let sumLon = 0, sumLat = 0, count = 0;
    for (const building of buildings) {
      for (const [lon, lat] of building.ring) { sumLon += lon; sumLat += lat; count++; }
    }
    origin = { lon: sumLon / count, lat: sumLat / count };
  }
  return { buildings, headerBbox, origin, stats };
}
