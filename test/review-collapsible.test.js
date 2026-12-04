// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSession, hydrateSession, recordTripleMeasure } from '../js/domain/session.js';
import {
  collapseAllReviewSections,
  readReviewSectionOpen,
  renderReviewCollapsibleHtml,
  reviewNavigationKey,
  stampReviewNavKey,
  syncReviewInfoPanelSlot,
  wireReviewCollapsibles,
} from '../js/ui/reviewCollapsible.js';
import { renderReviewAlertsPanel } from '../js/ui/reviewView.js';
import { renderTechnicalDiagnosticsPanel } from '../js/ui/reviewPanels.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');
const reviewHtml = html.slice(
  html.indexOf('id="panel-review"'),
  html.indexOf('id="panel-settings"')
);
const PAINEL_FIXTURE = JSON.parse(
  readFileSync(join(__dirname, 'fixtures/painel-tv-suite-2304.json'), 'utf8')
);

describe('Revisão (3 · Revisar) — contrato estático e unitário de seções recolhíveis', () => {
  it('index.html em #panel-review inicia 100% recolhido e sem botão global de expandir/recolher tudo', () => {
    assert.doesNotMatch(
      reviewHtml,
      /<details\b[^>]*\bopen\b/i,
      'nenhum <details> de #panel-review pode iniciar com atributo open no HTML'
    );
    assert.doesNotMatch(
      reviewHtml,
      /expandir tudo|recolher tudo|expand all|collapse all/i,
      'não deve existir botão global de expandir/recolher tudo'
    );

    const expectedSectionKeys = [
      'review-pendencies',
      'photo-evidence-coverage',
      'missing-checklist',
      'trade-completeness',
      'spatial-layout',
      'planning-zones',
      'session-photos-review',
      'interference-panel',
      'opening-square-panel',
      'review-measures-section',
      'element-boxes-section',
      'audit-section',
      'floor-level-section',
      'wall-plumb-section',
      'ceiling-slope-section',
      'review-export-session-section',
      'review-export-pdf-section',
      'review-export-advanced-section',
    ];
    for (const key of expectedSectionKeys) {
      assert.match(
        reviewHtml,
        new RegExp(`data-review-section="${key}"`),
        `seção recolhível ausente em #panel-review: ${key}`
      );
    }
  });

  it('nenhum botão de informação (i) fica aninhado dentro de <summary> em #panel-review', () => {
    const summaries = [...reviewHtml.matchAll(/<summary\b[^>]*>([\s\S]*?)<\/summary>/gi)];
    assert.ok(summaries.length >= 18, 'deve haver cabeçalhos <summary> para todas as seções');
    for (const m of summaries) {
      assert.doesNotMatch(
        m[1],
        /\binfo-tip-btn\b/,
        `botão i não pode ficar dentro de <summary>: ${m[0].slice(0, 120)}`
      );
    }
  });

  it('reviewCollapsible: renderReviewCollapsibleHtml, readReviewSectionOpen e collapseAllReviewSections funcionam sem duplicação', () => {
    const sessionA = createSession();
    const sessionB = createSession();
    const navA = reviewNavigationKey(sessionA);
    const navB = reviewNavigationKey(sessionB);
    assert.notEqual(navA, navB);

    const markup = renderReviewCollapsibleHtml({
      sectionKey: 'sample-sec',
      titleHtml: '<h3>Alertas (3)</h3>',
      metaHtml: '<span class="review-collapsible-meta">Informativos</span>',
      bodyHtml: '<ul><li>Item</li></ul>',
      open: false,
    });
    assert.match(
      markup,
      /<details class="review-collapsible-details" data-review-section="sample-sec">/
    );
    assert.doesNotMatch(markup, /\bopen\b/);
    assert.match(markup, /Alertas \(3\)/);
    assert.match(markup, /Informativos/);

    /** @type {any} */
    const fakeDetails = {
      open: false,
      tagName: 'DETAILS',
      classList: { contains: (c) => c === 'review-collapsible-details' },
      removeAttribute(attr) {
        if (attr === 'open') this.open = false;
      },
    };
    /** @type {Record<string, string>} */
    const dataset = {};
    /** @type {any} */
    const host = {
      dataset,
      querySelector(sel) {
        if (sel === 'details[data-review-section="sample-sec"]') return fakeDetails;
        return null;
      },
      querySelectorAll(sel) {
        if (sel === 'details[open]') return fakeDetails.open ? [fakeDetails] : [];
        if (sel.includes('data-review-nav-key')) return [host];
        return [];
      },
      removeAttribute(attr) {
        if (attr === 'data-review-nav-key') delete dataset.reviewNavKey;
      },
    };

    // Inicial: fechado
    assert.equal(readReviewSectionOpen(host, 'sample-sec', navA), false);
    stampReviewNavKey(host, navA);

    // Usuário abre a seção na mesma sessão/projeto -> preservado
    fakeDetails.open = true;
    assert.equal(readReviewSectionOpen(host, 'sample-sec', navA), true);

    // Troca de sessão -> reseta para fechado
    assert.equal(readReviewSectionOpen(host, 'sample-sec', navB), false);

    // collapseAllReviewSections fecha tudo e limpa chaves de navegação
    stampReviewNavKey(host, navA);
    fakeDetails.open = true;
    collapseAllReviewSections(host);
    assert.equal(fakeDetails.open, false);
    assert.equal(dataset.reviewNavKey, undefined);
  });

  it('syncReviewInfoPanelSlot e wireReviewCollapsibles posicionam o painel i abaixo do cabeçalho aberto ou fechado', () => {
    /** @type {any[]} */
    const bodyChildren = [];
    /** @type {any} */
    const panel = { id: 'info-test', parentElement: null };
    /** @type {any} */
    const body = {
      prepend(el) {
        el.parentElement = body;
        bodyChildren.unshift(el);
      },
    };
    /** @type {any} */
    const details = {
      tagName: 'DETAILS',
      open: false,
      classList: { contains: (c) => c === 'review-collapsible-details' },
      querySelector: (sel) => (sel === '.review-collapsible-body' ? body : null),
      closest: null,
    };
    /** @type {any} */
    let sectionRef = null;
    /** @type {any} */
    const infoBtn = {
      tagName: 'BUTTON',
      classList: { contains: (c) => c === 'review-collapsible-info-btn' },
      getAttribute: (k) => (k === 'aria-controls' ? 'info-test' : null),
      after(el) {
        el.parentElement = sectionRef;
      },
    };
    /** @type {Record<string, Function>} */
    const listeners = {};
    /** @type {Record<string, string>} */
    const rootAttrs = {};
    sectionRef = {
      children: [details, infoBtn, panel],
      ownerDocument: {
        getElementById: (id) => (id === 'info-test' ? panel : null),
      },
      querySelectorAll: (sel) => (sel === '.review-collapsible' ? [sectionRef] : []),
      getAttribute: (k) => rootAttrs[k] ?? null,
      setAttribute: (k, v) => {
        rootAttrs[k] = v;
      },
      addEventListener: (type, fn) => {
        listeners[type] = fn;
      },
    };
    panel.parentElement = sectionRef;
    details.closest = (sel) => (sel === '.review-collapsible' ? sectionRef : null);

    wireReviewCollapsibles(sectionRef);
    assert.equal(panel.parentElement, sectionRef);

    details.open = true;
    listeners.toggle({ target: details });
    assert.equal(panel.parentElement, body);

    details.open = false;
    syncReviewInfoPanelSlot(sectionRef);
    assert.equal(panel.parentElement, sectionRef);
  });

  it('renderReviewAlertsPanel e renderTechnicalDiagnosticsPanel iniciam recolhidos e preservam open em re-render da mesma sessão', () => {
    let session = hydrateSession(PAINEL_FIXTURE);
    const pid = session.activeProjectId;
    session = recordTripleMeasure(
      session,
      `target_${pid}::diagonal_a`,
      3482,
      3482,
      3476,
      '',
      undefined,
      { instrument: 'd9' }
    ).session;

    // Mock DOM leve para testar renderReviewAlertsPanel e renderTechnicalDiagnosticsPanel
    const makeHost = (id) => {
      /** @type {Record<string, string>} */
      const dataset = {};
      /** @type {Record<string, boolean>} */
      const openState = {};
      return {
        id,
        hidden: false,
        className: '',
        innerHTML: '',
        dataset,
        ownerDocument: {
          createElement(tag) {
            return {
              tagName: tag.toUpperCase(),
              className: '',
              type: '',
              textContent: '',
              innerHTML: '',
              dataset: {},
              children: /** @type {any[]} */ ([]),
              appendChild(c) {
                this.children.push(c);
              },
              addEventListener() {},
              setAttribute() {},
            };
          },
        },
        setAttribute() {},
        querySelector(sel) {
          if (sel === '#review-alerts-list') {
            return {
              children: [],
              appendChild(c) {
                this.children.push(c);
              },
            };
          }
          const m = sel.match(/details\[data-review-section="([^"]+)"\]/);
          if (m && this.innerHTML.includes(`data-review-section="${m[1]}"`)) {
            return { open: Boolean(openState[m[1]]) };
          }
          return null;
        },
        _setOpen(key, val) {
          openState[key] = val;
        },
      };
    };

    const alertsHost = makeHost('review-alerts');
    const diagHost = makeHost('technical-diagnostics-review');
    const anchor = { ownerDocument: alertsHost.ownerDocument, before() {}, after() {} };
    const $ = (id) => {
      if (id === 'review-alerts') return /** @type {any} */ (alertsHost);
      if (id === 'technical-diagnostics-review') return /** @type {any} */ (diagHost);
      if (id === 'review-pendencies' || id === 'missing-checklist')
        return /** @type {any} */ (anchor);
      return null;
    };

    const steps = [
      { id: `target_${pid}::diagonal_a`, title: 'Diagonal A', required: false },
      { id: `target_${pid}::plumb`, title: 'Desaprumo', required: false },
    ];
    renderReviewAlertsPanel($, session, steps, {
      escapeHtml: (s) => String(s ?? ''),
      fmt: (n) => `${n} mm`,
    });
    assert.match(alertsHost.innerHTML, /Alertas \(2\)/);
    assert.doesNotMatch(alertsHost.innerHTML, /<details[^>]*\bopen\b/);

    // Simula usuário abrindo Alertas e disparando ação interna na mesma sessão
    alertsHost._setOpen('review-alerts', true);
    renderReviewAlertsPanel($, session, steps, {
      escapeHtml: (s) => String(s ?? ''),
      fmt: (n) => `${n} mm`,
    });
    assert.match(
      alertsHost.innerHTML,
      /<details[^>]*data-review-section="review-alerts"[^>]*\bopen\b/
    );

    // Diagnóstico técnico: Envelopes e Achados iniciam recolhidos e preservam open
    renderTechnicalDiagnosticsPanel($, session, steps, {
      escapeHtml: (s) => String(s ?? ''),
      fmt: (n) => `${n} mm`,
    });
    assert.doesNotMatch(diagHost.innerHTML, /<details[^>]*\bopen\b/);
    assert.match(diagHost.innerHTML, /data-review-section="diag-envelopes"/);
    assert.match(diagHost.innerHTML, /data-review-section="diag-findings"/);

    diagHost._setOpen('diag-findings', true);
    renderTechnicalDiagnosticsPanel($, session, steps, {
      escapeHtml: (s) => String(s ?? ''),
      fmt: (n) => `${n} mm`,
    });
    assert.match(
      diagHost.innerHTML,
      /<details[^>]*data-review-section="diag-findings"[^>]*\bopen\b/
    );
    assert.doesNotMatch(
      diagHost.innerHTML,
      /<details[^>]*data-review-section="diag-envelopes"[^>]*\bopen\b/
    );
  });
});
