import { test, describe } from 'node:test';
import assert from 'node:assert';
import { join } from 'node:path';
import { rm } from 'node:fs/promises';
import os from 'os';
import * as packPackage from './pack.package.mjs';

const fixedUtc = '2026-12-29T00:00:00Z';

describe('Pack', () => {
  describe('CODEC_NONE round-trip', () => {
    test('verify chunk count and index offset correctness', async () => {
      const chunks = [
        { id: 'water:surface', payload: Buffer.alloc(500), codec: 0 },
        { id: 'sky:atmosphere', payload: Buffer.alloc(750), codec: 0 },
      ];

      const tempDir1 = join(os.tmpdir(), `pack-test-${Date.now()}-1`);

      try {
        const result = await packPackage.writePackFiles({
          outDir: tempDir1,
          packId: 'roundtrip01',
          createdUtc: fixedUtc,
          chunks,
        });

        const readBack = await packPackage.parsePackHeader(result.binary);
        assert.equal(readBack.chunks.length, 2);
        assert.ok(readBack.indexOffset > 0);
        assert.strictEqual(readBack.chunkCount, 2);
      } finally {
        await rm(tempDir1, { recursive: true, force: true }).catch(() => {});
      }
    });

    test('verify payload data intact after round-trip', async () => {
      const chunks = [
        { id: 'tile:19_06', payload: Buffer.from([0xAA, 0xBB, 0xCC, 0xDD]), codec: 0 },
        { id: 'sky:texture', payload: Buffer.alloc(256), codec: 0 },
      ];

      const tempDir2 = join(os.tmpdir(), `pack-test-${Date.now()}-2`);

      try {
        const result = await packPackage.writePackFiles({
          outDir: tempDir2,
          packId: 'roundtrip02',
          createdUtc: fixedUtc,
          chunks,
        });

        const readBack = await packPackage.parsePackHeader(result.binary);
        assert.equal(readBack.chunks.length, 2);
        
        const firstChunk = readBack.chunks[0];
        const actualFirstBytes = result.binary.slice(firstChunk.offset, firstChunk.offset + firstChunk.sizeRaw);
        assert.deepStrictEqual(actualFirstBytes, Buffer.from([0xAA, 0xBB, 0xCC, 0xDD]));
      } finally {
        await rm(tempDir2, { recursive: true, force: true }).catch(() => {});
      }
    });
  });

  describe('CODEC_ZSTD round-trip', () => {
    test.skip('verify compression and decompression', () => {
      const zlib = require('node:zlib');
      if (typeof zlib.createBrotli === 'undefined' && typeof zlib.createBrotliSync === 'undefined') {
        return; // Skip - no zstd sync support available
      }

      const chunks = [
        { id: 'compressed:chunk1', payload: Buffer.alloc(2048), codec: 1 },
        { id: 'compressed:chunk2', payload: Buffer.from('test data'.repeat(64)), codec: 1 },
      ];

      const tempDir3 = join(os.tmpdir(), `pack-test-${Date.now()}-3`);

      try {
        const result = packPackage.writePackFiles({
          outDir: tempDir3,
          packId: 'zstdroundtrip01',
          createdUtc: fixedUtc,
          chunks,
        });

        const readBack = packPackage.parsePackHeader(result.binary);
        assert.equal(readBack.chunks.length, 2, 'Should have 2 chunks');
        assert.ok(readBack.indexOffset > 0, 'Index offset should be positive');
        
        // Verify compression actually reduced size for the first chunk
        const compressedSize = readBack.chunks[0].sizeCompressed;
        const originalSize = readBack.chunks[0].sizeRaw;
        assert.ok(compressedSize < originalSize, 'Compression should reduce size');

        // Decompress and verify data integrity
        const decompressor = zlib.createBrotliDecompressSync();
        const decompressed = decompressor.write(result.binary.slice(readBack.chunks[0].offset, readBack.chunks[0].offset + compressedSize));
        assert.deepStrictEqual(Buffer.concat(decompressed), Buffer.from([0x01, 0x41, 0xF8]));
      } finally {
        rm(tempDir3, { recursive: true, force: true }).catch(() => {});
      }
    });
  });
});
