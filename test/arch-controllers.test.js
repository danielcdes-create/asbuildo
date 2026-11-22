/**
 * Testes unitários dos controllers ARCH-01 (sem DOM).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createAppStore } from '../js/app/store.js';
import { createIntakeDraftController } from '../js/app/controllers/intakeDraftController.js';
import { createLibraryController } from '../js/app/controllers/libraryController.js';
import { createPrivacyAiController } from '../js/app/controllers/privacyAiController.js';
import { createGuideMeasuresController } from '../js/app/controllers/guideMeasuresController.js';
import { createProSequenceController } from '../js/app/controllers/proSequenceController.js';
import { createStorageAdapter } from '../js/app/adapters/storageAdapter.js';
import { createNetworkAdapter } from '../js/app/adapters/networkAdapter.js';
import {
  createFileAdapter,
  MAX_SESSION_IMPORT_BYTES,
  sessionImportTooLargeMessage,
} from '../js/app/adapters/fileAdapter.js';
import {
  createSession,
  setBasicDescription,
  setWidePhoto,
  recordTripleMeasure,
} from '../js/domain/session.js';
import { ensureScope, ensureSettings, stepsForSession } from '../js/app/sessionHelpers.js';
import { addSurveyProject } from '../js/domain/surveyProjects.js';

function mockStorage() {
  /** @type {Record<string, string>} */
  const map = {};
  return {
    getItem: (k) => (k in map ? map[k] : null),
    setItem: (k, v) => {
      map[k] = String(v);
    },
    removeItem: (k) => {
      delete map[k];
    },
    clear: () => {
      for (const k of Object.keys(map)) delete map[k];
    },
    key: (i) => Object.keys(map)[i] ?? null,
    get length() {
      return Object.keys(map).length;
    },
  };
}

describe('ARCH-01 controllers', () => {
  it('store get/set/subscribe', () => {
    const store = createAppStore();
    let seen = 0;
    store.subscribe(() => {
      seen += 1;
    });
    const s = createSession();
    store.setSession(s);
    store.setStepIndex(2);
    assert.equal(store.getState().session.id, s.id);
    assert.equal(store.getState().stepIndex, 2);
    assert.ok(seen >= 2);
  });

  it('intakeDraft debounce marca dirty e persiste', async () => {
    const store = createAppStore({ session: createSession() });
    let persistCalls = 0;
    const intake = createIntakeDraftController(store, {
      persist: () => {
        persistCalls += 1;
        return { ok: true };
      },
      $: () => null,
      setTimeout: (fn) => {
        fn();
        return 1;
      },
      clearTimeout: () => {},
    });
    intake.syncIntakeFormToSession('description');
    assert.equal(store.getState().intakeDirtyFields.has('description'), true);
    intake.persistIntakeDraftNow();
    assert.equal(persistCalls, 1);
    assert.equal(store.getState().intakeDirtyFields.size, 0);
  });

  it('library restore bootstrap', () => {
    const local = mockStorage();
    const storage = createStorageAdapter({ local, session: mockStorage() });
    const store = createAppStore();
    let restored = false;
    const library = createLibraryController(store, {
      storage,
      files: createFileAdapter(),
      ensureSession: (s) => ensureScope(ensureSettings(s)),
      restoreStepIndex: () => {
        restored = true;
      },
    });
    library.restore();
    assert.equal(restored, false);
    assert.ok(store.getState().library);
  });

  it('abrir outro cômodo só troca após salvar leituras atuais; quota conserva o rascunho e permite retry', () => {
    const local = mockStorage();
    const originalSet = local.setItem;
    let blocked = false;
    local.setItem = (key, value) => {
      if (blocked) throw new globalThis.DOMException('Synthetic quota', 'QuotaExceededError');
      originalSet(key, value);
    };
    const actualStorage = createStorageAdapter({ local });
    let current = addSurveyProject(
      { ...createSession(), roomName: 'Suíte' },
      { name: 'Parede da TV', kind: 'wall' }
    );
    const measureId = `target_${current.activeProjectId}::width_1`;
    current = recordTripleMeasure(current, measureId, 1000, 1000, 1000).session;
    assert.equal(actualStorage.saveSessionToLibrary(current).ok, true);
    const next = { ...createSession(), roomName: 'Cozinha' };
    assert.equal(actualStorage.saveSessionToLibrary(next).ok, true);
    actualStorage.setActiveSessionId(current.id);
    const draft = recordTripleMeasure(current, measureId, 1100, 1100, 1100).session;
    const store = createAppStore({
      session: draft,
      library: actualStorage.loadLibrary(),
      stepIndex: 7,
    });
    const stateBefore = store.getState();
    const fingerprint = () =>
      JSON.stringify(
        Array.from({ length: local.length }, (_, index) => local.key(index))
          .sort()
          .map((key) => [key, local.getItem(key)])
      );
    const before = fingerprint();
    let loads = 0;
    let switches = 0;
    let restored = 0;
    const controller = createLibraryController(store, {
      storage: {
        ...actualStorage,
        loadSessionById: (id) => {
          loads += 1;
          return actualStorage.loadSessionById(id);
        },
        setActiveSessionId: (id) => {
          switches += 1;
          return actualStorage.setActiveSessionId(id);
        },
      },
      files: createFileAdapter(),
      ensureSession: (session) => session,
      restoreStepIndex: () => {
        restored += 1;
      },
    });
    blocked = true;
    const failure = controller.openLibrarySession(next.id);
    assert.equal(failure.ok, false);
    assert.match(failure.error, /Espaço.*cheio/);
    assert.equal(store.getState(), stateBefore);
    assert.equal(store.getState().session.measures[measureId].asBuiltMm, 1100);
    assert.equal(actualStorage.loadSessionById(current.id).measures[measureId].asBuiltMm, 1000);
    assert.equal(actualStorage.loadLibrary().activeId, current.id);
    assert.equal(fingerprint(), before);
    assert.equal(loads, 0);
    assert.equal(switches, 0);
    assert.equal(restored, 0);
    blocked = false;
    assert.equal(controller.openLibrarySession(next.id).ok, true);
    assert.equal(store.getState().session.id, next.id);
    assert.equal(actualStorage.loadSessionById(current.id).measures[measureId].asBuiltMm, 1100);
    assert.equal(actualStorage.loadLibrary().activeId, next.id);
    assert.equal(loads, 1);
    assert.equal(switches, 1);
    assert.equal(restored, 1);
  });

  it('abrir outro cômodo retorna erro de save lançado sem trocar ou carregar o destino', () => {
    const session = { ...createSession(), roomName: 'Suíte' };
    const store = createAppStore({ session });
    const controller = createLibraryController(store, {
      storage: {
        saveSessionToLibrary: () => {
          throw new Error('SYNTHETIC_WRITE_FAILURE');
        },
        loadSessionById: () => {
          throw new Error('Destination must not load.');
        },
      },
      files: createFileAdapter(),
      ensureSession: (value) => value,
      restoreStepIndex: () => {
        throw new Error('Navigation must not advance.');
      },
    });
    const result = controller.openLibrarySession('sess_synthetic_destination');
    assert.equal(result.ok, false);
    assert.equal(result.error, 'SYNTHETIC_WRITE_FAILURE');
    assert.equal(store.getState().session, session);
  });

  it('privacyAi shouldAutoRunAiPipeline respeita flags', () => {
    const store = createAppStore({
      aiProxyAvailable: true,
      aiPipelineRunning: false,
    });
    const privacy = createPrivacyAiController(store, {
      network: createNetworkAdapter({ fetch: async () => new Response('{}') }),
      persist: () => ({ ok: true }),
      localStorage: mockStorage(),
    });
    assert.equal(privacy.shouldAutoRunAiPipeline(true), true);
    store.setState({ aiPipelineRunning: true });
    assert.equal(privacy.shouldAutoRunAiPipeline(true), false);
  });

  it('privacyAi buildApplyScopeConfirmMessage localiza (en-US)', () => {
    const session = createSession({ profileId: 'essential' });
    session.settings = { ...session.settings, locale: 'en-US' };
    const store = createAppStore({
      session,
      lastAiAnalysis: {
        summary: 'ok',
        confidence: 0.8,
        elements: { door: { present: true, count: 1 } },
      },
      lastAiSuggestedScope: null,
    });
    const privacy = createPrivacyAiController(store, {
      network: createNetworkAdapter({ fetch: async () => new Response('{}') }),
      persist: () => ({ ok: true }),
      localStorage: mockStorage(),
    });
    const msg = privacy.buildApplyScopeConfirmMessage();
    assert.ok(msg);
    assert.match(msg, /APPLY AI SUGGESTION/i);
    assert.doesNotMatch(msg, /APLICAR SUGESTÃO/);
  });

  it('privacyAi onAiPipeline não descarta edição feita pelo usuário durante o fetch (race condition)', async () => {
    // Achado #3 da auditoria 2026-07-25: onAiPipeline capturava `state`
    // (store.getState()) antes do await de rede e reusava esse snapshot
    // obsoleto para mesclar as fotos clarificadas, descartando qualquer
    // edição feita pelo usuário enquanto a IA estava processando.
    const previousLocalStorage = globalThis.localStorage;
    globalThis.localStorage = mockStorage();
    try {
      const SAFE_PNG_DATA_URL =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
      let session = createSession({ profileId: 'essential' });
      session = setWidePhoto(session, SAFE_PNG_DATA_URL);
      const store = createAppStore({ session, aiPipelineRunning: false });
      const network = createNetworkAdapter({
        fetch: async (url) => {
          if (String(url).includes('/api/ai/pipeline')) {
            // Simula o usuário editando a sessão enquanto a chamada de rede
            // está em voo (o controller ainda não recebeu a resposta).
            store.setState({
              session: setBasicDescription(store.getState().session, 'Editado durante o fetch'),
            });
            return new Response(
              JSON.stringify({
                ok: true,
                clarified: [{ sourceIndex: 0, dataUrl: SAFE_PNG_DATA_URL, url: null }],
                analysis: null,
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          return new Response('{}');
        },
      });
      const privacy = createPrivacyAiController(store, {
        network,
        persist: () => ({ ok: true }),
        confirm: () => true,
      });
      const result = await privacy.onAiPipeline();
      assert.equal(result.ok, true);
      // A edição feita durante o await precisa sobreviver ao merge das fotos
      // clarificadas — não pode ser sobrescrita por uma sessão obsoleta.
      assert.equal(store.getState().session.basicDescription, 'Editado durante o fetch');
    } finally {
      globalThis.localStorage = previousLocalStorage;
    }
  });

  it('privacyAi onAiPipeline não grava croquis no cômodo se a sessão mudou durante o fetch', async () => {
    const previousLocalStorage = globalThis.localStorage;
    globalThis.localStorage = mockStorage();
    try {
      const SAFE_PNG_DATA_URL =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
      let session = createSession({ profileId: 'essential' });
      session = setWidePhoto(session, SAFE_PNG_DATA_URL);
      const store = createAppStore({ session, aiPipelineRunning: false });
      const other = createSession({ profileId: 'generic' });
      const network = createNetworkAdapter({
        fetch: async (url) => {
          if (String(url).includes('/api/ai/pipeline')) {
            store.setState({
              session: other,
              lastAiAnalysis: null,
              lastAiSuggestedScope: null,
            });
            return new Response(
              JSON.stringify({
                ok: true,
                clarified: [{ sourceIndex: 0, dataUrl: SAFE_PNG_DATA_URL, url: null }],
                analysis: { summary: 'não deve vazar', confidence: 0.9 },
                suggestedScope: { profileId: 'essential' },
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          return new Response('{}');
        },
      });
      let persistCalls = 0;
      const privacy = createPrivacyAiController(store, {
        network,
        persist: () => {
          persistCalls += 1;
          return { ok: true };
        },
        confirm: () => true,
      });
      const result = await privacy.onAiPipeline();
      assert.equal(result.ok, false);
      assert.equal(result.reason, 'session_switched');
      assert.equal(store.getState().session.id, other.id);
      assert.equal((store.getState().session.clarifiedPhotos || []).length, 0);
      assert.equal(store.getState().lastAiAnalysis, null);
      assert.equal(store.getState().lastAiSuggestedScope, null);
      assert.equal(persistCalls, 0);
      assert.equal(store.getState().aiPipelineRunning, false);
    } finally {
      globalThis.localStorage = previousLocalStorage;
    }
  });

  it('privacyAi refreshAiStatus: 403 (modo LAN, /api/ai/status loopback-only) vira mensagem lanBlocked específica, não a genérica de servidor não alcançado', async () => {
    // Achado do uso real no celular: um peer LAN recebe 403 do gate
    // loopback-only de scripts/dev-server.mjs para /api/ai/*. Antes, isso
    // caía no catch genérico e mostrava "servidor não alcançado, use npm
    // start" — enganoso, já que o servidor está rodando e foi alcançado.
    const store = createAppStore({ session: createSession({ profileId: 'essential' }) });
    const network = createNetworkAdapter({
      fetch: async () =>
        new Response(JSON.stringify({ ok: false, error: 'Recurso disponível somente...' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        }),
    });
    const privacy = createPrivacyAiController(store, {
      network,
      persist: () => ({ ok: true }),
      localStorage: mockStorage(),
    });
    const r = await privacy.refreshAiStatus();
    assert.equal(r.aiProxyAvailable, false);
    assert.equal(r.lanBlocked, true);
    assert.match(r.message, /computador|npm start/i);
    assert.doesNotMatch(r.message, /não alcançado/i);
    assert.equal(store.getState().aiProxyAvailable, false);
  });

  it('privacyAi onAiPipeline: 403 em /api/ai/pipeline (modo LAN) retorna erro com mensagem lanBlocked específica', async () => {
    // ensureAiPhotoConsent grava consentimento via globalThis.localStorage
    // (js/domain/privacy.js), não via deps.localStorage — mesmo padrão do
    // teste de race condition acima.
    const previousLocalStorage = globalThis.localStorage;
    globalThis.localStorage = mockStorage();
    try {
      const SAFE_PNG_DATA_URL =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
      let session = createSession({ profileId: 'essential' });
      session = setWidePhoto(session, SAFE_PNG_DATA_URL);
      const store = createAppStore({ session, aiPipelineRunning: false });
      const network = createNetworkAdapter({
        fetch: async (url) => {
          if (String(url).includes('/api/ai/pipeline')) {
            return new Response(JSON.stringify({ ok: false, error: 'Recurso disponível...' }), {
              status: 403,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          return new Response('{}');
        },
      });
      const privacy = createPrivacyAiController(store, {
        network,
        persist: () => ({ ok: true }),
        confirm: () => true,
      });
      const r = await privacy.onAiPipeline();
      assert.equal(r.ok, false);
      assert.match(r.error, /computador|npm start/i);
    } finally {
      globalThis.localStorage = previousLocalStorage;
    }
  });

  it('fileAdapter rejeita import acima do teto (IMP-SIZE)', async () => {
    const files = createFileAdapter();
    const huge = {
      size: MAX_SESSION_IMPORT_BYTES + 1,
      name: 'huge.json',
    };
    const r = await files.readTextFile(/** @type {any} */ (huge));
    assert.equal(r.ok, false);
    assert.equal(r.error, sessionImportTooLargeMessage());
    assert.ok(r.error?.includes(`${Math.round(MAX_SESSION_IMPORT_BYTES / (1024 * 1024))} MB`));
  });

  it('networkAdapter envia credentials same-origin em status/session/pipeline (NET-CRED)', async () => {
    /** @type {{ url: string, init: RequestInit }[]} */
    const calls = [];
    const network = createNetworkAdapter({
      fetch: async (url, init = {}) => {
        calls.push({ url: String(url), init });
        return new Response('{}');
      },
    });
    await network.fetchAiStatus();
    await network.fetchDevSession();
    await network.fetchAiPipeline({ room: {} });
    assert.equal(calls.length, 3);
    assert.equal(calls[0].url, '/api/ai/status');
    assert.equal(calls[1].url, '/api/session');
    assert.equal(calls[2].url, '/api/ai/pipeline');
    for (const { init } of calls) {
      assert.equal(init.credentials, 'same-origin');
    }
  });

  it('guideMeasures openGuideAtStepId', () => {
    let session = createSession({ profileId: 'essential' });
    session = setBasicDescription(session, 'Teste');
    session = { ...session, stage: 'review' };
    const store = createAppStore({ session, stepIndex: 0 });
    let persisted = false;
    const guide = createGuideMeasuresController(store, {
      persist: () => {
        persisted = true;
        return { ok: true };
      },
      $: () => null,
    });
    const openId = stepsForSession(session).find((step) => step.kind === 'measure')?.id;
    assert.ok(openId);
    const missing = guide.openGuideAtStepId('wall_1_length');
    assert.equal(missing.ok, false);
    const r = guide.openGuideAtStepId(openId);
    assert.equal(r.ok, true);
    assert.equal(store.getState().session.stage, 'guided_measure');
    // Modo Livre (D-P6-lite): abrir uma etapa por id (seja da Revisão, seja
    // da lista livre) sempre pousa no formulário, nunca na lista — mesmo se
    // a sessão estiver em guideViewMode:'list' (achado: sem isto, o jump-in
    // da Revisão mostraria a lista em vez da etapa pedida).
    assert.equal(store.getState().guideListSubview, 'form');
    assert.ok(persisted);
  });

  it('guideMeasures onSetGuideViewMode grava só pro, persiste e reseta guideListSubview para "menu"', () => {
    let session = createSession({ profileId: 'essential' });
    session = setBasicDescription(session, 'Teste');
    const store = createAppStore({ session, stepIndex: 0, guideListSubview: 'form' });
    let persistCalls = 0;
    const guide = createGuideMeasuresController(store, {
      persist: () => {
        persistCalls += 1;
        return { ok: true };
      },
      $: () => null,
    });
    const r = guide.onSetGuideViewMode('wizard');
    assert.equal(r.ok, true);
    assert.equal(r.mode, 'pro');
    assert.equal(store.getState().session.guideViewMode, 'pro');
    assert.equal(store.getState().guideListSubview, 'menu');
    assert.equal(persistCalls, 1);

    guide.onSetGuideViewMode('list');
    assert.equal(store.getState().session.guideViewMode, 'pro');
    assert.equal(persistCalls, 2);
  });

  it('guideMeasures onSaveMeasure: valor de projeto inválido não é mais descartado em silêncio (achado médio #4 auditoria 2026-07-25)', () => {
    let session = createSession({ profileId: 'essential' });
    session = setBasicDescription(session, 'Teste');
    const measureStep = stepsForSession(session).find(
      (step) => step.kind === 'measure' && step.unit === 'mm'
    );
    assert.ok(measureStep);
    session = { ...session, stage: 'guided_measure', currentStepId: measureStep.id };
    const wallStepIndex = stepsForSession(session).findIndex((s) => s.id === measureStep.id);
    const store = createAppStore({ session, stepIndex: wallStepIndex });
    const fields = {
      r1: { value: '3000' },
      r2: { value: '3000' },
      r3: { value: '3000' },
      'measure-notes': { value: '' },
      'design-mm': { value: 'não é um número' },
    };
    const guide = createGuideMeasuresController(store, {
      persist: () => ({ ok: true }),
      $: (id) => fields[id] ?? null,
    });
    const r = guide.onSaveMeasure();
    assert.equal(r.ok, true); // a leitura em si foi salva normalmente
    assert.ok(
      r.warnings.some((w) => /inválido/i.test(w)),
      'deveria haver um aviso visível sobre o valor de projeto inválido'
    );
    // o valor de projeto inválido não deve ter sido persistido como designMm
    assert.equal(store.getState().session.measures[measureStep.id].designMm ?? null, null);
  });

  it('guideMeasures onSaveMeasure: valor de projeto válido é salvo sem warning', () => {
    let session = createSession({ profileId: 'essential' });
    session = setBasicDescription(session, 'Teste');
    const measureStep = stepsForSession(session).find(
      (step) => step.kind === 'measure' && step.unit === 'mm'
    );
    assert.ok(measureStep);
    session = { ...session, stage: 'guided_measure', currentStepId: measureStep.id };
    const wallStepIndex = stepsForSession(session).findIndex((s) => s.id === measureStep.id);
    const store = createAppStore({ session, stepIndex: wallStepIndex });
    const fields = {
      r1: { value: '3000' },
      r2: { value: '3000' },
      r3: { value: '3000' },
      'measure-notes': { value: '' },
      'design-mm': { value: '3000' },
    };
    const guide = createGuideMeasuresController(store, {
      persist: () => ({ ok: true }),
      $: (id) => fields[id] ?? null,
    });
    const r = guide.onSaveMeasure();
    assert.equal(r.ok, true);
    assert.equal(r.warnings.length, 0);
    assert.equal(store.getState().session.measures[measureStep.id].designMm, 3000);
  });
});

describe('proSequenceController — Modo Profissional (encadeamento de fila de criação)', () => {
  /** @param {import('../js/app/store.js').AppStore} store */
  function makeProSequenceController(store) {
    const opened = [];
    let persistCalls = 0;
    const proSeq = createProSequenceController(store, {
      persist: () => {
        persistCalls += 1;
        return { ok: true };
      },
      openGuideAtStepId: (stepId) => {
        opened.push(stepId);
        return { ok: true };
      },
    });
    return { proSeq, opened, getPersistCalls: () => persistCalls };
  }

  it('onAddWall cria a parede e abre direto o campo de comprimento', () => {
    const store = createAppStore({ session: createSession({ profileId: 'essential' }) });
    const { proSeq, opened } = makeProSequenceController(store);
    const r = proSeq.onAddWall();
    assert.equal(r.ok, true);
    assert.deepEqual(opened, ['pro_wall_1_length']);
    assert.deepEqual(store.getState().proActiveCreationQueue, ['pro_wall_1_length']);
  });

  it('onInsertWallAfter insere no meio e abre o comprimento da nova parede', () => {
    const store = createAppStore({ session: createSession({ profileId: 'essential' }) });
    const { proSeq, opened } = makeProSequenceController(store);
    proSeq.onAddWall();
    proSeq.onAddWall();
    const firstId = store.getState().session.proSequence[0].id;
    opened.length = 0;
    const r = proSeq.onInsertWallAfter(firstId);
    assert.equal(r.ok, true);
    const walls = store.getState().session.proSequence.filter((it) => it.kind === 'wall');
    assert.equal(walls.length, 3);
    assert.equal(walls[1].id, r.item.id);
    assert.deepEqual(opened, [r.item.lengthMeasureId]);
  });

  it('onHostWallChosen (porta) monta a fila offset→width→height→thickness→diagonais, na ordem do catálogo', () => {
    const store = createAppStore({ session: createSession({ profileId: 'essential' }) });
    const { proSeq } = makeProSequenceController(store);
    proSeq.onAddWall();
    const wallId = store.getState().session.proSequence[0].id;
    const r = proSeq.onHostWallChosen('door', wallId);
    assert.equal(r.ok, true);
    assert.deepEqual(store.getState().proActiveCreationQueue, [
      'pro_door_1_offset',
      'pro_door_1_end_offset',
      'pro_door_1_width',
      'pro_door_1_height',
      'pro_door_1_thickness',
      'pro_door_1_diagonal_1',
      'pro_door_1_diagonal_2',
    ]);
  });

  it('onHostWallChosen (nicho) monta a fila offset→width→height→depth→floor_height', () => {
    const store = createAppStore({ session: createSession({ profileId: 'essential' }) });
    const { proSeq } = makeProSequenceController(store);
    proSeq.onAddWall();
    const wallId = store.getState().session.proSequence[0].id;
    proSeq.onHostWallChosen('niche', wallId);
    assert.deepEqual(store.getState().proActiveCreationQueue, [
      'pro_niche_1_offset',
      'pro_niche_1_end_offset',
      'pro_niche_1_width',
      'pro_niche_1_height',
      'pro_niche_1_depth',
      'pro_niche_1_floor_height',
    ]);
  });

  it('onProStepConfirmed encadeia a fila de uma porta até esvaziar, depois volta ao coach da parede-anfitriã (mais abertura ou canto)', () => {
    const store = createAppStore({ session: createSession({ profileId: 'essential' }) });
    const { proSeq, opened } = makeProSequenceController(store);
    proSeq.onAddWall();
    const wallId = store.getState().session.proSequence[0].id;
    proSeq.onHostWallChosen('door', wallId);
    opened.length = 0; // limpa os opens da criação, só interessa os do encadeamento agora

    let r = proSeq.onProStepConfirmed('pro_door_1_offset');
    assert.equal(r.done, false);
    assert.deepEqual(opened, ['pro_door_1_end_offset']);
    assert.deepEqual(store.getState().proActiveCreationQueue, [
      'pro_door_1_end_offset',
      'pro_door_1_width',
      'pro_door_1_height',
      'pro_door_1_thickness',
      'pro_door_1_diagonal_1',
      'pro_door_1_diagonal_2',
    ]);

    r = proSeq.onProStepConfirmed('pro_door_1_end_offset');
    assert.equal(r.done, false);
    assert.deepEqual(opened, ['pro_door_1_end_offset', 'pro_door_1_width']);

    r = proSeq.onProStepConfirmed('pro_door_1_width');
    assert.equal(r.done, false);
    assert.deepEqual(opened, ['pro_door_1_end_offset', 'pro_door_1_width', 'pro_door_1_height']);

    r = proSeq.onProStepConfirmed('pro_door_1_height');
    assert.equal(r.done, false);
    assert.deepEqual(opened, [
      'pro_door_1_end_offset',
      'pro_door_1_width',
      'pro_door_1_height',
      'pro_door_1_thickness',
    ]);

    r = proSeq.onProStepConfirmed('pro_door_1_thickness');
    assert.equal(r.done, false);
    assert.deepEqual(opened, [
      'pro_door_1_end_offset',
      'pro_door_1_width',
      'pro_door_1_height',
      'pro_door_1_thickness',
      'pro_door_1_diagonal_1',
    ]);

    r = proSeq.onProStepConfirmed('pro_door_1_diagonal_1');
    assert.equal(r.done, false);
    assert.deepEqual(opened, [
      'pro_door_1_end_offset',
      'pro_door_1_width',
      'pro_door_1_height',
      'pro_door_1_thickness',
      'pro_door_1_diagonal_1',
      'pro_door_1_diagonal_2',
    ]);

    r = proSeq.onProStepConfirmed('pro_door_1_diagonal_2');
    assert.equal(r.done, true);
    assert.equal(r.nextAction, 'turn');
    assert.equal(store.getState().proActiveCreationQueue, null);
    assert.deepEqual(store.getState().proPendingAction, { kind: 'turn', wallItemId: wallId });
    assert.equal(store.getState().guideListSubview, 'menu');
  });

  it('onProStepConfirmed no último campo de uma parede abre o picker de ângulo (nextAction:"turn")', () => {
    const store = createAppStore({ session: createSession({ profileId: 'essential' }) });
    const { proSeq } = makeProSequenceController(store);
    proSeq.onAddWall();
    const wallId = store.getState().session.proSequence[0].id;
    const r = proSeq.onProStepConfirmed('pro_wall_1_length');
    assert.equal(r.done, true);
    assert.equal(r.nextAction, 'turn');
    assert.deepEqual(store.getState().proPendingAction, { kind: 'turn', wallItemId: wallId });
    assert.equal(store.getState().proActiveCreationQueue, null);
  });

  it('onProStepConfirmed com id que não é a cabeça da fila (edição direta via "Editar"): sinaliza advance sem voltar à timeline', () => {
    const store = createAppStore({
      session: createSession({ profileId: 'essential' }),
      proActiveCreationQueue: null,
      guideListSubview: 'form',
    });
    const { proSeq, opened } = makeProSequenceController(store);
    const r = proSeq.onProStepConfirmed('pro_wall_3_length');
    assert.equal(r.done, true);
    assert.equal(r.nextAction, 'advance');
    assert.deepEqual(opened, []);
    assert.equal(store.getState().guideListSubview, 'form');
  });

  it('onTurnChosen grava o ângulo/sentido e limpa proPendingAction', () => {
    const store = createAppStore({ session: createSession({ profileId: 'essential' }) });
    const { proSeq } = makeProSequenceController(store);
    proSeq.onAddWall();
    const wallId = store.getState().session.proSequence[0].id;
    store.setState({ proPendingAction: { kind: 'turn', wallItemId: wallId } });
    proSeq.onTurnChosen(wallId, 45, 'right');
    assert.equal(store.getState().session.proSequence[0].turnDeg, 45);
    assert.equal(store.getState().session.proSequence[0].turnDirection, 'right');
    assert.equal(store.getState().proPendingAction, null);
  });

  it('onUndoLast remove o último item e limpa proPendingAction/proActiveCreationQueue', () => {
    const store = createAppStore({ session: createSession({ profileId: 'essential' }) });
    const { proSeq } = makeProSequenceController(store);
    proSeq.onAddWall();
    store.setState({
      proPendingAction: { kind: 'turn', wallItemId: 'x' },
      proActiveCreationQueue: ['y'],
    });
    const r = proSeq.onUndoLast();
    assert.equal(r.ok, true);
    assert.equal(store.getState().session.proSequence.length, 0);
    assert.equal(store.getState().proPendingAction, null);
    assert.equal(store.getState().proActiveCreationQueue, null);
  });

  // Achado P0-5 da auditoria de UX: end-to-end pelo CONTROLLER (caminho real
  // da UI) — desfazer uma parede com leitura já salva não podia deixar a
  // leitura pra trás, senão reinserir reemitiria o mesmo id já preenchido.
  it('onUndoLast, pelo controller, também apaga session.measures do item removido', () => {
    const store = createAppStore({ session: createSession({ profileId: 'essential' }) });
    const { proSeq } = makeProSequenceController(store);
    proSeq.onAddWall();
    const wall = store.getState().session.proSequence[0];
    store.setState({
      session: recordTripleMeasure(store.getState().session, wall.lengthMeasureId, 3200, 3200, 3200)
        .session,
    });
    assert.ok(store.getState().session.measures[wall.lengthMeasureId]);
    const r = proSeq.onUndoLast();
    assert.equal(r.ok, true);
    assert.equal(store.getState().session.measures[wall.lengthMeasureId], undefined);
  });

  it('onToggleWallDetail(enabled:true) abre direto o(s) campo(s) recém-criado(s)', () => {
    const store = createAppStore({ session: createSession({ profileId: 'essential' }) });
    const { proSeq, opened } = makeProSequenceController(store);
    proSeq.onAddWall();
    const wallId = store.getState().session.proSequence[0].id;
    opened.length = 0;
    proSeq.onToggleWallDetail(wallId, 'ceilingDrop', true);
    assert.deepEqual(store.getState().proActiveCreationQueue, [
      'pro_wall_1_ceiling_drop_start',
      'pro_wall_1_ceiling_drop_end',
      'pro_wall_1_ceiling_drop_depth',
      'pro_wall_1_ceiling_drop_projection',
      'pro_wall_1_ceiling_drop_underside_corner_1',
      'pro_wall_1_ceiling_drop_underside_corner_2',
      'pro_wall_1_ceiling_drop_underside_corner_3',
      'pro_wall_1_ceiling_drop_underside_corner_4',
    ]);
    assert.deepEqual(opened, ['pro_wall_1_ceiling_drop_start']);
  });

  it('walk() delega em walkProSequence sobre a sessão atual', () => {
    const store = createAppStore({ session: createSession({ profileId: 'essential' }) });
    const { proSeq } = makeProSequenceController(store);
    const before = proSeq.walk();
    assert.equal(before.ok, false);
    proSeq.onAddWall();
    const wall = store.getState().session.proSequence[0];
    store.setState({
      session: {
        ...store.getState().session,
        measures: {
          ...store.getState().session.measures,
          [wall.lengthMeasureId]: { id: wall.lengthMeasureId, asBuiltMm: 4000 },
        },
      },
    });
    const after = proSeq.walk();
    assert.equal(after.ok, true);
    assert.equal(after.wallSegments.length, 1);
  });

  it('AUD-10: onReindexLibrary e ensureAiPhotoConsent aguardam Promise<boolean> de confirmDialog antes de mutar', async () => {
    const ls = mockStorage();
    const storage = createStorageAdapter({ localStorage: ls });
    const session = createSession({ profileId: 'essential' });
    const store = createAppStore({ session });
    let reindexCalls = 0;
    const libCtrl = createLibraryController(store, {
      storage: {
        ...storage,
        reindexOrphanSessionBodies: () => {
          reindexCalls += 1;
          return { ok: true, reindexed: 1, removed: 0, repairedIds: 0, library: { entries: [] } };
        },
      },
      files: createFileAdapter(),
      ensureSession: (s) => s,
      restoreStepIndex: () => {},
      confirm: () => Promise.resolve(false),
    });
    const resReindex = await libCtrl.onReindexLibrary();
    assert.equal(resReindex.ok, false);
    assert.equal(resReindex.cancelled, true);
    assert.equal(reindexCalls, 0);

    const previousLocalStorage = globalThis.localStorage;
    globalThis.localStorage = ls;
    try {
      const privacy = createPrivacyAiController(store, {
        network: createNetworkAdapter({ fetch: async () => new Response('{}') }),
        persist: () => ({ ok: true }),
        localStorage: ls,
        confirm: () => Promise.resolve(false),
      });
      const resConsent = await privacy.ensureAiPhotoConsent();
      assert.equal(resConsent.ok, false);
      assert.equal(resConsent.granted, false);
      assert.equal(ls.getItem('asbuildo_ai_photo_consent_v1'), null);
    } finally {
      globalThis.localStorage = previousLocalStorage;
    }
  });

  it('AUD-11: flushCompleteUnsavedMeasure preserva spreadAccepted=true quando as 3 leituras do DOM não mudaram', () => {
    const store = createAppStore({ session: createSession({ profileId: 'essential' }) });
    const { proSeq } = makeProSequenceController(store);
    proSeq.onAddWall();
    const wallId = store.getState().session.proSequence[0].id;
    proSeq.onHostWallChosen('door', wallId);

    let session = { ...store.getState().session, stage: 'guided_measure' };
    const allSteps = stepsForSession(session);
    const stepIndex = allSteps.findIndex((s) => s.id === 'pro_door_1_diagonal_1');
    assert.ok(stepIndex >= 0);
    const step = allSteps[stepIndex];
    session = recordTripleMeasure(session, step.id, 2100, 2130, 2095).session;
    assert.equal(session.measures[step.id].status, 'recollect');

    const domMap = {
      'guide-step-view': {
        classList: { contains: () => false },
        dataset: { sessionId: session.id, measureId: step.id },
      },
      r1: { value: '2100' },
      r2: { value: '2130' },
      r3: { value: '2095' },
      'measure-notes': { value: '' },
      'design-mm': { value: '' },
    };
    store.setState({ session, stepIndex });
    let persists = 0;
    const guide = createGuideMeasuresController(store, {
      persist: () => {
        persists += 1;
        return { ok: true };
      },
      $: (id) => /** @type {any} */ (domMap[id] || null),
    });

    const accepted = guide.onAcceptSpread();
    assert.equal(accepted.ok, true);
    assert.equal(store.getState().session.measures[step.id].status, 'ok');
    assert.equal(store.getState().session.measures[step.id].spreadAccepted, true);
    persists = 0;

    const flushed = guide.flushCompleteUnsavedMeasure();
    assert.equal(flushed.ok, true);
    assert.equal(flushed.skipped, true);
    assert.equal(persists, 0);
    assert.equal(store.getState().session.measures[step.id].status, 'ok');
    assert.equal(store.getState().session.measures[step.id].spreadAccepted, true);
  });

  it('AUD-17: renameLibraryEntry sincroniza roomName no corpo salvo de cômodo inativo', () => {
    const ls = mockStorage();
    const storage = createStorageAdapter({ local: ls });
    const inactive = { ...createSession({ profileId: 'essential' }), roomName: 'Quarto Antigo' };
    storage.saveSessionToLibrary(inactive);
    storage.renameLibraryEntry(inactive.id, 'Suíte Master Renovada');
    const reloaded = storage.loadSessionById(inactive.id);
    assert.ok(reloaded);
    assert.equal(reloaded.roomName, 'Suíte Master Renovada');
  });
});
