import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSession, recordTripleMeasure } from '../js/domain/session.js';
import { addSurveyProject, projectMeasureId, projectSteps } from '../js/domain/surveyProjects.js';
import { existingSemanticSections, reportedQuantities } from '../js/domain/validationEngine.js';
import { exportCadBimJson, exportHumanReport } from '../js/domain/export.js';
import {
  computeFabricationContentSignature,
  reconcileFrozenProjectsAfterMerge,
} from '../js/domain/documentState.js';
import { createNetworkAdapter } from '../js/app/adapters/networkAdapter.js';
import { abortMediaOperationsForWipe } from '../js/app/adapters/measurementMediaAdapter.js';
import { createProSequenceController } from '../js/app/controllers/proSequenceController.js';
import { createGuideMeasuresController } from '../js/app/controllers/guideMeasuresController.js';
import { createAppStore } from '../js/app/store.js';
import { reconcileSessionRevision } from '../js/domain/sessionReconciliation.js';

test('ASB-24-01: quantitativos e prumos respeitam o projeto ativo', () => {
  let session = addSurveyProject(createSession(), { kind: 'niche', name: 'Nicho A' });
  const niche = session.activeProjectId;
  const plumb = projectMeasureId(niche, 'plumb');
  session = recordTripleMeasure(
    session,
    projectMeasureId(niche, 'width_1'),
    1200,
    1200,
    1200
  ).session;
  session = recordTripleMeasure(session, plumb, 6, 6, 6).session;
  session = addSurveyProject(session, { kind: 'curtain', name: 'Cortina B' });
  const curtain = session.activeProjectId;
  session = recordTripleMeasure(
    session,
    projectMeasureId(curtain, 'width_1'),
    1800,
    1800,
    1800
  ).session;
  const steps = projectSteps(session);
  assert.equal(exportCadBimJson(session, steps).validation.quantities_confirmed.width, 1);
  assert.equal(reportedQuantities(session).wall_plumb.confirmed, 0);
  assert.deepEqual(existingSemanticSections(session).plumb.existing, []);
  assert.equal(exportHumanReport(session, steps).includes(plumb), false);
  const room = { ...session, activeProjectId: 'whole' };
  assert.equal(reportedQuantities(room).width.confirmed, 0);
});

test('ASB-24-02: circulação alterada numa réplica reabre o documento congelado', () => {
  const session = addSurveyProject(createSession(), { kind: 'sink', name: 'Armário' });
  const original = { ...session, documentStatus: 'frozen' };
  const changed = {
    ...original,
    surveyProjects: original.surveyProjects.map((p) =>
      p.id === original.activeProjectId
        ? { ...p, circulationParams: { minRequiredCirculationMm: 1200 } }
        : p
    ),
  };
  assert.notEqual(
    computeFabricationContentSignature(original),
    computeFabricationContentSignature(changed)
  );
  assert.equal(reconcileFrozenProjectsAfterMerge(changed, [original]).documentStatus, 'draft');
});

test('ASB-24-04: um PUT que termina após o wipe não grava a base aceita', async () => {
  const session = createSession();
  let markStarted;
  let sendReply;
  const started = new Promise((resolve) => {
    markStarted = resolve;
  });
  const reply = new Promise((resolve) => {
    sendReply = resolve;
  });
  const network = createNetworkAdapter({
    fetch: async () => {
      markStarted();
      return reply;
    },
  });
  const pending = network.putSyncSession(session.id, { session }, { token: 'test-token' });
  await started;
  abortMediaOperationsForWipe();
  sendReply(Response.json({ ok: true, id: session.id, serverRevision: 1 }));
  assert.equal((await (await pending).json()).cancelled, true);
  assert.equal(await network.getSyncBase(session.id), null);
});

test('ASB-24-14: gravação mal sucedida desfaz a criação de parede e preserva a navegação', () => {
  const store = createAppStore();
  const previous = store.getState().session;
  const controller = createProSequenceController(store, {
    persist: () => ({ ok: false }),
    openGuideAtStepId: () => assert.fail('Navegação após falha ao persistir'),
  });
  assert.equal(controller.onAddWall().ok, false);
  assert.equal(store.getState().session, previous);
  assert.equal(store.getState().proActiveCreationQueue, null);
});

test('ASB-24-30: alterações independentes de roteiro e quantidade são preservadas', () => {
  const base = createSession();
  const local = { ...base, surveyScope: { ...base.surveyScope, profileId: 'kitchen' } };
  const remote = {
    ...base,
    surveyScope: { ...base.surveyScope, quantities: { ...base.surveyScope.quantities, door: 3 } },
  };
  const merged = reconcileSessionRevision(base, local, remote);
  assert.equal(merged.surveyScope.profileId, 'kitchen');
  assert.equal(merged.surveyScope.quantities.door, 3);
});

test('ASB-24-17: um levantamento congelado não grava por navegação, autosave ou criação no Pro', () => {
  const session = { ...createSession(), stage: 'guided_measure', documentStatus: 'frozen' };
  const store = createAppStore({ session });
  const persist = () => assert.fail('Tentativa de gravar alteração em levantamento congelado');
  const guide = createGuideMeasuresController(store, { persist, $: () => null });
  const pro = createProSequenceController(store, {
    persist,
    openGuideAtStepId: () => assert.fail(),
  });
  assert.equal(guide.onSaveMeasure().reason, 'frozen');
  assert.deepEqual(guide.flushCompleteUnsavedMeasure(), { ok: true, skipped: true });
  assert.equal(pro.onAddWall().ok, false);
  assert.equal(store.getState().session, session);
});
