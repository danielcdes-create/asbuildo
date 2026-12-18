import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createSession,
  recordTripleMeasure,
  hydrateSession,
  setBasicDescription,
} from '../js/domain/session.js';
import {
  addSurveyProject,
  beginSurveyProject,
  updateSurveyProject,
  selectSurveyProject,
  reopenSurveyProject,
  completeSurveyProject,
  projectReportContext,
  projectSteps,
  activeSurveyProject,
  projectMeasureId,
} from '../js/domain/surveyProjects.js';
import {
  createPlanningZone,
  computeZoneFit,
  removePlanningZone,
} from '../js/domain/planningZones.js';
import { addProWall } from '../js/domain/proSequence.js';
import { setSessionSettings } from '../js/domain/sessionStages.js';
import {
  approveSessionForFabrication,
  evaluateFabricationReadiness,
} from '../js/domain/geometricIntelligence.js';
import { computeFabricationContentSignature } from '../js/domain/documentState.js';
import {
  exportCutListText,
  buildIllustratedReportHtml,
  exportCadBimJson,
} from '../js/domain/export.js';

const read = (s, id, v) =>
  recordTripleMeasure(s, id, v, v, v, '', undefined, { instrument: 'd9' }).session;
function base({ host = true, clearance = 0, kind = 'cabinet' } = {}) {
  let s = createSession({ profileId: 'essential' });
  s = beginSurveyProject(s, 'room', 'Geral');
  Object.assign(s, {
    roomName: 'Teste de medição',
    workName: 'Obra sintética',
    surveyorName: 'Auditoria',
    surveyType: 'final',
    workCondition: { floor: 'finished', pendingFinishes: [], notes: '' },
    finishedFloorStatus: 'existing',
    datum: {
      originNote: 'Frente, canto esquerdo sobre piso acabado',
      originPhotoId: null,
      levelMarkMm: 0,
      levelMarkLabel: 'NPA',
    },
  });
  s = setBasicDescription(s, 'Sala A');
  s = setSessionSettings(s, {
    unit: 'mm',
    locale: 'pt-BR',
    precisionMm: 1,
    clearanceMm: clearance,
  });
  let wall = null;
  if (host) {
    const add = addProWall(s);
    wall = add.item;
    s = read(add.session, wall.lengthMeasureId, 1000);
    s = read(s, 'pro_ceiling_height_default', 2600);
  }
  s = addSurveyProject(s, { kind: 'sink', name: 'Sob pia' });
  s = updateSurveyProject(s, { ceiling: 'none' });
  const p = activeSurveyProject(s);
  for (const st of projectSteps(s)) {
    if (st.kind !== 'measure') continue;
    const k = st.id.split('::')[1] || st.id;
    const v = /^width/.test(k)
      ? host
        ? 1100
        : 1000
      : /^stone_underside|^height/.test(k)
        ? 865
        : /^depth/.test(k)
          ? 600
          : /bowl_width/.test(k)
            ? 450
            : /bowl_depth/.test(k)
              ? 350
              : 110;
    s = read(s, st.id, v);
  }
  const zn = createPlanningZone({
    kind,
    projectId: p.id,
    label: 'Caixa',
    hostFaceId: wall?.id,
    widthIds: [projectMeasureId(p, 'width_1')],
    heightIds: [projectMeasureId(p, 'stone_underside_1')],
    depthIds: [projectMeasureId(p, 'depth_1')],
  });
  s.planningZones = [zn];
  return s;
}
function approved(opts = {}) {
  const s = base(opts);
  const a = approveSessionForFabrication(s, {
    responsible: 'Responsável de teste',
    justification: 'Validação sintética',
  });
  assert.equal(a.ok, true, JSON.stringify(a.blockers));
  return a.session;
}
function editedHost(s) {
  const focal = s.activeProjectId;
  s = selectSurveyProject(s, 'whole');
  s = read(s, s.proSequence[0].lengthMeasureId, 900);
  return selectSurveyProject(s, focal);
}
function editedLocal(s) {
  return read(s, projectMeasureId(activeSurveyProject(s), 'width_1'), 870);
}

test('ASB-01 a 05: aprovação, revisão congelada e dimensões coerentes entre exportadores', () => {
  const signed = approved();
  const before = computeFabricationContentSignature(signed);
  const updated = hydrateSession(editedHost(signed));
  assert.notEqual(computeFabricationContentSignature(updated), before);
  assert.equal(updated.documentStatus, 'draft');
  assert.equal(updated.surveyRevision, 2);
  assert.equal(evaluateFabricationReadiness(updated).aptForFabrication, false);
  assert.equal(updated.previousFrozenRevision.snapshot.surveyRevision, 1);
  assert.ok(updated.previousFrozenRevision.snapshot.evidence.measures);
  assert.equal(editedLocal(signed).documentStatus, 'draft');
  assert.equal(removePlanningZone(signed, signed.planningZones[0].id).documentStatus, 'draft');
  const listing = exportCutListText(signed);
  assert.match(listing, /APROVAÇÃO LIMITADA AO ENVELOPE AS-BUILT/);
  assert.match(listing, /Base e tampo.*954 mm/);
  const formatted = exportCutListText(setSessionSettings(signed, { precisionMm: 10 }));
  assert.match(formatted, /Espessura de chapa: 18 mm/);
  assert.match(formatted, /Costas.*esp. 6 mm/);
  const inCm = exportCutListText(setSessionSettings(signed, { unit: 'cm' }));
  assert.match(inCm, /0,04 cm/);
  const withClearance = approved({ host: false, clearance: 3 });
  const html = buildIllustratedReportHtml(withClearance, projectSteps(withClearance), {
    includeCutList: true,
  });
  assert.match(exportCutListText(withClearance), /Base e tampo.*954 mm/);
  assert.match(html, /Base e tampo.*954 mm/);
});

test('ASB-06 e 07: prumo usa trecho observado e recoleta não publica valor seguro', () => {
  let session = base({ host: false });
  const pid = session.activeProjectId;
  const plumb = projectMeasureId(pid, 'plumb');
  const zone = { ...session.planningZones[0], plumbRef: plumb };
  session = read(session, plumb, 8);
  assert.ok(
    computeZoneFit(session, zone).warnings.some((w) => w.code === 'plumb_reference_incomplete')
  );
  const losses = [1000, 2000].map((start) => {
    const observed = recordTripleMeasure(session, plumb, 8, 8, 8, '', undefined, {
      plumbDirection: 'in',
      plumbStartHeightMm: start,
      plumbEndHeightMm: 3000 - start,
    }).session;
    return computeZoneFit(observed, zone).plumbLossMm;
  });
  assert.equal(losses[0], losses[1]);
  const mid = projectMeasureId(pid, 'width_1');
  session = recordTripleMeasure(session, mid, 100, 110, 120, '', undefined, {
    instrument: 'd9',
  }).session;
  const rejected = exportCadBimJson(session, projectSteps(session)).measures[mid];
  assert.equal(rejected.safe_mm, null);
  assert.equal(rejected.conservative_reference.usage, 'observation_only');
  assert.equal(rejected.min_mm, 100);
});

test('ASB-11: exportação mantém o estado atual do projeto reaberto', () => {
  const reopened = reopenSurveyProject(completeSurveyProject(base()));
  assert.equal(projectReportContext(reopened).status, 'in_progress');
});

test('ASB-08 e 10: pendências aplicáveis e escopo dos conflitos no CAD', async () => {
  const { listReviewPendencies } = await import('../js/domain/measureField.js');
  const { measureStepsForSession } = await import('../js/app/sessionHelpers.js');
  const { reconcileSessionRevision } = await import('../js/domain/sessionReconciliation.js');
  let wall = addSurveyProject(createSession(), { kind: 'wall', name: 'Trecho' });
  const mid = projectMeasureId(wall.activeProjectId, 'width_1');
  wall = read(wall, mid, 1000);
  assert.ok(listReviewPendencies(wall, measureStepsForSession(wall)).length > 0);
  const conflicted = reconcileSessionRevision(wall, read(wall, mid, 1001), read(wall, mid, 1002));
  assert.equal(
    Object.keys(exportCadBimJson(conflicted, projectSteps(conflicted)).measureConflicts).length,
    1
  );
  const other = addSurveyProject(conflicted, { kind: 'niche', name: 'Nicho vizinho' });
  assert.deepEqual(exportCadBimJson(other, projectSteps(other)).measureConflicts, {});
});

test('ASB-29: a síntese anterior não anuncia assinatura pendente após aprovação', async () => {
  const {
    buildTechnicalDiagnostics,
    attachAiDiagnosticsToSession,
    buildAiDiagnosticsPromptPayload,
  } = await import('../js/domain/technicalDiagnostics.js');
  const session = base();
  const steps = projectSteps(session);
  const diagnostic = buildTechnicalDiagnostics(session, steps);
  const payload = buildAiDiagnosticsPromptPayload(diagnostic, session);
  assert.equal(payload.fabricationReadiness.escopoLiberacao, 'sem liberação formal nesta revisão');
  const cached = attachAiDiagnosticsToSession(session, diagnostic, {
    executiveSummary: 'Aguardando assinatura do responsável.',
  });
  const result = approveSessionForFabrication(cached, {
    responsible: 'Operador de teste',
    justification: 'Conferência sintética',
  });
  assert.equal(result.ok, true);
  assert.doesNotMatch(
    buildIllustratedReportHtml(result.session, steps),
    /Aguardando assinatura do responsável\./
  );
});
