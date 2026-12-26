// @ts-check
/**
 * Compressão de foto ampla para caber no localStorage.
 * Redimensiona e reencode JPEG no canvas (remove EXIF/GPS).
 */

import {
  MAX_SAFE_IMAGE_BYTES,
  SAFE_IMAGE_MIME_TYPES,
  imageValidationMessage,
  inspectImageDataUrl,
} from './mediaPolicy.js';
import { isLocalMediaRef } from './localMediaCodec.js';

/**
 * Remove APP1–APP15 e COM (0xFFFE) de um JPEG (EXIF/GPS/IPTC/XMP/comentários).
 * Mantém SOI + APP0 JFIF + corpo. Em caso de truncamento, preserva `bytes` intacto.
 * @param {Uint8Array} bytes
 * @param {boolean} [strict]
 * @returns {{ bytes: Uint8Array, stripped: boolean, invalid?: boolean }}
 */
export function stripJpegAppSegments(bytes, strict = false) {
  if (!bytes || bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return { bytes: bytes || new Uint8Array(), stripped: false, invalid: true };
  }
  /** @type {number[]} */
  const out = [0xff, 0xd8];
  let i = 2;
  let stripped = false;
  let terminatedCleanly = false;
  while (i < bytes.length - 1) {
    if (bytes[i] !== 0xff) {
      if (strict) return { bytes, stripped: false, invalid: true };
      for (let j = i; j < bytes.length; j++) out.push(bytes[j]);
      terminatedCleanly = true;
      break;
    }
    const marker = bytes[i + 1];
    if (marker === 0xd9) {
      out.push(0xff, 0xd9);
      i += 2;
      const hadTrailingBytes = i < bytes.length;
      while (i < bytes.length - 1 && bytes[i] === 0x00) i += 1;
      if (i + 1 < bytes.length && bytes[i] === 0xff && bytes[i + 1] === 0xd8) {
        const sub = stripJpegAppSegments(bytes.subarray(i), strict);
        if (sub.invalid) return { bytes, stripped: false, invalid: true };
        for (let k = 0; k < sub.bytes.length; k++) out.push(sub.bytes[k]);
        if (sub.stripped) stripped = true;
      } else if (hadTrailingBytes) {
        stripped = true;
      }
      terminatedCleanly = true;
      break;
    }
    if (marker === 0xda) {
      if (i + 3 >= bytes.length) {
        if (strict) return { bytes, stripped: false, invalid: true };
        return stripped
          ? { bytes: new Uint8Array([...out, 0xff, 0xd9]), stripped: true }
          : { bytes, stripped: false };
      }
      const sosLen = (bytes[i + 2] << 8) | bytes[i + 3];
      if (sosLen < 2 || i + 2 + sosLen > bytes.length) {
        if (strict) return { bytes, stripped: false, invalid: true };
        return stripped
          ? { bytes: new Uint8Array([...out, 0xff, 0xd9]), stripped: true }
          : { bytes, stripped: false };
      }
      for (let j = 0; j < 2 + sosLen; j++) out.push(bytes[i + j]);
      i += 2 + sosLen;
      while (i < bytes.length) {
        if (bytes[i] !== 0xff) {
          out.push(bytes[i]);
          i += 1;
          continue;
        }
        if (i + 1 >= bytes.length) {
          out.push(0xff);
          i += 1;
          terminatedCleanly = !strict;
          break;
        }
        const nextM = bytes[i + 1];
        if (nextM === 0x00 || (nextM >= 0xd0 && nextM <= 0xd7)) {
          out.push(0xff, nextM);
          i += 2;
          continue;
        }
        if (nextM === 0xff) {
          out.push(0xff);
          i += 1;
          continue;
        }
        break;
      }
      if (i >= bytes.length && !strict) terminatedCleanly = true;
      continue;
    }
    if (marker === 0x00 || marker === 0xff) {
      i += 1;
      continue;
    }
    // RST0–RST7 / SOI / TEM (0x01) sem comprimento
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0xd8 || marker === 0x01) {
      out.push(0xff, marker);
      i += 2;
      continue;
    }
    if (i + 3 >= bytes.length) {
      if (strict) return { bytes, stripped: false, invalid: true };
      return stripped
        ? { bytes: new Uint8Array([...out, 0xff, 0xd9]), stripped: true }
        : { bytes, stripped: false };
    }
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if (len < 2 || i + 2 + len > bytes.length) {
      if (strict) return { bytes, stripped: false, invalid: true };
      return stripped
        ? { bytes: new Uint8Array([...out, 0xff, 0xd9]), stripped: true }
        : { bytes, stripped: false };
    }
    // APP1–APP15 + COM (0xFE): metadados (EXIF, IPTC, XMP, comentários). APP0 (JFIF) permanece.
    if ((marker >= 0xe1 && marker <= 0xef) || marker === 0xfe) {
      stripped = true;
      i += 2 + len;
      continue;
    }
    for (let j = 0; j < 2 + len; j++) out.push(bytes[i + j]);
    i += 2 + len;
  }
  if (!terminatedCleanly) {
    if (strict) return { bytes, stripped: false, invalid: true };
    return stripped
      ? { bytes: new Uint8Array([...out, 0xff, 0xd9]), stripped: true }
      : { bytes, stripped: false };
  }
  return { bytes: stripped ? new Uint8Array(out) : bytes, stripped };
}

/**
 * Remove chunks ancillary de metadados de um PNG (eXIf, tEXt, zTXt, iTXt,
 * tIME, caBX — podem carregar EXIF/GPS/C2PA/comentários). Mantém IHDR/PLTE/IDAT/IEND e
 * demais chunks críticos intocados. Se truncado antes de IEND, devolve `bytes` intacto.
 * @param {Uint8Array} bytes
 * @param {boolean} [strict]
 * @returns {{ bytes: Uint8Array, stripped: boolean, invalid?: boolean }}
 */
export function stripPngMetadataChunks(bytes, strict = false) {
  const SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!bytes || bytes.length < 8 || !SIG.every((b, i) => bytes[i] === b)) {
    return { bytes: bytes || new Uint8Array(), stripped: false, invalid: true };
  }
  const STRIP_TYPES = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME', 'caBX']);
  /** @type {number[]} */
  const out = [...SIG];
  let i = 8;
  let stripped = false;
  let sawIend = false;
  while (i + 8 <= bytes.length) {
    const len =
      ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0;
    const chunkEnd = i + 12 + len; // length(4) + type(4) + data(len) + crc(4)
    if (chunkEnd > bytes.length) {
      if (strict) return { bytes, stripped: false, invalid: true };
      if (!stripped) return { bytes, stripped: false };
      break;
    }
    const type = String.fromCharCode(bytes[i + 4], bytes[i + 5], bytes[i + 6], bytes[i + 7]);
    if (STRIP_TYPES.has(type)) {
      stripped = true;
      i = chunkEnd;
      continue;
    }
    for (let j = i; j < chunkEnd; j++) out.push(bytes[j]);
    i = chunkEnd;
    if (type === 'IEND') {
      if (strict && (len !== 0 || i !== bytes.length))
        return { bytes, stripped: false, invalid: true };
      sawIend = true;
      break;
    }
  }
  if (!sawIend) {
    if (strict) return { bytes, stripped: false, invalid: true };
    if (!stripped) return { bytes, stripped: false };
    out.push(0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82);
    return { bytes: new Uint8Array(out), stripped: true };
  }
  return { bytes: stripped ? new Uint8Array(out) : bytes, stripped };
}

/**
 * Remove chunks RIFF 'EXIF'/'XMP ' de um WebP. Mantém VP8/VP8L/VP8X/ANIM/etc.,
 * limpa as flags EXIF/XMP em VP8X e recalcula o tamanho total do RIFF.
 * @param {Uint8Array} bytes
 * @param {boolean} [strict]
 * @returns {{ bytes: Uint8Array, stripped: boolean, invalid?: boolean }}
 */
export function stripWebpMetadataChunks(bytes, strict = false) {
  const isRiffWebp =
    bytes &&
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 && // 'RIFF'
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50; // 'WEBP'
  if (!isRiffWebp) return { bytes: bytes || new Uint8Array(), stripped: false, invalid: true };
  if (
    strict &&
    new DataView(bytes.buffer, bytes.byteOffset, 12).getUint32(4, true) + 8 !== bytes.length
  )
    return { bytes, stripped: false, invalid: true };
  const STRIP_FOURCC = new Set(['EXIF', 'XMP ']);
  /** @type {number[]} */
  const out = [...bytes.slice(0, 12)];
  let i = 12;
  let stripped = false;
  let vp8xFlagsOffset = -1;
  while (i + 8 <= bytes.length) {
    const fourcc = String.fromCharCode(bytes[i], bytes[i + 1], bytes[i + 2], bytes[i + 3]);
    const size =
      (bytes[i + 4] | (bytes[i + 5] << 8) | (bytes[i + 6] << 16) | (bytes[i + 7] << 24)) >>> 0;
    const padded = size + (size % 2); // chunks RIFF são alinhados a 2 bytes
    const chunkEnd = i + 8 + padded;
    if (chunkEnd > bytes.length) {
      if (strict) return { bytes, stripped: false, invalid: true };
      if (!stripped) return { bytes, stripped: false };
      break;
    }
    if (STRIP_FOURCC.has(fourcc)) {
      stripped = true;
      i = chunkEnd;
      continue;
    }
    if (fourcc === 'VP8X' && size >= 10 && vp8xFlagsOffset < 0) {
      vp8xFlagsOffset = out.length + 8;
    }
    for (let j = i; j < chunkEnd; j++) out.push(bytes[j]);
    i = chunkEnd;
  }
  if (strict && i !== bytes.length) return { bytes, stripped: false, invalid: true };
  if (!stripped) return { bytes, stripped: false };
  if (vp8xFlagsOffset >= 0 && vp8xFlagsOffset < out.length) {
    out[vp8xFlagsOffset] &= ~0x0c; // bit 3 = EXIF, bit 2 = XMP
  }
  const total = out.length - 8;
  out[4] = total & 0xff;
  out[5] = (total >> 8) & 0xff;
  out[6] = (total >> 16) & 0xff;
  out[7] = (total >> 24) & 0xff;
  return { bytes: new Uint8Array(out), stripped: true };
}

/**
 * Remove blocos de extensão de comentário (0x21 0xFE) e XMP/aplicação não-NETSCAPE (0x21 0xFF)
 * de imagens GIF87a/GIF89a.
 * @param {Uint8Array} bytes
 * @param {boolean} [strict]
 * @returns {{ bytes: Uint8Array, stripped: boolean, invalid?: boolean }}
 */
export function stripGifMetadataExtensions(bytes, strict = false) {
  const isGif =
    bytes &&
    bytes.length >= 13 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61;
  if (!isGif) return { bytes: bytes || new Uint8Array(), stripped: false, invalid: true };
  const packed = bytes[10];
  const gctSize = packed & 0x80 ? 3 * (1 << ((packed & 0x07) + 1)) : 0;
  let i = 13 + gctSize;
  if (i > bytes.length) return { bytes, stripped: false, invalid: true };
  /** @type {number[]} */
  const out = [...bytes.subarray(0, i)];
  let stripped = false;
  let sawTrailer = false;
  const skipSubBlocks = (pos, copyToOut) => {
    let p = pos;
    while (p < bytes.length) {
      const sz = bytes[p];
      if (copyToOut) out.push(sz);
      p += 1;
      if (sz === 0) return p;
      if (p + sz > bytes.length) return -1;
      if (copyToOut) {
        for (let k = 0; k < sz; k++) out.push(bytes[p + k]);
      }
      p += sz;
    }
    return -1;
  };
  while (i < bytes.length) {
    const intro = bytes[i];
    if (intro === 0x3b) {
      if (strict && i + 1 !== bytes.length) return { bytes, stripped: false, invalid: true };
      sawTrailer = true;
      out.push(0x3b);
      break;
    }
    if (intro === 0x21 && i + 1 < bytes.length) {
      const label = bytes[i + 1];
      if (label === 0xfe) {
        const nextPos = skipSubBlocks(i + 2, false);
        stripped = true;
        if (nextPos < 0) {
          if (strict) return { bytes, stripped: false, invalid: true };
          out.push(0x3b);
          return { bytes: new Uint8Array(out), stripped: true };
        }
        i = nextPos;
        continue;
      }
      if (label === 0xff && i + 2 < bytes.length) {
        const hdrLen = bytes[i + 2];
        if (i + 3 + hdrLen <= bytes.length) {
          const appId = String.fromCharCode(...bytes.subarray(i + 3, i + 3 + hdrLen));
          const keepAnim = appId === 'NETSCAPE2.0' || appId === 'ANIMEXTS1.0';
          if (!keepAnim) {
            const nextPos = skipSubBlocks(i + 3 + hdrLen, false);
            stripped = true;
            if (nextPos < 0) {
              if (strict) return { bytes, stripped: false, invalid: true };
              out.push(0x3b);
              return { bytes: new Uint8Array(out), stripped: true };
            }
            i = nextPos;
            continue;
          }
        }
      }
      out.push(bytes[i], bytes[i + 1]);
      const nextPos = skipSubBlocks(i + 2, true);
      if (nextPos < 0) break;
      i = nextPos;
      continue;
    }
    if (intro === 0x2c && i + 10 <= bytes.length) {
      const lpacked = bytes[i + 9];
      const lctSize = lpacked & 0x80 ? 3 * (1 << ((lpacked & 0x07) + 1)) : 0;
      const imgStart = i + 10 + lctSize;
      if (imgStart >= bytes.length) break;
      for (let k = i; k <= imgStart; k++) out.push(bytes[k]);
      const nextPos = skipSubBlocks(imgStart + 1, true);
      if (nextPos < 0) break;
      i = nextPos;
      continue;
    }
    for (let k = i; k < bytes.length; k++) out.push(bytes[k]);
    break;
  }
  if (strict && !sawTrailer) return { bytes, stripped: false, invalid: true };
  return { bytes: stripped ? new Uint8Array(out) : bytes, stripped };
}

/**
 * Remove metadados (EXIF/GPS/XMP/comentários) conforme o formato (JPEG/UltraHDR, PNG, WebP e GIF).
 * @param {string} dataUrl
 * @param {boolean} [strict]
 * @returns {{ dataUrl: string, stripped: boolean }}
 */
export function stripImageMetadataFromDataUrl(dataUrl, strict = false) {
  const inspected = inspectImageDataUrl(dataUrl, {
    maxBytes: Number.MAX_SAFE_INTEGER,
  });
  const strippers = {
    'image/jpeg': stripJpegAppSegments,
    'image/png': stripPngMetadataChunks,
    'image/webp': stripWebpMetadataChunks,
    'image/gif': stripGifMetadataExtensions,
  };
  const stripFn = inspected.ok ? strippers[inspected.mime] : null;
  const invalid = () => ({ dataUrl: strict ? '' : String(dataUrl || ''), stripped: false });
  if (!stripFn) {
    return invalid();
  }
  const comma = String(dataUrl).indexOf(',');
  if (comma < 0) return invalid();
  const b64 = String(dataUrl).slice(comma + 1);
  const NodeBuffer = /** @type {any} */ (globalThis).Buffer;
  let raw;
  try {
    if (typeof NodeBuffer !== 'undefined') {
      raw = new Uint8Array(NodeBuffer.from(b64, 'base64'));
    } else if (typeof atob === 'function') {
      const bin = atob(b64);
      raw = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) raw[i] = bin.charCodeAt(i);
    } else {
      return invalid();
    }
  } catch {
    return invalid();
  }
  const { bytes, stripped, invalid: broken } = stripFn(raw, strict);
  if (broken) return invalid();
  if (!stripped) return { dataUrl: String(dataUrl), stripped: false };
  let outB64;
  if (typeof NodeBuffer !== 'undefined') {
    outB64 = NodeBuffer.from(bytes).toString('base64');
  } else {
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    outB64 = btoa(s);
  }
  return {
    dataUrl: `data:${inspected.ok ? inspected.mime : 'image/jpeg'};base64,${outB64}`,
    stripped: true,
  };
}

/** @param {string} dataUrl */
export function stripImageMetadataChecked(dataUrl) {
  return stripImageMetadataFromDataUrl(dataUrl, true);
}

/** Lado maior máximo (px). */
export const PHOTO_MAX_EDGE = 1600;
/** Qualidade JPEG 0–1. */
const PHOTO_JPEG_QUALITY = 0.72;
/** Se data URL ainda for maior que isso, tenta qualidade menor. */
export const PHOTO_MAX_DATA_URL_CHARS = 900_000;

/**
 * JPEG 1×1 mínimo (válido). Usado só como último recurso sem canvas
 * quando o payload original é enorme (evita estourar storage).
 * Em browser com canvas, a foto real é redimensionada — não se usa isto.
 */
export const MINIMAL_JPEG_DATA_URL =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAn/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAGcP//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAQUCf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQMBAT8Bf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQIBAT8Bf//Z';

/**
 * @param {string} dataUrl
 * @returns {Promise<{ img: HTMLImageElement, width: number, height: number }>}
 */
function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () =>
      resolve({
        img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
      });
    img.onerror = () => reject(new Error('Imagem inválida'));
    img.src = dataUrl;
  });
}

/**
 * Caminho puro (sem canvas): rejeita inválidos; encolhe payloads enormes.
 * @param {string} dataUrl
 * @param {{ maxChars?: number }} [opts]
 */
export function compressPhotoDataUrlPure(dataUrl, opts = {}) {
  const originalChars = String(dataUrl || '').length;
  const maxChars = opts.maxChars ?? PHOTO_MAX_DATA_URL_CHARS;
  if (!dataUrl || typeof dataUrl !== 'string') {
    return {
      ok: false,
      reason: 'empty',
      dataUrl: dataUrl || '',
      width: 0,
      height: 0,
      compressed: false,
      originalChars,
      finalChars: originalChars,
    };
  }
  const inspected = inspectImageDataUrl(dataUrl, {
    maxBytes: Number.MAX_SAFE_INTEGER,
  });
  if (!inspected.ok) {
    return {
      ok: false,
      reason: inspected.reason === 'not_data_url' ? 'not_image_data_url' : inspected.reason,
      dataUrl: '',
      width: 0,
      height: 0,
      compressed: false,
      originalChars,
      finalChars: 0,
    };
  }
  if (originalChars <= maxChars && inspected.byteLength <= MAX_SAFE_IMAGE_BYTES) {
    // PRIV-EXIF: mesmo sem canvas, JPEG perde APP1–APP15 (GPS/EXIF).
    const cleaned = stripImageMetadataChecked(dataUrl);
    return {
      ok: Boolean(cleaned.dataUrl),
      dataUrl: cleaned.dataUrl,
      width: 0,
      height: 0,
      compressed: cleaned.stripped,
      originalChars,
      finalChars: cleaned.dataUrl.length,
      warning: cleaned.stripped
        ? 'Metadados EXIF/GPS removidos da foto.'
        : cleaned.dataUrl
          ? undefined
          : 'Estrutura da imagem truncada ou corrompida.',
    };
  }
  // Failure must never substitute a different photograph and report success.
  return {
    ok: false,
    dataUrl: '',
    width: 0,
    height: 0,
    compressed: false,
    originalChars,
    finalChars: 0,
    warning: 'A foto excede o limite e não pôde ser comprimida. O original não foi substituído.',
  };
}

/**
 * @param {string} dataUrl
 * @param {{ maxEdge?: number, quality?: number, maxChars?: number }} [opts]
 * @returns {Promise<{ ok: boolean, dataUrl: string, width: number, height: number, compressed: boolean, originalChars: number, finalChars: number, warning?: string }>}
 */
export async function compressPhotoDataUrl(dataUrl, opts = {}) {
  const originalChars = String(dataUrl || '').length;
  const inspected = inspectImageDataUrl(dataUrl, {
    maxBytes: Number.MAX_SAFE_INTEGER,
  });
  if (!inspected.ok) {
    return {
      ok: false,
      dataUrl: '',
      width: 0,
      height: 0,
      compressed: false,
      originalChars,
      finalChars: 0,
      warning: imageValidationMessage(inspected),
    };
  }

  // Em ambiente sem document/canvas (node): caminho puro
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    const pure = compressPhotoDataUrlPure(dataUrl, { maxChars: opts.maxChars });
    return {
      ok: pure.ok,
      dataUrl: pure.dataUrl,
      width: pure.width,
      height: pure.height,
      compressed: pure.compressed,
      originalChars: pure.originalChars,
      finalChars: pure.finalChars,
      warning: pure.warning,
    };
  }

  const maxEdge = opts.maxEdge || PHOTO_MAX_EDGE;
  const maxChars = opts.maxChars ?? PHOTO_MAX_DATA_URL_CHARS;
  const initialQuality = opts.quality ?? PHOTO_JPEG_QUALITY;

  try {
    const { img, width: w0, height: h0 } = await loadImage(dataUrl);
    if (w0 <= 0 || h0 <= 0) {
      const cleaned = stripImageMetadataChecked(dataUrl);
      return {
        ok: Boolean(cleaned.dataUrl),
        dataUrl: cleaned.dataUrl,
        width: w0,
        height: h0,
        compressed: cleaned.stripped,
        originalChars,
        finalChars: cleaned.dataUrl.length,
        warning: cleaned.stripped
          ? 'Metadados EXIF/GPS removidos da foto.'
          : cleaned.dataUrl
            ? undefined
            : 'Estrutura da imagem truncada ou corrompida.',
      };
    }

    // Escada de tentativas cada vez mais agressiva (dimensão + qualidade),
    // não só qualidade: fotos de alto detalhe (textura de madeira, closeups)
    // resistem à queda de qualidade JPEG sozinha e passavam do alvo de
    // PHOTO_MAX_DATA_URL_CHARS mesmo após 2 tentativas — payload real então
    // estourava o limite do corpo da requisição no servidor (5MB) quando
    // várias fotos amplas eram somadas, causando falha de rede em vez de
    // erro tratado (achado: pipeline IA via LAN real, 2026-08-08).
    const steps = [
      { maxEdge, quality: initialQuality },
      { maxEdge, quality: 0.5 },
      { maxEdge, quality: 0.4 },
      { maxEdge: Math.round(maxEdge * 0.75), quality: 0.5 },
      { maxEdge: Math.round(maxEdge * 0.55), quality: 0.45 },
      { maxEdge: Math.round(maxEdge * 0.4), quality: 0.4 },
      { maxEdge: Math.round(maxEdge * 0.25), quality: 0.4 },
    ];

    let out = '';
    let w = w0;
    let h = h0;
    for (const step of steps) {
      const scale = Math.min(1, step.maxEdge / Math.max(w0, h0));
      w = Math.max(1, Math.round(w0 * scale));
      h = Math.max(1, Math.round(h0 * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return compressPhotoDataUrlPure(dataUrl, { maxChars: opts.maxChars });
      }
      ctx.drawImage(img, 0, 0, w, h);
      out = canvas.toDataURL('image/jpeg', step.quality);
      if (out.length <= maxChars) break;
    }

    const safeOut = inspectImageDataUrl(out, { maxBytes: Math.floor(maxChars / 4) * 3 });
    if (!safeOut.ok) {
      return compressPhotoDataUrlPure(out, {
        maxChars: opts.maxChars,
      });
    }

    // Último recurso: mesmo no piso da escada acima o resultado ainda excede
    // o orçamento (imagem patologicamente incompressível) — cai pro caminho
    // puro, que recusa a compressão se não puder manter a foto dentro
    // do orçamento. Nunca substitui a evidência por outra imagem.
    if (out.length > maxChars) {
      return compressPhotoDataUrlPure(out, { maxChars: opts.maxChars });
    }

    // PRIV-EXIF: nunca devolver o data URL original (pode carregar EXIF/GPS).
    // Canvas → JPEG já descarta metadados; mesmo se o arquivo crescer um pouco.
    return {
      ok: true,
      dataUrl: out,
      width: w,
      height: h,
      compressed: true,
      originalChars,
      finalChars: out.length,
    };
  } catch {
    return {
      ok: false,
      dataUrl: '',
      width: 0,
      height: 0,
      compressed: false,
      originalChars,
      finalChars: 0,
      warning: 'Imagem inválida ou não pôde ser processada.',
    };
  }
}

/**
 * Reencode / strip metadados de todas as fotos da sessão (import, restore).
 * @param {import('./session.js').Session} session
 * @returns {Promise<import('./session.js').Session>}
 */
export async function sanitizeSessionMedia(session) {
  if (!session || typeof session !== 'object') return session;

  /**
   * @param {string|null|undefined} dataUrl
   * @returns {Promise<string|null>}
   */
  async function cleanOne(dataUrl) {
    if (!dataUrl || typeof dataUrl !== 'string') return null;
    if (isLocalMediaRef(dataUrl)) return dataUrl;
    // An already sanitized base is immutable across sync/import; do not recompress it.
    const stripped = stripImageMetadataChecked(dataUrl);
    if (!stripped.dataUrl) return null;
    const inspected = inspectImageDataUrl(stripped.dataUrl);
    if (inspected.ok) return stripped.dataUrl;
    const r = await compressPhotoDataUrl(dataUrl);
    return r.ok && r.dataUrl ? r.dataUrl : null;
  }

  const widePhotos = [];
  for (const p of session.widePhotos || []) {
    if (!p || typeof p !== 'object') continue;
    const dataUrl = await cleanOne(/** @type {{ dataUrl?: string }} */ (p).dataUrl);
    if (!dataUrl) continue;
    widePhotos.push({ ...p, dataUrl });
  }

  let widePhotoDataUrl = session.widePhotoDataUrl;
  if (widePhotoDataUrl) {
    widePhotoDataUrl = await cleanOne(widePhotoDataUrl);
  }
  if (!widePhotoDataUrl && widePhotos[0]) {
    widePhotoDataUrl = widePhotos[0].dataUrl;
  }

  const clarifiedPhotos = [];
  for (const p of session.clarifiedPhotos || []) {
    if (!p || typeof p !== 'object') continue;
    const dataUrl = await cleanOne(/** @type {{ dataUrl?: string }} */ (p).dataUrl);
    if (!dataUrl) continue;
    clarifiedPhotos.push({ ...p, dataUrl });
  }

  /** @type {Record<string, import('./session.js').MeasureEntry>} */
  const measures = {};
  for (const [id, m] of Object.entries(session.measures || {})) {
    if (!m || typeof m !== 'object') continue;
    const attachments = [];
    for (const a of m.attachments || []) {
      if (!a || typeof a !== 'object') continue;
      if (a.measurementPhotoId) {
        attachments.push({ ...a, dataUrl: '' });
        continue;
      }
      const dataUrl = await cleanOne(/** @type {{ dataUrl?: string }} */ (a).dataUrl);
      if (!dataUrl) continue;
      attachments.push({ ...a, dataUrl });
    }
    measures[id] = { ...m, attachments };
  }

  return {
    ...session,
    widePhotos,
    widePhotoDataUrl,
    clarifiedPhotos,
    measures,
  };
}

/**
 * Lê File → data URL comprimida.
 * @param {File} file
 * @returns {Promise<{ ok: true, dataUrl: string, fileName: string, compressed: boolean, warning?: string } | { ok: false, error: string }>}
 */
export function readAndCompressImageFile(file, opts = {}) {
  if (file && (/\.hei[cf]$/i.test(file.name) || /^image\/hei[cf]/i.test(file.type))) {
    return import('./heicPhoto.js')
      .then((m) => m.decodeHeicFile(file))
      .then((converted) => readAndCompressImageFile(converted, opts))
      .catch((error) => ({ ok: false, error: 'Não foi possível importar HEIC: ' + error.message }));
  }
  return new Promise((resolve) => {
    const sweepAndroidCameraTmp = () => {
      try {
        /** @type {any} */ (globalThis).__ASBUILDO_ANDROID__?.sweepCameraTempFiles?.();
      } catch {
        /* non-Android or bridge unavailable */
      }
    };
    const mime = file?.type === 'image/jpg' ? 'image/jpeg' : String(file?.type || '').toLowerCase();
    const allowMagicFallback =
      (mime === '' || mime === 'application/octet-stream') &&
      /\.(jpe?g|png|webp|gif)$/i.test(String(file?.name || ''));
    if (!file || (!SAFE_IMAGE_MIME_TYPES.includes(mime) && !allowMagicFallback)) {
      sweepAndroidCameraTmp();
      resolve({
        ok: false,
        error: 'Selecione uma imagem JPEG, PNG, WebP ou GIF.',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      sweepAndroidCameraTmp();
      let raw = String(reader.result || '');
      try {
        if (allowMagicFallback) {
          const comma = raw.indexOf(',');
          if (comma > 0) {
            const ext = String(file.name || '').toLowerCase();
            const guessedMime = ext.endsWith('.png')
              ? 'image/png'
              : ext.endsWith('.webp')
                ? 'image/webp'
                : ext.endsWith('.gif')
                  ? 'image/gif'
                  : 'image/jpeg';
            raw = `data:${guessedMime};base64,${raw.slice(comma + 1)}`;
          }
        }
        const rawInspection = inspectImageDataUrl(raw, {
          maxBytes: Number.MAX_SAFE_INTEGER,
        });
        if (!rawInspection.ok) {
          resolve({ ok: false, error: imageValidationMessage(rawInspection) });
          return;
        }
        const c = await compressPhotoDataUrl(raw, opts);
        if (!c.ok) {
          resolve({ ok: false, error: c.warning || 'Não foi possível processar a imagem.' });
          return;
        }
        const finalInspection = inspectImageDataUrl(c.dataUrl, { maxBytes: opts.maxBytes });
        if (!finalInspection.ok) {
          resolve({ ok: false, error: imageValidationMessage(finalInspection) });
          return;
        }
        let warning;
        if (c.compressed && c.originalChars > c.finalChars) {
          const pct = Math.round((1 - c.finalChars / c.originalChars) * 100);
          warning = `Foto otimizada (~${pct}% menor) para caber no navegador.`;
        }
        resolve({
          ok: true,
          dataUrl: c.dataUrl,
          fileName: file.name || 'foto.jpg',
          compressed: c.compressed,
          warning,
        });
      } catch (e) {
        resolve({
          ok: false,
          error: e instanceof Error ? e.message : 'Falha ao processar imagem',
        });
      }
    };
    const readFailed = () => {
      sweepAndroidCameraTmp();
      resolve({ ok: false, error: 'Não foi possível ler a foto.' });
    };
    reader.onerror = readFailed;
    reader.onabort = readFailed;
    try {
      reader.readAsDataURL(file);
    } catch {
      readFailed();
    }
  });
}
