/**
 * View do estágio guia de medidas (D-P6).
 * Lógica de navegação/persist no app; preenchimento do passo + D-G2/G5 aqui.
 */

import { getMeasureRole } from '../domain/dimensions.js';
import { isCustomMeasureId } from '../domain/measureIds.js';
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
import {
  classifyPointMapState,
  pointMapStateClass,
  groupMeasureStepsBySection,
  previewLiveTriple,
} from '../domain/measureField.js';
import { isExpertModeEnabled } from '../domain/fieldPrefs.js';
import { formatLinear } from '../domain/units.js';

/** @type {string|null} */
let lastProgressAnnouncement = null;

/**
 * @param {(id: string) => HTMLElement|null} $
 * @param {{ done: number, total: number, measured?: number, na?: number, recollect?: number, profileId: string, locale?: string|null }} progress
 */
export function updateGuideProgress($, progress) {
  const { done, total, profileId, locale } = progress;
  const measured = progress.measured ?? done;
  const na = progress.na ?? 0;
  const recollect = progress.recollect ?? 0;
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
  const labelText = formatGuideProgress({ measured, total, na, recollect, profileId }, locale);

  const pl = $('progress-label');
  if (pl) pl.textContent = labelText;

  const bar = $('progress-bar');
  if (bar) bar.style.width = `${pct}%`;

  const wrap = $('progress-bar-wrap');
  if (wrap) {
    wrap.setAttribute('aria-valuenow', String(pct));
    wrap.setAttribute('aria-valuetext', t('guide.progress.aria', locale, params));
  }

  const announcement = t('guide.progress.live', locale, params);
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
 * @property {() => { done: number, total: number }} measureProgress
 * @property {() => void} ensureSettings
 * @property {() => void} ensureScope
 * @property {() => void} persist
 * @property {() => void} persistCurrentStepFromIndex
 * @property {() => void} setStageVisibility
 * @property {(entry: object|null|undefined) => void} renderFinalBox
 * @property {(stepId: string) => void} renderStepAttachments
 * @property {() => void} renderSessionPhotoStrips
 * @property {(containerId: string, scope: object, idPrefix: string) => void} renderSurveySketch
 * @property {(session: object, steps: ({id:string}[]|string[])) => object} clampCurrentStepId
 * @property {(session: object, id: string|null) => object} setCurrentStepId
 * @property {(session: object) => boolean} canContinueSurvey
 * @property {(step: object, entry: object|null|undefined) => string} displayMeasureTitle
 * @property {() => void} [renderGuideStep] — re-render após navegação por atalho (preferível a globalThis)
 * @property {boolean} [hideStepNav] — Modo Livre/Profissional: etapa aberta pela lista/sequência já tem sua própria navegação
 * @property {{ itemLabel: string, index: number, total: number } | null} [proFieldPosition] — Modo Profissional: posição do campo dentro do item (parede/abertura), substitui "ponto N de M" que não existe nesse modo
 * @property {boolean} [proActiveChain] — Modo Profissional: true quando o campo faz parte de uma fila de criação em andamento (vs. edição avulsa via "Editar" na timeline)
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
  session = ctx.clampCurrentStepId(session, ctx.steps());
  const s = session.settings;
  const all = ctx.steps();
  if (stepIndex >= all.length) stepIndex = Math.max(0, all.length - 1);
  if (session.currentStepId) {
    const idx = all.findIndex((st) => st.id === session.currentStepId);
    if (idx >= 0) stepIndex = idx;
  }
  const stepRaw = all[stepIndex];
  if (!stepRaw) return { session, stepIndex };
  const step = localizeGuideStep(stepRaw, s.locale);

  if (session.currentStepId !== step.id) {
    session = ctx.setCurrentStepId(session, step.id);
    if (ctx.setSession) ctx.setSession(session);
    ctx.persist();
  }

  const { done, total, measured, na, recollect } = ctx.measureProgress();
  updateGuideProgress($, {
    done,
    total,
    measured,
    na,
    recollect,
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

  const imgWrap = $('step-image-wrap');
  const img = /** @type {HTMLImageElement|null} */ ($('step-image'));
  const cap = $('step-image-caption');
  if (step.image && img) {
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

  // Como sempre visível; Por quê / Ferramenta atrás de “Entender melhor”
  // (modo experiente esconde a didática inteira via body.expert-mode).
  const how = $('step-how');
  if (how)
    how.innerHTML = `<strong>${escapeHtml(t('guide.howPrefix', s.locale))}</strong> ${escapeHtml(step.how)}`;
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
    // reset collapsed on step change
    understandBtn.setAttribute('aria-expanded', 'false');
  }
  if (didacticExtra) {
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
        stepLabel = `Editando — ${p.itemLabel}`;
      } else if (p.total > 1) {
        stepLabel = `Campo ${p.index} de ${p.total} — ${p.itemLabel}`;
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
    const role = getMeasureRole(step.id);
    const unit = s.unit;
    const customWrap = $('custom-label-wrap');
    if (isCustomMeasureId(step.id)) {
      customWrap?.classList.remove('hidden');
      const cl = /** @type {HTMLInputElement|null} */ ($('custom-label'));
      if (cl) cl.value = existing?.customLabel || '';
    } else {
      customWrap?.classList.add('hidden');
      const cl = /** @type {HTMLInputElement|null} */ ($('custom-label'));
      if (cl) cl.value = '';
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

    let roleText = `${role.label}${role.axis ? ` · eixo ${role.axis}` : ''}`;
    if (role.fromNPA && s.heightsFromNPA) roleText += ' · referência: NPA (nível do piso acabado)';
    if (appliesFace) {
      const f = existing?.face === 'ext' ? 'ext' : 'int';
      roleText += ` · face ${faceSymbol(f, { role: role.role }) || f}`;
    }
    roleText += ` · eixos: X=${s.axisXLabel}, Y=${s.axisYLabel}, Z=${s.axisZLabel}`;
    const mrl = $('measure-role-label');
    if (mrl) mrl.textContent = roleText;
    // Unidade mostrada 1× (não repetida nos 3 campos — achado §4.d da UX spec).
    const rul = $('readings-unit-label');
    if (rul) rul.textContent = `${role.label} — 3 leituras em ${unit}`;
    const lr1 = $('label-r1');
    if (lr1) lr1.textContent = 'Leitura 1';
    const lr2 = $('label-r2');
    if (lr2) lr2.textContent = 'Leitura 2';
    const lr3 = $('label-r3');
    if (lr3) lr3.textContent = 'Leitura 3';

    const r1 = /** @type {HTMLInputElement|null} */ ($('r1'));
    const r2 = /** @type {HTMLInputElement|null} */ ($('r2'));
    const r3 = /** @type {HTMLInputElement|null} */ ($('r3'));
    if (r1) r1.value = ctx.displayReadingInWorkUnit(existing?.reading1);
    if (r2) r2.value = ctx.displayReadingInWorkUnit(existing?.reading2);
    if (r3) r3.value = ctx.displayReadingInWorkUnit(existing?.reading3);
    const designEl = /** @type {HTMLInputElement|null} */ ($('design-mm'));
    if (designEl) {
      designEl.value = ctx.displayReadingInWorkUnit(existing?.designMm);
    }
    const mn = /** @type {HTMLTextAreaElement|null} */ ($('measure-notes'));
    if (mn) mn.value = existing?.notes ?? '';
    ctx.renderFinalBox(existing);

    const clearNa = $('btn-clear-na');
    const markNa = /** @type {HTMLButtonElement|null} */ ($('btn-measure-na'));
    const isNa = Boolean(existing?.notApplicable || existing?.status === 'absent');
    const isLater = Boolean(existing?.measureLater || existing?.status === 'later');
    if (clearNa) {
      clearNa.classList.toggle('hidden', !(isNa || isLater));
      clearNa.setAttribute('aria-hidden', isNa || isLater ? 'false' : 'true');
      if (isLater) clearNa.textContent = 'Desfazer “medir depois”';
      else if (isNa) clearNa.textContent = 'Desfazer N/A';
    }
    if (markNa) {
      markNa.disabled = isNa || isLater;
    }
    $('na-reason-chips')?.classList.add('hidden');

    // Instrumento
    const inst = existing?.instrument || null;
    const d9 = /** @type {HTMLButtonElement|null} */ ($('inst-d9'));
    const tape = /** @type {HTMLButtonElement|null} */ ($('inst-tape'));
    if (d9) d9.setAttribute('aria-pressed', String(inst === 'd9'));
    if (tape) tape.setAttribute('aria-pressed', String(inst === 'tape'));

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
    });

    // D-G2: sugerir L a partir de parede (passos L de piso ou id *_L)
    renderSuggestLPanel($('suggest-l-panel'), session, step.id, fmt, escapeHtml, {
      unit: s.unit,
      locale: s.locale,
    });

    // D-G5: preview i% do par de piso
    renderFloorPairPreview($('floor-pair-preview'), session, step.id, escapeHtml, s.locale);
  } else {
    $('face-wrap')?.classList.add('hidden');
    const fn = /** @type {HTMLTextAreaElement|null} */ ($('free-notes'));
    if (fn) fn.value = existing?.notes ?? '';
    $('final-box')?.classList.add('hidden');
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

  ctx.renderStepAttachments(step.id);
  ctx.renderSessionPhotoStrips();
  // Glossário unificado no drawer ? / Ajustes — não repetir em cada etapa.
  const glossGuide = $('glossary-guide');
  if (glossGuide) glossGuide.innerHTML = '';

  const prevBtn = /** @type {HTMLButtonElement|null} */ ($('btn-prev'));
  if (prevBtn) prevBtn.disabled = stepIndex === 0;
  const nextBtn = $('btn-next');
  // "Ir à revisão" é destino (aba 3), não o rótulo de "próximo" — botão separado.
  if (nextBtn) {
    nextBtn.textContent = t('guide.nextStep', s.locale);
    nextBtn.disabled = stepIndex >= all.length - 1;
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
        else if (state === 'later') navTip = `Medir depois — ${ms.title}`;
        btn.setAttribute('aria-label', navTip);
        btn.dataset.pointState = state;
        btn.dataset.stepId = ms.id;
        btn.addEventListener('click', () => {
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

/**
 * Atualiza painel de spread/valor registrado a partir das leituras do form.
 * @param {(id: string) => HTMLElement|null} $
 * @param {{ r1?: string|null, r2?: string|null, r3?: string|null, settings: object, toleranceMm?: number, fmt: (mm: number|null|undefined) => string, locale?: string|null }} opts
 */
export function renderLiveMeasurePreview($, opts) {
  const wrap = $('live-measure-preview');
  const spreadEl = $('live-spread');
  const regEl = $('live-registered');
  const methodEl = $('live-method');
  if (!wrap || !spreadEl || !regEl) return;
  const prev = previewLiveTriple(opts.r1, opts.r2, opts.r3, opts.settings, opts.toleranceMm);
  // limpa destaque de outlier
  ['r1', 'r2', 'r3'].forEach((id) => {
    $(id)?.classList.remove('reading-suspect');
  });
  if (prev.filledCount < 2) {
    wrap.classList.add('hidden');
    return;
  }
  wrap.classList.remove('hidden');
  const tol = prev.toleranceMm;
  if (prev.spreadMm != null) {
    const ok = prev.withinTolerance === true;
    const warn = prev.withinTolerance === false;
    spreadEl.className = `live-spread${ok ? ' ok' : warn ? ' warn' : ''}`;
    if (warn) {
      spreadEl.textContent = `spread ${prev.spreadMm} mm — recolete (tol. ${tol} mm)`;
    } else {
      spreadEl.textContent = `spread ${prev.spreadMm} mm  ✓ dentro da tolerância (${tol})`;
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
      ? `Valor provisório  ${shown}`
      : `Valor registrado  ${shown}`;
    if (methodEl) {
      methodEl.textContent =
        prev.method === 'median'
          ? 'mediana das 3 (outlier detectado)'
          : 'média das 3 · mediana se houver outlier';
    }
  } else {
    regEl.textContent = prev.filledCount === 2 ? 'Valor registrado  — (aguarde a 3ª leitura)' : '';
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
 * @param {{ unit?: string, locale?: string }} [workUnit]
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
