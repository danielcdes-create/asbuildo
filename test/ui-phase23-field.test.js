/**
 * Fase 2–3 UI/UX — captura, mapa, pendências, expert, later.
 * Exercita funções shipped (sem reimplementar UI no teste).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  createSession,
  recordTripleMeasure,
  markMeasureAbsent,
  isMeasureResolved,
  markMeasureLater,
  setMeasureInstrument,
} from '../js/domain/session.js';
import {
  previewLiveTriple,
  classifyPointMapState,
  pointMapStateClass,
  listReviewPendencies,
  groupMeasureStepsBySection,
  naReasonNote,
} from '../js/domain/measureField.js';
import { finalizeTriple } from '../js/domain/consensus.js';
import { createProjectSettings } from '../js/domain/settings.js';
import {
  isExpertModeEnabled,
  setExpertModeEnabled,
  isWakeLockPreferred,
  setWakeLockPreferred,
  hasOnboardingCompleted,
  markOnboardingCompleted,
} from '../js/domain/fieldPrefs.js';
import { renderLiveMeasurePreview } from '../js/ui/guideView.js';
import { renderReviewPendenciesPanel } from '../js/ui/reviewView.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');
const css = readFileSync(join(root, 'css/styles.css'), 'utf8');
const guideView = readFileSync(join(root, 'js/ui/guideView.js'), 'utf8');
const guideHandlers = readFileSync(join(root, 'js/app/shell/guideHandlers.js'), 'utf8');
const domShell = readFileSync(join(root, 'js/app/shell/domShell.js'), 'utf8');

describe('Fase 2 — preview spread + valor pré-confirm (finalizeTriple real)', () => {
  it('previewLiveTriple com 2 leituras: spread e tolerância', () => {
    const settings = createProjectSettings({ unit: 'mm', toleranceMm: 5 });
    const prev = previewLiveTriple('3412', '3415', '', settings, 5);
    assert.equal(prev.filledCount, 2);
    assert.equal(prev.spreadMm, 3);
    assert.equal(prev.withinTolerance, true);
    assert.equal(prev.registeredMm, null);
  });

  it('previewLiveTriple com 3 leituras usa finalizeTriple (média / recoleta)', () => {
    const settings = createProjectSettings({ unit: 'mm', toleranceMm: 5 });
    const ok = previewLiveTriple('1000', '1001', '999', settings, 5);
    assert.equal(ok.filledCount, 3);
    assert.equal(ok.ok, true);
    assert.ok(ok.registeredMm != null);
    const direct = finalizeTriple(1000, 1001, 999, 5);
    assert.equal(ok.registeredMm, direct.asBuiltMm);

    const bad = previewLiveTriple('1000', '1000', '1020', settings, 5);
    assert.equal(bad.needsRecollect, true);
    assert.equal(bad.withinTolerance, false);
    assert.ok(bad.spreadMm != null && bad.spreadMm > 5);

    const tape = previewLiveTriple('3000', '3008', '3004', settings, 15);
    assert.equal(tape.ok, true);
    assert.equal(tape.needsRecollect, false);
    const laserSame = previewLiveTriple('3000', '3008', '3004', settings, 5);
    assert.equal(laserSame.needsRecollect, true);
  });

  it('renderLiveMeasurePreview atualiza DOM shipped', () => {
    /** @type {Record<string, any>} */
    const nodes = {
      'live-measure-preview': {
        classList: {
          _h: true,
          add(c) {
            if (c === 'hidden') this._h = true;
          },
          remove(c) {
            if (c === 'hidden') this._h = false;
          },
          contains(c) {
            return c === 'hidden' ? this._h : false;
          },
        },
      },
      'live-spread': { textContent: '', className: '' },
      'live-registered': { textContent: '' },
      'live-method': { textContent: '' },
      r1: { classList: { add() {}, remove() {} } },
      r2: { classList: { add() {}, remove() {} } },
      r3: { classList: { add() {}, remove() {} } },
    };
    const $ = (id) => nodes[id] || null;
    renderLiveMeasurePreview($, {
      r1: '800',
      r2: '801',
      r3: '799',
      settings: createProjectSettings({ unit: 'mm' }),
      toleranceMm: 5,
      fmt: (mm) => `${mm} mm`,
    });
    assert.equal(nodes['live-measure-preview'].classList.contains('hidden'), false);
    assert.match(nodes['live-spread'].textContent, /spread/i);
    assert.match(nodes['live-registered'].textContent, /Valor calculado/);

    renderLiveMeasurePreview($, {
      r1: '1000',
      r2: '1000',
      r3: '1020',
      settings: createProjectSettings({ unit: 'mm' }),
      toleranceMm: 5,
      fmt: (mm) => `${mm} mm`,
    });
    assert.match(nodes['live-registered'].textContent, /Valor provisório/);
    assert.doesNotMatch(nodes['live-registered'].textContent, /Valor registrado/);
  });
});

describe('Fase 2 — medir depois não conta como concluído', () => {
  it('markMeasureLater + isMeasureResolved', () => {
    let s = createSession();
    s = markMeasureLater(s, 'wall_1_length', 'Medir depois');
    assert.equal(s.measures.wall_1_length.status, 'later');
    assert.equal(isMeasureResolved(s.measures.wall_1_length), false);
    s = recordTripleMeasure(s, 'wall_1_length', 4000, 4000, 4000).session;
    assert.equal(isMeasureResolved(s.measures.wall_1_length), true);
    assert.notEqual(s.measures.wall_1_length.status, 'later');
  });

  it('N/A (ausente) continua resolvido; later não', () => {
    let s = createSession();
    s = markMeasureAbsent(s, 'door_1_width', 'Não existe');
    assert.equal(isMeasureResolved(s.measures.door_1_width), true);
    s = markMeasureLater(s, 'window_1_width');
    assert.equal(isMeasureResolved(s.measures.window_1_width), false);
  });
});

describe('Fase 2 — mapa de pontos com estados', () => {
  it('classifyPointMapState cobre estados do spec', () => {
    assert.equal(classifyPointMapState(null), 'pending');
    assert.equal(classifyPointMapState({}, { isCurrent: true }), 'current');
    assert.equal(
      classifyPointMapState({ asBuiltMm: 100, needsRecollect: false, status: 'ok' }),
      'done'
    );
    assert.equal(classifyPointMapState({ needsRecollect: true, status: 'recollect' }), 'recollect');
    assert.equal(classifyPointMapState({ notApplicable: true, status: 'absent' }), 'na');
    assert.equal(classifyPointMapState({ status: 'later', measureLater: true }), 'later');
  });

  it('pointMapStateClass usa tokens de estado', () => {
    assert.equal(pointMapStateClass('done'), 'point-state-ok');
    assert.equal(pointMapStateClass('recollect'), 'point-state-warn');
    assert.equal(pointMapStateClass('na'), 'point-state-na');
    assert.equal(pointMapStateClass('later'), 'point-state-later');
    assert.equal(pointMapStateClass('current'), 'point-state-active');
    assert.match(css, /--state-ok/);
    assert.match(css, /--state-warn/);
    assert.match(css, /--state-danger/);
    assert.match(css, /\.point-state-later/);
  });

  it('groupMeasureStepsBySection agrupa por section', () => {
    const groups = groupMeasureStepsBySection([
      { id: 'a', section: 'Paredes', title: 'P1' },
      { id: 'b', section: 'Paredes', title: 'P2' },
      { id: 'c', section: 'Alturas', title: 'H1' },
    ]);
    assert.equal(groups.length, 2);
    assert.equal(groups[0].start, 1);
    assert.equal(groups[0].end, 2);
    assert.equal(groups[1].section, 'Alturas');
  });

  it('guideView usa classifyPointMapState no mapa', () => {
    assert.match(guideView, /classifyPointMapState/);
    assert.match(guideView, /pointMapStateClass/);
    assert.match(guideView, /groupMeasureStepsBySection/);
  });
});

describe('Fase 2 — HTML ergonomia (barra, foto, N/A)', () => {
  it('barra fixa inferior + Tirar foto / Galeria + N/A motivos', () => {
    assert.match(html, /id="field-action-bar"/);
    assert.match(html, /id="btn-field-confirm"/);
    assert.match(html, /id="btn-step-photo-camera"/);
    assert.match(html, /id="btn-step-photo-gallery"/);
    assert.match(html, /id="step-photo-input-gallery"/);
    assert.match(html, /data-na-reason="later"/);
    assert.match(html, /id="live-measure-preview"/);
    assert.match(html, /id="instrument-row"/);
    assert.match(css, /\.field-action-bar/);
    assert.match(css, /min-height:\s*56px/);
    assert.match(domShell, /btn-field-confirm/);
    assert.match(domShell, /btn-step-photo-camera/);
    assert.match(guideHandlers, /onFieldConfirmDom|onNaReasonDom/);
  });
});

describe('Fase 3 — revisão por pendências + expert + prefs', () => {
  it('listReviewPendencies prioriza recollect / later / missing', () => {
    let s = createSession();
    s = {
      ...s,
      measures: {
        wall_1_length: {
          id: 'wall_1_length',
          needsRecollect: true,
          status: 'recollect',
          asBuiltMm: null,
        },
        wall_2_length: { id: 'wall_2_length', status: 'later', measureLater: true },
        // missing wall_3
      },
    };
    const steps = [
      { id: 'wall_1_length', title: 'P1', required: true, section: 'Paredes' },
      { id: 'wall_2_length', title: 'P2', required: true, section: 'Paredes' },
      { id: 'wall_3_length', title: 'P3', required: true, section: 'Paredes' },
      { id: 'wall_4_length', title: 'P4', required: true, section: 'Paredes' },
    ];
    // wall_4 sem entry = missing
    const pend = listReviewPendencies(s, steps);
    assert.ok(pend.some((p) => p.kind === 'recollect' && p.id === 'wall_1_length'));
    assert.ok(pend.some((p) => p.kind === 'later' && p.id === 'wall_2_length'));
    assert.ok(pend.some((p) => p.kind === 'missing' && p.id === 'wall_3_length'));
    assert.equal(pend[0].kind, 'recollect');
  });

  it('renderReviewPendenciesPanel monta lista com deep-link data-step-id', () => {
    /** @type {any[]} */
    const clicks = [];
    /** @type {Record<string, any>} */
    const nodes = {
      'review-pendencies-list': {
        innerHTML: '',
        children: /** @type {any[]} */ ([]),
        appendChild(el) {
          this.children.push(el);
        },
      },
      'review-pendencies-summary': { textContent: '', classList: { toggle() {} } },
    };
    // minimal DOM-ish list item
    globalThis.document = {
      createElement(tag) {
        const el = {
          tagName: tag,
          type: '',
          dataset: {},
          innerHTML: '',
          textContent: '',
          children: [],
          appendChild(c) {
            this.children.push(c);
          },
          addEventListener(type, fn) {
            this._click = fn;
          },
          click() {
            this._click?.();
          },
        };
        return el;
      },
    };
    const $ = (id) => nodes[id] || null;
    let s = createSession();
    s = markMeasureLater(s, 'wall_1_length');
    renderReviewPendenciesPanel(
      $,
      s,
      [{ id: 'wall_1_length', title: 'Parede 1', required: true, section: 'Paredes' }],
      {
        escapeHtml: (x) => String(x),
        openGuideAtStepId: (id) => clicks.push(id),
      }
    );
    assert.match(nodes['review-pendencies-summary'].textContent, /1 pendência/);
    assert.match(nodes['review-pendencies-summary'].textContent, /Nenhuma medida coletada/);
    assert.equal(nodes['review-pendencies-list'].children.length, 1);
    const btn = nodes['review-pendencies-list'].children[0].children[0];
    btn.click();
    assert.deepEqual(clicks, ['wall_1_length']);
    delete globalThis.document;
  });

  it('renderReviewPendenciesPanel com >5 pendências: 5 + botão "Ver todas" (F3.1 novatos)', () => {
    /** @type {Record<string, any>} */
    const nodes = {
      'review-pendencies-list': {
        innerHTML: '',
        children: /** @type {any[]} */ ([]),
        appendChild(el) {
          this.children.push(el);
        },
      },
      'review-pendencies-summary': { textContent: '', classList: { toggle() {} } },
    };
    globalThis.document = {
      createElement(tag) {
        const el = {
          tagName: tag,
          type: '',
          className: '',
          dataset: {},
          innerHTML: '',
          textContent: '',
          children: [],
          appendChild(c) {
            this.children.push(c);
          },
          addEventListener(type, fn) {
            this._click = fn;
          },
          click() {
            this._click?.();
          },
        };
        return el;
      },
      getElementById() {
        return null;
      },
    };
    const $ = (id) => nodes[id] || null;
    let s = createSession();
    const stepIds = [1, 2, 3, 4]
      .map((n) => `wall_${n}_length`)
      .concat(['width_1', 'diagonal_1', 'diagonal_2']);
    for (const id of stepIds) s = markMeasureLater(s, id);
    renderReviewPendenciesPanel(
      $,
      s,
      stepIds.map((id) => ({ id, title: id, required: true, section: 'A' })),
      { escapeHtml: (x) => String(x) }
    );
    assert.match(nodes['review-pendencies-summary'].textContent, /7 pendências/);
    assert.match(nodes['review-pendencies-summary'].textContent, /Nenhuma medida coletada/);
    // 5 pendências + 1 botão "Ver todas as 7 pendências"
    assert.equal(nodes['review-pendencies-list'].children.length, 6);
    const seeAll = nodes['review-pendencies-list'].children[5].children[0];
    assert.match(seeAll.textContent, /Ver todas as 7 pendências/);
    // Clicar não lança mesmo sem #missing-checklist no DOM mockado.
    seeAll.click();
    delete globalThis.document;
  });

  it('renderReviewPendenciesPanel Pro vazio não anuncia coleta concluída ou pendências fictícias', () => {
    for (const locale of ['pt-BR', 'en-US']) {
      const nodes = {
        'review-pendencies-list': {
          innerHTML: '',
          children: [],
        },
        'review-pendencies-summary': { textContent: '', classList: { toggle() {} } },
      };
      const session = { ...createSession({ settings: { locale } }), guideViewMode: 'pro' };
      renderReviewPendenciesPanel((id) => nodes[id] || null, session, [], {
        escapeHtml: (text) => String(text),
      });
      assert.match(
        nodes['review-pendencies-summary'].textContent,
        locale === 'en-US' ? /No measurements collected/ : /Nenhuma medida coletada/
      );
      assert.doesNotMatch(
        nodes['review-pendencies-summary'].textContent,
        /coleta completa|coleta concluída|Nenhuma pendência|complete collection|acquisition complete|No pending|\d+ (pendência|pending item)/i
      );
      assert.equal(nodes['review-pendencies-list'].children.length, 0);
    }
  });

  it('HTML revisão + expert + wake lock + storage meter + offline', () => {
    assert.match(html, /id="review-pendencies"/);
    assert.match(html, /id="cfg-expert-mode"/);
    assert.match(html, /id="cfg-wake-lock"/);
    assert.match(html, /id="storage-meter"/);
    assert.match(html, /id="offline-banner"/);
    assert.match(html, /btn-step-understand|Entender melhor/);
    assert.match(domShell, /setExpertModeEnabled|cfg-expert-mode/);
    assert.match(domShell, /setWakeLockPreferred|cfg-wake-lock/);
    assert.match(domShell, /renderStorageMeter|storage-meter/);
    assert.match(domShell, /syncOfflineBanner|offline-banner/);
  });

  it('fieldPrefs expert/wake em storage mock', () => {
    /** @type {Record<string, string>} */
    const mem = {};
    const store = {
      getItem: (k) => mem[k] ?? null,
      setItem: (k, v) => {
        mem[k] = String(v);
      },
      removeItem: (k) => {
        delete mem[k];
      },
    };
    assert.equal(isExpertModeEnabled(store), false);
    setExpertModeEnabled(true, store);
    assert.equal(isExpertModeEnabled(store), true);
    setWakeLockPreferred(true, store);
    assert.equal(isWakeLockPreferred(store), true);
  });

  it('fieldPrefs onboarding: flag 1× por navegador (§12 da UX spec)', () => {
    /** @type {Record<string, string>} */
    const mem = {};
    const store = {
      getItem: (k) => mem[k] ?? null,
      setItem: (k, v) => {
        mem[k] = String(v);
      },
      removeItem: (k) => {
        delete mem[k];
      },
    };
    assert.equal(hasOnboardingCompleted(store), false);
    markOnboardingCompleted(store);
    assert.equal(hasOnboardingCompleted(store), true);
  });

  it('setMeasureInstrument grava no entry', () => {
    let s = createSession();
    s = setMeasureInstrument(s, 'wall_1_length', 'd9');
    assert.equal(s.measures.wall_1_length.instrument, 'd9');
  });

  it('naReasonNote localiza', () => {
    assert.match(naReasonNote('later', 'pt-BR'), /depois/i);
    assert.match(naReasonNote('absent', 'en-US'), /exist/i);
  });
});

describe('Fase 1 regressão estrutural (cert)', () => {
  it('Ajustes + chip + sem Salvar anotação + progresso Concluídos no source', () => {
    assert.match(html, /id="panel-settings"/);
    assert.match(html, /id="standards-chip"/);
    assert.doesNotMatch(html, /Salvar anotação/);
    assert.doesNotMatch(html, /id="btn-save-note"/);
    const intake = html.slice(html.indexOf('id="panel-intake"'), html.indexOf('id="panel-guide"'));
    assert.doesNotMatch(intake, /id="cfg-unit"/);
    assert.match(guideHandlers, /btn-to-review[\s\S]{0,80}remove\(\s*['"]hidden['"]\s*\)/);
  });
});
