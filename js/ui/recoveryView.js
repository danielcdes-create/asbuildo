/**
 * Central de recuperação — listagem de snapshots e ações (DATA-04).
 */

/**
 * @param {import('../domain/sessionHistory.js').SnapshotSummary[]} summaries
 * @param {{
 *   lastReindex?: { reindexed: number, removed: number, repairedIds: number }|null,
 * }} [opts]
 * @returns {string}
 */
export function renderRecoveryCenterHtml(summaries, opts = {}) {
  const items = Array.isArray(summaries) ? summaries : [];
  const reindexNote = opts.lastReindex
    ? `<p class="help-rule" id="recovery-reindex-status" role="status">
        Última reindexação: +${opts.lastReindex.reindexed} órfão(s),
        −${opts.lastReindex.removed} sem corpo,
        ${opts.lastReindex.repairedIds} id(s) alinhado(s) ao slot.
      </p>`
    : '<p class="help-rule" id="recovery-reindex-status" role="status"></p>';

  if (items.length === 0) {
    return `
      <p class="help-rule" style="margin:0">
        Nenhum snapshot ainda. Ao usar <strong>Novo ambiente</strong>, o atual é
        guardado aqui (sem fotos) para recuperação.
      </p>
      ${reindexNote}
    `;
  }

  const rows = items
    .map((s) => {
      const when = formatWhen(s.savedAt);
      return `<div class="recovery-item" data-snap-id="${escapeAttr(s.id)}">
        <div class="recovery-item-main">
          <strong>${escapeHtml(s.title)}</strong>
          <span class="recovery-item-meta">
            ${escapeHtml(when)} · ${escapeHtml(s.description)} ·
            ${s.measureCount} ponto(s) · id ${escapeHtml(s.sessionId || '—')}
          </span>
        </div>
        <div class="recovery-item-actions">
          <button type="button" class="secondary recovery-restore"
            data-snap-id="${escapeAttr(s.id)}"
            aria-label="Restaurar ${escapeAttr(s.title)} como novo ambiente">
            Restaurar como novo
          </button>
          <button type="button" class="danger recovery-delete"
            data-snap-id="${escapeAttr(s.id)}"
            aria-label="Apagar snapshot ${escapeAttr(s.title)}">
            Apagar
          </button>
          <button type="button" class="secondary recovery-compare"
            data-snap-id="${escapeAttr(s.id)}"
            aria-label="Comparar ${escapeAttr(s.title)} com a coleta atual">
            Comparar com atual
          </button>
        </div>
      </div>`;
    })
    .join('');

  return `${rows}${reindexNote}`;
}

/**
 * Renderiza o resultado de diffSessionMeasures/summarizeRevisitDiff
 * (js/domain/sessionRevisit.js) como HTML puro.
 *
 * @param {{ id: string, title: string, oldMm: number|null, newMm: number|null,
 *   deltaMm: number|null, kind: 'same'|'changed'|'new'|'removed' }[]} rows
 * @param {{ total: number, sameCount: number, changedCount: number,
 *   newCount: number, removedCount: number }} summary
 * @param {{ fmt?: (mm: number|null) => string, showUnchanged?: boolean }} [opts]
 * @returns {string}
 */
export function renderRevisitDiffHtml(rows, summary, opts = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const fmt = typeof opts.fmt === 'function' ? opts.fmt : defaultRevisitFmt;
  const s = summary || {};
  const total = s.total ?? list.length;
  const sameCount = s.sameCount ?? 0;
  const changedCount = s.changedCount ?? 0;
  const newCount = s.newCount ?? 0;
  const removedCount = s.removedCount ?? 0;

  const summaryLine = `<p class="help-rule" id="revisit-diff-summary" role="status">
    ${total} ponto(s) comparado(s): ${sameCount} igual(is), ${changedCount} mudou(ram),
    ${newCount} novo(s), ${removedCount} removido(s).
  </p>`;

  if (list.length === 0) {
    return `${summaryLine}
      <p class="help-rule" style="margin:0">Nenhum ponto para comparar.</p>`;
  }

  const visibleRows = opts.showUnchanged === true ? list : list.filter((r) => r?.kind !== 'same');

  if (visibleRows.length === 0) {
    return `${summaryLine}
      <p class="help-rule" style="margin:0">Nenhuma mudança para exibir.</p>`;
  }

  const bodyRows = visibleRows
    .map((r) => {
      const isChanged = r?.kind === 'changed';
      const statusLabel = escapeHtml(revisitKindLabel(r?.kind));
      const statusCell = isChanged ? `⚠ ${statusLabel}` : statusLabel;
      return `<tr class="revisit-row${isChanged ? ' revisit-changed' : ''}"
          data-measure-id="${escapeAttr(r?.id ?? '')}">
        <td>${escapeHtml(r?.title ?? '')}</td>
        <td>${escapeHtml(fmt(r?.oldMm ?? null))}</td>
        <td>${escapeHtml(fmt(r?.newMm ?? null))}</td>
        <td>${escapeHtml(fmt(r?.deltaMm ?? null))}</td>
        <td>${statusCell}</td>
      </tr>`;
    })
    .join('');

  return `${summaryLine}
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
      <tbody>${bodyRows}</tbody>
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
function formatWhen(iso) {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString();
  } catch {
    return iso;
  }
}

/**
 * @param {string} s
 */
function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * @param {string} s
 */
function escapeAttr(s) {
  return escapeHtml(s).replace(/'/g, '&#39;');
}
