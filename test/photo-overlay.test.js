import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
  hydrateSession,
  addWidePhoto,
  setClarifiedPhotosFromPipeline,
} from '../js/domain/session.js';
import { buildSessionFile, parseSessionFile } from '../js/domain/sessionFile.js';
import { mergeSessionBodies } from '../js/domain/sessionMerge.js';
import { wallLocalToPlan, planToWallLocal } from '../js/domain/wallFrame.js';
import {
  createPhotoOverlay,
  addOverlayAnnotation,
  photoToView,
  viewToPhoto,
  cropPhotoView,
  calibrateBaseline,
  photoPointToBaseline,
  baselineToPhotoPoint,
  mergePhotoOverlays,
  restorePhotoOverlay,
  resetPhotoOverlay,
  normalizePhotoOverlays,
  overlayReferenceReady,
  withReferenceAcceptance,
} from '../js/domain/photoOverlay.js';
import { compressPhotoDataUrlPure } from '../js/domain/photo.js';
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const fresh = () => createPhotoOverlay('image_1', 4000, 3000, 'device_a');
const almost = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} vs ${b}`);

test('foto: vetores, migração idempotente e export/import preservam base e coordenadas', () => {
  const s = addWidePhoto(createSession(), { dataUrl: PNG }).session;
  const imageId = s.widePhotos[0].id;
  s.photoOverlays = {
    [imageId]: addOverlayAnnotation(
      createPhotoOverlay(imageId, 4000, 3000, 'device_a'),
      'pin',
      [{ u: 0.2, v: 0.8 }],
      'P1',
      'device_a'
    ),
  };
  const restored = parseSessionFile(
    JSON.stringify(buildSessionFile(s, { includePhoto: true }))
  ).session;
  assert.equal(restored.widePhotos[0].dataUrl, PNG);
  assert.deepEqual(restored.photoOverlays, s.photoOverlays);
  assert.deepEqual(hydrateSession(restored).photoOverlays, restored.photoOverlays);
  assert.equal(hydrateSession({ ...s, sessionSchemaVersion: 7 }).sessionSchemaVersion, 10);
});
test('foto: cantos preservados em recorte, espelhamento, rotação e preview 300px', () => {
  for (const rotation of [0, 1, 2, 3])
    for (const flip of [false, true]) {
      const view = { rotation, flip, crop: { u: 0.2, v: 0.1, w: 0.7, h: 0.8 } },
        p = { u: 0.21, v: 0.88 };
      const v = photoToView(p, view),
        round = viewToPhoto({ u: (v.u * 300) / 300, v: (v.v * 300) / 300 }, view);
      almost(round.u, p.u);
      almost(round.v, p.v);
    }
  const calibrated = calibrateBaseline(
    fresh(),
    { u: 0.1, v: 0.8 },
    { u: 0.9, v: 0.8 },
    'wall_1',
    'wall_1_length',
    3120
  );
  assert.equal(cropPhotoView(calibrated, { u: 0.2, v: 0 }, { u: 1, v: 1 }).calibration, null);
});
test('foto: dois cantos só calibram rodapé, não fabricam Y nem perspectiva', () => {
  // O mandato prevalece: dois controles não determinam uma homografia. Fora
  // do rodapé a marca é qualitativa e não pode alimentar milímetros canônicos.
  const o = calibrateBaseline(
    fresh(),
    { u: 0.1, v: 0.8 },
    { u: 0.9, v: 0.7 },
    'wall_1',
    'wall_1_length',
    3120
  );
  for (const x of [0, 800, 1560, 3120])
    assert.deepEqual(photoPointToBaseline(o, baselineToPhotoPoint(o, x), 300), { x, y: 0, z: 0 });
  assert.throws(() => photoPointToBaseline(o, { u: 0.5, v: 0.2 }, 300), /Fora do rodapé/);
  assert.throws(() =>
    calibrateBaseline(
      fresh(),
      { u: 0.1, v: 0.8 },
      { u: 0.1, v: 0.8 },
      'wall_1',
      'wall_1_length',
      3120
    )
  );
});
test('foto: união por annotationId, desfazer causal e exclusão contra dispositivo antigo', () => {
  const o = fresh(),
    a = addOverlayAnnotation(o, 'pin', [{ u: 0.1, v: 0.8 }], 'A', 'device_a'),
    b = addOverlayAnnotation(o, 'text', [{ u: 0.8, v: 0.2 }], 'B', 'device_b');
  const merged = mergePhotoOverlays({ image_1: a }, { image_1: b }).image_1;
  assert.equal(Object.keys(merged.annotations).length, 2);
  assert.equal(Object.keys(merged.conflicts).length, 0);
  const removed = restorePhotoOverlay(a, o, 'device_a');
  assert.ok(
    Object.values(
      mergePhotoOverlays({ image_1: a }, { image_1: removed }).image_1.annotations
    ).every((a) => a.deleted)
  );
  const undone = restorePhotoOverlay(removed, a, 'device_a');
  assert.ok(
    Object.values(
      mergePhotoOverlays({ image_1: removed }, { image_1: undone }).image_1.annotations
    ).every((a) => !a.deleted)
  );
  const s = createSession();
  assert.equal(
    Object.keys(
      mergeSessionBodies(
        { ...s, photoOverlays: { image_1: a } },
        { ...s, photoOverlays: { image_1: b } }
      ).session.photoOverlays.image_1.annotations
    ).length,
    2
  );
});
test('foto: voltar ao original preserva organização e impede marcas antigas de reaparecer', () => {
  const edited = {
    ...addOverlayAnnotation(
      fresh(),
      'box',
      [
        { u: 0.1, v: 0.1 },
        { u: 0.9, v: 0.9 },
      ],
      'Parede',
      'device_a'
    ),
    wallId: 'wall_1',
    view: { rotation: 2, flip: true, crop: { u: 0.1, v: 0.1, w: 0.8, h: 0.8 } },
    lens: { model: 'radial-v1', k1: 0.2, k2: 0.05 },
    tone: { exposure: 0.4, shadows: 0.5, highlights: 0.2 },
    referenceAccepted: true,
    library: { favorite: true, cover: false, syncExcluded: true },
  };
  const reset = resetPhotoOverlay(edited, 'device_a');
  assert.deepEqual(reset.view, {
    rotation: 0,
    flip: false,
    crop: { u: 0, v: 0, w: 1, h: 1 },
  });
  assert.equal(reset.wallId, null);
  assert.equal(reset.lens, undefined);
  assert.equal(reset.tone, undefined);
  assert.equal(reset.referenceAccepted, false);
  assert.deepEqual(reset.library, edited.library);
  assert.ok(Object.values(reset.annotations).every((annotation) => annotation.deleted));
  const merged = mergePhotoOverlays({ image_1: edited }, { image_1: reset }).image_1;
  assert.ok(Object.values(merged.annotations).every((annotation) => annotation.deleted));
});
test('foto: regeneração preserva croqui anotado e ID da foto original', () => {
  let s = addWidePhoto(createSession(), { dataUrl: PNG }).session;
  s = setClarifiedPhotosFromPipeline(s, [{ dataUrl: PNG, sourceIndex: 0 }]);
  const child = s.clarifiedPhotos[0];
  s.photoOverlays = { [child.id]: createPhotoOverlay(child.id, 4000, 3000, 'device_a') };
  const next = setClarifiedPhotosFromPipeline(s, [{ dataUrl: PNG, sourceIndex: 0 }]);
  assert.ok(next.clarifiedPhotos.some((p) => p.id === child.id));
  assert.equal(next.clarifiedPhotos[0].sourceImageId, s.widePhotos[0].id);
});
test('geometria: local ↔ planta em P3 e paredes oblíquas conserva Y e Z', () => {
  // Em planta a propriedade histórica y significa Z global, nunca altura.
  for (const heading of [0, 90, 180, 270, 37, 144])
    for (const ccw of [false, true]) {
      const radians = (heading * Math.PI) / 180;
      const segment = {
        id: 'parede_3',
        from: { x: 4000, y: 3000 },
        to: { x: 4000 + 2000 * Math.cos(radians), y: 3000 + 2000 * Math.sin(radians) },
        heading,
        mm: 2000,
      };
      const p = { x: 800, y: 900, z: 600 },
        round = planToWallLocal(segment, ccw, wallLocalToPlan(segment, ccw, p));
      for (const axis of ['x', 'y', 'z']) almost(round[axis], p[axis]);
      assert.throws(() => wallLocalToPlan({ ...segment, mm: 0 }, ccw, p));
    }
});
test('foto: rejeita vetores inválidos e compressão não substitui original por 1px', () => {
  const o = fresh();
  o.view.crop.w = -1;
  assert.throws(() => normalizePhotoOverlays({ image_1: o }));
  const result = compressPhotoDataUrlPure(PNG, { maxChars: 10 });
  assert.equal(result.ok, false);
  assert.equal(result.dataUrl, '');
});

test('aceitar o croqui exige alinhamento e parede e cai quando a parede muda', () => {
  const quad = [
    { u: 0, v: 0 },
    { u: 1, v: 0 },
    { u: 1, v: 1 },
    { u: 0, v: 1 },
  ];
  const base = createPhotoOverlay('image_1', 100, 100, 'device_a');
  assert.equal(overlayReferenceReady(base), false);
  const aligned = {
    ...base,
    wallId: 'wall_1',
    comparison: { originalImageId: 'image_0', sourcePoints: quad, targetPoints: quad },
  };
  assert.equal(overlayReferenceReady(aligned), true);
  const accepted = withReferenceAcceptance(aligned, { ...aligned, referenceAccepted: true });
  assert.equal(accepted.referenceAccepted, true);
  const moved = withReferenceAcceptance(accepted, { ...accepted, wallId: 'wall_2' });
  assert.equal(moved.referenceAccepted, false);
  const bare = withReferenceAcceptance(base, { ...base, referenceAccepted: true });
  assert.equal(bare.referenceAccepted, false);
});
