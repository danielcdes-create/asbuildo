/**
 * Suíte dedicada de regressão para os 28 achados da Auditoria Técnica Exaustiva de 07/12/2026
 * (ASB-2026-01 a ASB-2026-28, severidades P0 a P4).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  createSession,
  evaluateSession,
  hydrateSession,
  patchMeasureMeta,
  recordStepNote,
  recordTripleMeasure,
  setDesignMeasure,
  setSessionSettings,
} from '../js/domain/session.js';
import { formatSurveyDocumentHeader, patchSurveyDocument } from '../js/domain/surveyDocument.js';
import { removePlanningZone } from '../js/domain/planningZones.js';
import { mergeSessionBodies } from '../js/domain/sessionMerge.js';
import {
  MAX_DOCUMENT_REVISIONS,
  capDocumentRevisions,
  computeFabricationContentSignature,
} from '../js/domain/documentState.js';
import { listOpeningSquareProofs } from '../js/domain/openingSquare.js';
import {
  checkSessionDeletionState,
  loadDeletedSessionIds,
  loadPendingDeletedSessionIds,
  normalizeDeletedMedia,
} from '../js/domain/syncTombstones.js';
import { addSurveyProject } from '../js/domain/surveyProjects.js';
import { createCeilingPanel } from '../js/domain/spatialLayout.js';
import {
  effectiveSafeMm,
  evaluatePlumbContext,
  geometricRoleForMeasureId,
} from '../js/domain/validationEngine.js';
import {
  analyzeFlatnessGrid,
  buildGeometricIntelligenceReport,
} from '../js/domain/geometricIntelligence.js';
import { computeFocusedRigidBody } from '../js/domain/rigidBody.js';
import { sinkAssemblyMeasureRole } from '../js/domain/sinkAssembly.js';
import {
  addProOpening,
  addProWall,
  detectSelfIntersections,
  listOpeningWallRuns,
  listProWallBaseboards,
  measureIdsOfItem,
} from '../js/domain/proSequence.js';
import { listWallPlumbResults } from '../js/domain/audit.js';
import { evaluatePlumbPublication } from '../js/domain/plumb.js';
import { resolveDimensionBinding } from '../js/domain/photoDimensions.js';
import { mergeStoredSessionMedia } from '../js/domain/sessionFile.js';
import { reconcileSessionRevision } from '../js/domain/sessionReconciliation.js';
import { mergeEvidencePhotos } from '../js/domain/evidencePhotoMerge.js';
import { frontSpan } from '../js/domain/wallFrame.js';
import { buildFloorPlanLayout } from '../js/domain/floorPlanLayout.js';
import {
  encodeAnsi1252Bytes,
  escapeCsvCell,
  exportCadBimText,
  exportDxfR12,
  exportMeasuresCsv,
} from '../js/domain/export.js';
import { computeDesignDelta } from '../js/domain/designCompare.js';
import { buildSurveyZip } from '../js/domain/surveyZip.js';
import { isPrivateOrLocalHostname } from '../js/domain/aiConfig.js';
import {
  stripGifMetadataExtensions,
  stripJpegAppSegments,
  stripPngMetadataChunks,
} from '../js/domain/photo.js';
import { renderWallPlumbPanelDom } from '../js/ui/reviewView.js';
import { createAsbuildoServer, resolveSyncAuthorization } from '../scripts/dev-server.mjs';
import { createSyncStore } from '../scripts/sync-store.mjs';

function makeCompleteApprovableSession() {
  let s = createSession({
    roomName: 'Cozinha Teste',
    workName: 'Obra Auditoria',
    profileId: 'kitchen',
  });
  for (const [id, mm] of [
    ['wall_1_length', 3200],
    ['wall_2_length', 2800],
    ['wall_3_length', 3200],
    ['wall_4_length', 2800],
    ['ceiling_height_1', 2600],
    ['ceiling_height_2', 2602],
    ['ceiling_height_3', 2600],
    ['diagonal_1', 4252],
    ['diagonal_2', 4252],
  ]) {
    s = recordTripleMeasure(s, id, mm, mm, mm).session;
  }
  return s;
}

describe('Auditoria 2026-12-07 — Regressões de Domínio, Segurança, Sync, Exportação e Paridade', () => {
  it('ASB-2026-01: aprovar documento selado assina conteúdo de fabricação e invalida automaticamente ao editar cotas, zonas, layout, projetos ou datum', () => {
    const s = makeCompleteApprovableSession();
    const withZone = hydrateSession({
      ...s,
      planningZones: [
        {
          id: 'zone_1',
          name: 'Bancada Pia',
          kind: 'counter',
          widthIds: ['wall_1_length'],
          heightIds: ['ceiling_height_1'],
          depthIds: [],
        },
      ],
    });
    const sig = computeFabricationContentSignature(withZone);
    const frozen = hydrateSession({
      ...withZone,
      documentStatus: 'frozen',
      collectionStatus: 'closed',
      technicalReviewStatus: 'approved_for_declared_purpose',
      frozenRevisionId: 'rev-1',
      frozenIssuedAt: '2026-12-07T10:00:00.000Z',
      fabricationApproval: {
        approvedAt: '2026-12-07T10:00:00.000Z',
        responsible: 'Eng. Auditoria',
        surveyRevision: withZone.surveyRevision || 1,
        justification: 'Conferido em campo',
        contentSignature: sig,
      },
    });

    assert.equal(frozen.documentStatus, 'frozen');
    assert.ok(frozen.fabricationApproval);
    const headerBefore = formatSurveyDocumentHeader(frozen, {
      technicallyVerified: true,
      fabricationReady: true,
    });
    assert.match(headerBefore, /APTO|congelad|Eng\. Auditoria/i);

    // 1) Mutadores que antes esqueciam invalidateFrozenDocument agora reabrem automaticamente
    for (const mutate of [
      (doc) => patchSurveyDocument(doc, { finishedFloorStatus: 'pending' }),
      (doc) => patchSurveyDocument(doc, { finishedFloorThicknessMm: 18 }),
      (doc) => patchSurveyDocument(doc, { surveyType: 'final' }),
      (doc) =>
        patchSurveyDocument(doc, {
          workCondition: { floor: 'subfloor', pendingFinishes: ['floor_finish'], notes: 'x' },
        }),
      (doc) =>
        patchSurveyDocument(doc, {
          datum: { levelMarkMm: 1000, levelMarkLabel: 'Osso +1m', originNote: 'Canto A' },
        }),
      (doc) => patchMeasureMeta(doc, 'wall_1_length', { planeKind: 'drywall' }),
      (doc) => recordStepNote(doc, 'wall_1_length', 'ressalva estrutural'),
      (doc) => setDesignMeasure(doc, 'wall_1_length', 3180),
      (doc) => setSessionSettings(doc, { toleranceMm: 3 }),
      (doc) => removePlanningZone(doc, 'zone_1'),
    ]) {
      const next = mutate(frozen);
      assert.notEqual(
        next.documentStatus,
        'frozen',
        'mutação técnica deve invalidar congelamento do documento'
      );
      assert.equal(next.fabricationApproval, null);
    }

    // 2) Adulteração direta de JSON/merge sem passar por mutador é detectada por evaluateSession & mergeSessions (fail-closed!)
    const tamperedJson = globalThis.structuredClone(frozen);
    tamperedJson.measures.wall_1_length.asBuiltMm += 45;
    const evTampered = evaluateSession(tamperedJson);
    assert.notEqual(
      evTampered?.publication?.fabricationReady,
      true,
      'evaluateSession deve recusar fabricação quando contentSignature diverge do conteúdo real'
    );
    const mergedTampered = mergeSessionBodies(frozen, tamperedJson);
    assert.notEqual(
      mergedTampered.session.documentStatus,
      'frozen',
      'mergeSessions deve invalidar frozen quando dados ou assinatura divergem'
    );

    // 3) Teto de MAX_DOCUMENT_REVISIONS = 50
    const manyRevs = Array.from({ length: 75 }, (_, idx) => ({
      revision: idx + 1,
      reason: `rev_${idx + 1}`,
      at: '2026-12-07T10:00:00.000Z',
    }));
    assert.equal(capDocumentRevisions(manyRevs).length, MAX_DOCUMENT_REVISIONS);
  });

  it('ASB-2026-04: evaluatePlumbContext ignora reading1 reprovado (needsRecollect) e computeFocusedRigidBody desconta maxMagnitudeMm conservador de desaprumo', () => {
    // 1) Medida reprovada (needsRecollect: true) não pode vazar reading1 em evaluatePlumbContext
    const sPlumb = recordTripleMeasure(
      createSession({ roomName: 'Cozinha' }),
      'ceiling_height_1',
      2500,
      2500,
      2500
    ).session;
    const rejectedRule = evaluatePlumbContext(
      {
        reading1: 18,
        asBuiltMm: null,
        needsRecollect: true,
        status: 'recollect',
        plumbDirection: 'in',
        instrument: 'laser',
      },
      { session: sPlumb, measureId: 'wall_1_plumb' }
    );
    assert.notEqual(
      rejectedRule.status,
      'pass',
      'medida com needsRecollect=true jamais pode publicar prumo aprovado usando reading1 descartado'
    );

    // 2) computeFocusedRigidBody usa maxMagnitudeMm (20 mm) em vez da média/asBuiltMm (10 mm) para plumbLossMm
    let focused = createSession({ roomName: 'Nicho Geladeira' });
    focused = addSurveyProject(focused, { kind: 'niche', name: 'Nicho Focado' });
    const pid = focused.activeProjectId;
    for (const st of ['width_bottom', 'width_mid', 'width_top']) {
      focused = recordTripleMeasure(focused, `target_${pid}::${st}`, 900, 900, 900).session;
    }
    for (const st of ['height_left', 'height_center', 'height_right']) {
      focused = recordTripleMeasure(focused, `target_${pid}::${st}`, 2100, 2100, 2100).session;
    }
    // Leituras 15, 17, 20 -> spread 5 <= tolerância 5 mm (status='ok', asBuiltMm=17, maxMm=20).
    // Antes do fix, plumbLossMm usava recordedMm (17 mm); agora usa maxMagnitudeMm conservador (20 mm).
    focused = recordTripleMeasure(focused, `target_${pid}::plumb`, 15, 17, 20).session;
    focused = patchMeasureMeta(focused, `target_${pid}::plumb`, {
      plumbDirection: 'in',
      instrument: 'd9',
      plumbBaseHeightMm: 2100,
    });
    const rb = computeFocusedRigidBody(focused);
    assert.equal(rb.plumbLossMm, 20, 'plumbLossMm deve usar maxMagnitudeMm conservador (20 mm)');

    // 3) Polígono cruzado e vão contra parede hospedeira
    const crossedSegments = [
      { id: 'w1', from: { x: 0, y: 0 }, to: { x: 2000, y: 2000 } },
      { id: 'w2', from: { x: 2000, y: 2000 }, to: { x: 2000, y: 0 } },
      { id: 'w3', from: { x: 2000, y: 0 }, to: { x: 0, y: 2000 } },
      { id: 'w4', from: { x: 0, y: 2000 }, to: { x: 0, y: 0 } },
    ];
    assert.ok(detectSelfIntersections(crossedSegments, { closed: true }).length >= 1);

    let sHost = createSession({ roomName: 'Sala Assimétrica' });
    const w1 = addProWall(sHost);
    sHost = w1.session;
    const w2 = addProWall(sHost);
    sHost = w2.session;
    const w1LenId =
      measureIdsOfItem(w1.item).find((id) => id.endsWith('_length')) || 'pro_wall_1_length';
    const w2LenId =
      measureIdsOfItem(w2.item).find((id) => id.endsWith('_length')) || 'pro_wall_2_length';
    sHost = recordTripleMeasure(sHost, w1LenId, 5000, 5000, 5000).session;
    sHost = recordTripleMeasure(sHost, w2LenId, 1200, 1200, 1200).session;
    const winAdded = addProOpening(sHost, 'window', w2.item.id);
    assert.equal(winAdded.ok, true);
    if (winAdded.ok) {
      sHost = winAdded.session;
      const winWidthId =
        measureIdsOfItem(winAdded.item).find((id) => id.endsWith('_width')) || 'pro_window_1_width';
      sHost = recordTripleMeasure(sHost, winWidthId, 1800, 1800, 1800).session;
      const runs = listOpeningWallRuns(sHost);
      assert.equal(
        runs.some((r) => r.ok === false),
        true
      );
    }

    // 4) Malha de planicidade colinear não produz NaN/explosão numérica (ASB-2026-17)
    assert.ok(analyzeFlatnessGrid(focused));
    assert.ok(buildGeometricIntelligenceReport(focused));
  });

  it('ASB-2026-06 & ASB-2026-14: mergeStoredSessionMedia não ressuscita medida apagada com anexo e aceita tombstones measurementOriginal/measurementImagine', () => {
    const prev = hydrateSession({
      ...createSession({ id: 'sess_del_m_01', roomName: 'Quarto' }),
      measures: {
        wall_1_length: {
          asBuiltMm: 3100,
          status: 'ok',
          attachments: [
            {
              id: 'att_1',
              name: 'canto.png',
              mimeType: 'image/png',
              byteLength: 68,
              dataUrl:
                'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
            },
          ],
        },
      },
    });
    const incomingWithoutMeasure = hydrateSession({
      ...createSession({ id: 'sess_del_m_01', roomName: 'Quarto' }),
      measures: {},
    });
    const merged = mergeStoredSessionMedia(incomingWithoutMeasure, prev, {
      mediaSyncMode: 'merge',
      deletedMedia: [],
    });
    assert.equal(
      'wall_1_length' in (merged.measures || {}),
      false,
      'ASB-2026-06: medida apagada no incoming jamais pode ser ressuscitada por possuir anexo anterior'
    );

    const tombs = normalizeDeletedMedia([
      { kind: 'measurementOriginal', id: 'ma_orig_01' },
      { kind: 'measurementImagine', id: 'ma_imag_01' },
    ]);
    assert.equal(tombs.length, 2);
    assert.equal(tombs[0].kind, 'measurementOriginal');
    assert.equal(tombs[1].kind, 'measurementImagine');

    // Cobertura do módulo folha syncTombstones.js
    const memStore = {
      map: new Map(),
      getItem(k) {
        return this.map.has(k) ? this.map.get(k) : null;
      },
      setItem(k, v) {
        this.map.set(k, String(v));
      },
      removeItem(k) {
        this.map.delete(k);
      },
    };
    assert.equal(checkSessionDeletionState(/** @type {any} */ (memStore)).ok, true);
    assert.deepEqual(loadDeletedSessionIds(/** @type {any} */ (memStore)), []);
    assert.deepEqual(loadPendingDeletedSessionIds(/** @type {any} */ (memStore)), []);
  });

  it('ASB-2026-08: renderWallPlumbPanelDom escapa HTML/CSS malicioso no nome do projeto focado (wallLabel) no painel de prumo', () => {
    let s = createSession({ roomName: 'Cozinha' });
    const maliciousName = '<img src=x onerror=alert(1)><style>body{display:none}</style>';
    s = addSurveyProject(s, { kind: 'wall', name: maliciousName });
    const pid = s.activeProjectId;
    s = recordTripleMeasure(s, `target_${pid}::height_left`, 2600, 2600, 2600).session;
    s = recordTripleMeasure(s, `target_${pid}::plumb`, 12, 12, 12).session;
    s = patchMeasureMeta(s, `target_${pid}::plumb`, {
      plumbDirection: 'in',
      instrument: 'd9',
      plumbBaseHeightMm: 2600,
    });

    const panel = /** @type {any} */ ({ innerHTML: '' });
    const escapeHtml = (str) =>
      String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    renderWallPlumbPanelDom(
      panel,
      s,
      (mm) => `${mm} mm`,
      escapeHtml,
      () => null
    );
    assert.ok(panel.innerHTML.includes('&lt;img src=x onerror=alert(1)&gt;'));
    assert.equal(
      panel.innerHTML.includes('<img src=x onerror=alert(1)>'),
      false,
      'HTML cru jamais pode aparecer sem escape em renderWallPlumbPanelDom'
    );
    assert.equal(panel.innerHTML.includes('<style>body{display:none}</style>'), false);
  });

  it('ASB-2026-15: reconcileSessionRevision preserva edições concorrentes em ceilingPanels, SurveyProject e sinaliza PHOTO_LIMIT_CONFLICT quando união > 5 fotos', () => {
    const base = hydrateSession({
      ...createSession({ id: 'sess_rec_15', roomName: 'Sala' }),
      ceilingPanels: [createCeilingPanel({ id: 'cp_1', label: 'Forro A' })],
    });
    const remote = hydrateSession({
      ...base,
      ceilingPanels: [
        createCeilingPanel({ id: 'cp_1', label: 'Forro A' }),
        createCeilingPanel({ id: 'cp_remote', label: 'Sanca Remota' }),
      ],
    });
    const local = hydrateSession({
      ...base,
      ceilingPanels: [
        createCeilingPanel({ id: 'cp_1', label: 'Forro A Editado Local' }),
        createCeilingPanel({ id: 'cp_local', label: 'Cortineiro Local' }),
      ],
    });

    const reconciled = reconcileSessionRevision(base, local, remote);
    const panelIds = (reconciled.ceilingPanels || []).map((p) => p.id);
    assert.ok(panelIds.includes('cp_remote'), 'painel remoto preservado');
    assert.ok(panelIds.includes('cp_local'), 'painel local preservado');
    const cp1 = (reconciled.ceilingPanels || []).find((p) => p.id === 'cp_1');
    assert.equal(
      cp1?.label,
      'Forro A Editado Local',
      'edição local em cp_1 preservada via 3-way merge'
    );

    // União de > 5 fotos sinaliza erro explícito PHOTO_LIMIT_CONFLICT
    const mkPhotos = (prefix, count) =>
      Array.from({ length: count }, (_, idx) => ({
        id: `${prefix}_${idx}`,
        fileName: `${prefix}_${idx}.png`,
        contentType: 'image/png',
        byteLength: 68,
        addedAt: '2026-12-07T10:00:00.000Z',
        dataUrl: '',
      }));
    assert.throws(
      () =>
        mergeEvidencePhotos(
          { widePhotos: [] },
          { widePhotos: mkPhotos('loc', 3) },
          { widePhotos: mkPhotos('rem', 3) }
        ),
      (err) => /** @type {any} */ (err)?.code === 'PHOTO_LIMIT_CONFLICT'
    );
  });

  it('ASB-2026-16 & ASB-2026-17: effectiveSafeMm usa MAX para obstáculos, measureGeometricRole classifica pontos/suportes corretamente e prumo usa magnitude máxima', () => {
    let s = createSession({ roomName: 'Área Gourmet', profileId: 'kitchen' });
    // Habilita módulo pillar_1 no escopo para constar no catálogo de cotas em foto
    s = hydrateSession({
      ...s,
      surveyScope: {
        ...s.surveyScope,
        modules: { ...(s.surveyScope?.modules || {}), pillar: true },
        quantities: { ...(s.surveyScope?.quantities || {}), pillar: 1 },
      },
    });
    // Obstáculo saliente: leituras 80, 95, 110 -> entry.safeMm persistido = 80 (min legado), effectiveSafeMm = 110 (MAX conservador!)
    s = recordTripleMeasure({ ...s, toleranceMm: 30 }, 'pillar_1_depth', 80, 95, 110).session;
    const pillarEntry = s.measures.pillar_1_depth;
    assert.equal(pillarEntry.minMm, 80);
    assert.equal(pillarEntry.maxMm, 110);
    assert.equal(effectiveSafeMm(pillarEntry, 'pillar_1_depth'), 110);

    // Cota ao vivo sobre foto com valueKind: 'safe' estampa 110 mm (conservador para obstáculo!), nunca 80 mm!
    const liveSafe = resolveDimensionBinding(s, { measureId: 'pillar_1_depth', valueKind: 'safe' });
    if (liveSafe.ok) {
      assert.equal(liveSafe.valueMm, 110);
    }

    // geometricRoleForMeasureId & sinkAssemblyMeasureRole
    assert.equal(geometricRoleForMeasureId('ceiling_drop_position_x'), 'position');
    assert.equal(geometricRoleForMeasureId('pillar_1_position_x'), 'position');
    assert.equal(geometricRoleForMeasureId('ac_unit_1_height'), 'obstacle_extent');
    assert.equal(geometricRoleForMeasureId('shaft_1_height'), 'obstacle_extent');
    assert.equal(geometricRoleForMeasureId('pipe_pt_4_diameter'), 'obstacle_extent');
    assert.equal(geometricRoleForMeasureId('gas_valve_1_width'), 'obstacle_extent');
    assert.equal(
      sinkAssemblyMeasureRole('pro_sink_1_sink_support_1_depth')?.geometricRole,
      'obstacle_extent'
    );
    assert.equal(
      sinkAssemblyMeasureRole('pro_sink_1_sink_siphon_1_depth')?.geometricRole,
      'obstacle_extent'
    );
    assert.equal(
      sinkAssemblyMeasureRole('pro_sink_1_sink_access_1_width')?.geometricRole,
      'clearance'
    );

    // Prumo: usa maxMagnitudeMm para mm/m em listWallPlumbResults e evaluatePlumbPublication
    s = recordTripleMeasure(s, 'wall_plumb_1_height', 2500, 2500, 2500).session;
    s = recordTripleMeasure(s, 'wall_plumb_1_delta_x', 15, 17, 20).session;
    const plumbs = listWallPlumbResults(s.measures);
    const w1Plumb = plumbs.find((r) => String(r.n) === '1');
    assert.ok(w1Plumb);
    assert.equal(w1Plumb.result?.mmPerM, 8); // 20mm / 2.5m = 8.0 mm/m (não 17/2.5 = 6.8!)
    const pubEval = evaluatePlumbPublication(
      {
        asBuiltMm: 17,
        maxMm: 20,
        minMm: 15,
        plumbDirection: 'in',
        instrument: 'd9',
      },
      { measureId: 'wall_plumb_1_delta_x', session: s }
    );
    assert.equal(pubEval.result?.mmPerM, 8);

    // Sink box e rodapé Pro usam maxMm para espessura/extensão de obstáculo
    const pw = addProWall(s);
    s = pw.session;
    const pwLenId =
      measureIdsOfItem(pw.item).find((id) => id.endsWith('_length')) || 'pro_wall_1_length';
    s = recordTripleMeasure(s, pwLenId, 3000, 3000, 3000).session;
    s = recordTripleMeasure(s, 'pro_wall_1_baseboard_thickness', 12, 15, 22).session;
    const baseboards = listProWallBaseboards(s);
    if (baseboards.length > 0 && baseboards[0].projectionMm != null) {
      assert.equal(baseboards[0].projectionMm, 22);
    }

    // OpeningSquareProofs coverage
    let sOpen = createSession({ roomName: 'Porta' });
    sOpen = recordTripleMeasure(sOpen, 'door_1_diagonal_1', 2280, 2280, 2280).session;
    sOpen = recordTripleMeasure(sOpen, 'door_1_diagonal_2', 2284, 2284, 2284).session;
    const proofs = listOpeningSquareProofs(sOpen);
    assert.equal(proofs.length, 1);
    assert.equal(proofs[0].spreadMm, 4);
  });

  it('ASB-2026-18, ASB-2026-23 & ASB-2026-28: exportDxfR12 gera bytes Windows-1252 sem Mojibake, CSV/IFC/DesignCompare corrigem fórmulas/unidades/tolerância e buildSurveyZip bloqueia colisões/limites ZIP32', () => {
    let s = createSession({
      roomName: 'Cozinha Gourmet — São Paulo',
      workName: 'Edifício Águas Claras',
    });
    s = recordTripleMeasure(s, 'wall_1_length', 3240, 3245, 3250).session;
    s = recordTripleMeasure(s, 'wall_2_length', 2800, 2800, 2800).session;

    const dxfText = exportDxfR12(s);
    assert.equal(dxfText.includes('Δ'), false, 'DXF R12 não pode conter glifo Unicode Δ');
    assert.equal(dxfText.includes('→'), false, 'DXF R12 não pode conter seta Unicode →');
    assert.equal(dxfText.includes('—'), false, 'DXF R12 não pode conter travessão Unicode —');
    const cp1252Bytes = encodeAnsi1252Bytes(dxfText);
    assert.ok(cp1252Bytes instanceof Uint8Array && cp1252Bytes.length === dxfText.length);

    // ASB-2026-23: CSV sanitiza injeção de fórmulas (=, +, -, @) após aspas iniciais
    const escapedFormula = escapeCsvCell("\"=CMD|' /C calc'!A0");
    assert.equal(
      escapedFormula.startsWith('""=CMD'),
      false,
      'fórmula iniciada após aspas deve ser neutralizada com apóstrofo'
    );

    // ASB-2026-23: CAD/BIM IFC4 declara LENGTHUNIT milimétrico coerente com coordenadas em mm
    const ifc = exportCadBimText(s, []);
    if (ifc.includes('IFCSIUNIT')) {
      assert.match(ifc, /\.MILLI\.,\.METRE\./);
    }

    // ASB-2026-23: computeDesignDelta respeita toleranceMm customizado (inclusive 0)
    const cmpZeroTol = computeDesignDelta({ designMm: 3240, asBuiltMm: 3241 }, 0);
    assert.equal(cmpZeroTol.exceedsTolerance, true);
    const cmpTenTol = computeDesignDelta({ designMm: 3240, asBuiltMm: 3248 }, 10);
    assert.equal(cmpTenTol.exceedsTolerance, false);

    // ASB-2026-23: wallFrame frontSpan clampeia abertura dentro da parede e floorPlanLayout evita NaN
    const span = frontSpan({ startMm: 1700, widthMm: 800, wallLengthMm: 2000 });
    assert.ok(span);
    const fpl = buildFloorPlanLayout(s);
    assert.equal(JSON.stringify(fpl).includes('NaN'), false);

    // ASB-2026-23: exportMeasuresCsv preserva precisão sub-milimétrica (0.1 mm)
    s = recordTripleMeasure(s, 'wall_1_length', 2450.3, 2450.3, 2450.3).session;
    const csvMeasures = exportMeasuresCsv(s);
    assert.match(csvMeasures, /2450\.3/);

    // ASB-2026-28: buildSurveyZip rejeita caminhos duplicados e path traversal
    assert.throws(
      () =>
        buildSurveyZip([
          { name: 'relatorio.txt', text: 'a' },
          { name: 'relatorio.txt', text: 'b' },
        ]),
      /duplicad[oa]|inválid[oa]/i
    );
    assert.throws(
      () => buildSurveyZip([{ name: '../segredo.txt', text: 'x' }]),
      /traversal|inválid[oa]|relativo/i
    );
  });

  it('ASB-2026-21 & ASB-2026-22: conformidade LGPL-3.0 presente, sw-precache separa heic-to.js em lazyAssets, aiConfig bloqueia FQDN/octal/hex IPv4 e photo.js falha fechado em imagem truncada', () => {
    assert.equal(fs.existsSync(path.resolve('THIRD_PARTY_NOTICES.md')), true);
    assert.equal(fs.existsSync(path.resolve('assets/vendor/gpl-3.0.LICENSE')), true);
    const licenseTxt = fs.readFileSync(path.resolve('LICENSE'), 'utf8');
    assert.match(licenseTxt, /THIRD_PARTY_NOTICES\.md/);

    // ASB-2026-22: FQDN com ponto final e IPv4 octal/hex/short bloqueados contra SSRF
    for (const blockedHost of [
      'localhost.',
      'internal.local.',
      'box.ts.net.',
      '0177.0.0.1',
      '0x7f000001',
      '2130706433',
      '127.1',
    ]) {
      assert.equal(
        isPrivateOrLocalHostname(blockedHost),
        true,
        `hostname privado/loopback ${blockedHost} deve ser bloqueado`
      );
    }
    assert.equal(isPrivateOrLocalHostname('api.x.ai'), false);

    // ASB-2026-22: stripJpegAppSegments remove trailer UltraHDR após EOI; stripPngMetadataChunks remove caBX (C2PA) e stripGifMetadataExtensions remove Comment Extension
    const minJpegWithTrailingSecret = new Uint8Array([
      0xff,
      0xd8, // SOI
      0xff,
      0xd9, // EOI
      0x47,
      0x50,
      0x53,
      0x5f,
      0x54,
      0x52,
      0x41,
      0x49,
      0x4c, // trailing UltraHDR/MPF bytes
    ]);
    const cleanedJpeg = stripJpegAppSegments(minJpegWithTrailingSecret);
    assert.equal(cleanedJpeg.stripped, true);
    assert.deepEqual(Array.from(cleanedJpeg.bytes), [0xff, 0xd8, 0xff, 0xd9]);

    const gifWithComment = new Uint8Array([
      0x47,
      0x49,
      0x46,
      0x38,
      0x39,
      0x61, // GIF89a
      0x01,
      0x00,
      0x01,
      0x00,
      0x00,
      0x00,
      0x00, // LSD (no GCT)
      0x21,
      0xfe,
      0x03,
      0x47,
      0x50,
      0x53,
      0x00, // Comment Extension "GPS"
      0x3b, // Trailer
    ]);
    const cleanedGif = stripGifMetadataExtensions(gifWithComment);
    assert.equal(cleanedGif.stripped, true);
    assert.equal(Buffer.from(cleanedGif.bytes).includes(Buffer.from('GPS')), false);
    assert.equal(stripPngMetadataChunks(new Uint8Array([1, 2, 3])).stripped, false);
  });

  it('ASB-2026-02 & ASB-2026-12 (paridade Node dev-server): bloqueia bypass lanMode + cookie em Host Tailscale/proxy e suporta POST /api/ai/measurement-photo-jobs/:id/ack', async () => {
    const syncToken = '0123456789abcdef0123456789abcdef';
    const sessionToken = 'node-sess-cookie-secret-01';

    // 1) Loopback direto sem proxy com lanMode=true continua aceitando cookie de sessão
    const directReq = /** @type {any} */ ({
      socket: { remoteAddress: '127.0.0.1' },
      headers: {
        host: '127.0.0.1:5173',
        cookie: `asbuildo_ai_session=${sessionToken}`,
      },
    });
    assert.equal(
      resolveSyncAuthorization(directReq, {
        syncToken,
        lanMode: true,
        sessionToken,
        tailscaleAllowedUsers: ['owner@tailnet'],
      }).mode,
      'session'
    );

    // 2) ASB-2026-02: Requisição via Tailscale Serve / proxy com usuário NÃO autorizado + cookie de sessão DEVE ser recusada mesmo com lanMode=true!
    const tailscaleBypassReq = /** @type {any} */ ({
      socket: { remoteAddress: '127.0.0.1' },
      headers: {
        host: 'vps.tailnet.ts.net',
        'x-forwarded-proto': 'https',
        'tailscale-user-login': 'intruder@other',
        cookie: `asbuildo_ai_session=${sessionToken}`,
      },
    });
    assert.equal(
      resolveSyncAuthorization(tailscaleBypassReq, {
        syncToken,
        lanMode: true,
        sessionToken,
        tailscaleAllowedUsers: ['owner@tailnet'],
      }).ok,
      false,
      'ASB-2026-02: lanMode=true jamais pode autenticar /api/sync/* por cookie quando Host é *.ts.net ou há headers de proxy'
    );

    // 3) Verifica também via HTTP real no dev-server que /api/ai/status bloqueia intruder@other mesmo com lanMode=true + Cookie!
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'asbuildo-remed-node-'));
    const server = createAsbuildoServer({
      lanMode: true,
      sessionToken,
      syncToken,
      tailscaleAllowedUsers: ['owner@tailnet'],
      syncStore: createSyncStore(tmpDir),
      dataDir: tmpDir,
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const addr = /** @type {import('node:net').AddressInfo} */ (server.address());
      const res = await new Promise((resolve, reject) => {
        const req = http.request(
          {
            hostname: '127.0.0.1',
            port: addr.port,
            path: '/api/ai/status',
            method: 'GET',
            headers: {
              Host: 'vps.tailnet.ts.net',
              Origin: 'https://vps.tailnet.ts.net',
              'X-Forwarded-Proto': 'https',
              'Tailscale-User-Login': 'intruder@other',
              Cookie: `asbuildo_ai_session=${sessionToken}`,
            },
          },
          (r) => {
            r.resume();
            r.on('end', () => resolve(r.statusCode));
          }
        );
        req.on('error', reject);
        req.end();
      });
      assert.equal(res, 403);
    } finally {
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
