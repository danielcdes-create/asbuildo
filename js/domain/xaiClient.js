/**
 * Cliente HTTP xAI (chat + images/edits) com fetch injetável.
 * Não embute API key — usa getXaiConfig / options.
 */

import {
  getXaiConfig,
  missingKeyMessage,
  SCOPE_ANALYSIS_SCHEMA_VERSION,
  PINNED_XAI_CHAT_MODEL,
  PINNED_XAI_IMAGE_MODEL,
  PINNED_XAI_BASE_URL,
} from './aiConfig.js';
import {
  LINE_DRAWING_PROMPT,
  buildAnalysisSystemPrompt,
  buildAnalysisUserPrompt,
} from './aiPrompts.js';
import { parseAnalysisResponse } from './aiScope.js';
import { PROFILES } from './profiles.js';
import { imageValidationMessage, inspectImageDataUrl, isSafeImageDataUrl } from './mediaPolicy.js';

export { SCOPE_ANALYSIS_SCHEMA_VERSION, PINNED_XAI_CHAT_MODEL, PINNED_XAI_IMAGE_MODEL };

/**
 * @typedef {{ fetchImpl?: typeof fetch, config?: import('./aiConfig.js').XaiConfig }} ClientOpts
 */

/**
 * @param {ClientOpts} [opts]
 */
function resolveConfig(opts = {}) {
  return opts.config || getXaiConfig();
}

/**
 * @param {ClientOpts} [opts]
 */
function resolveFetch(opts = {}) {
  if (opts.fetchImpl) return opts.fetchImpl;
  if (typeof fetch === 'function') return fetch.bind(globalThis);
  throw new Error('fetch indisponível neste ambiente.');
}

/**
 * @param {unknown} value
 * @returns {string|null}
 */
export function normalizeProfileHint(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'string' && Object.prototype.hasOwnProperty.call(PROFILES, value)) {
    return value;
  }
  const error = new Error('profileHint inválido.');
  /** @type {any} */ (error).code = 'INVALID_PROFILE_HINT';
  throw error;
}

/**
 * @param {import('./aiConfig.js').XaiConfig} cfg
 */
function allowedBaseUrl(cfg) {
  const raw = String(cfg.baseUrl || '').replace(/\/$/, '');
  if (raw === PINNED_XAI_BASE_URL) return raw;
  try {
    const url = new URL(raw);
    if (
      cfg.customBaseUrl !== true ||
      url.protocol !== 'https:' ||
      !url.hostname ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      throw new Error('not allowed');
    }
    return url.toString().replace(/\/$/, '');
  } catch {
    const error = new Error('Endpoint xAI custom não permitido.');
    /** @type {any} */ (error).code = 'XAI_BASE_URL_NOT_ALLOWED';
    throw error;
  }
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function requireSafeImage(value) {
  const inspected = inspectImageDataUrl(value);
  if (!inspected.ok) {
    const error = new Error(imageValidationMessage(inspected));
    /** @type {any} */ (error).code = 'INVALID_IMAGE';
    throw error;
  }
  return inspected.dataUrl;
}

/**
 * @param {unknown} values
 * @returns {string[]}
 */
function requireSafeImages(values) {
  if (!Array.isArray(values) || values.length === 0) {
    const error = new Error('Nenhuma imagem para análise.');
    /** @type {any} */ (error).code = 'INVALID_IMAGE';
    throw error;
  }
  return values.map((value) => requireSafeImage(value));
}

/**
 * @param {string} path
 * @param {object} body
 * @param {ClientOpts} [opts]
 */
export async function xaiPostJson(path, body, opts = {}) {
  const cfg = resolveConfig(opts);
  if (!cfg.configured || !cfg.apiKey) {
    const err = new Error(missingKeyMessage());
    /** @type {any} */ (err).code = 'XAI_NOT_CONFIGURED';
    throw err;
  }
  const f = resolveFetch(opts);
  const baseUrl = allowedBaseUrl(cfg);
  const url = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  const res = await f(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const msg = data?.error?.message || data?.message || `xAI HTTP ${res.status}`;
    const err = new Error(msg);
    /** @type {any} */ (err).status = res.status;
    /** @type {any} */ (err).body = data;
    throw err;
  }
  return data;
}

/**
 * Extrai somente data URL segura de images/edits|generations.
 * @param {unknown} data
 * @returns {{ dataUrl?: string, raw: unknown }}
 */
export function parseImageEditResponse(data) {
  const d = data && typeof data === 'object' ? /** @type {any} */ (data) : {};
  const item = Array.isArray(d.data) ? d.data[0] : d.data || d;
  if (!item || typeof item !== 'object') {
    return { raw: data };
  }
  if (typeof item.b64_json === 'string') {
    const mime = item.mime_type || 'image/jpeg';
    const dataUrl = `data:${mime};base64,${item.b64_json}`;
    if (isSafeImageDataUrl(dataUrl)) return { dataUrl, raw: data };
  }
  if (isSafeImageDataUrl(item.data_url)) {
    return { dataUrl: item.data_url, raw: data };
  }
  return { raw: data };
}

/**
 * Imagine: foto → croqui as-built B&W (images/edits).
 * @param {string} imageDataUrl
 * @param {ClientOpts & { prompt?: string }} [opts]
 */
export async function clarifyPhotoToLineDrawing(imageDataUrl, opts = {}) {
  const cfg = resolveConfig(opts);
  const safeImageDataUrl = requireSafeImage(imageDataUrl);
  const prompt = opts.prompt || LINE_DRAWING_PROMPT;
  const body = {
    model: cfg.imageModel,
    prompt,
    image: {
      url: safeImageDataUrl,
    },
    // some APIs accept image as string data URI
    n: 1,
    response_format: 'b64_json',
  };
  // Also send OpenAI-style field for compatibility
  const bodyAlt = {
    model: cfg.imageModel,
    prompt,
    image: safeImageDataUrl,
    n: 1,
    response_format: 'b64_json',
  };

  let data;
  try {
    data = await xaiPostJson('/images/edits', body, opts);
  } catch (e1) {
    try {
      data = await xaiPostJson('/images/edits', bodyAlt, opts);
    } catch (e2) {
      // last resort: generations with image field if edits not available
      try {
        data = await xaiPostJson(
          '/images/generations',
          {
            model: cfg.imageModel,
            prompt: `${prompt}\n\n(Use the provided reference photo geometry strictly.)`,
            image: safeImageDataUrl,
            n: 1,
            response_format: 'b64_json',
          },
          opts
        );
      } catch (e3) {
        // Antes sempre relançava e1 (erro da 1ª tentativa), escondendo a
        // causa real quando as 3 falhavam por motivos diferentes (achado
        // baixo da auditoria 2026-07-25). A última tentativa é a mais
        // relevante para diagnóstico — se ela não for um Error de verdade,
        // cai para e2 e depois e1.
        throw e3 instanceof Error
          ? e3
          : e2 instanceof Error
            ? e2
            : e1 instanceof Error
              ? e1
              : new Error(String(e3));
      }
    }
  }
  const parsed = parseImageEditResponse(data);
  if (!parsed.dataUrl) {
    throw new Error(
      'Imagine não devolveu imagem base64 segura. Verifique o modelo XAI_IMAGE_MODEL.'
    );
  }
  return {
    dataUrl: parsed.dataUrl,
    url: null,
    model: cfg.imageModel,
    promptUsed: prompt.slice(0, 120) + '…',
  };
}

/**
 * Análise de visão → ScopeAnalysis.
 * @param {string[]} imageDataUrls
 * @param {ClientOpts & { profileHint?: string }} [opts]
 */
export async function analyzeLineDrawingsForScope(imageDataUrls, opts = {}) {
  const cfg = resolveConfig(opts);
  const urls = requireSafeImages(imageDataUrls);
  const profileHint = normalizeProfileHint(opts.profileHint);

  const content = [
    { type: 'text', text: buildAnalysisUserPrompt({ imageCount: urls.length, profileHint }) },
  ];
  for (const u of urls) {
    content.push({
      type: 'image_url',
      image_url: { url: u },
    });
  }

  // D-AI1: modelo pinado via getXaiConfig; schema version no system prompt
  const systemPrompt =
    buildAnalysisSystemPrompt() +
    `\n\n[asbuildo schemaVersion=${cfg.schemaVersion ?? SCOPE_ANALYSIS_SCHEMA_VERSION}]`;

  const data = await xaiPostJson(
    '/chat/completions',
    {
      model: cfg.chatModel,
      temperature: 0.2,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content },
      ],
    },
    opts
  );

  const text =
    data?.choices?.[0]?.message?.content || data?.choices?.[0]?.message?.reasoning_content || '';
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('Análise IA sem conteúdo de texto.');
  }
  const analysis = parseAnalysisResponse(text);
  return {
    analysis,
    rawText: text,
    model: cfg.chatModel,
    schemaVersion: cfg.schemaVersion ?? SCOPE_ANALYSIS_SCHEMA_VERSION,
  };
}

/**
 * Pipeline: clarifica cada foto + analisa + devolve analysis.
 * @param {string[]} photoDataUrls
 * @param {ClientOpts & { profileHint?: string, skipImagine?: boolean }} [opts]
 */
export async function runPhotoScopePipeline(photoDataUrls, opts = {}) {
  let inputs;
  try {
    inputs = requireSafeImages(photoDataUrls);
    normalizeProfileHint(opts.profileHint);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Imagem inválida.',
      code: error && typeof error === 'object' && 'code' in error ? error.code : 'INVALID_IMAGE',
      clarified: [],
      analysis: null,
    };
  }

  /** @type {{ sourceIndex: number, dataUrl: string|null, url: string|null }[]} */
  const clarified = [];
  if (opts.skipImagine) {
    for (let i = 0; i < inputs.length; i++) {
      clarified.push({ sourceIndex: i, dataUrl: inputs[i], url: null });
    }
  } else {
    for (let i = 0; i < inputs.length; i++) {
      try {
        const r = await clarifyPhotoToLineDrawing(inputs[i], opts);
        const dataUrl = requireSafeImage(r.dataUrl);
        clarified.push({ sourceIndex: i, dataUrl, url: null });
      } catch (e) {
        // fall back to original photo for analysis
        clarified.push({
          sourceIndex: i,
          dataUrl: inputs[i],
          url: null,
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
  }

  const visionInputs = clarified.map((c) => c.dataUrl).filter(Boolean);

  try {
    const { analysis, rawText, model } = await analyzeLineDrawingsForScope(
      /** @type {string[]} */ (visionInputs),
      opts
    );
    return {
      ok: true,
      clarified,
      analysis,
      rawText,
      model,
    };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
      clarified,
      analysis: null,
    };
  }
}
