import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { crc32, createZipBuffer } from './zipArchive';

test('crc32 computes standard IEEE 802.3 checksum', () => {
  const buf = Buffer.from('123456789', 'utf8');
  assert.equal(crc32(buf), 0xcbf43926);
});

test('createZipBuffer produces valid ZIP headers and decompresses entries faithfully', () => {
  const hello = Buffer.from('Hello StreamPure! '.repeat(20), 'utf8');
  const tiny = Buffer.from('abc', 'utf8');

  const zip = createZipBuffer([
    { name: 'src/hello.txt', data: hello },
    { name: 'tiny.txt', data: tiny },
  ]);

  // Starts with PK\x03\x04 local header signature
  assert.equal(zip.readUInt32LE(0), 0x04034b50);

  // Ends with PK\x05\x06 EOCD signature containing 2 entries
  const eocdOffset = zip.length - 22;
  assert.equal(zip.readUInt32LE(eocdOffset), 0x06054b50);
  assert.equal(zip.readUInt16LE(eocdOffset + 8), 2);
  assert.equal(zip.readUInt16LE(eocdOffset + 10), 2);

  // Verify first entry decompresses back to original content
  const method = zip.readUInt16LE(8);
  const compSize = zip.readUInt32LE(18);
  const nameLen = zip.readUInt16LE(26);
  const dataStart = 30 + nameLen;
  const payload = zip.subarray(dataStart, dataStart + compSize);
  const restored = method === 8 ? inflateRawSync(payload) : payload;
  assert.equal(restored.toString('utf8'), hello.toString('utf8'));
});
