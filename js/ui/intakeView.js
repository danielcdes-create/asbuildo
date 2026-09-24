/**
 * View do estágio intake (D-P6).
 * Orquestração de sessão/persist fica no app; esta view preenche o DOM do painel.
 */

import { getResponsibleName, setResponsibleName } from '../domain/fieldPrefs.js';
import { showsFinishedFloorThickness } from '../domain/scopeFunnel.js';
import { settingsTooltip, formatStandardsChip } from '../domain/settings.js';
import { DEFAULT_TOLERANCE_MM } from '../domain/consensus.js';
import { formatRoomBox } from '../domain/geometryHints.js';
import { t } from '../domain/i18n.js';
import {
  applySurveyDocument,
  PENDING_FINISH_IDS,
  shouldSuggestProForWalls,
} from '../domain/surveyDocument.js';

/**
 * Preenche controles de Ajustes (ids estáveis cfg-* / tolerance) a partir da sessão.
 * Usado no painel Ajustes e ao hidratar o intake (chip + forms fora do fluxo de campo).
 * @param {(id: string) => HTMLElement|null} $
 * @param {import('../domain/session.js').Session} session
 */
export function fillSettingsFormFromSession($, session) {
  const s = session?.settings || {};
  const tol = $('tolerance');
  if (tol)
    /** @type {HTMLInputElement} */ (tol).value = String(
      session.toleranceMm ?? s.toleranceMm ?? DEFAULT_TOLERANCE_MM
    );
  const unit = $('cfg-unit');
  if (unit) /** @type {HTMLSelectElement} */ (unit).value = s.unit || 'mm';
  const prec = $('cfg-precision');
  if (prec) /** @type {HTMLSelectElement} */ (prec).value = String(s.precisionMm || 1);
  const loc = $('cfg-locale');
  if (loc) /** @type {HTMLSelectElement} */ (loc).value = s.locale || 'pt-BR';
  const objOrd = $('cfg-object-order');
  if (objOrd) /** @type {HTMLSelectElement} */ (objOrd).value = s.objectDimOrder || 'LPA';
  const roomOrd = $('cfg-room-order');
  if (roomOrd) /** @type {HTMLSelectElement} */ (roomOrd).value = s.roomDimOrder || 'CL';
  const matTh = $('cfg-material-thickness');
  if (matTh)
    /** @type {HTMLInputElement} */ (matTh).value = String(
      s.materialThicknessMm != null ? s.materialThicknessMm : 18
    );
  const edgeBand = $('cfg-edge-band');
  if (edgeBand)
    /** @type {HTMLInputElement} */ (edgeBand).value = String(
      s.edgeBandMm != null ? s.edgeBandMm : 0.4
    );
  const tip = $('settings-tooltip');
  if (tip)
    tip.textContent = settingsTooltip(
      /** @type {import('../domain/settings.js').ProjectSettings} */ (s)
    );
}

/**
 * Chip somente-leitura dos padrões no Escopo (Levantamento).
 * @param {(id: string) => HTMLElement|null} $
 * @param {import('../domain/session.js').Session} session
 */
export function renderStandardsChip($, session) {
  const chip = $('standards-chip-text');
  if (!chip) return;
  const s = session?.settings || {};
  chip.textContent = formatStandardsChip(
    {
      ...s,
      toleranceMm: session.toleranceMm ?? s.toleranceMm,
    },
    { locale: s.locale }
  );
  const label = $('standards-chip-label');
  if (label) label.textContent = t('settings.standardsChip', s.locale);
  const btn = $('btn-open-settings-from-chip');
  if (btn) btn.textContent = t('settings.adjustStandards', s.locale);
}

/**
 * @typedef {object} IntakeViewCtx
 * @property {(id: string) => HTMLElement|null} $
 * @property {import('../domain/session.js').Session} session
 * @property {(mm: number|null|undefined) => string} fmt
 * @property {() => void} ensureSettings
 * @property {() => void} ensureScope
 * @property {() => void} renderScopeControls
 * @property {() => void} renderLibraryPanel
 * @property {() => void} renderWidePhotoGallery
 * @property {() => void} renderClarifiedGalleries
 * @property {() => void} renderSessionPhotoStrips
 * @property {() => void} refreshStorageQuotaBanners
 */

/**
 * @param {IntakeViewCtx} ctx
 */
export function renderIntakeStage(ctx) {
  const { $, session, fmt } = ctx;
  ctx.ensureSettings();
  ctx.ensureScope();
  const s = session.settings;
  const named = String(session.roomName || '').trim();
  const legacyDesc = String(session.basicDescription || '').trim();
  const roomNameEl = $('room-name');
  if (roomNameEl) {
    // Prefer roomName. Só espelha a descrição legada quando ainda não há roomName
    // (sessões antigas em que o "nome" vivia na descrição) — sem esvaziar as notas.
    /** @type {HTMLInputElement} */ (roomNameEl).value = named || legacyDesc;
  }
  const desc = $('description');
  if (desc) {
    // Notas = basicDescription sempre. Se o usuário ainda não tem roomName e a
    // descrição legada está sendo mostrada no nome do cômodo, as notas ficam
    // iguais à descrição até ele separar os campos (não apagar no re-render).
    /** @type {HTMLTextAreaElement} */ (desc).value = session.basicDescription || '';
  }
  const surveyor = $('surveyor');
  const sessionName = String(session.surveyorName || '').trim();
  const cachedName = getResponsibleName();
  const shownName = sessionName || cachedName;
  if (surveyor && document.activeElement !== surveyor) {
    /** @type {HTMLInputElement} */ (surveyor).value = shownName;
  }
  const author = $('scope-author-name');
  if (author) {
    author.textContent = shownName || t('scope.author.unknown', session.settings?.locale);
  }
  if (sessionName) setResponsibleName(sessionName);
  fillSurveyDocumentForm($, session);
  const proHint = $('pro-wall-hint');
  if (proHint) {
    if (shouldSuggestProForWalls(session)) {
      proHint.classList.remove('hidden');
      proHint.className = 'alert warn';
      proHint.textContent =
        'Este cômodo não é um retângulo de 4 paredes. No Profissional os ângulos reais (L, U, recuo) ficam no documento — o Medir assume 90°.';
    } else {
      proHint.classList.add('hidden');
      proHint.textContent = '';
    }
  }
  // Controles de config global moram em Ajustes; ainda preenchemos os ids
  // (mesmo DOM) para o formulário de Ajustes e o chip refletirem a sessão.
  fillSettingsFormFromSession($, session);
  renderStandardsChip($, session);

  ctx.renderScopeControls();
  ctx.renderLibraryPanel();
  ctx.renderWidePhotoGallery();
  ctx.renderClarifiedGalleries();
  ctx.renderSessionPhotoStrips();
  ctx.refreshStorageQuotaBanners();

  // D-G3: mini caixa do ambiente no intake (se houver medidas)
  renderRoomBoxPanel($('room-box-intake'), session, s, fmt);

  // Glossário compacto só no drawer de Ajuda / Ajustes — não repetir no Escopo.
  const glossIntake = $('glossary-intake');
  if (glossIntake) glossIntake.innerHTML = '';

  const err = $('intake-error');
  if (err) {
    err.classList.add('hidden');
    err.textContent = '';
  }
}

/**
 * Painel HTML da caixa C×L (D-G3).
 * @param {HTMLElement|null} el
 * @param {import('../domain/session.js').Session} session
 * @param {{ roomDimOrder?: string }} settings
 * @param {(mm: number|null|undefined) => string} fmt
 */
export function renderRoomBoxPanel(el, session, settings, fmt) {
  if (!el) return;
  const box = formatRoomBox(session, {
    roomDimOrder: settings?.roomDimOrder === 'LC' ? 'LC' : 'CL',
    formatMm: (n) => fmt(n),
  });
  if (!box.ok && box.lengthMm == null && box.widthMm == null) {
    el.className = 'alert hidden room-box-panel';
    el.innerHTML = '';
    el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden');
  el.className = box.ok ? 'alert success room-box-panel' : 'alert warn room-box-panel';
  const lines = box.labeled.map((l) => `<li>${escapeHtml(l)}</li>`).join('');
  el.innerHTML = `<strong>${escapeHtml(box.summaryLine)}</strong>${
    lines
      ? `<ul style="margin:0.35rem 0 0;padding-left:1.2rem;font-size:0.85rem">${lines}</ul>`
      : ''
  }`;
}

/**
 * @param {string} s
 */
/**
 * @param {(id: string) => HTMLElement|null} $
 * @param {import('../domain/session.js').Session} session
 */
export function fillSurveyDocumentForm($, session) {
  const doc = applySurveyDocument(session);
  const typeEl = /** @type {HTMLSelectElement|null} */ ($('survey-type'));
  if (typeEl) typeEl.value = doc.surveyType || '';
  const floorEl = /** @type {HTMLSelectElement|null} */ ($('work-floor'));
  if (floorEl) floorEl.value = doc.workCondition.floor || '';
  const thicknessField = $('finished-floor-thickness-field');
  if (thicknessField) {
    const show = showsFinishedFloorThickness(floorEl?.value || '');
    thicknessField.hidden = !show;
    thicknessField.classList.toggle('hidden', !show);
  }
  const statusEl = /** @type {HTMLSelectElement|null} */ ($('finished-floor-status'));
  if (statusEl) statusEl.value = doc.finishedFloorStatus || '';
  const thickEl = /** @type {HTMLInputElement|null} */ ($('finished-floor-thickness'));
  if (thickEl)
    thickEl.value =
      doc.finishedFloorThicknessMm != null ? String(doc.finishedFloorThicknessMm) : '';
  const pending = new Set(doc.workCondition.pendingFinishes);
  for (const id of PENDING_FINISH_IDS) {
    const cb = /** @type {HTMLInputElement|null} */ ($(`pending-finish-${id}`));
    if (cb) cb.checked = pending.has(id);
  }
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
