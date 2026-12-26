// @ts-check
import { isFocusedProject } from './surveyProjects.js';
import { createProjectSettings } from './settings.js';
import { enabledModuleSet, normalizeSurveyScope } from './profiles.js';
import { t } from './i18n.js';
import { buildTradeCompleteness } from './surveyDocument.js';
import { applyFieldControls } from './openingControl.js';
import { withPublicationMeasures } from './measureAvailability.js';
import { listReviewPendencies } from './measureField.js';

/**
 * Normaliza o glifo grego Δ (U+0394 / U+2206) no HTML do relatório PDF para evitar
 * renderização em branco (`( )`) em motores de PDF/fontes sem cobertura grega.
 * Não altera data URLs base64 (somente ASCII).
 * @param {string} html
 * @returns {string}
 */
export function sanitizePdfDeltaGlyphs(html) {
  return String(html || '')
    .replace(/[\u0394\u2206]\s*([XYZzhH])\b/g, 'Delta $1')
    .replace(/[\u0394\u2206]/g, 'Delta');
}

export function instrumentLabel(instrument, locale) {
  if (instrument === 'd9') return t('report.instrument.d9', locale);
  if (instrument === 'tape') return t('report.instrument.tape', locale);
  return null;
}

/**
 * @param {import('./session.js').Session} session
 * @returns {import('./session.js').Session}
 */
export function publicationSession(session) {
  session = withPublicationMeasures(session);
  const measures = { ...session.measures };
  for (const [id, m] of Object.entries(measures)) {
    if (m?.safeMm != null)
      measures[id] = {
        ...m,
        safeMm: Math.min(
          m.safeMm,
          m.minMm ?? Infinity,
          m.asBuiltMm ?? Infinity,
          ...[m.reading1, m.reading2, m.reading3].filter(
            /** @returns {v is number} */ (v) => typeof v === 'number' && Number.isFinite(v)
          )
        ),
      };
  }
  return applyFieldControls({ ...session, measures });
}

export function settingsOf(session) {
  if (session?.settings && typeof session.settings === 'object') {
    return createProjectSettings(session.settings);
  }
  return createProjectSettings({ toleranceMm: session?.toleranceMm });
}

/**
 * Preserva o marcador de conflito dos relatórios de sessões legadas.
 * @param {ReturnType<typeof import('./validationEngine.js').resolveCanonicalMeasurement>} resolved
 * @param {import('./session.js').MeasureEntry|null|undefined} measure
 */
export function exportedMeasureStatus(resolved, measure) {
  if (!resolved.applicability.dispensed && measure?.notes?.startsWith('CONFLITO / CONFLICT:'))
    return 'conflict';
  return resolved.consolidatedStatus.csvStatus;
}

/**
 * @param {import('./session.js').Session} session
 * @param {import('./guide.js').GuideStep[]} steps
 */
export function groupOpts(session, steps) {
  const allowed = new Set((steps || []).filter((s) => s.kind === 'measure').map((s) => s.id));
  const scope = normalizeSurveyScope(session.surveyScope);
  return {
    allowedMeasureIds: allowed,
    enabledModules: enabledModuleSet(scope),
  };
}

/**
 * Escapa string para uso seguro em texto/atributo HTML.
 * @param {unknown} v
 * @returns {string}
 */
export function escapeHtml(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Estado da coleta de campo publicado no relatório.
 * @param {import('./session.js').Session} session
 * @param {import('./guide.js').GuideStep[]} steps
 */
export function reportCollectionSummary(session, steps) {
  const measures = (steps || []).filter((step) => step.kind === 'measure');
  const focused = isFocusedProject(session);
  const pending = listReviewPendencies(
    session,
    focused ? measures.filter((step) => step.required !== false) : measures
  );
  const pendingTitles = new Map(pending.map((item) => [item.id, item.title]));
  if (focused) {
    for (const item of buildTradeCompleteness(session, measures).items) {
      if (
        !item.ok &&
        item.required !== false &&
        !['technical_review', 'openingWallRun'].includes(item.id)
      ) {
        const pendingKey = item.stepId || item.id;
        pendingTitles.set(
          pendingKey,
          (item.stepId ? pendingTitles.get(item.stepId) : null) || item.title
        );
      }
    }
  }
  const locale = settingsOf(session).locale;
  const titles = [...pendingTitles.values()];
  if (!titles.length)
    return { hasPending: false, text: focused ? t('report.basicCollectionComplete', locale) : '' };
  return {
    hasPending: true,
    text: t(
      titles.length === 1 ? 'report.collectionPendingOne' : 'report.collectionPending',
      locale,
      {
        n: String(titles.length),
        items: titles.slice(0, 4).join(' · ') + (titles.length > 4 ? ' …' : ''),
      }
    ),
  };
}

export function fmtPtDec(v, loc = 'pt-BR') {
  if (typeof v !== 'number' || !Number.isFinite(v)) return String(v ?? '—');
  return loc === 'en-US' ? String(v) : String(v).replace('.', ',');
}

export function formatReportDateDisplay(iso, loc = 'pt-BR') {
  if (typeof iso !== 'string' || !iso.trim()) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  const yyyy = d.getFullYear();
  const mm = pad(d.getMonth() + 1);
  const dd = pad(d.getDate());
  const hh = pad(d.getHours());
  const min = pad(d.getMinutes());
  const offsetMin = -d.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '−';
  const absOff = Math.abs(offsetMin);
  const tzTag = `UTC${sign}${pad(Math.floor(absOff / 60))}:${pad(absOff % 60)}`;
  return loc === 'en-US'
    ? `${yyyy}-${mm}-${dd} ${hh}:${min} (${tzTag})`
    : `${dd}/${mm}/${yyyy} ${hh}:${min} (${tzTag})`;
}
