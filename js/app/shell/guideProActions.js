// @ts-check

export function createGuideProActions({ api, store, proSequence, getSession, renderGuidePanel }) {
  // --- Modo Profissional: handlers DOM finos sobre proSequenceController ---
  // Cada um só chama o controller (que já persiste/atualiza a store) e
  // re-renderiza; nenhuma lógica de domínio mora aqui.

  function onProAddWallDom() {
    if (api.allowSurveyEdit?.() === false) return;
    proSequence.onAddWall();
    renderGuidePanel();
  }

  /** @param {string} afterWallId */
  function onProInsertWallAfterDom(afterWallId) {
    if (api.allowSurveyEdit?.() === false) return;
    proSequence.onInsertWallAfter(afterWallId);
    renderGuidePanel();
  }

  function onProAddOpeningStartDom() {
    if (api.allowSurveyEdit?.() === false) return;
    proSequence.onAddOpeningStart();
    renderGuidePanel();
  }

  /** @param {string} typeId */
  function onProOpeningTypeChosenDom(typeId) {
    proSequence.onOpeningTypeChosen(typeId);
    renderGuidePanel();
  }

  function onProCancelPendingActionDom() {
    proSequence.onCancelPendingAction();
    renderGuidePanel();
  }

  /**
   * @param {string} typeId
   * @param {string} hostWallId
   */
  function onProHostWallChosenDom(typeId, hostWallId) {
    if (api.allowSurveyEdit?.() === false) return;
    proSequence.onHostWallChosen(typeId, hostWallId);
    renderGuidePanel();
  }

  /**
   * @param {string} wallItemId
   * @param {number} turnDeg
   * @param {'left'|'right'} turnDirection
   */
  function onProTurnChosenDom(wallItemId, turnDeg, turnDirection) {
    if (api.allowSurveyEdit?.() === false) return;
    proSequence.onTurnChosen(wallItemId, turnDeg, turnDirection);
    renderGuidePanel();
  }

  /** @param {string} wallItemId */
  function onProEditTurnDom(wallItemId) {
    store.setState({ proPendingAction: { kind: 'turn', wallItemId } });
    renderGuidePanel();
  }

  /**
   * @param {string} wallItemId
   * @param {'height'|'ceilingDrop'|'plumb'|'baseboard'} detail
   * @param {boolean} enabled
   */
  function onProToggleWallDetailDom(wallItemId, detail, enabled) {
    if (api.allowSurveyEdit?.() === false) return;
    proSequence.onToggleWallDetail(wallItemId, detail, enabled);
    renderGuidePanel();
  }

  /** @param {string} openingId */
  function onProRemoveOpeningDom(openingId) {
    if (api.allowSurveyEdit?.() === false) return;
    proSequence.onRemoveOpening(openingId);
    renderGuidePanel();
  }

  function onProUndoLastDom() {
    if (api.allowSurveyEdit?.() === false) return;
    proSequence.onUndoLast();
    renderGuidePanel();
  }

  function onProCloseSequenceDom() {
    if (api.allowSurveyEdit?.() === false) return;
    proSequence.onCloseSequence();
    renderGuidePanel();
  }

  function onProReopenSequenceDom() {
    if (api.allowSurveyEdit?.() === false) return;
    proSequence.onReopenSequence();
    renderGuidePanel();
  }

  /**
   * Um único botão estático (#pro-btn-toggle-close, em #pro-action-bar)
   * cobre as duas ações — o texto/estado já é sincronizado em
   * renderGuidePanel() a partir de session.proSequenceClosed.
   */
  function onProFinishOpenDom() {
    if (api.allowSurveyEdit?.() === false) return;
    proSequence.onFinishOpen();
    renderGuidePanel();
  }

  function onProToggleCloseDom() {
    const session = getSession();
    if (session.proSequenceClosed || session.proSequenceOpen) onProReopenSequenceDom();
    else onProCloseSequenceDom();
  }
  return {
    onProAddWallDom,
    onProInsertWallAfterDom,
    onProAddOpeningStartDom,
    onProOpeningTypeChosenDom,
    onProCancelPendingActionDom,
    onProHostWallChosenDom,
    onProTurnChosenDom,
    onProEditTurnDom,
    onProToggleWallDetailDom,
    onProRemoveOpeningDom,
    onProUndoLastDom,
    onProCloseSequenceDom,
    onProReopenSequenceDom,
    onProFinishOpenDom,
    onProToggleCloseDom,
  };
}
