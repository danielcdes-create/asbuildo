/** Professional collection of one existing wall project, using its own measure IDs. */
import { activeSurveyProject, projectSteps } from '../domain/surveyProjects.js';
import { classifyMeasureForChecklist } from '../domain/session.js';
import { collectionCountsAsDone, collectionPresentation } from '../domain/interventionChecklist.js';
import { resolveProjectEnvelope } from '../domain/floorPlanLayout.js';
import { generateCatalogWallElevationSvg } from '../domain/proElevationView.js';

/**
 * @typedef {object} FocusedProWallCtx
 * @property {(id: string) => HTMLElement|null} $
 * @property {import('../domain/session.js').Session} session
 * @property {(s: string) => string} escapeHtml
 * @property {(mm: number|null|undefined) => string} fmt
 * @property {(measureId: string) => void} onOpenMeasure
 * @property {() => void} onReview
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
  const english = session.settings?.locale === 'en-US';
  const copy = (pt, en) => (english ? en : pt);
  const steps = projectSteps(session) || [];
  const stateFor = (step) => classifyMeasureForChecklist(session.measures?.[step.id]);
  const done = steps.filter((step) => collectionCountsAsDone(step, stateFor(step)));
  const pending = steps.filter(
    (step) => !step.dispensed && !collectionCountsAsDone(step, stateFor(step))
  );
  const next =
    pending.find((step) => step.required || step.resolvedRequirement === 'confirm') || pending[0];
  const translateStatus = (label) =>
    english
      ? {
          Dispensado: 'Dispensed',
          Desatualizada: 'Outdated',
          Recoleta: 'Recollect',
          Parcial: 'Partial',
          Confirmar: 'Confirm context',
          Recomendável: 'Recommended',
          Atenção: 'Attention',
          Pendente: 'Pending',
        }[label] || label
      : label;
  const rowHtml = (step) => {
    const state = stateFor(step);
    const presentation = collectionPresentation(step, state);
    const entry = session.measures?.[step.id];
    const value =
      presentation.kind === 'ok' && Number.isFinite(entry?.asBuiltMm)
        ? fmt(entry.asBuiltMm)
        : translateStatus(presentation.label);
    return `<button type="button" class="pro-chip-edit${collectionCountsAsDone(step, state) || step.dispensed ? '' : ' measure-pending'}" data-focused-wall-measure="${escapeHtml(step.id)}"><span>${escapeHtml(step.title)}</span><strong>${escapeHtml(value)}</strong></button>`;
  };
  const field = (step) => step.id.split('::')[1] || '';
  const categories = [
    [copy('Dimensões do trecho', 'Wall dimensions'), (key) => /^(width|height)_/.test(key), true],
    [
      copy('Condições, apoios e interferências', 'Conditions, supports and obstructions'),
      (key) => !/^(width|height|flatness|back_depth|opening|obstacle)_/.test(key),
      true,
    ],
    [
      copy('Portas, janelas e obstáculos', 'Doors, windows and obstacles'),
      (key) => /^(opening|obstacle)_/.test(key),
      true,
    ],
    [
      copy('Grade e profundidade do fundo', 'Surface grid and back depth'),
      (key) => /^(flatness|back_depth)_/.test(key),
      false,
    ],
  ];
  const groups = categories
    .map(([label, matches, open]) => {
      const fields = steps.filter((step) => matches(field(step)));
      if (!fields.length) return '';
      const count = fields.filter((step) => collectionCountsAsDone(step, stateFor(step))).length;
      return `<details class="free-guide-section context-help" data-focused-wall-group="${escapeHtml(label)}"${open ? ' open' : ''}><summary>${escapeHtml(label)} <span class="free-guide-section-count">(${count} ${copy(count === 1 ? 'confirmada' : 'confirmadas', 'confirmed')})</span></summary><div class="pro-measure-fields">${fields.map(rowHtml).join('')}</div></details>`;
    })
    .join('');
  const envelope = resolveProjectEnvelope(session);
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
            note: copy('Dimensões medidas deste projeto.', 'Measured dimensions of this project.'),
          }
        )
      : `<p class="help-rule">${copy('Meça largura e altura deste trecho para mostrar a vista frontal.', 'Measure this wall width and height to display its front view.')}</p>`;
  return `<section id="pro-focused-wall" data-project-id="${escapeHtml(project.id)}" aria-labelledby="pro-focused-wall-heading"><div class="heading-with-info"><h3 id="pro-focused-wall-heading">${copy('Parede avulsa', 'Single wall')} · ${escapeHtml(project.name)}</h3><button type="button" class="info-tip-btn" aria-expanded="false" aria-controls="info-focused-wall" aria-label="${copy('Ajuda: Parede avulsa', 'Help: Single wall')}">i</button></div><div id="info-focused-wall" class="info-tip-panel help-rule hidden" hidden>${copy('Origem no piso acabado e no limite esquerdo do trecho, visto de frente. Registre as medidas deste projeto e confira os elementos existentes na parede.', 'Use finished floor level and the left edge of the wall as the origin, viewed from the front. Record measurements for this project and check the existing wall elements.')}</div><p>${done.length} ${copy(done.length === 1 ? 'medida confirmada neste projeto' : 'medidas confirmadas neste projeto', done.length === 1 ? 'confirmed measurement in this project' : 'confirmed measurements in this project')}</p>${next ? `<button type="button" class="pro-resume-next" data-focused-wall-measure="${escapeHtml(next.id)}">${copy('Continuar coleta', 'Continue collection')}: ${escapeHtml(next.title)}</button>` : ''}<details class="context-help" data-focused-wall-group="front"><summary>${copy('Vista frontal do projeto', 'Project front view')}</summary><div class="pro-elevation-card">${front}</div></details>${groups}<button type="button" data-focused-wall-review>${copy('Conferir projeto e preparar entrega', 'Review project and prepare delivery')}</button></section>`;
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
      /** @type {HTMLDetailsElement} */ (el).open = openGroups.has(
        el.getAttribute('data-focused-wall-group')
      );
    });
  host.querySelectorAll('[data-focused-wall-measure]').forEach((el) => {
    el.addEventListener('click', () => {
      const id = el.getAttribute('data-focused-wall-measure');
      if (id) ctx.onOpenMeasure(id);
    });
  });
  host.querySelector('[data-focused-wall-review]')?.addEventListener('click', ctx.onReview);
}
