// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  createSession,
  hydrateSession,
  recordTripleMeasure,
  recordStepNote,
  recordPointFunction,
  addStepAttachment,
  patchMeasureMeta,
  markMeasureAbsent,
  clearMeasureAbsent,
  setWidePhoto,
  setBasicDescription,
  setDesignMeasure,
  addSlope,
  removeSlope,
} from '../js/domain/session.js';
import {
  addSurveyProject,
  beginSurveyProject,
  updateSurveyProject,
  selectSurveyProject,
  projectSteps,
  projectMeasureId,
  applyInterventionPreset,
} from '../js/domain/surveyProjects.js';
import {
  markMeasureLater,
  setMeasureInstrument,
  listReviewPendencies,
  listReviewAlerts,
  acknowledgeReviewAlert,
} from '../js/domain/measureField.js';
import {
  approveSessionForFabrication,
  evaluateGeometricEnvelopes,
  evaluateFabricationReadiness,
} from '../js/domain/geometricIntelligence.js';
import {
  incrementSurveyRevision,
  reopenSurveyRevision,
  listInterferences,
} from '../js/domain/surveyDocument.js';
import {
  evaluateRepeatRule,
  evaluateConformityReference,
  collectRuleResults,
  geometricRoleForMeasureId,
} from '../js/domain/validationEngine.js';
import { getMeasureRole } from '../js/domain/dimensions.js';
import { faceAppliesToMeasure } from '../js/domain/intExt.js';
import { sampleModeForMeasureId } from '../js/domain/sampleStrategy.js';
import { isAlwaysOptionalRefinementId } from '../js/domain/interventionChecklist.js';
import { computeFloorLevelness, evaluatePlumbPublication } from '../js/domain/plumb.js';
import { formatNicheReport } from '../js/domain/nicheReport.js';
import { leanMirrorSession } from '../js/domain/sessionLibrary.js';
import {
  createPlanningZone,
  executablePlanningZones,
  removePlanningZone,
} from '../js/domain/planningZones.js';
import { reconcileSessionRevision } from '../js/domain/sessionReconciliation.js';
import { stablePhotoJson } from '../js/domain/photoDimensionMerge.js';
import { generateProWallElevationSvg } from '../js/domain/proElevationView.js';
import {
  addProWall,
  addProOpening,
  enableProElementSize,
  toggleProWallDetail,
  closeProSequence,
  walkProSequence,
} from '../js/domain/proSequence.js';
import { measureStepsForSession } from '../js/app/sessionHelpers.js';
import {
  exportMeasuresCsv,
  exportCadBimText,
  exportCadBimJson,
  exportHumanReport,
  exportCutListText,
  exportInstallSheetsText,
  exportDxfR12,
  buildSurveyPackText,
  buildIllustratedReportHtml,
  isHorizontalFloorPlanDispensed,
} from '../js/domain/export.js';
import { buildSurveyZip } from '../js/domain/surveyZip.js';
import { VALIDATORS } from '../scripts/ensure-mongo.mjs';

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAEUlEQVR42mNk+M9QzwAEjDAGACBbAv8T73xAAAAAAElFTkSuQmCC';

function populateAllSteps(session) {
  let s = session;
  const steps = measureStepsForSession(s);
  for (const step of steps) {
    const id = step.id;
    const bare = id.includes('::') ? id.split('::')[1] : id;
    if (step.kind === 'note') {
      s = recordStepNote(s, id, `Nota ${bare}`);
      continue;
    }
    if (step.kind !== 'measure') continue;
    if (/electrical_(?:\d+_)?function/.test(bare)) {
      s = recordPointFunction(s, id, 'tomada_dupla').session;
      continue;
    }
    let val = 1200;
    if (/width|length/.test(bare)) val = 2400;
    if (/height|ceiling/.test(bare)) val = 2650;
    if (/depth/.test(bare)) val = 620;
    if (/baseboard.*height/.test(bare)) val = 100;
    if (/baseboard.*(thickness|depth)/.test(bare)) val = 15;
    if (/plumb/.test(bare) && !/height|_L/.test(bare)) val = 8;
    if (/plumb.*(_L|height)/.test(bare)) val = 2400;
    if (/diagonal/.test(bare)) val = 3578;
    if (/flatness/.test(bare)) val = 620;
    if (/electrical_(?:\d+_)?(x|position)/.test(bare)) val = 450;
    if (/electrical_(?:\d+_)?(y|height)/.test(bare)) val = 1100;
    if (/electrical_(?:\d+_)?plate/.test(bare)) val = 85;
    if (/obstacle_\d+_(x|left)/.test(bare)) val = 300;
    if (/obstacle_\d+_(y|bottom)/.test(bare)) val = 0;
    if (/obstacle_\d+_(w|width)/.test(bare)) val = 200;
    if (/obstacle_\d+_(h|height)/.test(bare)) val = 2100;
    if (/obstacle_\d+_(d|depth|projection)/.test(bare)) val = 45;
    if (/recess_depth/.test(bare)) val = 140;
    if (/recess_width/.test(bare)) val = 160;
    if (/recess_length/.test(bare)) val = 2400;
    if (/rail_height|lining_height/.test(bare)) val = 2580;
    if (/retraction/.test(bare)) val = 200;
    if (/stone_underside/.test(bare)) val = 860;
    if (/sink|basin|bowl/.test(bare)) val = 550;
    if (/siphon|valve|pipe|trap|drain|water|support/.test(bare)) val = 420;

    s = recordTripleMeasure(s, id, val, val + 1, Math.max(0, val - 1), `Obs ${bare}`, undefined, {
      instrument: 'd9',
    }).session;
    if (/plumb$/.test(bare) || /_plumb$/.test(bare) || /_delta_x$/.test(bare)) {
      s = patchMeasureMeta(s, id, {
        plumbDirection: 'in',
        plumbBaseHeightMm: 2400,
        plumbPositionXMm: 600,
        plumbStartHeightMm: 150,
        plumbEndHeightMm: 2550,
      });
    }
    if (/^(width|height|lining_height|stone_underside)_[123]$/.test(bare)) {
      const idx = Number(bare.slice(-1));
      s = patchMeasureMeta(s, id, { stationMm: idx === 1 ? 100 : idx === 2 ? 700 : 1300 });
    }
    if (/diagonal/.test(bare)) {
      s = patchMeasureMeta(s, id, { pointsConfirmed: true, planeConfirmed: true });
    }
  }
  return s;
}

function makeBaseSession(roomName) {
  let s = createSession({ profileId: 'essential' });
  s.roomName = roomName;
  s.surveyorName = 'Eng. QA v2.2.5';
  s.surveyType = 'final';
  s.workCondition = { floor: 'finished', pendingFinishes: [], notes: '' };
  s.finishedFloorStatus = 'existing';
  s.datum = {
    originNote: 'Canto inferior esquerdo no piso acabado (NPA)',
    originPhotoId: null,
    levelMarkMm: 0,
    levelMarkLabel: 'NPA',
  };
  s = setBasicDescription(s, `Sessão de auditoria ${roomName}`);
  s = setWidePhoto(s, TINY_PNG);
  s.settings = { ...(s.settings || {}), clearanceMm: 10, clearanceSpecified: true };
  return s;
}

describe('v2.2.5 — Auditoria Definitiva: Invariantes do Domínio (Pilar 1)', () => {
  it('P0-01: preserva status ok em etapas de nota na auditoria e não promove etapas numéricas pendentes ao anexar foto', () => {
    let s = makeBaseSession('Cozinha Notas');
    s.surveyScope.modules.finishes = true;
    s = recordStepNote(s, 'tile_note', 'Revestimento cerâmico retificado até o teto');
    s = addStepAttachment(s, 'wall_1_length', {
      dataUrl: TINY_PNG,
      fileName: 'parede1.png',
    }).session;

    const hydrated = hydrateSession(s);
    assert.equal(hydrated.measures.tile_note.status, 'ok');
    assert.equal(hydrated.measures.wall_1_length.status, 'pending');
    assert.equal(hydrated.measures.wall_1_length.asBuiltMm, null);
  });

  it('P0-02 + P1-01: sink resolve altura por stone_underside e curtain/blind aplicam criticalTreatmentSize + trava de mounting/ceiling', () => {
    // 1. Sink com apenas stone_underside_1..2 preenchidos (sem height_1..3)
    let sinkSess = makeBaseSession('Pia Gourmet');
    sinkSess = addSurveyProject(sinkSess, { name: 'Gabinete Pia', kind: 'sink' });
    sinkSess = updateSurveyProject(sinkSess, { ceiling: 'none' });
    for (const st of projectSteps(sinkSess) || []) {
      const bare = st.id.split('::')[1] || st.id;
      if (/^height_[123]$/.test(bare)) continue; // recomendadas não coletadas
      if (st.kind === 'measure') {
        const v = /^stone_underside/.test(bare) ? 865 : /^width/.test(bare) ? 1800 : 550;
        sinkSess = recordTripleMeasure(sinkSess, st.id, v, v, v, '', undefined, {
          instrument: 'd9',
        }).session;
      }
    }
    const sinkEnv = evaluateGeometricEnvelopes(sinkSess);
    assert.equal(sinkEnv.observedDimensional.minHeightMm, 865);
    assert.equal(sinkEnv.conservativeDesign.suggestedHeightMm, 855);
    const sinkApproved = approveSessionForFabrication(sinkSess, {
      responsible: 'Eng. QA',
      justification: 'Aprovado sob pedra',
    });
    assert.equal(sinkApproved.ok, true, `Sink bloqueado: ${JSON.stringify(sinkApproved.blockers)}`);
    assert.equal(
      evaluateGeometricEnvelopes(sinkApproved.session).validatedForInstallation.heightMm,
      855
    );

    // 2. Curtain: mounting unknown bloqueia; mounting ceiling + recess soma retractions
    let curtainSess = makeBaseSession('Sala Cortina');
    curtainSess = addSurveyProject(curtainSess, { name: 'Cortina Sala', kind: 'curtain' });
    curtainSess = updateSurveyProject(curtainSess, {
      mounting: 'unknown',
      ceiling: 'unknown',
      installationVerified: true,
    });
    curtainSess = populateAllSteps(curtainSess);
    assert.equal(evaluateFabricationReadiness(curtainSess).status, 'not_apt');

    curtainSess = updateSurveyProject(curtainSess, {
      mounting: 'ceiling',
      ceiling: 'recess',
      installationVerified: true,
    });
    curtainSess = populateAllSteps(curtainSess);
    const curtainEnv = evaluateGeometricEnvelopes(curtainSess);
    assert.ok(
      curtainEnv.conservativeDesign.suggestedWidthMm != null &&
        curtainEnv.conservativeDesign.suggestedWidthMm > 2600
    );
    assert.equal(evaluateFabricationReadiness(curtainSess).status, 'pending_approval');
  });

  it('P0-03 + P0-04: isola aprovação/revisão congelada e planningZones por projeto no mesmo cômodo e não salta v1 -> v3', () => {
    let s = makeBaseSession('Suíte Master Multi');
    s = addSurveyProject(s, { name: 'Painel TV', kind: 'wall' });
    s = applyInterventionPreset(s, 'tv_panel');
    s = updateSurveyProject(s, { ceiling: 'lining' });
    s = populateAllSteps(s);
    const wallId = s.activeProjectId;

    // Zona criada no Painel TV
    const wStepId = projectMeasureId({ id: wallId }, 'width_1');
    const hStepId = projectMeasureId({ id: wallId }, 'height_1');
    const wallZone = createPlanningZone({
      kind: 'panel',
      label: 'Painel Ripado',
      widthIds: [wStepId],
      heightIds: [hStepId],
    });
    s = { ...s, planningZones: [wallZone] };

    // Adiciona segundo projeto (Nicho) ainda incompleto
    s = addSurveyProject(s, { name: 'Nicho Closet', kind: 'niche' });
    s = applyInterventionPreset(s, 'built_in_niche');
    const nicheId = s.activeProjectId;

    // Volta ao Painel TV e aprova formalmente
    s = selectSurveyProject(s, wallId);
    const approved = approveSessionForFabrication(s, {
      responsible: 'Eng. QA',
      justification: 'Painel liberado',
    });
    assert.equal(approved.ok, true, `Wall bloqueado: ${JSON.stringify(approved.blockers)}`);
    s = approved.session;
    assert.equal(s.documentStatus, 'frozen');
    assert.equal(evaluateFabricationReadiness(s).aptForFabrication, true);
    assert.equal(executablePlanningZones(s, s.planningZones).length, 1);

    // Troca para o Nicho Closet: deve continuar em draft / não aprovado e sem zonas do Painel!
    const onNiche = selectSurveyProject(s, nicheId);
    assert.equal(onNiche.documentStatus, 'draft');
    assert.equal(onNiche.fabricationApproval, null);
    assert.equal(evaluateFabricationReadiness(onNiche).aptForFabrication, false);
    assert.equal(executablePlanningZones(onNiche, onNiche.planningZones).length, 0);

    // Volta para o Painel TV: continua aprovado e congelado na v1!
    const backOnWall = selectSurveyProject(onNiche, wallId);
    assert.equal(backOnWall.documentStatus, 'frozen');
    assert.equal(evaluateFabricationReadiness(backOnWall).aptForFabrication, true);

    // Reabertura após aprovação v1 -> v2 (nunca v3)
    const reopenedFromApprove = reopenSurveyRevision(backOnWall);
    assert.equal(reopenedFromApprove.surveyRevision, 2);
    assert.equal(reopenedFromApprove.documentStatus, 'draft');

    // E congelamento via incrementSurveyRevision(v1) seguido de reopenSurveyRevision -> permanece v2!
    const frozenViaIncrement = incrementSurveyRevision(makeBaseSession('Sala Rev'));
    assert.equal(frozenViaIncrement.surveyRevision, 2);
    const reopenedAfterIncrement = reopenSurveyRevision(frozenViaIncrement);
    assert.equal(reopenedAfterIncrement.surveyRevision, 2);
  });

  it('P0-05 + P0-06 + P2-05: respeita tolerância por instrumento, recalcula consenso ao trocar instrumento e separa Pendências de Alertas', () => {
    let s = makeBaseSession('Sala Instrumento');
    s = recordTripleMeasure(s, 'door_1_thickness', 35, 43, 47, '', undefined, {
      instrument: 'tape',
    }).session;
    // Trena admite até 15 mm de dispersão na aquisição, mantendo verificação legada de 5 mm independente (DG08)
    assert.equal(s.measures.door_1_thickness.needsRecollect, false);
    assert.equal(evaluateRepeatRule(s.measures.door_1_thickness).status, 'fail');

    // Trocar para laser D9 (limite 5 mm) recalcula o consenso de aquisição e exige recoleta
    s = setMeasureInstrument(s, 'door_1_thickness', 'd9');
    assert.equal(s.measures.door_1_thickness.needsRecollect, true);
    assert.equal(s.measures.door_1_thickness.asBuiltMm, null);
    assert.equal(evaluateRepeatRule(s.measures.door_1_thickness).status, 'fail');

    // Falha bloqueante de medida obrigatória fica exclusivamente em Pendências (não mascarável em Alertas)
    let wSess = makeBaseSession('Sala Painel');
    wSess = addSurveyProject(wSess, { name: 'Painel TV', kind: 'wall' });
    wSess = applyInterventionPreset(wSess, 'tv_panel');
    const w1Id = projectMeasureId({ id: wSess.activeProjectId }, 'width_1');
    wSess = recordTripleMeasure(wSess, w1Id, 2400, 2405, 2412, '', undefined, {
      instrument: 'd9',
    }).session;
    const steps = measureStepsForSession(wSess);
    const pendIds = listReviewPendencies(wSess, steps).map((p) => p.id);
    const alertIds = listReviewAlerts(wSess, steps).map((a) => a.id);
    assert.ok(pendIds.includes(w1Id));
    assert.ok(!alertIds.includes(w1Id));
    assert.equal(acknowledgeReviewAlert(wSess, w1Id, steps).ok, false);

    // Desvio contra cota de projeto em medida coletada entra em Alertas e invalida assinatura ao mudar face
    wSess = recordTripleMeasure(wSess, w1Id, 2400, 2401, 2400, '', undefined, {
      instrument: 'd9',
      face: 'int',
    }).session;
    wSess = setDesignMeasure(wSess, w1Id, 2380, 'int');
    assert.ok(listReviewAlerts(wSess, steps).some((a) => a.id === w1Id));
    const acked = acknowledgeReviewAlert(wSess, w1Id, steps);
    assert.equal(acked.ok, true);
    assert.ok(!listReviewAlerts(acked.session, steps).some((a) => a.id === w1Id));

    // Mudar plumbDirection em alerta out_of_reference invalida a assinatura reconhecida (P2-05)
    const plumbId = projectMeasureId({ id: wSess.activeProjectId }, 'plumb');
    const pSess = recordTripleMeasure(acked.session, plumbId, 18, 19, 18, '', undefined, {
      instrument: 'd9',
      plumbDirection: 'in',
      plumbBaseHeightMm: 2400,
    }).session;
    assert.ok(listReviewAlerts(pSess, steps).some((a) => a.id === plumbId));
    const ackedPlumb = acknowledgeReviewAlert(pSess, plumbId, steps);
    assert.equal(ackedPlumb.ok, true);
    assert.ok(!listReviewAlerts(ackedPlumb.session, steps).some((a) => a.id === plumbId));

    const dirChanged = patchMeasureMeta(ackedPlumb.session, plumbId, { plumbDirection: 'out' });
    assert.ok(listReviewAlerts(dirChanged, steps).some((a) => a.id === plumbId));
  });

  it('P1-03 + P1-04 + P1-06 + P1-09 + P2-03 + P2-06 + P2-11 + P3-01: paridade de papéis, faces, interferências, limpeza N/A, nicho e leanMirror', () => {
    // P1-03: faces incompatíveis nunca são within_tolerance
    const conf = evaluateConformityReference(
      { asBuiltMm: 1000, designMm: 1000, face: 'int', designFace: 'ext', status: 'ok' },
      'wall_1_length',
      {}
    );
    assert.equal(conf.status, 'not_evaluated');
    assert.equal(conf.faceMismatch, true);

    // P1-04 + P2-03: classificadores canônicos
    assert.equal(geometricRoleForMeasureId('target_p1::retraction_left'), 'clearance');
    assert.equal(geometricRoleForMeasureId('target_p1::pipe_pt_1_x'), 'position');
    assert.equal(getMeasureRole('target_p1::stone_underside_1').role, 'height');
    assert.equal(faceAppliesToMeasure('target_p1::width_1'), true);
    assert.equal(sampleModeForMeasureId('target_p1::opening_1_width'), 'spatial');
    assert.equal(sampleModeForMeasureId('curtain_1_opening_width'), 'spatial');
    assert.equal(isAlwaysOptionalRefinementId('door_1_diagonal_1'), true);
    assert.equal(isAlwaysOptionalRefinementId('window_1_diagonal_2'), true);

    // P1-06 + P1-09: pilar N/A não vira interferência; clearMeasureAbsent remove nota padrão do sistema
    let s = makeBaseSession('Sala Pilares');
    s.surveyScope.modules.pillars = true;
    s = markMeasureAbsent(s, 'pillar_1_width', 'Ausente neste ambiente');
    assert.equal(listInterferences(s).length, 0);
    s = clearMeasureAbsent(s, 'pillar_1_width');
    assert.equal(s.measures.pillar_1_width.notes, '');

    // markMeasureLater limpa leituras residuais e exportCadBimJson higieniza não coletados
    s = recordTripleMeasure(s, 'wall_1_length', 2500, 2501, 2500, '', undefined, {
      instrument: 'd9',
    }).session;
    s = patchMeasureMeta(s, 'wall_1_length', { stationMm: 200 });
    s = {
      ...s,
      measures: {
        ...s.measures,
        wall_1_length: { ...s.measures.wall_1_length, syncResolvedRevisionIds: ['rev_1'] },
      },
    };
    s = markMeasureLater(s, 'wall_1_length', 'Medir após retirada de entulho');
    assert.equal(s.measures.wall_1_length.asBuiltMm, null);
    assert.equal(s.measures.wall_1_length.reading1, 2500);
    assert.deepEqual(s.measures.wall_1_length.syncResolvedRevisionIds, ['rev_1']);
    const cadJson = exportCadBimJson(s, measureStepsForSession(s));
    assert.deepEqual(cadJson.measures.wall_1_length.readings_mm, [null, null, null]);
    assert.equal(cadJson.measures.wall_1_length.station_mm, undefined);

    // P2-06: formatNicheReport exige folga explícita antes de publicar corpo rígido
    let niche = makeBaseSession('Nicho Sem Folga');
    niche.settings = { ...niche.settings, clearanceSpecified: false };
    niche = addSurveyProject(niche, { name: 'Nicho Banho', kind: 'niche' });
    niche = applyInterventionPreset(niche, 'built_in_niche');
    niche = populateAllSteps(niche);
    assert.match(formatNicheReport(niche), /folga total de instalação não definida/i);

    // P2-11: leanMirrorSession limpa anexos em measureConflicts.variants
    const withConflict = {
      ...s,
      measureConflicts: {
        wall_1_length: {
          id: 'c1',
          measureId: 'wall_1_length',
          variants: [{ asBuiltMm: 2500, attachments: [{ id: 'a1', dataUrl: TINY_PNG }] }],
        },
      },
    };
    const lean = leanMirrorSession(withConflict);
    assert.deepEqual(lean.measureConflicts.wall_1_length.variants[0].attachments, []);

    // P3-01 + P2-02: guarda de vão mínimo em piso e magnitude máxima conservadora no prumo
    assert.equal(computeFloorLevelness(1000, 1004, 30).ok, false);
    assert.equal(computeFloorLevelness(1000, 1004, 50).ok, true);
    const plumbPub = evaluatePlumbPublication(
      {
        id: 'wall_plumb_1_delta_x',
        reading1: 12,
        reading2: 14,
        reading3: 17,
        minMm: 12,
        maxMm: 17,
        asBuiltMm: 14,
        instrument: 'd9',
        plumbDirection: 'in',
        plumbBaseHeightMm: 2500,
      },
      { measureId: 'wall_plumb_1_delta_x' }
    );
    assert.equal(plumbPub.outOfRange, true);

    // P2-12: MongoDB DDL v7 aceita docRevisionState e campos de projeto focado
    const spProps =
      VALIDATORS.sessions.$jsonSchema.properties.body.properties.surveyProjects.items.properties;
    assert.ok(spProps.docRevisionState);
    assert.ok(spProps.mounting);
  });

  it('P0-08: reconciliação 3-vias honra Desfazer local de tombstones (inclinações e zonas) sem ressuscitar réplicas obsoletas', () => {
    let s = makeBaseSession('Sala Tombstone Undo');
    const sl = addSlope(s, {
      point1Id: 'p1',
      point2Id: 'p2',
      h1Mm: 2650,
      h2Mm: 2630,
      lengthMm: 3000,
    });
    assert.equal(sl.ok, true);
    s = sl.session;
    const z = createPlanningZone({ kind: 'cabinet', label: 'Armário Cozinha' });
    s = { ...s, planningZones: [z] };

    const afterDelete = removePlanningZone(removeSlope(s, sl.entry.id), z.id);
    assert.equal(afterDelete.slopes.length, 0);
    assert.equal(afterDelete.planningZones.length, 0);

    // Desfazer local: baseline = afterDelete, local = s (restaurado), remote = afterDelete (slot persistido)
    const afterLocalUndo = reconcileSessionRevision(afterDelete, s, afterDelete);
    assert.equal(afterLocalUndo.slopes.length, 1);
    assert.equal(afterLocalUndo.planningZones.length, 1);
    assert.deepEqual(afterLocalUndo.slopeRemovedIds, []);
    assert.deepEqual(afterLocalUndo.planningZoneRemovedIds, []);

    // Sync contra réplica obsoleta na nuvem: base = afterDelete, local = afterDelete, remote = s (cópia antiga sem tombstone)
    const againstStaleCloud = reconcileSessionRevision(afterDelete, afterDelete, s);
    assert.equal(againstStaleCloud.slopes.length, 0);
    assert.equal(againstStaleCloud.planningZones.length, 0);
  });
});

describe('v2.2.5 — Matriz 6 Tipologias × Todos os Formatos de Exportação (Pilar 3 & Pilar 6)', () => {
  const TYPOLOGIES = /** @type {const} */ (['room', 'wall', 'niche', 'sink', 'curtain', 'blind']);

  for (const kind of TYPOLOGIES) {
    it(`paridade 1:1 integral em CSV, CAD-TXT, CAD-JSON, Relatório, Conferência, Corte, DXF, ZIP e HTML/PDF para "${kind}"`, () => {
      let s = makeBaseSession(`Matriz ${kind}`);
      if (kind === 'room') {
        s = beginSurveyProject(s, 'room', 'Cômodo Completo');
        s = addProWall(s).session;
        s = addProWall(s).session;
        s = addProWall(s).session;
        s = addProWall(s).session;
        const w1 = s.proSequence.find((it) => it.kind === 'wall')?.id;
        if (w1) {
          s = toggleProWallDetail(s, w1, 'plumb', true);
          s = toggleProWallDetail(s, w1, 'baseboard', true);
        }
        s = closeProSequence(s);
        s = populateAllSteps(s);
        for (const [id, v] of [
          ['pro_wall_1_len', 3000],
          ['pro_wall_2_len', 2400],
          ['pro_wall_3_len', 3000],
          ['pro_wall_4_len', 2400],
        ]) {
          s = recordTripleMeasure(s, id, v, v, v, '', undefined, { instrument: 'd9' }).session;
        }
      } else {
        s = addSurveyProject(s, { name: `Projeto ${kind}`, kind });
        if (kind === 'wall') s = applyInterventionPreset(s, 'tv_panel');
        if (kind === 'niche') s = applyInterventionPreset(s, 'built_in_niche');
        s = updateSurveyProject(s, {
          ceiling: kind === 'curtain' ? 'recess' : 'none',
          ...(kind === 'curtain'
            ? { mounting: 'ceiling', installationVerified: true }
            : kind === 'blind'
              ? { mounting: 'inside', installationVerified: true }
              : {}),
          obstacleCount: kind === 'blind' ? 0 : 1,
          electricalCount: kind === 'wall' || kind === 'niche' ? 1 : 0,
        });
        s = populateAllSteps(s);
      }

      s = hydrateSession(s);
      const approvedRes = approveSessionForFabrication(s, {
        responsible: 'Eng. Matriz QA',
        justification: `Aprovação matriz ${kind}`,
      });
      assert.equal(
        approvedRes.ok,
        true,
        `Aprovação falhou para ${kind}: ${approvedRes.reason} :: ${JSON.stringify(approvedRes.blockers)}`
      );
      s = approvedRes.session;

      // Confirma zero erros nas regras do validationEngine para o projeto ativo
      const ruleFailures = collectRuleResults(s).filter((r) => r.status === 'fail');
      assert.equal(ruleFailures.length, 0, `Falhas de regra inesperadas em ${kind}`);

      const steps = measureStepsForSession(s);
      const csv = exportMeasuresCsv(s, steps);
      const cadTxt = exportCadBimText(s, steps);
      const cadJson = exportCadBimJson(s, steps);
      const humanTxt = exportHumanReport(s, steps);
      const confTxt = buildSurveyPackText(s, steps);
      const cutTxt = exportCutListText(s);
      const installTxt = exportInstallSheetsText(s);
      const dxfDispensed = isHorizontalFloorPlanDispensed(s);
      const dxfTxt = exportDxfR12(s, steps);
      const htmlNoDesign = buildIllustratedReportHtml(s, steps, {
        includePhoto: false,
        includeFloorPlan: true,
        includeCutList: true,
        includeInstallSheets: true,
      });

      assert.ok(csv.length > 100);
      assert.ok(cadTxt.trimEnd().endsWith('# end_of_cad_bim'));
      assert.equal(cadJson.fabrication_ready, true);
      assert.match(humanTxt, /aprovada para fabricação/i);
      assert.match(confTxt, /aprovada para fabricação/i);
      assert.ok(cutTxt.length > 20);
      assert.ok(installTxt.length > 20);

      // P2-08: sem designMm -> colunas Projeto e Delta omitidas
      assert.doesNotMatch(htmlNoDesign, /<th>Delta<\/th>/);
      assert.doesNotMatch(htmlNoDesign, /[\u0394\u2206]/);
      assert.doesNotMatch(htmlNoDesign, /\b(?:NaN|undefined)\b|\[object Object\]/);

      // Paridade 1:1 de as_built_mm e safe_mm entre JSON, CSV e CAD-TXT
      const csvLines = csv.split(/\r?\n/);
      for (const [mId, jm] of Object.entries(cadJson.measures)) {
        if (jm.as_built_mm == null) continue;
        const row = csvLines.find((l) => l.startsWith(`${mId},`) || l.startsWith(`"${mId}",`));
        assert.ok(row, `Medida ${mId} ausente no CSV (${kind})`);
        assert.ok(row.includes(String(jm.as_built_mm)), `as_built_mm divergente em ${mId}`);
        if (jm.safe_mm != null) {
          assert.ok(row.includes(String(jm.safe_mm)), `safe_mm divergente em ${mId}`);
        }
        assert.ok(cadTxt.includes(`${mId} |`), `Medida ${mId} ausente no CAD-TXT (${kind})`);
      }

      // Pacote ZIP sem entradas vazias e respeitando dispensa de DXF
      const zipFiles = [
        { name: 'relatorio.txt', text: humanTxt },
        { name: 'medidas.csv', text: csv },
        ...(dxfDispensed ? [] : [{ name: 'planta.dxf', text: dxfTxt }]),
        { name: 'cad-bim.txt', text: cadTxt },
        { name: 'cad-bim.json', text: JSON.stringify(cadJson, null, 2) },
        { name: 'lista-de-corte.txt', text: cutTxt },
        { name: 'fichas-de-instalacao.txt', text: installTxt },
        { name: 'conferencia-do-levantamento.txt', text: confTxt },
      ];
      const zipBlob = buildSurveyZip(zipFiles);
      assert.ok(zipBlob.size > 500);
    });
  }

  it('P0-09 + P2-13: stablePhotoJson ignora chaves undefined (zero conflito fantasma pós-instrumento) e SVG interativo preserva 1 rect por elemento', () => {
    assert.equal(stablePhotoJson({ a: 1, u: undefined }), stablePhotoJson({ a: 1 }));

    let s = makeBaseSession('Sala Conflito Zero');
    s = recordTripleMeasure(s, 'door_1_thickness', 100, 100, 100).session;
    const base = setMeasureInstrument(s, 'door_1_thickness', 'tape');
    const diskRoundtrip = hydrateSession(JSON.parse(JSON.stringify(base)));
    const localNext = recordTripleMeasure(base, 'door_1_thickness', 140, 150, 145, '', undefined, {
      instrument: 'tape',
    }).session;
    const reconciled = reconcileSessionRevision(base, localNext, diskRoundtrip);
    assert.deepEqual(reconciled.measureConflicts, {});
    assert.equal(reconciled.measures.door_1_thickness.status, 'ok');
    assert.equal(reconciled.measures.door_1_thickness.asBuiltMm, 145);

    // P2-13: abertura dimensionada em elevação interativa usa <path class="pev-hit-target"> e mantém exatamente 1 <rect>
    let pro = makeBaseSession('Sala Elevação');
    pro = recordTripleMeasure(pro, 'pro_ceiling_height_default', 2800, 2800, 2800).session;
    const w1 = addProWall(pro);
    pro = recordTripleMeasure(w1.session, w1.item.lengthMeasureId, 4000, 4000, 4000).session;
    const op = addProOpening(pro, 'outlet', w1.item.id);
    pro = op.session;
    pro = recordTripleMeasure(pro, 'pro_outlet_1_position_x', 500, 500, 500).session;
    pro = recordTripleMeasure(pro, 'pro_outlet_1_position_y', 300, 300, 300).session;
    pro = enableProElementSize(pro, op.item.id).session;
    pro = recordTripleMeasure(pro, 'pro_outlet_1_width', 80, 80, 80).session;
    pro = recordTripleMeasure(pro, 'pro_outlet_1_height', 120, 120, 120).session;
    pro = recordTripleMeasure(pro, 'pro_outlet_1_depth', 20, 20, 20).session;
    const wallNow = /** @type {any} */ (pro.proSequence.find((item) => item.id === w1.item.id));
    const svg = generateProWallElevationSvg(pro, wallNow, walkProSequence(pro), {
      interactive: true,
    });
    const groupMatch = svg.match(/<g data-elevation-element="proo_outlet_1"[^>]*>([\s\S]*?)<\/g>/);
    assert.ok(groupMatch, 'Grupo data-elevation-element="proo_outlet_1" presente');
    assert.equal((groupMatch[1].match(/<rect\b/g) || []).length, 1);
    assert.equal((groupMatch[1].match(/<path class="pev-hit-target"/g) || []).length, 1);
  });
});
