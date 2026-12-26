// @ts-check
import { formatSafeReadingLine } from '../../domain/export.js';
import { infoTipPair, wireInfoTips } from '../../ui/infoTips.js';
import {
  formatLabeledMeasure,
  formatTripleStats,
  getMeasureRole,
} from '../../domain/dimensions.js';
import { resolveSpreadToleranceMm } from '../../domain/consensus.js';
import { LEGACY_REPEAT_CRITERION_MM } from '../../domain/validationEngine.js';
import { sampleModeForMeasureId } from '../../domain/sampleStrategy.js';
import { t, tMeasureLabel, tAxisWord } from '../../domain/i18n.js';
import { systemText, uiText } from '../../domain/uiSystemText.js';
import { ensureSettings, resolveActiveGuideStep } from '../sessionHelpers.js';

export function createGuideFinalReading({ $, store, getSession, escapeHtml, fmt }) {
  function renderFinalBox(entry) {
    const box = $('final-box');
    if (!box) return;
    // Válvula de escape do spread (F2.2): visível só com o ponto preso em
    // recoleta E leituras registradas (mediana/mínimo existem) — parse
    // inválido continua sem saída além de refazer.
    const acceptBtn = $('btn-accept-spread');
    acceptBtn?.classList.toggle(
      'hidden',
      !(entry && entry.status === 'recollect' && entry.medianMm != null && entry.minMm != null)
    );
    const expectedMeasureId = box.dataset.measureId || '';
    if (!entry || (expectedMeasureId && entry.id !== expectedMeasureId)) {
      box.classList.add('hidden');
      return;
    }
    box.classList.remove('hidden');
    const s = ensureSettings(getSession());
    const loc = s.settings.locale;
    if (entry.status === 'unmeasured') {
      box.classList.remove('absent-box');
      box.classList.add('recollect');
      box.innerHTML =
        '<div class="value">' +
        escapeHtml(systemText('NÃO MEDIDO', loc)) +
        '</div><p>' +
        escapeHtml(entry.unmeasuredReason || '') +
        '</p><p>' +
        escapeHtml(uiText('Evidência: ', 'Evidence: ', loc)) +
        escapeHtml(
          entry.evidenceRef ||
            uiText('Foto anexada nesta etapa', 'Photo attached to this step', loc)
        ) +
        '</p><p>' +
        escapeHtml(
          uiText(
            'Restrição registrada. A medida permanece pendente.',
            'Restriction recorded. The measurement remains pending.',
            loc
          )
        ) +
        '</p>';
      return;
    }
    if (entry.notApplicable || entry.status === 'absent') {
      box.classList.remove('recollect');
      box.classList.add('absent-box');
      const notes = entry.notes
        ? `<div style="margin-top:0.35rem"><strong>${escapeHtml(t('guide.final.notes', loc))}</strong> ${escapeHtml(entry.notes)}</div>`
        : '';
      box.innerHTML = `<div class="value">${escapeHtml(t('guide.final.absentTitle', loc))}</div>
      <div>${escapeHtml(t('guide.final.absentBody', loc))}</div>
      ${notes}`;
      return;
    }
    box.classList.remove('absent-box');
    const step = resolveActiveGuideStep(getSession(), store.getState().stepIndex);
    if (entry.needsRecollect || entry.asBuiltMm == null) {
      box.classList.add('recollect');
      const band =
        entry.minMm != null && entry.maxMm != null
          ? t('guide.final.interval', loc, {
              min: fmt(entry.minMm),
              max: fmt(entry.maxMm),
            })
          : '';
      const spatialRecollect =
        (entry.sampleMode || (step ? sampleModeForMeasureId(step.id) : 'repeat')) === 'spatial';
      const body = spatialRecollect
        ? t('guide.final.recollectSpatial', loc)
        : t('guide.final.recollectBody', loc, {
            tol: String(
              entry.acquisitionCriterion?.toleranceMm ??
                resolveSpreadToleranceMm(s.toleranceMm, entry.instrument)
            ),
          });
      box.innerHTML = `<div class="value">${escapeHtml(t('guide.final.recollectTitle', loc))}</div>
      <div>${escapeHtml(body)}${escapeHtml(band)}</div>`;
    } else {
      box.classList.remove('recollect');
      const method = entry.usedMedianForOutlier
        ? t('guide.final.methodMedian', loc)
        : t('guide.final.methodMean', loc);
      const labeled =
        step && step.kind === 'measure'
          ? formatLabeledMeasure(step.id, entry.asBuiltMm, s.settings, {
              face: entry.face,
              // MEASURE_ROLES é domain layer (PT-BR fixo); labelOverride
              // injeta a versão localizada de fora — achado médio #9 da
              // auditoria 2026-07-25.
              labelOverride: tMeasureLabel(step.id, getMeasureRole(step.id).label, loc),
              axisWord: tAxisWord(loc),
            })
          : fmt(entry.asBuiltMm);
      const spatialNote =
        (entry.sampleMode || (step ? sampleModeForMeasureId(step.id) : 'repeat')) === 'spatial' &&
        entry.spreadMm != null
          ? `<div>${escapeHtml(
              t('guide.final.spatialNote', loc, { spread: String(entry.spreadMm) })
            )}</div>`
          : '';
      box.innerHTML = `
      <div class="value">${escapeHtml(labeled)}</div>
      <div><strong>${escapeHtml(t('guide.final.asBuilt', loc))}</strong> ${escapeHtml(method)} → ${fmt(entry.asBuiltMm)}</div>
      <div>${escapeHtml(formatSafeReadingLine(entry, step?.id || '', getSession().settings, loc))}</div>
      <div><strong>${escapeHtml(t('guide.final.stats', loc))}</strong> ${escapeHtml(formatTripleStats(entry, s.settings))}</div>
      ${spatialNote}`;
    }
    if (entry.sampleMode !== 'spatial' && entry.spreadMm != null) {
      const tolerance =
        entry.acquisitionCriterion?.toleranceMm ??
        resolveSpreadToleranceMm(s.toleranceMm, entry.instrument);
      const acquisition = t('review.acquisition', loc, {
        tol: String(tolerance),
        instrument: uiText(
          entry.instrument === 'tape' ? 'trena' : 'instrumento registrado',
          entry.instrument === 'tape' ? 'tape measure' : 'recorded instrument',
          loc
        ),
      });
      const verification = t('review.legacyCriterion', loc, {
        tol: String(LEGACY_REPEAT_CRITERION_MM),
      });
      const criteriaTip = infoTipPair(
        `info-final-criteria-${step?.id || 'cur'}`,
        t('review.criteria', loc),
        `${escapeHtml(acquisition)}<br>${escapeHtml(verification)}`
      );
      box.innerHTML += `<div class="label-with-info final-criteria-row"><span>${escapeHtml(t('review.criteria', loc))}</span>${criteriaTip.btn}</div>${criteriaTip.panel}`;
      if (entry.spreadMm > LEGACY_REPEAT_CRITERION_MM)
        box.innerHTML += `<p class="help-rule" role="status">${escapeHtml(t('review.repeatFail', loc, { spread: String(entry.spreadMm) }))}</p>`;
      wireInfoTips(box);
    }
  }
  return { renderFinalBox };
}
