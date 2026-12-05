// @ts-check
/**
 * Controller testável: orquestração do Modo Profissional (adicionar parede/
 * abertura, encadear os campos recém-criados, escolher ângulo de giro,
 * desfazer, fechar perímetro). Mesmo formato de guideMeasuresController.js —
 * store + deps injetados, sem DOM direto.
 */

import {
  createSinkAssembly,
  configureSinkComponent,
  addSinkComponent,
  removeSinkComponent,
  sinkAssemblySteps,
  sinkAssemblySummary,
} from '../../domain/sinkAssembly.js';
import {
  addProWall,
  insertProWallAfter,
  configureProPosition,
  adoptFrontLeftReading,
  enableProElementSize,
  findPositionMeasure,
  enableWindowTopGap,
  addProOpening,
  openingMeasureQueue,
  pendingOpeningMeasureIds,
  undoLastProItem,
  setProWallTurn,
  toggleProWallDetail,
  wallDetailMeasureIds,
  wallForDetailStep,
  removeProOpening,
  closeProSequence,
  finishProSequenceOpen,
  reopenProSequence,
  walkProSequence,
  PRO_OPENING_TYPE_IDS,
} from '../../domain/proSequence.js';
import { WALL_TECHNICAL_TYPES } from '../../domain/wallPosition.js';

/**
 * @param {import('../store.js').AppStore} store
 * @param {{
 *   persist: () => { ok: boolean },
 *   openGuideAtStepId: (stepId: string) => { ok: boolean },
 * }} deps
 */
export function createProSequenceController(store, deps) {
  function getSession() {
    return store.getState().session;
  }

  /** Acrescenta uma parede e abre direto o formulário de comprimento dela. */
  function onAddWall() {
    const { session, item } = addProWall(getSession());
    store.setState({
      session,
      proActiveCreationQueue: [item.lengthMeasureId],
      proPendingAction: null,
    });
    deps.persist();
    deps.openGuideAtStepId(item.lengthMeasureId);
    return { ok: true, item };
  }

  /**
   * Insere uma parede depois da parede indicada (meio do percurso) e abre o comprimento.
   * @param {string} afterWallId
   */
  function onInsertWallAfter(afterWallId) {
    const r = insertProWallAfter(getSession(), afterWallId);
    if (!r.ok) return r;
    store.setState({
      session: r.session,
      proActiveCreationQueue: [r.item.lengthMeasureId],
      proPendingAction: null,
    });
    deps.persist();
    deps.openGuideAtStepId(r.item.lengthMeasureId);
    return { ok: true, item: r.item };
  }

  /** Abre o seletor de tipo (porta/janela/nicho/cortina) na timeline. */
  function onMeasureWindowTopGap(openingId) {
    const result = enableWindowTopGap(getSession(), openingId);
    if (!result.measureId) return { ok: false };
    store.setState({ session: result.session });
    deps.persist();
    return onEditField(result.measureId);
  }

  function onAddOpeningStart() {
    store.setState({ proPendingAction: { kind: 'openingType' } });
  }

  /** @param {string} typeId */
  function onOpeningTypeChosen(typeId) {
    if (!PRO_OPENING_TYPE_IDS.includes(typeId)) return { ok: false };
    store.setState({ proPendingAction: { kind: 'hostWall', typeId } });
    return { ok: true };
  }

  /** Cancela a escolha de tipo/parede-anfitriã em andamento, sem criar nada. */
  function onCancelPendingAction() {
    store.setState({ proPendingAction: null });
  }

  /**
   * @param {string} typeId
   * @param {string} hostWallId
   */
  function onHostWallChosen(typeId, hostWallId) {
    const r = addProOpening(getSession(), typeId, hostWallId);
    if (!r.ok) return r;
    if (typeId === 'sink') {
      store.setState({ session: r.session });
      onSinkAction(r.item.id, 'enable');
      store.setState({
        proActiveCreationQueue: null,
        proPendingAction: { kind: 'turn', wallItemId: hostWallId },
        guideListSubview: 'menu',
      });
      return { ok: true, item: r.item };
    }
    const fullQueue = openingMeasureQueue(r.item);
    const queue = WALL_TECHNICAL_TYPES[typeId]?.point
      ? fullQueue.filter((id) => /_position_[xy]$/.test(id))
      : fullQueue;
    store.setState({ session: r.session, proActiveCreationQueue: queue, proPendingAction: null });
    deps.persist();
    deps.openGuideAtStepId(queue[0]);
    return { ok: true, item: r.item };
  }

  /**
   * Chamado por guideHandlers.js's onFieldConfirmDom depois de um save
   * bem-sucedido em modo pro. Se o id confirmado é a cabeça da fila de
   * criação ativa, encadeia pro próximo campo (ou, ao esvaziar, decide o
   * que vem depois: picker de ângulo pra parede recém-criada, ou volta pra
   * timeline). Fora de uma fila ativa (edição direta via "Editar" na
   * timeline), sempre volta pra timeline — não existe "próxima etapa"
   * linear em modo pro, então não tenta adivinhar uma.
   * @param {string} confirmedStepId
   */
  function onProStepConfirmed(confirmedStepId) {
    const state = store.getState();
    const queue = state.proActiveCreationQueue;
    if (!Array.isArray(queue) || queue[0] !== confirmedStepId) {
      // Edição avulsa / extras (pé-direito padrão): quem chamou avança à
      // próxima coleta — não devolve ao menu da timeline.
      return { done: true, nextAction: 'advance' };
    }
    const rest = queue.slice(1);
    if (rest.length) {
      store.setState({ proActiveCreationQueue: rest });
      deps.openGuideAtStepId(rest[0]);
      return { done: false };
    }
    const wallItem = (state.session.proSequence || []).find(
      (it) => it.kind === 'wall' && it.lengthMeasureId === confirmedStepId
    );
    if (wallItem) {
      store.setState({
        proActiveCreationQueue: null,
        proPendingAction: { kind: 'turn', wallItemId: wallItem.id },
        guideListSubview: 'menu',
      });
      return { done: true, nextAction: 'turn' };
    }
    // Depois de medir uma abertura, volta ao coach da parede-anfitriã
    // (mais uma abertura neste trecho, ou o canto esquerda/direita).
    const openingItem = (state.session.proSequence || []).find(
      (it) =>
        it.kind === 'opening' &&
        (it.offsetMeasureId === confirmedStepId ||
          it.endOffsetMeasureId === confirmedStepId ||
          openingMeasureQueue(it).includes(confirmedStepId))
    );
    if (openingItem && openingItem.kind === 'opening') {
      store.setState({
        proActiveCreationQueue: null,
        proPendingAction: { kind: 'turn', wallItemId: openingItem.hostWallId },
        guideListSubview: 'menu',
      });
      return { done: true, nextAction: 'turn' };
    }
    const extra = wallForDetailStep(state.session, confirmedStepId);
    const extraWall = extra?.wall || null;
    if (extraWall) {
      store.setState({
        proActiveCreationQueue: null,
        proPendingAction: { kind: 'turn', wallItemId: extraWall.id },
        guideListSubview: 'menu',
      });
      return { done: true, nextAction: 'turn' };
    }
    store.setState({
      proActiveCreationQueue: null,
      proPendingAction: null,
      guideListSubview: 'menu',
    });
    return { done: true, nextAction: 'menu' };
  }

  /** Editar uma cota mantém o retorno na parede à qual ela pertence.
   * @param {string} itemId
   */
  function onResumeElement(itemId) {
    const session = getSession();
    const item = (session.proSequence || []).find(
      (it) => it.kind === 'opening' && it.id === itemId
    );
    if (!item || item.kind !== 'opening') return { ok: false };
    const pending = pendingOpeningMeasureIds(session, itemId);
    if (!pending.length) return onEditField(item.offsetMeasureId);
    store.setState({ proActiveCreationQueue: pending, proPendingAction: null });
    return deps.openGuideAtStepId(pending[0]);
  }

  function onSinkAction(itemId, action, kind, value) {
    const session = getSession();
    const item = session.proSequence.find(
      (it) => it.kind === 'opening' && it.typeId === 'sink' && it.id === itemId
    );
    if (!item || item.kind !== 'opening') return { ok: false };
    let assembly = item.sinkAssembly || createSinkAssembly(item.id);
    if (action === 'presence') assembly = configureSinkComponent(assembly, kind, value);
    else if (action === 'add') assembly = addSinkComponent(assembly, kind);
    else if (action === 'remove') assembly = removeSinkComponent(assembly, value);
    const updated = { ...item, sinkAssembly: assembly };
    const measures = { ...session.measures };
    if (action === 'remove') {
      for (const step of sinkAssemblySteps(item).filter((step) => step.sinkComponentId === value))
        delete measures[step.id];
    }
    store.setState({
      session: {
        ...session,
        measures,
        proSequence: session.proSequence.map((it) => (it.id === itemId ? updated : it)),
      },
    });
    deps.persist();
    if (action === 'collect') {
      const steps = sinkAssemblySteps(updated).filter((step) => step.sinkComponentId === value);
      const summary = sinkAssemblySummary(getSession(), updated);
      const pending = steps.filter(
        (step) => summary.fields.find((f) => f.id === step.id)?.status !== 'measured'
      );
      const queue = (pending.length ? pending : steps).map((step) => step.id);
      if (queue.length) {
        store.setState({ proActiveCreationQueue: queue, proPendingAction: null });
        return deps.openGuideAtStepId(queue[0]);
      }
    }
    return { ok: true };
  }

  function onEditField(measureId) {
    store.setState({ proActiveCreationQueue: [measureId], proPendingAction: null });
    return deps.openGuideAtStepId(measureId);
  }

  /**
   * @param {string} wallItemId
   * @param {number} turnDeg
   * @param {'left'|'right'} turnDirection
   */
  function onTurnChosen(wallItemId, turnDeg, turnDirection) {
    const session = setProWallTurn(getSession(), wallItemId, turnDeg, turnDirection);
    store.setState({ session, proPendingAction: null });
    deps.persist();
  }

  /**
   * Liga/desliga um sub-detalhe opcional de parede; ao ligar, abre direto o
   * formulário do(s) campo(s) recém-criado(s) (mesmo padrão de onAddWall).
   * @param {string} wallItemId
   * @param {'height'|'ceilingDrop'|'plumb'|'baseboard'} detail
   * @param {boolean} enabled
   */
  function onToggleWallDetail(wallItemId, detail, enabled) {
    const session = toggleProWallDetail(getSession(), wallItemId, detail, enabled);
    if (!enabled) {
      const pending = store.getState().proPendingAction;
      const stayOnWall =
        pending && pending.kind === 'turn' && pending.wallItemId === wallItemId ? pending : null;
      store.setState({
        session,
        proActiveCreationQueue: null,
        proPendingAction: stayOnWall,
        guideListSubview: 'menu',
      });
      deps.persist();
      return { ok: true };
    }
    store.setState({ session });
    deps.persist();
    const wall = session.proSequence.find((it) => it.kind === 'wall' && it.id === wallItemId);
    if (!wall || wall.kind !== 'wall') return { ok: false };
    const ids = wallDetailMeasureIds(wall, detail);
    if (!ids.length) return { ok: false };
    store.setState({ proActiveCreationQueue: ids, proPendingAction: null });
    deps.openGuideAtStepId(ids[0]);
    return { ok: true };
  }

  /**
   * @param {string} openingId
   */
  function onRemoveOpening(openingId) {
    const opening = (getSession().proSequence || []).find(
      (it) => it.kind === 'opening' && it.id === openingId
    );
    const hostWallId = opening && opening.kind === 'opening' ? opening.hostWallId : null;
    const r = removeProOpening(getSession(), openingId);
    if (!r.ok) return r;
    const pending = store.getState().proPendingAction;
    const stayOnWall =
      pending && pending.kind === 'turn' && hostWallId && pending.wallItemId === hostWallId
        ? pending
        : null;
    store.setState({
      session: r.session,
      proActiveCreationQueue: null,
      proPendingAction: stayOnWall,
      guideListSubview: 'menu',
    });
    deps.persist();
    return r;
  }

  function onUndoLast() {
    const r = undoLastProItem(getSession());
    if (!r.ok) return r;
    store.setState({ session: r.session, proPendingAction: null, proActiveCreationQueue: null });
    deps.persist();
    return r;
  }

  function onCloseSequence() {
    store.setState({ session: closeProSequence(getSession()) });
    deps.persist();
  }

  function onFinishOpen() {
    store.setState({ session: finishProSequenceOpen(getSession()), proPendingAction: null });
    deps.persist();
  }

  function onReopenSequence() {
    store.setState({ session: reopenProSequence(getSession()) });
    deps.persist();
  }

  /** @param {string} itemId @param {string|null} detail */
  function onStartPosition(itemId, detail = null) {
    const r = configureProPosition(getSession(), itemId, detail);
    if (!r.ok || !r.ids.length) return r;
    store.setState({ session: r.session, proActiveCreationQueue: r.ids, proPendingAction: null });
    deps.persist();
    deps.openGuideAtStepId(r.ids[0]);
    return r;
  }
  /** @param {string} measureId @param {string} reference @param {'min'|'center'|'max'} anchor */
  function onPositionReferenceChange(measureId, reference, anchor) {
    const found = findPositionMeasure(getSession(), measureId);
    if (!found) return;
    const r = configureProPosition(getSession(), found.item.id, found.detail, found.axis, {
      reference,
      anchor,
    });
    if (!r.ok) return;
    store.setState({ session: r.session });
    deps.persist();
  }

  /** @param {string} itemId */
  function onMeasureElementSize(itemId) {
    const r = enableProElementSize(getSession(), itemId);
    if (!r.ok) return r;
    store.setState({ session: r.session, proActiveCreationQueue: r.ids, proPendingAction: null });
    deps.persist();
    deps.openGuideAtStepId(r.ids[0]);
    return r;
  }

  function walk() {
    return walkProSequence(getSession());
  }

  /** @param {string} itemId @param {string|null} detail */
  function onAdoptFrontLeft(itemId, detail = null) {
    const r = adoptFrontLeftReading(getSession(), itemId, detail);
    if (r.ok) {
      store.setState({ session: r.session });
      deps.persist();
    }
    return r;
  }

  return {
    onAdoptFrontLeft,
    onAddWall,
    onInsertWallAfter,
    onStartPosition,
    onMeasureElementSize,
    onPositionReferenceChange,
    onAddOpeningStart,
    onMeasureWindowTopGap,
    onOpeningTypeChosen,
    onCancelPendingAction,
    onHostWallChosen,
    onProStepConfirmed,
    onEditField,
    onSinkAction,
    onResumeElement,
    onTurnChosen,
    onToggleWallDetail,
    onRemoveOpening,
    onUndoLast,
    onCloseSequence,
    onFinishOpen,
    onReopenSequence,
    walk,
  };
}
