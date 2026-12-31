import { test, describe } from 'node:test';
import assert from 'node:assert';
import { join } from 'node:path';
import { rm } from 'node:fs/promises';
import os from 'os';
import * as packPackage from '../../src/pack/pack.package.mjs';

const fixedUtc = '2026-12-29T00:00:00Z';

async function withTempDir(run) {
  const dir = join(os.tmpdir(), `pack-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  try {
    return await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

describe('Pack', () => {
  describe('CODEC_NONE round-trip', () => {
    test('verify chunk count and index offset correctness', async () => {
      const chunks = [
        { id: 'water:surface', payload: Buffer.alloc(500), codec: 0 },
        { id: 'sky:atmosphere', payload: Buffer.alloc(750), codec: 0 },
      ];

      await withTempDir(async (dir) => {
        const result = await packPackage.writePackFiles({
          outDir: dir,
          packId: 'roundtrip01',
          createdUtc: fixedUtc,
          chunks,
        });

        const readBack = packPackage.parsePackHeader(result.binary);
        assert.equal(readBack.chunks.length, 2);
        assert.ok(readBack.indexOffset > 0);
        assert.strictEqual(readBack.chunkCount, 2);
      });
    });

    test('verify payload data intact after round-trip', async () => {
      const chunks = [
        { id: 'tile:19_06', payload: Buffer.from([0xAA, 0xBB, 0xCC, 0xDD]), codec: 0 },
        { id: 'sky:texture', payload: Buffer.alloc(256), codec: 0 },
      ];

      await withTempDir(async (dir) => {
        const result = await packPackage.writePackFiles({
          outDir: dir,
          packId: 'roundtrip02',
          createdUtc: fixedUtc,
          chunks,
        });

        const readBack = packPackage.parsePackHeader(result.binary);
        assert.equal(readBack.chunks.length, 2);
        const payload = packPackage.readChunkPayload(result.binary, readBack.chunks[0]);
        assert.deepStrictEqual(Buffer.from(payload), Buffer.from([0xAA, 0xBB, 0xCC, 0xDD]));
      });
    });

    test('all-none packs carry sentinel zstd fields and pass integrity', async () => {
      const result = packPackage.buildPack({
        packId: 'sentinel01',
        createdUtc: fixedUtc,
        chunks: [{ id: 'a:chunk', payload: Buffer.from('hello fixture world') }],
      });
      const header = packPackage.parsePackHeader(result.binary);
      assert.equal(header.zstdLevelByte, 0);
      assert.equal(header.zstdBlockSize, 0);
      assert.equal(header.payloadXxh64Hex, '0000000000000000');
      assert.equal(result.sidecar.header.zstd, undefined);
      const integrity = packPackage.verifyPackPayloads(result.binary);
      assert.equal(integrity.payloadXxh64Hex, '0000000000000000');
    });
  });

  describe('CODEC_ZSTD round-trip', () => {
    test('compresses, decompresses, and verifies integrity', async () => {
      if (!packPackage.hasZstdSupport()) return; // Node < 23.8 lacks zlib zstd

      const compressible = Buffer.from('pattern-data-'.repeat(400));
      const chunks = [
        { id: 'compressed:chunk1', payload: compressible, codec: 1 },
        { id: 'compressed:chunk2', payload: Buffer.from('raw-bytes-'.repeat(40)), codec: 'zstd' },
      ];

      await withTempDir(async (dir) => {
        const result = await packPackage.writePackFiles({
          outDir: dir,
          packId: 'zstdroundtrip01',
          createdUtc: fixedUtc,
          chunks,
        });

        const readBack = packPackage.parsePackHeader(result.binary);
        assert.equal(readBack.chunks.length, 2);
        assert.ok(readBack.indexOffset > 0, 'Index offset should be positive');
        assert.ok(readBack.chunks.every((c) => c.codec === 'zstd'), 'codec byte must be zstd');
        assert.ok(
          readBack.chunks[0].sizeCompressed < readBack.chunks[0].sizeRaw,
          'Compression should reduce size',
        );
        assert.equal(readBack.zstdLevelByte, 3);
        assert.ok(readBack.zstdBlockSize >= 1024, 'blockSize must be >= 1024');
        assert.notEqual(readBack.payloadXxh64Hex, '0000000000000000');
        assert.equal(
          result.sidecar.header.zstd.checksum,
          `xxh64:${readBack.payloadXxh64Hex}`,
        );

        const restored1 = packPackage.readChunkPayload(result.binary, readBack.chunks[0]);
        assert.deepStrictEqual(Buffer.from(restored1), compressible);
        const restored2 = packPackage.readChunkPayload(result.binary, readBack.chunks[1]);
        assert.equal(restored2.toString('utf8'), 'raw-bytes-'.repeat(40));

        const integrity = packPackage.verifyPackPayloads(result.binary);
        assert.equal(integrity.chunkCount, 2);
        assert.equal(integrity.payloadXxh64Hex, readBack.payloadXxh64Hex);
      });
    });

    test('round-trips incompressible payloads exactly', () => {
      if (!packPackage.hasZstdSupport()) return;
      const noise = Buffer.from(Array.from({ length: 512 }, (_, i) => (i * 7 + 13) & 0xff));
      const result = packPackage.buildPack({
        packId: 'zstdnoise01',
        createdUtc: fixedUtc,
        chunks: [{ id: 'noise:chunk', payload: noise, codec: 1 }],
      });
      const header = packPackage.parsePackHeader(result.binary);
      assert.equal(header.chunks[0].sizeRaw, 512);
      const restored = packPackage.readChunkPayload(result.binary, header.chunks[0]);
      assert.deepStrictEqual(Buffer.from(restored), noise);
      assert.doesNotThrow(() => packPackage.verifyPackPayloads(result.binary));
    });

    test('empty payload rejects codec zstd per spec', () => {
      assert.throws(
        () => packPackage.buildPack({
          packId: 'emptyzstd01',
          createdUtc: fixedUtc,
          chunks: [{ id: 'empty:chunk', payload: Buffer.alloc(0), codec: 1 }],
        }),
        /empty payload requires codec none/,
      );
    });

    test('sizeRaw mismatch after decompression is a hard error', () => {
      const binary = packPackage.buildPack({
        packId: 'mismatch01',
        createdUtc: fixedUtc,
        chunks: [{ id: 'm:chunk', payload: Buffer.from('payload-bytes-'.repeat(20)), codec: 1 }],
      }).binary;
      const header = packPackage.parsePackHeader(binary);
      const tampered = { ...header.chunks[0], sizeRaw: header.chunks[0].sizeRaw + 1 };
      assert.throws(
        () => packPackage.readChunkPayload(binary, tampered),
        /expected sizeRaw/,
      );
    });
  });

  test('unknown codec is rejected loudly', () => {
    assert.throws(
      () => packPackage.buildPack({
        packId: 'badcodec01',
        createdUtc: fixedUtc,
        chunks: [{ id: 'bad:chunk', payload: Buffer.alloc(8), codec: 7 }],
      }),
      /unknown codec/,
    );
    assert.throws(
      () => packPackage.readChunkPayload(Buffer.alloc(64), { offset: 0, sizeCompressed: 1, sizeRaw: 1, codec: 'lzma' }),
      /unsupported chunk codec/,
    );
  });

  test('out-of-bounds chunk offsets are rejected', () => {
    assert.throws(
      () => packPackage.readChunkPayload(Buffer.alloc(64), { offset: 60, sizeCompressed: 16, sizeRaw: 16, codec: 'none' }),
      /out of bounds/,
    );
  });
});
