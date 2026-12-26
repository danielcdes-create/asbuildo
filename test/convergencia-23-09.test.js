/**
 * K01–K03 da auditoria de convergência de 23/09.
 * Chama as funções enviadas: criticalTreatmentSize, computeZoneFit,
 * recordTripleMeasure, exportHumanReport, formatSafeReadingLine,
 * renderReviewStage, renderHelpContent, evaluateRectangleDiagonalHypothesis.
 */
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, recordTripleMeasure } from '../js/domain/session.js';
import { exportHumanReport, formatSafeReadingLine } from '../js/domain/export.js';
import { t } from '../js/domain/i18n.js';
import {
  addSurveyProject,
  projectMeasureId,
  projectSteps,
  updateSurveyProject,
} from '../js/domain/surveyProjects.js';
import { criticalTreatmentSize } from '../js/domain/openingControl.js';
import { computeZoneFit, createPlanningZone } from '../js/domain/planningZones.js';
import { evaluateRectangleDiagonalHypothesis } from '../js/domain/validationEngine.js';
import { renderHelpContent } from '../js/ui/helpView.js';
import { renderReviewStage } from '../js/ui/reviewView.js';

function measure(session, id, a, b = a, c = a) {
  return recordTripleMeasure(session, id, a, b, c).session;
}

function blindProject(session) {
  return session.surveyProjects.find((row) => row.kind === 'blind');
}

describe('K01 largura fora do vão e no teto', () => {
  it('recolhimento ausente não vira 0 mm nem folga de 150', () => {
    let s = addSurveyProject(createSession(), { name: 'Persiana', kind: 'blind' });
    s = measure(s, projectMeasureId(blindProject(s), 'width_1'), 900);
    s = measure(s, projectMeasureId(blindProject(s), 'width_2'), 800);
    s = updateSurveyProject(s, { mounting: 'outside' });
    const none = criticalTreatmentSize(s, blindProject(s));
    assert.equal(none.widthMm, null);
    assert.equal(none.retractionLeftMm, null);
    assert.equal(none.retractionRightMm, null);
    assert.notEqual(none.widthMm, 800);
    const widthIds = [
      projectMeasureId(blindProject(s), 'width_1'),
      projectMeasureId(blindProject(s), 'width_2'),
    ];
    const noneFit = computeZoneFit(
      s,
      createPlanningZone({ kind: 'curtain', label: 'Fora', widthIds })
    );
    assert.equal(noneFit.recommended.widthMm, null);
    assert.equal(noneFit.recommended.trackWidthMm, null);
    assert.notEqual(noneFit.recommended.widthMm, 800 + 150 + 150);

    s = measure(s, projectMeasureId(blindProject(s), 'retraction_left'), 100);
    const leftOnly = criticalTreatmentSize(s, blindProject(s));
    assert.equal(leftOnly.retractionLeftMm, 100);
    assert.equal(leftOnly.retractionRightMm, null);
    assert.equal(leftOnly.widthMm, null);
    assert.notEqual(leftOnly.widthMm, 900);
    const leftFit = computeZoneFit(
      s,
      createPlanningZone({ kind: 'curtain', label: 'Fora', widthIds })
    );
    assert.equal(leftFit.recommended.widthMm, null);

    s = measure(s, projectMeasureId(blindProject(s), 'retraction_right'), 0);
    const zeroRight = criticalTreatmentSize(s, blindProject(s));
    assert.equal(zeroRight.retractionRightMm, 0);
    assert.equal(zeroRight.widthMm, 900);

    s = measure(s, projectMeasureId(blindProject(s), 'retraction_right'), 150);
    const both = criticalTreatmentSize(s, blindProject(s));
    assert.equal(both.widthMm, 1050);
    const bothFit = computeZoneFit(s, createPlanningZone({ kind: 'curtain', label: 'Fora' }));
    assert.equal(bothFit.recommended.widthMm, 1050);

    s = updateSurveyProject(s, { mounting: 'inside' });
    assert.equal(criticalTreatmentSize(s, blindProject(s)).widthMm, 800);

    let ceiling = addSurveyProject(createSession(), { name: 'Teto', kind: 'blind' });
    ceiling = measure(ceiling, projectMeasureId(blindProject(ceiling), 'width_1'), 900);
    ceiling = measure(ceiling, projectMeasureId(blindProject(ceiling), 'width_2'), 800);
    ceiling = updateSurveyProject(ceiling, { mounting: 'ceiling' });
    const bareCeiling = criticalTreatmentSize(ceiling, blindProject(ceiling));
    assert.equal(bareCeiling.widthMm, null);
    assert.notEqual(bareCeiling.widthMm, 800);
    const ceilingFit = computeZoneFit(
      ceiling,
      createPlanningZone({
        kind: 'curtain',
        label: 'Teto',
        widthIds: [
          projectMeasureId(blindProject(ceiling), 'width_1'),
          projectMeasureId(blindProject(ceiling), 'width_2'),
        ],
      })
    );
    assert.equal(ceilingFit.recommended.widthMm, null);
    assert.notEqual(ceilingFit.recommended.widthMm, 1100);

    ceiling = measure(ceiling, projectMeasureId(blindProject(ceiling), 'retraction_left'), 100);
    ceiling = measure(ceiling, projectMeasureId(blindProject(ceiling), 'retraction_right'), 150);
    assert.equal(criticalTreatmentSize(ceiling, blindProject(ceiling)).widthMm, 1050);
  });
});

describe('K03 hipótese retangular', () => {
  it('residual 0 sem confirmação não diz que as diagonais discordam; 40 mm confirmado falha', () => {
    const hyp = Math.hypot(3000, 4000);
    const pending = evaluateRectangleDiagonalHypothesis({
      widthMm: 3000,
      heightMm: 4000,
      d1Mm: hyp,
      d2Mm: hyp,
      pointsConfirmed: false,
      planeConfirmed: false,
    });
    assert.equal(pending.status, 'insufficient_data');
    assert.equal(pending.squareProved, false);
    assert.equal(pending.deltas.maxAbsResidualMm, 0);
    assert.match(pending.message, /pontos/i);
    assert.match(pending.message, /plano/i);
    assert.doesNotMatch(pending.message, /não coincidem/);
    assert.doesNotMatch(pending.message, /discordam/);

    const fail = evaluateRectangleDiagonalHypothesis({
      widthMm: 3000,
      heightMm: 4000,
      d1Mm: hyp + 40,
      d2Mm: hyp + 40,
      pointsConfirmed: true,
      planeConfirmed: true,
    });
    assert.equal(fail.status, 'fail');
    assert.equal(fail.squareProved, false);
    assert.ok(fail.deltas.maxAbsResidualMm > 15);
    assert.match(fail.message, /não coincidem/);

    const equal = evaluateRectangleDiagonalHypothesis({
      widthMm: 3000,
      heightMm: 4000,
      d1Mm: hyp,
      d2Mm: hyp,
      pointsConfirmed: true,
      planeConfirmed: true,
    });
    assert.equal(equal.status, 'pass');
    assert.equal(equal.squareProved, false);
  });
});

describe('K02 ocupação da cuba', () => {
  it('mínimo legado permanece e o máximo aparece na confirmação, revisão, ajuda e recoleta', () => {
    let s = addSurveyProject(createSession(), { name: 'Armário sob a pia', kind: 'sink' });
    const bowl = projectSteps(s).find((step) => step.id.endsWith('::bowl_width'));
    assert.ok(bowl);
    s = recordTripleMeasure(s, bowl.id, 418, 419, 420).session;
    const entry = s.measures[bowl.id];
    assert.equal(entry.safeMm, 418);
    assert.equal(entry.asBuiltMm, 419);
    assert.equal(entry.status, 'ok');
    const report = exportHumanReport(s, [bowl]);
    assert.match(report, /não usar o mínimo/);
    assert.match(report, /máximo observado 420/);

    const line = formatSafeReadingLine(entry, bowl.id, s.settings, 'pt-BR');
    assert.equal(t('guide.final.safe', 'pt-BR'), 'Seguro (mínimo legado):');
    assert.match(line, /mínimo legado/);
    assert.match(line, /418/);
    assert.match(line, /Referência de ocupação \(máximo observado\)/);
    assert.match(line, /420/);
    const guideSource = readFileSync(
      new URL('../js/app/shell/guideFinalReading.js', import.meta.url),
      'utf8'
    );
    assert.match(guideSource, /formatSafeReadingLine\(entry,/);

    const cells = [];
    const prevDocument = globalThis.document;
    globalThis.document = {
      createElement() {
        const node = {
          textContent: '',
          innerHTML: '',
          style: {},
          children: [],
          append(...kids) {
            this.children.push(...kids);
          },
          appendChild(kid) {
            this.children.push(kid);
            return kid;
          },
        };
        return node;
      },
    };
    try {
      const tbody = {
        innerHTML: '',
        children: [],
        appendChild(row) {
          this.children.push(row);
          cells.push(row.children.map((td) => td.textContent).join(' | '));
        },
      };
      renderReviewStage({
        $: (id) => (id === 'review-body' ? tbody : null),
        session: s,
        escapeHtml: (value) => String(value),
        fmt: (mm) => String(mm ?? ''),
        ensureSettings() {},
        ensureScope() {},
        measureSteps: () => [bowl],
        refreshStorageQuotaBanners() {},
        renderMissingChecklist() {},
        renderAuditPanel() {},
        renderSlopeUi() {},
        buildExportText: () => '',
        renderSessionPhotoStrips() {},
      });
    } finally {
      globalThis.document = prevDocument;
    }
    const safeCell = cells.join('\n');
    assert.match(safeCell, /mínimo legado/);
    assert.match(safeCell, /418/);
    assert.match(safeCell, /máximo observado/);
    assert.match(safeCell, /420/);

    const help = {
      innerHTML: '',
      querySelector() {
        return { value: '', hidden: false, textContent: '', addEventListener() {}, focus() {} };
      },
      querySelectorAll() {
        return [{ textContent: '', hidden: false, open: false }];
      },
    };
    renderHelpContent(help, 'pt-BR');
    assert.match(help.innerHTML, /help-topic-readings/);
    assert.match(help.innerHTML, /mínimo legado/);
    assert.match(help.innerHTML, /máximo observado/);
    assert.doesNotMatch(help.innerHTML, /Seguro é o menor valor controlante/);

    const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    assert.doesNotMatch(page, /Seguro \/ encaixe = mínimo/);
    assert.match(page, /máximo observado/);

    let recollect = addSurveyProject(createSession(), { name: 'Cuba solta', kind: 'sink' });
    const loose = projectSteps(recollect).find((step) => step.id.endsWith('::bowl_width'));
    recollect = recordTripleMeasure(recollect, loose.id, 400, 410, 420).session;
    const looseEntry = recollect.measures[loose.id];
    assert.equal(looseEntry.needsRecollect, true);
    assert.equal(looseEntry.asBuiltMm, null);
    assert.equal(looseEntry.safeMm, 400);
    assert.equal(looseEntry.adoptedValueMm, null);
    const recollectReport = exportHumanReport(recollect, [loose]);
    assert.match(recollectReport, /não usar o mínimo/);
    assert.match(recollectReport, /máximo observado 420/);
    assert.doesNotMatch(recollectReport, /410 mm/);
  });
});
