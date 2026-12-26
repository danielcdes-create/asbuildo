import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  compressPhotoDataUrl,
  compressPhotoDataUrlPure,
  readAndCompressImageFile,
  sanitizeSessionMedia,
  stripJpegAppSegments,
  stripPngMetadataChunks,
  stripWebpMetadataChunks,
  stripImageMetadataFromDataUrl,
  stripImageMetadataChecked,
  PHOTO_MAX_DATA_URL_CHARS,
  MINIMAL_JPEG_DATA_URL,
} from '../js/domain/photo.js';

function paddedImageDataUrl(mime, byteLength) {
  const bytes = Buffer.alloc(byteLength);
  if (mime === 'image/png') {
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
  } else {
    Buffer.from([0xff, 0xd8, 0xff, 0xe0]).copy(bytes);
  }
  return `data:${mime};base64,${bytes.toString('base64')}`;
}

/** JPEG mínimo com APP1 (EXIF) sintético — deve ser removido pelo strip. */
function jpegWithExifDataUrl() {
  const exifBody = Buffer.from('Exif\0\0GPSFAKE', 'latin1');
  const app1Len = Buffer.alloc(2);
  app1Len.writeUInt16BE(2 + exifBody.length, 0);
  const bytes = Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    Buffer.from([0xff, 0xe1]),
    app1Len,
    exifBody,
    Buffer.from([0xff, 0xd9]),
  ]);
  return `data:image/jpeg;base64,${bytes.toString('base64')}`;
}

/** PNG mínimo com chunk eXIf sintético — deve ser removido pelo strip. */
function pngWithExifDataUrl() {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    return Buffer.concat([len, Buffer.from(type, 'ascii'), data, Buffer.alloc(4)]);
  };
  const ihdr = chunk('IHDR', Buffer.alloc(13));
  const exif = chunk('eXIf', Buffer.from('Exif\0\0GPSFAKE', 'latin1'));
  const idat = chunk('IDAT', Buffer.from([0x00]));
  const iend = chunk('IEND', Buffer.alloc(0));
  const bytes = Buffer.concat([sig, ihdr, exif, idat, iend]);
  return `data:image/png;base64,${bytes.toString('base64')}`;
}

/** WebP (RIFF) mínimo com chunk EXIF sintético — deve ser removido pelo strip. */
function webpWithExifDataUrl() {
  const chunk = (fourcc, data) => {
    const size = Buffer.alloc(4);
    size.writeUInt32LE(data.length, 0);
    const pad = data.length % 2 === 1 ? Buffer.from([0x00]) : Buffer.alloc(0);
    return Buffer.concat([Buffer.from(fourcc, 'ascii'), size, data, pad]);
  };
  const vp8x = chunk('VP8X', Buffer.alloc(10));
  const exif = chunk('EXIF', Buffer.from('Exif\0\0GPSFAKE', 'latin1'));
  const body = Buffer.concat([Buffer.from('WEBP', 'ascii'), vp8x, exif]);
  const riffSize = Buffer.alloc(4);
  riffSize.writeUInt32LE(body.length, 0);
  const bytes = Buffer.concat([Buffer.from('RIFF', 'ascii'), riffSize, body]);
  return `data:image/webp;base64,${bytes.toString('base64')}`;
}

describe('compressão de foto (shipped photo.js)', () => {
  it('compressPhotoDataUrlPure rejeita não-imagem de forma limpa', () => {
    const r = compressPhotoDataUrlPure('hello');
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'not_image_data_url');
    assert.equal(r.compressed, false);
  });

  it('compressPhotoDataUrlPure rejeita vazio', () => {
    const r = compressPhotoDataUrlPure('');
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'empty');
  });

  it('payload pequeno data:image não é alterado', () => {
    const small =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const r = compressPhotoDataUrlPure(small, { maxChars: 10_000 });
    assert.equal(r.ok, true);
    assert.equal(r.compressed, false);
    assert.equal(r.dataUrl, small);
    assert.equal(r.finalChars, small.length);
  });

  it('recusa arquivos truncados antes de conservar ou encaminhar metadados', () => {
    for (const dataUrl of [pngWithExifDataUrl(), jpegWithExifDataUrl(), webpWithExifDataUrl()]) {
      const [type, b64] = dataUrl.split(',');
      const truncated = `${type},${Buffer.from(b64, 'base64').subarray(0, -3).toString('base64')}`;
      assert.equal(stripImageMetadataChecked(truncated).dataUrl, '');
      assert.equal(compressPhotoDataUrlPure(truncated).ok, false);
    }
  });

  it('recusa payload grande quando não há decoder; nunca substitui por um pixel', () => {
    const huge = paddedImageDataUrl('image/png', 150_000);
    assert.ok(huge.length > 50_000);
    const r = compressPhotoDataUrlPure(huge, { maxChars: 50_000 });
    assert.equal(r.ok, false);
    assert.equal(r.dataUrl, '');
  });

  it('compressPhotoDataUrl (async) no Node usa caminho puro em payload enorme', async () => {
    const huge = paddedImageDataUrl(
      'image/jpeg',
      Math.ceil((PHOTO_MAX_DATA_URL_CHARS + 5000) * 0.75)
    );
    const r = await compressPhotoDataUrl(huge);
    assert.equal(r.ok, false);
    assert.equal(r.dataUrl, '');
  });

  it('compressPhotoDataUrl passa data URL pequena sem forçar tiny jpeg', async () => {
    const small = MINIMAL_JPEG_DATA_URL;
    const r = await compressPhotoDataUrl(small);
    assert.equal(r.ok !== false, true);
    assert.ok(r.dataUrl.startsWith('data:image/jpeg'));
    // MINIMAL pode ter APP1; strip pode marcar compressed=true sem trocar por tiny.
    assert.ok(r.dataUrl.length <= small.length + 8);
  });

  it('stripJpegAppSegments remove APP1 EXIF/GPS', () => {
    const withExif = jpegWithExifDataUrl();
    const comma = withExif.indexOf(',');
    const raw = Buffer.from(withExif.slice(comma + 1), 'base64');
    assert.ok(raw.includes(Buffer.from('Exif')));
    const { bytes, stripped } = stripJpegAppSegments(new Uint8Array(raw));
    assert.equal(stripped, true);
    const out = Buffer.from(bytes);
    assert.equal(out[0], 0xff);
    assert.equal(out[1], 0xd8);
    assert.ok(!out.includes(Buffer.from('Exif')));
    assert.ok(!out.includes(Buffer.from('GPSFAKE')));
  });

  it('stripPngMetadataChunks remove eXIf mas preserva IHDR/IDAT/IEND (achado baixo auditoria 2026-07-25)', () => {
    const withExif = pngWithExifDataUrl();
    const comma = withExif.indexOf(',');
    const raw = Buffer.from(withExif.slice(comma + 1), 'base64');
    assert.ok(raw.includes(Buffer.from('GPSFAKE')));
    const { bytes, stripped } = stripPngMetadataChunks(new Uint8Array(raw));
    assert.equal(stripped, true);
    const out = Buffer.from(bytes);
    // assinatura PNG preservada
    assert.deepEqual([...out.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    assert.ok(!out.includes(Buffer.from('GPSFAKE')));
    assert.ok(out.includes(Buffer.from('IHDR')));
    assert.ok(out.includes(Buffer.from('IDAT')));
    assert.ok(out.includes(Buffer.from('IEND')));
  });

  it('stripWebpMetadataChunks remove EXIF mas preserva VP8X e recalcula o tamanho RIFF', () => {
    const withExif = webpWithExifDataUrl();
    const comma = withExif.indexOf(',');
    const raw = Buffer.from(withExif.slice(comma + 1), 'base64');
    assert.ok(raw.includes(Buffer.from('GPSFAKE')));
    const { bytes, stripped } = stripWebpMetadataChunks(new Uint8Array(raw));
    assert.equal(stripped, true);
    const out = Buffer.from(bytes);
    assert.equal(out.toString('ascii', 0, 4), 'RIFF');
    assert.equal(out.toString('ascii', 8, 12), 'WEBP');
    assert.ok(!out.includes(Buffer.from('GPSFAKE')));
    assert.ok(out.includes(Buffer.from('VP8X')));
    const declaredSize = out.readUInt32LE(4);
    assert.equal(declaredSize, out.length - 8);
  });

  it('stripImageMetadataFromDataUrl cobre PNG e WebP, não só JPEG (achado baixo auditoria 2026-07-25)', () => {
    const png = stripImageMetadataFromDataUrl(pngWithExifDataUrl());
    assert.equal(png.stripped, true);
    assert.match(png.dataUrl, /^data:image\/png;base64,/);
    const pngRaw = Buffer.from(png.dataUrl.slice(png.dataUrl.indexOf(',') + 1), 'base64');
    assert.ok(!pngRaw.includes(Buffer.from('GPSFAKE')));

    const webp = stripImageMetadataFromDataUrl(webpWithExifDataUrl());
    assert.equal(webp.stripped, true);
    assert.match(webp.dataUrl, /^data:image\/webp;base64,/);
    const webpRaw = Buffer.from(webp.dataUrl.slice(webp.dataUrl.indexOf(',') + 1), 'base64');
    assert.ok(!webpRaw.includes(Buffer.from('GPSFAKE')));
  });

  it('compressPhotoDataUrlPure remove EXIF em JPEG pequeno (PRIV-EXIF)', () => {
    const withExif = jpegWithExifDataUrl();
    const r = compressPhotoDataUrlPure(withExif, { maxChars: 10_000 });
    assert.equal(r.ok, true);
    assert.equal(r.compressed, true);
    assert.notEqual(r.dataUrl, withExif);
    const cleaned = stripImageMetadataFromDataUrl(withExif);
    assert.equal(cleaned.stripped, true);
    assert.equal(r.dataUrl, cleaned.dataUrl);
    const b64 = r.dataUrl.slice(r.dataUrl.indexOf(',') + 1);
    const raw = Buffer.from(b64, 'base64');
    assert.ok(!raw.includes(Buffer.from('GPSFAKE')));
  });

  it('sanitizeSessionMedia limpa widePhotos e anexos', async () => {
    const withExif = jpegWithExifDataUrl();
    const session = {
      id: 's1',
      widePhotoDataUrl: withExif,
      widePhotos: [{ id: 'w1', dataUrl: withExif, fileName: 'a.jpg' }],
      clarifiedPhotos: [{ id: 'c1', dataUrl: withExif }],
      measures: {
        wall_1: {
          attachments: [{ id: 'a1', dataUrl: withExif }],
        },
      },
    };
    const out = await sanitizeSessionMedia(session);
    assert.notEqual(out.widePhotoDataUrl, withExif);
    assert.notEqual(out.widePhotos[0].dataUrl, withExif);
    assert.notEqual(out.clarifiedPhotos[0].dataUrl, withExif);
    assert.notEqual(out.measures.wall_1.attachments[0].dataUrl, withExif);
    for (const url of [
      out.widePhotoDataUrl,
      out.widePhotos[0].dataUrl,
      out.clarifiedPhotos[0].dataUrl,
      out.measures.wall_1.attachments[0].dataUrl,
    ]) {
      const raw = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
      assert.ok(!raw.includes(Buffer.from('GPSFAKE')));
    }
  });

  it('readAndCompressImageFile rejeita arquivo inválido', async () => {
    const r = await readAndCompressImageFile(null);
    assert.equal(r.ok, false);
    assert.match(r.error, /imagem/i);
  });

  it('readAndCompressImageFile rejeita type não-imagem', async () => {
    const fake = { type: 'text/plain', name: 'x.txt' };
    const r = await readAndCompressImageFile(/** @type {any} */ (fake));
    assert.equal(r.ok, false);
  });
});
