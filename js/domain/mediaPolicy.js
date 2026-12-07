// @ts-check
/**
 * Política única de mídia incorporada do Asbuildo.
 *
 * Módulo puro e compartilhável entre browser e Node: não usa DOM, Buffer,
 * storage nem rede. Somente data URLs base64 de formatos raster conhecidos
 * são aceitas, com MIME, assinatura mágica e tamanho coerentes.
 */

import { isLocalMediaRef } from './localMediaCodec.js';

export const MAX_SAFE_IMAGE_BYTES = 750_000;
export const MAX_MEASUREMENT_IMAGE_BYTES = 16 * 1024 * 1024;

export const SAFE_IMAGE_MIME_TYPES = Object.freeze([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * @param {string} mime
 */
function canonicalMime(mime) {
  const value = String(mime || '').toLowerCase();
  return value === 'image/jpg' ? 'image/jpeg' : value;
}

/**
 * Decodifica somente o prefixo necessário para conferir a assinatura.
 * @param {string} payload
 * @param {number} maxBytes
 * @returns {number[]}
 */
function decodeBase64Prefix(payload, maxBytes = 12) {
  /** @type {number[]} */
  const bytes = [];
  for (let i = 0; i < payload.length && bytes.length < maxBytes; i += 4) {
    const a = BASE64_ALPHABET.indexOf(payload[i]);
    const b = BASE64_ALPHABET.indexOf(payload[i + 1]);
    const c = payload[i + 2] === '=' ? 0 : BASE64_ALPHABET.indexOf(payload[i + 2]);
    const d = payload[i + 3] === '=' ? 0 : BASE64_ALPHABET.indexOf(payload[i + 3]);
    if (a < 0 || b < 0 || c < 0 || d < 0) return [];
    const n = (a << 18) | (b << 12) | (c << 6) | d;
    bytes.push((n >> 16) & 0xff);
    if (payload[i + 2] !== '=' && bytes.length < maxBytes) {
      bytes.push((n >> 8) & 0xff);
    }
    if (payload[i + 3] !== '=' && bytes.length < maxBytes) {
      bytes.push(n & 0xff);
    }
  }
  return bytes;
}

/**
 * @param {number[]} bytes
 * @returns {string|null}
 */
function mimeFromMagic(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return 'image/gif';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

/**
 * Valida uma imagem incorporada sem decodificar o corpo inteiro.
 * @param {unknown} value
 * @param {{ maxBytes?: number }} [opts]
 * @returns {{
 *   ok: true,
 *   dataUrl: string,
 *   mime: string,
 *   byteLength: number
 * } | {
 *   ok: false,
 *   reason: 'not_data_url'|'unsupported_mime'|'invalid_base64'|'empty_payload'|'mime_mismatch'|'image_too_large',
 *   byteLength?: number
 * }}
 */
export function inspectImageDataUrl(value, opts = {}) {
  if (typeof value !== 'string') {
    return { ok: false, reason: 'not_data_url' };
  }
  const match = /^data:([^;,]+);base64,([A-Za-z0-9+/]*={0,2})$/i.exec(value);
  if (!match) {
    return { ok: false, reason: 'not_data_url' };
  }
  const mime = canonicalMime(match[1]);
  if (!SAFE_IMAGE_MIME_TYPES.includes(mime)) {
    return { ok: false, reason: 'unsupported_mime' };
  }
  const payload = match[2];
  if (!payload) {
    return { ok: false, reason: 'empty_payload' };
  }
  if (
    payload.length % 4 !== 0 ||
    /=/.test(payload.slice(0, -2)) ||
    (payload.endsWith('==') && payload.length < 4)
  ) {
    return { ok: false, reason: 'invalid_base64' };
  }
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
  const byteLength = (payload.length / 4) * 3 - padding;
  const maxBytes =
    Number.isFinite(opts.maxBytes) && Number(opts.maxBytes) >= 0
      ? Number(opts.maxBytes)
      : MAX_SAFE_IMAGE_BYTES;
  if (byteLength > maxBytes) {
    return { ok: false, reason: 'image_too_large', byteLength };
  }
  const detected = mimeFromMagic(decodeBase64Prefix(payload));
  if (!detected || detected !== mime) {
    return { ok: false, reason: 'mime_mismatch', byteLength };
  }
  return { ok: true, dataUrl: value, mime, byteLength };
}

/**
 * @param {unknown} value
 * @param {{ maxBytes?: number }} [opts]
 * @returns {value is string}
 */
export function isSafeImageDataUrl(value, opts = {}) {
  return inspectImageDataUrl(value, opts).ok;
}

/**
 * Mensagem de validação apropriada para UI/API.
 * @param {ReturnType<typeof inspectImageDataUrl>} result
 * @param {{ maxBytes?: number }} [opts]
 */
export function imageValidationMessage(result, opts = {}) {
  if (!('reason' in result)) return '';
  if (result.reason === 'image_too_large') {
    const limit =
      Number.isFinite(opts.maxBytes) && Number(opts.maxBytes) >= 0
        ? Number(opts.maxBytes)
        : MAX_SAFE_IMAGE_BYTES;
    return `Imagem excede o limite de ${limit} bytes.`;
  }
  return 'Imagem inválida. Use somente JPEG, PNG, WebP ou GIF em data URL base64 válida.';
}

const FORBIDDEN_STRIP_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_STRIP_DEPTH = 64;

/**
 * Remove recursivamente bytes raster embutidos (data:image/* e referências locais),
 * inclusive variantes de conflitos e snapshots.
 * @param {any} value
 * @param {number} [depth]
 * @returns {any}
 */
export function stripEmbeddedMedia(value, depth = 0) {
  if (depth > MAX_STRIP_DEPTH) return null;
  if (typeof value === 'string' && (/^data:image\//i.test(value.trim()) || isLocalMediaRef(value)))
    return '';
  if (Array.isArray(value)) return value.map((v) => stripEmbeddedMedia(v, depth + 1));
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !FORBIDDEN_STRIP_KEYS.has(key))
        .map(([key, item]) => [key, stripEmbeddedMedia(item, depth + 1)])
    );
  return value;
}
