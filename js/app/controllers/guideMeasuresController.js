// @ts-check
/**
 * Controller testável: navegação e gravação de medidas no guia.
 */

import { acquisitionForReadingInputs } from './readingEvidence.js';
import { isCustomMeasureId, allowsSignedMeasure } from '../../domain/measureIds.js';
import { faceAppliesToMeasure } from '../../domain/intExt.js';
import {
  recordTripleMeasure,
  recordPointFunction,
  acceptSpreadMeasure,
  markMeasureAbsent,
  clearMeasureAbsent,
  goToReview,
  setCurrentStepId,
  canContinueSurvey,
  setDesignMeasure,
  patchMeasureMeta,
} from '../../domain/session.js';
import { parseUserLinear, parseTripleToMm } from '../../domain/units.js';
import { validateStationCoordinate } from '../../domain/validationEngine.js';
import { t } from '../../domain/i18n.js';
import {
  stepsForSession,
  measureStepsForSession,
  persistCurrentStepFromIndex,
  restoreStepIndexFromSession,
  measureProgressForSession,
  resolveAuxiliaryGuideStep,
  resolveActiveGuideStep,
} from '../sessionHelpers.js';

/**
 * @param {import('../store.js').AppStore} store
 * @param {{
 *   persist: () => { ok: boolean },
 *   $?: (id: string) => HTMLElement|null,
 * }} deps
 */
export function createGuideMeasuresController(store, deps) {
  const $ = deps.$ ?? ((id) => document.getElementById(id));

  function restoreStepIndex() {
    const state = store.getState();
    const r = restoreStepIndexFromSession(state.session, state.stepIndex);
    const all = stepsForSession(r.session);
    const ids = new Set(all.map((step) => step.id));
    if (r.session.currentStepId && resolveAuxiliaryGuideStep(r.session.currentStepId)) {
      ids.add(r.session.currentStepId);
    }
    const queue = state.proActiveCreationQueue;
    const clearQueue = Boolean(
      queue && (queue[0] !== r.session.currentStepId || queue.some((id) => !ids.has(id)))
    );
    const pending = state.proPendingAction;
    const clearPending =
      pending?.kind === 'turn' &&
      !r.session.proSequence?.some(
        (item) => item.kind === 'wall' && item.id === pending.wallItemId
      );
    const missingTarget = !r.session.currentStepId && state.guideListSubview === 'form';
    if (
      r.stepIndex !== state.stepIndex ||
      r.session.currentStepId !== state.session.currentStepId ||
      clearQueue ||
      clearPending ||
      missingTarget
    )
      store.setState({
        session: r.session,
        stepIndex: r.stepIndex,
        ...(clearQueue ? { proActiveCreationQueue: null } : {}),
        ...(clearPending ? { proPendingAction: null } : {}),
        ...(missingTarget
          ? { guideListSubview: 'menu', proPendingAction: null, proActiveCreationQueue: null }
          : {}),
      });
  }

  function persistCurrentStep() {
    const state = store.getState();
    const session = persistCurrentStepFromIndex(state.session, state.stepIndex);
    store.setState({ session });
  }

  function selectedFace() {
    const ext = /** @type {HTMLInputElement|null} */ ($('face-ext'));
    if (ext?.checked) return 'ext';
    return 'int';
  }

  /**
   * Chip de instrumento pressionado no formulário — precisa entrar no save
   * (não só no grampo pós-save do shell): a tolerância de spread depende
   * dele (trena → resolveSpreadToleranceMm afrouxa; laser → base).
   * @returns {'d9'|'tape'|null}
   */
  function selectedInstrument() {
    if ($('inst-tape')?.getAttribute('aria-pressed') === 'true') return 'tape';
    if ($('inst-d9')?.getAttribute('aria-pressed') === 'true') return 'd9';
    return null;
  }

  function onMarkAbsent() {
    const state = store.getState();
    const step = resolveActiveGuideStep(state.session, state.stepIndex);
    if (!step || step.kind !== 'measure') return { ok: false };
    const owner = $('guide-step-view')?.dataset;
    if (owner && (owner.sessionId !== state.session.id || owner.measureId !== step.id))
      return { ok: false, reason: 'stale_context' };
    const notesEl = /** @type {HTMLTextAreaElement|null} */ ($('measure-notes'));
    const notes = notesEl?.value?.trim() || '';
    let session = state.session;
    const customLabelEl = /** @type {HTMLInputElement|null} */ ($('custom-label'));
    if (isCustomMeasureId(step.id) && customLabelEl?.value?.trim()) {
      session = {
        ...session,
        measures: {
          ...session.measures,
          [step.id]: {
            ...(session.measures[step.id] || {}),
            customLabel: customLabelEl.value.trim(),
          },
        },
      };
    }
    session = markMeasureAbsent(session, step.id, notes);
    const previous = state.session;
    store.setState({ session });
    const saved = deps.persist();
    if (saved?.ok === false) {
      store.setState({ session: previous });
      return { ok: false, reason: 'storage_failed', stepId: step.id };
    }
    return { ok: true, stepId: step.id };
  }

  function onClearAbsent() {
    const state = store.getState();
    const step = resolveActiveGuideStep(state.session, state.stepIndex);
    if (!step || step.kind !== 'measure') return { ok: false };
    const owner = $('guide-step-view')?.dataset;
    if (owner && (owner.sessionId !== state.session.id || owner.measureId !== step.id))
      return { ok: false, reason: 'stale_context' };
    const previous = state.session;
    const session = clearMeasureAbsent(state.session, step.id);
    store.setState({ session });
    const saved = deps.persist();
    if (saved?.ok === false) {
      store.setState({ session: previous });
      return { ok: false, reason: 'storage_failed' };
    }
    return { ok: true };
  }

  function onSaveMeasure() {
    const state = store.getState();
    if (state.session.documentStatus === 'frozen') return { ok: false, reason: 'frozen' };
    const step = resolveActiveGuideStep(state.session, state.stepIndex);
    if (!step || step.kind !== 'measure') return { ok: false, reason: 'not_measure' };
    const owner = $('guide-step-view')?.dataset;
    if (owner && (owner.sessionId !== state.session.id || owner.measureId !== step.id))
      return { ok: false, reason: 'stale_context' };
    const customLabel = isCustomMeasureId(step.id)
      ? /** @type {HTMLInputElement|null} */ ($('custom-label'))?.value || ''
      : undefined;
    if (isCustomMeasureId(step.id) && !String(customLabel || '').trim()) {
      return { ok: false, reason: 'missing_custom_label' };
    }
    const face = faceAppliesToMeasure(step.id) ? selectedFace() : null;
    const r1 = /** @type {HTMLInputElement|null} */ ($('r1'));
    const r2 = /** @type {HTMLInputElement|null} */ ($('r2'));
    const r3 = /** @type {HTMLInputElement|null} */ ($('r3'));
    const notesEl = /** @type {HTMLTextAreaElement|null} */ ($('measure-notes'));
    /** @param {HTMLElement|null|undefined} el */
    const isOwnedExtra = (el) => {
      if (!el) return false;
      if (!el.dataset) return true;
      return Boolean(
        el.dataset.measureId &&
        el.dataset.measureId === step.id &&
        (!el.dataset.sessionId || el.dataset.sessionId === state.session.id)
      );
    };
    /** @param {HTMLElement|null|undefined} el */
    const isOwnedField = (el) => {
      if (!el) return false;
      if (!el.dataset) return true;
      return Boolean(
        (!el.dataset.measureId || el.dataset.measureId === step.id) &&
        (!el.dataset.sessionId || el.dataset.sessionId === state.session.id)
      );
    };
    const notesValue =
      notesEl && isOwnedField(notesEl)
        ? notesEl.value
        : (state.session.measures?.[step.id]?.notes ?? '');
    if (/(?:^|::|_)electrical_(?:\d+_)?function$/.test(String(step.id))) {
      const choice = /** @type {HTMLSelectElement|null} */ ($('point-function'))?.value || '';
      const knownLabel =
        /** @type {HTMLInputElement|null} */ ($('point-function-label'))?.value?.trim() || '';
      const pointFunction =
        choice === 'unidentified' ? 'unidentified' : choice === 'known' ? knownLabel : '';
      const recorded = recordPointFunction(state.session, step.id, pointFunction, notesValue);
      if (!recorded.ok) return { ok: false, reason: recorded.reason || 'missing_function' };
      const previous = state.session;
      store.setState({ session: recorded.session });
      const saved = deps.persist();
      if (saved?.ok === false) {
        store.setState({ session: previous });
        return { ok: false, reason: 'storage_failed', stepId: step.id };
      }
      return {
        ok: true,
        pointFunction: recorded.entry?.pointFunction,
        entry: recorded.session.measures[step.id],
        stepId: step.id,
        warnings: [],
      };
    }
    const stationEl = /** @type {HTMLInputElement|null} */ ($('station-mm'));
    const plumbDirEl = /** @type {HTMLSelectElement|null} */ ($('plumb-direction'));
    const plumbMinPosEl = /** @type {HTMLSelectElement|null} */ ($('plumb-min-position'));
    const plumbBaseHEl = /** @type {HTMLInputElement|null} */ ($('plumb-base-height'));
    const plumbPosXEl = /** @type {HTMLInputElement|null} */ ($('plumb-position-x'));
    const plumbStartHEl = /** @type {HTMLInputElement|null} */ ($('plumb-start-height'));
    const plumbEndHEl = /** @type {HTMLInputElement|null} */ ($('plumb-end-height'));
    /** @type {{ stationMm?: number|null, plumbDirection?: string|null, minPosition?: string|null, plumbBaseHeightMm?: number|null, plumbPositionXMm?: number|null, plumbStartHeightMm?: number|null, plumbEndHeightMm?: number|null }} */
    const stationPatch = {};
    /** @type {string[]} */
    const stationWarnings = [];
    if (stationEl && isOwnedExtra(stationEl)) {
      const rawStation = stationEl.value.trim();
      if (!rawStation) {
        stationPatch.stationMm = null;
      } else {
        const parsedStation = parseUserLinear(rawStation, state.session.settings);
        if (parsedStation.ok) {
          stationPatch.stationMm = parsedStation.mm;
          const stationSanity = validateStationCoordinate(
            state.session,
            step.id,
            parsedStation.mm,
            {
              hasNote: Boolean(String(notesValue || '').trim()),
              stepTitle: step.title || step.id,
            }
          );
          if (!stationSanity.ok && stationSanity.warning) {
            stationWarnings.push(stationSanity.warning);
          }
        } else {
          stationWarnings.push(
            'A posição da estação não entrou: use um número na unidade do projeto.'
          );
        }
      }
    }
    if (plumbDirEl && isOwnedExtra(plumbDirEl)) {
      stationPatch.plumbDirection = plumbDirEl.value || null;
    }
    if (plumbMinPosEl && isOwnedExtra(plumbMinPosEl)) {
      stationPatch.minPosition = plumbMinPosEl.value || null;
    }
    if (plumbBaseHEl && isOwnedExtra(plumbBaseHEl)) {
      const rawH = plumbBaseHEl.value.trim();
      if (!rawH) stationPatch.plumbBaseHeightMm = null;
      else {
        const parsedH = parseUserLinear(rawH, state.session.settings);
        if (parsedH.ok && parsedH.mm > 0) stationPatch.plumbBaseHeightMm = parsedH.mm;
        else stationWarnings.push('A altura efetiva do prumo deve ser positiva.');
      }
    }
    if (plumbPosXEl && isOwnedExtra(plumbPosXEl)) {
      const rawX = plumbPosXEl.value.trim();
      if (!rawX) stationPatch.plumbPositionXMm = null;
      else {
        const parsedX = parseUserLinear(rawX, state.session.settings);
        if (parsedX.ok && parsedX.mm >= 0) stationPatch.plumbPositionXMm = parsedX.mm;
        else stationWarnings.push('A posição horizontal X do prumo deve ser um número >= 0.');
      }
    }
    if (plumbStartHEl && isOwnedExtra(plumbStartHEl)) {
      const rawStart = plumbStartHEl.value.trim();
      if (!rawStart) stationPatch.plumbStartHeightMm = null;
      else {
        const parsedStart = parseUserLinear(rawStart, state.session.settings);
        if (parsedStart.ok && parsedStart.mm >= 0) stationPatch.plumbStartHeightMm = parsedStart.mm;
        else stationWarnings.push('A altura inicial do prumo deve ser um número >= 0.');
      }
    }
    if (plumbEndHEl && isOwnedExtra(plumbEndHEl)) {
      const rawEnd = plumbEndHEl.value.trim();
      if (!rawEnd) stationPatch.plumbEndHeightMm = null;
      else {
        const parsedEnd = parseUserLinear(rawEnd, state.session.settings);
        if (parsedEnd.ok && parsedEnd.mm > 0) stationPatch.plumbEndHeightMm = parsedEnd.mm;
        else stationWarnings.push('A altura final do prumo deve ser positiva.');
      }
    }
    const {
      session: next,
      result,
      warnings,
    } = recordTripleMeasure(
      state.session,
      step.id,
      r1?.value ?? '',
      r2?.value ?? '',
      r3?.value ?? '',
      notesValue,
      customLabel,
      {
        face,
        instrument: selectedInstrument(),
        acquisition: acquisitionForReadingInputs(state.session, step.id, [r1, r2, r3]),
        ...stationPatch,
      }
    );
    let session = next;
    const allWarnings = [...stationWarnings, ...warnings];
    const designEl = /** @type {HTMLInputElement|null} */ ($('design-mm'));
    if (!designEl || isOwnedField(designEl)) {
      const designRaw = designEl?.value?.trim() ?? '';
      if (designRaw === '') {
        session = setDesignMeasure(session, step.id, null);
      } else {
        const settings = session.settings;
        const parsed = parseUserLinear(designRaw, settings);
        if (parsed.ok) {
          session = setDesignMeasure(session, step.id, parsed.mm);
        } else {
          allWarnings.push(t('guide.msg.designInvalid', settings?.locale));
        }
      }
    }
    const previous = state.session;
    store.setState({ session });
    const saved = deps.persist();
    if (saved?.ok === false) {
      store.setState({ session: previous });
      return {
        ok: false,
        reason: 'storage_failed',
        result,
        warnings: allWarnings,
        entry: session.measures[step.id],
        stepId: step.id,
      };
    }
    return {
      ok: result.ok,
      result,
      warnings: allWarnings,
      entry: session.measures[step.id],
      stepId: step.id,
    };
  }

  /**
   * Válvula de escape do spread: aceita o ponto atual (preso em 'recollect')
   * com mediana + mínimo já registrados — ver acceptSpreadMeasure (domain).
   */
  function onAcceptSpread() {
    const state = store.getState();
    const step = resolveActiveGuideStep(state.session, state.stepIndex);
    if (!step || step.kind !== 'measure') return { ok: false, reason: 'not_measure' };
    const owner = $('guide-step-view')?.dataset;
    if (owner && (owner.sessionId !== state.session.id || owner.measureId !== step.id))
      return { ok: false, reason: 'stale_context' };
    const r = acceptSpreadMeasure(state.session, step.id, {
      reason: 'spread_aceito_pelo_operador',
      responsible: state.session.surveyorName || 'operador',
      purpose: 'continuar_coleta',
      remainingRestriction:
        'A regra de repetição permanece fail; o aceite não aprova o ponto nem libera fabricação.',
    });
    if (!r.ok) return r;
    const previous = state.session;
    store.setState({ session: r.session });
    const saved = deps.persist();
    if (saved?.ok === false) {
      store.setState({ session: previous });
      return {
        ok: false,
        reason: 'storage_failed',
        entry: r.entry,
        stepId: step.id,
      };
    }
    return {
      ok: true,
      entry: r.entry,
      stepId: step.id,
    };
  }

  function persistNavigation(previous) {
    persistCurrentStep();
    const saved = deps.persist();
    if (saved?.ok === false) {
      store.setState(previous);
      return { ok: false, reason: 'storage_failed' };
    }
    return { ok: true };
  }

  function onNext() {
    const state = store.getState();
    const previous = { session: state.session, stepIndex: state.stepIndex };
    const all = stepsForSession(state.session);
    if (state.stepIndex >= all.length - 1) {
      const session = goToReview(state.session);
      store.setState({ session });
      const saved = persistNavigation(previous);
      if (!saved.ok) return { kind: 'storage_failed', ok: false };
      return { kind: 'review' };
    }
    store.setState({ stepIndex: state.stepIndex + 1 });
    const saved = persistNavigation(previous);
    if (!saved.ok) return { kind: 'storage_failed', ok: false };
    return { kind: 'step' };
  }

  function onPrev() {
    const state = store.getState();
    if (state.stepIndex <= 0) return { ok: false };
    const previous = { session: state.session, stepIndex: state.stepIndex };
    store.setState({ stepIndex: state.stepIndex - 1 });
    const saved = persistNavigation(previous);
    if (!saved.ok) return saved;
    return { ok: true };
  }

  function openGuideAtStepId(stepId) {
    const state = store.getState();
    if (!stepId || !canContinueSurvey(state.session)) return { ok: false };
    const all = stepsForSession(state.session);
    const idx = all.findIndex((s) => s.id === stepId);
    const auxStep = idx < 0 ? resolveAuxiliaryGuideStep(stepId) : null;
    if (idx < 0 && !auxStep) return { ok: false };
    /** @type {import('../../domain/session.js').Session} */
    const session = {
      ...setCurrentStepId(state.session, stepId),
      stage: 'guided_measure',
    };
    // guideListSubview:'form' — este é o mesmo mecanismo usado tanto pela
    // Revisão ("corrigir esta medida") quanto pelas linhas do Modo Livre;
    // nos dois casos o destino é o formulário da etapa, nunca a lista.
    const queue = state.proActiveCreationQueue;
    const previous = {
      session: state.session,
      stepIndex: state.stepIndex,
      guideListSubview: state.guideListSubview,
      proPendingAction: state.proPendingAction,
      proActiveCreationQueue: state.proActiveCreationQueue,
    };
    store.setState({
      session,
      stepIndex: idx >= 0 ? idx : 0,
      guideListSubview: 'form',
      proPendingAction: null,
      proActiveCreationQueue: queue?.[0] === stepId ? queue : null,
    });
    const saved = deps.persist();
    if (saved?.ok === false) {
      store.setState(previous);
      return { ok: false, stepIndex: previous.stepIndex, reason: 'storage_failed' };
    }
    return { ok: true, stepIndex: idx >= 0 ? idx : 0, auxiliary: Boolean(auxStep) };
  }

  function flushCompleteUnsavedMeasure() {
    const state = store.getState();
    const stepView = $('guide-step-view');
    if (
      state.session?.stage !== 'guided_measure' ||
      state.session.documentStatus === 'frozen' ||
      (stepView ? stepView.classList.contains('hidden') : false)
    ) {
      return { ok: true, skipped: true };
    }
    const step = resolveActiveGuideStep(state.session, state.stepIndex);
    if (!step || step.kind !== 'measure') return { ok: true, skipped: true };
    const owner = stepView?.dataset;
    if (owner && (owner.sessionId !== state.session.id || owner.measureId !== step.id)) {
      return { ok: true, skipped: true };
    }
    const r1 = String(/** @type {HTMLInputElement|null} */ ($('r1'))?.value || '').trim();
    const r2 = String(/** @type {HTMLInputElement|null} */ ($('r2'))?.value || '').trim();
    const r3 = String(/** @type {HTMLInputElement|null} */ ($('r3'))?.value || '').trim();
    if (!r1 || !r2 || !r3) return { ok: true, skipped: true };

    const entry = state.session.measures?.[step.id];
    if (
      entry?.status === 'ok' &&
      entry.reading1 != null &&
      entry.reading2 != null &&
      entry.reading3 != null
    ) {
      const settings = state.session.settings;
      const parsed = parseTripleToMm(r1, r2, r3, {
        ...(settings || {}),
        allowNegative: allowsSignedMeasure(step.id),
      });
      if (
        parsed.ok &&
        parsed.mm[0] === entry.reading1 &&
        parsed.mm[1] === entry.reading2 &&
        parsed.mm[2] === entry.reading3
      ) {
        /** @param {HTMLElement|null|undefined} el */
        const ownsExtra = (el) => {
          if (!el) return false;
          if (!el.dataset) return true;
          return Boolean(
            el.dataset.measureId === step.id &&
            (!el.dataset.sessionId || el.dataset.sessionId === state.session.id)
          );
        };
        /** @param {HTMLElement|null|undefined} el */
        const ownsField = (el) => {
          if (!el) return false;
          if (!el.dataset) return true;
          return Boolean(
            (!el.dataset.measureId || el.dataset.measureId === step.id) &&
            (!el.dataset.sessionId || el.dataset.sessionId === state.session.id)
          );
        };
        const notesEl = /** @type {HTMLTextAreaElement|null} */ ($('measure-notes'));
        const designEl = /** @type {HTMLInputElement|null} */ ($('design-mm'));
        const stationEl = /** @type {HTMLInputElement|null} */ ($('station-mm'));
        const plumbDirEl = /** @type {HTMLSelectElement|null} */ ($('plumb-direction'));
        const plumbMinPosEl = /** @type {HTMLSelectElement|null} */ ($('plumb-min-position'));
        const plumbBaseHEl = /** @type {HTMLInputElement|null} */ ($('plumb-base-height'));
        const plumbPosXEl = /** @type {HTMLInputElement|null} */ ($('plumb-position-x'));
        const plumbStartHEl = /** @type {HTMLInputElement|null} */ ($('plumb-start-height'));
        const plumbEndHEl = /** @type {HTMLInputElement|null} */ ($('plumb-end-height'));
        /** @type {Parameters<typeof patchMeasureMeta>[2]} */
        const metaPatch = {};
        if (notesEl && ownsField(notesEl)) {
          if (notesEl.value !== (entry.notes ?? '')) metaPatch.notes = notesEl.value;
        }
        if (designEl && ownsField(designEl)) {
          const designRaw = designEl.value.trim();
          let nextDesignMm = entry.designMm ?? null;
          if (designRaw === '') nextDesignMm = null;
          else {
            const parsedDesign = parseUserLinear(designRaw, settings);
            if (parsedDesign.ok) nextDesignMm = parsedDesign.mm;
          }
          if (nextDesignMm !== (entry.designMm ?? null)) metaPatch.designMm = nextDesignMm;
        }
        /** @param {HTMLInputElement|null} el @param {boolean} allowZero */
        const parseExtraMm = (el, allowZero) => {
          if (!el || !ownsExtra(el)) return undefined;
          const raw = el.value.trim();
          if (!raw) return null;
          const p = parseUserLinear(raw, settings);
          if (!p.ok) return undefined;
          if (allowZero ? p.mm >= 0 : p.mm > 0) return p.mm;
          return undefined;
        };
        const stMm = parseExtraMm(stationEl, true);
        if (stMm !== undefined && stMm !== (entry.stationMm ?? null)) metaPatch.stationMm = stMm;
        if (plumbDirEl && ownsExtra(plumbDirEl)) {
          const nextDir = plumbDirEl.value || null;
          if (nextDir !== (entry.plumbDirection ?? null)) metaPatch.plumbDirection = nextDir;
        }
        if (plumbMinPosEl && ownsExtra(plumbMinPosEl)) {
          const nextMinPos = plumbMinPosEl.value || null;
          if (nextMinPos !== (entry.minPosition ?? null)) metaPatch.minPosition = nextMinPos;
        }
        const pbH = parseExtraMm(plumbBaseHEl, false);
        if (pbH !== undefined && pbH !== (entry.plumbBaseHeightMm ?? null))
          metaPatch.plumbBaseHeightMm = pbH;
        const ppX = parseExtraMm(plumbPosXEl, true);
        if (ppX !== undefined && ppX !== (entry.plumbPositionXMm ?? null))
          metaPatch.plumbPositionXMm = ppX;
        const psH = parseExtraMm(plumbStartHEl, true);
        if (psH !== undefined && psH !== (entry.plumbStartHeightMm ?? null))
          metaPatch.plumbStartHeightMm = psH;
        const peH = parseExtraMm(plumbEndHEl, false);
        if (peH !== undefined && peH !== (entry.plumbEndHeightMm ?? null))
          metaPatch.plumbEndHeightMm = peH;

        if (!Object.keys(metaPatch).length) {
          return { ok: true, skipped: true };
        }
        const previous = state.session;
        store.setState({
          session: patchMeasureMeta(state.session, step.id, metaPatch),
        });
        const saved = deps.persist();
        if (saved?.ok === false) {
          store.setState({ session: previous });
          return { ok: false, reason: 'storage_failed', stepId: step.id };
        }
        return { ok: true, skipped: true };
      }
    }

    return onSaveMeasure();
  }

  return {
    restoreStepIndex,
    persistCurrentStep,
    steps: () => stepsForSession(store.getState().session),
    measureSteps: () => measureStepsForSession(store.getState().session),
    measureProgress: () => measureProgressForSession(store.getState().session),
    onMarkAbsent,
    onClearAbsent,
    onSaveMeasure,
    flushCompleteUnsavedMeasure,
    onAcceptSpread,
    onNext,
    onPrev,
    openGuideAtStepId,
    restoreStepIndexFromSession: restoreStepIndex,
  };
}
