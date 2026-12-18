// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  createSession,
  hydrateSession,
  recordTripleMeasure,
  acceptSpreadMeasure,
} from '../js/domain/session.js';
import {
  addSurveyProject,
  completeSurveyProject,
  deleteSurveyProject,
  duplicateSurveyProject,
  projectDocStateToSessionPatch,
  projectMeasureId,
  projectSteps,
  reopenSurveyProject,
  selectSurveyProject,
  transferSurveyProjectBetweenRooms,
  updateSurveyProject,
} from '../js/domain/surveyProjects.js';
import { BACK_PANEL_THICKNESS_MM, buildCutList } from '../js/domain/cutList.js';
import {
  flatnessFromDistances,
  fitReferencePlane,
  recordReferenceGrid,
  synthesizeProjectAxes,
} from '../js/domain/openingControl.js';
import { parseUserLinear } from '../js/domain/units.js';
import {
  buildAiDiagnosticsPromptPayload,
  buildTechnicalDiagnostics,
} from '../js/domain/technicalDiagnostics.js';
import {
  createPlanningZone,
  executablePlanningZones,
  planningZonesForActiveScope,
} from '../js/domain/planningZones.js';
import {
  approveSessionForFabrication,
  evaluateFrontCirculation,
} from '../js/domain/geometricIntelligence.js';
import { computeFabricationContentSignature } from '../js/domain/documentState.js';
import { patchSurveyDocument } from '../js/domain/surveyDocument.js';
import {
  exportCadBimText,
  exportCutListText,
  exportDxfR12,
  exportInstallSheetsText,
} from '../js/domain/export.js';
import { finalizeTriple, hasClearOutlier } from '../js/domain/consensus.js';
import {
  geometricRoleForMeasureId,
  resolveCanonicalMeasurement,
} from '../js/domain/validationEngine.js';
import { sinkAssemblyMeasureRole } from '../js/domain/sinkAssembly.js';
import { pushSessionSnapshot, restoreSessionSnapshot } from '../js/domain/sessionHistory.js';
import { reconcileSessionRevision } from '../js/domain/sessionReconciliation.js';
import { mergeMeasureRevisions } from '../js/domain/measureConflicts.js';
import { countFilledMeasures, leanMirrorSession } from '../js/domain/sessionLibrary.js';
import { createPhotoOverlay, isIllustrativeAiSketchImage } from '../js/domain/photoOverlay.js';
import { buildFloorPlanLayout } from '../js/domain/floorPlanLayout.js';
import { generateFloorPlanSvg } from '../js/domain/floorPlanView.js';
import { migrateMeasureIds } from '../js/domain/measureIds.js';
import { buildMeasurementPhotoBackup } from '../js/app/adapters/measurementPhotoExportAdapter.js';
import { summarizeLayerCoverage } from '../scripts/coverage-gate.mjs';
import { buildSessionFile } from '../js/domain/sessionFile.js';
import { createSyncStore } from '../scripts/sync-store.mjs';

function makeMemoryStore() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function measureExact(session, id, mm, instrument = 'tape') {
  const r = recordTripleMeasure(session, id, String(mm), String(mm), String(mm), '', undefined, {
    instrument,
  });
  assert.ok(!r.error);
  return r.session;
}

describe('Auditoria v2.3.2 — regressões AF-01..AF-26', () => {
  it('AF-01: transferSurveyProjectBetweenRooms e deleteSurveyProject isolam fotos, assets, cotas, overlays e zonas entre irmãos', () => {
    let source = { ...createSession(), id: 'room_src', roomName: 'Cozinha' };
    source = addSurveyProject(source, { name: 'Nicho A', kind: 'niche' });
    const projA = source.surveyProjects.find((p) => p.name === 'Nicho A');
    source = addSurveyProject(source, { name: 'Pia B', kind: 'sink' });
    const projB = source.surveyProjects.find((p) => p.name === 'Pia B');
    assert.ok(projA && projB);

    const stepA = projectMeasureId(projA, 'width_1');
    const stepB = projectMeasureId(projB, 'width_1');
    source = measureExact(source, stepA, 900);
    source = measureExact(source, stepB, 1200);

    source = {
      ...source,
      measurementPhotos: {
        mp_a: {
          id: 'mp_a',
          ownerStepId: stepA,
          originalAssetId: 'asset_a_orig',
          imagineAssetId: 'asset_a_ai',
          baseIds: ['asset_a_orig', 'asset_a_ai', 'asset_shared'],
          activeBaseId: 'asset_a_orig',
        },
        mp_b: {
          id: 'mp_b',
          ownerStepId: stepB,
          originalAssetId: 'asset_b_orig',
          baseIds: ['asset_b_orig', 'asset_shared'],
          activeBaseId: 'asset_b_orig',
        },
      },
      measurementPhotoAssets: {
        asset_a_orig: { id: 'asset_a_orig', kind: 'original', mimeType: 'image/jpeg' },
        asset_a_ai: { id: 'asset_a_ai', kind: 'imagine', mimeType: 'image/png' },
        asset_b_orig: { id: 'asset_b_orig', kind: 'original', mimeType: 'image/jpeg' },
        asset_shared: { id: 'asset_shared', kind: 'original', mimeType: 'image/jpeg' },
      },
      photoDimensions: {
        dim_a: { id: 'dim_a', photoId: 'mp_a', label: 'Largura A' },
        dim_b: { id: 'dim_b', photoId: 'mp_b', label: 'Largura B' },
      },
      photoOverlays: {
        asset_a_orig: createPhotoOverlay('asset_a_orig', 800, 600, 'w_test'),
        asset_b_orig: createPhotoOverlay('asset_b_orig', 800, 600, 'w_test'),
      },
      planningZones: [
        createPlanningZone({
          id: 'zone_a',
          label: 'Armário A',
          kind: 'cabinet',
          widthIds: [stepA],
        }),
        createPlanningZone({
          id: 'zone_b',
          label: 'Armário B',
          kind: 'cabinet',
          widthIds: [stepB],
        }),
      ],
    };

    const target = { ...createSession(), id: 'room_dst', roomName: 'Suíte' };
    const moved = transferSurveyProjectBetweenRooms(source, target, projA.id, {
      confirmedWithMeasures: true,
    });
    assert.deepEqual(
      moved.transferredAssetIds.slice().sort(),
      ['asset_a_ai', 'asset_a_orig', 'asset_shared'].sort()
    );
    // Irmão em source preserva asset_shared e asset_b_orig, mas perde asset_a_orig/asset_a_ai e overlay de mp_a
    assert.ok(moved.sourceSession.measurementPhotoAssets.asset_shared);
    assert.ok(moved.sourceSession.measurementPhotoAssets.asset_b_orig);
    assert.equal(moved.sourceSession.measurementPhotoAssets.asset_a_orig, undefined);
    assert.deepEqual(Object.keys(moved.sourceSession.photoOverlays), ['asset_b_orig']);

    // Destino recebe mp_a com ownerStepId remapeado, assets, dim_a, overlay e zone_a
    const movedPhoto = moved.targetSession.measurementPhotos.mp_a;
    assert.ok(movedPhoto);
    assert.equal(movedPhoto.ownerStepId, `target_${moved.movedProjectId}::width_1`);
    assert.ok(moved.targetSession.measurementPhotoAssets.asset_a_orig);
    assert.ok(moved.targetSession.photoDimensions.dim_a);
    assert.deepEqual(Object.keys(moved.targetSession.photoOverlays), ['asset_a_orig']);
    assert.equal(moved.targetSession.planningZones.length, 1);

    // deleteSurveyProject preserva asset compartilhado com foto mantida e purga overlay órfão
    const afterDelB = deleteSurveyProject(moved.sourceSession, projB.id);
    assert.equal(afterDelB.measurementPhotoAssets?.asset_b_orig, undefined);
    assert.deepEqual(Object.keys(afterDelB.photoOverlays || {}), []);
  });

  it('AF-02: cutList elimina duplo desconto de folga, desconta 2×espessura em base/tampo, usa fundo 6 mm e menor altura governante', () => {
    let s = createSession();
    s = addSurveyProject(s, { name: 'Pia', kind: 'sink' });
    const proj = s.surveyProjects.find((p) => p.kind === 'sink');
    assert.ok(proj);
    s = measureExact(s, projectMeasureId(proj, 'width_1'), 1000);
    s = measureExact(s, projectMeasureId(proj, 'height_1'), 900);
    s = measureExact(s, projectMeasureId(proj, 'stone_underside_1'), 840);
    s = measureExact(s, projectMeasureId(proj, 'depth_1'), 550);

    const axes = synthesizeProjectAxes(s, proj);
    assert.equal(axes.height?.minMm, 840);

    const zone = createPlanningZone({
      id: 'z_pia',
      label: 'Gabinete Pia',
      kind: 'cabinet',
      widthIds: [projectMeasureId(proj, 'width_1')],
      heightIds: [projectMeasureId(proj, 'stone_underside_1')],
      depthIds: [projectMeasureId(proj, 'depth_1')],
      clearances: { sideMm: 10, topMm: 5, floorClearanceMm: 0 },
    });
    s = {
      ...s,
      settings: { ...s.settings, clearanceMm: 10, clearanceSpecified: true },
      planningZones: [zone],
    };

    const cut = buildCutList(s, null, { materialThicknessMm: 18 });
    // Vão útil = 1000 - 2*10 = 980 mm (sem descontar settings.clearanceMm = 10 mm uma segunda vez!)
    const baseTampo = cut.pieces.find((p) => p.id.endsWith('__base_tampo'));
    const costas = cut.pieces.find((p) => p.id.endsWith('__costas'));
    assert.ok(baseTampo && costas);
    // base_tampo encaixa entre as duas laterais de 18 mm: 980 - 36 = 944 mm
    assert.equal(baseTampo.widthMm, 944);
    assert.equal(costas.thicknessMm, BACK_PANEL_THICKNESS_MM);
    assert.equal(costas.edgeBandM, 0);
  });

  it('AF-03: parseUserLinear preserva sub-milímetro 0.500/-0.500, trata vírgula en-US e alerta 1.500 em mm pt-BR', () => {
    const subPos = parseUserLinear('0.500', { defaultUnit: 'mm', locale: 'pt-BR' });
    assert.equal(subPos.ok, true);
    assert.equal(subPos.mm, 0.5);

    const subNeg = parseUserLinear('-0.500', {
      defaultUnit: 'mm',
      locale: 'pt-BR',
      allowNegative: true,
    });
    assert.equal(subNeg.ok, true);
    assert.equal(subNeg.mm, -0.5);

    const enDecimalComma = parseUserLinear('1,234', { defaultUnit: 'm', locale: 'en-US' });
    assert.equal(enDecimalComma.ok, true);
    assert.equal(enDecimalComma.mm, 1234);

    const badMulti = parseUserLinear('1,2,3', { defaultUnit: 'mm', locale: 'pt-BR' });
    assert.equal(badMulti.ok, false);

    const groupedMm = parseUserLinear('1.500', { defaultUnit: 'mm', locale: 'pt-BR' });
    assert.equal(groupedMm.ok, true);
    assert.equal(groupedMm.mm, 1500);
    assert.ok(groupedMm.warning);
  });

  it('AF-04: buildAiDiagnosticsPromptPayload anonimiza obra, ambiente e projeto por padrão', () => {
    let s = {
      ...createSession(),
      workName: 'Residência Cliente Sigiloso',
      roomName: 'Suíte Master 402',
    };
    s = addSurveyProject(s, { name: 'Closet Sr. João', kind: 'niche' });
    const payload = buildAiDiagnosticsPromptPayload(buildTechnicalDiagnostics(s), s);
    const dumped = JSON.stringify(payload);
    assert.doesNotMatch(dumped, /Sigiloso|402|João/);
  });

  it('AF-05..AF-10: isolamento documental, zonas por projeto, snapshot congelado, avisos em exportações e clonagem limpa', () => {
    let s = { ...createSession(), roomName: 'Quarto' };
    s = addSurveyProject(s, { name: 'Cortina Janela', kind: 'curtain' });
    s = updateSurveyProject(s, {
      mounting: 'inside',
      ceiling: 'none',
      installationVerified: true,
      notes: 'Fixação em laje',
    });
    s = patchSurveyDocument(s, {
      surveyType: 'final',
      datum: {
        originNote: 'Canto inferior esquerdo',
        levelReferenceLabel: 'Piso acabado',
        levelOffsetMm: 0,
      },
    });
    const pCurtain = s.surveyProjects.find((p) => p.kind === 'curtain');
    assert.ok(pCurtain);
    for (const st of projectSteps(s) || []) {
      if (!st.kind || st.kind === 'measure') {
        s = measureExact(s, st.id, 1500, 'd9');
      }
    }

    const sigBefore = computeFabricationContentSignature(s);
    const sUnverified = updateSurveyProject(s, { installationVerified: false });
    assert.notEqual(computeFabricationContentSignature(sUnverified), sigBefore);

    // Zona criada no projeto A não aparece no projeto irmão B
    const zCurtain = createPlanningZone({
      id: 'z_curtain',
      label: 'Zona Cortina',
      kind: 'curtain',
      widthIds: [projectMeasureId(pCurtain, 'width_1')],
      heightIds: [projectMeasureId(pCurtain, 'height_1')],
      depthIds: [projectMeasureId(pCurtain, 'depth_1')],
    });
    s = { ...s, planningZones: [zCurtain] };
    assert.equal(planningZonesForActiveScope(s).length, 1);
    assert.equal(executablePlanningZones(s).length, 1);

    s = addSurveyProject(s, { name: 'Nicho Lateral', kind: 'niche' });
    const pNiche = s.surveyProjects.find((p) => p.kind === 'niche');
    assert.ok(pNiche);
    assert.equal(planningZonesForActiveScope(s).length, 0);

    // Volta à cortina, aprova para fabricação e verifica frozenSnapshot + preservação de revisão ao reabrir
    s = selectSurveyProject(s, pCurtain.id);
    s = {
      ...s,
      technicalReviewStatus: 'approved_for_declared_purpose',
      technicalReviewedAt: '2026-12-08T10:00:00.000Z',
    };
    const approved = approveSessionForFabrication(s, {
      responsible: 'Resp. Técnico',
      justification: 'Conferência completa em obra',
    });
    assert.equal(approved.ok, true);
    assert.ok(approved.session.frozenSnapshot);
    const approvedRev = approved.session.surveyRevision;

    // Isolamento de estado documental do irmão sem aprovação
    const nicheRef = approved.session.surveyProjects.find((p) => p.id === pNiche.id);
    const patchNiche = projectDocStateToSessionPatch(nicheRef);
    assert.equal(patchNiche.fabricationApproval, null);

    // Mudar leitura com dispersão aceita invalida aprovação mantendo surveyRevision atual e registra avisos nas exportações
    const w1 = projectMeasureId(pCurtain, 'width_1');
    const spreadStep = recordTripleMeasure(
      approved.session,
      w1,
      '1500',
      '1510',
      '1520',
      '',
      undefined,
      { instrument: 'manual_tape' }
    );
    assert.equal(spreadStep.session.surveyRevision, approvedRev + 1);
    assert.equal(spreadStep.session.fabricationApproval, null);
    assert.ok(spreadStep.session.previousFrozenRevision?.reopenedAt);
    // Edições subsequentes no mesmo rascunho não inflam surveyRevision novamente
    const secondEdit = measureExact(
      spreadStep.session,
      projectMeasureId(pCurtain, 'width_2'),
      1495
    );
    assert.equal(secondEdit.surveyRevision, approvedRev + 1);

    const accepted = acceptSpreadMeasure(spreadStep.session, w1).session;
    const cutTxt = exportCutListText(accepted);
    const instTxt = exportInstallSheetsText(accepted);
    const cadTxt = exportCadBimText(accepted, []);
    const dxfTxt = exportDxfR12(accepted, []);
    assert.match(cutTxt, /RESTRIÇÃO|dispersão|RASCUNHO|NÃO APROVADO/i);
    assert.match(instTxt, /RESTRIÇÃO|dispersão|RASCUNHO|NÃO APROVADO/i);
    assert.match(cadTxt, /RESTRIÇÃO|dispersão|RASCUNHO|NÃO APROVADO/i);
    assert.match(dxfTxt, /NAO APTA PARA FABRICACAO|regra de repeti/i);

    // Reabrir projeto volta status a in_progress preservando histórico completedAt; duplicar reseta spreadAccepted
    const completed = completeSurveyProject(accepted, pCurtain.id);
    const completedProj = completed.surveyProjects.find((p) => p.id === pCurtain.id);
    const reopened = reopenSurveyProject(completed, pCurtain.id);
    const reopenedProj = reopened.surveyProjects.find((p) => p.id === pCurtain.id);
    assert.equal(reopenedProj?.status, 'in_progress');
    assert.equal(reopenedProj?.completedAt, completedProj?.completedAt);

    const dup = duplicateSurveyProject(reopened, pCurtain.id);
    const dupProj = dup.surveyProjects.find((p) => p.id === dup.activeProjectId);
    assert.ok(dupProj && dupProj.id !== pCurtain.id);
    const dupW1 = dup.measures[projectMeasureId(dupProj, 'width_1')];
    assert.equal(Boolean(dupW1?.spreadAccepted), false);
  });

  it('AF-09 & AF-11: consenso IEEE-754, tolerância de instrumento laser e papéis conservadores de obstáculos/pia', () => {
    assert.equal(hasClearOutlier([100.1, 100.2, 100.4]), false);
    const ev = finalizeTriple(100.1, 100.2, 100.4, 5);
    assert.equal(ev.needsRecollect, false);
    assert.equal(ev.usedMedianForOutlier, false);

    let tapeSess = createSession();
    tapeSess = {
      ...tapeSess,
      toleranceMm: 5,
      measures: {
        pro_outlet_1_height: {
          id: 'pro_outlet_1_height',
          reading1: 2000,
          reading2: 2005,
          reading3: 2010,
          minMm: 2000,
          maxMm: 2010,
          medianMm: 2005,
          asBuiltMm: 2005,
          safeMm: 2000,
          status: 'ok',
          instrument: 'tape',
          acquisitionCriterion: {
            id: 'instrument_repeat_acquisition',
            version: 1,
            instrument: 'tape',
            toleranceMm: 15,
            sampleMode: 'repeat',
          },
        },
        pro_outlet_2_height: {
          id: 'pro_outlet_2_height',
          reading1: 2000,
          reading2: 2003,
          reading3: 2006,
          minMm: 2000,
          maxMm: 2006,
          medianMm: 2003,
          asBuiltMm: 2003,
          safeMm: 2000,
          status: 'ok',
          instrument: 'd9',
          acquisitionCriterion: {
            id: 'instrument_repeat_acquisition',
            version: 1,
            instrument: 'd9',
            toleranceMm: 5,
            sampleMode: 'repeat',
          },
        },
      },
    };
    assert.equal(
      resolveCanonicalMeasurement(tapeSess, 'pro_outlet_1_height').statuses.metrological_status,
      'acceptable'
    );
    assert.equal(
      resolveCanonicalMeasurement(tapeSess, 'pro_outlet_2_height').statuses.metrological_status,
      'inconsistent'
    );

    assert.equal(geometricRoleForMeasureId('pro_obstacle_1_depth'), 'obstacle_extent');
    assert.equal(geometricRoleForMeasureId('beam_1_to_wall'), 'clearance');
    assert.equal(
      sinkAssemblyMeasureRole('pro_sink_1_sink_stone_1_thickness')?.geometricRole,
      'obstacle_extent'
    );
  });

  it('AF-13 & AF-14: restoreSessionSnapshot vence tombstone remoto, conflito ignora placeholder nulo, leanMirrorSession enxuga snapshot e sync-store é idempotente por clientMutationId', async () => {
    const mem = makeMemoryStore();
    const zUndo = createPlanningZone({
      id: 'z_undo',
      label: 'Zona Desfazer',
      kind: 'cabinet',
      widthIds: ['wall_1_length'],
    });
    let base = {
      ...createSession(),
      id: 'sess_undo',
      roomName: 'Sala',
      updatedAt: '2026-12-08T08:00:00.000Z',
      planningZones: [zUndo],
    };
    base = measureExact(base, 'wall_1_length', 3200);
    const pushed = pushSessionSnapshot(base, { reason: 'before_delete_room', store: mem });
    assert.equal(pushed.ok, true);
    assert.ok(pushed.snapshot);

    // Base e local já estavam com a zona excluída (tombstone sincronizado), e o remoto restaurou snapshot (undo)
    const syncedDeleted = {
      ...base,
      planningZones: [],
      planningZoneRemovedIds: ['z_undo'],
    };
    const restored = restoreSessionSnapshot(pushed.snapshot.id, mem);
    assert.ok(restored?.restoredAt);

    const reconciled = reconcileSessionRevision(syncedDeleted, syncedDeleted, restored);
    assert.equal(reconciled.planningZones.length, 1);
    assert.deepEqual(reconciled.planningZoneRemovedIds, []);

    const conflictMerge = mergeMeasureRevisions(
      {},
      { wall_1_length: { id: 'wall_1_length', reading1: null, reading2: null, reading3: null } },
      {
        wall_1_length: {
          id: 'wall_1_length',
          reading1: 3000,
          reading2: 3000,
          reading3: 3000,
          asBuiltMm: 3000,
          status: 'ok',
        },
      }
    );
    assert.equal(Object.keys(conflictMerge.measureConflicts || {}).length, 0);

    const bloated = {
      ...base,
      frozenSnapshot: { heavy: true },
      previousFrozenRevision: { id: 'r1' },
      documentRevisions: [{ id: 'r1' }],
    };
    const lean = leanMirrorSession(bloated);
    assert.equal(lean.frozenSnapshot, null);
    assert.equal(lean.previousFrozenRevision, null);
    assert.deepEqual(lean.documentRevisions, []);

    const tmpDir = mkdtempSync(join(tmpdir(), 'asbuildo-v232-sync-'));
    try {
      const syncStore = createSyncStore(tmpDir);
      const idemBody = {
        ...buildSessionFile(hydrateSession({ ...base, id: 'sess_idem' })),
        expectedServerRevision: 0,
        clientMutationId: 'mut_retry_001',
      };
      const firstPut = await syncStore.putSession(idemBody);
      assert.equal(firstPut.ok, true);
      assert.equal(firstPut.serverRevision ?? firstPut.revision, 1);

      const retryPut = await syncStore.putSession(idemBody);
      assert.equal(retryPut.ok, true);
      assert.equal(retryPut.serverRevision ?? retryPut.revision, 1);

      // AF-22: projects[].archived persiste e tombstones de snapshot preservam intenção após 128 exclusões
      await syncStore.writeLibrary({
        activeId: 'sess_idem',
        entries: [],
        projects: [{ id: 'work_1', name: 'Obra Arquivada', archived: true }],
      });
      const libRead = await syncStore.readLibrary();
      assert.equal(libRead.projects?.[0]?.archived, true);

      for (let i = 0; i < 135; i++) {
        await syncStore.deleteSnapshot(`snap_cap_${i}`);
      }
      const blocked = await syncStore.putSnapshot({
        id: 'snap_cap_0',
        savedAt: '2026-12-08T10:00:00.000Z',
        sessionId: 'sess_idem',
        title: 'Teste',
        reason: 'manual',
        session: base,
      });
      assert.equal(blocked.ok, false);
      assert.equal(blocked.status, 410);
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('AF-22 & AF-23: backup parcial de fotos sinaliza ausentes, isIllustrativeAiSketchImage lê role, planta exibe barra de escala e DXF preserva notas/CP1252', async () => {
    const sketchSess = {
      ...createSession(),
      measurementPhotoAssets: {
        a1: { id: 'a1', role: 'imagine' },
        a2: { id: 'a2', kind: 'original', role: 'original' },
      },
    };
    assert.equal(isIllustrativeAiSketchImage(sketchSess, 'a1'), true);
    assert.equal(isIllustrativeAiSketchImage(sketchSess, 'a2'), false);

    let s = { ...createSession(), roomName: 'Sala Escala' };
    s = measureExact(s, 'wall_1_length', 3000);
    s = measureExact(s, 'wall_2_length', 4000);
    s = measureExact(s, 'wall_3_length', 3100);
    s = measureExact(s, 'wall_4_length', 4000);
    s.measures.wall_1_length.notes = 'Nota técnica € — teste';

    const layout = buildFloorPlanLayout(s);
    const svg = generateFloorPlanSvg(layout);
    assert.match(svg, /Planta aproximada|Não fecha retângulo|escala/i);
    assert.match(svg, /mm|m<\/text>/);

    const dxf = exportDxfR12(s, [{ id: 'wall_1_length', title: 'Parede 1', kind: 'measure' }]);
    assert.match(dxf, /Nota/);

    const sMissingPhoto = {
      ...s,
      measurementPhotos: {
        mp_missing: {
          id: 'mp_missing',
          ownerStepId: 'wall_1_length',
          originalAssetId: 'asset_missing_blob',
          baseIds: ['asset_missing_blob'],
          activeBaseId: 'asset_missing_blob',
        },
      },
      measurementPhotoAssets: {
        asset_missing_blob: { id: 'asset_missing_blob', kind: 'original', mimeType: 'image/jpeg' },
      },
    };
    const partial = await buildMeasurementPhotoBackup(
      sMissingPhoto,
      { getAsset: async () => null },
      { allowPartial: true }
    );
    assert.deepEqual(partial.missingMeasurementAssetIds, ['asset_missing_blob']);
  });

  it('AF-25 & AF-26: preservação de parâmetros de circulação/profundidade, grade 3×3 com slots nulos, countFilledMeasures, designMm em alias e summarizeLayerCoverage', () => {
    let s = createSession();
    s = addSurveyProject(s, { name: 'Painel TV', kind: 'wall' });
    const proj = s.surveyProjects.find((p) => p.kind === 'wall');
    assert.ok(proj);
    s = updateSurveyProject(s, {
      plannedDepthMm: 350,
      panelStandoffMm: 40,
      coatingThicknessMm: 18,
      circulationParams: {
        spacersMm: 25,
        tvMountMm: 45,
        tvThicknessMm: 55,
        minRequiredCirculationMm: 700,
        referenceCompatible: true,
      },
    });
    const hydrated = hydrateSession(JSON.parse(JSON.stringify(s)));
    const hProj = hydrated.surveyProjects.find((p) => p.id === proj.id);
    assert.equal(hProj?.plannedDepthMm, 350);
    assert.equal(hProj?.panelStandoffMm, 40);
    assert.equal(hProj?.coatingThicknessMm, 18);
    assert.equal(hProj?.circulationParams?.tvMountMm, 45);
    assert.equal(hProj?.circulationParams?.minRequiredCirculationMm, 700);

    // Avalia circulação frontal lendo circulationParams persistidos no projeto
    const sWithFront = measureExact(hydrated, projectMeasureId(hProj, 'clearance_front'), 1200);
    const circEval = evaluateFrontCirculation(sWithFront, hProj);
    assert.equal(circEval.available, true);
    assert.equal(circEval.totalProjectionMm, 125);

    // Grade 3×3 preserva posições nulas entre células (ex.: células 1, 2 e 4 não colapsam em linha colinear 1, 2, 3)
    const flat = flatnessFromDistances([10, 12, null, 11]);
    assert.deepEqual(flat?.distancesMm, [10, 12, null, 11]);
    const recGrid = recordReferenceGrid(hydrated, {
      id: 'g_sparse',
      projectId: proj.id,
      subject: 'wall',
      distancesMm: [10, 12, null, 11],
    });
    const hydGridSession = hydrateSession(JSON.parse(JSON.stringify(recGrid.session)));
    const reFitted = fitReferencePlane(hydGridSession.referenceGrids[0].distancesMm);
    assert.ok(reFitted);
    assert.equal(reFitted.pointCount, 3);

    // countFilledMeasures conta unmeasured e pointFunction (e ignora later)
    assert.equal(
      countFilledMeasures({
        a: { asBuiltMm: 500, status: 'ok' },
        b: { status: 'unmeasured', unmeasuredReason: 'Obstruído' },
        c: { status: 'ok', pointFunction: 'ponto_agua' },
        d: { status: 'later', measureLater: true },
      }),
      3
    );

    // migrateMeasureIds preserva designMm do alias preterido quando o vencedor não tem designMm
    const migrated = migrateMeasureIds({
      wall_A_length: { id: 'wall_A_length', reading1: 2990, designMm: 3000, notes: 'projeto' },
      wall_1_length: {
        id: 'wall_1_length',
        reading1: 2995,
        reading2: 2995,
        reading3: 2995,
        asBuiltMm: 2995,
        status: 'ok',
      },
    });
    assert.equal(migrated.wall_1_length.asBuiltMm, 2995);
    assert.equal(migrated.wall_1_length.designMm, 3000);

    // summarizeLayerCoverage extrai resumo informativo de js/domain, js/ui e js/app
    const layers = summarizeLayerCoverage(`
 js/domain          |   88.50 |    72.10 |   91.00 |   88.50 |
 js/ui              |   41.20 |    33.40 |   45.00 |   41.20 |
 js/app             |   36.80 |    29.50 |   38.10 |   36.80 |
`);
    assert.equal(layers['js/domain'].lines, 88.5);
    assert.equal(layers['js/ui'].lines, 41.2);
    assert.equal(layers['js/app'].lines, 36.8);
  });
});
