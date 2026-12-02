// @ts-check
/**
 * Adaptador de perfis personalizados (F3.c) — localStorage.
 * Chave: asbuildo_custom_profiles_v1
 * Aceita store injetado para testes (mesmo padrão de storageAdapter).
 */

import {
  normalizeCustomProfile,
  ensureCustomProfileId,
  isBuiltinProfileId,
  unionCustomProfiles,
} from '../../domain/profiles.js';

export const CUSTOM_PROFILES_KEY = 'asbuildo_custom_profiles_v1';

/**
 * @param {Storage|null|undefined} store
 * @param {Storage|null|undefined} fallback
 * @returns {Storage|null}
 */
function resolveStore(store, fallback) {
  if (store !== undefined && store !== null) return store;
  if (fallback !== undefined && fallback !== null) return fallback;
  return typeof localStorage !== 'undefined' ? localStorage : null;
}

/**
 * @param {{ local?: Storage|null }} [deps]
 */
export function createCustomProfilesAdapter(deps = {}) {
  const local = deps.local ?? undefined;

  /**
   * @param {Storage|null|undefined} [store]
   * @returns {import('../../domain/profiles.js').CustomProfileDef[]}
   */
  function list(store) {
    const s = resolveStore(store, local);
    if (!s) return [];
    try {
      const raw = s.getItem(CUSTOM_PROFILES_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      /** @type {import('../../domain/profiles.js').CustomProfileDef[]} */
      const out = [];
      for (const entry of parsed) {
        const n = normalizeCustomProfile(entry);
        if (n) out.push(n);
      }
      return out;
    } catch {
      return [];
    }
  }

  /**
   * @param {import('../../domain/profiles.js').CustomProfileDef[]} items
   * @param {Storage|null|undefined} [store]
   * @returns {boolean}
   */
  function writeAll(items, store) {
    const s = resolveStore(store, local);
    if (!s) return false;
    try {
      s.setItem(CUSTOM_PROFILES_KEY, JSON.stringify(items));
      return true;
    } catch {
      return false;
    }
  }

  /**
   * @param {string} id
   * @param {Storage|null|undefined} [store]
   * @returns {import('../../domain/profiles.js').CustomProfileDef|null}
   */
  function get(id, store) {
    if (typeof id !== 'string' || !id) return null;
    return list(store).find((p) => p.id === id) || null;
  }

  /**
   * Upsert. Nunca grava sob um id builtin (força prefixo custom:).
   * @param {unknown} raw
   * @param {Storage|null|undefined} [store]
   * @returns {import('../../domain/profiles.js').CustomProfileDef|null}
   */
  function save(raw, store) {
    const base = raw && typeof raw === 'object' ? /** @type {Record<string, unknown>} */ (raw) : {};
    let id =
      typeof base.id === 'string' && base.id.trim() ? base.id.trim() : ensureCustomProfileId('');
    // Builtin ids never overwrite the fixed catalog (ensureCustomProfileId already
    // reprefixes a builtin id with custom:, so this is unconditional).
    id = ensureCustomProfileId(id);

    const norm = normalizeCustomProfile({
      ...base,
      id,
      updatedAt: new Date().toISOString(),
    });
    if (!norm) return null;

    const items = list(store);
    const idx = items.findIndex((p) => p.id === norm.id);
    if (idx >= 0) items[idx] = norm;
    else items.push(norm);
    if (!writeAll(items, store)) return null;
    return norm;
  }

  /**
   * @param {string} id
   * @param {Storage|null|undefined} [store]
   * @returns {boolean} true se removeu
   */
  function remove(id, store) {
    if (typeof id !== 'string' || !id) return false;
    // Nunca "apaga" builtin via adapter
    if (isBuiltinProfileId(id)) return false;
    const items = list(store);
    const next = items.filter((p) => p.id !== id);
    if (next.length === items.length) return false;
    return writeAll(next, store);
  }

  /**
   * União com lista remota (D-S5) e grava o resultado.
   * @param {unknown} incoming
   * @param {Storage|null|undefined} [store]
   * @returns {import('../../domain/profiles.js').CustomProfileDef[]}
   */
  function mergeFromRemote(incoming, store) {
    const merged = unionCustomProfiles(list(store), incoming);
    writeAll(merged, store);
    return merged;
  }

  return { list, get, save, remove, mergeFromRemote, key: CUSTOM_PROFILES_KEY };
}
