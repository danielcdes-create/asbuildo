// @ts-check
import { GUIDE_STEPS } from '../domain/guide.js';
import { drawingLegendHtml } from './drawingLegend.js';
import { contextHelpHtml } from './contextHelp.js';
import { infoTipPair, setInfoTipContent } from './infoTips.js';
import { measurementGuidance } from '../domain/measurementGuidance.js';
import { guidanceDiagram, measurementIllustration } from './measurementIllustration.js';
/**
 * View do estágio guia de medidas (D-P6).
 * Lógica de navegação/persist no app; preenchimento do passo + D-G2/G5 aqui.
 */

import { findPositionMeasure } from '../domain/proSequence.js';
import { doorLeafSweep } from '../domain/surveyDocument.js';
import { measurementReference } from '../domain/measurementReference.js';
import { positionReferenceHtml } from './wallPositionView.js';
import { getMeasureRole } from '../domain/dimensions.js';
import { isCustomMeasureId, allowsSignedMeasure } from '../domain/measureIds.js';
import {
  faceAppliesToMeasure,
  defaultFaceForMeasure,
  faceSymbol,
  FACE_DEFS,
} from '../domain/intExt.js';
import { unitLegend } from '../domain/units.js';
import {
  suggestHorizontalLFromWalls,
  previewFloorPairLevelness,
  parseFloorLevelPairN,
} from '../domain/geometryHints.js';
import { formatWorkUnitInput } from '../domain/units.js';
import { formatGuideProgress, localizeGuideStep, t } from '../domain/i18n.js';
import { tMeasureLabel } from '../domain/i18n.js';
import { systemText, uiText } from '../domain/uiSystemText.js';
import {
  classifyPointMapState,
  pointMapStateClass,
  groupMeasureStepsBySection,
  previewLiveTriple,
} from '../domain/measureField.js';
import { isExpertModeEnabled } from '../domain/fieldPrefs.js';
import { formatLinear } from '../domain/units.js';
import {
  SAMPLE_SPATIAL,
  spatialFamilyForMeasureId,
  spatialHowKey,
  spatialPointHintKeys,
} from '../domain/sampleStrategy.js';
import { applySurveyDocument, listWallHostOptions } from '../domain/surveyDocument.js';
import { isPlumbDeviationMeasureId, plumbMeasureCollectsMinPosition } from '../domain/plumb.js';
import { validateStationCoordinate } from '../domain/validationEngine.js';

/** @type {string|null} */
let lastProgressAnnouncement = null;

/**
 * @param {(id: string) => HTMLElement|null} $
 * @param {{ done: number, total: number, measured?: number, na?: number, recollect?: number, extraDone?: number, projectObjective?: string|null, profileId: string, locale?: string|null }} progress
 */
export function updateGuideProgress($, progress) {
  const { done, total, profileId, locale } = progress;
  const measured = progress.measured ?? done;
  const na = progress.na ?? 0;
  const recollect = progress.recollect ?? 0;
  const extraDone = progress.extraDone ?? 0;
  const projectObjective = progress.projectObjective ?? null;
  // Barra usa "done" (medido + N/A — ambos resolvidos, sem ação pendente),
  // não "measured" sozinho: recoleta fica de fora (ainda precisa de ação).
  const pct = total ? Math.round((done / total) * 100) : 0;
  const params = {
    measured: String(measured),
    total: String(total),
    na: String(na),
    recollect: String(recollect),
    pct: String(pct),
    profileId,
  };
  const scopePending = total === 0;
  const pendingText = systemText('Escopo de medidas ainda a definir.', locale);
  const labelText = scopePending
    ? pendingText
    : formatGuideProgress(
        { measured, total, na, recollect, extraDone, projectObjective, profileId },
        locale || undefined
      );

  const pl = $('progress-label');
  if (pl) pl.textContent = labelText;

  const bar = $('progress-bar');
  if (bar) bar.style.width = `${pct}%`;

  const wrap = $('progress-bar-wrap');
  if (wrap) {
    if (scopePending) wrap.removeAttribute?.('aria-valuenow');
    else wrap.setAttribute('aria-valuenow', String(pct));
    wrap.setAttribute(
      'aria-valuetext',
      scopePending ? pendingText : t('guide.progress.aria', locale, params)
    );
  }

  const announcement = scopePending ? pendingText : t('guide.progress.live', locale, params);
  if (announcement !== lastProgressAnnouncement) {
    lastProgressAnnouncement = announcement;
    const live = $('progress-live');
    if (live) live.textContent = announcement;
  }
}

/**
 * @typedef {object} GuideViewCtx
 * @property {(id: string) => HTMLElement|null} $
 * @property {import('../domain/session.js').Session} session
 * @property {(s: import('../domain/session.js').Session) => void} [setSession]
 * @property {number} stepIndex
 * @property {(n: number) => void} setStepIndex
 * @property {(mm: number|null|undefined) => string} fmt
 * @property {(str: string) => string} escapeHtml
 * @property {(mm: number|null|undefined) => string} displayReadingInWorkUnit
 * @property {() => import('../domain/guide.js').GuideStep[]} steps
 * @property {() => import('../domain/guide.js').GuideStep[]} measureSteps
 * @property {() => { done: number, total: number, measured?: number, na?: number, recollect?: number, extraDone?: number, projectObjective?: string | null }} measureProgress
 * @property {() => void} ensureSettings
 * @property {() => void} ensureScope
 * @property {() => void} persist
 * @property {() => void} persistCurrentStepFromIndex
 * @property {() => void} setStageVisibility
 * @property {(entry: object|null|undefined) => void} renderFinalBox
 * @property {(stepId: string) => void} renderStepAttachments
 * @property {() => void} renderSessionPhotoStrips
 * @property {(containerId: string, scope: object, idPrefix: string) => void} renderSurveySketch
 * @property {(session: import('../domain/session.js').Session, steps: ({id:string}[]|string[]|null|undefined)) => import('../domain/session.js').Session} clampCurrentStepId
 * @property {(session: import('../domain/session.js').Session, id: string|null|undefined) => import('../domain/session.js').Session} setCurrentStepId
 * @property {(session: import('../domain/session.js').Session) => boolean} canContinueSurvey
 * @property {(step: { id: string, title?: string }, entry: import('../domain/session.js').MeasureEntry|null|undefined) => string} displayMeasureTitle
 * @property {() => void} [renderGuideStep] re-render após navegação por atalho (preferível a globalThis)
 * @property {() => { blocked: boolean }} [prepareLeaveMeasure]
 * @property {boolean} [hideStepNav] Modo Livre/Profissional: etapa aberta pela lista/sequência já tem sua própria navegação
 * @property {{ itemLabel: string, index: number, total: number } | null} [proFieldPosition] Modo Profissional: posição do campo dentro do item (parede/abertura), substitui "ponto N de M" que não existe nesse modo
 * @property {string|null} [proNextFieldTitle] próxima medida na fila ativa
 * @property {(measureId:string, reference:string, anchor:'min'|'center'|'max') => void} [onPositionReferenceChange]
 * @property {boolean} [proActiveChain] Modo Profissional: true quando o campo faz parte de uma fila de criação em andamento (vs. edição avulsa via "Editar" na timeline)
 * @property {(instrument: string|null|undefined) => number} [spreadToleranceMm]
 */

/**
 * @param {GuideViewCtx} ctx
 * @returns {{ session: import('../domain/session.js').Session, stepIndex: number }}
 */
export function renderGuideStage(ctx) {
  let session = ctx.session;
  let stepIndex = ctx.stepIndex;
  const { $, escapeHtml, fmt } = ctx;

  if (!ctx.canContinueSurvey(session)) {
    session = { ...session, stage: 'intake' };
    if (ctx.setSession) ctx.setSession(session);
    ctx.setStageVisibility();
    return { session, stepIndex };
  }
  ctx.ensureSettings();
  ctx.ensureScope();
  const s = session.settings;
  const all = ctx.steps();
  const auxRaw =
    session.currentStepId &&
    !all.some((st) => st.id === session.currentStepId) &&
    (session.currentStepId === 'setup_datum' || session.currentStepId === 'setup_photos')
      ? GUIDE_STEPS.find((st) => st.id === session.currentStepId) || null
      : null;
  if (!auxRaw) {
    session = ctx.clampCurrentStepId(session, all);
  }
  if (stepIndex >= all.length) stepIndex = Math.max(0, all.length - 1);
  if (!auxRaw && session.currentStepId) {
    const idx = all.findIndex((st) => st.id === session.currentStepId);
    if (idx >= 0) stepIndex = idx;
  }
  const stepRaw = auxRaw || all[stepIndex];
  if (!stepRaw) return { session, stepIndex };
  const step = localizeGuideStep(stepRaw, s.locale);
  // Publish the canonical step before any callback derives labels or outcomes from the store.
  ctx.setStepIndex(stepIndex);
  const owner = $('guide-step-view');
  const key = session.id + '|' + step.id;
  const changedStep = !owner || owner.dataset.collectionKey !== key;
  if (owner && changedStep) {
    owner.dataset.collectionKey = key;
    for (const id of ['measure-msg', 'voice-reading-msg']) {
      const message = $(id);
      if (message) {
        message.textContent = '';
        message.classList.add('hidden');
      }
    }
    owner.querySelectorAll('.info-tip-panel').forEach((el) => {
      el.classList.add('hidden');
      el.setAttribute('hidden', '');
    });
    owner
      .querySelectorAll('[aria-controls][aria-expanded]')
      .forEach((el) => el.setAttribute('aria-expanded', 'false'));
  }
  if (owner) {
    owner.dataset.sessionId = session.id;
    owner.dataset.measureId = step.id;
  }

  if (session.currentStepId !== step.id) {
    session = ctx.setCurrentStepId(session, step.id);
    if (ctx.setSession) ctx.setSession(session);
    ctx.persist();
  }

  const { done, total, measured, na, recollect, extraDone, projectObjective } =
    ctx.measureProgress();
  updateGuideProgress($, {
    done,
    total,
    measured,
    na,
    recollect,
    extraDone,
    projectObjective,
    profileId: session.surveyScope.profileId,
    locale: s.locale,
  });

  const sec = $('step-section');
  if (sec) {
    sec.textContent = step.section;
    sec.setAttribute('aria-label', t('guide.sectionAria', s.locale, { section: step.section }));
  }
  const existingForTitle = session.measures[step.id];
  const titleEl = $('step-title');
  if (titleEl) titleEl.textContent = ctx.displayMeasureTitle(step, existingForTitle);
  const dropReference = $('pro-drop-reference');
  if (dropReference) {
    const position = findPositionMeasure(session, step.id);
    const isDrop = /^pro_wall_\d+_ceiling_drop_/.test(step.id) || Boolean(position);
    dropReference.classList.toggle('hidden', !isDrop);
    if (isDrop)
      dropReference.style?.setProperty(
        'scroll-margin-top',
        (ctx.$('app-topbar')?.getBoundingClientRect?.().height || 0) + 12 + 'px'
      );
    dropReference.innerHTML = isDrop
      ? contextHelpHtml(
          ctx.proFieldPosition
            ? `Referência do rebaixo · etapa ${ctx.proFieldPosition.index} de ${ctx.proFieldPosition.total}`
            : uiText(
                'Como medir este trecho de gesso',
                'How to measure this drywall section',
                s.locale
              ),
          `<p>${escapeHtml(step.how)}</p>`
        )
      : '';
    if (position) {
      dropReference.innerHTML = positionReferenceHtml(position, escapeHtml, s.locale);
      dropReference.querySelectorAll('select').forEach((select) =>
        select.addEventListener('change', () => {
          const reference = /** @type {HTMLSelectElement} */ (
            dropReference.querySelector('#position-reference')
          ).value;
          const anchor = /** @type {'min'|'center'|'max'} */ (
            /** @type {HTMLSelectElement} */ (dropReference.querySelector('#position-anchor')).value
          );
          const focusedId = select.id;
          ctx.onPositionReferenceChange?.(step.id, reference, anchor);
          /** @type {HTMLElement|null} */ (
            ctx.$('pro-drop-reference')?.querySelector('#' + focusedId)
          )?.focus({ preventScroll: true });
        })
      );
    }
  }

  const referenceEl = $('measure-origin-reference');
  if (referenceEl) {
    const specialized =
      findPositionMeasure(session, step.id) || /^pro_wall_\d+_ceiling_drop_/.test(step.id);
    const rawReference = specialized ? null : measurementReference(stepRaw);
    const duplicatesHow =
      Boolean(rawReference) &&
      !rawReference?.details &&
      String(rawReference?.text || '').trim() === String(stepRaw.how || '').trim();
    const reference = duplicatesHow ? null : rawReference;
    referenceEl.classList.toggle('hidden', !reference);
    if (!reference) referenceEl.setAttribute('hidden', '');
    else referenceEl.removeAttribute('hidden');
    referenceEl.style?.setProperty(
      'scroll-margin-top',
      (ctx.$('app-topbar')?.getBoundingClientRect?.().height || 0) + 12 + 'px'
    );
    const refLangAttr = s.locale === 'en-US' ? ' lang="pt-BR"' : '';
    referenceEl.innerHTML = reference
      ? '<details class="context-help"' +
        refLangAttr +
        '><summary>ⓘ ' +
        escapeHtml(reference.title) +
        '</summary><p>' +
        escapeHtml(reference.text) +
        '</p>' +
        (reference.details
          ? '<details><summary>' +
            escapeHtml(uiText('Ver convenção do piso', 'View floor datum convention', s.locale)) +
            '</summary><p>' +
            escapeHtml(reference.details) +
            '</p></details>'
          : '') +
        '</details>'
      : '';
  }

  const imgWrap = $('step-image-wrap');
  const img = /** @type {HTMLImageElement|null} */ ($('step-image'));
  const cap = $('step-image-caption');
  if (step.kind !== 'measure' && step.image && img) {
    img.src = step.image;
    img.alt = t('guide.visualExampleAlt', s.locale, { title: step.title });
    if (cap) {
      cap.textContent = t('guide.visualExampleCaption', s.locale, {
        title: step.title,
      });
    }
    imgWrap?.classList.remove('hidden');
  } else if (img) {
    img.removeAttribute('src');
    imgWrap?.classList.add('hidden');
  }

  const guideSketchWrap = $('guide-survey-sketch-wrap');
  if (step.id === 'setup_survey_convention') {
    guideSketchWrap?.classList.remove('hidden');
    ctx.renderSurveySketch('guide-survey-sketch', session.surveyScope, 'guide');
  } else {
    guideSketchWrap?.classList.add('hidden');
    const gsk = $('guide-survey-sketch');
    if (gsk) gsk.innerHTML = '';
  }

  // Como / faixa espacial / Por quê: existem, mas só no “i” da etapa.
  const spatialFamily = step.kind === 'measure' ? spatialFamilyForMeasureId(step.id) : null;
  const how = $('step-how');
  if (how) {
    const howBody = spatialFamily
      ? t(`guide.spatial.${spatialHowKey(spatialFamily)}`, s.locale)
      : step.how;
    how.innerHTML = `<strong>${escapeHtml(t('guide.howPrefix', s.locale))}</strong> ${escapeHtml(howBody)}`;
  }
  const spatialHint = $('spatial-sample-hint');
  if (spatialHint) {
    if (spatialFamily) {
      spatialHint.textContent = t('guide.spatial.banner', s.locale);
      spatialHint.classList.remove('hidden');
    } else {
      spatialHint.textContent = '';
      spatialHint.classList.add('hidden');
    }
  }
  const hasStepDrawing =
    step.kind !== 'measure' && (Boolean(step.image) || step.id === 'setup_survey_convention');
  const colorLegend = $('guide-drawing-legend');
  if (colorLegend) {
    colorLegend.innerHTML = hasStepDrawing ? drawingLegendHtml(s.locale) : '';
    colorLegend.classList.toggle('hidden', !hasStepDrawing);
  }
  const stepInfoPanel = $('info-step-didactic');
  const stepInfoBtn = $('btn-step-info');
  if (changedStep && stepInfoPanel) {
    stepInfoPanel.classList.add('hidden');
    stepInfoPanel.setAttribute('hidden', '');
    stepInfoBtn?.setAttribute('aria-expanded', 'false');
  }
  const guidanceHost = $('step-measurement-guidance');
  const noteHow = $('step-how-note');
  if (noteHow) noteHow.textContent = step.kind === 'measure' ? '' : step.how;
  if (stepInfoPanel && guidanceHost) {
    guidanceHost.replaceChildren();
    const ext = /** @type {HTMLInputElement|null} */ ($('face-ext'));
    const int = /** @type {HTMLInputElement|null} */ ($('face-int'));
    const applies = faceAppliesToMeasure(step.id);
    const update = (open) => {
      guidanceHost.replaceChildren();
      if (!open || step.kind !== 'measure') return;
      const guidance = measurementGuidance(step, applies && ext?.checked ? 'ext' : 'int');
      if (guidance) {
        try {
          const diagram = guidanceDiagram(guidance, s.locale);
          const roleInfo = getMeasureRole(step.id);
          const signedOk = allowsSignedMeasure(step.id);
          const refLabel =
            roleInfo.fromNPA && s.heightsFromNPA
              ? uiText(
                  'Piso acabado (NPA = 0) / Canto esq.',
                  'Finished floor (FFL = 0) / Left corner',
                  s.locale
                )
              : uiText(
                  'Origem da vista (canto inferior esquerdo)',
                  'View origin (bottom-left corner)',
                  s.locale
                );
          const signHint = signedOk
            ? uiText(
                'Aceita sinal (+ avanço para o ambiente / − recuo). Informe direção quando aplicável.',
                'Signed value allowed (+ protrusion into room / − recess). Record direction when applicable.',
                s.locale
              )
            : uiText(
                'Cota estritamente positiva (> 0) na unidade do projeto.',
                'Strictly positive dimension (> 0) in project units.',
                s.locale
              );
          const structuredChecklist = `<ul class="guidance-five-points" style="margin:0.45rem 0;padding-left:1.15rem;font-size:0.84rem">
            <li><strong>${escapeHtml(uiText('O que medir:', 'What to measure:', s.locale))}</strong> ${escapeHtml(ctx.displayMeasureTitle(step, existingForTitle))}</li>
            <li><strong>${escapeHtml(uiText('De onde até onde:', 'From / to:', s.locale))}</strong> ${escapeHtml(diagram.instruction)}</li>
            <li><strong>${escapeHtml(uiText('Referência:', 'Reference:', s.locale))}</strong> ${escapeHtml(refLabel)}</li>
            <li><strong>${escapeHtml(uiText('Sinal / direção:', 'Sign / direction:', s.locale))}</strong> ${escapeHtml(signHint)}</li>
            <li><strong>${escapeHtml(uiText('Evitar erro comum:', 'Common mistake to avoid:', s.locale))}</strong> ${escapeHtml(diagram.caution)}</li>
          </ul>`;
          guidanceHost.innerHTML =
            '<p class="step-how-primary">' +
            escapeHtml(diagram.instruction) +
            '</p>' +
            measurementIllustration(diagram, s.locale) +
            structuredChecklist +
            '<p class="measurement-caution">' +
            escapeHtml(diagram.caution) +
            '</p>';
          return;
        } catch {
          // Archived or unexpected data must still have textual instructions.
        }
      }
      guidanceHost.textContent = step.how;
    };
    // Replace handlers on each render and refresh the current face without touching the form.
    if (ext) ext.onchange = () => update(!stepInfoPanel.hasAttribute('hidden'));
    if (int) int.onchange = () => update(!stepInfoPanel.hasAttribute('hidden'));
    setInfoTipContent(stepInfoPanel, update);
  }
  $('measure-form')?.classList.toggle('is-spatial', Boolean(spatialFamily));
  const why = $('step-why');
  if (why)
    why.innerHTML = `<strong>${escapeHtml(t('guide.whyPrefix', s.locale))}</strong> ${escapeHtml(step.why)}`;
  const tool = $('step-tool');
  if (tool)
    tool.innerHTML = `<strong>${escapeHtml(t('guide.toolPrefix', s.locale))}</strong> ${escapeHtml(step.toolTip)}`;
  const understandBtn = $('btn-step-understand');
  const didacticExtra = $('step-didactic-extra');
  const expert = isExpertModeEnabled();
  document.body?.classList.toggle('expert-mode', expert);
  if (understandBtn) {
    understandBtn.classList.toggle('hidden', expert);
    if (changedStep) understandBtn.setAttribute('aria-expanded', 'false');
  }
  if (didacticExtra && (changedStep || expert)) {
    didacticExtra.classList.add('hidden');
    didacticExtra.setAttribute('hidden', '');
  }
  const counter = $('step-counter');
  if (counter) {
    // Separar pontos de medida (barra %) dos passos de preparação/roteiro —
    // nunca "Etapa k de M" com M = total do roteiro misturado ao progresso %.
    let stepLabel;
    if (ctx.proFieldPosition) {
      // Modo Profissional: "ponto N de M" não existe (a lista não é
      // sequencial nem tem tamanho fixo) — achado P0-4/P3-8 da auditoria de
      // UX. Mostra a posição dentro do PRÓPRIO item (ex.: "Campo 2 de 3 —
      // Porta 1") durante uma fila de criação em andamento, ou só o rótulo
      // do item ao editar avulso pela timeline.
      const p = ctx.proFieldPosition;
      if (!ctx.proActiveChain) {
        stepLabel = `${uiText('Editando', 'Editing', s.locale)} — ${p.itemLabel}`;
      } else if (p.total > 1) {
        stepLabel = uiText(
          `Campo ${p.index} de ${p.total} — ${p.itemLabel}`,
          `Field ${p.index} of ${p.total} — ${p.itemLabel}`,
          s.locale
        );
      } else {
        stepLabel = p.itemLabel;
      }
    } else if (step.kind === 'measure') {
      const mSteps = ctx.measureSteps();
      const mIdx = mSteps.findIndex((ms) => ms.id === step.id);
      const current = mIdx >= 0 ? mIdx + 1 : 1;
      stepLabel = t('guide.pointCounter', s.locale, {
        section: step.section,
        current: String(current),
        total: String(mSteps.length),
      });
    } else {
      const prepSteps = all.filter((st) => st.kind !== 'measure');
      const pIdx = prepSteps.findIndex((st) => st.id === step.id);
      const current = pIdx >= 0 ? pIdx + 1 : 1;
      stepLabel = t('guide.prepCounter', s.locale, {
        section: step.section,
        current: String(current),
        total: String(Math.max(1, prepSteps.length)),
      });
    }
    counter.textContent = stepLabel;
    counter.setAttribute(
      'aria-label',
      `${stepLabel}: ${ctx.displayMeasureTitle(step, existingForTitle)}`
    );
  }

  const nextField = $('pro-next-field');
  if (nextField) {
    const showNext = Boolean(ctx.proFieldPosition && ctx.proActiveChain && ctx.proNextFieldTitle);
    nextField.hidden = !showNext;
    nextField.textContent = showNext
      ? uiText('Após confirmar esta medida: ', 'After confirming this measurement: ', s.locale) +
        ctx.proNextFieldTitle
      : '';
  }

  const isMeasure = step.kind === 'measure';
  $('measure-form')?.classList.toggle('hidden', !isMeasure);
  $('note-form')?.classList.toggle('hidden', isMeasure);
  // Barra de polegar só com formulário de medida visível (wizard ou lista+form).
  // Lista menu é escondida em renderGuidePanel (não chega aqui).
  const fieldBar = $('field-action-bar');
  if (fieldBar) {
    const showBar = isMeasure;
    fieldBar.classList.toggle('hidden', !showBar);
    if (showBar) fieldBar.removeAttribute('hidden');
    else fieldBar.setAttribute('hidden', '');
  }

  const existing = session.measures[step.id];
  if (isMeasure) {
    const isElectricalFunction = /(?:^|::|_)electrical_(?:\d+_)?function$/.test(step.id);
    const readingsWrap = $('r1')?.closest?.('.readings') || null;
    const readingsHeader = $('info-readings')?.previousElementSibling || null;
    const laserDetails = $('laser-reference')?.closest?.('.laser-remote-capabilities') || null;
    readingsWrap?.classList.toggle('hidden', isElectricalFunction);
    readingsHeader?.classList.toggle('hidden', isElectricalFunction);
    $('readings-unit-label')?.classList.toggle('hidden', isElectricalFunction);
    $('reading-tools')?.classList.toggle('hidden', isElectricalFunction);
    laserDetails?.classList.toggle('hidden', isElectricalFunction);
    $('instrument-row')?.classList.toggle('hidden', isElectricalFunction);
    const role = getMeasureRole(step.id);
    const unit = s.unit;
    const prevFormOwner = $('measure-notes')?.dataset?.measureId || '';
    if (
      typeof document !== 'undefined' &&
      prevFormOwner &&
      prevFormOwner !== step.id &&
      document.activeElement &&
      typeof (/** @type {HTMLElement} */ (document.activeElement).blur) === 'function' &&
      $('measure-form-wrap')?.contains?.(document.activeElement)
    ) {
      /** @type {HTMLElement} */ (document.activeElement).blur();
    }
    const customWrap = $('custom-label-wrap');
    if (isCustomMeasureId(step.id)) {
      customWrap?.classList.remove('hidden');
      const cl = /** @type {HTMLInputElement|null} */ ($('custom-label'));
      if (cl) {
        if (cl.dataset) {
          cl.dataset.measureId = step.id;
          cl.dataset.sessionId = session.id;
        }
        cl.value = existing?.customLabel || '';
      }
    } else {
      customWrap?.classList.add('hidden');
      const cl = /** @type {HTMLInputElement|null} */ ($('custom-label'));
      if (cl) {
        if (cl.dataset) {
          cl.dataset.measureId = step.id;
          cl.dataset.sessionId = session.id;
        }
        cl.value = '';
      }
    }
    const ul = $('unit-legend-guide');
    if (ul) ul.textContent = unitLegend(s);

    const appliesFace = faceAppliesToMeasure(step.id);
    const faceWrap = $('face-wrap');
    if (appliesFace) {
      faceWrap?.classList.remove('hidden');
      const face =
        existing?.face ||
        step.defaultFace ||
        defaultFaceForMeasure(step.id, { defaultFace: step.defaultFace });
      const intRadio = /** @type {HTMLInputElement|null} */ ($('face-int'));
      const extRadio = /** @type {HTMLInputElement|null} */ ($('face-ext'));
      if (intRadio) intRadio.checked = face !== 'ext';
      if (extRadio) extRadio.checked = face === 'ext';
      const sym = faceSymbol(face === 'ext' ? 'ext' : 'int', { role: role.role });
      const faceLab = $('face-label');
      if (faceLab) faceLab.textContent = `Face da cota · ${sym || 'Int/Ext'}`;
      const fh = $('face-hint');
      if (fh) {
        fh.innerHTML = `<strong>${escapeHtml(FACE_DEFS.int.short)}</strong> = ${escapeHtml(
          FACE_DEFS.int.hint
        )} <br/><strong>${escapeHtml(FACE_DEFS.ext.short)}</strong> = ${escapeHtml(
          FACE_DEFS.ext.hint
        )}`;
      }
    } else {
      faceWrap?.classList.add('hidden');
    }

    const roleLabel = tMeasureLabel(step.id, role.label, s.locale);
    const roleParts = [];
    if (role.axis) roleParts.push(`${t('guide.role.axis', s.locale)} ${role.axis}`);
    if (role.fromNPA && s.heightsFromNPA) roleParts.push(t('guide.role.npa', s.locale));
    if (appliesFace) {
      const f = existing?.face === 'ext' ? 'ext' : 'int';
      roleParts.push(
        `${t('guide.role.face', s.locale)} ${faceSymbol(f, { role: role.role }) || f}`
      );
    }
    const mrl = $('measure-role-label');
    if (mrl) mrl.textContent = roleParts.length ? roleParts.join(' · ') : roleLabel;
    const axesLegend = $('axes-legend-guide');
    if (axesLegend) {
      axesLegend.textContent = t('guide.role.axes', s.locale, {
        x: s.axisXLabel,
        y: s.axisYLabel,
        z: s.axisZLabel,
      });
    }
    // Unidade mostrada 1× (não repetida nos 3 campos — achado §4.d da UX spec).
    const rul = $('readings-unit-label');
    if (rul) {
      rul.textContent = spatialFamily
        ? t('guide.spatial.unitLabel', s.locale, { label: roleLabel, unit })
        : t('guide.threeReadings', s.locale, { label: roleLabel, unit });
    }
    const lr1 = $('label-r1');
    const lr2 = $('label-r2');
    const lr3 = $('label-r3');
    if (spatialFamily === 'wall-length' || spatialFamily === 'opening-width') {
      if (lr1) lr1.textContent = t('guide.spatial.posBottom', s.locale);
      if (lr2) lr2.textContent = t('guide.spatial.posMid', s.locale);
      if (lr3) lr3.textContent = t('guide.spatial.posTop', s.locale);
    } else if (spatialFamily) {
      if (lr1) lr1.textContent = t('guide.spatial.point1', s.locale);
      if (lr2) lr2.textContent = t('guide.spatial.point2', s.locale);
      if (lr3) lr3.textContent = t('guide.spatial.point3', s.locale);
    } else {
      if (lr1) lr1.textContent = t('guide.reading1', s.locale);
      if (lr2) lr2.textContent = t('guide.reading2', s.locale);
      if (lr3) lr3.textContent = t('guide.reading3', s.locale);
    }
    const hintKeys = spatialFamily ? spatialPointHintKeys(spatialFamily) : null;
    ['hint-r1', 'hint-r2', 'hint-r3'].forEach((id, i) => {
      const el = $(id);
      if (!el) return;
      if (hintKeys) {
        el.textContent = t(`guide.spatial.${hintKeys[i]}`, s.locale);
        el.removeAttribute('hidden');
      } else {
        el.textContent = '';
        el.setAttribute('hidden', '');
      }
    });

    const r1 = /** @type {HTMLInputElement|null} */ ($('r1'));
    const r2 = /** @type {HTMLInputElement|null} */ ($('r2'));
    const r3 = /** @type {HTMLInputElement|null} */ ($('r3'));
    for (const input of [r1, r2, r3]) {
      if (input?.dataset) {
        input.dataset.measureId = step.id;
        input.dataset.sessionId = session.id;
      }
      if (allowsSignedMeasure(step.id)) input?.removeAttribute('min');
      else input?.setAttribute('min', '0');
    }
    if (r1) r1.value = ctx.displayReadingInWorkUnit(existing?.reading1);
    if (r2) r2.value = ctx.displayReadingInWorkUnit(existing?.reading2);
    if (r3) r3.value = ctx.displayReadingInWorkUnit(existing?.reading3);
    const designEl = /** @type {HTMLInputElement|null} */ ($('design-mm'));
    if (designEl) {
      if (designEl.dataset) {
        designEl.dataset.measureId = step.id;
        designEl.dataset.sessionId = session.id;
      }
      designEl.value = ctx.displayReadingInWorkUnit(existing?.designMm);
    }
    const mn = /** @type {HTMLTextAreaElement|null} */ ($('measure-notes'));
    if (mn) {
      if (mn.dataset) {
        mn.dataset.measureId = step.id;
        mn.dataset.sessionId = session.id;
      }
      mn.value = existing?.notes ?? '';
    }
    // O resultado publicado pertence estritamente à cota que está aberta.
    // A marca permite ao shell descartar um card atrasado de uma renderização
    // anterior em vez de exibir, por exemplo, um pé-direito dentro do rodapé.
    const finalBox = $('final-box');
    if (finalBox) finalBox.dataset.measureId = step.id;
    ctx.renderFinalBox(existing);

    const clearNa = $('btn-clear-na');
    const markNa = /** @type {HTMLButtonElement|null} */ ($('btn-measure-na'));
    const isNa = Boolean(existing?.notApplicable || existing?.status === 'absent');
    const isUnmeasured = existing?.status === 'unmeasured';
    const isLater = Boolean(existing?.measureLater || existing?.status === 'later' || isUnmeasured);
    $('unmeasured-form')?.classList.toggle('hidden', !isUnmeasured);
    const reasonInput = /** @type {HTMLTextAreaElement|null} */ ($('unmeasured-reason'));
    const evidenceInput = /** @type {HTMLInputElement|null} */ ($('unmeasured-evidence'));
    if (reasonInput) reasonInput.value = existing?.unmeasuredReason || '';
    if (evidenceInput) evidenceInput.value = existing?.evidenceRef || '';
    $('na-reason-chips')
      ?.querySelector('[data-na-reason="absent"]')
      ?.classList.toggle('hidden', /_sink_/.test(step.id));
    if (clearNa) {
      clearNa.classList.toggle('hidden', !(isNa || isLater));
      clearNa.setAttribute('aria-hidden', isNa || isLater ? 'false' : 'true');
      if (isUnmeasured)
        clearNa.textContent = uiText('Retomar medição', 'Resume measurement', s.locale);
      else if (isLater)
        clearNa.textContent = uiText('Desfazer “medir depois”', 'Undo “measure later”', s.locale);
      else if (isNa) clearNa.textContent = uiText('Desfazer N/A', 'Undo N/A', s.locale);
    }
    if (markNa) {
      markNa.disabled = isNa || isLater;
    }
    $('na-reason-chips')?.classList.add('hidden');

    // Instrumento (preserva o último instrumento selecionado na sessão para etapas inéditas)
    const isUncollectedFresh =
      !existing ||
      (existing.status === 'pending' &&
        existing.reading1 == null &&
        existing.reading2 == null &&
        existing.reading3 == null &&
        !existing.notApplicable &&
        !existing.measureLater);
    const inst =
      existing?.instrument || (isUncollectedFresh ? session.lastInstrument : null) || null;
    const d9 = /** @type {HTMLButtonElement|null} */ ($('inst-d9'));
    const tape = /** @type {HTMLButtonElement|null} */ ($('inst-tape'));
    if (d9) d9.setAttribute('aria-pressed', String(inst === 'd9'));
    if (tape) tape.setAttribute('aria-pressed', String(inst === 'tape'));
    const instHint = $('instrument-missing-hint');
    if (instHint) {
      const showInstHint =
        !isElectricalFunction &&
        !inst &&
        Boolean(
          existing?.status === 'ok' || r1?.value?.trim() || r2?.value?.trim() || r3?.value?.trim()
        );
      instHint.textContent = showInstHint
        ? uiText(
            'Selecione o instrumento (D9 Pro ou Trena 5 m) para avaliação metrológica completa.',
            'Select the instrument (D9 Pro or 5 m Tape) for full metrological evaluation.',
            s.locale
          )
        : '';
      instHint.classList.toggle('hidden', !showInstHint);
    }

    // Preview ao vivo a partir do que já está no formulário / entry
    const liveInst =
      tape?.getAttribute('aria-pressed') === 'true'
        ? 'tape'
        : d9?.getAttribute('aria-pressed') === 'true'
          ? 'd9'
          : inst;
    const previewTol =
      typeof ctx.spreadToleranceMm === 'function'
        ? ctx.spreadToleranceMm(liveInst)
        : (session.toleranceMm ?? s.toleranceMm);
    renderLiveMeasurePreview($, {
      r1: existing?.reading1 != null ? ctx.displayReadingInWorkUnit(existing.reading1) : r1?.value,
      r2: existing?.reading2 != null ? ctx.displayReadingInWorkUnit(existing.reading2) : r2?.value,
      r3: existing?.reading3 != null ? ctx.displayReadingInWorkUnit(existing.reading3) : r3?.value,
      settings: s,
      toleranceMm: previewTol,
      fmt,
      locale: s.locale,
      sampleMode: spatialFamily ? SAMPLE_SPATIAL : 'repeat',
      allowNegative: allowsSignedMeasure(step.id),
    });
    if (
      isElectricalFunction ||
      (existing &&
        existing.reading1 != null &&
        existing.reading2 != null &&
        existing.reading3 != null &&
        !$('final-box')?.classList.contains('hidden'))
    ) {
      $('live-measure-preview')?.classList.add('hidden');
    }

    // D-G2: sugerir L a partir de parede (passos L de piso ou id *_L)
    renderSuggestLPanel($('suggest-l-panel'), session, step.id, fmt, escapeHtml, {
      unit: s.unit,
      locale: s.locale,
    });

    // D-G5: preview i% do par de piso
    renderFloorPairPreview($('floor-pair-preview'), session, step.id, escapeHtml, s.locale);
    renderMeasureTradeExtras($, session, step, existing);
  } else {
    $('face-wrap')?.classList.add('hidden');
    const fn = /** @type {HTMLTextAreaElement|null} */ ($('free-notes'));
    if (fn) fn.value = existing?.notes ?? '';
    renderSetupDatumFields($, session, step);
    const extras = $('measure-trade-extras');
    if (extras) {
      extras.classList.add('hidden');
      extras.innerHTML = '';
      if (extras.dataset) {
        extras.dataset.measureId = '';
        extras.dataset.sessionId = '';
      }
    }
    $('final-box')?.classList.add('hidden');
    $('btn-accept-spread')?.classList.add('hidden');
    $('btn-clear-na')?.classList.add('hidden');
    $('live-measure-preview')?.classList.add('hidden');
    $('na-reason-chips')?.classList.add('hidden');
    const sug = $('suggest-l-panel');
    if (sug) {
      sug.classList.add('hidden');
      sug.innerHTML = '';
    }
    const prev = $('floor-pair-preview');
    if (prev) {
      prev.classList.add('hidden');
      prev.innerHTML = '';
    }
  }

  const sinkNote = step.kind !== 'measure' && /_sink_/.test(step.id);
  $('sink-note-evidence-wrap')?.classList.toggle('hidden', !sinkNote);
  const noteEvidence = /** @type {HTMLInputElement|null} */ ($('sink-note-evidence'));
  if (noteEvidence) noteEvidence.value = sinkNote ? existing?.evidenceRef || '' : '';
  ctx.renderStepAttachments(step.id);
  ctx.renderSessionPhotoStrips();
  // Glossário unificado no drawer ? / Ajustes — não repetir em cada etapa.
  const glossGuide = $('glossary-guide');
  if (glossGuide) glossGuide.innerHTML = '';

  const prevBtn = /** @type {HTMLButtonElement|null} */ ($('btn-prev'));
  if (prevBtn) prevBtn.disabled = Boolean(auxRaw) || stepIndex === 0;
  const nextBtn = /** @type {HTMLButtonElement|null} */ ($('btn-next'));
  // "Ir à revisão" é destino (aba 3), não o rótulo de "próximo" — botão separado.
  if (nextBtn) {
    nextBtn.textContent = t('guide.nextStep', s.locale);
    nextBtn.disabled = Boolean(auxRaw) || stepIndex >= all.length - 1;
  }

  const nav = $('step-nav');
  const sectionsHost = $('point-map-sections');
  if (nav) {
    nav.classList.toggle('hidden', Boolean(ctx.hideStepNav));
    nav.innerHTML = '';
    if (sectionsHost) {
      sectionsHost.classList.toggle('hidden', Boolean(ctx.hideStepNav));
      sectionsHost.innerHTML = '';
    }
    if (!ctx.hideStepNav) {
      const mSteps = ctx.measureSteps();
      // Rótulos por seção (Paredes 1–4 · …)
      if (sectionsHost) {
        const groups = groupMeasureStepsBySection(mSteps);
        groups.forEach((g) => {
          const lab = document.createElement('span');
          lab.className = 'point-map-section-label';
          lab.textContent = `${g.section} ${g.start}–${g.end}`;
          sectionsHost.appendChild(lab);
        });
      }
      mSteps.forEach((ms, i) => {
        const globalIdx = all.findIndex((s2) => s2.id === ms.id);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = String(i + 1);
        const ent = session.measures[ms.id];
        const isCurrent = globalIdx === stepIndex;
        const state = classifyPointMapState(ent, { isCurrent });
        const stateClass = pointMapStateClass(state);
        btn.classList.add(stateClass);
        // legado: classes antigas para CSS/testes que ainda as leem
        if (state === 'current') btn.classList.add('current');
        if (state === 'done') btn.classList.add('done');
        if (state === 'recollect') btn.classList.add('recollect');
        if (state === 'na') btn.classList.add('absent');
        let navTip = `Pendente — ${ms.title}`;
        if (state === 'current') navTip = `Atual — ${ms.title}`;
        else if (state === 'done') navTip = `OK — ${ms.title}`;
        else if (state === 'recollect') navTip = `Recoleta — ${ms.title}`;
        else if (state === 'na') navTip = `N/A — ${ms.title}`;
        else if (state === 'unmeasured') navTip = `NÃO MEDIDO — ${ms.title}`;
        else if (state === 'later') navTip = `Medir depois — ${ms.title}`;
        btn.setAttribute('aria-label', navTip);
        btn.dataset.pointState = state;
        btn.dataset.stepId = ms.id;
        btn.addEventListener('click', () => {
          if (ctx.prepareLeaveMeasure?.().blocked) return;
          ctx.setStepIndex(globalIdx);
          ctx.persistCurrentStepFromIndex();
          ctx.persist();
          if (typeof ctx.renderGuideStep === 'function') ctx.renderGuideStep();
        });
        nav.appendChild(btn);
      });
    }
  }

  // Sincroniza botões da barra de polegar
  const fieldPrev = /** @type {HTMLButtonElement|null} */ ($('btn-field-prev'));
  const fieldNext = /** @type {HTMLButtonElement|null} */ ($('btn-field-next'));
  if (fieldPrev) fieldPrev.disabled = stepIndex === 0;
  if (fieldNext) fieldNext.disabled = stepIndex >= all.length - 1;

  if (ctx.setSession) ctx.setSession(session);
  ctx.setStepIndex(stepIndex);
  return { session, stepIndex };
}

function escapeAttr(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Campos de ofício no card da medida (parede anfitriã, swing, prumo, plano).
 * @param {(id: string) => HTMLElement|null} $
 * @param {import('../domain/session.js').Session} session
 * @param {{ id: string, title?: string, station?: { axis: string, mm?: number|null }|null }} step
 * @param {import('../domain/session.js').MeasureEntry|undefined} existing
 */
export function renderMeasureTradeExtras($, session, step, existing) {
  const host = $('measure-trade-extras');
  if (!host) return;
  const id = step?.id || '';
  const sessionId = session?.id || '';
  const loc = session?.settings?.locale || 'pt-BR';
  const ownerAttrs = ` data-measure-id="${escapeAttr(id)}" data-session-id="${escapeAttr(sessionId)}"`;
  const walls = listWallHostOptions(session);
  /** @type {string[]} */
  const bits = [];
  if (/^(door|window|pillar|beam|shaft|ac_unit)_\d+_/.test(id) && walls.length) {
    const cur = existing?.hostWallId || '';
    bits.push(
      `<label for="host-wall-id">${escapeAttr(uiText('Parede anfitriã', 'Host wall', loc))}</label><select id="host-wall-id"${ownerAttrs}><option value="">${escapeAttr(uiText('Não definida', 'Not set', loc))}</option>${walls
        .map(
          (w) =>
            `<option value="${escapeAttr(w.id)}"${w.id === cur ? ' selected' : ''}>${escapeAttr(w.label)}</option>`
        )
        .join('')}</select>`
    );
  }
  if (/^door_\d+_width$/.test(id) || /^pro_door_\d+_width$/.test(id)) {
    const cur = existing?.swing || '';
    const sweep = doorLeafSweep(existing);
    const fmtNum = new Intl.NumberFormat(loc === 'en-US' ? 'en-US' : 'pt-BR', {
      maximumFractionDigits: 1,
    });
    const area =
      sweep.areaMm2 == null
        ? ''
        : `<p>${escapeAttr(uiText(`Área varrida pela folha: ${fmtNum.format(sweep.areaMm2)} mm².`, `Leaf sweep area: ${fmtNum.format(sweep.areaMm2)} mm².`, loc))}</p>`;
    bits.push(`<label for="door-swing">${escapeAttr(uiText('Sentido de abertura', 'Opening swing direction', loc))}</label>
      <select id="door-swing"${ownerAttrs}>
        <option value="">${escapeAttr(uiText('Não definido', 'Not set', loc))}</option>
        <option value="in"${cur === 'in' ? ' selected' : ''}>${escapeAttr(uiText('Abre para dentro', 'Swings inward', loc))}</option>
        <option value="out"${cur === 'out' ? ' selected' : ''}>${escapeAttr(uiText('Abre para fora', 'Swings outward', loc))}</option>
        <option value="sliding"${cur === 'sliding' ? ' selected' : ''}>${escapeAttr(uiText('De correr', 'Sliding', loc))}</option>
        <option value="unknown"${cur === 'unknown' ? ' selected' : ''}>${escapeAttr(uiText('Indeterminado', 'Undetermined', loc))}</option>
      </select>
      ${contextHelpHtml(
        uiText('Área varrida pela folha', 'Leaf sweep area', loc),
        `<p>${escapeAttr(
          uiText(
            'Giro de 90° para dentro ou para fora usa a largura adotada como raio. De correr e sentido indeterminado não publicam área nem inventam um percurso.',
            'A 90° inward or outward swing uses the adopted door width as radius. Sliding or undetermined swing does not publish a sweep area or assume a path.',
            loc
          )
        )}</p>${area}`
      )}`);
  }
  if (isPlumbDeviationMeasureId(id)) {
    const cur = existing?.plumbDirection || '';
    const unit = session.settings?.unit || 'mm';
    const baseHShown = formatWorkUnitInput(existing?.plumbBaseHeightMm, {
      unit: session.settings?.unit,
      locale: session.settings?.locale,
    });
    const posXShown = formatWorkUnitInput(existing?.plumbPositionXMm, {
      unit: session.settings?.unit,
      locale: session.settings?.locale,
    });
    const startHShown = formatWorkUnitInput(existing?.plumbStartHeightMm, {
      unit: session.settings?.unit,
      locale: session.settings?.locale,
    });
    const endHShown = formatWorkUnitInput(existing?.plumbEndHeightMm, {
      unit: session.settings?.unit,
      locale: session.settings?.locale,
    });
    bits.push(`<label for="plumb-direction">${escapeAttr(uiText('Sentido físico do desaprumo (no topo)', 'Physical plumb tilt direction (at top)', loc))}</label>
      <select id="plumb-direction"${ownerAttrs}>
        <option value="">${escapeAttr(uiText('Não definido', 'Not set', loc))}</option>
        <option value="in"${cur === 'in' ? ' selected' : ''}>${escapeAttr(uiText('Dentro do cômodo (avanço +Z)', 'Into room (lean in +Z)', loc))}</option>
        <option value="out"${cur === 'out' ? ' selected' : ''}>${escapeAttr(uiText('Fora do cômodo (recuo −Z)', 'Out of room (lean out −Z)', loc))}</option>
        <option value="unknown"${cur === 'unknown' ? ' selected' : ''}>${escapeAttr(uiText('Indeterminado', 'Undetermined', loc))}</option>
      </select>
      <label for="plumb-base-height">${escapeAttr(uiText(`Comprimento vertical efetivo do prumo (${unit}) · opcional`, `Effective vertical plumb gauge length (${unit}) · optional`, loc))}</label>
      <input id="plumb-base-height"${ownerAttrs} type="text" inputmode="decimal" autocomplete="off" placeholder="${escapeAttr(uiText('ex.: 1800 (deixe vazio se mediu na altura total)', 'e.g. 1800 (leave blank if measured full height)', loc))}" value="${escapeAttr(baseHShown)}" />
      <label for="plumb-position-x">${escapeAttr(uiText(`Estação horizontal X do prumo (${unit}) · opcional`, `Horizontal plumb station X (${unit}) · optional`, loc))}</label>
      <input id="plumb-position-x"${ownerAttrs} type="text" inputmode="decimal" autocomplete="off" placeholder="${escapeAttr(uiText('ex.: 1200 (distância da borda esquerda)', 'e.g. 1200 (distance from left edge)', loc))}" value="${escapeAttr(posXShown)}" />
      <label for="plumb-start-height">${escapeAttr(uiText(`Altura inicial medida do prumo (${unit}) · opcional`, `Plumb start height (${unit}) · optional`, loc))}</label>
      <input id="plumb-start-height"${ownerAttrs} type="text" inputmode="decimal" autocomplete="off" placeholder="${escapeAttr(uiText('ex.: 100 (cota Y acima do rodapé)', 'e.g. 100 (Y height above baseboard)', loc))}" value="${escapeAttr(startHShown)}" />
      <label for="plumb-end-height">${escapeAttr(uiText(`Altura final medida do prumo (${unit}) · opcional`, `Plumb end height (${unit}) · optional`, loc))}</label>
      <input id="plumb-end-height"${ownerAttrs} type="text" inputmode="decimal" autocomplete="off" placeholder="${escapeAttr(uiText('ex.: 2500 (cota Y próxima ao teto)', 'e.g. 2500 (Y height near ceiling)', loc))}" value="${escapeAttr(endHShown)}" />`);
  }
  if (plumbMeasureCollectsMinPosition(id)) {
    const cur = existing?.minPosition || '';
    bits.push(`<label for="plumb-min-position">${escapeAttr(uiText('Posição do desvio', 'Deviation position', loc))}</label>
      <select id="plumb-min-position"${ownerAttrs}>
        <option value="">${escapeAttr(uiText('Não definida', 'Not set', loc))}</option>
        <option value="bottom"${cur === 'bottom' ? ' selected' : ''}>${escapeAttr(uiText('Baixo', 'Bottom', loc))}</option>
        <option value="mid"${cur === 'mid' ? ' selected' : ''}>${escapeAttr(uiText('Meio', 'Middle', loc))}</option>
        <option value="top"${cur === 'top' ? ' selected' : ''}>${escapeAttr(uiText('Alto', 'Top', loc))}</option>
      </select>`);
  }
  if (step?.station?.axis) {
    const unit = session.settings?.unit || 'mm';
    const isElectricalPosition = /::electrical_position$|_electrical_position$/.test(id);
    const isHeightAxis = step.station.axis === 'height';
    const baseLabel = isHeightAxis
      ? uiText(
          `Altura real desta estação (${unit})`,
          `Actual height of this station (${unit})`,
          loc
        )
      : uiText(
          `Posição horizontal real desta estação (${unit})`,
          `Actual horizontal position of this station (${unit})`,
          loc
        );
    const label = `${baseLabel} · ${isElectricalPosition ? uiText('obrigatório', 'required', loc) : uiText('opcional', 'optional', loc)}`;
    const placeholder = isElectricalPosition
      ? uiText('ex.: 1100 / 110cm (do piso ao centro)', 'e.g. 1100 / 110cm (floor to center)', loc)
      : isHeightAxis
        ? uiText('ex.: 150 / 15cm (altura onde mediu)', 'e.g. 150 / 15cm (height measured at)', loc)
        : uiText(
            'ex.: 1100 / 110cm (distância da esquerda)',
            'e.g. 1100 / 110cm (distance from left)',
            loc
          );
    const tipBody = isElectricalPosition
      ? uiText(
          'Altura do piso acabado até o centro deste ponto elétrico. As 3 leituras acima medem a distância horizontal a partir da borda esquerda; este campo registra a altura real do ponto.',
          'Height from finished floor to the center of this electrical point. The 3 readings above measure horizontal distance from the left edge; this field records the actual point height.',
          loc
        )
      : isHeightAxis
        ? uiText(
            'Opcional. Anote a que altura do piso acabado você posicionou a trena ou o laser para tirar as 3 leituras de largura acima (ex.: 150 mm acima do rodapé). Se não precisar registrar a cota exata da faixa, deixe em branco.',
            'Optional. Record the height above finished floor where you placed the tape or laser to take the 3 width readings above (e.g. 150 mm above baseboard). Leave blank if not needed.',
            loc
          )
        : uiText(
            'Opcional. Anote a que distância da borda esquerda do trecho você posicionou a trena ou o laser para tirar as 3 leituras de altura acima. Se não precisar registrar a cota exata da faixa, deixe em branco.',
            'Optional. Record the distance from the left edge of the segment where you placed the tape or laser to take the 3 height readings above. Leave blank if not needed.',
            loc
          );
    const stationTip = infoTipPair(
      'info-station-mm',
      uiText(`Ajuda: ${baseLabel}`, `Help: ${baseLabel}`, loc),
      tipBody
    );
    const shown = formatWorkUnitInput(existing?.stationMm, {
      unit: session.settings?.unit,
      locale: session.settings?.locale,
    });
    const heightStationHint = /(?:^|::|_)height_1$/.test(id)
      ? `<p class="help-rule station-context-hint">${uiText('Estação vinculada: <strong>altura esquerda</strong> (próximo à borda esquerda).', 'Linked station: <strong>left height</strong> (near left edge).', loc)}</p>`
      : /(?:^|::|_)height_2$/.test(id)
        ? `<p class="help-rule station-context-hint">${uiText('Estação vinculada: <strong>altura centro</strong> (região central do trecho).', 'Linked station: <strong>center height</strong> (middle of span).', loc)}</p>`
        : /(?:^|::|_)height_3$/.test(id)
          ? `<p class="help-rule station-context-hint">${uiText('Estação vinculada: <strong>altura direita</strong> (próximo à borda direita).', 'Linked station: <strong>right height</strong> (near right edge).', loc)}</p>`
          : '';
    const stationCheck =
      existing?.stationMm != null
        ? validateStationCoordinate(session, id, existing.stationMm, {
            hasNote: Boolean(typeof existing?.notes === 'string' && existing.notes.trim()),
            stepTitle: step?.title || id,
          })
        : { ok: true, warning: null };
    const stationWarnHtml = `<p id="station-mm-warning" class="alert warn${stationCheck.warning ? '' : ' hidden'}" role="status">${escapeAttr(stationCheck.warning || '')}</p>`;
    bits.push(
      `<div class="label-with-info"><label for="station-mm">${escapeAttr(label)}</label>${stationTip.btn}</div>${stationTip.panel}<input id="station-mm"${ownerAttrs} data-station-axis="${escapeAttr(step.station.axis)}" type="text" inputmode="decimal" autocomplete="off" placeholder="${escapeAttr(placeholder)}" value="${escapeAttr(shown)}" />${stationWarnHtml}${heightStationHint}`
    );
  }
  if (/(?:^|::|_)electrical_(?:\d+_)?function$/.test(id)) {
    const cur = existing?.pointFunction || '';
    const known = cur && cur !== 'unidentified';
    const fnTip = infoTipPair(
      'info-point-function',
      uiText('Ajuda: Função do ponto', 'Help: Point function', loc),
      uiText(
        'A função não é uma cota em milímetros. Escolha um atalho rápido abaixo ou escreva o serviço. Não identificada é um registro válido.',
        'Point function is not a millimeter dimension. Pick a quick preset below or type the service name. Unidentified is a valid entry.',
        loc
      )
    );
    const quickOptions = [
      ['Tomada elétrica', uiText('Tomada elétrica', 'Power outlet', loc)],
      ['Antena / TV', uiText('Antena / TV', 'Antenna / TV', loc)],
      ['Rede / dados', uiText('Rede / dados', 'Network / data', loc)],
      ['Passa-cabos', uiText('Passa-cabos', 'Cable pass-through', loc)],
      ['Interruptor', uiText('Interruptor', 'Light switch', loc)],
      ['unidentified', uiText('Não identificada', 'Unidentified', loc)],
    ];
    bits.push(`<div class="label-with-info"><label for="point-function">${escapeAttr(uiText('Função do ponto', 'Point function', loc))}</label>${fnTip.btn}</div>${fnTip.panel}
      <div class="preset-chip-grid" role="group" aria-label="${escapeAttr(uiText('Atalhos de função do ponto', 'Point function presets', loc))}">
        ${quickOptions.map(([val, text]) => `<button type="button" class="secondary preset-chip-btn" data-point-fn-preset="${escapeAttr(val)}">${escapeAttr(text)}</button>`).join('')}
      </div>
      <select id="point-function">
        <option value="">${escapeAttr(uiText('Ainda não registrada', 'Not recorded yet', loc))}</option>
        <option value="unidentified"${cur === 'unidentified' ? ' selected' : ''}>${escapeAttr(uiText('Não identificada', 'Unidentified', loc))}</option>
        <option value="known"${known ? ' selected' : ''}>${escapeAttr(uiText('Conhecida', 'Known', loc))}</option>
      </select>
      <label for="point-function-label">${escapeAttr(uiText('Nome da função conhecida', 'Known function name', loc))}</label>
      <input id="point-function-label" type="text" placeholder="${escapeAttr(uiText('Ex.: Tomada dupla 10A, Coaxial TV, RJ45…', 'e.g. Duplex 10A outlet, Coax TV, RJ45…', loc))}" value="${known ? escapeAttr(cur) : ''}" />`);
  }
  if (/^wall_\d+_length$/.test(id) || /^pro_wall_\d+_length$/.test(id)) {
    const cur = existing?.planeKind || '';
    bits.push(`<label for="plane-kind">${escapeAttr(uiText('Tipo de plano', 'Wall plane material', loc))}</label>
      <select id="plane-kind"${ownerAttrs}>
        <option value="">${escapeAttr(uiText('Não definido', 'Not set', loc))}</option>
        <option value="masonry"${cur === 'masonry' ? ' selected' : ''}>${escapeAttr(uiText('Alvenaria', 'Masonry', loc))}</option>
        <option value="drywall"${cur === 'drywall' ? ' selected' : ''}>Drywall</option>
        <option value="shaft"${cur === 'shaft' ? ' selected' : ''}>${escapeAttr(uiText('Shaft / prumada', 'MEP shaft / chase', loc))}</option>
        <option value="other"${cur === 'other' ? ' selected' : ''}>${escapeAttr(uiText('Outro', 'Other', loc))}</option>
      </select>`);
  }
  if (!bits.length) {
    host.classList.add('hidden');
    host.innerHTML = '';
    if (host.dataset) {
      host.dataset.measureId = '';
      host.dataset.sessionId = '';
    }
    return;
  }
  host.classList.remove('hidden');
  if (host.dataset) {
    host.dataset.measureId = id;
    host.dataset.sessionId = sessionId;
  }
  host.innerHTML = bits.join('');
  if (typeof host.querySelectorAll === 'function') {
    host.querySelectorAll('[data-point-fn-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.getAttribute('data-point-fn-preset') || '';
        const sel = /** @type {HTMLSelectElement|null} */ ($('point-function'));
        const inp = /** @type {HTMLInputElement|null} */ ($('point-function-label'));
        if (preset === 'unidentified') {
          if (sel) sel.value = 'unidentified';
          if (inp) inp.value = '';
        } else if (preset) {
          if (sel) sel.value = 'known';
          if (inp) inp.value = preset;
        }
      });
    });
  }
}

/**
 * @param {(id: string) => HTMLElement|null} $
 * @param {import('../domain/session.js').Session} session
 * @param {{ id: string }} step
 */
function renderSetupDatumFields($, session, step) {
  const wrap = $('setup-datum-fields');
  if (!wrap) return;
  if (step?.id !== 'setup_datum') {
    wrap.classList.add('hidden');
    return;
  }
  wrap.classList.remove('hidden');
  const doc = applySurveyDocument(session);
  const origin = /** @type {HTMLInputElement|null} */ ($('datum-origin-note'));
  const label = /** @type {HTMLInputElement|null} */ ($('datum-level-label'));
  const mm = /** @type {HTMLInputElement|null} */ ($('datum-level-mm'));
  if (origin) origin.value = doc.datum.originNote || '';
  if (label) label.value = doc.datum.levelMarkLabel || '';
  if (mm) mm.value = doc.datum.levelMarkMm != null ? String(doc.datum.levelMarkMm) : '';
}

/**
 * Atualiza painel de spread/valor registrado a partir das leituras do form.
 * @param {(id: string) => HTMLElement|null} $
 * @param {{ r1?: string|null, r2?: string|null, r3?: string|null, settings: Record<string, any>, toleranceMm?: number, fmt: (mm: number|null|undefined) => string, locale?: string|null, allowNegative?:boolean, sampleMode?: 'repeat'|'spatial' }} opts
 */
export function renderLiveMeasurePreview($, opts) {
  const loc = opts.locale || opts.settings?.locale || 'pt-BR';
  const wrap = $('live-measure-preview');
  const spreadEl = $('live-spread');
  const regEl = $('live-registered');
  const methodEl = $('live-method');
  if (!wrap || !spreadEl || !regEl) return;
  const sampleMode = opts.sampleMode === SAMPLE_SPATIAL ? SAMPLE_SPATIAL : 'repeat';
  const prev = previewLiveTriple(opts.r1, opts.r2, opts.r3, opts.settings, opts.toleranceMm, {
    sampleMode,
    allowNegative: opts.allowNegative,
  });
  // limpa destaque de outlier e marca próximo slot vazio alvo do laser/voz
  const rawVals = [opts.r1, opts.r2, opts.r3];
  const nextEmptyIdx = rawVals.findIndex((v) => !String(v ?? '').trim());
  ['r1', 'r2', 'r3'].forEach((id, idx) => {
    const el = $(id);
    if (!el) return;
    el.classList?.remove?.('reading-suspect');
    if (idx === nextEmptyIdx) el.setAttribute?.('data-next-slot', 'true');
    else el.removeAttribute?.('data-next-slot');
  });
  if (prev.filledCount < 2) {
    wrap.classList.add('hidden');
    if (wrap.dataset) delete wrap.dataset.previewState;
    return;
  }
  wrap.classList.remove('hidden');
  if (wrap.dataset) {
    wrap.dataset.previewState =
      prev.needsRecollect || prev.withinTolerance === false ? 'warn' : 'ok';
  }
  const tol = prev.toleranceMm;
  if (prev.spreadMm != null) {
    const ok = prev.withinTolerance === true;
    const warn = prev.withinTolerance === false;
    spreadEl.className = `live-spread${
      sampleMode === SAMPLE_SPATIAL
        ? prev.needsRecollect
          ? ' warn'
          : ' ok'
        : ok
          ? ' ok'
          : warn
            ? ' warn'
            : ''
    }`;
    if (sampleMode === SAMPLE_SPATIAL) {
      const loc = opts.locale || opts.settings?.locale || 'pt-BR';
      if (prev.needsRecollect) {
        spreadEl.textContent = t('guide.spatial.spreadOutlier', loc, {
          spread: String(prev.spreadMm),
        });
      } else {
        spreadEl.textContent = t('guide.spatial.spreadOk', loc, { spread: String(prev.spreadMm) });
      }
    } else if (warn) {
      spreadEl.textContent = uiText(
        `spread ${prev.spreadMm} mm — recolete (aquisição ${tol} mm)`,
        `spread ${prev.spreadMm} mm — recollect (acquisition ${tol} mm)`,
        loc
      );
    } else {
      spreadEl.textContent = uiText(
        `spread ${prev.spreadMm} mm  ✓ dentro da tolerância de aquisição (${tol} mm)`,
        `spread ${prev.spreadMm} mm  ✓ within acquisition tolerance (${tol} mm)`,
        loc
      );
    }
  } else {
    spreadEl.textContent = '';
  }
  if (prev.registeredMm != null && prev.filledCount >= 3) {
    const unit = opts.settings?.unit || 'mm';
    const locale = opts.locale || opts.settings?.locale || 'pt-BR';
    const shown =
      typeof opts.fmt === 'function'
        ? opts.fmt(prev.registeredMm)
        : formatLinear(prev.registeredMm, { unit, locale });
    // Recoleta: a média existe, mas ainda não é as-built publicado.
    regEl.textContent = prev.needsRecollect
      ? `${uiText('Valor provisório', 'Provisional value', loc)}  ${shown}`
      : `${uiText('Valor calculado', 'Calculated value', loc)}  ${shown}`;
    if (methodEl) {
      methodEl.textContent =
        prev.method === 'median'
          ? uiText('mediana das 3 (outlier detectado)', 'median of 3 (outlier detected)', loc)
          : uiText(
              'média das 3 · mediana se houver outlier',
              'mean of 3 · median when an outlier is present',
              loc
            );
    }
  } else {
    regEl.textContent =
      prev.filledCount === 2
        ? uiText(
            'Valor calculado  — (aguarde a 3ª leitura)',
            'Calculated value — (waiting for the third reading)',
            loc
          )
        : '';
    if (methodEl) methodEl.textContent = '';
  }
  if (prev.suspectIndex != null && prev.withinTolerance === false) {
    const id = /** @type {'r1'|'r2'|'r3'} */ (`r${prev.suspectIndex + 1}`);
    $(id)?.classList.add('reading-suspect');
  }
}

/**
 * D-G2 UI: botões para preencher L com as-built de parede.
 * Preenche r1 na **unidade de trabalho** (não raw mm).
 * @param {HTMLElement|null} el
 * @param {import('../domain/session.js').Session} session
 * @param {string} stepId
 * @param {(mm: number) => string} fmt
 * @param {(s: string) => string} escapeHtml
 * @param {{ unit?: import('../domain/units.js').LinearUnit, locale?: import('../domain/units.js').AppLocale }} [workUnit]
 */
function renderSuggestLPanel(el, session, stepId, fmt, escapeHtml, workUnit = {}) {
  if (!el) return;
  const isLStep =
    /_L$/.test(stepId) || stepId === 'floor_level_intro' || /floor_level_\d+_L/.test(stepId);
  if (!isLStep && !/slope/i.test(stepId)) {
    // só em passos de distância horizontal L (piso) ou genéricos *_L
    if (!/^floor_level_\d+_L$/.test(stepId) && !/^width_/.test(stepId)) {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }
  }
  // width e floor L
  if (!/^floor_level_\d+_L$/.test(stepId) && !/^width_\d+$/.test(stepId)) {
    // still show for any measure whose role is length and id ends with _L
    if (!/_L$/.test(stepId)) {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }
  }

  const unit = workUnit.unit || session?.settings?.unit || 'mm';
  const locale = workUnit.locale || session?.settings?.locale || 'pt-BR';
  const pairN = parseFloorLevelPairN(stepId);
  const sug = suggestHorizontalLFromWalls(session, {
    preferWallN: pairN,
  });
  if (!sug.ok) {
    el.className = 'alert warn';
    el.classList.remove('hidden');
    el.innerHTML = `<strong>${escapeHtml(t('guide.suggestLShort', locale))}</strong> ${escapeHtml(sug.message)}`;
    return;
  }
  el.className = 'alert success';
  el.classList.remove('hidden');
  const buttons = sug.suggestions
    .slice(0, 4)
    .map((item) => {
      const wall = item.wallId.replace('_length', '');
      const label = t('guide.suggestLUse', locale, {
        value: fmt(item.mm),
        wall,
      });
      return `<button type="button" class="secondary suggest-l-btn" data-mm="${item.mm}" data-wall="${escapeHtml(item.wallId)}" style="margin:0.2rem 0.35rem 0.2rem 0;padding:0.35rem 0.6rem;font-size:0.8rem">${escapeHtml(label)}</button>`;
    })
    .join('');
  el.innerHTML = `<strong>${escapeHtml(t('guide.suggestLTitle', locale))}</strong>
    <span style="display:block;font-size:0.85rem;margin:0.25rem 0">${escapeHtml(sug.message)}</span>
    <div class="suggest-l-actions">${buttons}</div>
    <span style="display:block;font-size:0.8rem;color:var(--muted);margin-top:0.25rem">${escapeHtml(t('guide.suggestLHint', locale, { unit }))}</span>`;

  el.querySelectorAll('.suggest-l-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mm = Number(btn.getAttribute('data-mm'));
      if (!Number.isFinite(mm)) return;
      const r1 = /** @type {HTMLInputElement|null} */ (document.getElementById('r1'));
      if (r1) {
        // Nunca raw mm se unit ≠ mm — round-trip com parseUserLinear no save
        r1.value = formatWorkUnitInput(mm, { unit, locale });
        r1.focus();
      }
    });
  });
}

/**
 * D-G5 UI: preview i% no guia.
 * @param {HTMLElement|null} el
 * @param {import('../domain/session.js').Session} session
 * @param {string} stepId
 * @param {(s: string) => string} escapeHtml
 * @param {string|null|undefined} [locale]
 */
function renderFloorPairPreview(el, session, stepId, escapeHtml, locale) {
  if (!el) return;
  const loc = locale || session?.settings?.locale || 'pt-BR';
  const pairN = parseFloorLevelPairN(stepId);
  if (pairN == null && stepId !== 'floor_level_intro') {
    el.classList.add('hidden');
    el.innerHTML = '';
    return;
  }
  const prev = previewFloorPairLevelness(session, pairN ?? stepId);
  if (!prev.ok) {
    el.classList.add('hidden');
    el.innerHTML = '';
    return;
  }
  el.classList.remove('hidden');
  if (prev.complete && prev.result?.ok) {
    el.className = 'alert success';
    const flag =
      prev.result.exceedsTransverse || prev.result.exceedsLongitudinal
        ? t('guide.floorPreviewOverLimit', loc)
        : '';
    el.innerHTML = `<strong>${escapeHtml(t('guide.floorPreviewComplete', loc))}</strong> ${escapeHtml(prev.previewLine)}${escapeHtml(flag)}`;
  } else {
    el.className = 'alert warn';
    el.innerHTML = `<strong>${escapeHtml(t('guide.floorPreviewPartial', loc))}</strong> ${escapeHtml(prev.previewLine)}`;
  }
}
