import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  createSession,
  hydrateSession,
  setRoomName,
  setBasicDescription,
  setGuideViewMode,
  setWidePhoto,
  recordTripleMeasure,
  patchMeasureMeta,
  markMeasureUnmeasured,
  markMeasureLater,
} from '../js/domain/session.js';
import { mergeMeasureRevisions } from '../js/domain/measureConflicts.js';
import { parseLibraryBackup, LIBRARY_BACKUP_FORMAT } from '../js/domain/sessionFile.js';
import { createGuideMeasuresController } from '../js/app/controllers/guideMeasuresController.js';
import { createProSequenceController } from '../js/app/controllers/proSequenceController.js';
import { createIntakeDraftController } from '../js/app/controllers/intakeDraftController.js';
import { createGuideHandlers } from '../js/app/shell/guideHandlers.js';
import { createAppStore } from '../js/app/store.js';
import { stepsForSession } from '../js/app/sessionHelpers.js';
import { createFieldConfirmGuard } from '../js/app/controllers/fieldConfirmGuard.js';
import { createNewEnvConfirmHandler } from '../js/app/controllers/newEnvConfirmHandler.js';
import { createOnlineSyncGate } from '../js/app/controllers/onlineSyncGate.js';
import {
  ROOM_NAME_MAX,
  BASIC_DESCRIPTION_MAX,
  MEASURE_NOTES_MAX,
  CUSTOM_LABEL_MAX,
  UNMEASURED_REASON_MAX,
  WORK_NAME_MAX,
  clampSurveyText,
} from '../js/domain/textLimits.js';
import { createPhotoThumbElement } from '../js/ui/photoThumbs.js';
import { readAppWiringSource } from './helpers/appWiringSource.js';
import { renameLibraryProject } from '../js/domain/sessionLibrary.js';
import { normalizeCustomProfile } from '../js/domain/profiles.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('C1 flush de trio completo no hide', () => {
  it('flushCompleteUnsavedMeasure grava trio completo ainda não confirmado', () => {
    const s = createSession();
    const step = stepsForSession(s).find((x) => x.id === 'pro_ceiling_height_default');
    assert.ok(step);
    s.stage = 'guided_measure';
    s.currentStepId = step.id;
    const store = createAppStore({
      session: s,
      stepIndex: stepsForSession(s).findIndex((x) => x.id === step.id),
    });
    const inputs = { r1: { value: '3000' }, r2: { value: '3000' }, r3: { value: '3010' } };
    let persisted = 0;
    const ctrl = createGuideMeasuresController(store, {
      $: (id) => inputs[id] || null,
      persist: () => {
        persisted += 1;
        return { ok: true };
      },
    });
    const flushed = ctrl.flushCompleteUnsavedMeasure();
    assert.equal(flushed.ok, true);
    assert.equal(store.getState().session.measures[step.id].asBuiltMm, 3000);
    assert.ok(persisted >= 1);
  });

  it('flush ignora trio parcial (não inventa recollect)', () => {
    const s = createSession();
    s.stage = 'guided_measure';
    s.currentStepId = 'wall_1_length';
    const store = createAppStore({ session: s, stepIndex: 0 });
    const ctrl = createGuideMeasuresController(store, {
      $: (id) => ({ r1: { value: '3000' }, r2: { value: '' }, r3: { value: '' } })[id] || null,
      persist: () => ({ ok: true }),
    });
    const flushed = ctrl.flushCompleteUnsavedMeasure();
    assert.equal(flushed.skipped, true);
    assert.equal(store.getState().session.measures.wall_1_length, undefined);
  });

  it('pagehide e visibility hidden chamam o flush shipped', () => {
    const src = readAppWiringSource(root);
    assert.match(src, /pagehide[\s\S]*flushCompleteUnsavedMeasure/);
    assert.match(src, /visibilityState === 'hidden'[\s\S]*flushCompleteUnsavedMeasure/);
  });
});

describe('H1 conflito não publica as-built em measures', () => {
  it('mergeMeasureRevisions deixa a cota pendente até a Revisão', () => {
    const base = createSession();
    const a = recordTripleMeasure(base, 'wall_1_length', 3000, 3000, 3000).session;
    const b = recordTripleMeasure(base, 'wall_1_length', 3100, 3100, 3100).session;
    const merged = mergeMeasureRevisions(base, a, b);
    assert.equal(Object.keys(merged.measureConflicts).length, 1);
    const live = merged.measures.wall_1_length;
    assert.equal(live.asBuiltMm, null);
    assert.equal(live.safeMm, null);
    assert.equal(live.needsRecollect, true);
    const variants = Object.values(merged.measureConflicts)[0].variants;
    assert.ok(variants.some((v) => v.asBuiltMm === 3000));
    assert.ok(variants.some((v) => v.asBuiltMm === 3100));
  });
});

describe('H2 guarda de duplo confirmar', () => {
  it('segunda confirmação na janela de guarda é ignorada', () => {
    const btn = {
      disabled: false,
      attrs: /** @type {Record<string, string>} */ ({}),
      setAttribute(k, v) {
        this.attrs[k] = String(v);
      },
      removeAttribute(k) {
        delete this.attrs[k];
      },
    };
    const guard = createFieldConfirmGuard({ getButton: () => btn, busyMs: 300 });
    assert.equal(guard.shouldIgnoreClick({ detail: 2 }), true);
    assert.equal(guard.shouldIgnoreClick({ detail: 1 }), false);
    assert.equal(guard.isBusy(), false);
    guard.markAdvanced();
    assert.equal(guard.isBusy(), true);
    assert.equal(btn.disabled, true);
    assert.equal(btn.attrs['aria-busy'], 'true');
    guard.notifyStepShown();
    assert.equal(guard.isBusy(), true, 'janela humana permanece após o próximo passo aparecer');
    assert.equal(btn.disabled, true);
    assert.equal(guard.shouldIgnoreClick({ detail: 1 }), true);
    guard.clear();
    assert.equal(guard.isBusy(), false);
    assert.equal(btn.disabled, false);
  });

  it('notifyStepShown recomeça a janela humana se o render comer o busyMs', () => {
    let t = 1_000;
    const btn = {
      disabled: false,
      attrs: /** @type {Record<string, string>} */ ({}),
      setAttribute(k, v) {
        this.attrs[k] = String(v);
      },
      removeAttribute(k) {
        delete this.attrs[k];
      },
    };
    const guard = createFieldConfirmGuard({
      getButton: () => btn,
      busyMs: 300,
      now: () => t,
    });
    guard.markAdvanced();
    t = 1_400;
    assert.equal(guard.isBusy(), true, 'ainda locked enquanto o próximo passo não apareceu');
    guard.notifyStepShown();
    assert.equal(guard.isBusy(), true);
    assert.equal(btn.disabled, true);
    t = 1_699;
    assert.equal(guard.isBusy(), true);
    t = 1_700;
    assert.equal(guard.isBusy(), false);
  });

  it('onFieldConfirmDom usa o guarda shipped', () => {
    const src = readFileSync(join(root, 'js/app/shell/guideHandlers.js'), 'utf8');
    assert.match(src, /createFieldConfirmGuard/);
    assert.match(src, /fieldConfirmGuard\.isBusy/);
    assert.match(src, /fieldConfirmGuard\.markAdvanced/);
    assert.match(src, /fieldConfirmGuard\.notifyStepShown/);
    assert.match(src, /getButton:[\s\S]*btn-field-confirm/);
  });

  it('dois confirms detail=1 no caminho shipped avançam uma etapa, não duas', () => {
    const { api, store, nodes, restoreDocument } = setupGuideConfirmHarness();
    try {
      const step = stepsForSession(store.getState().session).find((x) => x.kind === 'measure');
      assert.ok(step);
      const opened = api.guide.openGuideAtStepId(step.id);
      assert.equal(opened.ok, true);
      api.renderGuidePanel();
      nodes.r1.value = '3000';
      nodes.r2.value = '3000';
      nodes.r3.value = '3000';
      api.onFieldConfirmDom({ detail: 1 });
      const afterFirst = store.getState().session.currentStepId;
      assert.ok(afterFirst);
      assert.notEqual(afterFirst, step.id);
      assert.equal(store.getState().session.measures[step.id].asBuiltMm, 3000);
      assert.equal(nodes['btn-field-confirm'].disabled, true);
      api.onFieldConfirmDom({ detail: 1 });
      assert.equal(store.getState().session.currentStepId, afterFirst);
      assert.equal(store.getState().session.measures[afterFirst], undefined);
    } finally {
      restoreDocument();
    }
  });
});

/**
 * Harness mínimo do caminho shipped createGuideHandlers → onFieldConfirmDom.
 * @returns {{ api: any, store: any, nodes: Record<string, any>, restoreDocument: () => void }}
 */
function setupGuideConfirmHarness() {
  const prevDocument = globalThis.document;
  function el(id) {
    const classes = new Set();
    const attrs = /** @type {Record<string, string>} */ ({});
    return {
      id,
      dataset: {},
      textContent: '',
      value: '',
      disabled: false,
      style: { setProperty() {} },
      innerHTML: '',
      classList: {
        add: (...c) => c.forEach((x) => classes.add(x)),
        remove: (...c) => c.forEach((x) => classes.delete(x)),
        toggle: (c, force) => {
          if (force === undefined) {
            if (classes.has(c)) classes.delete(c);
            else classes.add(c);
          } else if (force) classes.add(c);
          else classes.delete(c);
        },
        contains: (c) => classes.has(c),
      },
      setAttribute(k, v) {
        attrs[k] = String(v);
      },
      removeAttribute(k) {
        delete attrs[k];
      },
      getAttribute(k) {
        return attrs[k] ?? null;
      },
      hasAttribute(k) {
        return k in attrs;
      },
      addEventListener() {},
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      },
      appendChild() {},
      focus() {},
    };
  }
  globalThis.document = {
    addEventListener() {},
    removeEventListener() {},
    querySelector() {
      return null;
    },
    querySelectorAll() {
      return [];
    },
    body: {
      classList: {
        toggle() {},
        contains() {
          return false;
        },
      },
    },
    createElement(tag) {
      return el(`el-${tag}`);
    },
  };
  let session = createSession({ profileId: 'kitchen' });
  session = setBasicDescription(session, 'Cozinha H2');
  session = setWidePhoto(session, png, 't.png');
  session = setGuideViewMode(session, 'list');
  session = { ...session, stage: 'guided_measure' };
  const store = createAppStore({
    session,
    stepIndex: 0,
    guideListSubview: 'form',
  });
  const ids = [
    'field-action-bar',
    'free-guide-list',
    'guide-step-view',
    'btn-guide-mode-wizard',
    'btn-guide-mode-list',
    'btn-prev',
    'btn-next',
    'btn-back-to-list',
    'btn-advance-sequence',
    'btn-to-review',
    'progress-label',
    'progress-bar',
    'progress-bar-wrap',
    'progress-live',
    'measure-form',
    'note-form',
    'step-section',
    'step-title',
    'step-counter',
    'btn-step-info',
    'info-step-didactic',
    'step-how',
    'step-why',
    'step-tool',
    'btn-step-understand',
    'step-didactic-extra',
    'step-nav',
    'point-map-sections',
    'r1',
    'r2',
    'r3',
    'live-measure-preview',
    'live-spread',
    'live-registered',
    'live-method',
    'final-box',
    'measure-msg',
    'btn-field-confirm',
    'btn-field-prev',
    'btn-field-next',
    'unit-legend-guide',
    'measure-role-label',
    'label-r1',
    'label-r2',
    'label-r3',
    'hint-r1',
    'hint-r2',
    'hint-r3',
    'spatial-sample-hint',
    'readings-unit-label',
    'panel-guide',
    'custom-label-wrap',
    'face-wrap',
    'btn-clear-na',
    'btn-measure-na',
    'na-reason-chips',
    'inst-d9',
    'inst-tape',
    'step-image-wrap',
    'step-image',
    'step-image-caption',
    'guide-survey-sketch-wrap',
    'guide-survey-sketch',
    'suggest-l-panel',
    'floor-pair-preview',
    'glossary-guide',
    'free-notes',
    'measure-notes',
    'design-mm',
  ];
  /** @type {Record<string, any>} */
  const nodes = Object.fromEntries(ids.map((id) => [id, el(id)]));
  const $ = (id) => nodes[id] || null;
  const guide = createGuideMeasuresController(store, { $, persist: () => ({ ok: true }) });
  const proSequence = createProSequenceController(store, {
    persist: () => ({ ok: true }),
    openGuideAtStepId: (stepId) => guide.openGuideAtStepId(stepId),
  });
  const intakeDraft = createIntakeDraftController(store, { $, persist: () => ({ ok: true }) });
  /** @type {any} */
  const api = {
    $,
    store,
    guide,
    proSequence,
    intakeDraft,
    getSession: () => store.getState().session,
    escapeHtml: (s) => String(s ?? ''),
    fmt: (mm) => (mm == null ? '—' : `${mm} mm`),
    persist: () => ({ ok: true }),
    scrollToTop: () => {},
    renderStepAttachments: () => {},
    renderSessionPhotoStrips: () => {},
    renderSurveySketch: () => {},
    updateAppChrome: () => {},
    setSaveStatus: () => {},
    listCustomProfiles: () => [],
    ctx: { customProfiles: { list: () => [] } },
  };
  Object.assign(api, createGuideHandlers(api));
  return {
    api,
    store,
    nodes,
    restoreDocument() {
      globalThis.document = prevDocument;
    },
  };
}

describe('H3 confirmar inválido não grava recollect falso', () => {
  it('parse inválido em ponto vazio preserva a sessão', () => {
    const s = createSession();
    const r = recordTripleMeasure(s, 'wall_1_length', 'abc', '', '');
    assert.equal(r.result.ok, false);
    assert.equal(r.session.measures.wall_1_length, undefined);
  });
});

describe('H4 persist falho não avança nem limpa N/A', () => {
  it('onNext reverte se persist falhar', () => {
    const s = createSession();
    s.stage = 'guided_measure';
    s.currentStepId = 'wall_1_length';
    const store = createAppStore({ session: s, stepIndex: 0 });
    const ctrl = createGuideMeasuresController(store, {
      persist: () => ({ ok: false }),
      $: () => null,
    });
    const r = ctrl.onNext();
    assert.equal(r.ok, false);
    assert.equal(r.kind, 'storage_failed');
    assert.equal(store.getState().stepIndex, 0);
  });

  it('onClearAbsent reverte se persist falhar', () => {
    let s = createSession();
    s = recordTripleMeasure(s, 'wall_1_length', 1000, 1000, 1000).session;
    s.measures.wall_1_length = {
      ...s.measures.wall_1_length,
      status: 'absent',
      notApplicable: true,
    };
    s.stage = 'guided_measure';
    s.currentStepId = 'wall_1_length';
    const stepIndex = stepsForSession(s).findIndex((x) => x.id === 'wall_1_length');
    const store = createAppStore({ session: s, stepIndex });
    const ctrl = createGuideMeasuresController(store, {
      persist: () => ({ ok: false }),
      $: (id) =>
        id === 'guide-step-view'
          ? { dataset: { sessionId: store.getState().session.id, measureId: 'wall_1_length' } }
          : null,
    });
    const r = ctrl.onClearAbsent();
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'storage_failed');
    assert.equal(store.getState().session.measures.wall_1_length.status, 'absent');
  });
});

describe('H5 hidratação repara later+números e ok vazio', () => {
  it('later com asBuiltMm perde a cota e mantém later', () => {
    const raw = {
      ...createSession(),
      measures: {
        wall_1_length: {
          id: 'wall_1_length',
          status: 'later',
          measureLater: true,
          asBuiltMm: 2500,
          safeMm: 2500,
          finalMm: 2500,
          reading1: 2500,
          reading2: 2500,
          reading3: 2500,
        },
      },
    };
    const s = hydrateSession(raw);
    const e = s.measures.wall_1_length;
    assert.equal(e.status, 'later');
    assert.equal(e.asBuiltMm, null);
    assert.equal(e.safeMm, null);
  });

  it('ok sem mm vira pending', () => {
    const raw = {
      ...createSession(),
      measures: {
        wall_1_length: { id: 'wall_1_length', status: 'ok', asBuiltMm: null },
      },
    };
    const s = hydrateSession(raw);
    assert.equal(s.measures.wall_1_length.status, 'pending');
  });
});

describe('H7 teto canônico de texto', () => {
  it('setRoomName/setBasicDescription/hydrate cortam e fazem trim', () => {
    assert.equal(setRoomName(createSession(), '   ').roomName, '');
    assert.equal(
      setRoomName(createSession(), 'A'.repeat(ROOM_NAME_MAX + 40)).roomName.length,
      ROOM_NAME_MAX
    );
    assert.equal(
      setBasicDescription(createSession(), 'n'.repeat(BASIC_DESCRIPTION_MAX + 10)).basicDescription
        .length,
      BASIC_DESCRIPTION_MAX
    );
    const giant = hydrateSession({
      ...createSession(),
      roomName: '  Cozinha ' + 'x'.repeat(500),
      basicDescription: 'y'.repeat(9000),
    });
    assert.ok(giant.roomName.startsWith('Cozinha'));
    assert.equal(giant.roomName.length, ROOM_NAME_MAX);
    assert.equal(giant.basicDescription.length, BASIC_DESCRIPTION_MAX);
  });

  it('notas de medida respeitam o teto', () => {
    const r = recordTripleMeasure(
      createSession(),
      'wall_1_length',
      1000,
      1000,
      1000,
      'n'.repeat(MEASURE_NOTES_MAX + 80)
    );
    assert.equal(r.session.measures.wall_1_length.notes.length, MEASURE_NOTES_MAX);
  });
});

describe('M5 whitespace-only não cria identidade', () => {
  it('clampSurveyText de espaços é vazio', () => {
    assert.equal(clampSurveyText('   \n\t  ', 80), '');
  });
});

describe('M6 backup pula cômodo podre', () => {
  it('um asBuiltMm string não aborta os outros ambientes', () => {
    const good = createSession();
    good.roomName = 'Sala';
    const parsed = parseLibraryBackup({
      format: LIBRARY_BACKUP_FORMAT,
      sessions: [
        { ...good, id: good.id },
        {
          id: 'sess_bad_backup_row',
          measures: { wall_1_length: { id: 'wall_1_length', asBuiltMm: '1008 mm' } },
        },
      ],
    });
    assert.equal(parsed.ok, true);
    assert.equal(parsed.sessions.length, 1);
    assert.equal(parsed.sessions[0].id, good.id);
  });
});

describe('M2 miniatura não aninha role=button', () => {
  it('wrap é group e o abrir é um button irmão do remover', () => {
    const doc = new (class {
      createElement(tag) {
        const attrs = {};
        const children = [];
        return {
          tagName: String(tag).toUpperCase(),
          className: '',
          tabIndex: 0,
          children,
          setAttribute(k, v) {
            attrs[k] = String(v);
          },
          getAttribute(k) {
            return attrs[k];
          },
          appendChild(node) {
            children.push(node);
            return node;
          },
        };
      }
    })();
    const el = createPhotoThumbElement(
      { dataUrl: png, fileName: 'a.png', id: 'p1', removable: true, ariaLabel: 'Abrir foto 1' },
      { document: /** @type {Document} */ (doc) }
    );
    assert.equal(el.getAttribute('role'), 'group');
    assert.ok(!el.getAttribute('aria-label'));
    const open = el.children.find((c) => c.className === 'wide-photo-open');
    assert.equal(open?.tagName, 'BUTTON');
    assert.equal(open.getAttribute('aria-label'), 'Abrir foto 1');
    const img = open.children.find((c) => c.tagName === 'IMG');
    assert.equal(img?.alt, '');
    const remove = el.children.find((c) => c.className === 'wide-photo-remove');
    assert.equal(remove?.tagName, 'BUTTON');
  });
});

describe('H6 ajuda usa dialogController', () => {
  it('openHelpDrawer chama dialogs.show', () => {
    const src = readFileSync(join(root, 'js/app/shell/domShell.js'), 'utf8');
    assert.match(src, /dialogs\.show\(drawer/);
    assert.match(src, /dialogs\.close\(drawer\)/);
  });
});

describe('M4 IA anuncia execução', () => {
  it('pipeline seta aria-busy e status running', () => {
    const src = readFileSync(join(root, 'js/app/shell/aiHandlers.js'), 'utf8');
    assert.match(src, /aria-busy/);
    assert.match(src, /ai\.pipeline\.running/);
  });
});

describe('M8/M9/B3 wiring', () => {
  it('sync dirty relança após inflight via createOnlineSyncGate', () => {
    const src = readFileSync(join(root, 'js/app/controllers/libraryController.js'), 'utf8');
    assert.match(src, /createOnlineSyncGate/);
    assert.match(src, /runOnlineSync/);
  });
});

describe('H11 modo sol não apaga i/chips', () => {
  it('CSS reafirma cor nos controlos transparentes sob sun-mode', () => {
    const css = readFileSync(join(root, 'css/styles.css'), 'utf8');
    assert.match(css, /body\.sun-mode button\.info-tip-btn/);
    assert.match(css, /body\.sun-mode \.pro-chip-edit/);
    assert.match(css, /body\.sun-mode \.pro-chip-add/);
    const tipRule = css.slice(css.indexOf('body.sun-mode button.info-tip-btn'));
    assert.match(tipRule.slice(0, 400), /color:\s*var\(--muted\)/);
  });
});

describe('H12 breadcrumb tem nome acessível próprio', () => {
  it('context button não reusa chrome.homeOpen', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    const start = html.indexOf('id="btn-open-home-context"');
    const end = html.indexOf('id="topbar-progress-wrap"');
    const ctx = html.slice(start, end);
    assert.ok(start > 0 && end > start);
    assert.doesNotMatch(ctx, /data-i18n="chrome.homeOpen"/);
    assert.doesNotMatch(ctx, /aria-label=/);
  });

  it('updateAppChrome grava aria-label dinâmico', () => {
    const src = readFileSync(join(root, 'js/app/shell/domShell.js'), 'utf8');
    assert.match(src, /btn-open-home-context[\s\S]*aria-label[\s\S]*abrir lista/);
  });
});

describe('B5 N/A persist falho reverte e avisa', () => {
  it('later com persist ok:false não grava e mostra mensagem de storage', () => {
    const { api, store, nodes, restoreDocument } = setupGuideConfirmHarness();
    try {
      const step = stepsForSession(store.getState().session).find((x) => x.kind === 'measure');
      assert.ok(step);
      const opened = api.guide.openGuideAtStepId(step.id);
      assert.equal(opened.ok, true);
      api.renderGuidePanel();
      nodes['guide-step-view'].dataset.sessionId = store.getState().session.id;
      nodes['guide-step-view'].dataset.measureId = step.id;
      api.persist = () => ({ ok: false });
      api.onNaReasonDom('later');
      const entry = store.getState().session.measures[step.id];
      assert.ok(!entry || entry.status !== 'later');
      assert.match(nodes['measure-msg'].textContent, /Não foi possível gravar/);
    } finally {
      restoreDocument();
    }
  });

  it('absent com persist ok:false não marca N/A', () => {
    const { api, store, nodes, restoreDocument } = setupGuideConfirmHarness();
    try {
      const step = stepsForSession(store.getState().session).find((x) => x.kind === 'measure');
      assert.ok(step);
      api.guide.openGuideAtStepId(step.id);
      api.renderGuidePanel();
      nodes['guide-step-view'].dataset.sessionId = store.getState().session.id;
      nodes['guide-step-view'].dataset.measureId = step.id;
      api.persist = () => ({ ok: false });
      api.onNaReasonDom('absent');
      const entry = store.getState().session.measures[step.id];
      assert.ok(!entry || entry.notApplicable !== true);
      assert.match(nodes['measure-msg'].textContent, /Não foi possível gravar/);
    } finally {
      restoreDocument();
    }
  });
});

describe('H13 Refazer reverte se persist falhar', () => {
  it('medida ok permanece quando persist retorna ok:false', () => {
    const { api, store, nodes, restoreDocument } = setupGuideConfirmHarness();
    try {
      const seeded = recordTripleMeasure(
        store.getState().session,
        'wall_1_length',
        3000,
        3000,
        3000
      ).session;
      store.setState({
        session: { ...seeded, stage: 'guided_measure', currentStepId: 'wall_1_length' },
        stepIndex: stepsForSession(seeded).findIndex((x) => x.id === 'wall_1_length'),
        guideListSubview: 'form',
      });
      api.guide.openGuideAtStepId('wall_1_length');
      api.renderGuidePanel();
      assert.equal(store.getState().session.measures.wall_1_length.asBuiltMm, 3000);
      api.persist = () => ({ ok: false });
      api.onRedoMeasureDom();
      assert.equal(store.getState().session.measures.wall_1_length.asBuiltMm, 3000);
      assert.equal(store.getState().session.measures.wall_1_length.status, 'ok');
      assert.match(nodes['measure-msg'].textContent, /Não foi possível gravar/);
    } finally {
      restoreDocument();
    }
  });
});

describe('H14 aceite de spread reverte se persist falhar', () => {
  it('onAcceptSpread não deixa spreadAccepted só na memória', () => {
    let s = createSession();
    s = recordTripleMeasure(s, 'wall_1_length', 1000, 1000, 1100).session;
    s.measures.wall_1_length = {
      ...s.measures.wall_1_length,
      status: 'recollect',
      needsRecollect: true,
    };
    s.stage = 'guided_measure';
    s.currentStepId = 'wall_1_length';
    const stepIndex = stepsForSession(s).findIndex((x) => x.id === 'wall_1_length');
    const store = createAppStore({ session: s, stepIndex });
    const ctrl = createGuideMeasuresController(store, {
      persist: () => ({ ok: false }),
      $: (id) =>
        id === 'guide-step-view'
          ? { dataset: { sessionId: store.getState().session.id, measureId: 'wall_1_length' } }
          : null,
    });
    const r = ctrl.onAcceptSpread();
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'storage_failed');
    assert.equal(store.getState().session.measures.wall_1_length.status, 'recollect');
    assert.equal(store.getState().session.measures.wall_1_length.spreadAccepted, false);
  });
});

describe('H15 tetos de metadados residual', () => {
  it('customLabel / notas / unmeasured / workName / hydrate cortam', () => {
    const labeled = recordTripleMeasure(
      createSession(),
      'custom_1',
      800,
      800,
      800,
      '',
      'L'.repeat(CUSTOM_LABEL_MAX + 40)
    );
    assert.equal(labeled.session.measures.custom_1.customLabel.length, CUSTOM_LABEL_MAX);
    const noted = patchMeasureMeta(createSession(), 'wall_1_length', {
      notes: 'n'.repeat(MEASURE_NOTES_MAX + 80),
    });
    assert.equal(noted.measures.wall_1_length.notes.length, MEASURE_NOTES_MAX);
    const later = markMeasureLater(createSession(), 'wall_1_length', 'z'.repeat(900));
    assert.ok(later.measures.wall_1_length.notes.length <= MEASURE_NOTES_MAX);
    const unm = markMeasureUnmeasured(
      createSession(),
      'wall_1_length',
      'r'.repeat(UNMEASURED_REASON_MAX + 50),
      'foto 1'
    );
    assert.equal(unm.ok, true);
    assert.equal(unm.session.measures.wall_1_length.unmeasuredReason.length, UNMEASURED_REASON_MAX);
    const giant = hydrateSession({
      ...createSession(),
      workName: 'W'.repeat(WORK_NAME_MAX + 30),
      measures: {
        wall_1_length: {
          id: 'wall_1_length',
          notes: 'n'.repeat(MEASURE_NOTES_MAX + 10),
          customLabel: 'c'.repeat(CUSTOM_LABEL_MAX + 10),
        },
      },
    });
    assert.equal(giant.workName.length, WORK_NAME_MAX);
    assert.equal(giant.measures.wall_1_length.notes.length, MEASURE_NOTES_MAX);
    assert.equal(giant.measures.wall_1_length.customLabel.length, CUSTOM_LABEL_MAX);
    const lib = renameLibraryProject('proj_x', 'P'.repeat(WORK_NAME_MAX + 20), {
      getItem: () =>
        JSON.stringify({
          activeId: null,
          entries: [{ id: 's1', projectId: 'proj_x', projectName: 'old', title: 'A' }],
        }),
      setItem() {},
    });
    const renamed = lib.entries.find((e) => e.id === 's1');
    assert.equal(renamed.projectName.length, WORK_NAME_MAX);
  });

  it('HTML maxlength alinha custom-label e surveyor', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    assert.match(html, /id="custom-label"[\s\S]{0,120}maxlength="160"/);
    assert.match(html, /id="surveyor"[\s\S]{0,80}maxlength="80"/);
  });
});

describe('M10 duplo criar cômodo usa guarda', () => {
  it('dois cliques detail=1 criam um único ambiente', () => {
    const created = [];
    const handler = createNewEnvConfirmHandler({
      busyMs: 300,
      getName: () => 'Cozinha',
      create: (name) => {
        created.push(name);
        return { ok: true, id: 'sess_' + created.length };
      },
      onSuccess: () => {},
    });
    const first = handler.handleClick({ detail: 1 });
    const second = handler.handleClick({ detail: 1 });
    assert.equal(first.ok, true);
    assert.equal(second.skipped, true);
    assert.equal(created.length, 1);
    assert.equal(handler.guard.isBusy(), true);
  });

  it('sucesso não chama clear — a janela busyMs permanece', () => {
    const src = readFileSync(join(root, 'js/app/controllers/newEnvConfirmHandler.js'), 'utf8');
    assert.match(src, /notifyStepShown/);
    assert.match(src, /Do not clear/);
    const shell = readFileSync(join(root, 'js/app/shell/domShell.js'), 'utf8');
    assert.match(shell, /createNewEnvConfirmHandler/);
    assert.doesNotMatch(shell, /newEnvConfirmGuard\.clear\(\)/);
  });
});

describe('M14 sync dirty não resolve B com o PUT sem foto', () => {
  it('caller com includePhoto espera a corrida com JPEG, não o resultado de A', async () => {
    const runs = [];
    /** @type {(() => void) | null} */
    let releaseA = null;
    const gate = createOnlineSyncGate(async ({ includePhoto }) => {
      runs.push(includePhoto);
      if (runs.length === 1) {
        await new Promise((resolve) => {
          releaseA = resolve;
        });
      }
      return { ok: true, includePhoto, run: runs.length };
    });
    const a = gate.syncOnlineNow({ includePhoto: false });
    await Promise.resolve();
    const b = gate.syncOnlineNow({ includePhoto: true });
    let bSettled = false;
    /** @type {any} */
    let bValue;
    const bDone = b.then((v) => {
      bSettled = true;
      bValue = v;
      return v;
    });
    await Promise.resolve();
    assert.equal(runs.length, 1);
    assert.equal(runs[0], false);
    assert.equal(bSettled, false);
    releaseA?.();
    await a;
    await bDone;
    assert.equal(bSettled, true);
    assert.equal(bValue.includePhoto, true);
    assert.equal(runs.length, 2);
    assert.equal(runs[1], true);
    assert.equal((await a).includePhoto, false);
  });
});

describe('M11 modo/voltar ao guia não avançam com persist falho', () => {
  it('onSetGuideViewMode reverte o modo', () => {
    const s = createSession();
    s.guideViewMode = 'pro';
    const store = createAppStore({ session: s, stepIndex: 0 });
    const ctrl = createGuideMeasuresController(store, {
      persist: () => ({ ok: false }),
      $: () => null,
    });
    const r = ctrl.onSetGuideViewMode('list');
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'storage_failed');
    assert.equal(store.getState().session.guideViewMode, 'pro');
  });
});

describe('M12 slope-msg é live region', () => {
  it('HTML declara role=status', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    assert.match(html, /id="slope-msg"[^>]*role="status"/);
  });
});

describe('M13 relatório ilustrado trava reentrância', () => {
  it('onDownloadIllustratedReport usa busy + aria-busy', () => {
    const src = readFileSync(join(root, 'js/app/shell/reviewUi.js'), 'utf8');
    assert.match(src, /reportDownloadBusy/);
    assert.match(src, /aria-busy/);
    assert.match(src, /btn-download-report-pdf/);
  });
});

describe('M15 safeMm de recollect sem as-built é clampado', () => {
  it('hydrate não publica safeMm 5000 com min 100', () => {
    const s = hydrateSession({
      ...createSession(),
      measures: {
        wall_1_length: {
          id: 'wall_1_length',
          status: 'recollect',
          needsRecollect: true,
          asBuiltMm: null,
          minMm: 100,
          reading1: 100,
          reading2: 100,
          reading3: 120,
          safeMm: 5000,
        },
      },
    });
    assert.equal(s.measures.wall_1_length.safeMm, 100);
  });
});

describe('B7 descrição de perfil custom tem teto', () => {
  it('normalizeCustomProfile corta description em 400', () => {
    const n = normalizeCustomProfile({
      id: 'custom_test_desc',
      label: 'X',
      description: 'd'.repeat(900),
      modules: ['core'],
    });
    assert.ok(n);
    assert.equal(n.description.length, 400);
  });
});

describe('B8 modelo Mongo cita DDL vigente', () => {
  it('prose não fala em cinco coleções / DDL 2', () => {
    const md = readFileSync(join(root, 'docs/MODELO-DADOS-MONGODB.md'), 'utf8');
    assert.match(md, /DDL 6/);
    assert.match(md, /nove coleções/);
    assert.doesNotMatch(md, /DDL 2 define validadores para as cinco coleções/);
  });
});
