// @ts-check
/**
 * Central de recuperação — listagem de snapshots e ações (DATA-04).
 */
import { systemHtml, systemText, uiText } from '../domain/uiSystemText.js';
import { describeSnapshotReason } from '../domain/sessionHistory.js';

/**
 * @param {import('../domain/sessionHistory.js').SnapshotSummary[]} summaries
 * @param {{
 *   locale?: string,
 *   lastReindex?: { reindexed: number, removed: number, repairedIds: number }|null,
 * }} [opts]
 * @returns {string}
 */
export function renderRecoveryCenterHtml(summaries, opts = {}) {
  const html = systemHtml(opts.locale);
  const items = Array.isArray(summaries) ? summaries : [];
  const reindexNote = opts.lastReindex
    ? html`<p class="help-rule" id="recovery-reindex-status" role="status">
        Última reindexação: +${opts.lastReindex.reindexed} órfão(s), −${opts.lastReindex.removed}
        sem corpo, ${opts.lastReindex.repairedIds} id(s) alinhado(s) ao slot.
      </p>`
    : html`<p class="help-rule" id="recovery-reindex-status" role="status"></p>`;

  if (items.length === 0) {
    return html`
      <p class="help-rule" style="margin:0">
        Nenhum snapshot ainda. Ao usar <strong>Novo ambiente</strong>, o atual é guardado aqui (sem
        fotos) para recuperação.
      </p>
      ${reindexNote}
    `;
  }

  const rows = items
    .map((s) => {
      const when = formatWhen(s.savedAt, opts.locale);
      // The reason is system metadata; the saved description has no provenance flag
      // and must remain literal, even when it matches a system phrase.
      const reason = systemText(describeSnapshotReason(s.reason), opts.locale);
      return html`<div class="recovery-item" data-snap-id="${escapeAttr(s.id)}">
        <div class="recovery-item-main">
          <strong>${escapeHtml(s.title)}</strong>
          <span class="recovery-item-meta">
            ${escapeHtml(when)} · ${uiText('Motivo', 'Reason', opts.locale)}: ${escapeHtml(reason)}
            · ${uiText('Descrição', 'Description', opts.locale)}: ${escapeHtml(s.description)} ·
            ${Math.max(0, Math.trunc(Number(s.measureCount) || 0))} ponto(s) · id
            ${escapeHtml(s.sessionId || '—')}
          </span>
        </div>
        <div class="recovery-item-actions">
          <button
            type="button"
            class="secondary recovery-restore"
            data-snap-id="${escapeAttr(s.id)}"
            aria-label="Restaurar ${escapeAttr(s.title)} como novo ambiente"
          >
            Restaurar como novo
          </button>
          <button
            type="button"
            class="secondary recovery-compare"
            data-snap-id="${escapeAttr(s.id)}"
            aria-label="Comparar ${escapeAttr(s.title)} com a coleta atual"
          >
            Comparar com atual
          </button>
          <button
            type="button"
            class="danger ghost-danger recovery-delete"
            data-snap-id="${escapeAttr(s.id)}"
            aria-label="Apagar snapshot ${escapeAttr(s.title)}"
          >
            Apagar
          </button>
        </div>
      </div>`;
    })
    .join('');

  return html`${rows}${reindexNote}`;
}

/**
 * Renderiza o resultado de diffSessionMeasures/summarizeRevisitDiff
 * (js/domain/sessionRevisit.js) como HTML puro.
 *
 * @param {{ id: string, title: string, oldMm: number|null, newMm: number|null,
 *   deltaMm: number|null, kind: 'same'|'changed'|'new'|'removed' }[]} rows
 * @param {{ total: number, sameCount: number, changedCount: number,
 *   newCount: number, removedCount: number }} summary
 * @param {{ fmt?: (mm: number|null) => string, showUnchanged?: boolean, locale?: string }} [opts]
 * @returns {string}
 */
export function renderRevisitDiffHtml(rows, summary, opts = {}) {
  const html = systemHtml(opts.locale);
  const list = Array.isArray(rows) ? rows : [];
  const fmt = typeof opts.fmt === 'function' ? opts.fmt : defaultRevisitFmt;
  const s = summary || {};
  const total = s.total ?? list.length;
  const sameCount = s.sameCount ?? 0;
  const changedCount = s.changedCount ?? 0;
  const newCount = s.newCount ?? 0;
  const removedCount = s.removedCount ?? 0;

  const summaryLine = html`<p class="help-rule" id="revisit-diff-summary" role="status">
    ${total} ponto(s) comparado(s): ${sameCount} igual(is), ${changedCount} mudou(ram), ${newCount}
    novo(s), ${removedCount} removido(s).
  </p>`;

  if (list.length === 0) {
    return html`${summaryLine}
      <p class="help-rule" style="margin:0">Nenhum ponto para comparar.</p>`;
  }

  const visibleRows = opts.showUnchanged === true ? list : list.filter((r) => r?.kind !== 'same');

  if (visibleRows.length === 0) {
    return html`${summaryLine}
      <p class="help-rule" style="margin:0">Nenhuma mudança para exibir.</p>`;
  }

  const bodyRows = visibleRows
    .map((r) => {
      const isChanged = r?.kind === 'changed';
      const statusLabel = escapeHtml(systemText(revisitKindLabel(r?.kind), opts.locale));
      const statusCell = isChanged ? html`⚠ ${statusLabel}` : statusLabel;
      return html`<tr
        class="revisit-row${isChanged ? ' revisit-changed' : ''}"
        data-measure-id="${escapeAttr(r?.id ?? '')}"
      >
        <td>${escapeHtml(r?.title ?? '')}</td>
        <td>${escapeHtml(fmt(r?.oldMm ?? null))}</td>
        <td>${escapeHtml(fmt(r?.newMm ?? null))}</td>
        <td>${escapeHtml(fmt(r?.deltaMm ?? null))}</td>
        <td>${statusCell}</td>
      </tr>`;
    })
    .join('');

  return html`${summaryLine}
    <table class="revisit-diff-table">
      <thead>
        <tr>
          <th>Ponto</th>
          <th>Antes</th>
          <th>Agora</th>
          <th>Delta</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        ${bodyRows}
      </tbody>
    </table>`;
}

/**
 * @param {number|null|undefined} mm
 */
function defaultRevisitFmt(mm) {
  if (mm === null || mm === undefined || Number.isNaN(mm)) return '—';
  return `${mm} mm`;
}

/**
 * @param {'same'|'changed'|'new'|'removed'|undefined} kind
 */
function revisitKindLabel(kind) {
  switch (kind) {
    case 'changed':
      return 'Mudou';
    case 'new':
      return 'Novo';
    case 'removed':
      return 'Removido';
    case 'same':
      return 'Igual';
    default:
      return '—';
  }
}

/**
 * @param {string|undefined} iso
 */
function formatWhen(iso, locale) {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(locale || 'pt-BR');
  } catch {
    return iso;
  }
}

/**
 * @param {unknown} s
 */
function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * @param {unknown} s
 */
function escapeAttr(s) {
  return escapeHtml(s);
}
