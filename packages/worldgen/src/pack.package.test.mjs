import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { fnv1a64, fnv1a64Hex } from './pack.types.mjs';
import {
  buildPack,
  parsePackHeader,
  writePackFiles,
  PACK_HEADER_BYTES,
  PACK_CHUNK_ENTRY_BYTES,
} from './pack.package.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const CREATED = '2026-12-28T00:00:00Z';
const sampleChunks = () => [
  { id: 'test:alpha', payload: Buffer.from('{"hello":"world"}', 'utf8') },
  { id: 'test:beta', payload: Buffer.from([0, 1, 2, 255]) },
];

test('binary layout: header, chunk table, payloads, sorted index', () => {
  const { binary, sidecar } = buildPack({ packId: 'test-pack', createdUtc: CREATED, chunks: sampleChunks() });
  assert.equal(binary.toString('ascii', 0, 4), 'FRPK');
  assert.equal(binary.readUInt32LE(4), 1);
  assert.equal(binary.readUInt32LE(8), PACK_HEADER_BYTES);
  assert.equal(binary.readUInt32LE(12), 2);

  const payloadStart = PACK_HEADER_BYTES + 2 * PACK_CHUNK_ENTRY_BYTES; // 53 + 64 = 117
  assert.equal(sidecar.chunks[0].offset, payloadStart);
  assert.equal(binary.subarray(payloadStart, payloadStart + 4).toString('utf8'), '{"he');
  assert.equal(sidecar.header.byteLength, binary.length);
  assert.equal(sidecar.index.offset + 2 * 16, binary.length);

  // Chunk-table idHash bytes are canonical FNV-1a, little-endian.
  assert.equal(binary.readBigUInt64LE(PACK_HEADER_BYTES), fnv1a64('test:alpha'));
  assert.equal(binary.readBigUInt64LE(PACK_HEADER_BYTES + 32), fnv1a64('test:beta'));
});

test('sidecar validates against frpak.schema.json (ajv)', async () => {
  const { sidecar } = buildPack({ packId: 'test-pack', createdUtc: CREATED, chunks: sampleChunks() });
  const schema = JSON.parse(await readFile(join(root, 'schemas', 'frpak.schema.json'), 'utf8'));
  const ajv = new Ajv2020({ strict: false, logger: false });
  const validate = ajv.compile(schema);
  assert.ok(validate(sidecar), ajv.errorsText(validate.errors));
});

test('parsePackHeader round-trips buildPack output', () => {
  const { binary, sidecar } = buildPack({ packId: 'test-pack', createdUtc: CREATED, chunks: sampleChunks() });
  const parsed = parsePackHeader(binary);
  assert.equal(parsed.magic, 'FRPK');
  assert.equal(parsed.packId, 'test-pack');
  assert.equal(parsed.chunkCount, 2);
  assert.equal(parsed.indexOffset, sidecar.index.offset);
  assert.deepEqual(
    parsed.chunks.map((c) => c.idHashHex),
    sampleChunks().map((c) => fnv1a64Hex(c.id)),
  );
  assert.deepEqual(parsed.index.map((e) => e.offset), parsed.chunks.map((c) => c.offset));
  assert.throws(() => parsePackHeader(binary.subarray(0, 20)), /truncated/);
  assert.throws(() => parsePackHeader(Buffer.from('NOPE' + 'x'.repeat(60))), /bad pack magic/);
});

test('invalid inputs are rejected loudly', () => {
  assert.throws(
    () => buildPack({ packId: 'this-pack-id-is-too-long', createdUtc: CREATED, chunks: sampleChunks() }),
    /16 bytes max/,
  );
  assert.throws(
    () => buildPack({ packId: 'ok', createdUtc: CREATED, chunks: [{ id: 'Bad Id', payload: Buffer.from('x') }] }),
    /invalid chunk id/,
  );
  assert.throws(
    () => buildPack({ packId: 'ok', createdUtc: CREATED, chunks: [{ id: 'a', payload: 'string!' }] }),
    /Uint8Array/,
  );
  assert.throws(
    () => buildPack({ packId: 'ok', createdUtc: CREATED, chunks: [] }),
    /non-empty/,
  );
});

test('writePackFiles writes binary + sidecar that parse back identically', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'erw-pack-'));
  try {
    const { binaryPath, sidecarPath, binary, sidecar } = await writePackFiles({
      outDir: dir,
      packId: 'test-pack',
      createdUtc: CREATED,
      chunks: sampleChunks(),
    });
    const diskBinary = await readFile(binaryPath);
    const diskSidecar = JSON.parse(await readFile(sidecarPath, 'utf8'));
    assert.ok(diskBinary.equals(binary));
    assert.deepEqual(diskSidecar, sidecar);
    assert.equal(parsePackHeader(diskBinary).packId, 'test-pack');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
