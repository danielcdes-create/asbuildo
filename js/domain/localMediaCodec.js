// @ts-check
/** Opaque local references only. Portable exports and network envelopes use hydrated bytes. */
const byReference = new Map(),
  byData = new Map();
export const LOCAL_MEDIA_PREFIX = 'asbuildo-media-v1:';
export function isLocalMediaRef(value) {
  return typeof value === 'string' && value.startsWith(LOCAL_MEDIA_PREFIX);
}
export function rememberLocalMedia(reference, dataUrl) {
  byReference.set(reference, dataUrl);
  byData.set(dataUrl, reference);
}
export function localMediaReference(dataUrl) {
  return byData.get(dataUrl);
}
export function serializeLocalMedia(value) {
  return JSON.stringify(value, (_key, v) => (typeof v === 'string' ? byData.get(v) || v : v));
}
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_MEDIA_DEPTH = 64;

export function restoreLocalMedia(value, depth = 0) {
  if (depth > MAX_MEDIA_DEPTH) return value;
  if (isLocalMediaRef(value)) {
    // Unresolved refs stay as identity so another tab can merge notes/measures
    // without dropping photos that still live in IndexedDB.
    return byReference.has(value) ? byReference.get(value) : value;
  }
  if (Array.isArray(value)) return value.map((v) => restoreLocalMedia(v, depth + 1));
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .filter(([k]) => !FORBIDDEN_KEYS.has(k))
        .map(([k, v]) => [k, restoreLocalMedia(v, depth + 1)])
    );
  return value;
}
export function forgetLocalMedia() {
  byReference.clear();
  byData.clear();
}
