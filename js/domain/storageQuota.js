// @ts-check
/**
 * Estimativa de uso do localStorage e avisos de cota (D-S1).
 * Não inventa dados — só mede bytes das chaves do Asbuildo.
 */

export const LIBRARY_KEY = 'asbuildo_library_v1';
export const SESSION_PREFIX = 'asbuildo_sess_';
const STORAGE_KEY_MIRROR = 'asbuildo_session_v1';

/** Soft warn ~80% (§7.8 da UX spec) de 5 MiB típico; hard ~90%. */
export const STORAGE_SOFT_BYTES = Math.floor(5 * 1024 * 1024 * 0.8);
export const STORAGE_HARD_BYTES = Math.floor(5 * 1024 * 1024 * 0.9);

/**
 * @param {Storage|null|undefined} store
 * @returns {Storage|null}
 */
function resolveStore(store) {
  if (store !== undefined && store !== null) return store;
  return typeof localStorage !== 'undefined' ? localStorage : null;
}

/**
 * Bytes aproximados (UTF-16: 2 bytes/char no browser para length).
 * @param {Storage|null|undefined} [store]
 * @returns {{
 *   bytes: number,
 *   keys: number,
 *   photoHeavyKeys: number,
 *   breakdown: { key: string, bytes: number }[],
 * }}
 */
export function estimateAsbuildoStorage(store) {
  const local = resolveStore(store);
  /** @type {{ key: string, bytes: number }[]} */
  const breakdown = [];
  let bytes = 0;
  let keys = 0;
  let photoHeavyKeys = 0;
  if (!local) {
    return { bytes: 0, keys: 0, photoHeavyKeys: 0, breakdown };
  }
  try {
    for (let i = 0; i < local.length; i++) {
      const key = local.key(i);
      if (!key) continue;
      if (
        key !== LIBRARY_KEY &&
        key !== STORAGE_KEY_MIRROR &&
        !key.startsWith(SESSION_PREFIX) &&
        !key.startsWith('asbuildo_')
      ) {
        continue;
      }
      const val = local.getItem(key) || '';
      const b = (key.length + val.length) * 2;
      bytes += b;
      keys += 1;
      breakdown.push({ key, bytes: b });
      if (val.includes('data:image') || b > 200_000) photoHeavyKeys += 1;
    }
  } catch {
    /* private mode */
  }
  breakdown.sort((a, b) => b.bytes - a.bytes);
  return { bytes, keys, photoHeavyKeys, breakdown };
}

/**
 * @param {number} bytes
 * @param {{ soft?: number, hard?: number }} [opts]
 * @returns {{
 *   level: 'ok'|'soft'|'hard',
 *   bytes: number,
 *   soft: number,
 *   hard: number,
 *   ratio: number,
 *   message: string,
 *   actions: string[],
 * }}
 */
export function evaluateStoragePressure(bytes, opts = {}) {
  const soft = opts.soft ?? STORAGE_SOFT_BYTES;
  const hard = opts.hard ?? STORAGE_HARD_BYTES;
  const n = Number(bytes) || 0;
  const ratio = hard > 0 ? n / hard : 0;
  if (n >= hard) {
    return {
      level: 'hard',
      bytes: n,
      soft,
      hard,
      ratio,
      message:
        'Espaço do navegador quase esgotado. Baixe o arquivo de sessão e remova fotos ou ambientes antigos antes de continuar.',
      actions: [
        'Baixar arquivo de sessão (.json)',
        'Remover fotos amplas de ambientes antigos',
        'Apagar ambientes concluídos na biblioteca',
      ],
    };
  }
  if (n >= soft) {
    return {
      level: 'soft',
      bytes: n,
      soft,
      hard,
      ratio,
      message:
        'Uso de armazenamento elevado. Recomenda-se baixar backup e limpar fotos antigas para evitar falha ao gravar.',
      actions: ['Baixar arquivo de sessão', 'Revisar biblioteca e apagar o que não precisa'],
    };
  }
  return {
    level: 'ok',
    bytes: n,
    soft,
    hard,
    ratio,
    message: '',
    actions: [],
  };
}

/**
 * @param {number} bytes
 * @returns {string}
 */
export function formatStorageBytes(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}
