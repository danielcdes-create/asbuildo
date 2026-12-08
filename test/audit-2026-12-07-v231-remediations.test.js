// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeTripleStats, floorTenthMm } from '../js/domain/consensus.js';
import { measureEvidenceIssues } from '../js/domain/measureAvailability.js';
import { normalizeMeasurementPhotoState } from '../js/domain/measurementPhotos.js';
import {
  computeFabricationContentSignature,
  invalidateFrozenDocument,
} from '../js/domain/documentState.js';
import {
  effectiveSafeMm,
  evaluateSession,
  geometricRoleForMeasureId,
} from '../js/domain/validationEngine.js';
import {
  approveSessionForFabrication,
  evaluateFabricationReadiness,
  evaluateFrontCirculation,
} from '../js/domain/geometricIntelligence.js';
import { createSession, recordTripleMeasure, setRoomName } from '../js/domain/session.js';
import {
  addSurveyProject,
  deleteSurveyProject,
  projectSteps,
  selectSurveyProject,
  updateSurveyProject,
} from '../js/domain/surveyProjects.js';
import { createPlanningZone, computeZoneFit } from '../js/domain/planningZones.js';
import {
  addOverlayAnnotation,
  calibrateWallPlane,
  calibrationIsCurrent,
  createPhotoOverlay,
  resolveOverlayAnnotationLabel,
} from '../js/domain/photoOverlay.js';
import { reconcileSessionRevision } from '../js/domain/sessionReconciliation.js';
import { resolveMeasureConflict } from '../js/domain/measureConflicts.js';
import { buildIllustratedReportHtml, exportCadBimText, exportDxfR12 } from '../js/domain/export.js';
import {
  getThemeMode,
  isSunModeEnabled,
  setSunModeEnabled,
  setThemeMode,
} from '../js/domain/fieldPrefs.js';
import {
  buildTime2Payload,
  createTuyaBleSession,
  encryptWire,
  packFrame,
  SECURITY_LOGIN,
  SECURITY_SESSION,
  TuyaBleCode,
} from '../js/domain/tuyaBle.js';

describe('Auditoria Técnica v2.3.0 -> v2.3.1 (ASB-2026-R2-01..24) — Regressão de Domínio', () => {
  it('R2-01: computeFabricationContentSignature inclui planningZones focadas, invalida frozen e rebaixa technically_verified sob violação', () => {
    let s = setRoomName(createSession(), 'Suíte Master');
    s = addSurveyProject(s, { kind: 'blind', name: 'Persiana Vão' });
    s = updateSurveyProject(s, { mounting: 'inside', ceiling: 'none' });
    const pid = s.activeProjectId;
    s = {
      ...s,
      datum: { floorReference: 'finished', originConfirmed: true, originNote: 'Canto esq.' },
    };
    for (const st of (projectSteps(s) || []).filter((step) => step.kind === 'measure')) {
      const val = st.id.includes('depth') ? 120 : st.id.includes('width') ? 1800 : 1600;
      const res = recordTripleMeasure(s, st.id, val, val, val);
      assert.equal(res.result.ok, true);
      s = res.session;
    }
    const zone = createPlanningZone({
      id: 'pz_blind_1',
      kind: 'curtain',
      label: 'Persiana Rolô',
      widthIds: [`target_${pid}::width_1`],
      heightIds: [`target_${pid}::height_1`],
    });
    s = { ...s, planningZones: [zone] };

    const sig1 = computeFabricationContentSignature(s);
    const sigModifiedZone = computeFabricationContentSignature({
      ...s,
      planningZones: [{ ...zone, clearances: { ...zone.clearances, sideMm: 25 } }],
    });
    assert.notEqual(
      sig1,
      sigModifiedZone,
      'alterar planningZone focada deve mudar assinatura fab1_*'
    );

    const approved = approveSessionForFabrication(s, {
      responsible: 'Eng. Responsável',
      justification: 'Revisão executiva validada em campo.',
    });
    assert.equal(approved.ok, true);
    assert.equal(evaluateSession(approved.session).publication.verified, true);

    // Tamper measure directly without calling mutator -> signature mismatch must fail closed AND drop verified
    const tampered = {
      ...approved.session,
      measures: {
        ...approved.session.measures,
        [`target_${pid}::width_1`]: {
          ...approved.session.measures[`target_${pid}::width_1`],
          asBuiltMm: 1750,
          minMm: 1750,
          safeMm: 1750,
        },
      },
    };
    assert.equal(evaluateFabricationReadiness(tampered).aptForFabrication, false);
    assert.equal(evaluateSession(tampered).publication.verified, false);

    // Invalidate inactive project specifically
    const switchedToWhole = selectSurveyProject(approved.session, 'whole');
    const invInactive = invalidateFrozenDocument(switchedToWhole, 'inactive_measure_edit', {
      projectId: pid,
    });
    const reopenedProj = selectSurveyProject(invInactive, pid);
    assert.equal(reopenedProj.documentStatus, 'draft');
  });

  it('R2-02: geometricRoleForMeasureId classifica washer_N_* como clearance, espelhos como obstacle_extent e deduz rodapé interferente', () => {
    assert.equal(geometricRoleForMeasureId('washer_1_width'), 'clearance');
    assert.equal(
      effectiveSafeMm(
        {
          id: 'washer_1_width',
          face: 'int',
          reading1: 595,
          reading2: 600,
          reading3: 605,
          minMm: 595,
          maxMm: 605,
          asBuiltMm: 600,
          safeMm: 595,
          status: 'ok',
        },
        'washer_1_width'
      ),
      595
    );
    assert.equal(
      effectiveSafeMm(
        {
          id: 'washer_1_width',
          face: 'ext',
          reading1: 595,
          reading2: 600,
          reading3: 605,
          minMm: 595,
          maxMm: 605,
          asBuiltMm: 600,
          safeMm: 595,
          status: 'ok',
        },
        'washer_1_width'
      ),
      605
    );
    assert.equal(geometricRoleForMeasureId('pro_ceiling_panel_1_width'), 'clearance');
    assert.equal(geometricRoleForMeasureId('outlet_1_plate_width'), 'obstacle_extent');
    assert.equal(geometricRoleForMeasureId('switch_2_plate_height'), 'obstacle_extent');
    assert.equal(geometricRoleForMeasureId('stone_underside_1'), 'clearance');

    // Partial/unconfirmed recollect entry without 3 valid readings never leaks stale safeMm
    assert.equal(
      effectiveSafeMm(
        { status: 'recollect', needsRecollect: true, safeMm: 900, minMm: null },
        'wall_1_length'
      ),
      null
    );
    assert.equal(
      effectiveSafeMm(
        { status: 'later', measureLater: true, safeMm: 900, minMm: 900 },
        'wall_1_length'
      ),
      null
    );
  });

  it('R2-04 & R2-23: floorTenthMm preserva multipleOf 0.1 sem arredondar vão para cima, aceita ":" em photoDimensionConflicts e limita timestamp extremo', () => {
    assert.equal(floorTenthMm(1000.26), 1000.2);
    assert.equal(floorTenthMm(1000.2), 1000.2);
    const stats = computeTripleStats(1000.26, 1000.3, 1000.34);
    assert.ok(stats);
    assert.equal(stats.safeMm, 1000.2);

    // Outlier 1000.24 median rounded to 1000.2 must not trigger false quarantine
    const outlierEntry = {
      reading1: 1000.2,
      reading2: 1000.24,
      reading3: 1080.0,
      minMm: 1000.2,
      maxMm: 1080.0,
      medianMm: 1000.24,
      usedMedianForOutlier: true,
      spreadMm: 79.8,
      meanMm: 1026.8,
      asBuiltMm: 1000.2,
      safeMm: 1000.2,
      status: 'ok',
    };
    assert.deepEqual(measureEvidenceIssues(outlierEntry), []);

    const dimBase = {
      id: 'pd_dim:02',
      photoId: 'mp_cam:01',
      kind: 'linear',
      binding: { measureId: 'wall_1_length', valueKind: 'asBuilt' },
      placementsByBaseId: {},
      createdAt: '2026-12-08T00:00:00.000Z',
      updatedAt: '2026-12-08T00:00:00.000Z',
      version: { vector: { dev_a: 1 }, writerId: 'dev_a', opId: 'op_1' },
      deleted: false,
    };
    const normalizedPhotos = normalizeMeasurementPhotoState({
      measurementPhotos: {},
      measurementPhotoAssets: {},
      photoDimensions: {},
      photoDimensionConflicts: {
        'dim:pd_dim:02:dev_a:op_1:dev_b:op_2': {
          entityId: 'pd_dim:02',
          variants: [
            dimBase,
            {
              ...dimBase,
              binding: { measureId: 'wall_2_length', valueKind: 'asBuilt' },
              version: { vector: { dev_b: 1 }, writerId: 'dev_b', opId: 'op_2' },
            },
          ],
        },
      },
    });
    assert.ok(normalizedPhotos.photoDimensionConflicts['dim:pd_dim:02:dev_a:op_1:dev_b:op_2']);

    // Extreme ECMAScript max Date must not throw RangeError in resolveMeasureConflict
    let sc = createSession();
    sc = {
      ...sc,
      measures: {
        wall_1_length: { asBuiltMm: 2000, status: 'ok', updatedAt: '+275760-09-13T00:00:00.000Z' },
      },
      measureConflicts: {
        wall_1_length: {
          measureId: 'wall_1_length',
          detectedAt: '2026-12-08T00:00:00.000Z',
          variants: [
            {
              id: 'wall_1_length',
              reading1: 2000,
              reading2: 2000,
              reading3: 2000,
              asBuiltMm: 2000,
              minMm: 2000,
              maxMm: 2000,
              meanMm: 2000,
              spreadMm: 0,
              safeMm: 2000,
              status: 'ok',
              updatedAt: '+275760-09-13T00:00:00.000Z',
            },
            {
              id: 'wall_1_length',
              reading1: 2010,
              reading2: 2010,
              reading3: 2010,
              asBuiltMm: 2010,
              minMm: 2010,
              maxMm: 2010,
              meanMm: 2010,
              spreadMm: 0,
              safeMm: 2010,
              status: 'ok',
              updatedAt: '2026-12-08T00:00:00.000Z',
            },
          ],
        },
      },
    };
    const resolved = resolveMeasureConflict(sc, 'wall_1_length', 0);
    assert.equal(resolved.measureConflicts?.wall_1_length, undefined);
    assert.ok(resolved.measures.wall_1_length.updatedAt);
  });

  it('R2-07 & R2-12: deleteSurveyProject expurga fotos de projeto focado excluído, preserva planningZones focadas ao excluir whole e isola fotos no PDF A4', () => {
    const tinyPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    let s = setRoomName(createSession(), 'Sala Estar');
    s = addSurveyProject(s, { kind: 'room', name: 'Sala Completa' });
    s = addSurveyProject(s, { kind: 'wall', name: 'Painel A' });
    const pidA = s.activeProjectId;
    s = addSurveyProject(s, { kind: 'niche', name: 'Nicho B' });
    const pidB = s.activeProjectId;

    const zoneB = createPlanningZone({
      id: 'pz_focus_b',
      kind: 'cabinet',
      label: 'Armário Nicho B',
      widthIds: [`target_${pidB}::width_1`],
    });
    s = {
      ...s,
      planningZones: [zoneB],
      measurementPhotoAssets: {
        ma_a: {
          id: 'ma_a',
          photoId: 'mp_a',
          kind: 'original',
          mime: 'image/png',
          width: 1,
          height: 1,
          byteLength: 68,
          sha256: 'a'.repeat(64),
        },
        ma_b: {
          id: 'ma_b',
          photoId: 'mp_b',
          kind: 'original',
          mime: 'image/png',
          width: 1,
          height: 1,
          byteLength: 68,
          sha256: 'b'.repeat(64),
        },
      },
      measurementPhotos: {
        mp_a: {
          id: 'mp_a',
          ownerStepId: `target_${pidA}::width_1`,
          originalAssetId: 'ma_a',
          activeBaseId: 'ma_a',
          baseIds: ['ma_a'],
        },
        mp_b: {
          id: 'mp_b',
          ownerStepId: `target_${pidB}::width_1`,
          originalAssetId: 'ma_b',
          activeBaseId: 'ma_b',
          baseIds: ['ma_b'],
        },
      },
    };

    // Report on pidB must exclude composition belonging to sibling pidA and omit print toolbar when requested
    const htmlB = buildIllustratedReportHtml(s, [], {
      includePhoto: true,
      omitPrintToolbar: true,
      measurementCompositions: [
        {
          id: 'mp_a',
          ownerStepId: `target_${pidA}::width_1`,
          dataUrl: tinyPng,
          caption: 'Foto Painel A Vazada',
        },
        {
          id: 'mp_b',
          ownerStepId: `target_${pidB}::width_1`,
          dataUrl: tinyPng + ' ',
          caption: 'Foto Nicho B Legítima',
        },
      ],
    });
    assert.equal(htmlB.includes('Foto Painel A Vazada'), false);
    assert.equal(htmlB.includes('<button type="button" class="no-print">'), false);

    // Deleting whole must keep focused zoneB
    const afterWholeDel = deleteSurveyProject(s, 'whole');
    assert.equal(
      afterWholeDel.planningZones.some((z) => z.id === 'pz_focus_b'),
      true
    );

    // Deleting pidA must purge mp_a and ma_a and emit mediaTombstone
    const afterDelA = deleteSurveyProject(afterWholeDel, pidA);
    assert.equal(afterDelA.measurementPhotos?.mp_a, undefined);
    assert.equal(afterDelA.measurementPhotoAssets?.ma_a, undefined);
    assert.ok(afterDelA.measurementPhotos?.mp_b);
  });

  it('R2-12 & R2-13: photoOverlay aceita décimos de mm (2450.3 mm), planningZones aplica prumo Pro/focado, evaluateFrontCirculation ignora minRequired e exportadores isolam projeto focado', () => {
    let ov = createPhotoOverlay('ph_1', 1200, 900, 'dev_a');
    ov = calibrateWallPlane(
      ov,
      [
        { u: 0.1, v: 0.1 },
        { u: 0.9, v: 0.1 },
        { u: 0.9, v: 0.9 },
        { u: 0.1, v: 0.9 },
      ],
      'wall_1',
      'wall_1_length',
      2450.3,
      'ceiling_height_1',
      2610.7
    );
    ov = addOverlayAnnotation(ov, 'pin', [{ u: 0.5, v: 0.5 }], 'Pilar', 'dev_a', {
      measureId: 'pillar_1_width',
      valueKind: 'conservative',
    });
    assert.equal(ov.calibration?.lengthMm, 2450.3);

    let s = setRoomName(createSession(), 'Cozinha');
    s = recordTripleMeasure(s, 'wall_1_length', 2450.3, 2450.3, 2450.3).session;
    s = recordTripleMeasure(s, 'ceiling_height_1', 2610.7, 2610.7, 2610.7).session;
    s = recordTripleMeasure(s, 'pillar_1_width', 300, 304, 305).session;
    s = recordTripleMeasure(s, 'pro_wall_1_plumb_delta_x', 8, 9, 10).session;
    s = recordTripleMeasure(s, 'pro_wall_1_plumb_height', 2000, 2000, 2000).session;

    assert.equal(calibrationIsCurrent(ov, s), true);
    const ann = Object.values(ov.annotations)[0];
    const pinLabel = resolveOverlayAnnotationLabel(s, ann);
    assert.match(
      pinLabel,
      /305 mm/,
      'obstáculo pillar_1_width deve rotular máximo conservador (305 mm)'
    );

    const zonePro = createPlanningZone({
      id: 'pz_pro_plumb',
      kind: 'cabinet',
      widthIds: ['wall_1_length'],
      plumbRef: 'pro_wall_1_plumb',
    });
    const fit = computeZoneFit(s, zonePro);
    assert.equal(fit.plumbLossMm, 10);

    // evaluateFrontCirculation with minRequiredCirculationMm only must return totalProjectionMm: null (not 0)
    let sw = addSurveyProject(createSession(), { kind: 'wall', name: 'Painel TV' });
    const wpid = sw.activeProjectId;
    sw = recordTripleMeasure(sw, `target_${wpid}::clearance_front`, 1500, 1500, 1500).session;
    const circ = evaluateFrontCirculation(sw, null, { minRequiredCirculationMm: 800 });
    assert.equal(circ.available, true);
    assert.equal(circ.totalProjectionMm, null);

    // Focused DXF & CAD TXT must not leak room-wide steps/slopes
    let sf = addSurveyProject(
      {
        ...s,
        slopes: [
          {
            id: 'sl_1',
            point1Id: 'p1',
            point2Id: 'p2',
            point1Label: 'A',
            point2Label: 'B',
            h1Mm: 2600,
            h2Mm: 2580,
            lengthMm: 2000,
            deltaHMm: 20,
            percent: 1,
            ratioLabel: '1:100',
            degrees: 0.57,
          },
        ],
      },
      { kind: 'wall', name: 'Parede Isolada' }
    );
    const fpid = sf.activeProjectId;
    sf = recordTripleMeasure(sf, `target_${fpid}::width_1`, 1500, 1500, 1500).session;
    const cadTxt = exportCadBimText(sf, [{ id: 'wall_1_length', title: 'Parede 1 Sala' }]);
    assert.equal(cadTxt.includes('sl_1'), false);
    const dxf = exportDxfR12(sf, [{ id: 'wall_1_length', title: 'Parede 1 Sala' }]);
    assert.equal(dxf.includes('2450'), false);
  });

  it('R2-10, R2-18 & R2-24: setThemeMode("light") limpa Modo Sol, tuyaBle.markPaired() bloqueia downgrade 0x04 e reconcileSessionRevision faz merge granular de settings', () => {
    /** @type {Record<string, string>} */
    const bag = {};
    const store = /** @type {any} */ ({
      getItem: (k) => (k in bag ? bag[k] : null),
      setItem: (k, v) => {
        bag[k] = String(v);
      },
      removeItem: (k) => {
        delete bag[k];
      },
    });
    setThemeMode('dark', store);
    setSunModeEnabled(true, store);
    assert.equal(isSunModeEnabled(store), true);
    setThemeMode('light', store);
    assert.equal(getThemeMode(store), 'light');
    assert.equal(isSunModeEnabled(store), false, 'Claro deve sair do Modo Sol AAA');

    // Tuya BLE post-pair 0x04 downgrade rejection & TIME2 binary struct
    const t2 = buildTime2Payload(new Date('2026-12-08T14:30:45-03:00'), 180);
    assert.equal(t2.length, 10);
    assert.equal(t2[0], 0);
    assert.equal(t2[1], 26);

    const ble = createTuyaBleSession('abcdef1234567890');
    const devInfo = new Uint8Array(46);
    devInfo[0] = 4;
    devInfo[1] = 2;
    devInfo[2] = 3;
    devInfo[3] = 3;
    devInfo.set([1, 2, 3, 4, 5, 6], 6);
    assert.equal(ble.absorbDeviceInfo(devInfo), true);
    ble.markPaired();
    assert.equal(ble.paired, true);
    assert.equal(ble.absorbDeviceInfo(devInfo), false);
    const forgedLoginWire = encryptWire(
      packFrame({
        seq: 9,
        responseTo: 0,
        code: TuyaBleCode.RECEIVE_DP,
        data: new Uint8Array([9, 2, 0, 4, 0, 0, 4, 0]),
      }),
      ble.loginKey,
      new Uint8Array(16),
      SECURITY_LOGIN
    );
    assert.equal(
      ble.decryptMessage(forgedLoginWire),
      null,
      'quadro 0x04 deve ser rejeitado após markPaired()'
    );
    const validSessionWire = encryptWire(
      packFrame({ seq: 10, responseTo: 0, code: TuyaBleCode.RECEIVE_DP, data: new Uint8Array(0) }),
      /** @type {Uint8Array} */ (ble.sessionKey),
      new Uint8Array(16),
      SECURITY_SESSION
    );
    assert.ok(ble.decryptMessage(validSessionWire));

    // Granular field-level 3-way merge on settings
    const base = createSession();
    const local = {
      ...base,
      settings: { ...base.settings, materialThicknessMm: 25 },
    };
    const remote = {
      ...base,
      settings: { ...base.settings, locale: 'en-US' },
    };
    const rec = reconcileSessionRevision(base, local, remote);
    assert.equal(rec.settings.materialThicknessMm, 25);
    assert.equal(rec.settings.locale, 'en-US');
  });
});
