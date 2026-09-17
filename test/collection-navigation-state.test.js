import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAppStore } from '../js/app/store.js';
import { createGuideMeasuresController } from '../js/app/controllers/guideMeasuresController.js';
import { createProSequenceController } from '../js/app/controllers/proSequenceController.js';
import { createSession, setWidePhoto } from '../js/domain/session.js';
import { addProWall, addProOpening, proWallForMeasure } from '../js/domain/proSequence.js';
import { stepsForSession } from '../js/app/sessionHelpers.js';
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
function fixture() {
  let s = setWidePhoto(createSession({ profileId: 'generic' }), PNG);
  s = { ...s, guideViewMode: 'pro', stage: 'guided_measure', basicDescription: 'Sala' };
  s = addProWall(addProWall(s).session).session;
  s = addProOpening(s, 'window', 'prow_1').session;
  s.currentStepId = 'pro_wall_1_length';
  return s;
}
function controllers(s = fixture()) {
  const store = createAppStore({
    session: s,
    stepIndex: stepsForSession(s).findIndex((x) => x.id === s.currentStepId),
  });
  const guide = createGuideMeasuresController(store, {
    $: () => null,
    persist: () => ({ ok: true }),
  });
  const pro = createProSequenceController(store, {
    persist: () => ({ ok: true }),
    openGuideAtStepId: guide.openGuideAtStepId,
  });
  return { store, guide, pro };
}
test('troca de ambiente restaura etapa e elimina contexto efêmero sem depender de renderIntake', () => {
  const { store } = controllers();
  store.setState({
    proActiveCreationQueue: ['pro_wall_1_length'],
    proPendingAction: { kind: 'turn', wallItemId: 'prow_1' },
    guideListSubview: 'form',
    lastAiAnalysis: { source: 'old' },
    intakeDirtyFields: new Set(['description']),
  });
  const next = fixture();
  next.currentStepId = 'pro_wall_2_length';
  store.setState({ session: next });
  const state = store.getState();
  assert.equal(state.proActiveCreationQueue, null);
  assert.equal(state.proPendingAction, null);
  assert.equal(state.guideListSubview, 'menu');
  assert.equal(state.lastAiAnalysis, null);
  assert.equal(state.intakeDirtyFields.size, 0);
  assert.equal(stepsForSession(state.session)[state.stepIndex].id, 'pro_wall_2_length');
});
test('fila segue no objeto certo; salto direto para outra parede abandona a fila anterior', () => {
  const { store, guide, pro } = controllers();
  const id = store.getState().session.proSequence.find((x) => x.kind === 'opening').id;
  pro.onResumeElement(id);
  const first = store.getState().session.currentStepId;
  const queue = [...store.getState().proActiveCreationQueue];
  pro.onProStepConfirmed(first);
  assert.equal(store.getState().session.currentStepId, queue[1]);
  assert.deepEqual(store.getState().proActiveCreationQueue, queue.slice(1));
  guide.openGuideAtStepId('pro_wall_2_length');
  assert.equal(store.getState().proActiveCreationQueue, null);
  assert.equal(store.getState().proPendingAction, null);
  assert.equal(proWallForMeasure(store.getState().session, queue[1]).id, 'prow_1');
  assert.equal(proWallForMeasure(store.getState().session, 'pro_wall_2_length').id, 'prow_2');
});
test('sair da coleta ou trocar de modo encerra o encadeamento transitório', () => {
  const { store, guide, pro } = controllers();
  pro.onEditField('pro_wall_1_length');
  store.setState({ session: { ...store.getState().session, stage: 'review' } });
  assert.equal(store.getState().proActiveCreationQueue, null);
  assert.equal(store.getState().guideListSubview, 'menu');
  guide.onSetGuideViewMode('list');
  assert.equal(store.getState().proPendingAction, null);
});
test('índice é reconciliado com a etapa persistida antes da apresentação', () => {
  const { store, guide } = controllers();
  store.setState({
    session: { ...store.getState().session, currentStepId: 'pro_wall_2_length' },
    stepIndex: 0,
  });
  guide.restoreStepIndex();
  assert.equal(
    stepsForSession(store.getState().session)[store.getState().stepIndex].id,
    'pro_wall_2_length'
  );
});

test('alvo removido e picker órfão voltam ao menu sem selecionar uma coleta alheia', () => {
  const { store, guide } = controllers();
  store.setState({
    guideListSubview: 'form',
    proActiveCreationQueue: ['removido'],
    proPendingAction: { kind: 'turn', wallItemId: 'prow_removida' },
    session: { ...store.getState().session, currentStepId: 'removido' },
  });
  guide.restoreStepIndex();
  const state = store.getState();
  assert.equal(state.session.currentStepId, null);
  assert.equal(state.guideListSubview, 'menu');
  assert.equal(state.proActiveCreationQueue, null);
  assert.equal(state.proPendingAction, null);
});

test('gravar recusa um formulário pertencente a outro ambiente mesmo com o mesmo ID de medida', () => {
  const { store } = controllers();
  const guide = createGuideMeasuresController(store, {
    persist: () => ({ ok: true }),
    $: (id) =>
      id === 'guide-step-view'
        ? { dataset: { sessionId: 'ambiente-anterior', measureId: 'pro_wall_1_length' } }
        : null,
  });
  assert.deepEqual(guide.onSaveMeasure(), { ok: false, reason: 'stale_context' });
  assert.equal(store.getState().session.measures.pro_wall_1_length, undefined);
});

test('reset publica o estado anterior para invalidar trabalhos e mensagens da sessão encerrada', () => {
  const { store } = controllers();
  const before = store.getState();
  let transition;
  store.subscribe((next, prev) => {
    transition = { next, prev };
  });
  store.reset();
  assert.equal(transition.prev, before);
  assert.notEqual(transition.next.session.id, before.session.id);
});

test('N/A, refazer e aceitar recoleta recusam formulário de outro ambiente', () => {
  for (const action of ['onMarkAbsent', 'onClearAbsent', 'onAcceptSpread']) {
    const { store } = controllers();
    const before = store.getState().session;
    let writes = 0;
    const guide = createGuideMeasuresController(store, {
      $: (id) =>
        id === 'guide-step-view'
          ? { dataset: { sessionId: 'outro', measureId: before.currentStepId } }
          : null,
      persist: () => {
        writes++;
        return { ok: true };
      },
    });
    assert.equal(guide[action]().reason, 'stale_context');
    assert.equal(store.getState().session, before);
    assert.equal(writes, 0);
  }
});
