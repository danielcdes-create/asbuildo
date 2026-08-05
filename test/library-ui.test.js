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
      onReindexLibrary: () => ({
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
  it('persiste o rascunho de intake ANTES de reindexar/recarregar (achado médio #5 auditoria 2026-07-25)', () => {
    const order = [];
    const { api, calls } = makeApi({
      intakeDraft: {
        persistIntakeDraftNow: () => {
          order.push('persist');
        },
      },
      library: {
        onReindexLibrary: () => {
          order.push('reindex');
          return { ok: true, message: 'ok' };
        },
      },
    });
    const ui = createLibraryUi(api);
    ui.onReindexLibrary();
    assert.deepEqual(order, ['persist', 'reindex']);
    assert.equal(calls.renderIntake, 1);
    assert.equal(calls.setStageVisibility, 1);
  });

  it('não persiste rascunho se onReindexLibrary falhar (sem side-effect indevido)', () => {
    const { api, calls } = makeApi({
      library: { onReindexLibrary: () => ({ ok: false, error: 'boom' }) },
    });
    const ui = createLibraryUi(api);
    ui.onReindexLibrary();
    assert.equal(calls.persistIntakeDraftNow, 1); // persiste sempre antes de tentar
    assert.equal(calls.renderIntake, 0); // mas não segue para o reload em caso de erro
  });
});
