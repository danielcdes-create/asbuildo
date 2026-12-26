// @ts-check
import { recordStepNote, patchMeasureMeta, setMeasureInstrument } from '../../domain/session.js';
import { patchSurveyDocument } from '../../domain/surveyDocument.js';
import { parseUserLinear } from '../../domain/units.js';
import { resolveSpreadToleranceMm } from '../../domain/consensus.js';
import { validateStationCoordinate } from '../../domain/validationEngine.js';
import { sampleModeForMeasureId } from '../../domain/sampleStrategy.js';
import { renderLiveMeasurePreview } from '../../ui/guideView.js';
import { uiText } from '../../domain/uiSystemText.js';
import { allowsSignedMeasure } from '../../domain/measureIds.js';
import { ensureSettings, stepsForSession, resolveActiveGuideStep } from '../sessionHelpers.js';
import { isWakeLockPreferred, requestWakeLock, releaseWakeLock } from '../../domain/fieldPrefs.js';

export function createGuideReadingDraft({
  api,
  $,
  store,
  getSession,
  fmt,
  displayReadingInWorkUnit,
  renderGuideStep,
  isFreeListMenuShowing,
  onSaveMeasureDom,
  showStorageFailedMsg,
  onFieldConfirmDom,
}) {
  function selectedInstrumentFromDom() {
    const tape = $('inst-tape');
    const d9 = $('inst-d9');
    if (tape?.getAttribute('aria-pressed') === 'true') return 'tape';
    if (d9?.getAttribute('aria-pressed') === 'true') return 'd9';
    const step = resolveActiveGuideStep(getSession(), store.getState().stepIndex);
    return step?.id ? (getSession().measures?.[step.id]?.instrument ?? null) : null;
  }

  const partialReadingMessage =
    'Leituras incompletas. Complete as 3 leituras ou use “Limpar última” até esvaziar os campos para sair.';

  function clearPartialReadingWarning() {
    const msg = $('measure-msg');
    if (msg?.textContent === partialReadingMessage) msg.classList.add('hidden');
    for (const id of ['r1', 'r2', 'r3']) {
      const input = $(id);
      if (input?.getAttribute('aria-errormessage') === 'measure-msg') {
        input.removeAttribute('aria-errormessage');
        input.removeAttribute('aria-invalid');
      }
    }
  }

  const readingInputIds = ['r1', 'r2', 'r3'];
  function readingDraftKey() {
    const view = $('guide-step-view');
    const session = getSession();
    if (
      session.stage !== 'guided_measure' ||
      view?.classList.contains('hidden') ||
      view?.dataset.sessionId !== session.id ||
      !view.dataset.measureId
    )
      return null;
    return `asbuildo_reading_draft_${session.id}_${encodeURIComponent(view.dataset.measureId)}`;
  }

  function clearReadingDraft() {
    const key = readingDraftKey();
    if (!key) return;
    try {
      globalThis.localStorage.removeItem(key);
    } catch {
      /* Rascunho local indisponível. */
    }
  }

  function currentReadingRevision() {
    const measureId = $('guide-step-view')?.dataset.measureId || '';
    return getSession().measures?.[measureId]?.updatedAt || null;
  }

  function restoreReadingDraft() {
    const key = readingDraftKey();
    if (!key) return;
    try {
      const draft = JSON.parse(globalThis.localStorage.getItem(key) || 'null');
      if (
        draft?.unit !== getSession().settings?.unit ||
        draft?.revision !== currentReadingRevision() ||
        !Array.isArray(draft.readings)
      )
        return;
      readingInputIds.forEach((id, index) => {
        const input = /** @type {HTMLInputElement | null} */ ($(id));
        if (input && typeof draft.readings[index] === 'string') input.value = draft.readings[index];
      });
    } catch {
      /* A coleta confirmada ainda usa o mecanismo principal de persistência. */
    }
  }

  function persistReadingDraft() {
    const key = readingDraftKey();
    if (!key) return;
    try {
      const readings = readingInputIds.map(
        (id) => /** @type {HTMLInputElement | null} */ ($(id))?.value || ''
      );
      const measureId = $('guide-step-view')?.dataset.measureId;
      const entry = getSession().measures?.[measureId || ''];
      const original = [entry?.reading1, entry?.reading2, entry?.reading3].map(
        displayReadingInWorkUnit
      );
      if (
        !readings.some(Boolean) ||
        readings.every(Boolean) ||
        readings.every((value, index) => value === original[index])
      ) {
        globalThis.localStorage.removeItem(key);
      } else {
        globalThis.localStorage.setItem(
          key,
          JSON.stringify({
            readings,
            unit: getSession().settings?.unit,
            revision: currentReadingRevision(),
          })
        );
      }
    } catch {
      /* A coleta confirmada ainda usa o mecanismo principal de persistência. */
    }
  }

  function updateLivePreviewFromForm() {
    const s = ensureSettings(getSession());
    const r1 = /** @type {HTMLInputElement|null} */ ($('r1'));
    const r2 = /** @type {HTMLInputElement|null} */ ($('r2'));
    const r3 = /** @type {HTMLInputElement|null} */ ($('r3'));
    for (const input of [r1, r2, r3]) {
      if (input?.value?.trim() && input.getAttribute('aria-errormessage') === 'measure-msg') {
        input.removeAttribute('aria-errormessage');
        input.removeAttribute('aria-invalid');
      }
    }
    const filledCount = [r1, r2, r3].filter((input) => input?.value?.trim()).length;
    if (filledCount === 0 || filledCount === 3) clearPartialReadingWarning();
    const step = resolveActiveGuideStep(getSession(), store.getState().stepIndex);
    const entry = step?.id ? getSession().measures?.[step.id] : undefined;
    const readingsChanged = [r1, r2, r3].some(
      (input, index) =>
        (input?.value ?? '') !== displayReadingInWorkUnit(entry?.['reading' + (index + 1)])
    );
    persistReadingDraft();
    if (readingsChanged) {
      $('final-box')?.classList.add('hidden');
      const msg = $('measure-msg');
      if (msg?.classList.contains('success')) msg.classList.add('hidden');
    }
    const instNow = selectedInstrumentFromDom();
    const instHint = $('instrument-missing-hint');
    if (instHint && step) {
      const isElecFn = /(?:^|::|_)electrical_(?:\d+_)?function$/.test(step.id);
      const showHint = !isElecFn && !instNow && filledCount > 0;
      instHint.textContent = showHint
        ? uiText(
            'Selecione o instrumento (D9 Pro ou Trena 5 m) para avaliação metrológica completa.',
            'Select the instrument (D9 Pro or 5 m Tape) for full metrological evaluation.',
            s.settings.locale
          )
        : '';
      instHint.classList.toggle('hidden', !showHint);
    }
    renderLiveMeasurePreview($, {
      r1: r1?.value,
      r2: r2?.value,
      r3: r3?.value,
      settings: s.settings,
      toleranceMm: resolveSpreadToleranceMm(getSession().toleranceMm, instNow),
      fmt,
      locale: s.settings.locale,
      sampleMode: step ? sampleModeForMeasureId(step.id) : 'repeat',
      allowNegative: Boolean(step && allowsSignedMeasure(step.id)),
    });
  }

  /**
   * Atualiza preview ao digitar leitura (enter avança em onReadingKeydown).
   * @param {HTMLInputElement} [_el]
   */
  function onReadingInput(_el) {
    updateLivePreviewFromForm();
  }

  /**
   * @param {KeyboardEvent} ev
   * @param {'r1'|'r2'|'r3'} id
   */
  function onReadingKeydown(ev, id) {
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    if (id === 'r1') $('r2')?.focus();
    else if (id === 'r2') $('r3')?.focus();
    else if (id === 'r3') onFieldConfirmDom();
  }

  function onInstrumentChipDom(instrument) {
    const session = getSession();
    if (session.documentStatus === 'frozen') return;
    const step = resolveActiveGuideStep(session, store.getState().stepIndex);
    if (!step || step.kind !== 'measure') return;
    store.setState({
      session: setMeasureInstrument(session, step.id, instrument),
    });
    if (api.persist()?.ok === false) {
      store.setState({ session });
      return;
    }
    const d9 = $('inst-d9');
    const tape = $('inst-tape');
    d9?.setAttribute('aria-pressed', String(instrument === 'd9'));
    tape?.setAttribute('aria-pressed', String(instrument === 'tape'));
    updateLivePreviewFromForm();
  }

  function syncWakeLockForStage() {
    const stage = getSession().stage;
    if (stage === 'guided_measure' && isWakeLockPreferred()) {
      void requestWakeLock();
    } else {
      void releaseWakeLock();
    }
  }

  function readDatumFields() {
    const origin = /** @type {HTMLInputElement|null} */ ($('datum-origin-note'));
    const label = /** @type {HTMLInputElement|null} */ ($('datum-level-label'));
    const mmEl = /** @type {HTMLInputElement|null} */ ($('datum-level-mm'));
    const mmRaw = mmEl?.value?.trim() ?? '';
    const mm = mmRaw === '' ? null : Number(String(mmRaw).replace(',', '.'));
    return {
      originNote: origin?.value || '',
      levelMarkLabel: label?.value || '',
      levelMarkMm: Number.isFinite(mm) ? mm : null,
    };
  }

  function readNoteDraft() {
    const session = getSession();
    const step = resolveActiveGuideStep(session, store.getState().stepIndex);
    const owner = $('guide-step-view')?.dataset;
    if (owner && (owner.sessionId !== session.id || owner.measureId !== step?.id)) return null;
    if (!step || step.kind === 'measure') return null;
    return {
      sessionId: session.id,
      stepId: step.id,
      notes: /** @type {HTMLTextAreaElement|null} */ ($('free-notes'))?.value ?? '',
      evidenceRef: /_sink_/.test(step.id)
        ? /** @type {HTMLInputElement|null} */ ($('sink-note-evidence'))?.value.trim() || ''
        : null,
      datum: step.id === 'setup_datum' ? readDatumFields() : null,
    };
  }

  /** @param {NonNullable<ReturnType<typeof readNoteDraft>>} draft */
  function saveNoteDraft(draft) {
    if (getSession().documentStatus === 'frozen') return { ok: false, reason: 'frozen' };
    // Um timer antigo nunca pode escrever na sessão ou etapa que abriu depois.
    if (getSession().id !== draft.sessionId) return { ok: false, reason: 'stale' };
    let session = recordStepNote(getSession(), draft.stepId, draft.notes);
    if (draft.evidenceRef !== null) {
      session = {
        ...session,
        measures: {
          ...session.measures,
          [draft.stepId]: {
            ...session.measures[draft.stepId],
            evidenceRef: draft.evidenceRef,
          },
        },
      };
    }
    if (draft.datum) session = patchSurveyDocument(session, { datum: draft.datum });
    const previous = getSession();
    store.setState({ session });
    const saved = api.persist();
    if (saved?.ok === false) {
      store.setState({ session: previous });
      showStorageFailedMsg();
      return { ok: false, reason: 'storage_failed' };
    }
    if (session.currentStepId === draft.stepId) api.renderStepAttachments(draft.stepId);
    api.updateAppChrome?.();
    return { ok: true };
  }

  /** @type {ReturnType<typeof setTimeout>|null} */
  let noteAutosaveTimer = null;
  /** @type {ReturnType<typeof readNoteDraft>} */
  let pendingNoteDraft = null;

  function flushNoteAutosave() {
    if (noteAutosaveTimer) clearTimeout(noteAutosaveTimer);
    noteAutosaveTimer = null;
    const draft = pendingNoteDraft;
    pendingNoteDraft = null;
    if (draft) saveNoteDraft(draft);
  }

  function onSaveNoteDom() {
    if (api.allowSurveyEdit?.() === false) return { ok: false, reason: 'frozen' };
    const draft = readNoteDraft();
    if (!draft) return { ok: false, reason: 'no_draft' };
    if (noteAutosaveTimer) clearTimeout(noteAutosaveTimer);
    noteAutosaveTimer = null;
    pendingNoteDraft = null;
    return saveNoteDraft(draft) || { ok: true };
  }

  /**
   * O debounce guarda o conteúdo da etapa no momento da digitação.
   * Navegar antes dos 800 ms descarrega esse rascunho antes de trocar o formulário.
   */
  function queueNoteAutosave() {
    if (getSession().documentStatus === 'frozen') return;
    const draft = readNoteDraft();
    if (!draft) return;
    api.setSaveStatus?.('saving');
    if (noteAutosaveTimer) clearTimeout(noteAutosaveTimer);
    pendingNoteDraft = draft;
    noteAutosaveTimer = setTimeout(() => {
      flushNoteAutosave();
    }, 800);
  }

  /** @param {{ id: string }} step */
  function persistDatumFields(step) {
    if (step?.id !== 'setup_datum') return;
    if (getSession().documentStatus === 'frozen') return;
    store.setState({
      session: patchSurveyDocument(getSession(), { datum: readDatumFields() }),
    });
    api.persist();
  }

  /**
   * Garante que um campo extra (`#station-mm`, `#plumb-*`, etc.) realmente pertence à
   * medida e à sessão esperadas antes de gravar metadados, evitando que um evento tardio
   * de troca de etapa grave a coordenada de `height_1` em `height_2`.
   * @param {HTMLElement|null|undefined} el
   * @param {string} stepId
   * @param {string} sessionId
   */
  function isTradeExtraOwnedBy(el, stepId, sessionId) {
    if (!el) return false;
    if (!el.dataset) return true;
    const elMeasure = el.dataset.measureId || '';
    const elSession = el.dataset.sessionId || '';
    if (!elMeasure || elMeasure !== stepId) return false;
    if (elSession && elSession !== sessionId) return false;
    return true;
  }

  /**
   * @param {HTMLElement|null|undefined} el
   * @param {string} stepId
   * @param {string} sessionId
   */
  function isFormFieldOwnedBy(el, stepId, sessionId) {
    if (!el) return false;
    if (!el.dataset) return true;
    const elMeasure = el.dataset.measureId || '';
    const elSession = el.dataset.sessionId || '';
    if (elMeasure && elMeasure !== stepId) return false;
    if (elSession && elSession !== sessionId) return false;
    return true;
  }

  function commitFocusedMeasureControlBlur() {
    if (typeof document === 'undefined') return;
    const active = /** @type {HTMLElement|null} */ (document.activeElement);
    if (!active || typeof active.blur !== 'function') return;
    const wrap = $('measure-form-wrap');
    if (wrap && typeof wrap.contains === 'function' && wrap.contains(active)) {
      active.blur();
    }
  }

  /**
   * @param {import('../../domain/session.js').Session} session
   * @param {{ id: string, title?: string }} step
   * @param {HTMLInputElement|null} stationEl
   */
  function syncStationCoordinateWarningDom(session, step, stationEl) {
    const warnEl = $('station-mm-warning');
    if (!warnEl) return;
    if (!stationEl || !isTradeExtraOwnedBy(stationEl, step.id, session.id)) {
      warnEl.textContent = '';
      warnEl.classList.add('hidden');
      return;
    }
    const raw = stationEl.value.trim();
    if (!raw) {
      warnEl.textContent = '';
      warnEl.classList.add('hidden');
      return;
    }
    const settings = ensureSettings(session).settings;
    const parsed = parseUserLinear(raw, settings);
    if (!parsed.ok) {
      warnEl.textContent = 'Informe a coordenada da estação usando apenas número válido.';
      warnEl.classList.remove('hidden');
      return;
    }
    const notesEl = /** @type {HTMLInputElement|HTMLTextAreaElement|null} */ ($('measure-notes'));
    const hasNote = Boolean(
      notesEl && isFormFieldOwnedBy(notesEl, step.id, session.id) && notesEl.value.trim()
    );
    const check = validateStationCoordinate(session, step.id, parsed.mm, {
      hasNote,
      stepTitle: step.title || step.id,
    });
    if (!check.ok && check.warning) {
      warnEl.textContent = check.warning;
      warnEl.classList.remove('hidden');
    } else {
      warnEl.textContent = '';
      warnEl.classList.add('hidden');
    }
  }

  /** @param {Event} [ev] */
  function onTradeExtraInputDom(ev) {
    const target =
      ev?.target && typeof ev.target === 'object' ? /** @type {HTMLElement} */ (ev.target) : null;
    if (!target || target.id !== 'station-mm') return;
    const session = getSession();
    const step = resolveActiveGuideStep(session, store.getState().stepIndex);
    if (!step || step.kind !== 'measure') return;
    syncStationCoordinateWarningDom(session, step, /** @type {HTMLInputElement} */ (target));
  }

  /** @param {Event} [ev] */
  function onTradeExtraChangeDom(ev) {
    if (api.allowSurveyEdit?.() === false) return;
    const session = getSession();
    const extrasHost = $('measure-trade-extras');
    const target =
      ev?.target && typeof ev.target === 'object' ? /** @type {HTMLElement} */ (ev.target) : null;
    const explicitSessionId = target?.dataset?.sessionId || extrasHost?.dataset?.sessionId || '';
    if (explicitSessionId && explicitSessionId !== session.id) return;
    const explicitMeasureId = target?.dataset?.measureId || extrasHost?.dataset?.measureId || '';
    const allSteps = stepsForSession(session);
    const step = explicitMeasureId
      ? allSteps.find((s) => s.kind === 'measure' && s.id === explicitMeasureId) || null
      : resolveActiveGuideStep(session, store.getState().stepIndex);
    if (!step || step.kind !== 'measure') return;
    const settings = ensureSettings(session).settings;
    /** @type {Record<string, unknown>} */
    const patch = {};

    // Se o evento disparou diretamente de um controle identificado (mesmo durante uma
    // transição de etapa que já substituiu o DOM ativo), grava somente esse controle
    // na medida dona original (`target.dataset.measureId`).
    if (target?.id === 'station-mm' && target.dataset?.measureId === step.id) {
      const stationInput = /** @type {HTMLInputElement} */ (target);
      syncStationCoordinateWarningDom(session, step, stationInput);
      const raw = stationInput.value.trim();
      if (!raw) patch.stationMm = null;
      else {
        const parsed = parseUserLinear(raw, settings);
        if (parsed.ok) patch.stationMm = parsed.mm;
      }
      if (!Object.keys(patch).length) return;
      store.setState({ session: patchMeasureMeta(session, step.id, patch) });
      api.persist();
      return;
    }

    const host = /** @type {HTMLSelectElement|null} */ ($('host-wall-id'));
    const swing = /** @type {HTMLSelectElement|null} */ ($('door-swing'));
    const plumb = /** @type {HTMLSelectElement|null} */ ($('plumb-direction'));
    const plumbPos = /** @type {HTMLSelectElement|null} */ ($('plumb-min-position'));
    const plumbBaseH = /** @type {HTMLInputElement|null} */ ($('plumb-base-height'));
    const plumbPosX = /** @type {HTMLInputElement|null} */ ($('plumb-position-x'));
    const plumbStartH = /** @type {HTMLInputElement|null} */ ($('plumb-start-height'));
    const plumbEndH = /** @type {HTMLInputElement|null} */ ($('plumb-end-height'));
    const stationEl = /** @type {HTMLInputElement|null} */ ($('station-mm'));
    const plane = /** @type {HTMLSelectElement|null} */ ($('plane-kind'));
    if (isTradeExtraOwnedBy(host, step.id, session.id) && host)
      patch.hostWallId = host.value || null;
    if (isTradeExtraOwnedBy(swing, step.id, session.id) && swing) patch.swing = swing.value || null;
    if (isTradeExtraOwnedBy(plumb, step.id, session.id) && plumb)
      patch.plumbDirection = plumb.value || null;
    if (isTradeExtraOwnedBy(plumbPos, step.id, session.id) && plumbPos)
      patch.minPosition = plumbPos.value || null;
    if (isTradeExtraOwnedBy(plumbBaseH, step.id, session.id) && plumbBaseH) {
      const raw = plumbBaseH.value.trim();
      if (!raw) patch.plumbBaseHeightMm = null;
      else {
        const parsed = parseUserLinear(raw, settings);
        if (parsed.ok && parsed.mm > 0) patch.plumbBaseHeightMm = parsed.mm;
      }
    }
    if (isTradeExtraOwnedBy(plumbPosX, step.id, session.id) && plumbPosX) {
      const raw = plumbPosX.value.trim();
      if (!raw) patch.plumbPositionXMm = null;
      else {
        const parsed = parseUserLinear(raw, settings);
        if (parsed.ok && parsed.mm >= 0) patch.plumbPositionXMm = parsed.mm;
      }
    }
    if (isTradeExtraOwnedBy(plumbStartH, step.id, session.id) && plumbStartH) {
      const raw = plumbStartH.value.trim();
      if (!raw) patch.plumbStartHeightMm = null;
      else {
        const parsed = parseUserLinear(raw, settings);
        if (parsed.ok && parsed.mm >= 0) patch.plumbStartHeightMm = parsed.mm;
      }
    }
    if (isTradeExtraOwnedBy(plumbEndH, step.id, session.id) && plumbEndH) {
      const raw = plumbEndH.value.trim();
      if (!raw) patch.plumbEndHeightMm = null;
      else {
        const parsed = parseUserLinear(raw, settings);
        if (parsed.ok && parsed.mm > 0) patch.plumbEndHeightMm = parsed.mm;
      }
    }
    if (isTradeExtraOwnedBy(stationEl, step.id, session.id) && stationEl) {
      syncStationCoordinateWarningDom(session, step, stationEl);
      const raw = stationEl.value.trim();
      if (!raw) patch.stationMm = null;
      else {
        const parsed = parseUserLinear(raw, settings);
        if (parsed.ok) patch.stationMm = parsed.mm;
      }
    }
    if (isTradeExtraOwnedBy(plane, step.id, session.id) && plane)
      patch.planeKind = plane.value || null;
    if (!Object.keys(patch).length) return;
    store.setState({ session: patchMeasureMeta(session, step.id, patch) });
    if (api.persist()?.ok === false) {
      store.setState({ session });
      renderGuideStep();
    }
  }

  /**
   * @param {{ id: string }} currentStep
   * @param {import('../../domain/session.js').Session} session
   * @param {import('../../domain/session.js').MeasureEntry|undefined} prevEntry
   */
  function collectOwnedStepMetaChanges(currentStep, session, prevEntry) {
    const settings = ensureSettings(session).settings;
    /** @type {Parameters<typeof patchMeasureMeta>[2]} */
    const metaPatch = {};
    const notesEl = /** @type {HTMLTextAreaElement|null} */ ($('measure-notes'));
    if (notesEl && isFormFieldOwnedBy(notesEl, currentStep.id, session.id)) {
      const curNotes = notesEl.value ?? '';
      const prevNotes = prevEntry?.notes ?? '';
      if (curNotes !== prevNotes && (prevEntry || curNotes.trim() !== '')) {
        metaPatch.notes = curNotes;
      }
    }
    const designEl = /** @type {HTMLInputElement|null} */ ($('design-mm'));
    if (designEl && isFormFieldOwnedBy(designEl, currentStep.id, session.id)) {
      const prevDesignShown = displayReadingInWorkUnit(prevEntry?.designMm);
      if ((designEl.value ?? '') !== prevDesignShown) {
        const designRaw = designEl.value.trim();
        if (designRaw === '') {
          if (prevEntry?.designMm != null) metaPatch.designMm = null;
        } else {
          const parsed = parseUserLinear(designRaw, settings);
          if (parsed.ok && parsed.mm !== (prevEntry?.designMm ?? null)) {
            metaPatch.designMm = parsed.mm;
          }
        }
      }
    }
    /**
     * @param {string} elId
     * @param {number|null|undefined} prevVal
     * @param {boolean} allowZero
     */
    const diffLinearExtra = (elId, prevVal, allowZero) => {
      const el = /** @type {HTMLInputElement|null} */ ($(elId));
      if (!el || !isTradeExtraOwnedBy(el, currentStep.id, session.id)) return undefined;
      const prevShown = displayReadingInWorkUnit(prevVal);
      if ((el.value ?? '') === prevShown) return undefined;
      const raw = el.value.trim();
      if (!raw) return prevVal != null ? null : undefined;
      const parsed = parseUserLinear(raw, settings);
      if (!parsed.ok) return undefined;
      if (allowZero ? parsed.mm < 0 : parsed.mm <= 0) return undefined;
      return parsed.mm !== (prevVal ?? null) ? parsed.mm : undefined;
    };
    const nextStation = diffLinearExtra('station-mm', prevEntry?.stationMm, true);
    if (nextStation !== undefined) metaPatch.stationMm = nextStation;
    const nextPlumbBaseH = diffLinearExtra(
      'plumb-base-height',
      prevEntry?.plumbBaseHeightMm,
      false
    );
    if (nextPlumbBaseH !== undefined) metaPatch.plumbBaseHeightMm = nextPlumbBaseH;
    const nextPlumbPosX = diffLinearExtra('plumb-position-x', prevEntry?.plumbPositionXMm, true);
    if (nextPlumbPosX !== undefined) metaPatch.plumbPositionXMm = nextPlumbPosX;
    const nextPlumbStartH = diffLinearExtra(
      'plumb-start-height',
      prevEntry?.plumbStartHeightMm,
      true
    );
    if (nextPlumbStartH !== undefined) metaPatch.plumbStartHeightMm = nextPlumbStartH;
    const nextPlumbEndH = diffLinearExtra('plumb-end-height', prevEntry?.plumbEndHeightMm, false);
    if (nextPlumbEndH !== undefined) metaPatch.plumbEndHeightMm = nextPlumbEndH;

    /**
     * @param {string} elId
     * @param {string|null|undefined} prevVal
     */
    const diffSelectExtra = (elId, prevVal) => {
      const el = /** @type {HTMLSelectElement|null} */ ($(elId));
      if (!el || !isTradeExtraOwnedBy(el, currentStep.id, session.id)) return undefined;
      const nextVal = el.value || null;
      if (!prevEntry && nextVal === null) return undefined;
      return nextVal !== (prevVal ?? null) ? nextVal : undefined;
    };
    const nextPlumbDir = diffSelectExtra('plumb-direction', prevEntry?.plumbDirection);
    if (nextPlumbDir !== undefined) metaPatch.plumbDirection = nextPlumbDir;
    const nextMinPos = diffSelectExtra('plumb-min-position', prevEntry?.minPosition);
    if (nextMinPos !== undefined) metaPatch.minPosition = nextMinPos;
    const nextHostWall = diffSelectExtra('host-wall-id', prevEntry?.hostWallId);
    if (nextHostWall !== undefined) metaPatch.hostWallId = nextHostWall;
    const nextSwing = diffSelectExtra('door-swing', prevEntry?.swing);
    if (nextSwing !== undefined) metaPatch.swing = nextSwing;
    const nextPlane = diffSelectExtra('plane-kind', prevEntry?.planeKind);
    if (nextPlane !== undefined) metaPatch.planeKind = nextPlane;

    return metaPatch;
  }

  /**
   * Salva as leituras da etapa atual se houver algo digitado e ainda não
   * confirmado (achado #10 da auditoria de fluidez: dava pra digitar as 3
   * leituras, esquecer de tocar "Calcular as-built" e navegar embora — a
   * etapa ficava pendente em silêncio). Reaproveita onSaveMeasureDom, que
   * já existe e já mostra a mensagem de resultado.
   * @returns {{ blocked: boolean }} blocked=true quando o salvamento foi
   *   recusado (ex.: "medida extra" custom_1..10 sem nome) — quem chamou
   *   deve permanecer na etapa atual, senão a leitura digitada some (achado
   *   da revisão adversarial ao fix #10: sem este freio, o app avançava
   *   mesmo com o salvamento recusado e o aviso sumia no re-render da
   *   PRÓXIMA etapa antes do usuário conseguir ler).
   */
  function autoSaveCurrentMeasureIfNeeded() {
    const session = getSession();
    if (
      session.stage !== 'guided_measure' ||
      session.documentStatus === 'frozen' ||
      isFreeListMenuShowing()
    ) {
      return { blocked: false };
    }
    if (store.getState().lastStorageError && api.persist()?.ok === false) return { blocked: true };
    const currentStep = resolveActiveGuideStep(getSession(), store.getState().stepIndex);
    const owner = $('guide-step-view')?.dataset;
    if (owner && (owner.sessionId !== getSession().id || owner.measureId !== currentStep?.id))
      return { blocked: false };
    if (currentStep?.kind !== 'measure') return { blocked: false };
    commitFocusedMeasureControlBlur();
    const r1 = /** @type {HTMLInputElement|null} */ ($('r1'));
    const r2 = /** @type {HTMLInputElement|null} */ ($('r2'));
    const r3 = /** @type {HTMLInputElement|null} */ ($('r3'));
    const hasUnsavedInput = Boolean(r1?.value?.trim() || r2?.value?.trim() || r3?.value?.trim());
    if (!hasUnsavedInput) {
      const existingEntry = getSession().measures?.[currentStep.id];
      const metaPatch = collectOwnedStepMetaChanges(currentStep, getSession(), existingEntry);
      if (Object.keys(metaPatch).length > 0) {
        store.setState({
          session: patchMeasureMeta(getSession(), currentStep.id, metaPatch),
        });
        return { blocked: api.persist()?.ok === false };
      }
      return { blocked: false };
    }
    // Uma coleta parcial não deve desaparecer ao navegar nem substituir
    // uma medida válida por um consenso incompleto.
    const trioCompleto = Boolean(r1?.value?.trim() && r2?.value?.trim() && r3?.value?.trim());
    if (!trioCompleto) {
      clearPartialReadingWarning();
      const msg = $('measure-msg');
      if (msg) {
        msg.className = 'alert warn';
        msg.textContent = partialReadingMessage;
        msg.classList.remove('hidden');
        msg.removeAttribute?.('hidden');
        msg.scrollIntoView?.({ block: 'nearest' });
      }
      const missing = [r1, r2, r3].find((input) => input && !input.value.trim());
      missing?.setAttribute('aria-invalid', 'true');
      missing?.setAttribute('aria-errormessage', 'measure-msg');
      missing?.focus();
      return { blocked: true };
    }
    // Campos que apenas ESPELHAM o que já está gravado não são "input não
    // salvo": renderGuideStage repovoa r1/r2/r3 (e projeto/notas) a partir da
    // própria entry, então navegar depois de salvar disparava um re-save
    // idêntico. Isso revertia em silêncio um ponto aceito com "Aceitar assim
    // mesmo" (F2) — a regravação recalcula o consenso e devolve o ponto para
    // 'recoleta', apagando as-built/seguro/spreadAccepted (achado da revisão
    // adversarial, 2026-08-05).
    const entry = getSession().measures?.[currentStep.id];
    if (entry) {
      const readingsUnchanged =
        (r1?.value ?? '') === displayReadingInWorkUnit(entry.reading1) &&
        (r2?.value ?? '') === displayReadingInWorkUnit(entry.reading2) &&
        (r3?.value ?? '') === displayReadingInWorkUnit(entry.reading3);
      if (readingsUnchanged) {
        const metaPatch = collectOwnedStepMetaChanges(currentStep, getSession(), entry);
        const pressedChip =
          $('inst-tape')?.getAttribute('aria-pressed') === 'true'
            ? 'tape'
            : $('inst-d9')?.getAttribute('aria-pressed') === 'true'
              ? 'd9'
              : null;
        const instrumentChanged = Boolean(
          pressedChip && pressedChip !== (entry.instrument ?? null)
        );
        if (Object.keys(metaPatch).length === 0 && !instrumentChanged) {
          return { blocked: false };
        }
        let nextSession = getSession();
        if (Object.keys(metaPatch).length > 0) {
          nextSession = patchMeasureMeta(nextSession, currentStep.id, metaPatch);
        }
        if (instrumentChanged && pressedChip) {
          nextSession = setMeasureInstrument(nextSession, currentStep.id, pressedChip);
        }
        store.setState({ session: nextSession });
        return { blocked: api.persist()?.ok === false };
      }
    }
    const saveResult = onSaveMeasureDom();
    return {
      blocked: ['missing_custom_label', 'storage_failed'].includes(saveResult?.reason || ''),
    };
  }
  return {
    clearPartialReadingWarning,
    clearReadingDraft,
    restoreReadingDraft,
    updateLivePreviewFromForm,
    onReadingInput,
    onReadingKeydown,
    onInstrumentChipDom,
    syncWakeLockForStage,
    flushNoteAutosave,
    onSaveNoteDom,
    queueNoteAutosave,
    persistDatumFields,
    commitFocusedMeasureControlBlur,
    onTradeExtraInputDom,
    onTradeExtraChangeDom,
    autoSaveCurrentMeasureIfNeeded,
  };
}
