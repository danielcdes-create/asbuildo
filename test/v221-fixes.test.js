// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createSession,
  hydrateSession,
  patchMeasureMeta,
  recordTripleMeasure,
} from '../js/domain/session.js';
import {
  activeSurveyProject,
  addSurveyProject,
  projectMeasureId,
  projectSteps,
  updateSurveyProject,
} from '../js/domain/surveyProjects.js';
import {
  formatSurveyDocumentHeader,
  patchSurveyDocument,
  reopenSurveyRevision,
} from '../js/domain/surveyDocument.js';
import {
  approveSessionForFabrication,
  buildGeometricIntelligenceReport,
} from '../js/domain/geometricIntelligence.js';
import {
  buildIllustratedReportHtml,
  buildSurveyPackText,
  exportCadBimJson,
  exportHumanReport,
} from '../js/domain/export.js';
import { evaluateSession } from '../js/domain/validationEngine.js';
import { stepsForSession } from '../js/app/sessionHelpers.js';
import { renderMeasureTradeExtras } from '../js/ui/guideView.js';
import { createAppStore } from '../js/app/store.js';
import { createGuideMeasuresController } from '../js/app/controllers/guideMeasuresController.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RAW_FIXTURE = JSON.parse(
  readFileSync(join(__dirname, 'fixtures/painel-tv-suite-2304.json'), 'utf8')
);

function buildReadyPreliminarySession() {
  const cloned = globalThis.structuredClone(RAW_FIXTURE);
  cloned.surveyType = 'preliminary';
  cloned.collectionStatus = 'closed';
  cloned.datum = {
    originNote: 'Canto inferior esquerdo sobre o piso acabado',
    originPhotoId: null,
    levelMarkMm: 0,
    levelMarkLabel: 'NPA',
  };
  cloned.surveyScope = {
    ...(cloned.surveyScope || {}),
    modules: {
      ...(cloned.surveyScope?.modules || {}),
      fridge: false,
      stove: false,
      sink_tank: false,
      wall_plumb: false,
    },
    quantities: {
      ...(cloned.surveyScope?.quantities || {}),
      fridge: 1,
      stove: 1,
      sink: 1,
    },
  };
  let session = hydrateSession(cloned);
  const p = activeSurveyProject(session);
  session = recordTripleMeasure(
    session,
    projectMeasureId(p, 'diagonal_a'),
    3482,
    3482,
    3476,
    '',
    undefined,
    { instrument: 'd9' }
  ).session;
  session = recordTripleMeasure(
    session,
    projectMeasureId(p, 'diagonal_b'),
    3473,
    3470,
    3482,
    '',
    undefined,
    { instrument: 'd9' }
  ).session;
  return session;
}

describe('v2.2.1 — Correção 1: glifo Delta no relatório PDF sem "( )"', () => {
  it('substitui (Δ), cabeçalho Δ e ΔX/ΔY por Delta no HTML do PDF sem deixar parênteses vazios', () => {
    let pre = buildReadyPreliminarySession();
    const w1Id = Object.keys(pre.measures).find((k) => k.endsWith('::width_1')) || 'width_1';
    pre = {
      ...pre,
      measures: {
        ...pre.measures,
        [w1Id]: { ...pre.measures[w1Id], designMm: 2400 },
      },
    };
    const approved = approveSessionForFabrication(pre, {
      responsible: 'Eng. Daniel',
      justification: 'Revisão técnica executiva concluída.',
    });
    assert.equal(approved.ok, true);
    const steps = projectSteps(approved.session);
    const html = buildIllustratedReportHtml(approved.session, steps, {
      includeFloorPlan: true,
      includePhoto: false,
    });

    assert.match(html, /O desvio \(Delta\) corresponde à medida coletada menos a cota de projeto/);
    assert.match(html, /<th>Delta<\/th>/);
    assert.match(html, /Delta X/);
    assert.match(html, /Delta Y/);
    assert.doesNotMatch(html, /O desvio \(\s*\)/);
    assert.doesNotMatch(html, /[\u0394\u2206]/);
  });
});

describe('v2.2.1 — Correção 2: alinhamento de aptForInstallation e validatedForInstallation pós-aprovação', () => {
  it('sincroniza validatedForInstallation e aptForInstallation junto à aprovação técnica formal', () => {
    const pre = buildReadyPreliminarySession();
    const steps = projectSteps(pre);

    const preJson = exportCadBimJson(pre, steps);
    assert.equal(preJson.technically_verified, false);
    assert.equal(preJson.fabrication_ready, false);
    assert.equal(preJson.geometric_intelligence.readiness.aptForInstallation, false);
    assert.equal(
      preJson.geometric_intelligence.envelopes.validatedForInstallation.status,
      'not_determined'
    );

    const approval = approveSessionForFabrication(pre, {
      responsible: 'Eng. Daniel',
      justification: 'Conferência geométrica e de obra aprovada para fabricação e instalação.',
    });
    assert.equal(approval.ok, true);

    const approvedJson = exportCadBimJson(approval.session, steps);
    const geo = approvedJson.geometric_intelligence;
    assert.equal(approvedJson.technically_verified, true);
    assert.equal(approvedJson.fabrication_ready, true);
    assert.equal(geo.readiness.aptForFabrication, true);
    assert.equal(geo.readiness.aptForInstallation, true);
    assert.deepEqual(geo.readiness.blockers, []);
    assert.equal(geo.envelopes.validatedForInstallation.status, 'validated');
    assert.equal(
      geo.envelopes.validatedForInstallation.widthMm,
      geo.envelopes.conservativeDesign.suggestedWidthMm
    );
    assert.equal(
      geo.envelopes.validatedForInstallation.heightMm,
      geo.envelopes.conservativeDesign.suggestedHeightMm
    );
    assert.deepEqual(geo.envelopes.validatedForInstallation.blockers, []);
  });

  it('mantém bloqueio real quando datum físico estiver ausente mesmo após assinatura simulada', () => {
    const pre = buildReadyPreliminarySession();
    const approval = approveSessionForFabrication(pre, {
      responsible: 'Eng. Daniel',
      justification: 'Teste de bloqueio real.',
    });
    assert.equal(approval.ok, true);
    const withoutDatum = {
      ...approval.session,
      datum: { originNote: '', originPhotoId: null, levelMarkMm: null, levelMarkLabel: '' },
      surveyProjects: approval.session.surveyProjects.map((p) =>
        p.id === approval.session.activeProjectId ? { ...p, notes: 'Sem datum registrado' } : p
      ),
    };
    const report = buildGeometricIntelligenceReport(withoutDatum);
    assert.equal(report.envelopes.validatedForInstallation.status, 'not_determined');
    assert.ok(
      report.envelopes.validatedForInstallation.blockers.some((b) =>
        /Datum físico não registrado/.test(b)
      )
    );
    assert.equal(report.readiness.aptForInstallation, false);
  });

  it('mantém exigência explícita de installationVerified em persiana/cortina (controles separados)', () => {
    let s = addSurveyProject(createSession(), { name: 'Persiana sala', kind: 'blind' });
    s = updateSurveyProject(s, {
      notes: 'Piso acabado, canto esquerdo.',
      ceiling: 'none',
      mounting: 'inside',
      installationVerified: false,
    });
    for (const step of projectSteps(s)) {
      s = recordTripleMeasure(s, step.id, 1200, 1200, 1200).session;
    }
    const simulatedApproved = {
      ...s,
      documentStatus: 'frozen',
      technicalReviewStatus: 'approved_for_declared_purpose',
      fabricationApproval: {
        approvedAt: new Date().toISOString(),
        responsible: 'Eng. Daniel',
        surveyRevision: 1,
        justification: 'Teste',
      },
    };
    const geo = buildGeometricIntelligenceReport(simulatedApproved);
    assert.equal(geo.envelopes.validatedForInstallation.status, 'not_determined');
    assert.equal(geo.readiness.aptForInstallation, false);
  });
});

describe('v2.2.1 — Correção 3: reabertura frozen v1 -> draft v2, binding station_mm e cabeçalho preliminar', () => {
  it('reopenSurveyRevision abre v2 em draft preservando histórico/rastreabilidade da v1 e permitindo edição', () => {
    const pre = buildReadyPreliminarySession();
    const approval = approveSessionForFabrication(pre, {
      responsible: 'Eng. Daniel',
      justification: 'Aprovação formal da v1.',
    });
    assert.equal(approval.ok, true);
    const v1 = approval.session;
    const stepsV1 = projectSteps(v1);
    assert.equal(evaluateSession(v1).process.document, 'frozen');

    const v2 = reopenSurveyRevision(v1, {
      snapshot: {
        reportText: exportHumanReport(v1, stepsV1),
        json: exportCadBimJson(v1, stepsV1),
      },
      reason: 'ajuste_campo_v2',
    });

    assert.equal(v2.surveyRevision, 2);
    assert.equal(v2.documentStatus, 'draft');
    assert.equal(v2.technicalReviewStatus, 'not_done');
    assert.equal(v2.fabricationApproval, null);
    assert.equal(v2.frozenRevisionId, null);
    assert.equal(evaluateSession(v2).process.document, 'draft');
    assert.ok(v2.previousFrozenRevision);
    assert.equal(v2.previousFrozenRevision.surveyRevision, 1);
    assert.equal(v2.previousFrozenRevision.fabricationApproval?.responsible, 'Eng. Daniel');
    assert.equal(v2.documentRevisions.length, 1);
    assert.equal(v2.documentRevisions[0].id, v2.previousFrozenRevision.id);

    // Permite editar station_mm, ceiling, datum.physicalOrigin e notes na v2
    const p = activeSurveyProject(v2);
    const h1Id = projectMeasureId(p, 'height_1');
    let edited = patchMeasureMeta(v2, h1Id, { stationMm: 100 });
    edited = updateSurveyProject(edited, {
      ceiling: 'lining',
      notes: `${p.notes} Revisão v2 com ajuste de estação esquerda.`,
    });
    edited = patchSurveyDocument(edited, {
      datum: { originNote: 'Canto esquerdo da parede sobre piso acabado (rev. v2)' },
    });

    assert.equal(edited.surveyRevision, 2);
    assert.equal(edited.documentStatus, 'draft');
    assert.equal(edited.measures[h1Id].stationMm, 100);
    assert.equal(activeSurveyProject(edited).ceiling, 'lining');
    assert.match(edited.datum.originNote, /rev\. v2/);
    assert.match(activeSurveyProject(edited).notes, /Revisão v2/);

    const jsonV2 = exportCadBimJson(edited, projectSteps(edited));
    assert.equal(jsonV2.validation.process.document, 'draft');
    assert.equal(jsonV2.validation.previous_frozen_revision_id, v2.previousFrozenRevision.id);
    assert.equal(jsonV2.validation.document_revisions.length, 1);
    assert.equal(jsonV2.geometric_intelligence.readiness.aptForInstallation, false);
  });

  it('renderMeasureTradeExtras e guideMeasuresController impedem vazamento de station_mm entre height_1 e height_2', () => {
    let s = addSurveyProject(createSession(), { name: 'Parede TV', kind: 'wall' });
    const p = activeSurveyProject(s);
    const h1Id = projectMeasureId(p, 'height_1');
    const h2Id = projectMeasureId(p, 'height_2');
    const h1Step = projectSteps(s).find((st) => st.id === h1Id);

    const host = {
      dataset: {},
      classList: { add() {}, remove() {}, toggle() {} },
      innerHTML: '',
    };
    renderMeasureTradeExtras(
      (id) => (id === 'measure-trade-extras' ? host : null),
      s,
      h1Step,
      s.measures[h1Id]
    );
    assert.equal(host.dataset.measureId, h1Id);
    assert.equal(host.dataset.sessionId, s.id);
    assert.match(host.innerHTML, new RegExp(`data-measure-id="${h1Id}"`));
    assert.match(host.innerHTML, /altura esquerda/);

    // Simula input #station-mm ainda marcado com dataset de height_1 enquanto etapa ativa já é height_2
    s = { ...s, stage: 'guided_measure', currentStepId: h2Id };
    const h2Index = stepsForSession(s).findIndex((st) => st.id === h2Id);
    const fields = {
      r1: { value: '2620' },
      r2: { value: '2620' },
      r3: { value: '2620' },
      'measure-notes': { value: '' },
      'station-mm': {
        value: '100',
        dataset: { measureId: h1Id, sessionId: s.id },
      },
    };
    const store = createAppStore({ session: s, stepIndex: h2Index });
    const guide = createGuideMeasuresController(store, {
      persist: () => ({ ok: true }),
      $: (id) => fields[id] ?? null,
    });
    const res = guide.onSaveMeasure();
    assert.equal(res.ok, true);
    // O valor 100 pertencente a height_1 NÃO pode ter sido gravado em height_2!
    assert.equal(store.getState().session.measures[h2Id].stationMm ?? null, null);

    // Agora com #station-mm pertencente a height_2, grava normalmente em height_2
    fields['station-mm'] = {
      value: '1210',
      dataset: { measureId: h2Id, sessionId: s.id },
    };
    const res2 = guide.onSaveMeasure();
    assert.equal(res2.ok, true);
    assert.equal(store.getState().session.measures[h2Id].stationMm, 1210);
  });

  it('cabeçalhos PDF e TXT adaptam tipo de visita: preliminar quando tecnicamente verificado e apto para fabricação', () => {
    const pre = buildReadyPreliminarySession();
    const steps = projectSteps(pre);

    // Antes da aprovação: mantém ressalva explícita
    const preHeader = formatSurveyDocumentHeader(pre);
    const preTxt = exportHumanReport(pre, steps);
    const prePdf = buildIllustratedReportHtml(pre, steps, { includePhoto: false });
    assert.match(
      preHeader,
      /tipo de visita: preliminar \(não implica verificado nem apto para fabricação\)/
    );
    assert.match(
      preTxt,
      /tipo de visita: preliminar \(não implica verificado nem apto para fabricação\)/
    );
    assert.match(
      prePdf,
      /tipo de visita: preliminar \(não implica verificado nem apto para fabricação\)/
    );

    // Após aprovação: elimina contradição direta com APROVADA PARA FABRICAÇÃO
    const approval = approveSessionForFabrication(pre, {
      responsible: 'Eng. Daniel',
      justification: 'Revisão técnica aprovada.',
    });
    assert.equal(approval.ok, true);
    const approved = approval.session;
    const approvedHeader = formatSurveyDocumentHeader(approved);
    const approvedTxt = exportHumanReport(approved, steps);
    const approvedPdf = buildIllustratedReportHtml(approved, steps, { includePhoto: false });
    const approvedPack = buildSurveyPackText(approved, steps);

    const expectedPattern =
      /tipo de visita: preliminar \(visita de origem preliminar; aptidão liberada mediante revisão técnica aprovada\)/;
    assert.match(approvedHeader, expectedPattern);
    assert.match(approvedTxt, expectedPattern);
    assert.match(approvedPdf, expectedPattern);
    assert.match(approvedPack, expectedPattern);
    assert.doesNotMatch(approvedTxt, /não implica verificado nem apto para fabricação/);
    assert.doesNotMatch(approvedPdf, /não implica verificado nem apto para fabricação/);
  });
});
