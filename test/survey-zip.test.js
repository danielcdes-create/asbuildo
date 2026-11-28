import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSurveyZip } from '../js/domain/surveyZip.js';

test('ZIP de revisão grava nomes UTF-8, CRC e offsets do diretório', async () => {
  const entries = [
    { name: 'medições.csv', text: '123456789', crc: 0xcbf43926 },
    { name: 'instalação.txt', text: '', crc: 0 },
  ];
  const blob = buildSurveyZip(entries);
  assert.equal(blob.type, 'application/zip');
  const zip = Buffer.from(await blob.arrayBuffer());
  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  assert.equal(zip.readUInt16LE(end + 10), entries.length);

  const directoryStart = zip.readUInt32LE(end + 16);
  let central = directoryStart;
  let local = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name);
    const content = Buffer.from(entry.text);
    assert.equal(zip.readUInt32LE(central), 0x02014b50);
    assert.equal(zip.readUInt16LE(central + 8), 0x0800);
    assert.equal(zip.readUInt32LE(central + 16), entry.crc);
    assert.equal(zip.readUInt32LE(central + 42), local);
    assert.deepEqual(zip.subarray(central + 46, central + 46 + name.length), name);

    assert.equal(zip.readUInt32LE(local), 0x04034b50);
    assert.equal(zip.readUInt32LE(local + 14), entry.crc);
    assert.equal(zip.readUInt32LE(local + 18), content.length);
    const start = local + 30 + name.length;
    assert.deepEqual(zip.subarray(local + 30, start), name);
    assert.deepEqual(zip.subarray(start, start + content.length), content);

    local = start + content.length;
    central += 46 + name.length;
  }
  assert.equal(local, directoryStart);
  assert.equal(central, end);
  assert.equal(zip.readUInt32LE(end + 12), end - directoryStart);
});
