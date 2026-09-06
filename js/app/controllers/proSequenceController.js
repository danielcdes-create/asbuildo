/**
 * Controller testável: orquestração do Modo Profissional (adicionar parede/
 * abertura, encadear os campos recém-criados, escolher ângulo de giro,
 * desfazer, fechar perímetro). Mesmo formato de guideMeasuresController.js —
 * store + deps injetados, sem DOM direto.
 */

import {
  addProWall,
  addProOpening,
  undoLastProItem,
  setProWallTurn,
  toggleProWallDetail,
  closeProSequence,
  finishProSequenceOpen,
  reopenProSequence,
  walkProSequence,
  PRO_OPENING_TYPE_IDS,
} from '../../domain/proSequence.js';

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

  /** Abre o seletor de tipo (porta/janela/nicho/cortina) na timeline. */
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
    const queue = [r.item.offsetMeasureId, ...Object.values(r.item.dimMeasureIds)];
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
          Object.values(it.dimMeasureIds).includes(confirmedStepId))
    );
    if (openingItem) {
      store.setState({
        proActiveCreationQueue: null,
        proPendingAction: { kind: 'turn', wallItemId: openingItem.hostWallId },
        guideListSubview: 'menu',
      });
      return { done: true, nextAction: 'turn' };
    }
    store.setState({
      proActiveCreationQueue: null,
      proPendingAction: null,
    });
    return { done: true, nextAction: 'advance' };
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
   * @param {'height'|'ceilingDrop'|'plumb'} detail
   * @param {boolean} enabled
   */
  function onToggleWallDetail(wallItemId, detail, enabled) {
    const session = toggleProWallDetail(getSession(), wallItemId, detail, enabled);
    store.setState({ session });
    deps.persist();
    if (!enabled) return { ok: true };
    const wall = session.proSequence.find((it) => it.kind === 'wall' && it.id === wallItemId);
    if (!wall) return { ok: false };
    const ids =
      detail === 'height'
        ? [wall.heightMeasureId]
        : detail === 'ceilingDrop'
          ? [
              wall.ceilingDrop.startMeasureId,
              wall.ceilingDrop.endMeasureId,
              wall.ceilingDrop.depthMeasureId,
            ]
          : [wall.plumb.deltaMeasureId, wall.plumb.heightMeasureId];
    store.setState({ proActiveCreationQueue: ids });
    deps.openGuideAtStepId(ids[0]);
    return { ok: true };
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

  function walk() {
    return walkProSequence(getSession());
  }

  return {
    onAddWall,
    onAddOpeningStart,
    onOpeningTypeChosen,
    onCancelPendingAction,
    onHostWallChosen,
    onProStepConfirmed,
    onTurnChosen,
    onToggleWallDetail,
    onUndoLast,
    onCloseSequence,
    onFinishOpen,
    onReopenSequence,
    walk,
  };
}
