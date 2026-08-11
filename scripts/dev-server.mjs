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
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDotEnv, getXaiConfig, defaultXaiEnvFileCandidates } from '../js/domain/aiConfig.js';
import {
  clarifyPhotoToLineDrawing,
  analyzeLineDrawingsForScope,
  runPhotoScopePipeline,
  normalizeProfileHint,
} from '../js/domain/xaiClient.js';
import { mergeAnalysisIntoScope } from '../js/domain/aiScope.js';
import { MAX_WIDE_PHOTOS } from '../js/domain/session.js';
import { imageValidationMessage, inspectImageDataUrl } from '../js/domain/mediaPolicy.js';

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

/** @returns {{ ok: true, app: string, version: string, signature: string }} */
export function buildHealthPayload(version = APP_VERSION) {
  return {
    ok: true,
    app: APP_NAME,
    version,
    signature: computeHealthSignature(APP_NAME, version),
  };
}
const PORT = Number(process.env.PORT || 5173);
/**
 * Modo LAN (opt-in, achado de auditoria mobile 2026-07-26): permite que
 * outro dispositivo na MESMA rede local (ex.: celular de campo) carregue o
 * app estático — sem token, sem sync, porque nenhum dado de sessão passa
 * pelo servidor (a sessão vive só no localStorage do navegador que abriu).
 * Bem mais estreito que o D-S5 planejado (docs/D-S5-SYNC-LAN.md): não expõe
 * rotas de sync, não guarda nada em disco. `/api/ai/*` e `/api/session`
 * também ficam liberados pra LAN com este modo ligado (decisão explícita do
 * usuário 2026-08-01, uso pessoal/rede própria — ver docs/D-S5-SYNC-LAN.md);
 * a chave xAI em si nunca sai do servidor nem chega ao browser.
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
export const AI_BODY_TIMEOUT_MS = 15_000;
export const AI_UPSTREAM_TIMEOUT_MS = 120_000;
export const AI_MAX_CONCURRENT = 2;
export const AI_RATE_LIMIT = 30;
export const AI_RATE_WINDOW_MS = 60_000;
const SESSION_COOKIE = 'asbuildo_ai_session';
export const SECURITY_HEADERS = Object.freeze({
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  // microphone=(self): a leitura por voz (Web Speech API) é bloqueada pelo
  // Chrome com erro `not-allowed` quando a permissions policy nega o
  // microfone — mesmo já tendo permissão concedida no site. Igual à câmera,
  // que as fotos usam: liberado só para a própria origem.
  'Permissions-Policy': 'camera=(self), geolocation=(), microphone=(self), payment=(), usb=()',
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

/**
 * IPs IPv4 não-loopback das interfaces de rede da máquina — só para exibir
 * no console qual URL digitar no celular quando o modo LAN está ligado.
 * @returns {string[]}
 */
export function listLanAddresses() {
  const nets = os.networkInterfaces();
  /** @type {string[]} */
  const out = [];
  for (const entries of Object.values(nets)) {
    for (const entry of entries || []) {
      if (entry.family === 'IPv4' && !entry.internal) out.push(entry.address);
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
    return inspected.dataUrl;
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

function serveStatic(req, res, opts = {}) {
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
  try {
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      send(res, 404, 'Not found');
      return;
    }
    realPath = fs.realpathSync(filePath);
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
  const data = fs.readFileSync(realPath);
  const responseHeaders = opts.sessionCookie ? { 'Set-Cookie': opts.sessionCookie } : {};
  if (req.method === 'HEAD') {
    res.writeHead(200, {
      'Content-Length': data.length,
      'Content-Type': MIME[ext] || 'application/octet-stream',
      ...responseHeaders,
    });
    res.end();
    return;
  }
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
  const url = (req.url || '').split('?')[0];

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
    body = await readJsonBody(req, {
      maxBytes: opts.bodyMaxBytes,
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
 * Exceção: navegação de documento no topo (`Sec-Fetch-Mode: navigate` +
 * `Sec-Fetch-Dest: document`) nunca é rejeitada por `cross-site`, mesmo que
 * o header diga isso — é exatamente como o Chrome no Android marca a
 * abertura de um PWA instalado (ícone na tela inicial): o clique vem do
 * WebAPK/launcher, não de uma página web, e o Chrome computa isso como
 * "cross-site" apesar de ser o próprio usuário abrindo o próprio app.
 * Bloquear essa navegação inicial não protege nada — o HTML servido é
 * público por natureza — e todo fetch feito DEPOIS, pela própria página já
 * carregada (`/api/session`, `/api/ai/*`), continua same-origin de verdade
 * e passa pela checagem de igualdade abaixo normalmente. Uma navegação de
 * documento cross-site maliciosa (ex.: form auto-submit de outro site) para
 * `/api/ai/*`/`/api/session` continua barrada de qualquer forma pelo cookie
 * de sessão `SameSite=Strict` (ver sessionCookieValue), que o browser nunca
 * anexa numa navegação disparada por outra origem.
 * @param {import('http').IncomingMessage} req
 */
function isSameOriginRequest(req) {
  const origin = String(req.headers.origin || '');
  const site = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  const mode = String(req.headers['sec-fetch-mode'] || '').toLowerCase();
  const dest = String(req.headers['sec-fetch-dest'] || '').toLowerCase();
  const isTopLevelNavigation = mode === 'navigate' && dest === 'document';
  if (site === 'cross-site' && !isTopLevelNavigation) {
    return false;
  }
  if (!origin) return true;
  const expected = `http://${String(req.headers.host || '')}`;
  return origin === expected;
}

/**
 * @param {string} token
 */
function sessionCookieValue(token) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800`;
}

/**
 * @param {import('http').IncomingMessage} req
 * @param {string} expected
 */
function sessionCookieOk(req, expected) {
  const cookies = String(req.headers.cookie || '')
    .split(';')
    .map((part) => part.trim());
  const raw = cookies.find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  const got = raw ? raw.slice(SESSION_COOKIE.length + 1) : '';
  if (!got || got.length !== expected.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected));
  } catch {
    return false;
  }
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
 * }} [opts]
 */
export function createAsbuildoServer(opts = {}) {
  const sessionToken =
    String(opts.sessionToken || '').trim() || crypto.randomBytes(32).toString('base64url');
  const cookie = sessionCookieValue(sessionToken);
  const rateLimit = Math.max(1, Number(opts.rateLimit) || AI_RATE_LIMIT);
  const rateWindowMs = Math.max(1, Number(opts.rateWindowMs) || AI_RATE_WINDOW_MS);
  const maxConcurrent = Math.max(1, Number(opts.maxConcurrent) || AI_MAX_CONCURRENT);
  const now = typeof opts.now === 'function' ? opts.now : Date.now;
  const lanMode = opts.lanMode ?? computeLanMode();
  const buckets = new Map();
  let activeAiRequests = 0;

  return http.createServer(async (req, res) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      res.setHeader(name, value);
    }
    // Portão geral: loopback sempre, peer de LAN só com o modo ligado.
    if (!isAllowedGeneralPeer(req.socket.remoteAddress, lanMode)) {
      sendJson(res, 403, { ok: false, error: 'Asbuildo aceita somente conexões locais.' });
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

    // /api/session e /api/ai/*: liberados para peers de LAN quando o modo
    // LAN está ligado (decisão do usuário — rede própria/confiável, uso
    // pessoal). Fora do modo LAN, o portão geral acima já restringe a
    // loopback. Ver docs/D-S5-SYNC-LAN.md.
    if (
      (url === '/api/session' || url.startsWith('/api/ai')) &&
      !isAllowedGeneralPeer(req.socket.remoteAddress, lanMode)
    ) {
      sendJson(res, 403, {
        ok: false,
        error: 'Recurso disponível somente na própria máquina.',
      });
      return;
    }

    if (url === '/api/health') {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        return;
      }
      const payload = buildHealthPayload();
      if (req.method === 'HEAD') {
        const buf = Buffer.from(JSON.stringify(payload), 'utf8');
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Length': buf.length,
        });
        res.end();
        return;
      }
      sendJson(res, 200, payload);
      return;
    }

    if (url === '/api/session') {
      if (req.method !== 'GET') {
        sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        return;
      }
      sendJson(res, 200, { ok: true }, { 'Set-Cookie': cookie });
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
        const key = String(req.socket.remoteAddress || 'local');
        const t = now();
        let bucket = buckets.get(key);
        if (!bucket || t - bucket.startedAt >= rateWindowMs) {
          bucket = { startedAt: t, count: 0 };
          buckets.set(key, bucket);
        }
        bucket.count += 1;
        if (bucket.count > rateLimit) {
          const retrySeconds = Math.max(
            1,
            Math.ceil((rateWindowMs - (t - bucket.startedAt)) / 1000)
          );
          sendJson(
            res,
            429,
            { ok: false, error: 'Muitas requisições locais. Aguarde e tente novamente.' },
            { 'Retry-After': String(retrySeconds) }
          );
          return;
        }
      }

      const isAiPost = url.startsWith('/api/ai') && req.method === 'POST';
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
        await handleApi(req, res, opts);
      } finally {
        if (isAiPost) activeAiRequests -= 1;
      }
      return;
    }

    const shouldIssueCookie = url === '/' || url === '/index.html';
    serveStatic(req, res, {
      sessionCookie: shouldIssueCookie ? cookie : null,
    });
  });
}

/**
 * Inicia o servidor local. Por padrão, só aceita conexões da própria
 * máquina. Com ASBUILDO_ALLOW_LAN=1 (ou opts.lanMode), aceita também
 * dispositivos na mesma rede local — para estáticos/health e, com este modo
 * ligado, também /api/ai/* e /api/session (ver createAsbuildoServer e
 * docs/D-S5-SYNC-LAN.md).
 * @param {{ port?: number, host?: string, lanMode?: boolean }} [opts]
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
  const host =
    String(opts.host || process.env.HOST || (lanMode ? '0.0.0.0' : '127.0.0.1')).trim() ||
    '127.0.0.1';
  if (!lanMode && !isLoopbackHost(host)) {
    throw new Error(
      `HOST não permitido: ${host}. O Asbuildo é local-only; use 127.0.0.1, localhost ou ::1 ` +
        '(ou ative ASBUILDO_ALLOW_LAN=1 para permitir a rede local).'
    );
  }
  const server = createAsbuildoServer({ lanMode });
  server.listen(port, host, () => {
    const cfg = getXaiConfig();
    console.log(`[asbuildo] http://${isLoopbackHost(host) ? host : '127.0.0.1'}:${port}`);
    if (lanMode) {
      const lanAddresses = listLanAddresses();
      if (lanAddresses.length) {
        for (const addr of lanAddresses) {
          console.log(`[asbuildo] modo LAN ativo — na rede local: http://${addr}:${port}`);
        }
      } else {
        console.log('[asbuildo] modo LAN ativo, mas nenhuma interface de rede local encontrada');
      }
      console.log(
        '[asbuildo] modo LAN: /api/ai/* e /api/session também liberados para a rede local (uso pessoal, rede própria)'
      );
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
  });
  return server;
}

const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) {
  startAsbuildoServer();
}
