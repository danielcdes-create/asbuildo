// @ts-check

const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  let crc = byte;
  for (let bit = 0; bit < 8; bit += 1) {
    crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return crc;
});

/**
 * Codifica data/hora MS-DOS segura (>= 1980-01-02 12:00) para evitar epoch negativo
 * em extratores que interpretam o timestamp em fusos a oeste de UTC (ex.: UTC-3).
 * @param {Date} [now]
 */
function encodeDosDateTime(now = new Date()) {
  const year = Math.max(1980, Math.min(2107, now.getFullYear()));
  const month = Math.max(1, Math.min(12, now.getMonth() + 1));
  const day =
    year === 1980 && month === 1
      ? Math.max(2, now.getDate())
      : Math.max(1, Math.min(31, now.getDate()));
  const hours = Math.max(0, Math.min(23, now.getHours()));
  const minutes = Math.max(0, Math.min(59, now.getMinutes()));
  const seconds = Math.max(0, Math.min(29, Math.floor(now.getSeconds() / 2)));
  return {
    dosDate: ((year - 1980) << 9) | (month << 5) | day,
    dosTime: (hours << 11) | (minutes << 5) | seconds,
  };
}

/**
 * ZIP com entradas UTF-8 armazenadas em buffer contíguo único, gerado localmente para os formatos de texto.
 * @param {Array<{name: string, text: string}>} entries
 */
export function buildSurveyZip(entries) {
  const encoder = new TextEncoder();
  const { dosDate, dosTime } = encodeDosDateTime();
  /** @type {Uint8Array[]} */
  const files = [];
  /** @type {Uint8Array[]} */
  const directory = [];
  let localOffset = 0;
  let directorySize = 0;

  for (const entry of entries) {
    const safeText = typeof entry?.text === 'string' ? entry.text : String(entry?.text ?? '');
    const name = encoder.encode(String(entry?.name || 'export.txt'));
    const content = encoder.encode(safeText);
    let crc = 0xffffffff;
    for (const byte of content) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff];
    crc = (crc ^ 0xffffffff) >>> 0;

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // Nomes UTF-8.
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, content.length, true);
    local.setUint32(22, content.length, true);
    local.setUint16(26, name.length, true);
    files.push(new Uint8Array(local.buffer), name, content);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    new Uint8Array(central.buffer, 6, 26).set(new Uint8Array(local.buffer, 4, 26));
    central.setUint32(38, 0x20, true); // Atributo externo DOS regular archive (FILE_ATTRIBUTE_ARCHIVE).
    central.setUint32(42, localOffset, true);
    directory.push(new Uint8Array(central.buffer), name);

    localOffset += local.byteLength + name.length + content.length;
    directorySize += central.byteLength + name.length;
  }

  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, localOffset, true);

  const endBytes = new Uint8Array(end.buffer);
  const totalBytes = localOffset + directorySize + endBytes.byteLength;
  const archive = new Uint8Array(totalBytes);
  let cursor = 0;
  for (const part of files) {
    archive.set(part, cursor);
    cursor += part.byteLength;
  }
  for (const part of directory) {
    archive.set(part, cursor);
    cursor += part.byteLength;
  }
  archive.set(endBytes, cursor);
  return new Blob([archive], { type: 'application/zip' });
}
