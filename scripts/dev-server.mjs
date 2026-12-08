/**
 * Servidor local Asbuildo: estáticos + proxy /api/ai/* para xAI
 * (evita CORS e não expõe a chave no browser).
 *
 * Credenciais (independente): process.env + asbuildo/.env (gitignored).
 * Não lê caminhos pessoais nem arquivos de outros projetos em runtime.
 *
 * Uso: node scripts/dev-server.mjs  |  npm start
 */
import http from 'node:http';
import { createMeasurementPhotoJobs } from './measurement-photo-jobs.mjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { formatMongoSetupError } from './ensure-mongo.mjs';
import { parseDotEnv, getXaiConfig, defaultXaiEnvFileCandidates } from '../js/domain/aiConfig.js';
import {
  clarifyPhotoToLineDrawing,
  analyzeLineDrawingsForScope,
  runPhotoScopePipeline,
  normalizeProfileHint,
  synthesizeTechnicalDiagnosticsNarrative,
} from '../js/domain/xaiClient.js';
import { mergeAnalysisIntoScope } from '../js/domain/aiScope.js';
import { MAX_WIDE_PHOTOS } from '../js/domain/session.js';
import { normalizeDeletedMedia, parseSessionFile } from '../js/domain/sessionFile.js';
import { imageValidationMessage, inspectImageDataUrl } from '../js/domain/mediaPolicy.js';
import { stripImageMetadataFromDataUrl } from '../js/domain/photo.js';
import {
  createSyncStore,
  DEFAULT_SYNC_DIR,
  SYNC_BODY_MAX_BYTES,
  SYNC_BODY_MAX_BYTES_MEDIA,
  isSafeSessionId,
  normalizeSyncToken,
} from './sync-store.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ROOT_REAL = fs.realpathSync(ROOT);

export const APP_NAME = 'asbuildo';

/** @returns {string} */
export function readAppVersion(projectRoot = ROOT) {
  const pkg = JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8'));
  return String(pkg.version || '0.0.0');
}

export const APP_VERSION = readAppVersion(ROOT);

/**
 * Chaves da trena (tools/tuya-recon/.env). Só o endpoint loopback as lê —
 * local_key não vai para LAN nem para o log.
 * @param {string} [projectRoot]
 */
export function readTuyaReconCredentials(projectRoot = ROOT) {
  const envPath = path.join(projectRoot, 'tools', 'tuya-recon', '.env');
  if (!fs.existsSync(envPath)) return { configured: false };
  const parsed = parseDotEnv(fs.readFileSync(envPath, 'utf8'));
  const uuid = String(parsed.TUYA_UUID || '').trim();
  const localKey = String(parsed.TUYA_LOCAL_KEY || '').trim();
  const deviceId = String(parsed.TUYA_DEVICE_ID || '').trim();
  return {
    uuid,
    localKey,
    deviceId,
    address: String(parsed.TUYA_ADDRESS || '').trim(),
    category: String(parsed.TUYA_CATEGORY || '').trim(),
    productId: String(parsed.TUYA_PRODUCT_ID || '').trim(),
    configured: Boolean(uuid && localKey && deviceId),
  };
}

/**
 * Assinatura determinística app+version — prova que a porta é o Asbuildo.
 * @param {string} app
 * @param {string} version
 */
export function computeHealthSignature(app, version) {
  return crypto.createHash('sha256').update(`${app}:${version}:health`, 'utf8').digest('base64url');
}

/**
 * @param {unknown} payload
 */
export function validateHealthPayload(payload) {
  if (!payload || typeof payload !== 'object') return false;
  const body = /** @type {Record<string, unknown>} */ (payload);
  if (body.ok !== true) return false;
  if (body.app !== APP_NAME) return false;
  if (typeof body.version !== 'string' || !body.version.trim()) return false;
  if (typeof body.signature !== 'string' || !body.signature) return false;
  return body.signature === computeHealthSignature(APP_NAME, body.version);
}

/**
 * @param {string} [version]
 * @param {{ syncAuthRequired?: boolean }} [opts]
 * @returns {{ ok: true, app: string, version: string, signature: string, syncAuthRequired?: boolean }}
 */
export function buildHealthPayload(version = APP_VERSION, opts = {}) {
  return {
    ok: true,
    app: APP_NAME,
    version,
    signature: computeHealthSignature(APP_NAME, version),
    ...(typeof opts.syncAuthRequired === 'boolean'
      ? { syncAuthRequired: opts.syncAuthRequired }
      : {}),
  };
}
const PORT = Number(process.env.PORT || 5173);
/**
 * Modo LAN (opt-in, achado de auditoria mobile 2026-07-26): permite que
 * outro dispositivo na MESMA rede local (ex.: celular de campo) carregue o
 * app estático — sem token, sem sync, porque nenhum dado de sessão passa
 * pelo servidor (a sessão vive só no localStorage do navegador que abriu).
 * Independente do D-S5 (docs/D-S5-SYNC-LAN.md): ALLOW_LAN abre o PWA na
 * rede; o token `ASBUILDO_SYNC_TOKEN` é que liga push/pull em disco.
 * `/api/ai/*` e `/api/session` também ficam liberados pra LAN com este modo
 * ligado (decisão explícita do usuário 2026-08-01, uso pessoal/rede própria);
 * token-only NÃO abre o proxy IA. A chave xAI nunca sai do servidor.
 *
 * IMPORTANTE: lido de `process.env` diretamente, não via computeLanMode()
 * abaixo — funciona se ASBUILDO_ALLOW_LAN vier de uma env var real do shell
 * (já presente quando este módulo é avaliado), mas NÃO reflete um valor
 * vindo só do `.env`, que só é lido dentro de startAsbuildoServer() via
 * loadEnvFiles() — depois que este `const` já rodou. `startAsbuildoServer`
 * chama `computeLanMode()` de novo, depois de `loadEnvFiles()`, então o
 * fluxo real de `npm start` (`.env`-only) funciona; este export é só um
 * valor "de import", não a fonte de verdade em runtime.
 */
function computeLanMode() {
  return String(process.env.ASBUILDO_ALLOW_LAN || '').trim() === '1';
}
export const LAN_MODE = computeLanMode();
export const AI_BODY_MAX_BYTES = 5 * 1024 * 1024;
// 30s (não 15s): até 5 fotos amplas comprimidas podem somar alguns MB: em
// Wi-Fi real (não loopback), sinal fraco pode deixar o upload mais lento que
// o corpo inteiro chegar em 15s, e o servidor respondendo/fechando antes do
// cliente terminar de enviar derruba a conexão (o fetch do celular via
// "Failed to fetch" em vez de um erro tratado) — achado 2026-08-08.
export const AI_BODY_TIMEOUT_MS = 30_000;
export const AI_UPSTREAM_TIMEOUT_MS = 180_000;
export const AI_MAX_CONCURRENT = 2;
export const AI_RATE_LIMIT = 30;
export const AI_RATE_WINDOW_MS = 60_000;
const SESSION_COOKIE = 'asbuildo_ai_session';
export const SECURITY_HEADERS = Object.freeze({
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  // microphone=(self) / bluetooth=(self): Web Speech e Web Bluetooth são
  // bloqueados pelo Chrome com `not-allowed` se a Permissions-Policy negar
  // o recurso — mesmo com permissão do site. Liberado só na própria origem.
  'Permissions-Policy':
    'camera=(self), geolocation=(), microphone=(self), bluetooth=(self), payment=(), usb=()',
});

/**
 * O produto é local-only: não há modo LAN implícito.
 * @param {unknown} value
 */
export function isLoopbackHost(value) {
  const host = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '');
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

/**
 * Host HTTP de loopback (`localhost` / `127.0.0.1` / `[::1]`, com ou sem porta).
 * `Host: *.ts.net` do Tailscale Serve NÃO passa — o socket parece 127.0.0.1
 * porque o Serve proxya localmente, mas o Host é o da tailnet.
 * @param {unknown} hostHeader
 */
export function isLoopbackHttpHost(hostHeader) {
  const raw = String(hostHeader || '')
    .trim()
    .toLowerCase();
  if (!raw) return false;
  try {
    const url = new URL(`http://${raw}`);
    return isLoopbackHost(url.hostname);
  } catch {
    return isLoopbackHost(raw.split('%')[0].split(':')[0]);
  }
}

/**
 * @param {unknown} value
 */
export function isLoopbackAddress(value) {
  const address = String(value || '')
    .trim()
    .toLowerCase();
  return (
    address === '127.0.0.1' ||
    address === '::1' ||
    address === 'localhost' ||
    address === '::ffff:127.0.0.1'
  );
}

/**
 * Faixas privadas RFC 1918 (IPv4) + link-local — o universo de IPs que um
 * roteador doméstico/de escritório distribui na rede local. IPv6 ULA
 * (fc00::/7) também aceito pelo mesmo motivo. Nunca inclui endereços
 * públicos — um peer com IP público jamais é tratado como LAN.
 * @param {unknown} value
 */
export function isPrivateLanAddress(value) {
  const address = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^::ffff:/, '');
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(address)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(address)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(address)) return true;
  if (/^169\.254\.\d{1,3}\.\d{1,3}$/.test(address)) return true; // link-local
  if (/^fe80:/.test(address)) return true; // IPv6 link-local
  // Tailscale IPv6 (fd7a:115c:a1e0::/48) é ULA, mas não é LAN doméstica —
  // o mesmo recorte do CGNAT 100.64/10 em IPv4.
  if (/^fd7a:115c:/.test(address)) return false;
  if (/^f[cd][0-9a-f]{2}:/.test(address)) return true; // IPv6 ULA fc00::/7
  return false;
}

/**
 * Portão GERAL: loopback sempre; peer de LAN somente se o modo LAN estiver
 * ligado. Usado para estáticos, /api/health, e também /api/ai/*+/api/session
 * quando o modo LAN está ligado (decisão explícita do usuário 2026-08-01 —
 * ver docs/D-S5-SYNC-LAN.md). A chave xAI em si nunca sai do servidor nem
 * chega ao browser; o que este portão controla é só quem pode chamar o
 * proxy, não se a chave vaza.
 * @param {unknown} address
 * @param {boolean} lanMode
 */
export function isAllowedGeneralPeer(address, lanMode) {
  if (isLoopbackAddress(address)) return true;
  return Boolean(lanMode) && isPrivateLanAddress(address);
}

function extractHostnameFromAuthority(hostHeader) {
  const raw = String(hostHeader || '')
    .trim()
    .toLowerCase();
  if (!raw || /[\s@/\\?#]/.test(raw)) return '';
  try {
    const url = new URL(`http://${raw}`);
    return String(url.hostname || '')
      .replace(/^\[|\]$/g, '')
      .toLowerCase();
  } catch {
    return '';
  }
}

export function isTailscalePeerAddress(value) {
  if (isLoopbackAddress(value)) return true;
  const address = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^::ffff:/, '');
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}$/.test(address)) {
    const parts = address.split('.').map(Number);
    return parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255);
  }
  return /^fd7a:115c:/.test(address);
}

/**
 * MagicDNS / certificado do Tailscale Serve (`*.ts.net`).
 * Exige estrutura mínima `<node>.<tailnet>.ts.net` (>= 4 labels RFC 1123 válidos).
 * @param {unknown} host
 */
export function isTailscaleHost(host) {
  const hostname = extractHostnameFromAuthority(host);
  if (!hostname || !hostname.endsWith('.ts.net') || hostname.length > 253) return false;
  const labels = hostname.split('.');
  if (
    labels.length < 4 ||
    labels[labels.length - 2] !== 'ts' ||
    labels[labels.length - 1] !== 'net'
  ) {
    return false;
  }
  return labels.every(
    (label) =>
      label.length >= 1 &&
      label.length <= 63 &&
      !label.startsWith('-') &&
      !label.endsWith('-') &&
      /^[a-z0-9-]+$/.test(label)
  );
}

/**
 * Valida o header `Host` contra DNS rebinding (somente loopback, FQDN `.ts.net` válido
 * ou IP literal privado quando `syncLanMode` está ativo).
 * @param {unknown} hostHeader
 * @param {boolean} syncLanMode
 * @param {string} [configuredHost]
 */
export function isAllowedHttpHost(hostHeader, syncLanMode, configuredHost = '') {
  const raw = String(hostHeader || '').trim();
  if (!raw) return false;
  const hostname = extractHostnameFromAuthority(raw);
  if (!hostname) return false;
  if (isLoopbackHost(hostname) || isTailscaleHost(raw)) return true;
  const cfgHost = String(configuredHost || '')
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '');
  if (cfgHost && cfgHost !== '0.0.0.0' && cfgHost !== '::' && hostname === cfgHost) {
    return true;
  }
  if (syncLanMode) {
    return isLoopbackAddress(hostname) || isPrivateLanAddress(hostname);
  }
  return false;
}

/**
 * Pedido autenticado pelo `tailscaled` local via `tailscale serve` (somente
 * tailnet, nunca Funnel público): socket loopback + Host `*.ts.net` +
 * `Tailscale-User-Login` injetado pelo daemon (que limpa headers `Tailscale-*`
 * vindos de fora), sem saltos externos em `X-Forwarded-For` e respeitando
 * pinning opcional de host/usuário.
 * @param {import('http').IncomingMessage} req
 * @param {{ expectedHost?: string, allowedUsers?: string[] }} [policy]
 */
export function isTrustedTailscaleUserRequest(req, policy = {}) {
  if (!isLoopbackAddress(req?.socket?.remoteAddress)) return false;
  if (!isTailscaleHost(req?.headers?.host)) return false;
  const expectedHost = String(policy.expectedHost || '')
    .trim()
    .toLowerCase();
  if (expectedHost) {
    const actualHost = extractHostnameFromAuthority(req?.headers?.host);
    if (!actualHost || actualHost !== expectedHost) return false;
  }
  if (req?.headers?.['tailscale-funnel-request']) return false;
  const rawXff = req?.headers?.['x-forwarded-for'];
  const xffValues = Array.isArray(rawXff) ? rawXff : rawXff ? [rawXff] : [];
  for (const entry of xffValues) {
    for (const hop of String(entry).split(',')) {
      const trimmedHop = hop.trim();
      if (!trimmedHop) continue;
      if (!isTailscalePeerAddress(trimmedHop)) return false;
    }
  }
  const login = String(req?.headers?.['tailscale-user-login'] || '').trim();
  if (!login || login.length > 254 || /[\x00-\x1f\x7f\s]/.test(login)) return false;
  const allowedUsers = Array.isArray(policy.allowedUsers)
    ? policy.allowedUsers
        .map((u) =>
          String(u || '')
            .trim()
            .toLowerCase()
        )
        .filter(Boolean)
    : [];
  if (allowedUsers.length > 0 && !allowedUsers.includes(login.toLowerCase())) {
    return false;
  }
  return true;
}

/**
 * Pedido chegou como HTTPS no browser (Tailscale Serve termina TLS e manda
 * X-Forwarded-Proto / Origin https, mesmo o Node escutando HTTP local).
 * @param {import('http').IncomingMessage} req
 */
export function isHttpsRequest(req) {
  const origin = String(req.headers.origin || '');
  if (origin.startsWith('https://')) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (proto === 'https') return true;
  return isTailscaleHost(req.headers.host);
}

/**
 * Binário do Tailscale no PATH ou no instalador padrão do Windows.
 * @returns {string | null}
 */
export function resolveTailscaleBin() {
  const whichCmd = process.platform === 'win32' ? 'where' : 'which';
  const found = spawnSync(whichCmd, ['tailscale'], { encoding: 'utf8', windowsHide: true });
  if (found.status === 0) {
    const first = String(found.stdout || '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean);
    if (first && fs.existsSync(first)) return first;
  }
  if (process.platform === 'win32') {
    const win = path.join(
      process.env.ProgramFiles || 'C:\\Program Files',
      'Tailscale',
      'tailscale.exe'
    );
    if (fs.existsSync(win)) return win;
  }
  return null;
}

/**
 * Expõe o servidor local na tailnet com certificado `*.ts.net` (não é Funnel:
 * só quem está na sua rede Tailscale). Idempotente com `--bg`.
 * @param {number} port
 * @param {{ bin?: string | null, spawn?: typeof spawnSync }} [opts]
 */
export function enableTailscaleHttpsProxy(port, opts = {}) {
  const bin = opts.bin !== undefined ? opts.bin : resolveTailscaleBin();
  const spawn = opts.spawn || spawnSync;
  if (!bin) return { ok: false, reason: 'not-installed' };
  const result = spawn(bin, ['serve', '--bg', String(port)], {
    encoding: 'utf8',
    timeout: 20000,
    windowsHide: true,
  });
  const combined = `${result.stdout || ''}\n${result.stderr || ''}`;
  let url = (combined.match(/https:\/\/[a-z0-9._-]+\.ts\.net(?::\d+)?/i) || [])[0] || '';
  if (result.status !== 0) {
    return {
      ok: false,
      reason: 'serve-failed',
      detail: combined.trim().slice(0, 400),
    };
  }
  const status = spawn(bin, ['serve', 'status'], {
    encoding: 'utf8',
    timeout: 10000,
    windowsHide: true,
  });
  const st = `${status.stdout || ''}\n${status.stderr || ''}`;
  const verified = `${combined}\n${st}`;
  url = (st.match(/https:\/\/[a-z0-9._-]+\.ts\.net(?::\d+)?/i) || [])[0] || url || '';
  const portPattern = new RegExp(`(?:127\\.0\\.0\\.1|localhost|\\[::1\\]):${port}(?!\\d)`, 'i');
  if (!url || status.status !== 0 || !portPattern.test(verified)) {
    return {
      ok: false,
      reason: 'serve-not-confirmed',
      detail: verified.trim().slice(0, 400),
    };
  }
  return { ok: true, url, detail: combined.trim().slice(0, 200) };
}

/**
 * IPv4 privadas RFC 1918 / link-local nas interfaces da máquina — URLs de
 * `ASBUILDO_ALLOW_LAN`. Exclui loopback e CGNAT Tailscale (`100.x`), que o
 * portão LAN recusa (não é RFC 1918). Campo no celular: URL `*.ts.net`.
 * @returns {string[]}
 */
export function listLanAddresses() {
  const nets = os.networkInterfaces();
  /** @type {string[]} */
  const out = [];
  for (const entries of Object.values(nets)) {
    for (const entry of entries || []) {
      if (entry.family !== 'IPv4' && entry.family !== 4) continue;
      if (entry.internal) continue;
      if (!isPrivateLanAddress(entry.address)) continue;
      out.push(entry.address);
    }
  }
  return out;
}

/**
 * @returns {string[]}
 */
function loadEnvFiles() {
  /** @type {string[]} */
  const loaded = [];
  const candidates = defaultXaiEnvFileCandidates({ asbuildoRoot: ROOT }).map((p) =>
    path.normalize(p)
  );
  const seen = new Set();
  for (const p of candidates) {
    const key = p.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      if (!fs.existsSync(p) || !fs.statSync(p).isFile()) continue;
      const parsed = parseDotEnv(fs.readFileSync(p, 'utf8'));
      let n = 0;
      for (const [k, v] of Object.entries(parsed)) {
        if (process.env[k] == null || process.env[k] === '') {
          process.env[k] = v;
          n += 1;
        }
      }
      if (n > 0 || Object.keys(parsed).some((k) => k.startsWith('XAI_'))) {
        loaded.push(p);
        console.log(
          `[asbuildo] credenciais xAI: lido ${p} (${n} vars aplicadas; valores não logados)`
        );
      }
    } catch {
      /* ignore missing/unreadable */
    }
  }
  return loaded;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const PUBLIC_STATIC_FILES = new Set([
  '/index.html',
  '/manifest.webmanifest',
  '/asbuildo.ico',
  '/sw.js',
  '/sw-precache.js',
]);
const PUBLIC_STATIC_PREFIXES = ['/css/', '/js/', '/assets/'];

/**
 * Política allowlist: o servidor roda a partir da raiz do repositório, mas
 * somente o shell e assets da aplicação podem sair por HTTP.
 * @param {string} urlPath caminho já decodificado, iniciado por /
 */
export function isPublicStaticPath(urlPath) {
  if (typeof urlPath !== 'string' || !urlPath.startsWith('/')) return false;
  if (urlPath.includes('\0') || urlPath.includes('\\')) return false;
  if (urlPath === '/') return true;
  const segments = urlPath.split('/').filter(Boolean);
  if (segments.some((segment) => segment === '.' || segment === '..' || segment.startsWith('.'))) {
    return false;
  }
  if (PUBLIC_STATIC_FILES.has(urlPath)) return true;
  return PUBLIC_STATIC_PREFIXES.some((prefix) => urlPath.startsWith(prefix));
}

function send(res, status, body, headers = {}) {
  const buf = typeof body === 'string' ? Buffer.from(body, 'utf8') : body;
  res.writeHead(status, {
    'Content-Length': buf.length,
    ...headers,
  });
  res.end(buf);
}

function sendJson(res, status, obj, headers = {}) {
  send(res, status, JSON.stringify(obj), {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
}

class RequestBodyError extends Error {
  /**
   * @param {string} message
   * @param {number} status
   * @param {string} code
   */
  constructor(message, status, code) {
    super(message);
    this.name = 'RequestBodyError';
    this.status = status;
    this.code = code;
  }
}

/**
 * @param {unknown} raw
 * @returns {string[]}
 */
function requireSafeRequestImages(raw) {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new RequestBodyError('Envie ao menos uma imagem incorporada.', 400, 'INVALID_IMAGE');
  }
  const unique = [...new Set(raw)];
  if (unique.length > MAX_WIDE_PHOTOS) {
    throw new RequestBodyError(
      `No máximo ${MAX_WIDE_PHOTOS} imagens por análise.`,
      400,
      'TOO_MANY_IMAGES'
    );
  }
  return unique.map((value) => {
    const inspected = inspectImageDataUrl(value);
    if (!inspected.ok) {
      throw new RequestBodyError(imageValidationMessage(inspected), 400, 'INVALID_IMAGE');
    }
    return stripImageMetadataFromDataUrl(inspected.dataUrl).dataUrl;
  });
}

/**
 * Lê JSON com teto real de bytes e timeout. Ao exceder o teto, deixa de
 * acumular imediatamente e apenas drena o restante da conexão.
 * @param {import('http').IncomingMessage} req
 * @param {{ maxBytes?: number, timeoutMs?: number }} [opts]
 */
export async function readJsonBody(req, opts = {}) {
  const maxBytes = Math.max(1, Number(opts.maxBytes) || AI_BODY_MAX_BYTES);
  const timeoutMs = Math.max(1, Number(opts.timeoutMs) || AI_BODY_TIMEOUT_MS);
  const declaredRaw = req.headers['content-length'];
  if (declaredRaw != null) {
    const declared = Number(declaredRaw);
    if (!Number.isFinite(declared) || declared < 0) {
      req.resume();
      throw new RequestBodyError('Content-Length inválido.', 400, 'INVALID_CONTENT_LENGTH');
    }
    if (declared > maxBytes) {
      req.resume();
      throw new RequestBodyError(
        `Corpo excede o limite de ${maxBytes} bytes.`,
        413,
        'BODY_TOO_LARGE'
      );
    }
  }

  const chunks = [];
  let total = 0;
  const raw = await new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onError);
      req.off('aborted', onAborted);
    };
    const fail = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      // Continua drenando sem reter bytes para não bloquear o socket.
      req.resume();
      reject(error);
    };
    const onData = (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        chunks.length = 0;
        fail(
          new RequestBodyError(`Corpo excede o limite de ${maxBytes} bytes.`, 413, 'BODY_TOO_LARGE')
        );
        return;
      }
      chunks.push(buf);
    };
    const onEnd = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(Buffer.concat(chunks).toString('utf8'));
    };
    const onError = (error) => fail(error);
    const onAborted = () => fail(new RequestBodyError('Upload interrompido.', 400, 'BODY_ABORTED'));
    const timer = setTimeout(
      () => fail(new RequestBodyError('Tempo excedido ao receber o corpo.', 408, 'BODY_TIMEOUT')),
      timeoutMs
    );
    timer.unref?.();
    req.on('data', onData);
    req.once('end', onEnd);
    req.once('error', onError);
    req.once('aborted', onAborted);
  });
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new RequestBodyError('JSON inválido.', 400, 'INVALID_JSON');
  }
}

async function serveStatic(req, res, opts = {}) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    send(res, 405, 'Method not allowed');
    return;
  }
  let urlPath;
  try {
    urlPath = decodeURIComponent((req.url || '/').split('?')[0] || '/');
  } catch {
    send(res, 400, 'Bad path encoding');
    return;
  }
  if (!isPublicStaticPath(urlPath)) {
    send(res, 404, 'Not found');
    return;
  }
  if (urlPath === '/') urlPath = '/index.html';
  const filePath = path.resolve(ROOT, urlPath.slice(1).split('/').join(path.sep));
  let realPath;
  let stat;
  try {
    stat = await fs.promises.stat(filePath);
    if (!stat.isFile()) {
      send(res, 404, 'Not found');
      return;
    }
    realPath = await fs.promises.realpath(filePath);
  } catch {
    send(res, 404, 'Not found');
    return;
  }
  const relativeToRoot = path.relative(ROOT_REAL, realPath);
  if (!relativeToRoot || relativeToRoot.startsWith('..') || path.isAbsolute(relativeToRoot)) {
    send(res, 404, 'Not found');
    return;
  }
  const ext = path.extname(realPath).toLowerCase();
  const responseHeaders = {
    'Cache-Control': 'no-cache',
    ...(opts.sessionCookie ? { 'Set-Cookie': opts.sessionCookie } : {}),
  };
  if (req.method === 'HEAD') {
    res.writeHead(200, {
      'Content-Length': stat.size,
      'Content-Type': MIME[ext] || 'application/octet-stream',
      ...responseHeaders,
    });
    res.end();
    return;
  }
  const data = await fs.promises.readFile(realPath);
  send(res, 200, data, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    ...responseHeaders,
  });
}

/**
 * Corre `promise` contra um prazo. Ao estourar o prazo, ABORTA `controller`
 * (cancelando de verdade qualquer fetch em andamento que use seu signal) em
 * vez de só desistir de esperar — do contrário a operação real (que pode
 * envolver várias chamadas HTTP sequenciais, ex. runPhotoScopePipeline) segue
 * rodando em segundo plano após o 504 já ter sido enviado ao cliente, sem
 * contar mais para AI_MAX_CONCURRENT (achado #2 da auditoria 2026-07-25).
 * @template T
 * @param {Promise<T>} promise
 * @param {number} timeoutMs
 * @param {AbortController} [controller]
 * @returns {Promise<T>}
 */
function withTimeout(promise, timeoutMs, controller) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller?.abort();
      /** @type {Error & { code?: string }} */
      const error = new Error('Tempo limite da xAI excedido.');
      error.code = 'AI_TIMEOUT';
      reject(error);
    }, timeoutMs);
    timer.unref?.();
  });
  // `promise` pode rejeitar depois de já ter perdido a corrida (ex.: fetch
  // abortado); sem este catch viraria unhandled rejection no processo.
  promise.catch(() => {});
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * fetch que sempre carrega o AbortSignal compartilhado da requisição atual —
 * um único controller por requisição, não um timer novo por chamada, para
 * que abortar cancele TODAS as chamadas (inclusive as ainda não iniciadas de
 * um pipeline multi-etapa), não só a que estiver em voo no instante do abort.
 * @param {typeof fetch} fetchImpl
 * @param {AbortSignal} signal
 * @returns {typeof fetch}
 */
function abortableFetch(fetchImpl, signal) {
  return /** @type {typeof fetch} */ ((url, init = {}) => fetchImpl(url, { ...init, signal }));
}

async function handleApi(req, res, opts = {}) {
  const cfg = getXaiConfig();
  const measurementPhotoJobs = opts.measurementPhotoJobs;
  const url = (req.url || '').split('?')[0];

  if (url.startsWith('/api/ai/measurement-photo-jobs')) {
    try {
      const clientOpts = { config: cfg, fetchImpl: opts.fetchImpl };
      if (req.method === 'POST' && url === '/api/ai/measurement-photo-jobs') {
        if (!String(req.headers['content-type']).startsWith('application/json')) {
          sendJson(res, 415, { ok: false, error: 'Use application/json.' });
          return;
        }
        const gate =
          typeof opts.withMediaUploadGate === 'function' ? opts.withMediaUploadGate : (fn) => fn();
        const created = await gate(async () => {
          const body = await readJsonBody(req, {
            maxBytes: Math.ceil((16 * 1024 * 1024) / 3) * 4 + 16384,
            timeoutMs: AI_BODY_TIMEOUT_MS,
          });
          return measurementPhotoJobs.create(body, clientOpts);
        });
        sendJson(res, 202, { ok: true, ...created });
        return;
      }
      const match = url.match(/^\/api\/ai\/measurement-photo-jobs\/([^/]+)(\/result|\/ack)?$/);
      if (!match) {
        sendJson(res, 404, { ok: false, error: 'Rota não encontrada.' });
        return;
      }
      const sessionId = new URL(req.url, 'http://localhost').searchParams.get('sessionId');
      if (match[2] === '/ack') {
        if (req.method !== 'POST') {
          sendJson(res, 405, { ok: false });
          return;
        }
        let ackSid = sessionId;
        if (!ackSid) {
          const ackBody = await readJsonBody(req, {
            maxBytes: 16 * 1024,
            timeoutMs: AI_BODY_TIMEOUT_MS,
          }).catch(() => ({}));
          ackSid = ackBody?.sessionId || null;
        }
        sendJson(res, 200, {
          ok: true,
          ...(await measurementPhotoJobs.ack(ackSid, match[1])),
        });
        return;
      }
      if (req.method === 'DELETE') {
        sendJson(res, 200, {
          ok: true,
          ...(await measurementPhotoJobs.cancel(sessionId, match[1])),
        });
        return;
      }
      if (req.method !== 'GET') {
        sendJson(res, 405, { ok: false });
        return;
      }
      if (match[2]) {
        const result = await measurementPhotoJobs.result(sessionId, match[1]);
        res.writeHead(200, {
          'Content-Type': result.mime,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(result.bytes);
        return;
      }
      sendJson(res, 200, {
        ok: true,
        ...(await measurementPhotoJobs.get(sessionId, match[1], clientOpts)),
      });
      return;
    } catch (error) {
      const isClientErr = error instanceof RequestBodyError || Boolean(error?.expose);
      const status = isClientErr ? error.status || 400 : 503;
      const message = isClientErr
        ? error.message
        : 'Serviço temporariamente indisponível. Tente novamente.';
      sendJson(res, status, { ok: false, error: message });
      return;
    }
  }
  if (req.method === 'GET' && url === '/api/tuya-ble/credentials') {
    if (
      !isLoopbackAddress(req.socket?.remoteAddress) ||
      !isLoopbackHttpHost(req.headers.host) ||
      hasProxyForwardingHeaders(req)
    ) {
      sendJson(res, 403, { ok: false, error: 'Chaves da trena só no próprio PC (localhost).' });
      return;
    }
    const creds = readTuyaReconCredentials();
    if (!creds?.configured) {
      sendJson(res, 404, {
        ok: false,
        error: 'Sem .env em tools/tuya-recon. Rode _fetch_cloud_keys.py.',
      });
      return;
    }
    sendJson(res, 200, {
      uuid: creds.uuid,
      localKey: creds.localKey,
      deviceId: creds.deviceId,
      address: creds.address,
      category: creds.category,
      productId: creds.productId,
    });
    return;
  }

  if (req.method === 'GET' && url === '/api/ai/status') {
    sendJson(res, 200, {
      configured: cfg.configured,
      endpoint: cfg.customBaseUrl ? 'custom-https' : 'xai-default',
      chatModel: cfg.chatModel,
      imageModel: cfg.imageModel,
      warning: cfg.configWarning || undefined,
      message: cfg.configured
        ? 'xAI configurado (chave presente no servidor).'
        : 'XAI_API_KEY ausente — use perfil/módulos manuais.',
    });
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const contentType = String(req.headers['content-type'] || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (contentType !== 'application/json') {
    sendJson(res, 415, { ok: false, error: 'Use Content-Type: application/json.' });
    return;
  }

  let body;
  try {
    const routeMaxBytes =
      url === '/api/ai/diagnostics'
        ? Math.min(Number(opts.bodyMaxBytes) || 256 * 1024, 256 * 1024)
        : opts.bodyMaxBytes;
    body = await readJsonBody(req, {
      maxBytes: routeMaxBytes,
      timeoutMs: opts.bodyTimeoutMs,
    });
  } catch (error) {
    const status = error instanceof RequestBodyError ? error.status : 400;
    sendJson(res, status, {
      ok: false,
      error: error instanceof Error ? error.message : 'JSON inválido.',
      code: error && typeof error === 'object' && 'code' in error ? error.code : 'INVALID_JSON',
    });
    return;
  }

  const upstreamTimeoutMs = Math.max(1, Number(opts.upstreamTimeoutMs) || AI_UPSTREAM_TIMEOUT_MS);
  const baseFetch = typeof opts.fetchImpl === 'function' ? opts.fetchImpl : fetch.bind(globalThis);
  const abortController = new AbortController();
  const clientOpts = {
    config: cfg,
    fetchImpl: abortableFetch(baseFetch, abortController.signal),
  };

  try {
    if (url === '/api/ai/clarify') {
      const dataUrl = requireSafeRequestImages([body.dataUrl || body.image])[0];
      const r = await withTimeout(
        clarifyPhotoToLineDrawing(dataUrl, clientOpts),
        upstreamTimeoutMs,
        abortController
      );
      sendJson(res, 200, { ok: true, ...r });
      return;
    }
    if (url === '/api/ai/analyze') {
      const images = requireSafeRequestImages(body.images ?? body.dataUrls);
      const profileHint = normalizeProfileHint(body.profileHint);
      const r = await withTimeout(
        analyzeLineDrawingsForScope(images, {
          ...clientOpts,
          profileHint,
        }),
        upstreamTimeoutMs,
        abortController
      );
      sendJson(res, 200, { ok: true, ...r });
      return;
    }
    if (url === '/api/ai/pipeline') {
      const supplied = body.images ?? body.dataUrls ?? [];
      if (!Array.isArray(supplied)) {
        throw new RequestBodyError('images deve ser uma lista.', 400, 'INVALID_IMAGE');
      }
      const inputs = body.widePhoto ? [body.widePhoto, ...supplied] : [...supplied];
      const unique = requireSafeRequestImages(inputs);
      const profileHint = normalizeProfileHint(body.profileHint);
      const r = await withTimeout(
        runPhotoScopePipeline(unique, {
          ...clientOpts,
          profileHint,
          skipImagine: Boolean(body.skipImagine),
        }),
        upstreamTimeoutMs,
        abortController
      );
      if (r.ok && r.analysis && body.currentScope) {
        r.suggestedScope = mergeAnalysisIntoScope(body.currentScope, r.analysis, {
          applyProfile: Boolean(body.applyProfile),
        });
      } else if (r.ok && r.analysis) {
        r.suggestedScope = mergeAnalysisIntoScope(null, r.analysis, {
          applyProfile: true,
        });
      }
      sendJson(
        res,
        r.ok ? 200 : r.code === 'INVALID_IMAGE' || r.code === 'INVALID_PROFILE_HINT' ? 400 : 502,
        r
      );
      return;
    }
    if (url === '/api/ai/diagnostics') {
      const payload = body?.diagnostics ?? body?.payload ?? body;
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        throw new RequestBodyError(
          'Payload determinístico de diagnóstico inválido.',
          400,
          'INVALID_DIAGNOSTICS_PAYLOAD'
        );
      }
      let nodeCount = 0;
      const checkDepthAndNodes = (/** @type {any} */ node, depth = 0) => {
        if (depth > 24 || ++nodeCount > 5000) {
          throw new RequestBodyError(
            'Payload determinístico de diagnóstico excede complexidade permitida.',
            400,
            'INVALID_DIAGNOSTICS_PAYLOAD'
          );
        }
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
          for (const item of node) checkDepthAndNodes(item, depth + 1);
        } else {
          for (const v of Object.values(node)) checkDepthAndNodes(v, depth + 1);
        }
      };
      checkDepthAndNodes(payload);
      const r = await withTimeout(
        synthesizeTechnicalDiagnosticsNarrative(payload, clientOpts),
        upstreamTimeoutMs,
        abortController
      );
      sendJson(res, 200, { ok: true, ...r });
      return;
    }
    sendJson(res, 404, { error: 'API route not found' });
  } catch (e) {
    const code = /** @type {any} */ (e).code;
    const status =
      e instanceof RequestBodyError
        ? e.status
        : code === 'INVALID_IMAGE' || code === 'INVALID_PROFILE_HINT'
          ? 400
          : code === 'XAI_NOT_CONFIGURED' || code === 'XAI_BASE_URL_NOT_ALLOWED'
            ? 503
            : code === 'AI_TIMEOUT' || e?.name === 'TimeoutError' || e?.name === 'AbortError'
              ? 504
              : 500;
    sendJson(res, status, {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
      code: code || undefined,
    });
  }
}

/**
 * Requisições do navegador devem ser same-origin. A SPA não precisa de CORS.
 *
 * Exceção: navegação no topo (`Sec-Fetch-Mode: navigate`) nunca é rejeitada
 * por `cross-site`, mesmo que o header diga isso — é exatamente como o
 * Chrome no Android marca a abertura de um PWA instalado (ícone na tela
 * inicial): o clique vem do WebAPK/launcher, não de uma página web, e o
 * Chrome computa isso como "cross-site" apesar de ser o próprio usuário
 * abrindo o próprio app. Bloquear essa navegação não protege nada — o HTML
 * servido é público por natureza — e todo fetch feito DEPOIS, pela própria
 * página já carregada (`/api/session`, `/api/ai/*`), continua same-origin
 * de verdade e passa pela checagem de igualdade abaixo normalmente.
 *
 * Não exige `Sec-Fetch-Dest: document`: achado em campo (Android 16 / Chrome
 * 150, One UI 8.5, 2026-08-09) — a verificação de atualização do WebAPK em
 * segundo plano navega com `dest: empty` em vez de `document`, e ficava
 * bloqueada com "Origem não permitida" mesmo sendo o próprio app instalado.
 * `Sec-Fetch-Mode: navigate` sozinho já é a garantia que importa: um script
 * nunca consegue forjar esse modo via fetch()/XHR (o browser rejeita
 * `{mode: 'navigate'}` na construção do Request), então continua sendo um
 * sinal exclusivo de navegação real do browser, não de um XHR/fetch
 * malicioso de outra origem. Uma navegação cross-site maliciosa (ex.:
 * form auto-submit de outro site) para `/api/ai/*`/`/api/session` continua
 * barrada de qualquer forma pelo cookie de sessão `SameSite=Strict` (ver
 * sessionCookieValue), que o browser nunca anexa numa navegação disparada
 * por outra origem — e um enquadramento via <iframe> continua barrado pelos
 * headers `X-Frame-Options: DENY` / `frame-ancestors 'none'` (ver
 * SECURITY_HEADERS), independente deste portão.
 * @param {import('http').IncomingMessage} req
 */
export function isSameOriginRequest(req) {
  const origin = String(req.headers.origin || '');
  const site = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  const mode = String(req.headers['sec-fetch-mode'] || '').toLowerCase();
  const method = String(req.method || 'GET').toUpperCase();
  const isTopLevelNavigation = mode === 'navigate' && (method === 'GET' || method === 'HEAD');
  if (process.env.ASBUILDO_DEBUG_ORIGIN === '1') {
    const dest = String(req.headers['sec-fetch-dest'] || '').toLowerCase();
    console.log(
      `[DEBUG-ORIGIN] ${req.method} ${req.url} origin=${JSON.stringify(origin)} host=${JSON.stringify(req.headers.host)} site=${JSON.stringify(site)} mode=${JSON.stringify(mode)} dest=${JSON.stringify(dest)} ua=${JSON.stringify(req.headers['user-agent'])}`
    );
  }
  if (site && site !== 'same-origin' && site !== 'none' && !isTopLevelNavigation) {
    return false;
  }
  if (!origin) return true;
  // Tailscale Serve termina TLS e o browser manda Origin https://*.ts.net com
  // Host igual. Comparar só o host (não forçar http://) — o bug antigo
  // (`http://${host}` === `https://…`) barrava o celular com "Origem não permitida".
  try {
    const parsed = new URL(origin);
    const host = String(req.headers.host || '');
    if (parsed.host !== host) return false;
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * @param {import('http').IncomingMessage} req
 * @param {import('http').ServerResponse} res
 * @param {{
 *   syncStore: ReturnType<typeof createSyncStore> | null,
 *   syncToken: string,
 *   syncEnabled: boolean,
 *   lanMode: boolean,
 *   syncLanMode: boolean,
 *   sessionToken: string,
 *   withMediaUploadGate?: <T>(work: () => Promise<T>) => Promise<T>,
 *   measurementPhotoJobs?: ReturnType<typeof createMeasurementPhotoJobs>,
 * }} ctx
 */
async function handleSyncApi(req, res, ctx) {
  const url = (req.url || '').split('?')[0];
  const query = new URL(req.url || '/', 'http://asbuildo.local').searchParams;
  const includePhoto = query.get('includePhoto') === '1' || query.get('includePhoto') === 'true';

  if (url === '/api/sync/status' && req.method === 'GET') {
    if (!ctx.syncEnabled) {
      sendJson(res, 200, {
        ok: true,
        syncEnabled: false,
        appVersion: APP_VERSION,
        lanMode: ctx.lanMode,
        entryCount: 0,
        listenHint: 'Defina ASBUILDO_SYNC_TOKEN (≥ 16 caracteres) no .env do PC.',
      });
      return;
    }
    const auth = resolveSyncAuthorization(req, ctx);
    if (!auth.ok) {
      if (typeof ctx.checkSyncUnauthRateLimit === 'function') {
        const retrySecs = ctx.checkSyncUnauthRateLimit(req);
        if (retrySecs) {
          sendJson(
            res,
            429,
            {
              ok: false,
              error: 'Muitas tentativas de autenticação de sync. Aguarde e tente novamente.',
            },
            { 'Retry-After': String(retrySecs) }
          );
          return;
        }
      }
      sendJson(res, 401, { ok: false, error: 'Token de sync ausente ou inválido.' });
      return;
    }
    let entryCount = 0;
    const storeKind = ctx.syncStore ? ctx.syncStore.kind || 'disk' : 'none';
    const diskFallbackActive = Boolean(ctx.diskFallbackActive);
    if (ctx.syncStore) {
      const library = await ctx.syncStore.readLibrary();
      entryCount = library.entries.length;
    }
    const sessionAuth = auth.mode !== 'token';
    sendJson(res, 200, {
      ok: true,
      syncEnabled: true,
      sessionAuth,
      appVersion: APP_VERSION,
      lanMode: ctx.syncLanMode,
      entryCount,
      storeKind,
      diskFallbackActive,
      listenHint: diskFallbackActive
        ? 'Contingência ativa em disco local (.asbuildo-data/); reimporte ao restaurar o MongoDB.'
        : sessionAuth
          ? 'Conectado ao Atlas automaticamente (sessão segura / Tailscale).'
          : 'Pronto para enviar/puxar ambientes neste PC.',
    });
    return;
  }

  if (!ctx.syncEnabled || !ctx.syncStore) {
    sendJson(res, 503, {
      ok: false,
      error: 'Sync desligado. Defina ASBUILDO_SYNC_TOKEN (≥ 16 caracteres) no .env.',
    });
    return;
  }
  if (!resolveSyncAuthorization(req, ctx).ok) {
    if (typeof ctx.checkSyncUnauthRateLimit === 'function') {
      const retrySecs = ctx.checkSyncUnauthRateLimit(req);
      if (retrySecs) {
        sendJson(
          res,
          429,
          {
            ok: false,
            error: 'Muitas tentativas de autenticação de sync. Aguarde e tente novamente.',
          },
          { 'Retry-After': String(retrySecs) }
        );
        return;
      }
    }
    sendJson(res, 401, { ok: false, error: 'Token de sync ausente ou inválido.' });
    return;
  }

  if (url === '/api/sync/tuya-ble-credentials' && req.method === 'GET') {
    const auth = resolveSyncAuthorization(req, ctx);
    if (!auth.ok || auth.mode === 'session') {
      sendJson(res, 401, { ok: false, error: 'Token de sync ausente ou inválido.' });
      return;
    }
    const creds = readTuyaReconCredentials();
    if (!creds?.configured) {
      sendJson(res, 404, {
        ok: false,
        error: 'Sem .env em tools/tuya-recon. Rode _fetch_cloud_keys.py.',
      });
      return;
    }
    sendJson(res, 200, {
      uuid: creds.uuid,
      localKey: creds.localKey,
      deviceId: creds.deviceId,
      address: creds.address,
      category: creds.category,
      productId: creds.productId,
    });
    return;
  }

  const assetMatch = url.match(/^\/api\/sync\/sessions\/([^/]+)\/measurement-assets\/([^/]+)$/);
  if (assetMatch) {
    try {
      const sidParam = decodeURIComponent(assetMatch[1]);
      const aidParam = decodeURIComponent(assetMatch[2]);
      let result;
      if (req.method === 'PUT') {
        // 16 MiB binary + base64 expansion and a bounded metadata envelope.
        result = await ctx.withMediaUploadGate(async () => {
          const body = await readJsonBody(req, {
            maxBytes: Math.ceil((16 * 1024 * 1024) / 3) * 4 + 16384,
            timeoutMs: AI_BODY_TIMEOUT_MS,
          });
          return ctx.syncStore.putMeasurementAsset(sidParam, aidParam, body);
        });
      } else if (req.method === 'GET') {
        result = await (ctx.withMediaDownloadGate
          ? ctx.withMediaDownloadGate(() => ctx.syncStore.getMeasurementAsset(sidParam, aidParam))
          : ctx.syncStore.getMeasurementAsset(sidParam, aidParam));
      } else {
        sendJson(res, 405, { ok: false });
        return;
      }
      sendJson(res, result.ok ? 200 : result.status || 400, result);
      return;
    } catch (error) {
      const isBodyErr = error instanceof RequestBodyError;
      sendJson(res, isBodyErr ? error.status : 503, {
        ok: false,
        error: isBodyErr ? error.message : 'Serviço temporariamente indisponível. Tente novamente.',
      });
      return;
    }
  }
  if (url === '/api/sync/library' && req.method === 'GET') {
    const library = await ctx.syncStore.readLibrary();
    const projectsById = new Map();
    for (const p of Array.isArray(library?.projects) ? library.projects : []) {
      const pid = typeof p?.id === 'string' ? p.id.trim() : '';
      if (!pid) continue;
      const pname = typeof p?.name === 'string' && p.name.trim() ? p.name.trim() : pid;
      projectsById.set(pid, {
        id: pid,
        name: pname,
        roomCount: 0,
        updatedAt: '',
        ...(typeof p?.archived === 'boolean' ? { archived: p.archived } : {}),
      });
    }
    for (const e of Array.isArray(library?.entries) ? library.entries : []) {
      const pid = typeof e?.projectId === 'string' ? e.projectId.trim() : '';
      if (!pid) continue;
      const pname =
        typeof e?.projectName === 'string' && e.projectName.trim() ? e.projectName.trim() : pid;
      const upd = typeof e?.updatedAt === 'string' ? e.updatedAt : '';
      const cur = projectsById.get(pid) || { id: pid, name: pname, roomCount: 0, updatedAt: upd };
      cur.roomCount += 1;
      if (upd > cur.updatedAt) cur.updatedAt = upd;
      projectsById.set(pid, cur);
    }
    sendJson(res, 200, { ok: true, library, projects: [...projectsById.values()] });
    return;
  }

  if (url === '/api/sync/snapshots' && req.method === 'GET') {
    if (typeof ctx.syncStore.listSnapshots !== 'function') {
      sendJson(res, 200, { ok: true, items: [] });
      return;
    }
    const items = await ctx.syncStore.listSnapshots();
    sendJson(res, 200, { ok: true, items });
    return;
  }

  const snapMatch = url.match(/^\/api\/sync\/snapshots\/([^/]+)$/);
  if (snapMatch) {
    const snapId = decodeURIComponent(snapMatch[1]);
    if (req.method === 'DELETE') {
      const del = await ctx.syncStore.deleteSnapshot(snapId);
      if (!del.ok) {
        sendJson(res, del.status || 404, { ok: false, error: del.error });
        return;
      }
      sendJson(res, 200, { ok: true, id: del.id });
      return;
    }
    if (req.method === 'PUT') {
      let body;
      try {
        body = await readJsonBody(req, {
          maxBytes: SYNC_BODY_MAX_BYTES,
          timeoutMs: AI_BODY_TIMEOUT_MS,
        });
      } catch (error) {
        const status = error instanceof RequestBodyError ? error.status : 400;
        sendJson(res, status, {
          ok: false,
          error: error instanceof Error ? error.message : 'JSON inválido.',
        });
        return;
      }
      if (!isSafeSessionId(snapId) || body?.id !== snapId) {
        sendJson(res, 400, { ok: false, error: 'ID da URL e do snapshot não batem.' });
        return;
      }
      const put = await ctx.syncStore.putSnapshot(body);
      if (!put.ok) {
        sendJson(res, put.status || 400, {
          ok: false,
          error: put.error,
          code: put.code,
          serverRevision: put.serverRevision,
        });
        return;
      }
      sendJson(res, 200, { ok: true, id: put.id });
      return;
    }
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }

  if (url === '/api/sync/catalog' && req.method === 'GET') {
    if (typeof ctx.syncStore.getCatalog !== 'function') {
      sendJson(res, 200, { ok: true, items: [] });
      return;
    }
    try {
      const catalog = await ctx.syncStore.getCatalog();
      sendJson(res, 200, { ok: true, items: catalog.items || [] });
    } catch (error) {
      const code = /** @type {any} */ (error)?.code;
      const status = /** @type {any} */ (error)?.status || (code === 'CATALOG_CORRUPT' ? 503 : 500);
      sendJson(res, status, {
        ok: false,
        code: code || undefined,
        error: error instanceof Error ? error.message : 'Falha ao ler catálogo.',
      });
    }
    return;
  }

  if (url === '/api/sync/catalog' && req.method === 'PUT') {
    let body;
    try {
      body = await readJsonBody(req, {
        maxBytes: 256 * 1024,
        timeoutMs: AI_BODY_TIMEOUT_MS,
      });
    } catch (error) {
      const status = error instanceof RequestBodyError ? error.status : 400;
      sendJson(res, status, {
        ok: false,
        error: error instanceof Error ? error.message : 'JSON inválido.',
      });
      return;
    }
    const put = await ctx.syncStore.putCatalog(body && typeof body === 'object' ? body : {});
    if (!put.ok) {
      sendJson(res, put.status || 400, {
        ok: false,
        error: put.error,
        code: put.code,
        serverRevision: put.serverRevision,
      });
      return;
    }
    sendJson(res, 200, { ok: true, items: put.items });
    return;
  }

  const sessionMatch = url.match(/^\/api\/sync\/sessions\/([^/]+)$/);
  if (!sessionMatch) {
    sendJson(res, 404, { ok: false, error: 'Rota de sync desconhecida.' });
    return;
  }
  const sessionId = decodeURIComponent(sessionMatch[1]);

  if (req.method === 'GET') {
    const got = await ctx.syncStore.getSession(sessionId, { includePhoto });
    if (!got.ok) {
      sendJson(res, got.status || 404, { ok: false, error: got.error });
      return;
    }
    sendJson(res, 200, { ok: true, ...got.envelope });
    return;
  }

  if (req.method === 'DELETE') {
    const del = await ctx.syncStore.deleteSession(sessionId);
    if (!del.ok) {
      sendJson(res, del.status || 404, { ok: false, error: del.error });
      return;
    }
    await ctx.measurementPhotoJobs?.purgeSession?.(sessionId).catch(() => {});
    sendJson(res, 200, { ok: true, id: del.id });
    return;
  }

  if (req.method === 'PUT') {
    let body;
    try {
      body = await readJsonBody(req, {
        maxBytes: includePhoto ? SYNC_BODY_MAX_BYTES_MEDIA : SYNC_BODY_MAX_BYTES,
        timeoutMs: AI_BODY_TIMEOUT_MS,
      });
    } catch (error) {
      const status = error instanceof RequestBodyError ? error.status : 400;
      sendJson(res, status, {
        ok: false,
        error: error instanceof Error ? error.message : 'JSON inválido.',
      });
      return;
    }
    const runPut = async () => {
      const parsedSession = parseSessionFile(body);
      if (!parsedSession.ok) {
        sendJson(res, parsedSession.code === 'CLIENT_UPGRADE_REQUIRED' ? 409 : 400, {
          ok: false,
          error: parsedSession.error,
          code: parsedSession.code,
        });
        return;
      }
      if (!isSafeSessionId(sessionId) || parsedSession.session.id !== sessionId) {
        sendJson(res, 400, { ok: false, error: 'ID da URL e da sessão não batem.' });
        return;
      }
      const put = await ctx.syncStore.putSession(body, {
        libraryMeta: body && typeof body === 'object' ? body.libraryMeta : undefined,
        pruneMedia: includePhoto,
        mediaSyncMode: body.mediaSyncMode === 'merge' ? 'merge' : undefined,
        deletedMedia: normalizeDeletedMedia(body.deletedMedia),
      });
      if (!put.ok) {
        sendJson(res, put.status || 400, {
          ok: false,
          error: put.error,
          code: put.code,
          serverRevision: put.serverRevision,
        });
        return;
      }
      sendJson(res, 200, {
        ok: true,
        id: put.id,
        entry: put.entry,
        serverRevision: put.serverRevision,
        measurementMediaAvailability: put.measurementMediaAvailability,
      });
    };
    if (includePhoto) await ctx.withMediaUploadGate(runPut);
    else await runPut();
    return;
  }

  sendJson(res, 405, { ok: false, error: 'Method not allowed' });
}

export function sessionCookieValue(token, opts = {}) {
  let cookie = `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800`;
  if (opts.secure) cookie += '; Secure';
  return cookie;
}

/**
 * @param {import('http').IncomingMessage} req
 */
export function syncTokenFromRequest(req) {
  const header = String(req.headers['x-asbuildo-sync-token'] || '').trim();
  if (header) return header;
  const auth = String(req.headers.authorization || '');
  const match = auth.match(/^Bearer\s+(\S+)/i);
  return match ? match[1].trim() : '';
}

/**
 * @param {string} got
 * @param {string} expected
 */
export function syncTokenMatches(got, expected) {
  if (!expected || expected.length < 16) return false;
  const provided = String(got || '');
  if (!provided) return false;
  const a = crypto.createHash('sha256').update(provided, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest();
  try {
    return crypto.timingSafeEqual(a, b) && provided.length === expected.length;
  } catch {
    return false;
  }
}

export { normalizeSyncToken, isSafeSessionId };

function sessionCookieOk(req, expected) {
  if (!expected) return false;
  const expectedBuf = Buffer.from(expected);
  const cookies = String(req.headers.cookie || '')
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${SESSION_COOKIE}=`));
  return cookies.some((raw) => {
    const got = raw.slice(SESSION_COOKIE.length + 1);
    if (!got || got.length !== expected.length) return false;
    try {
      return crypto.timingSafeEqual(Buffer.from(got), expectedBuf);
    } catch {
      return false;
    }
  });
}

function hasProxyForwardingHeaders(req) {
  const h = req?.headers || {};
  return Boolean(
    h['x-forwarded-for'] ||
    h['x-forwarded-host'] ||
    h['x-forwarded-proto'] ||
    h['x-real-ip'] ||
    h.forwarded ||
    h['tailscale-user-login'] ||
    h['tailscale-funnel-request']
  );
}

/**
 * Autorização das rotas `/api/sync/*`:
 * 1) Token explícito (`Authorization: Bearer` ou `X-Asbuildo-Sync-Token`), ou
 * 2) Identidade Tailscale Serve verificada pelo daemon local (`Tailscale-User-Login`, sem Funnel), ou
 * 3) Estritamente em loopback direto não-proxiado com `lanMode`, sessão same-origin `HttpOnly; SameSite=Strict`.
 * @param {import('http').IncomingMessage} req
 * @param {{ syncToken: string, lanMode?: boolean, sessionToken?: string, tailscaleHost?: string, tailscaleAllowedUsers?: string[] }} ctx
 * @returns {{ ok: boolean, mode: 'token' | 'tailscale' | 'session' | null }}
 */
export function resolveSyncAuthorization(req, ctx) {
  if (req?.headers?.['tailscale-funnel-request']) {
    return { ok: false, mode: null };
  }
  if (syncTokenMatches(syncTokenFromRequest(req), ctx.syncToken)) {
    return { ok: true, mode: 'token' };
  }
  if (
    isTrustedTailscaleUserRequest(req, {
      expectedHost: ctx.tailscaleHost,
      allowedUsers: ctx.tailscaleAllowedUsers,
    })
  ) {
    return { ok: true, mode: 'tailscale' };
  }
  const directUnproxiedLoopback =
    isLoopbackAddress(req?.socket?.remoteAddress) &&
    isLoopbackHttpHost(req?.headers?.host) &&
    !hasProxyForwardingHeaders(req);
  if (
    Boolean(ctx.lanMode) &&
    directUnproxiedLoopback &&
    sessionCookieOk(req, ctx.sessionToken || '')
  ) {
    return { ok: true, mode: 'session' };
  }
  return { ok: false, mode: null };
}

/**
 * @param {{
 *   sessionToken?: string,
 *   bodyMaxBytes?: number,
 *   bodyTimeoutMs?: number,
 *   upstreamTimeoutMs?: number,
 *   maxConcurrent?: number,
 *   rateLimit?: number,
 *   rateWindowMs?: number,
 *   now?: () => number,
 *   fetchImpl?: typeof fetch,
 *   lanMode?: boolean,
 *   syncLanMode?: boolean,
 *   syncToken?: string,
 *   syncStore?: ReturnType<typeof createSyncStore>,
 * }} [opts]
 */
function computeAllowDiskFallback(explicitOpt) {
  if (typeof explicitOpt === 'boolean') return explicitOpt;
  const raw = String(process.env.ASBUILDO_ALLOW_DISK_FALLBACK || '')
    .trim()
    .toLowerCase();
  return raw === '1' || raw === 'true';
}

export function createAsbuildoServer(opts = {}) {
  const sessionToken =
    String(opts.sessionToken || '').trim() || crypto.randomBytes(32).toString('base64url');
  const cookieFor = (/** @type {import('http').IncomingMessage} */ req) =>
    sessionCookieValue(sessionToken, { secure: isHttpsRequest(req) });
  const rateLimit = Math.max(1, Number(opts.rateLimit) || AI_RATE_LIMIT);
  const rateWindowMs = Math.max(1, Number(opts.rateWindowMs) || AI_RATE_WINDOW_MS);
  const maxConcurrent = Math.max(1, Number(opts.maxConcurrent) || AI_MAX_CONCURRENT);
  const now = typeof opts.now === 'function' ? opts.now : Date.now;
  const lanMode = opts.lanMode ?? computeLanMode();
  const syncToken = normalizeSyncToken(opts.syncToken ?? process.env.ASBUILDO_SYNC_TOKEN);
  const syncEnabled = Boolean(syncToken);
  const syncLanMode = opts.syncLanMode ?? (lanMode || syncEnabled);
  const syncStore = opts.syncStore || null;
  const diskFallbackActive = Boolean(opts.diskFallbackActive);
  const configuredHost = String(opts.host || process.env.HOST || '').trim();
  const tailscaleHost = String(opts.tailscaleHost ?? process.env.ASBUILDO_TAILSCALE_HOST ?? '')
    .trim()
    .toLowerCase();
  const rawAllowedTsUsers =
    opts.tailscaleAllowedUsers ?? process.env.ASBUILDO_TAILSCALE_ALLOWED_USERS ?? '';
  const tailscaleAllowedUsers = (
    Array.isArray(rawAllowedTsUsers) ? rawAllowedTsUsers : String(rawAllowedTsUsers).split(',')
  )
    .map((u) =>
      String(u || '')
        .trim()
        .toLowerCase()
    )
    .filter(Boolean);
  const tsPolicy = { expectedHost: tailscaleHost, allowedUsers: tailscaleAllowedUsers };
  const buckets = new Map();
  const syncUnauthBuckets = new Map();
  const consumeFromMap = (map, bucketKey, limit) => {
    const t = now();
    if (map.size > 256) {
      for (const [bKey, bVal] of map.entries()) {
        if (t - bVal.startedAt >= rateWindowMs) map.delete(bKey);
      }
    }
    if (map.size >= 2048 && !map.has(bucketKey)) {
      let evictKey = null;
      let evictCount = Infinity;
      let evictStart = Infinity;
      let fallbackOldestKey = null;
      let fallbackOldestStart = Infinity;
      for (const [bKey, bVal] of map.entries()) {
        if (bVal.startedAt < fallbackOldestStart) {
          fallbackOldestStart = bVal.startedAt;
          fallbackOldestKey = bKey;
        }
        if (
          bVal.count < limit &&
          (bVal.count < evictCount || (bVal.count === evictCount && bVal.startedAt < evictStart))
        ) {
          evictCount = bVal.count;
          evictStart = bVal.startedAt;
          evictKey = bKey;
        }
      }
      const keyToDelete = evictKey !== null ? evictKey : fallbackOldestKey;
      if (keyToDelete !== null) map.delete(keyToDelete);
    }
    let bucket = map.get(bucketKey);
    if (!bucket || t - bucket.startedAt >= rateWindowMs) {
      bucket = { startedAt: t, count: 0 };
      map.set(bucketKey, bucket);
    }
    bucket.count += 1;
    if (bucket.count > limit) {
      return Math.max(1, Math.ceil((rateWindowMs - (t - bucket.startedAt)) / 1000));
    }
    return 0;
  };
  const consumeRateBucket = (bucketKey, limit) => consumeFromMap(buckets, bucketKey, limit);
  let activeAiRequests = 0;
  let mediaUploadQueue = Promise.resolve();
  const withMediaUploadGate = (work) => {
    const task = mediaUploadQueue.then(work);
    mediaUploadQueue = task.catch(() => {});
    return task;
  };
  let activeMediaDownloads = 0;
  /** @type {Array<() => void>} */
  const mediaDownloadWaiters = [];
  const withMediaDownloadGate = async (work) => {
    if (activeMediaDownloads >= 2) {
      await new Promise((resolve) => mediaDownloadWaiters.push(resolve));
    }
    activeMediaDownloads += 1;
    try {
      return await work();
    } finally {
      activeMediaDownloads = Math.max(0, activeMediaDownloads - 1);
      const next = mediaDownloadWaiters.shift();
      if (next) next();
    }
  };
  const dataRootDir = path.resolve(
    ROOT,
    String(
      opts.dataDir ||
        process.env.ASBUILDO_DATA_DIR ||
        process.env.ASBUILDO_SYNC_DIR ||
        DEFAULT_SYNC_DIR
    ).trim() || DEFAULT_SYNC_DIR
  );
  const measurementPhotoJobs = createMeasurementPhotoJobs(
    path.join(dataRootDir, 'measurement-photo-jobs'),
    {
      maxConcurrent,
      canStartUpstream: () => activeAiRequests < maxConcurrent,
      onUpstreamStart: () => {
        activeAiRequests += 1;
      },
      onUpstreamEnd: () => {
        activeAiRequests = Math.max(0, activeAiRequests - 1);
      },
      isDeleted: (id) => syncStore?.isSessionDeleted?.(id) || false,
      saveJournal: syncStore?.saveMeasurementPhotoJob,
      loadJournal: syncStore?.loadMeasurementPhotoJob,
    }
  );

  return http.createServer(async (req, res) => {
    try {
      for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
        res.setHeader(name, value);
      }
      // Portão geral: loopback sempre; LAN se ALLOW_LAN ou token de sync.
      if (!isAllowedGeneralPeer(req.socket.remoteAddress, syncLanMode)) {
        sendJson(res, 403, { ok: false, error: 'Asbuildo aceita somente conexões locais.' });
        return;
      }
      if (!isAllowedHttpHost(req.headers.host, syncLanMode, configuredHost)) {
        sendJson(res, 403, { ok: false, error: 'Host não permitido.' });
        return;
      }
      if (!isSameOriginRequest(req)) {
        sendJson(res, 403, { ok: false, error: 'Origem não permitida.' });
        return;
      }

      const url = (req.url || '').split('?')[0];
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      // /api/session e /api/ai/*: LAN HTTP só com ALLOW_LAN. Tailscale Serve
      // chega como socket loopback + Host *.ts.net — exige o token de sync
      // (o WebAPK já o tem). Ver docs/D-S5-SYNC-LAN.md.
      if (url === '/api/session' || url.startsWith('/api/ai')) {
        if (req.headers['tailscale-funnel-request']) {
          sendJson(res, 403, {
            ok: false,
            error: 'Acesso público via Tailscale Funnel bloqueado.',
          });
          return;
        }
        if (!isAllowedGeneralPeer(req.socket.remoteAddress, lanMode)) {
          sendJson(res, 403, {
            ok: false,
            error: 'Recurso disponível somente na própria máquina.',
          });
          return;
        }
        const directUnproxiedLoopback =
          isLoopbackAddress(req.socket.remoteAddress) &&
          isLoopbackHttpHost(req.headers.host) &&
          !hasProxyForwardingHeaders(req);
        const requiresIdentityOrToken =
          !lanMode ||
          hasProxyForwardingHeaders(req) ||
          isTailscaleHost(req.headers.host) ||
          Boolean(req.headers['tailscale-user-login']) ||
          (tailscaleAllowedUsers.length > 0 && !directUnproxiedLoopback);
        if (
          requiresIdentityOrToken &&
          !directUnproxiedLoopback &&
          !isTrustedTailscaleUserRequest(req, tsPolicy)
        ) {
          if (!syncTokenMatches(syncTokenFromRequest(req), syncToken)) {
            sendJson(res, 403, {
              ok: false,
              error: 'IA pelo Tailscale exige o token de sync (⚙ Ajustes → Sincronização).',
            });
            return;
          }
        }
      }

      if (url === '/api/health') {
        if (req.headers['tailscale-funnel-request']) {
          sendJson(res, 403, {
            ok: false,
            error: 'Acesso público via Tailscale Funnel bloqueado.',
          });
          return;
        }
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          sendJson(res, 405, { ok: false, error: 'Method not allowed' });
          return;
        }
        const storeKind = syncStore ? syncStore.kind || 'disk' : 'none';
        if (syncStore && typeof syncStore.pingReady === 'function') {
          let healthy = false;
          try {
            healthy = await Promise.race([
              Promise.resolve(syncStore.pingReady()),
              new Promise((resolve) => setTimeout(() => resolve(false), 2000).unref?.()),
            ]);
          } catch {
            healthy = false;
          }
          if (!healthy) {
            const errBody = {
              ok: false,
              app: APP_NAME,
              version: APP_VERSION,
              code: 'DATABASE_UNAVAILABLE',
              error: 'Armazenamento de sincronização indisponível.',
            };
            const errHeaders = {
              'x-asbuildo-store': storeKind,
              'x-asbuildo-store-healthy': 'false',
            };
            if (req.method === 'HEAD') {
              const buf = Buffer.from(JSON.stringify(errBody), 'utf8');
              res.writeHead(503, {
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': 'no-store',
                'Content-Length': buf.length,
                ...errHeaders,
              });
              res.end();
              return;
            }
            sendJson(res, 503, errBody, errHeaders);
            return;
          }
        }
        const directLoopbackSessionEligible =
          lanMode &&
          isLoopbackAddress(req.socket?.remoteAddress) &&
          isLoopbackHttpHost(req.headers.host) &&
          !hasProxyForwardingHeaders(req);
        const syncAuthRequired =
          syncEnabled &&
          !directLoopbackSessionEligible &&
          !isTrustedTailscaleUserRequest(req, tsPolicy);
        const payload = buildHealthPayload(APP_VERSION, { syncAuthRequired });
        /** @type {Record<string, string>} */
        const healthHeaders = {
          'x-asbuildo-store': storeKind,
          'x-asbuildo-store-healthy': 'true',
        };
        if (diskFallbackActive) {
          healthHeaders['x-asbuildo-disk-fallback'] = 'true';
        }
        if (req.method === 'HEAD') {
          const buf = Buffer.from(JSON.stringify(payload), 'utf8');
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            'Content-Length': buf.length,
            ...healthHeaders,
          });
          res.end();
          return;
        }
        sendJson(res, 200, payload, healthHeaders);
        return;
      }

      if (url === '/api/session') {
        if (req.method !== 'GET') {
          sendJson(res, 405, { ok: false, error: 'Method not allowed' });
          return;
        }
        sendJson(res, 200, { ok: true }, { 'Set-Cookie': cookieFor(req) });
        return;
      }

      if (url.startsWith('/api/sync')) {
        await handleSyncApi(req, res, {
          syncStore,
          syncToken,
          syncEnabled,
          lanMode,
          syncLanMode,
          sessionToken,
          tailscaleHost,
          tailscaleAllowedUsers,
          checkSyncUnauthRateLimit: (r) => {
            const addr = String(r.socket?.remoteAddress || 'local');
            let key = `sync_unauth:${addr}`;
            if (isLoopbackAddress(addr)) {
              const xff = String(r.headers?.['x-forwarded-for'] || '')
                .split(',')[0]
                .trim();
              const tsLogin = String(r.headers?.['tailscale-user-login'] || '').trim();
              if (xff && xff.length <= 64) key = `sync_unauth:${addr}:xff:${xff}`;
              else if (tsLogin && tsLogin.length <= 120) key = `sync_unauth:${addr}:ts:${tsLogin}`;
            }
            return consumeFromMap(syncUnauthBuckets, key, rateLimit);
          },
          diskFallbackActive,
          withMediaUploadGate,
          withMediaDownloadGate,
          measurementPhotoJobs,
        });
        return;
      }

      if (url.startsWith('/api/')) {
        if (url.startsWith('/api/ai') && !sessionCookieOk(req, sessionToken)) {
          sendJson(res, 401, {
            ok: false,
            error: 'Sessão local ausente ou expirada. Reabra o Asbuildo.',
          });
          return;
        }

        if (url.startsWith('/api/ai')) {
          const isJobPoll =
            req.method === 'GET' && url.startsWith('/api/ai/measurement-photo-jobs/');
          const bucketKey = `${String(req.socket.remoteAddress || 'local')}:${isJobPoll ? 'poll' : 'main'}`;
          const limit = isJobPoll ? Math.max(rateLimit, 240) : rateLimit;
          const retrySeconds = consumeRateBucket(bucketKey, limit);
          if (retrySeconds > 0) {
            sendJson(
              res,
              429,
              { ok: false, error: 'Muitas requisições locais. Aguarde e tente novamente.' },
              { 'Retry-After': String(retrySeconds) }
            );
            return;
          }
        }

        const isAiPost =
          url.startsWith('/api/ai') &&
          req.method === 'POST' &&
          url !== '/api/ai/measurement-photo-jobs';
        if (isAiPost && activeAiRequests >= maxConcurrent) {
          sendJson(
            res,
            429,
            { ok: false, error: 'Limite de análises simultâneas atingido.' },
            { 'Retry-After': '1' }
          );
          return;
        }
        if (isAiPost) activeAiRequests += 1;
        try {
          await handleApi(req, res, { ...opts, measurementPhotoJobs, withMediaUploadGate });
        } finally {
          if (isAiPost) activeAiRequests = Math.max(0, activeAiRequests - 1);
        }
        return;
      }

      const hasFunnel = Boolean(req.headers['tailscale-funnel-request']);
      if (hasFunnel) {
        sendJson(res, 403, {
          ok: false,
          error: 'Acesso público via Tailscale Funnel bloqueado.',
        });
        return;
      }
      const hasTsLogin = Boolean(req.headers['tailscale-user-login']);
      const tsTrusted = isTrustedTailscaleUserRequest(req, tsPolicy);
      const pinnedTsPolicy =
        tailscaleAllowedUsers.length > 0 &&
        (isTailscaleHost(req.headers.host) || hasProxyForwardingHeaders(req));
      const shouldIssueCookie =
        (url === '/' || url === '/index.html') &&
        !hasFunnel &&
        (!hasTsLogin || tsTrusted) &&
        (!pinnedTsPolicy || tsTrusted);
      await serveStatic(req, res, {
        sessionCookie: shouldIssueCookie ? cookieFor(req) : null,
      });
    } catch (error) {
      // A failed request must not escape the asynchronous HTTP callback.
      // Send no store details, stack or credentials to the client.
      if (res.destroyed || res.writableEnded) return;
      if (res.headersSent) {
        res.destroy();
        return;
      }
      const malformed = error instanceof URIError;
      sendJson(res, malformed ? 400 : 503, {
        ok: false,
        error: malformed
          ? 'Identificador inválido na requisição.'
          : 'Serviço temporariamente indisponível. Tente novamente.',
      });
    }
  });
}

/**
 * Inicia o servidor local. Por padrão, só aceita conexões da própria
 * máquina. Com ASBUILDO_ALLOW_LAN=1 (ou opts.lanMode), aceita também
 * dispositivos na mesma rede local — para estáticos/health e, com este modo
 * ligado, também /api/ai/* e /api/session. Com ASBUILDO_SYNC_TOKEN (≥ 16),
 * liga D-S5 (push/pull em .asbuildo-data/) e também abre a LAN para
 * estáticos + /api/sync/* — sem abrir o proxy IA, salvo ALLOW_LAN.
 * @param {{ port?: number, host?: string, lanMode?: boolean, syncToken?: string, syncDir?: string, allowDiskFallback?: boolean, mongoUri?: string }} [opts]
 */
export function startAsbuildoServer(opts = {}) {
  // Carrega o .env ANTES de calcular port/lanMode/host: são lidos de
  // process.env, e ASBUILDO_ALLOW_LAN/PORT/HOST podem vir só do .env (não
  // de uma env var real do shell) — calcular antes de loadEnvFiles() os
  // deixaria sempre com o valor "de import" (achado real: com
  // ASBUILDO_ALLOW_LAN=1 só no .env, o modo LAN nunca ligava de verdade).
  const envFilesLoaded = loadEnvFiles();
  const port = Number(opts.port ?? process.env.PORT ?? PORT);
  const lanMode = opts.lanMode ?? computeLanMode();
  const syncToken = normalizeSyncToken(opts.syncToken ?? process.env.ASBUILDO_SYNC_TOKEN);
  const syncLanMode = lanMode || Boolean(syncToken);
  const allowDiskFallback = computeAllowDiskFallback(opts.allowDiskFallback);
  const host =
    String(opts.host || process.env.HOST || (syncLanMode ? '0.0.0.0' : '127.0.0.1')).trim() ||
    '127.0.0.1';
  if (!syncLanMode && !isLoopbackHost(host)) {
    throw new Error(
      `HOST não permitido: ${host}. O Asbuildo é local-only; use 127.0.0.1, localhost ou ::1 ` +
        '(ou ative ASBUILDO_ALLOW_LAN=1 / ASBUILDO_SYNC_TOKEN para a rede local).'
    );
  }
  const syncDir = String(opts.syncDir || process.env.ASBUILDO_SYNC_DIR || DEFAULT_SYNC_DIR).trim();

  /**
   * @param {ReturnType<typeof createSyncStore> | Awaited<ReturnType<typeof import('./mongo-store.mjs').createMongoStore>>} store
   * @param {{ diskFallbackActive?: boolean }} [listenOpts]
   */
  function listenWith(store, listenOpts = {}) {
    const diskFallbackActive = Boolean(listenOpts.diskFallbackActive);
    const server = createAsbuildoServer({
      lanMode,
      syncLanMode,
      syncToken,
      syncStore: store,
      diskFallbackActive,
    });
    server.listen(port, host, () => {
      const cfg = getXaiConfig();
      const addr = server.address();
      const boundPort = addr && typeof addr === 'object' ? addr.port : port;
      console.log(`[asbuildo] http://${isLoopbackHost(host) ? host : '127.0.0.1'}:${boundPort}`);
      if (syncLanMode) {
        const lanAddresses = listLanAddresses();
        const printed = lanAddresses.filter(
          (ip) => !/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip)
        );
        if (printed.length) {
          for (const ip of printed) {
            console.log(`[asbuildo] na rede local: http://${ip}:${boundPort}`);
          }
        } else {
          console.log('[asbuildo] LAN/sync ligado, mas nenhuma interface de rede local encontrada');
        }
      }
      if (lanMode) {
        console.log(
          '[asbuildo] modo LAN: /api/ai/* e /api/session também liberados para a rede local (uso pessoal, rede própria)'
        );
      }
      if (syncToken) {
        console.log(
          '[asbuildo] D-S5 sync LAN ligado — cole o mesmo ASBUILDO_SYNC_TOKEN no aparelho (⚙ Ajustes → Sincronização)'
        );
      }
      if (String(process.env.ASBUILDO_TAILSCALE_SERVE || '1').trim() !== '0') {
        const ts = enableTailscaleHttpsProxy(boundPort);
        if (ts.ok && ts.url) {
          console.log(`[asbuildo] HTTPS no celular (Tailscale Serve, só sua tailnet): ${ts.url}`);
          console.log(
            '[asbuildo] Web Bluetooth / PWA: abra essa URL no Chrome do telefone com o app Tailscale ligado. Não use `tailscale funnel`.'
          );
        } else if (ts.reason === 'not-installed') {
          console.log(
            `[asbuildo] HTTPS no celular: instale o Tailscale no PC. Enquanto isso: adb reverse tcp:${boundPort} tcp:${boundPort} e abra http://localhost:${boundPort} no Chrome do telefone.`
          );
        } else {
          const extra = ts.detail ? `: ${ts.detail}` : '';
          console.log(`[asbuildo] Tailscale Serve não ligou (${ts.reason}${extra})`);
        }
      }
      console.log(
        `[asbuildo] xAI configured=${cfg.configured} chat=${cfg.chatModel} image=${cfg.imageModel}`
      );
      if (cfg.configured) {
        console.log(
          `[asbuildo] fonte de chave: ${envFilesLoaded.length ? envFilesLoaded.join(' | ') : 'process.env'}`
        );
      } else {
        console.log('[asbuildo] XAI_API_KEY ausente — crie asbuildo/.env (veja .env.example)');
      }
      if (cfg.configWarning) console.warn(`[asbuildo] ${cfg.configWarning}`);
      if (store && store.kind === 'mongo') {
        console.log(
          `[asbuildo] persistência D-S5: MongoDB (db=${store.db.databaseName}) — localStorage continua cache do aparelho`
        );
      } else if (diskFallbackActive) {
        console.warn(
          '[asbuildo] CONTINGÊNCIA ATIVA (ASBUILDO_ALLOW_DISK_FALLBACK=1): gravando em .asbuildo-data/. ' +
            'Quando o MongoDB voltar, importe os JSONs de .asbuildo-data/sessions/ antes de desligar a contingência.'
        );
      } else {
        console.log(
          '[asbuildo] persistência D-S5: pasta .asbuildo-data/ (defina MONGO_URI para Atlas)'
        );
      }
    });
    return server;
  }

  if (opts.syncStore) return listenWith(opts.syncStore);
  const resolvedSyncDir = path.resolve(ROOT, syncDir);
  const mongoUri = String(opts.mongoUri ?? process.env.MONGO_URI ?? '').trim();
  if (!mongoUri) return listenWith(createSyncStore(resolvedSyncDir));

  return (async () => {
    try {
      const { createMongoStore } = await import('./mongo-store.mjs');
      const mongoStore = await createMongoStore({
        uri: mongoUri,
        dbName: process.env.MONGO_DB || 'asbuildo',
      });
      return listenWith(mongoStore);
    } catch (error) {
      const detail = formatMongoSetupError(error);
      if (!allowDiskFallback) {
        const msg =
          `[asbuildo] falha crítica ao conectar ao MongoDB configurado (${detail}). ` +
          'Abortando antes de escutar para evitar split-brain em disco local. ' +
          'Defina ASBUILDO_ALLOW_DISK_FALLBACK=1 apenas para contingência explícita.';
        console.error(msg);
        throw Object.assign(new Error(msg, { cause: error }), { code: 'MONGO_STARTUP_FAILED' });
      }
      console.warn(
        `[asbuildo] MongoDB indisponível (${detail}); fallback explícito autorizado em .asbuildo-data/`
      );
      return listenWith(createSyncStore(resolvedSyncDir), { diskFallbackActive: true });
    }
  })();
}

const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) {
  Promise.resolve(startAsbuildoServer()).catch(() => {
    process.exitCode = 1;
  });
}
