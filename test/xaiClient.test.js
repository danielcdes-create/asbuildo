/**
 * js/domain/xaiClient.js — módulo de rede mais complexo do domain sem teste
 * dedicado (branch coverage 39%, achado médio #3 da auditoria 2026-07-25).
 * Cobre: allowlist de baseURL, xaiPostJson (sucesso/erro/HTTP fail),
 * parseImageEditResponse, clarifyPhotoToLineDrawing (fallback triplo),
 * analyzeLineDrawingsForScope, runPhotoScopePipeline.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeProfileHint,
  xaiPostJson,
  parseImageEditResponse,
  clarifyPhotoToLineDrawing,
  analyzeLineDrawingsForScope,
  runPhotoScopePipeline,
} from '../js/domain/xaiClient.js';

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PNG_DATA_URL = `data:image/png;base64,${PNG_BASE64}`;

const BASE_CONFIG = {
  apiKey: 'test-key',
  baseUrl: 'https://api.x.ai/v1',
  chatModel: 'grok-4.7',
  imageModel: 'grok-imagine-image-2.0',
  configured: true,
  schemaVersion: 1,
  customBaseUrl: false,
  configWarning: null,
};

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('normalizeProfileHint', () => {
  it('aceita id de perfil válido e null/vazio', () => {
    assert.equal(normalizeProfileHint('generic'), 'generic');
    assert.equal(normalizeProfileHint(null), null);
    assert.equal(normalizeProfileHint(''), null);
    assert.equal(normalizeProfileHint(undefined), null);
  });

  it('rejeita id de perfil inexistente com code INVALID_PROFILE_HINT', () => {
    assert.throws(
      () => normalizeProfileHint('nao_existe'),
      (e) => e instanceof Error && /** @type {any} */ (e).code === 'INVALID_PROFILE_HINT'
    );
  });
});

describe('xaiPostJson', () => {
  it('lança XAI_NOT_CONFIGURED se não há apiKey', async () => {
    await assert.rejects(
      () =>
        xaiPostJson(
          '/chat/completions',
          {},
          { config: { ...BASE_CONFIG, apiKey: null, configured: false } }
        ),
      (e) => e instanceof Error && /** @type {any} */ (e).code === 'XAI_NOT_CONFIGURED'
    );
  });

  it('sucesso: devolve o JSON parseado e usa Authorization Bearer', async () => {
    /** @type {{ url: string, init: RequestInit }[]} */
    const calls = [];
    const fetchImpl = async (url, init) => {
      calls.push({ url: String(url), init });
      return jsonResponse(200, { ok: true, echoed: true });
    };
    const data = await xaiPostJson(
      '/chat/completions',
      { a: 1 },
      { config: BASE_CONFIG, fetchImpl }
    );
    assert.deepEqual(data, { ok: true, echoed: true });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.x.ai/v1/chat/completions');
    assert.equal(calls[0].init.headers.Authorization, 'Bearer test-key');
    assert.equal(JSON.parse(String(calls[0].init.body)).a, 1);
  });

  it('HTTP não-ok: lança erro com status e body', async () => {
    const fetchImpl = async () => jsonResponse(429, { error: { message: 'rate limited' } });
    await assert.rejects(
      () => xaiPostJson('/chat/completions', {}, { config: BASE_CONFIG, fetchImpl }),
      (e) =>
        e instanceof Error && e.message === 'rate limited' && /** @type {any} */ (e).status === 429
    );
  });

  it('resposta não-JSON: cai em { raw: text } sem lançar (se status ok)', async () => {
    const fetchImpl = async () =>
      new Response('não é json', { status: 200, headers: { 'Content-Type': 'text/plain' } });
    const data = await xaiPostJson('/chat/completions', {}, { config: BASE_CONFIG, fetchImpl });
    assert.equal(data.raw, 'não é json');
  });

  it('baseURL custom só é aceita com HTTPS e sem credenciais/query/hash', async () => {
    const fetchImpl = async () => jsonResponse(200, { ok: true });
    // customBaseUrl=false mas baseUrl != pin -> cai no PINNED (allowedBaseUrl
    // só aceita custom quando customBaseUrl:true).
    const cfgHttpOk = {
      ...BASE_CONFIG,
      baseUrl: 'https://custom.example.com/v1',
      customBaseUrl: true,
    };
    const calls = [];
    const wrapped = async (url, init) => {
      calls.push(String(url));
      return fetchImpl(url, init);
    };
    await xaiPostJson('/x', {}, { config: cfgHttpOk, fetchImpl: wrapped });
    assert.equal(calls[0], 'https://custom.example.com/v1/x');

    const cfgBadProtocol = {
      ...BASE_CONFIG,
      baseUrl: 'http://custom.example.com/v1', // não-HTTPS
      customBaseUrl: true,
    };
    await assert.rejects(
      () => xaiPostJson('/x', {}, { config: cfgBadProtocol, fetchImpl }),
      (e) => e instanceof Error && /** @type {any} */ (e).code === 'XAI_BASE_URL_NOT_ALLOWED'
    );

    const cfgWithCreds = {
      ...BASE_CONFIG,
      baseUrl: 'https://user:pass@custom.example.com/v1',
      customBaseUrl: true,
    };
    await assert.rejects(
      () => xaiPostJson('/x', {}, { config: cfgWithCreds, fetchImpl }),
      (e) => e instanceof Error && /** @type {any} */ (e).code === 'XAI_BASE_URL_NOT_ALLOWED'
    );
  });
});

describe('parseImageEditResponse', () => {
  it('extrai data URL de b64_json + mime_type', () => {
    const r = parseImageEditResponse({ data: [{ b64_json: PNG_BASE64, mime_type: 'image/png' }] });
    assert.equal(r.dataUrl, PNG_DATA_URL);
  });

  it('extrai de data_url quando presente e seguro', () => {
    const r = parseImageEditResponse({ data: [{ data_url: PNG_DATA_URL }] });
    assert.equal(r.dataUrl, PNG_DATA_URL);
  });

  it('sem imagem segura: dataUrl undefined, raw preservado', () => {
    const r = parseImageEditResponse({ data: [{ foo: 'bar' }] });
    assert.equal(r.dataUrl, undefined);
    assert.ok(r.raw);
  });
});

describe('clarifyPhotoToLineDrawing — fallback triplo de endpoint', () => {
  it('1ª tentativa (images/edits) funciona direto', async () => {
    let sentBody = null;
    const fetchImpl = async (_url, init) => {
      sentBody = JSON.parse(String(init?.body || '{}'));
      return jsonResponse(200, { data: [{ b64_json: PNG_BASE64, mime_type: 'image/png' }] });
    };
    const r = await clarifyPhotoToLineDrawing(PNG_DATA_URL, { config: BASE_CONFIG, fetchImpl });
    assert.equal(r.dataUrl, PNG_DATA_URL);
    assert.equal(r.model, BASE_CONFIG.imageModel);
    assert.deepEqual(sentBody?.image, { url: PNG_DATA_URL, type: 'image_url' });
  });

  it('1ª falha, 2ª (bodyAlt) funciona', async () => {
    let n = 0;
    const fetchImpl = async () => {
      n += 1;
      if (n === 1) return jsonResponse(500, { error: { message: 'edits fail 1' } });
      return jsonResponse(200, { data: [{ b64_json: PNG_BASE64, mime_type: 'image/png' }] });
    };
    const r = await clarifyPhotoToLineDrawing(PNG_DATA_URL, { config: BASE_CONFIG, fetchImpl });
    assert.equal(r.dataUrl, PNG_DATA_URL);
    assert.equal(n, 2);
  });

  it('1ª e 2ª falham, 3ª (images/generations) funciona', async () => {
    let n = 0;
    const fetchImpl = async () => {
      n += 1;
      if (n <= 2) return jsonResponse(500, { error: { message: `fail ${n}` } });
      return jsonResponse(200, { data: [{ b64_json: PNG_BASE64, mime_type: 'image/png' }] });
    };
    const r = await clarifyPhotoToLineDrawing(PNG_DATA_URL, { config: BASE_CONFIG, fetchImpl });
    assert.equal(r.dataUrl, PNG_DATA_URL);
    assert.equal(n, 3);
  });

  it('as 3 tentativas falham com a mesma mensagem: relança essa mensagem', async () => {
    const fetchImpl = async () => jsonResponse(500, { error: { message: 'sempre falha' } });
    await assert.rejects(
      () => clarifyPhotoToLineDrawing(PNG_DATA_URL, { config: BASE_CONFIG, fetchImpl }),
      (e) => e instanceof Error && e.message === 'sempre falha'
    );
  });

  it('as 3 tentativas falham por motivos diferentes: relança o erro da ÚLTIMA (não mais o da 1ª — achado baixo auditoria 2026-07-25)', async () => {
    let n = 0;
    const fetchImpl = async () => {
      n += 1;
      return jsonResponse(500, { error: { message: `falha tentativa ${n}` } });
    };
    await assert.rejects(
      () => clarifyPhotoToLineDrawing(PNG_DATA_URL, { config: BASE_CONFIG, fetchImpl }),
      (e) => e instanceof Error && e.message === 'falha tentativa 3'
    );
  });

  it('resposta sem imagem base64 segura lança erro claro', async () => {
    const fetchImpl = async () => jsonResponse(200, { data: [{ foo: 'sem imagem' }] });
    await assert.rejects(
      () => clarifyPhotoToLineDrawing(PNG_DATA_URL, { config: BASE_CONFIG, fetchImpl }),
      /Imagine não devolveu imagem/
    );
  });
});

describe('analyzeLineDrawingsForScope', () => {
  it('sucesso: usa /responses com reasoning.effort="low" e extrai output_text', async () => {
    let calledUrl = '';
    let sentBody = null;
    const fetchImpl = async (url, init) => {
      calledUrl = String(url);
      sentBody = JSON.parse(String(init?.body || '{}'));
      return jsonResponse(200, {
        status: 'completed',
        output: [
          {
            type: 'message',
            content: [
              {
                type: 'output_text',
                text: '{"summary":"Cozinha ampla","confidence":0.7,"elements":{"door":{"present":true,"count":1,"notes":""}},"omitModules":[],"suggestedProfileId":null}',
              },
            ],
          },
        ],
      });
    };
    const r = await analyzeLineDrawingsForScope([PNG_DATA_URL], { config: BASE_CONFIG, fetchImpl });
    assert.equal(calledUrl, 'https://api.x.ai/v1/responses');
    assert.deepEqual(sentBody?.reasoning, { effort: 'low' });
    assert.equal(sentBody?.store, false);
    assert.equal(sentBody?.text?.format?.type, 'json_schema');
    assert.equal(r.analysis.summary, 'Cozinha ampla');
    assert.equal(r.analysis.elements.door.present, true);
    assert.equal(r.model, BASE_CONFIG.chatModel);
  });

  it('resposta sem conteúdo de texto lança erro', async () => {
    const fetchImpl = async () => jsonResponse(200, { choices: [{ message: {} }] });
    await assert.rejects(
      () => analyzeLineDrawingsForScope([PNG_DATA_URL], { config: BASE_CONFIG, fetchImpl }),
      /sem conteúdo de texto/
    );
  });

  it('profileHint inválido lança INVALID_PROFILE_HINT antes de qualquer fetch', async () => {
    let called = false;
    const fetchImpl = async () => {
      called = true;
      return jsonResponse(200, {});
    };
    await assert.rejects(
      () =>
        analyzeLineDrawingsForScope([PNG_DATA_URL], {
          config: BASE_CONFIG,
          fetchImpl,
          profileHint: 'invalido_xyz',
        }),
      (e) => e instanceof Error && /** @type {any} */ (e).code === 'INVALID_PROFILE_HINT'
    );
    assert.equal(called, false);
  });
});

describe('runPhotoScopePipeline', () => {
  it('imagem inválida: retorna ok:false sem lançar', async () => {
    const r = await runPhotoScopePipeline(['not-a-data-url'], { config: BASE_CONFIG });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'INVALID_IMAGE');
    assert.deepEqual(r.clarified, []);
  });

  it('skipImagine=true: pula clarify e usa a foto original direto na análise', async () => {
    let clarifyCalls = 0;
    const fetchImpl = async (url) => {
      if (String(url).includes('/images/')) {
        clarifyCalls += 1;
        return jsonResponse(200, { data: [{ b64_json: PNG_BASE64, mime_type: 'image/png' }] });
      }
      return jsonResponse(200, {
        choices: [
          {
            message: {
              content:
                '{"summary":"ok","confidence":0.5,"elements":{},"omitModules":[],"suggestedProfileId":null}',
            },
          },
        ],
      });
    };
    const r = await runPhotoScopePipeline([PNG_DATA_URL], {
      config: BASE_CONFIG,
      fetchImpl,
      skipImagine: true,
    });
    assert.equal(r.ok, true);
    assert.equal(clarifyCalls, 0);
    assert.equal(r.clarified[0].dataUrl, PNG_DATA_URL);
  });

  it('pipeline completo (clarify + analyze) com 2 fotos', async () => {
    let imageCalls = 0;
    const fetchImpl = async (url) => {
      if (String(url).includes('/images/')) {
        imageCalls += 1;
        return jsonResponse(200, { data: [{ b64_json: PNG_BASE64, mime_type: 'image/png' }] });
      }
      return jsonResponse(200, {
        choices: [
          {
            message: {
              content:
                '{"summary":"duas fotos","confidence":0.9,"elements":{},"omitModules":[],"suggestedProfileId":null}',
            },
          },
        ],
      });
    };
    const r = await runPhotoScopePipeline([PNG_DATA_URL, PNG_DATA_URL], {
      config: BASE_CONFIG,
      fetchImpl,
    });
    assert.equal(r.ok, true);
    assert.equal(imageCalls, 2);
    assert.equal(r.clarified.length, 2);
    assert.equal(r.analysis.summary, 'duas fotos');
  });

  it('clarify falha mas pipeline segue com a foto original (fallback)', async () => {
    const fetchImpl = async (url) => {
      if (String(url).includes('/images/'))
        return jsonResponse(500, { error: { message: 'boom' } });
      return jsonResponse(200, {
        choices: [
          {
            message: {
              content:
                '{"summary":"fallback","confidence":0.4,"elements":{},"omitModules":[],"suggestedProfileId":null}',
            },
          },
        ],
      });
    };
    const r = await runPhotoScopePipeline([PNG_DATA_URL], { config: BASE_CONFIG, fetchImpl });
    assert.equal(r.ok, true);
    assert.equal(r.clarified[0].dataUrl, PNG_DATA_URL);
    assert.ok(r.clarified[0].error);
  });

  it('analyze falha: retorna ok:false preservando o que já foi clarificado', async () => {
    const fetchImpl = async (url) => {
      if (String(url).includes('/images/'))
        return jsonResponse(200, { data: [{ b64_json: PNG_BASE64, mime_type: 'image/png' }] });
      return jsonResponse(502, { error: { message: 'chat indisponível' } });
    };
    const r = await runPhotoScopePipeline([PNG_DATA_URL], { config: BASE_CONFIG, fetchImpl });
    assert.equal(r.ok, false);
    assert.match(r.error, /chat indisponível/);
    assert.equal(r.clarified.length, 1);
  });

  it('privacyAiController não grava foto original de fallback (c.error) em clarifiedPhotos', async () => {
    const { createAppStore } = await import('../js/app/store.js');
    const { createSession, addWidePhoto } = await import('../js/domain/session.js');
    const { createPrivacyAiController } =
      await import('../js/app/controllers/privacyAiController.js');
    let session = createSession();
    const added = addWidePhoto(session, { dataUrl: PNG_DATA_URL, fileName: 'orig.png' });
    assert.equal(added.ok, true);
    session = added.session;
    const store = createAppStore({ session });
    const mem = new Map();
    const ls = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, String(v)),
      removeItem: (k) => mem.delete(k),
    };
    const ctl = createPrivacyAiController(store, {
      localStorage: /** @type {any} */ (ls),
      confirm: async () => true,
      persist: () => ({ ok: true }),
      network: /** @type {any} */ ({
        fetchAiPipeline: async () =>
          jsonResponse(502, {
            ok: false,
            error: 'credits exhausted',
            clarified: [{ sourceIndex: 0, dataUrl: PNG_DATA_URL, url: null, error: 'HTTP 403' }],
            analysis: null,
          }),
      }),
    });
    const res = await ctl.onAiPipeline();
    assert.equal(res.ok, false);
    assert.equal(store.getState().session.clarifiedPhotos.length, 0);
  });
});
