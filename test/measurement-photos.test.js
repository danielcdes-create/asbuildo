import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, hydrateSession, recordTripleMeasure } from '../js/domain/session.js';
import {
  resolveDimensionBinding,
  addPhotoDimension,
  setDimensionPlacement,
  updatePhotoDimension,
  dimensionPresentation,
  dimensionMeasureCatalog,
  dimensionMeasureGroups,
} from '../js/domain/photoDimensions.js';
import { beginSurveyProject, projectSteps } from '../js/domain/surveyProjects.js';
import { markMeasureAbsent } from '../js/domain/sessionMeasures.js';
import { normalizeMeasurementPhotoState } from '../js/domain/measurementPhotos.js';
import { linearDimensionGeometry } from '../js/domain/photoDimensionGeometry.js';
import {
  nextPhotoVersion,
  mergePhotoEntities,
  mergeMeasurementPhotoState,
} from '../js/domain/photoDimensionMerge.js';
import { normalizeAcquisition } from '../js/domain/measurementAcquisition.js';
import { buildSessionFile, parseSessionFile } from '../js/domain/sessionFile.js';
import { splitSessionForMongo, joinSessionFromMongo } from '../scripts/mongo-documents.mjs';

const stamp = '2026-09-13T12:00:00.000Z';
export function photoSession() {
  let s = createSession({ profileId: 'essential' });
  s = recordTripleMeasure(s, 'wall_1_length', 2383, 2383, 2383).session;
  s.measurementPhotoAssets = {
    ma_original: {
      id: 'ma_original',
      photoId: 'mp_original',
      kind: 'original',
      mime: 'image/png',
      width: 1600,
      height: 900,
      byteLength: 42000,
      sha256: 'a'.repeat(64),
      createdAt: stamp,
    },
  };
  s.measurementPhotos = {
    mp_original: {
      id: 'mp_original',
      ownerStepId: 'wall_1_length',
      originalAssetId: 'ma_original',
      activeBaseId: 'ma_original',
      baseIds: ['ma_original'],
      caption: 'Parede',
      createdAt: stamp,
      version: nextPhotoVersion(null, 'device_a', 'op_photo'),
      deleted: false,
    },
  };
  s.measures.wall_1_length.attachments = [
    {
      id: 'att_original',
      measurementPhotoId: 'mp_original',
      dataUrl: '',
      fileName: 'parede.png',
      addedAt: stamp,
    },
  ];
  return s;
}
describe('fotos cotadas — contratos da nota técnica', () => {
  it('não usa status ok sem número, null, string, pendência ou medida fora do catálogo', () => {
    const s = photoSession(),
      binding = { measureId: 'wall_1_length', valueKind: 'asBuilt' };
    assert.equal(resolveDimensionBinding(s, binding).ok, true);
    for (const value of [null, '', NaN, Infinity, '2383'])
      assert.equal(
        resolveDimensionBinding(
          {
            ...s,
            measures: {
              ...s.measures,
              wall_1_length: { ...s.measures.wall_1_length, asBuiltMm: value },
            },
          },
          binding
        ).ok,
        false
      );
    for (const status of ['pending', 'absent', 'later', 'unmeasured', 'recollect'])
      assert.equal(
        resolveDimensionBinding(
          {
            ...s,
            measures: { ...s.measures, wall_1_length: { ...s.measures.wall_1_length, status } },
          },
          binding
        ).ok,
        false
      );
    assert.equal(
      resolveDimensionBinding(s, { measureId: 'inventada', valueKind: 'asBuilt' }).ok,
      false
    );
  });
  it('projeto focado validado entra no seletor de cotas sem exigir paredes do cômodo', () => {
    let s = beginSurveyProject(createSession({ profileId: 'essential' }), 'niche', 'Nicho suíte');
    const steps = projectSteps(s);
    assert.ok(steps.length > 2);
    const widthId = steps[0].id;
    const heightId = steps.find((step) => step.id.endsWith('::height_1')).id;
    s = recordTripleMeasure(s, widthId, 1200, 1200, 1200).session;
    s = recordTripleMeasure(s, heightId, 2100, 2100, 2100).session;
    s.measurementPhotos = {
      mp_nicho: {
        id: 'mp_nicho',
        ownerStepId: widthId,
        originalAssetId: 'ma_nicho',
        activeBaseId: 'ma_nicho',
        baseIds: ['ma_nicho'],
        relatedWallId: null,
        deleted: false,
      },
    };
    const catalog = dimensionMeasureCatalog(s);
    assert.equal(
      catalog.some((step) => step.id === widthId),
      true
    );
    assert.equal(resolveDimensionBinding(s, { measureId: widthId, valueKind: 'asBuilt' }).ok, true);
    const groups = dimensionMeasureGroups(s, s.measurementPhotos.mp_nicho);
    assert.equal(
      groups[0].some((step) => step.id === widthId),
      true
    );
    assert.equal(
      groups[0].some((step) => step.id === heightId),
      true
    );
    assert.equal(
      resolveDimensionBinding(s, { measureId: 'wall_1_length', valueKind: 'asBuilt' }).ok,
      false
    );
  });
  it('uma foto guarda várias cotas independentes; excluir uma preserva as demais e as medidas', () => {
    let s = recordTripleMeasure(photoSession(), 'wall_2_length', 1979, 1979, 1979).session;
    const first = addPhotoDimension(
      s,
      'mp_original',
      { measureId: 'wall_1_length', valueKind: 'asBuilt' },
      'device_a'
    );
    s = setDimensionPlacement(
      first.session,
      first.dimension.id,
      'ma_original',
      { ...first.dimension.placementsByBaseId.ma_original, confirmed: true },
      'device_a'
    );
    const second = addPhotoDimension(
      s,
      'mp_original',
      { measureId: 'wall_2_length', valueKind: 'safe' },
      'device_a'
    );
    s = setDimensionPlacement(
      second.session,
      second.dimension.id,
      'ma_original',
      { ...second.dimension.placementsByBaseId.ma_original, confirmed: true },
      'device_a'
    );
    const live = Object.values(s.photoDimensions).filter((d) => !d.deleted);
    assert.equal(live.length, 2);
    assert.notEqual(first.dimension.id, second.dimension.id);
    const bound1 = resolveDimensionBinding(s, first.dimension.binding);
    const bound2 = resolveDimensionBinding(s, second.dimension.binding);
    assert.equal(bound1.ok, true);
    assert.equal(bound1.valueMm, s.measures.wall_1_length.asBuiltMm);
    assert.equal(bound2.ok, true);
    assert.equal(bound2.valueMm, s.measures.wall_2_length.safeMm);
    const shown1 = dimensionPresentation(s, s.photoDimensions[first.dimension.id], 'ma_original');
    const shown2 = dimensionPresentation(s, s.photoDimensions[second.dimension.id], 'ma_original');
    assert.equal(shown1.binding.label, bound1.label);
    assert.equal(shown2.binding.label, bound2.label);
    assert.equal(shown1.exportable, true);
    assert.equal(shown2.exportable, true);
    s = updatePhotoDimension(s, first.dimension.id, { deleted: true }, 'device_a');
    const remaining = Object.values(s.photoDimensions).filter((d) => !d.deleted);
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].id, second.dimension.id);
    assert.equal(s.photoDimensions[first.dimension.id].deleted, true);
    assert.equal(s.measurementPhotos.mp_original.deleted, false);
    assert.equal(s.measures.wall_1_length.asBuiltMm, bound1.valueMm);
    assert.equal(s.measures.wall_2_length.safeMm, bound2.valueMm);
    assert.equal(dimensionPresentation(s, remaining[0], 'ma_original').exportable, true);
    const again = addPhotoDimension(
      s,
      'mp_original',
      { measureId: 'wall_1_length', valueKind: 'asBuilt' },
      'device_a'
    );
    assert.notEqual(again.dimension.id, first.dimension.id);
    assert.equal(again.session.photoDimensions[first.dimension.id].deleted, true);
    s = markMeasureAbsent(again.session, 'wall_2_length');
    assert.equal(
      resolveDimensionBinding(s, { measureId: 'wall_2_length', valueKind: 'safe' }).ok,
      false
    );
    assert.equal(
      dimensionPresentation(s, s.photoDimensions[second.dimension.id], 'ma_original').exportable,
      false
    );
    assert.throws(
      () =>
        addPhotoDimension(
          s,
          'mp_original',
          { measureId: 'wall_2_length', valueKind: 'safe' },
          'device_a'
        ),
      /Valide ou recolete/
    );
    assert.equal(s.measures.wall_1_length.asBuiltMm, bound1.valueMm);
  });
  it('rótulo acompanha recoleta sem alterar posição ou criar imagem', () => {
    let s = photoSession();
    const added = addPhotoDimension(
      s,
      'mp_original',
      { measureId: 'wall_1_length', valueKind: 'asBuilt' },
      'device_a'
    );
    s = added.session;
    const d = added.dimension,
      p = d.placementsByBaseId.ma_original;
    s = setDimensionPlacement(s, d.id, 'ma_original', { ...p, confirmed: true }, 'device_a');
    const placement = JSON.stringify(s.photoDimensions[d.id].placementsByBaseId);
    s = recordTripleMeasure(s, 'wall_1_length', 2400, 2400, 2400).session;
    assert.equal(resolveDimensionBinding(s, d.binding).valueMm, 2400);
    assert.equal(JSON.stringify(s.photoDimensions[d.id].placementsByBaseId), placement);
    assert.equal(Object.keys(s.measurementPhotoAssets).length, 1);
  });
  it('schema 7 hidrata, faz split/join e arquivo sem bytes preservando refs e proveniência', () => {
    const s = addPhotoDimension(
      photoSession(),
      'mp_original',
      { measureId: 'wall_1_length', valueKind: 'asBuilt' },
      'device_a'
    ).session;
    const hydrated = hydrateSession(s),
      split = splitSessionForMongo(hydrated),
      joined = joinSessionFromMongo(split.sessionDoc, split.media),
      parsed = parseSessionFile(buildSessionFile(joined));
    assert.equal(parsed.ok, true);
    assert.deepEqual(parsed.session.measurementPhotoAssets, hydrated.measurementPhotoAssets);
    assert.deepEqual(parsed.session.photoDimensions, hydrated.photoDimensions);
    assert.equal(
      parsed.session.measures.wall_1_length.attachments[0].measurementPhotoId,
      'mp_original'
    );
    assert.deepEqual(
      parsed.session.measures.wall_1_length.acquisition,
      hydrated.measures.wall_1_length.acquisition
    );
    assert.equal(split.media.length, 0);
    assert.equal(JSON.stringify(split.sessionDoc.body).includes('data:image/'), false);
  });
  it('normalizadores rejeitam pontos não finitos e schema futuro sem apagar dados', () => {
    const s = addPhotoDimension(
      photoSession(),
      'mp_original',
      { measureId: 'wall_1_length', valueKind: 'asBuilt' },
      'device_a'
    ).session;
    const d = Object.values(s.photoDimensions)[0];
    d.placementsByBaseId.ma_original.a.u = Infinity;
    assert.throws(() => normalizeMeasurementPhotoState(s), /Contrato/);
    assert.throws(() => hydrateSession({ sessionSchemaVersion: 999 }), /Atualize/);
    assert.equal(
      parseSessionFile({
        format: 'asbuildo-session-v1',
        session: { id: 'sess_future', sessionSchemaVersion: 999 },
      }).ok,
      false
    );
  });
  it('vetores unem objetos diferentes, guardam edição concorrente e exclusão vence', () => {
    const s = photoSession(),
      d = addPhotoDimension(
        s,
        'mp_original',
        { measureId: 'wall_1_length', valueKind: 'asBuilt' },
        'device_a'
      ).dimension;
    const a = { ...d, version: nextPhotoVersion(d.version, 'device_a', 'op_a') },
      b = { ...d, version: nextPhotoVersion(d.version, 'device_b', 'op_b') };
    const ab = mergePhotoEntities({ [d.id]: a }, { [d.id]: b }),
      ba = mergePhotoEntities({ [d.id]: b }, { [d.id]: a });
    assert.deepEqual(ab, ba);
    assert.equal(Object.keys(ab.conflicts).length, 1);
    const deleted = { ...a, deleted: true };
    assert.equal(
      mergePhotoEntities({ [d.id]: deleted }, { [d.id]: b }).entities[d.id].deleted,
      true
    );
    assert.equal(Object.keys(mergeMeasurementPhotoState(s, s).measurementPhotoAssets).length, 1);
  });
  it('normal perpendicular usa pixels intrínsecos em foto retangular', () => {
    const p = { a: { u: 0.2, v: 0.2 }, b: { u: 0.6, v: 0.6 }, offsetN: 0.03, labelPosition: null };
    const g = linearDimensionGeometry(p, 1600, 900);
    const dx = g.b.x - g.a.x,
      dy = g.b.y - g.a.y;
    assert.ok(Math.abs(dx * g.normal.x + dy * g.normal.y) < 1e-8);
    assert.equal(linearDimensionGeometry({ ...p, b: p.a }, 1600, 900), null);
  });
  it('aquisição tem slots consistentes e descarta segredos fora da allowlist', () => {
    const entry = photoSession().measures.wall_1_length;
    entry.acquisition.localKey = 'NEVER_SYNC';
    const clean = normalizeAcquisition(entry.acquisition, entry);
    assert.equal(JSON.stringify(clean).includes('NEVER_SYNC'), false);
    assert.throws(() => normalizeAcquisition(clean, { ...entry, reading2: 9 }), /Evidência/);
  });
});

it('reserva lógica fixa sessão/etapa/slot e não aceita ACK nem resposta tardia', async () => {
  const { createLaserAcquisitionController } =
    await import('../js/app/controllers/laserAcquisitionController.js');
  let context = {
    sessionId: 'sess_a',
    measureId: 'wall_1_length',
    slot: 'reading1',
    draftRevisionId: 'draft_a',
    physicalContextFingerprint: 'fp_a',
    connectionEpoch: 'conn_a',
  };
  const applied = [];
  const controller = createLaserAcquisitionController({
    getContext: () => context,
    applyReading: (target, event) => applied.push({ target, event }),
  });
  controller.reserve({ ...context, operationId: 'op_a' });
  controller.markSent('op_a');
  assert.equal(controller.accept({ operationId: 'op_a', classification: 'status' }).applied, false);
  context = { ...context, sessionId: 'sess_b' };
  assert.equal(
    controller.accept({
      operationId: 'op_a',
      classification: 'measurement',
      correlation: 'verified-cycle',
      connectionEpoch: 'conn_a',
      mm: 2126,
    }).orphaned,
    true
  );
  assert.equal(applied.length, 0);
});

it('reserva rejeita operação sem identidade e nunca aplica distância ou epoch inválidos', async () => {
  const { createLaserAcquisitionController } =
    await import('../js/app/controllers/laserAcquisitionController.js');
  const context = {
    sessionId: 'sess_a',
    measureId: 'wall_1_length',
    slot: 'reading1',
    draftRevisionId: 'draft_a',
    physicalContextFingerprint: 'fp_a',
    connectionEpoch: 'conn_a',
  };
  const applied = [];
  const controller = createLaserAcquisitionController({
    getContext: () => context,
    applyReading: (target, event) => applied.push({ target, event }),
  });
  for (const operationId of [undefined, null, '', '   '])
    assert.throws(() => controller.reserve({ ...context, operationId }), /Identidade/);
  const validEvent = {
    classification: 'measurement',
    correlation: 'verified-cycle',
    connectionEpoch: 'conn_a',
    mm: 2126,
  };
  for (const [index, invalid] of [
    { connectionEpoch: 'conn_old' },
    { connectionEpoch: undefined },
    { mm: 0 },
    { mm: -1 },
    { mm: 12.5 },
    { mm: NaN },
    { mm: Infinity },
    { mm: Number.MAX_SAFE_INTEGER + 1 },
  ].entries()) {
    const operationId = `op_invalid_${index}`;
    controller.reserve({ ...context, operationId });
    controller.markSent(operationId);
    assert.deepEqual(controller.accept({ ...validEvent, ...invalid, operationId }), {
      applied: false,
      orphaned: true,
    });
    assert.equal(controller.getState().state, 'idle');
  }
  assert.equal(applied.length, 0);
  controller.reserve({ ...context, operationId: 'op_valid' });
  controller.markSent('op_valid');
  assert.deepEqual(controller.accept({ ...validEvent, operationId: 'op_valid' }), {
    applied: true,
  });
  assert.equal(applied.length, 1);
  assert.equal(controller.accept({ ...validEvent, operationId: 'op_valid' }).applied, false);
});

it('reconciliação de três vias preserva agregados e exige escolha da medida concorrente', async () => {
  const { reconcileSessionRevision } = await import('../js/domain/sessionReconciliation.js');
  const { resolveMeasureConflict } = await import('../js/domain/measureConflicts.js');
  const base = photoSession();
  const local = recordTripleMeasure(base, 'wall_1_length', 2400, 2400, 2400).session;
  const remote = recordTripleMeasure(base, 'wall_1_length', 2500, 2500, 2500).session;
  const merged = reconcileSessionRevision(base, local, remote);
  const conflicts = Object.values(merged.measureConflicts);
  assert.equal(conflicts.length, 1);
  assert.deepEqual(conflicts[0].variants.map((e) => e.reading1).sort(), [2400, 2500]);
  assert.equal(
    resolveDimensionBinding(merged, { measureId: 'wall_1_length', valueKind: 'asBuilt' }).ok,
    false
  );
  const restored = parseSessionFile(buildSessionFile(merged));
  assert.deepEqual(restored.session.measureConflicts, merged.measureConflicts);
  const resolved = resolveMeasureConflict(merged, conflicts[0].id, 0);
  assert.equal(Object.keys(resolved.measureConflicts).length, 0);
  const repeated = reconcileSessionRevision(base, resolved, remote);
  assert.equal(Object.keys(repeated.measureConflicts).length, 0);
  const oneSide = reconcileSessionRevision(base, base, remote);
  assert.equal(oneSide.measures.wall_1_length.reading1, 2500);
  assert.equal(Object.keys(oneSide.measureConflicts).length, 0);
});
