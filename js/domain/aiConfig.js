// @ts-check
/**
 * Configuração xAI via ambiente (sem secrets no repositório Asbuildo).
 *
 * Independência: `process.env` + `asbuildo/.env` local (gitignored).
 * Não há descoberta/fallback de outros projetos em runtime.
 */

/**
 * @typedef {{
 *   apiKey: string|null,
 *   baseUrl: string,
 *   chatModel: string,
 *   imageModel: string,
 *   configured: boolean,
 *   schemaVersion: number,
 *   customBaseUrl: boolean,
 *   configWarning: string|null,
 * }} XaiConfig
 */

/** Contrato estável (D-AI1) — defaults pinados do produto. */
export const PINNED_XAI_CHAT_MODEL = 'grok-4.7';
export const PINNED_XAI_IMAGE_MODEL = 'grok-imagine-image-2.0';
export const PINNED_XAI_BASE_URL = 'https://api.x.ai/v1';
/** Versão do schema de análise de escopo esperado pelo merge. */
export const SCOPE_ANALYSIS_SCHEMA_VERSION = 1;

/**
 * @param {string} hostname
 * @returns {boolean}
 */
export function isPrivateOrLocalHostname(hostname) {
  const raw = String(hostname || '')
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '');
  if (!raw || raw.includes('%')) return true;
  // Normaliza FQDNs com ponto final ("localhost.", "nas.local.")
  const h = raw.replace(/\.+$/, '');
  if (
    !h ||
    h === 'localhost' ||
    h === 'ts.net' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.endsWith('.home.arpa') ||
    h.endsWith('.ts.net') ||
    h === '::1' ||
    h === '::' ||
    h === '0:0:0:0:0:0:0:1' ||
    h === '0:0:0:0:0:0:0:0' ||
    /^0*::0*1$/.test(h)
  )
    return true;
  if (/^fe80:/i.test(h) || /^f[cd][0-9a-f]{2}:/i.test(h) || /^::ffff:/i.test(h)) return true;
  // Rejeita IPv4 em formato hexadecimal, octal ou inteiro único/abreviado ("0x7f000001", "0177.0.0.1", "127.1", "2130706433")
  if (/^(?:0x[0-9a-f]+|\d+)(?:\.(?:0x[0-9a-f]+|\d+)){0,3}$/i.test(h)) {
    const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
    if (!ipv4) return true;
    const parts = ipv4.slice(1);
    if (parts.some((p) => p.length > 1 && p.startsWith('0'))) return true;
    const octets = parts.map(Number);
    if (octets.some((o) => o > 255)) return true;
    const [a, b] = octets;
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * @param {unknown} raw
 * @returns {string|null}
 */
function validHttpsBaseUrl(raw) {
  try {
    const url = new URL(String(raw || '').trim());
    if (
      url.protocol !== 'https:' ||
      !url.hostname ||
      isPrivateOrLocalHostname(url.hostname) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      return null;
    }
    return url.toString().replace(/\/$/, '');
  } catch {
    return null;
  }
}

/** @returns {XaiConfig} */
export function getXaiConfig(
  env = typeof globalThis.process !== 'undefined' ? /** @type {any} */ (globalThis.process).env : {}
) {
  const apiKey =
    (env.XAI_API_KEY && String(env.XAI_API_KEY).trim()) ||
    (env.GROK_API_KEY && String(env.GROK_API_KEY).trim()) ||
    null;
  const requestedBase = String(env.XAI_BASE_URL || '').trim();
  const allowCustom = String(env.ASBUILDO_ALLOW_CUSTOM_XAI_BASE || '') === '1';
  let baseUrl = PINNED_XAI_BASE_URL;
  let customBaseUrl = false;
  /** @type {string|null} */
  let configWarning = null;
  if (requestedBase && requestedBase.replace(/\/$/, '') !== PINNED_XAI_BASE_URL) {
    const validCustom = validHttpsBaseUrl(requestedBase);
    if (!allowCustom) {
      configWarning =
        'XAI_BASE_URL custom ignorada: defina ASBUILDO_ALLOW_CUSTOM_XAI_BASE=1 para opt-in.';
    } else if (!validCustom) {
      configWarning =
        'XAI_BASE_URL custom ignorada: somente endpoint HTTPS sem credenciais, query ou fragmento.';
    } else {
      baseUrl = validCustom;
      customBaseUrl = true;
    }
  }
  const chatModel = String(env.XAI_MODEL || env.XAI_CHAT_MODEL || PINNED_XAI_CHAT_MODEL);
  const imageModel = String(env.XAI_IMAGE_MODEL || env.XAI_IMAGINE_MODEL || PINNED_XAI_IMAGE_MODEL);
  return {
    apiKey,
    baseUrl,
    chatModel,
    imageModel,
    configured: Boolean(apiKey),
    schemaVersion: SCOPE_ANALYSIS_SCHEMA_VERSION,
    customBaseUrl,
    configWarning,
  };
}

/**
 * Carrega chaves de um arquivo .env estilo KEY=VALUE (não comita o arquivo).
 * @param {string} text
 * @returns {Record<string, string>}
 */
export function parseDotEnv(text) {
  /** @type {Record<string, string>} */
  const out = Object.create(null);
  for (const line of String(text || '').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const body = t.startsWith('export ') ? t.slice(7).trim() : t;
    const i = body.indexOf('=');
    if (i <= 0) continue;
    const k = body.slice(0, i).trim();
    if (!k || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    let v = body.slice(i + 1).trim();
    if (
      v.length >= 2 &&
      ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))
    ) {
      v = v.slice(1, -1);
    } else {
      const commentIdx = v.indexOf(' #');
      if (commentIdx >= 0) v = v.slice(0, commentIdx).trim();
    }
    out[k] = v;
  }
  return { ...out };
}

/**
 * Caminhos candidatos a arquivos `.env` com XAI_*.
 * Ordem: override explícito → **asbuildo/.env**. Sem fallback externo.
 * @param {{ asbuildoRoot?: string }} [opts]
 * @returns {string[]}
 */
export function defaultXaiEnvFileCandidates(opts = {}) {
  const proc = /** @type {any} */ (globalThis).process;
  const sep = proc && proc.platform === 'win32' ? '\\' : '/';
  const join = (...parts) =>
    parts
      .filter(Boolean)
      .join(sep)
      .replace(/[\\/]+/g, sep);
  const root = opts.asbuildoRoot || '';
  /** @type {string[]} */
  const out = [];
  if (proc?.env?.ASBUILDO_XAI_ENV_FILE) {
    out.push(proc.env.ASBUILDO_XAI_ENV_FILE);
  }
  // 1) Independência: .env do próprio Asbuildo
  if (root) {
    out.push(join(root, '.env'));
  }
  return out;
}

/**
 * Mensagem amigável quando a chave não está configurada.
 */
export function missingKeyMessage() {
  return (
    'Chave xAI não encontrada. Crie asbuildo/.env com XAI_API_KEY ' +
    '(veja .env.example). ' +
    'Depois: npm start. O intake manual continua disponível.'
  );
}
