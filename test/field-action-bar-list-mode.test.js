/**
 * Regressão skeptic Fase 2/3: barra de polegar não pode ficar ativa no menu
 * da Lista livre (form oculto) — Confirmar/‹/› não devem gravar/avançar.
 * Drive o path shipped: createGuideHandlers → renderGuidePanel.
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
  setGuideViewMode,
  setBasicDescription,
  setWidePhoto,
} from '../js/domain/session.js';
import { createAppStore } from '../js/app/store.js';
import { createGuideHandlers } from '../js/app/shell/guideHandlers.js';
import { createGuideMeasuresController } from '../js/app/controllers/guideMeasuresController.js';
import { createIntakeDraftController } from '../js/app/controllers/intakeDraftController.js';

const SAFE_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/**
 * @param {Record<string, any>} nodes
 */
function make$(nodes) {
  return (id) => nodes[id] || null;
}

/**
 * @param {string} id
 * @param {Record<string, any>} [extra]
 */
function el(id, extra = {}) {
  const classes = new Set();
  const attrs = /** @type {Record<string, string>} */ ({});
  return {
    id,
    dataset: {},
    textContent: '',
    value: '',
    disabled: false,
    style: {},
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
      _has: (c) => classes.has(c),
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
    focus() {},
    ...extra,
    _classes: classes,
    _attrs: attrs,
  };
}

describe('field-action-bar vs Lista livre (path renderGuidePanel)', () => {
  /** @type {any} */
  let prevDocument;

  beforeEach(() => {
    prevDocument = globalThis.document;
    // renderFreeGuideList / guideView tocam document ocasionalmente
    globalThis.document = {
      addEventListener() {},
      removeEventListener() {},
      body: {
        classList: {
          toggle() {},
          contains() {
            return false;
          },
        },
      },
      createElement(tag) {
        const node = el(`el-${tag}`);
        node.dataset = {};
        node.type = '';
        return node;
      },
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      },
    };
  });

  afterEach(() => {
    globalThis.document = prevDocument;
  });

  function setupHandlers(sessionOverrides = {}) {
    let session = createSession({ profileId: 'essential' });
    session = setBasicDescription(session, 'Cozinha teste barra');
    session = setWidePhoto(session, SAFE_PNG, 't.png');
    session = setGuideViewMode(session, 'list');
    session = { ...session, stage: 'guided_measure', ...sessionOverrides };
    const store = createAppStore({
      session,
      stepIndex: 0,
      guideListSubview: 'menu',
    });
    const nodes = {
      'field-action-bar': el('field-action-bar'),
      'free-guide-list': el('free-guide-list'),
      'guide-step-view': el('guide-step-view'),
      'btn-guide-mode-wizard': el('btn-guide-mode-wizard'),
      'btn-guide-mode-list': el('btn-guide-mode-list'),
      'btn-prev': el('btn-prev'),
      'btn-next': el('btn-next'),
      'btn-back-to-list': el('btn-back-to-list'),
      'btn-advance-sequence': el('btn-advance-sequence'),
      'btn-to-review': el('btn-to-review'),
      'progress-label': el('progress-label'),
      'progress-bar': el('progress-bar', { style: { width: '' } }),
      'progress-bar-wrap': el('progress-bar-wrap'),
      'progress-live': el('progress-live'),
      'measure-form': el('measure-form'),
      'note-form': el('note-form'),
      'step-section': el('step-section'),
      'step-title': el('step-title'),
      'step-counter': el('step-counter'),
      'btn-step-info': el('btn-step-info'),
      'info-step-didactic': el('info-step-didactic'),
      'step-how': el('step-how'),
      'step-why': el('step-why'),
      'step-tool': el('step-tool'),
      'btn-step-understand': el('btn-step-understand'),
      'step-didactic-extra': el('step-didactic-extra'),
      'step-nav': el('step-nav'),
      'point-map-sections': el('point-map-sections'),
      r1: el('r1', { value: '' }),
      r2: el('r2', { value: '' }),
      r3: el('r3', { value: '' }),
      'live-measure-preview': el('live-measure-preview'),
      'live-spread': el('live-spread'),
      'live-registered': el('live-registered'),
      'live-method': el('live-method'),
      'final-box': el('final-box'),
      'measure-msg': el('measure-msg'),
      'btn-field-confirm': el('btn-field-confirm'),
      'btn-field-prev': el('btn-field-prev'),
      'btn-field-next': el('btn-field-next'),
      'unit-legend-guide': el('unit-legend-guide'),
      'measure-role-label': el('measure-role-label'),
      'label-r1': el('label-r1'),
      'label-r2': el('label-r2'),
      'label-r3': el('label-r3'),
      'hint-r1': el('hint-r1'),
      'hint-r2': el('hint-r2'),
      'hint-r3': el('hint-r3'),
      'spatial-sample-hint': el('spatial-sample-hint'),
      'readings-unit-label': el('readings-unit-label'),
      'panel-guide': el('panel-guide'),
      'custom-label-wrap': el('custom-label-wrap'),
      'face-wrap': el('face-wrap'),
      'btn-clear-na': el('btn-clear-na'),
      'btn-measure-na': el('btn-measure-na'),
      'na-reason-chips': el('na-reason-chips'),
      'inst-d9': el('inst-d9'),
      'inst-tape': el('inst-tape'),
      'step-image-wrap': el('step-image-wrap'),
      'step-image': el('step-image'),
      'step-image-caption': el('step-image-caption'),
      'guide-survey-sketch-wrap': el('guide-survey-sketch-wrap'),
      'guide-survey-sketch': el('guide-survey-sketch'),
      'suggest-l-panel': el('suggest-l-panel'),
      'floor-pair-preview': el('floor-pair-preview'),
      'glossary-guide': el('glossary-guide'),
      'free-notes': el('free-notes', { value: '' }),
      'measure-notes': el('measure-notes', { value: '' }),
      'design-mm': el('design-mm', { value: '' }),
    };
    // step-nav precisa de appendChild
    nodes['step-nav'].appendChild = function appendChild(child) {
      this._kids = this._kids || [];
      this._kids.push(child);
    };
    nodes['step-nav'].innerHTML = '';
    nodes['point-map-sections'].appendChild = function appendChild(child) {
      this._kids = this._kids || [];
      this._kids.push(child);
    };

    const $ = make$(nodes);
    const guide = createGuideMeasuresController(store, {
      $: $,
      persist: () => ({ ok: true }),
    });
    const intakeDraft = createIntakeDraftController(store, {
      $: $,
      persist: () => ({ ok: true }),
    });
    /** @type {any} */
    const api = {
      $,
      store,
      guide,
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
    return { api, store, nodes, $ };
  }

  it('list + menu: field-action-bar hidden; onFieldConfirmDom no-op', () => {
    const { api, store, nodes } = setupHandlers();
    assert.equal(store.getState().session.guideViewMode, 'list');
    assert.equal(store.getState().guideListSubview, 'menu');

    api.renderGuidePanel();

    assert.equal(
      nodes['field-action-bar'].classList.contains('hidden'),
      true,
      'barra deve estar hidden no menu da Lista livre'
    );
    assert.equal(nodes['field-action-bar'].hasAttribute('hidden'), true);
    assert.equal(api.isFreeListMenuShowing(), true);

    const stepBefore = store.getState().stepIndex;
    const measuresBefore = JSON.stringify(store.getState().session.measures);
    // Confirmar não deve avançar nem gravar no menu
    api.onFieldConfirmDom();
    assert.equal(store.getState().stepIndex, stepBefore);
    assert.equal(JSON.stringify(store.getState().session.measures), measuresBefore);
  });

  it('list + form em measure step: field-action-bar visível', () => {
    const { api, store, nodes } = setupHandlers();
    // Abre um ponto de medida real do escopo essential
    const r = api.guide.openGuideAtStepId('wall_1_length');
    assert.equal(r.ok, true);
    store.setState({ guideListSubview: 'form' });

    api.renderGuidePanel();

    assert.equal(api.isFreeListMenuShowing(), false);
    assert.equal(
      nodes['field-action-bar'].classList.contains('hidden'),
      false,
      'barra deve aparecer com formulário de medida aberto (lista+form)'
    );
    assert.equal(nodes['measure-form'].classList.contains('hidden'), false);
  });

  it('wizard measure: field-action-bar visível', () => {
    const { api, store, nodes } = setupHandlers();
    store.setState({
      session: setGuideViewMode(store.getState().session, 'wizard'),
      guideListSubview: 'menu',
    });
    // forçar um measure step no índice
    const opened = api.guide.openGuideAtStepId('wall_1_length');
    assert.equal(opened.ok, true);

    api.renderGuidePanel();

    assert.equal(
      nodes['field-action-bar'].classList.contains('hidden'),
      false,
      'wizard + measure → barra visível'
    );
  });

  it('Lista livre e Guiado: parede espacial mostra Ponto 1–3, banner e avançar', () => {
    const { api, store, nodes } = setupHandlers();
    const opened = api.guide.openGuideAtStepId('wall_1_length');
    assert.equal(opened.ok, true);
    api.renderGuidePanel();

    assert.match(nodes['label-r1'].textContent, /Base \(NPA|Ponto 1/);
    assert.match(nodes['label-r2'].textContent, /Meio \(bancada\)|Ponto 2/);
    assert.match(nodes['label-r3'].textContent, /Alto \(aéreos\)|Ponto 3/);
    assert.equal(nodes['info-step-didactic'].classList.contains('hidden'), true);
    assert.match(nodes['spatial-sample-hint'].textContent, /móveis planejados|apertado/i);
    assert.match(nodes['step-how'].innerHTML, /3 alturas|pontos distintos|NPA/i);
    nodes['info-step-didactic'].classList.remove('hidden');
    nodes['info-step-didactic'].removeAttribute('hidden');
    assert.equal(nodes['spatial-sample-hint'].classList.contains('hidden'), false);
    assert.equal(nodes['btn-advance-sequence'].classList.contains('hidden'), false);
    assert.match(nodes['btn-advance-sequence'].textContent, /Próxima da lista/);

    store.setState({
      session: setGuideViewMode(store.getState().session, 'wizard'),
    });
    api.guide.openGuideAtStepId('wall_1_length');
    api.renderGuidePanel();
    assert.match(nodes['label-r1'].textContent, /Base \(NPA|Ponto 1/);
    assert.equal(nodes['info-step-didactic'].classList.contains('hidden'), true);
    assert.match(nodes['step-how'].innerHTML, /3 alturas|pontos distintos|NPA/i);
    // Guiado já tem Anterior/Próxima — o par Voltar/Avançar da lista some.
    assert.equal(nodes['btn-advance-sequence'].classList.contains('hidden'), true);
  });

  it('Lista livre: Confirmar avança à próxima coleta (não volta ao menu)', () => {
    const { api, store, nodes } = setupHandlers();
    api.guide.openGuideAtStepId('wall_1_length');
    api.renderGuidePanel();
    nodes.r1.value = '3000';
    nodes.r2.value = '3000';
    nodes.r3.value = '3000';
    api.onFieldConfirmDom();
    assert.equal(store.getState().guideListSubview, 'form');
    const nextId = store.getState().session.currentStepId;
    assert.ok(nextId);
    assert.notEqual(nextId, 'wall_1_length');
  });
});
