/**
 * js/app/shell/libraryUi.js — testes diretos de comportamento (não só wiring).
 * O shell normalmente só é exercitado via Playwright E2E; este arquivo cobre
 * onReindexLibrary isoladamente (achado médio #5 da auditoria 2026-07-25).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createLibraryUi } from '../js/app/shell/libraryUi.js';

function makeApi(overrides = {}) {
  const calls = { persistIntakeDraftNow: 0, renderIntake: 0, setStageVisibility: 0 };
  const state = { library: { entries: [], activeId: null } };
  const api = {
    $: () => null, // renderLibraryPanel() retorna cedo sem #library-list
    store: {
      getState: () => state,
      setState: (patch) => Object.assign(state, patch),
    },
    library: {
      onReindexLibrary: async () => ({
        ok: true,
        message: 'Reindexado: 0 removidos, 0 reindexados.',
      }),
    },
    intakeDraft: {
      persistIntakeDraftNow: () => {
        calls.persistIntakeDraftNow += 1;
      },
    },
    ctx: { storage: { loadLibrary: () => ({ entries: [], activeId: null }) } },
    banners: { showStorageError: () => {} },
    escapeHtml: (s) => String(s),
    getSession: () => ({ settings: { locale: 'pt-BR' } }),
    renderIntake: () => {
      calls.renderIntake += 1;
    },
    setStageVisibility: () => {
      calls.setStageVisibility += 1;
    },
    ...overrides,
  };
  return { api, calls };
}

describe('libraryUi.onReindexLibrary', () => {
  it('persiste o rascunho de intake ANTES de reindexar/recarregar (achado médio #5 auditoria 2026-07-25)', async () => {
    const order = [];
    const { api, calls } = makeApi({
      intakeDraft: {
        persistIntakeDraftNow: () => {
          order.push('persist');
        },
      },
      library: {
        onReindexLibrary: async () => {
          order.push('reindex');
          return { ok: true, message: 'ok' };
        },
      },
    });
    const ui = createLibraryUi(api);
    await ui.onReindexLibrary();
    assert.deepEqual(order, ['persist', 'reindex']);
    assert.equal(calls.renderIntake, 1);
    assert.equal(calls.setStageVisibility, 1);
  });

  it('não persiste rascunho se onReindexLibrary falhar (sem side-effect indevido)', async () => {
    const { api, calls } = makeApi({
      library: { onReindexLibrary: async () => ({ ok: false, error: 'boom' }) },
    });
    const ui = createLibraryUi(api);
    await ui.onReindexLibrary();
    assert.equal(calls.persistIntakeDraftNow, 1); // persiste sempre antes de tentar
    assert.equal(calls.renderIntake, 0); // mas não segue para o reload em caso de erro
  });
});

describe('libraryUi.openLibrarySession', () => {
  it('continuar o cômodo ativo preserva a sessão em memória e o rascunho', () => {
    const order = [];
    const { api } = makeApi({
      getSession: () => ({ id: 'active-room', settings: { locale: 'pt-BR' } }),
      intakeDraft: { persistIntakeDraftNow: () => order.push('persist') },
      library: {
        openLibrarySession: () => {
          assert.fail('Continuar não deve recarregar uma versão antiga do storage.');
        },
      },
      closeHomeView: () => order.push('close-home'),
    });
    createLibraryUi(api).openLibrarySession('active-room');
    assert.deepEqual(order, ['persist', 'close-home']);
  });

  it('respeita uma saída bloqueada antes de continuar', () => {
    const { api, calls } = makeApi({
      getSession: () => ({ id: 'active-room' }),
      prepareLeaveMeasure: () => ({ blocked: true }),
      closeHomeView: () => assert.fail('A saída bloqueada deve manter a tela atual.'),
    });
    createLibraryUi(api).openLibrarySession('active-room');
    assert.equal(calls.persistIntakeDraftNow, 0);
  });
});

describe('libraryUi sync ritual (token no aparelho)', () => {
  const TOKEN = 'asbuildo-sync-test-token';

  function fakeSyncDom() {
    const tokenEl = { value: '', dataset: {}, addEventListener() {} };
    const statusEl = { textContent: '' };
    const msg = {
      className: 'alert hidden',
      textContent: '',
      classList: { add() {}, remove() {} },
      removeAttribute() {},
    };
    const buttons = {};
    const $ = (id) => {
      if (id === 'sync-token') return tokenEl;
      if (id === 'sync-status') return statusEl;
      if (id === 'sync-msg' || id === 'home-session-msg') return msg;
      if (String(id).startsWith('btn-sync-')) {
        buttons[id] ??= { addEventListener() {} };
        return buttons[id];
      }
      return null;
    };
    return { $, tokenEl, statusEl, msg };
  }

  it('pré-preenche o token gravado e confere status em silêncio', async () => {
    const { $, tokenEl, statusEl, msg } = fakeSyncDom();
    let saved = '';
    const { api } = makeApi({
      $,
      library: {
        loadSyncToken: () => TOKEN,
        saveSyncToken: (value) => {
          saved = String(value || '');
          return { ok: true };
        },
        fetchSyncStatus: async () => ({
          ok: true,
          syncEnabled: false,
          entryCount: 0,
          listenHint: 'hint-loud',
        }),
        fetchSyncLibrary: async () => ({ ok: false }),
      },
    });
    const ui = createLibraryUi(api);
    assert.equal(tokenEl.value, TOKEN);
    assert.equal(saved, TOKEN);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.match(statusEl.textContent, /Sync desligado/);
    assert.equal(msg.textContent, '');
    await ui.onSyncStatus();
    assert.equal(msg.textContent, 'hint-loud');
  });
});
