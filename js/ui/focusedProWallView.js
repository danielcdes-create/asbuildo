/** Professional collection of one existing wall project, using its own measure IDs. */
import {
  activeSurveyProject,
  INTERVENTION_PRESETS,
  listFocusedProjectFrontElements,
  projectSteps,
} from '../domain/surveyProjects.js';
import { classifyMeasureForChecklist } from '../domain/session.js';
import {
  collectionCountsAsDone,
  collectionPresentation,
  effectiveElectricalCount,
} from '../domain/interventionChecklist.js';
import { surveyProjectText } from '../domain/surveyProjectI18n.js';
import { resolveProjectEnvelope } from '../domain/floorPlanLayout.js';
import { generateCatalogWallElevationSvg } from '../domain/proElevationView.js';
import { resolveCanonicalMeasurement } from '../domain/validationEngine.js';
import { isPlumbDeviationMeasureId, resolveEffectivePlumbSpanMm } from '../domain/plumb.js';
import { evaluateSpatialDatum } from '../domain/geometricIntelligence.js';

/**
 * Classifica se a medida tem pendência de coleta ou pendência técnica/metrológica aberta.
 * @param {import('../domain/session.js').Session} session
 * @param {{ id: string, required?: boolean, resolvedRequirement?: string, dispensed?: boolean, stale?: boolean }} step
 * @param {string} state
 */
function stepHasPendency(session, step, state) {
  if (step.dispensed) return { pendingUnmeasured: false, pendingIssue: false, hasAny: false };
  const entry = session.measures?.[step.id];
  const isDone = collectionCountsAsDone(step, state);
  const pendingUnmeasured =
    !isDone &&
    Boolean(
      step.required ||
      step.resolvedRequirement === 'confirm' ||
      state === 'recollect' ||
      state === 'partial' ||
      step.stale ||
      entry?.status === 'unmeasured' ||
      entry?.measureLater ||
      entry?.status === 'later'
    );
  let pendingIssue = false;
  if (isDone) {
    const hasConflict = Object.values(session.measureConflicts || {}).some(
      (c) => c?.measureId === step.id
    );
    const rm = resolveCanonicalMeasurement(session, step.id, step);
    const badMetro =
      rm.statuses.metrological_status === 'requires_recollection' ||
      rm.statuses.metrological_status === 'inconsistent' ||
      rm.statuses.conformity_status === 'out_of_reference' ||
      Boolean(entry?.spreadAccepted);
    let plumbMissingContext = false;
    if (
      isPlumbDeviationMeasureId(step.id) &&
      !entry?.notApplicable &&
      entry?.status !== 'absent' &&
      entry?.asBuiltMm != null
    ) {
      const hasSignedNegative =
        typeof rm.conservative?.signedExtremeMm === 'number' && rm.conservative.signedExtremeMm < 0;
      const missingDir =
        (!entry.plumbDirection || entry.plumbDirection === 'unknown') && !hasSignedNegative;
      const missingSpan =
        resolveEffectivePlumbSpanMm(entry, { measureId: step.id, session }) == null;
      plumbMissingContext = missingDir || missingSpan;
    }
    pendingIssue = hasConflict || badMetro || plumbMissingContext;
  }
  return {
    pendingUnmeasured,
    pendingIssue,
    hasAny: pendingUnmeasured || pendingIssue,
  };
}

/**
 * @typedef {object} FocusedProWallCtx
 * @property {(id: string) => HTMLElement|null} $
 * @property {import('../domain/session.js').Session} session
 * @property {(s: string) => string} escapeHtml
 * @property {(mm: number|null|undefined) => string} fmt
 * @property {(measureId: string) => void} onOpenMeasure
 * @property {() => void} onReview
 * @property {(presetId: string) => void} [onApplyPreset]
 * @property {(family: 'electrical'|'obstacle'|'opening', delta: number) => void} [onAdjustCount]
 * @property {() => void} [onOpenScope]
 */

/**
 * Keep the fields, availability and adaptive requirements of the selected project.
 * No room route is copied into this view or counted as a wall measurement.
 * @param {FocusedProWallCtx} ctx
 */
export function focusedProWallHtml(ctx) {
  const { session, escapeHtml, fmt } = ctx;
  const project = activeSurveyProject(session);
  if (project.kind !== 'wall') return '';
  const locale = session.settings?.locale;
  const english = locale === 'en-US';
  const copy = (pt, en) => (english ? en : pt);
  const tr = (text) => surveyProjectText(text, locale);
  const steps = projectSteps(session) || [];
  const stateFor = (step) => classifyMeasureForChecklist(session.measures?.[step.id]);
  const done = steps.filter((step) => collectionCountsAsDone(step, stateFor(step)));
  const requiredSteps = steps.filter((step) => step.required && !step.dispensed);
  const requiredDone = requiredSteps.filter((step) => collectionCountsAsDone(step, stateFor(step)));
  const extraDone = Math.max(0, done.length - requiredDone.length);
  const confirmCount = steps.filter((step) => step.resolvedRequirement === 'confirm').length;
  const pending = steps.filter(
    (step) => !step.dispensed && !collectionCountsAsDone(step, stateFor(step))
  );
  const next =
    pending.find((step) => step.required || step.resolvedRequirement === 'confirm') ||
    pending.find((step) => step.resolvedRequirement === 'recommended') ||
    pending[0];
  const translateStatus = (label) =>
    english
      ? {
          Dispensado: 'Dispensed',
          Desatualizada: 'Outdated',
          Recoleta: 'Recollect',
          Parcial: 'Partial',
          Confirmar: 'Confirm context',
          Recomendável: 'Recommended',
          Bônus: 'Bonus',
          Atenção: 'Attention',
          Pendente: 'Pending',
        }[label] || label
      : label;
  const datumState = evaluateSpatialDatum(session, project);
  const rowHtml = (step) => {
    const state = stateFor(step);
    const presentation = collectionPresentation(step, state);
    const entry = session.measures?.[step.id];
    const isDone = collectionCountsAsDone(step, state);
    const pendency = stepHasPendency(session, step, state);
    const value =
      presentation.kind === 'ok' && Number.isFinite(entry?.asBuiltMm)
        ? fmt(entry.asBuiltMm)
        : presentation.kind === 'ok' && entry?.pointFunction
          ? copy('OK · função registrada', 'OK · function recorded')
          : translateStatus(presentation.label);
    const pendingClass = pendency.pendingUnmeasured
      ? ' measure-pending'
      : pendency.pendingIssue
        ? ' measure-issue-pending'
        : isDone || step.dispensed
          ? ''
          : presentation.kind === 'bonus'
            ? ' measure-bonus'
            : ' measure-recommended';
    const pendencyAttr = pendency.hasAny ? ' data-has-pendency="1"' : '';
    return `<button type="button" class="pro-chip-edit${pendingClass}" data-collection-tier="${escapeHtml(step.collectionTier || (step.required ? 'required' : 'recommended'))}"${pendencyAttr} data-focused-wall-measure="${escapeHtml(step.id)}"><span>${escapeHtml(step.title)}</span><strong>${escapeHtml(value)}</strong></button>`;
  };
  const field = (step) => step.id.split('::')[1] || '';
  const elecCount = effectiveElectricalCount(project);
  const groupCounterText = (fields) => {
    const count = fields.filter((step) => collectionCountsAsDone(step, stateFor(step))).length;
    const reqInGroup = fields.filter((step) => step.required && !step.dispensed);
    const reqDoneInGroup = reqInGroup.filter((step) =>
      collectionCountsAsDone(step, stateFor(step))
    ).length;
    return reqInGroup.length
      ? `${reqDoneInGroup}/${reqInGroup.length} ${copy('obrig.', 'req.')}${count > reqDoneInGroup ? ` · +${count - reqDoneInGroup} ${copy('extra', 'extra')}` : ''}`
      : `${count} ${copy(count === 1 ? 'confirmada' : 'confirmadas', 'confirmed')}`;
  };
  const groupHasPendency = (fields) =>
    fields.some((step) => stepHasPendency(session, step, stateFor(step)).hasAny);
  const datumChipHtml = `<button type="button" class="pro-chip-edit${datumState.datumRegistered ? '' : ' measure-recommended'}" data-collection-tier="recommended" data-focused-wall-measure="setup_datum"><span>${escapeHtml(copy('Referência geométrica (datum de origem)', 'Geometric reference (spatial datum)'))}</span><strong>${escapeHtml(datumState.datumRegistered ? 'OK' : copy('Recomendável', 'Recommended'))}</strong></button>`;
  const renderStandardGroup = (label, matches, open, extraHtml = '') => {
    const fields = steps.filter((step) => matches(field(step)));
    if (!fields.length) return '';
    const pendClass = groupHasPendency(fields) ? ' has-pendency' : '';
    return `<details class="free-guide-section context-help${pendClass}" data-focused-wall-group="${escapeHtml(label)}"${open ? ' open' : ''}><summary>${escapeHtml(label)} <span class="free-guide-section-count">(${escapeHtml(groupCounterText(fields))})</span></summary><div class="pro-measure-fields">${fields.map(rowHtml).join('')}${extraHtml}</div></details>`;
  };
  const elecFields = steps.filter((step) => /^electrical_/.test(field(step)));
  const elecLabel = copy(
    'Pontos elétricos e dados na parede',
    'Electrical and data points on wall'
  );
  const elecCounter = elecFields.length
    ? groupCounterText(elecFields)
    : copy('0 pontos', '0 points');
  const elecPendClass = groupHasPendency(elecFields) ? ' has-pendency' : '';
  const elecControls = `<div class="preset-chip-grid"><button type="button" class="secondary preset-chip-btn" data-focused-wall-count="electrical" data-focused-wall-delta="1">${elecCount === 0 ? copy('+ Ponto elétrico', '+ Electrical point') : copy('+ Mais 1 ponto elétrico', '+ Add electrical point')}</button>${elecCount > 0 ? `<button type="button" class="secondary preset-chip-btn" data-focused-wall-count="electrical" data-focused-wall-delta="-1">${copy('− Remover último', '− Remove last')} (${elecCount})</button>` : ''}</div>`;
  const elecGroupHtml = `<details class="free-guide-section context-help${elecPendClass}" data-focused-wall-group="electrical"><summary>${escapeHtml(elecLabel)} <span class="free-guide-section-count">(${escapeHtml(elecCounter)})</span></summary>${elecControls}${elecFields.length ? `<div class="pro-measure-fields">${elecFields.map(rowHtml).join('')}</div>` : `<p class="help-rule">${copy('Se houver tomada, antena/TV, rede ou passa-cabos nesta parede, adicione 1 ou mais pontos para coletar X (esquerda → centro) e Y (chão → centro).', 'If there are outlets, TV/coax, data or cable pass-throughs on this wall, add 1 or more points to record X (left → center) and Y (floor → center).')}</p>`}</details>`;

  const obsFields = steps.filter((step) => /^(opening|obstacle)_/.test(field(step)));
  const obsLabel = copy('Portas, janelas e obstáculos', 'Doors, windows and obstacles');
  const obsCounter = obsFields.length
    ? groupCounterText(obsFields)
    : copy('0 cadastrados', '0 added');
  const obsPendClass = groupHasPendency(obsFields) ? ' has-pendency' : '';
  const obsControls = `<div class="preset-chip-grid"><button type="button" class="secondary preset-chip-btn" data-focused-wall-count="obstacle" data-focused-wall-delta="1">${copy('+ Obstáculo', '+ Obstacle')}</button>${project.obstacleCount > 0 ? `<button type="button" class="secondary preset-chip-btn" data-focused-wall-count="obstacle" data-focused-wall-delta="-1">${copy('− Obstáculo', '− Obstacle')} (${project.obstacleCount})</button>` : ''}<button type="button" class="secondary preset-chip-btn" data-focused-wall-count="opening" data-focused-wall-delta="1">${copy('+ Porta / janela', '+ Door / window')}</button>${project.openingCount > 0 ? `<button type="button" class="secondary preset-chip-btn" data-focused-wall-count="opening" data-focused-wall-delta="-1">${copy('− Porta / janela', '− Door / window')} (${project.openingCount})</button>` : ''}</div>`;
  const obsGroupHtml = `<details class="free-guide-section context-help${obsPendClass}" data-focused-wall-group="obstacles"><summary>${escapeHtml(obsLabel)} <span class="free-guide-section-count">(${escapeHtml(obsCounter)})</span></summary>${obsControls}${obsFields.length ? `<div class="pro-measure-fields">${obsFields.map(rowHtml).join('')}</div>` : `<p class="help-rule">${copy('Use + Obstáculo para split/AC, pilar, viga, caixa de passagem, tubulação ou arandela (coleta X, Y, largura, altura da peça e avanço Z).', 'Use + Obstacle for AC units, columns, beams, junction boxes, pipes or sconces (records X, Y, width, height and projection Z).')}</p>`}</details>`;

  const groups = [
    renderStandardGroup(
      copy('Dimensões do trecho', 'Wall dimensions'),
      (key) => /^(width|height)_/.test(key),
      false
    ),
    renderStandardGroup(
      copy('Condições e apoios do trecho', 'Conditions and supports'),
      (key) => !/^(width|height|flatness|back_depth|opening|obstacle|electrical)_/.test(key),
      false,
      datumChipHtml
    ),
    elecGroupHtml,
    obsGroupHtml,
    renderStandardGroup(
      copy(
        'Grade 3×3 e profundidade do fundo (bônus / vão)',
        '3×3 surface grid and back depth (bonus / cavity)'
      ),
      (key) => /^(flatness|back_depth)_/.test(key),
      false
    ),
  ].join('');
  const summaryLine =
    confirmCount > 0 && requiredSteps.length === 0
      ? copy(
          `Defina o tipo de intervenção abaixo para ajustar o que é obrigatório · ${done.length} ${done.length === 1 ? 'medida confirmada' : 'medidas confirmadas'} neste projeto`,
          `Select the intervention type below to tailor required checks · ${done.length} ${done.length === 1 ? 'confirmed measurement' : 'confirmed measurements'} in this project`
        )
      : copy(
          `${requiredDone.length} de ${requiredSteps.length} obrigatórias concluídas${extraDone > 0 ? ` · +${extraDone} recomendadas/bônus` : ''} (${done.length} ${done.length === 1 ? 'medida confirmada' : 'medidas confirmadas'} neste projeto)`,
          `${requiredDone.length} of ${requiredSteps.length} required completed${extraDone > 0 ? ` · +${extraDone} recommended/bonus` : ''} (${done.length} ${done.length === 1 ? 'confirmed measurement' : 'confirmed measurements'} in this project)`
        );
  const presetsHtml = `<details class="free-guide-section context-help focused-wall-presets" data-focused-wall-group="presets"><summary>${copy('Tipo de intervenção (atalhos rápidos)', 'Intervention type (quick presets)')}</summary><p class="help-rule">${copy('Ajusta automaticamente o que é Obrigatório, Recomendável ou Bônus sem apagar nenhuma leitura já feita.', 'Automatically adjusts Required, Recommended and Bonus checks without erasing any recorded reading.')}</p><div class="preset-chip-grid">${INTERVENTION_PRESETS.map((preset) => `<button type="button" class="secondary preset-chip-btn" data-focused-wall-preset="${escapeHtml(preset.id)}">${escapeHtml(tr(preset.label))}</button>`).join('')}${ctx.onOpenScope ? `<button type="button" class="secondary preset-chip-btn" data-focused-wall-open-scope>${copy('Ajuste fino em 1 · Escopo', 'Fine-tune in 1 · Scope')}</button>` : ''}</div></details>`;
  const envelope = resolveProjectEnvelope(session);
  const frontElements = listFocusedProjectFrontElements(session);
  const front =
    envelope.lengthMm != null && envelope.heightMm != null
      ? generateCatalogWallElevationSvg(
          { n: 1, mm: envelope.lengthMm, label: project.name },
          envelope.heightMm,
          {
            theme:
              typeof document !== 'undefined' && document.body?.classList.contains('sun-mode')
                ? 'sun'
                : 'dark',
            note: copy(
              'Dimensões e pontos (X;Y) medidos neste projeto.',
              'Measured dimensions and (X;Y) points of this project.'
            ),
            elements: frontElements,
          }
        )
      : `<p class="help-rule">${copy('Meça largura e altura deste trecho para mostrar a vista frontal.', 'Measure this wall width and height to display its front view.')}</p>`;
  return `<section id="pro-focused-wall" data-project-id="${escapeHtml(project.id)}" aria-labelledby="pro-focused-wall-heading"><div class="heading-with-info"><h3 id="pro-focused-wall-heading">${copy('Parede avulsa', 'Single wall')} · ${escapeHtml(project.name)}</h3><button type="button" class="info-tip-btn" aria-expanded="false" aria-controls="info-focused-wall" aria-label="${copy('Ajuda: Parede avulsa', 'Help: Single wall')}">i</button></div><div id="info-focused-wall" class="info-tip-panel help-rule hidden" hidden>${copy('Origem no piso acabado e no limite esquerdo do trecho, visto de frente. Registre as medidas deste projeto e confira os elementos existentes na parede.', 'Use finished floor level and the left edge of the wall as the origin, viewed from the front. Record measurements for this project and check the existing wall elements.')}</div><p>${escapeHtml(summaryLine)}</p>${presetsHtml}${next ? `<button type="button" class="pro-resume-next" data-focused-wall-measure="${escapeHtml(next.id)}">${copy('Continuar coleta', 'Continue collection')}: ${escapeHtml(next.title)}</button>` : ''}<details class="context-help" data-focused-wall-group="front"><summary>${copy('Vista frontal do projeto', 'Project front view')}</summary><div class="pro-elevation-card">${front}</div></details>${groups}<button type="button" data-focused-wall-review>${copy('Conferir projeto e preparar entrega', 'Review project and prepare delivery')}</button></section>`;
}

/** @param {FocusedProWallCtx} ctx */
export function renderFocusedProWallView(ctx) {
  const host = ctx.$('pro-guide-view');
  if (!host) return;
  const key = `${ctx.session.id}|${activeSurveyProject(ctx.session).id}`;
  const openGroups =
    host.dataset.navigationKey === key
      ? new Set(
          [...host.querySelectorAll('details[data-focused-wall-group]')]
            .filter((el) => /** @type {HTMLDetailsElement} */ (el).open)
            .map((el) => el.getAttribute('data-focused-wall-group'))
        )
      : null;
  host.innerHTML = focusedProWallHtml(ctx);
  host.dataset.navigationKey = key;
  if (openGroups)
    host.querySelectorAll('details[data-focused-wall-group]').forEach((el) => {
      const groupId = el.getAttribute('data-focused-wall-group');
      if (groupId && openGroups.has(groupId)) /** @type {HTMLDetailsElement} */ (el).open = true;
    });
  host.querySelectorAll('[data-focused-wall-measure]').forEach((el) => {
    el.addEventListener('click', () => {
      const id = el.getAttribute('data-focused-wall-measure');
      if (id) ctx.onOpenMeasure(id);
    });
  });
  if (typeof ctx.onApplyPreset === 'function') {
    host.querySelectorAll('[data-focused-wall-preset]').forEach((el) => {
      el.addEventListener('click', () => {
        const presetId = el.getAttribute('data-focused-wall-preset');
        if (presetId) ctx.onApplyPreset(presetId);
      });
    });
  }
  if (typeof ctx.onAdjustCount === 'function') {
    host.querySelectorAll('[data-focused-wall-count]').forEach((el) => {
      el.addEventListener('click', () => {
        const family = /** @type {'electrical'|'obstacle'|'opening'|null} */ (
          el.getAttribute('data-focused-wall-count')
        );
        const delta = Number(el.getAttribute('data-focused-wall-delta')) || 0;
        if (family && delta) ctx.onAdjustCount(family, delta);
      });
    });
  }
  if (typeof ctx.onOpenScope === 'function') {
    host
      .querySelector('[data-focused-wall-open-scope]')
      ?.addEventListener('click', () => ctx.onOpenScope());
  }
  host.querySelector('[data-focused-wall-review]')?.addEventListener('click', ctx.onReview);
}
