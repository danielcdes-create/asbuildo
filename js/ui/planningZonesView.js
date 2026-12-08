// @ts-check
/**
 * View: painel de zonas de projeto (F4) na revisão.
 * Só HTML string + listeners via callbacks do shell — sem store próprio.
 */

import {
  computeZoneFit,
  formatZoneReport,
  humanizeZoneRefId,
  planningZonesForActiveScope,
  DEFAULT_CLEARANCES,
} from '../domain/planningZones.js';
import {
  activeSurveyProject,
  isFocusedProject,
  projectMeasureId,
} from '../domain/surveyProjects.js';
import { ownerProjectIdForMeasureId } from '../domain/documentState.js';
import { systemHtml, systemText, uiText } from '../domain/uiSystemText.js';
import { infoTipPair } from './infoTips.js';

/**
 * @typedef {object} PlanningZoneDraft
 * @property {string|null} editingId
 * @property {import('../domain/planningZones.js').PlanningZoneKind} kind
 * @property {string} label
 * @property {string[]} widthIds
 * @property {string[]} heightIds
 * @property {string[]} depthIds
 * @property {string|null} plumbRef
 * @property {string|null} floorPairRef
 * @property {string[]} obstacleIds
 * @property {string|null} [hostFaceId]
 * @property {string|null} [hostOpeningId]
 * @property {string[]} [hostFaceIds]
 * @property {string[]} [hostOpeningIds]
 * @property {string|null} [hostPanelId]
 * @property {string|null} [hostSegmentId]
 * @property {string} notes
 */

/**
 * @returns {PlanningZoneDraft}
 */
export function emptyPlanningZoneDraft() {
  return {
    editingId: null,
    kind: 'cabinet',
    label: '',
    widthIds: [],
    heightIds: [],
    depthIds: [],
    plumbRef: null,
    floorPairRef: null,
    obstacleIds: [],
    hostFaceId: null,
    hostOpeningId: null,
    hostFaceIds: [],
    hostOpeningIds: [],
    hostPanelId: null,
    hostSegmentId: null,
    notes: '',
  };
}

/**
 * Medidas já coletadas (numéricas ou N/A) para multi-select.
 * @param {import('../domain/session.js').Session} session
 * @param {{ id: string, title?: string }[]} measureSteps
 * @returns {{ id: string, title: string, hasValue: boolean }[]}
 */
function listCollectableMeasures(session, measureSteps) {
  const measures = session?.measures || {};
  const activeProj = session ? activeSurveyProject(session) : null;
  const activeProjId = activeProj?.id || 'whole';
  const focused = isFocusedProject(session);
  const matchesActiveOwner = (/** @type {string} */ id) =>
    focused
      ? ownerProjectIdForMeasureId(id, session) === activeProjId
      : !String(id).startsWith('target_');
  /** @type {{ id: string, title: string, hasValue: boolean }[]} */
  const out = [];
  for (const step of measureSteps || []) {
    if (!step?.id || !matchesActiveOwner(step.id)) continue;
    const e = measures[step.id];
    const hasValue =
      e && (e.asBuiltMm != null || e.safeMm != null || e.notApplicable || e.status === 'absent');
    if (!hasValue) continue;
    const title =
      e?.customLabel && String(e.customLabel).trim()
        ? String(e.customLabel).trim()
        : step.title || step.id;
    out.push({ id: step.id, title, hasValue: true });
  }
  // Também inclui medidas no corpo do mesmo escopo que não estão no catálogo filtrado (legado)
  for (const [id, e] of Object.entries(measures)) {
    if (!matchesActiveOwner(id)) continue;
    if (out.some((o) => o.id === id)) continue;
    if (!e || typeof e !== 'object') continue;
    if (e.asBuiltMm == null && e.safeMm == null && !e.notApplicable && e.status !== 'absent') {
      continue;
    }
    out.push({
      id,
      title: e.customLabel || humanizeZoneRefId(id),
      hasValue: true,
    });
  }
  return out;
}

/**
 * @param {HTMLElement|null} panel
 * @param {object} ctx
 * @param {import('../domain/session.js').Session} ctx.session
 * @param {{ id: string, title?: string }[]} ctx.measureSteps
 * @param {(mm: number|null|undefined) => string} ctx.fmt
 * @param {(s: string) => string} ctx.escapeHtml
 * @param {PlanningZoneDraft} ctx.draft
 * @param {(draft: PlanningZoneDraft) => void} ctx.onDraftChange
 * @param {(zonePartial: object) => void} ctx.onSave
 * @param {(zoneId: string) => void} ctx.onDelete
 * @param {(zoneId: string) => void} ctx.onEdit
 * @param {() => void} ctx.onCancelEdit
 */
export function renderPlanningZonesPanel(panel, ctx) {
  if (!panel) return;
  const {
    session,
    measureSteps,
    fmt,
    escapeHtml,
    draft,
    onDraftChange,
    onSave,
    onDelete,
    onEdit,
    onCancelEdit,
  } = ctx;
  const html = systemHtml(session.settings?.locale);
  const tr = (text) => systemText(text, session.settings?.locale);

  const zones = planningZonesForActiveScope(session, session.planningZones);
  const zonesCountEl = panel.ownerDocument?.getElementById?.('planning-zones-count');
  if (zonesCountEl) zonesCountEl.textContent = `(${zones.length})`;
  const collectable = listCollectableMeasures(session, measureSteps);

  const kindOptions = [
    { value: 'cabinet', label: 'Armário' },
    { value: 'curtain', label: 'Cortina/persiana' },
    { value: 'ceiling', label: 'Rebaixo/teto' },
    { value: 'generic', label: 'Genérica' },
  ].map((item) => ({ ...item, label: tr(item.label) }));

  const listHtml =
    zones.length === 0
      ? `<p style="color:var(--muted);font-size:0.9rem;margin:0 0 0.5rem">${escapeHtml(
          uiText(
            'Sem intervenções cadastradas ainda.',
            'No interventions added yet.',
            session.settings?.locale
          )
        )}</p>`
      : zones
          .map((z) => {
            const fit = computeZoneFit(session, z);
            const report = formatZoneReport(z, fit, fmt);
            const warnCount = (fit.warnings || []).filter((w) => w.severity === 'warn').length;
            return html`<div
              class="card plumb-card${warnCount ? ' flag' : ''}"
              style="margin:0.5rem 0;padding:0.75rem"
              data-zone-id="${escapeHtml(z.id)}"
            >
              <div
                style="display:flex;flex-wrap:wrap;align-items:center;gap:0.5rem;justify-content:space-between"
              >
                <div class="plumb-title">
                  <strong>${escapeHtml(z.label || '(sem rótulo)')}</strong>
                  <span style="color:var(--muted);font-size:0.85rem">
                    · ${escapeHtml(tr(kindLabel(z.kind)))}</span
                  >
                </div>
                <div style="display:flex;gap:0.35rem">
                  <button
                    type="button"
                    class="secondary zone-edit"
                    data-id="${escapeHtml(z.id)}"
                    style="margin:0;padding:0.35rem 0.6rem;font-size:0.8rem;min-height:44px"
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    class="secondary zone-del"
                    data-id="${escapeHtml(z.id)}"
                    style="margin:0;padding:0.35rem 0.6rem;font-size:0.8rem;min-height:44px"
                  >
                    Remover
                  </button>
                </div>
              </div>
              <div
                class="plumb-meta"
                style="margin-top:0.35rem;font-size:0.85rem;color:var(--muted)"
              >
                Larg. controlante:
                <strong
                  >${fit.controllingWidthMm != null ? escapeHtml(fmt(fit.controllingWidthMm)) : '—'}</strong
                >
                · Alt. controlante:
                <strong
                  >${fit.controllingHeightMm != null ? escapeHtml(fmt(fit.controllingHeightMm)) : '—'}</strong
                >
                ${fit.plumbLossMm != null ? html` · Prumo: ${escapeHtml(fmt(fit.plumbLossMm))}` : ''}
                ${fit.floorShimMm != null ? html` · Calço: ${escapeHtml(fmt(fit.floorShimMm))}` : ''}
              </div>
              <pre
                style="margin:0.4rem 0 0;white-space:pre-wrap;font-family:inherit;font-size:0.85rem"
              >
${escapeHtml(report)}</pre>
            </div>`;
          })
          .join('');

  // Checkboxes tocáveis no lugar de <select multiple> ("Segure Ctrl/Cmd") —
  // app de campo usado com o polegar, não com teclado (achado N6 do
  // PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE). O id zone-ms-{name} fica no
  // fieldset para readMulti continuar achando o container.
  const multiSelect = (name, selectedIds, label) => {
    label = tr(label);
    if (collectable.length === 0) {
      return `<p style="color:var(--muted);font-size:0.85rem">${escapeHtml(label)}: ${escapeHtml(
        uiText(
          'sem medidas coletadas ainda.',
          'no measurements collected yet.',
          session.settings?.locale
        )
      )}</p>`;
    }
    const rows = collectable
      .map((m) => {
        const checked = selectedIds.includes(m.id) ? ' checked' : '';
        return html`<label
          style="display:flex;align-items:center;gap:0.5rem;min-height:44px;font-size:0.9rem;cursor:pointer"
        >
          <input
            type="checkbox"
            value="${escapeHtml(m.id)}"
            ${checked}
            style="width:1.2rem;height:1.2rem;flex:none"
          />
          <span>${escapeHtml(m.title)}</span>
        </label>`;
      })
      .join('');
    const scroll = collectable.length > 6 ? 'max-height:220px;overflow-y:auto;' : '';
    return html`<fieldset
      id="zone-ms-${escapeHtml(name)}"
      style="border:1px solid var(--border,#ccc);border-radius:6px;padding:0.25rem 0.6rem;margin:0.4rem 0 0;${scroll}"
    >
      <legend style="font-size:0.9rem;padding:0 0.25rem">${escapeHtml(label)}</legend>
      ${rows}
    </fieldset>`;
  };

  const plumbOpts = buildRefOptions(session, 'plumb');
  const floorOpts = buildRefOptions(session, 'floor');
  const hostFaceOpts = listHostFaces(session);
  const hostOpeningOpts = listHostOpenings(session);

  const clearanceTip = infoTipPair(
    'info-zone-clearances',
    uiText('Ajuda: folgas padrão', 'Help: default clearances', session.settings?.locale),
    escapeHtml(
      uiText(
        `Folgas padrão (${draft.kind}): lado ${DEFAULT_CLEARANCES[draft.kind]?.sideMm ?? 0} mm · topo ${DEFAULT_CLEARANCES[draft.kind]?.topMm ?? 0} mm · fundo ${DEFAULT_CLEARANCES[draft.kind]?.backMm ?? 0} mm`,
        `Default clearances (${draft.kind}): side ${DEFAULT_CLEARANCES[draft.kind]?.sideMm ?? 0} mm · top ${DEFAULT_CLEARANCES[draft.kind]?.topMm ?? 0} mm · back ${DEFAULT_CLEARANCES[draft.kind]?.backMm ?? 0} mm`,
        session.settings?.locale
      )
    )
  );
  const wasBuilderOpen = Boolean(
    /** @type {HTMLDetailsElement|null} */ (panel.querySelector?.('#planning-zone-builder'))?.open
  );
  const formSummary = tr(draft.editingId ? 'Editar intervenção' : '+ Nova intervenção');
  const formHtml = html` <details
    class="review-builder-details"
    id="planning-zone-builder"
    ${draft.editingId || wasBuilderOpen ? 'open' : ''}
  >
    <summary>${escapeHtml(formSummary)}</summary>
    <div class="review-builder-body">
      <div style="display:grid;gap:0.35rem;margin-top:0.5rem">
        <div class="label-with-info">
          <label for="zone-kind" style="font-size:0.9rem">Tipo</label>
          ${clearanceTip.btn}
        </div>
        ${clearanceTip.panel}
        <select id="zone-kind" style="min-height:44px;font-size:1rem">
          ${kindOptions
            .map(
              (o) =>
                html`<option value="${o.value}" ${draft.kind === o.value ? ' selected' : ''}>
                  ${escapeHtml(o.label)}
                </option>`
            )
            .join('')}
        </select>
        <label for="zone-label" style="font-size:0.9rem">Rótulo</label>
        <input
          type="text"
          id="zone-label"
          maxlength="120"
          placeholder="Ex.: Armário da suíte"
          value="${escapeHtml(draft.label)}"
          style="min-height:44px;font-size:1rem"
        />
        <fieldset
          id="zone-ms-host-face"
          style="border:1px solid var(--border,#ccc);border-radius:6px;padding:0.25rem 0.6rem;margin:0.4rem 0 0"
        >
          <legend style="font-size:0.9rem">Paredes-anfitriãs (multi-âncora)</legend>
          ${
            hostFaceOpts.length
              ? hostFaceOpts
                  .map((o) => {
                    const selected =
                      (draft.hostFaceIds || []).includes(o.value) || draft.hostFaceId === o.value;
                    return html`<label
                      class="touch-check-row"
                      style="display:flex;align-items:center;gap:0.5rem;min-height:44px;cursor:pointer"
                      ><input
                        type="checkbox"
                        value="${escapeHtml(o.value)}"
                        style="width:1.2rem;height:1.2rem;flex:none"
                        ${selected ? ' checked' : ''}
                      />
                      <span>${escapeHtml(o.label)}</span></label
                    >`;
                  })
                  .join('')
              : `<p style="color:var(--muted);font-size:0.85rem">${escapeHtml(
                  uiText('Sem paredes Pro ainda.', 'No Pro walls yet.', session.settings?.locale)
                )}</p>`
          }
        </fieldset>
        <fieldset
          id="zone-ms-host-opening"
          style="border:1px solid var(--border,#ccc);border-radius:6px;padding:0.25rem 0.6rem;margin:0.4rem 0 0"
        >
          <legend style="font-size:0.9rem">Vãos-anfitriões (multi-âncora)</legend>
          ${
            hostOpeningOpts.length
              ? hostOpeningOpts
                  .map((o) => {
                    const selected =
                      (draft.hostOpeningIds || []).includes(o.value) ||
                      draft.hostOpeningId === o.value;
                    return html`<label
                      class="touch-check-row"
                      style="display:flex;align-items:center;gap:0.5rem;min-height:44px;cursor:pointer"
                      ><input
                        type="checkbox"
                        value="${escapeHtml(o.value)}"
                        style="width:1.2rem;height:1.2rem;flex:none"
                        ${selected ? ' checked' : ''}
                      />
                      <span>${escapeHtml(o.label)}</span></label
                    >`;
                  })
                  .join('')
              : `<p style="color:var(--muted);font-size:0.85rem">${escapeHtml(
                  uiText('Sem vãos Pro ainda.', 'No Pro openings yet.', session.settings?.locale)
                )}</p>`
          }
        </fieldset>
        <label for="zone-host-panel" style="font-size:0.9rem">Pano de forro</label>
        <select id="zone-host-panel" style="min-height:44px">
          <option value="">(nenhum)</option>
          ${(session.ceilingPanels || [])
            .map(
              (p) =>
                html`<option
                  value="${escapeHtml(p.id)}"
                  ${draft.hostPanelId === p.id ? ' selected' : ''}
                >
                  ${escapeHtml(p.label || p.id)}
                </option>`
            )
            .join('')}
        </select>
        ${multiSelect('width', draft.widthIds, 'Medidas de largura')}
        ${multiSelect('height', draft.heightIds, 'Medidas de altura')}
        ${multiSelect('depth', draft.depthIds, 'Medidas de profundidade')}
        <label for="zone-plumb" style="font-size:0.9rem">Desaprumo (prumo) associado</label>
        <select id="zone-plumb" style="min-height:44px">
          <option value="">(nenhum)</option>
          ${plumbOpts
            .map(
              (o) =>
                html`<option
                  value="${escapeHtml(o.value)}"
                  ${draft.plumbRef === o.value ? ' selected' : ''}
                >
                  ${escapeHtml(o.label)}
                </option>`
            )
            .join('')}
        </select>
        <label for="zone-floor" style="font-size:0.9rem">Par de desnível de piso</label>
        <select id="zone-floor" style="min-height:44px">
          <option value="">(nenhum)</option>
          ${floorOpts
            .map(
              (o) =>
                html`<option
                  value="${escapeHtml(o.value)}"
                  ${draft.floorPairRef === o.value ? ' selected' : ''}
                >
                  ${escapeHtml(o.label)}
                </option>`
            )
            .join('')}
        </select>
        ${multiSelect('obstacle', draft.obstacleIds, 'Obstáculos nesta intervenção (tomadas, vigas…)')}
        <label for="zone-notes" style="font-size:0.9rem">Notas</label>
        <textarea
          id="zone-notes"
          rows="2"
          maxlength="500"
          placeholder="Observações para o instalador"
          style="width:100%;font-size:0.95rem"
        >
${escapeHtml(draft.notes)}</textarea>
        <div style="display:flex;flex-wrap:wrap;gap:0.5rem;margin-top:0.5rem">
          <button type="button" id="zone-save" style="min-height:44px;padding:0.5rem 1rem">
            ${tr(draft.editingId ? 'Salvar alterações' : 'Adicionar intervenção')}
          </button>
          ${draft.editingId ? html`<button type="button" class="secondary" id="zone-cancel" style="min-height:44px;padding:0.5rem 1rem">Cancelar</button>` : ''}
        </div>
      </div>
    </div>
  </details>`;

  panel.innerHTML = html`
    <div id="planning-zones-list">${listHtml}</div>
    ${formHtml}
  `;

  // Listeners
  panel.querySelectorAll('.zone-del').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-id') || '';
      if (id) onDelete(id);
    });
  });
  panel.querySelectorAll('.zone-edit').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-id') || '';
      if (id) onEdit(id);
    });
  });

  const readMulti = (/** @type {string} */ name) => {
    const box = panel.querySelector(html`#zone-ms-${name}`);
    if (!box) return [];
    return [...box.querySelectorAll('input[type="checkbox"]:checked')].map(
      (i) => /** @type {HTMLInputElement} */ (i).value
    );
  };

  const kindEl = /** @type {HTMLSelectElement|null} */ (panel.querySelector('#zone-kind'));
  kindEl?.addEventListener('change', () => {
    onDraftChange({
      ...draft,
      kind: /** @type {import('../domain/planningZones.js').PlanningZoneKind} */ (
        kindEl.value || 'generic'
      ),
      label: /** @type {HTMLInputElement} */ (panel.querySelector('#zone-label'))?.value || '',
      widthIds: readMulti('width'),
      heightIds: readMulti('height'),
      depthIds: readMulti('depth'),
      obstacleIds: readMulti('obstacle'),
      plumbRef:
        /** @type {HTMLSelectElement} */ (panel.querySelector('#zone-plumb'))?.value || null,
      floorPairRef:
        /** @type {HTMLSelectElement} */ (panel.querySelector('#zone-floor'))?.value || null,
      hostFaceIds: readMulti('host-face'),
      hostOpeningIds: readMulti('host-opening'),
      hostFaceId: readMulti('host-face')[0] || null,
      hostOpeningId: readMulti('host-opening')[0] || null,
      hostPanelId:
        /** @type {HTMLSelectElement} */ (panel.querySelector('#zone-host-panel'))?.value || null,
      notes: /** @type {HTMLTextAreaElement} */ (panel.querySelector('#zone-notes'))?.value || '',
    });
  });

  panel.querySelector('#zone-save')?.addEventListener('click', () => {
    const kind =
      /** @type {HTMLSelectElement} */ (panel.querySelector('#zone-kind'))?.value || 'generic';
    const label = /** @type {HTMLInputElement} */ (panel.querySelector('#zone-label'))?.value || '';
    const plumbVal =
      /** @type {HTMLSelectElement} */ (panel.querySelector('#zone-plumb'))?.value || '';
    const floorVal =
      /** @type {HTMLSelectElement} */ (panel.querySelector('#zone-floor'))?.value || '';
    const notes =
      /** @type {HTMLTextAreaElement} */ (panel.querySelector('#zone-notes'))?.value || '';
    const hostFaceIds = readMulti('host-face');
    const hostOpeningIds = readMulti('host-opening');
    const hostPanelVal =
      /** @type {HTMLSelectElement} */ (panel.querySelector('#zone-host-panel'))?.value || '';
    const builderEl = /** @type {HTMLDetailsElement|null} */ (
      panel.querySelector('#planning-zone-builder')
    );
    if (builderEl) builderEl.open = false;
    onSave({
      id: draft.editingId || undefined,
      kind,
      label,
      widthIds: readMulti('width'),
      heightIds: readMulti('height'),
      depthIds: readMulti('depth'),
      obstacleIds: readMulti('obstacle'),
      plumbRef: plumbVal || null,
      floorPairRef: floorVal || null,
      hostFaceIds,
      hostOpeningIds,
      hostFaceId: hostFaceIds[0] || null,
      hostOpeningId: hostOpeningIds[0] || null,
      hostPanelId: hostPanelVal || null,
      notes,
    });
  });

  panel.querySelector('#zone-cancel')?.addEventListener('click', () => onCancelEdit());
}

/**
 * @param {string|undefined} kind
 */
/**
 * @param {import('../domain/session.js').Session} session
 * @returns {{ value: string, label: string }[]}
 */
function listHostFaces(session) {
  const seq = Array.isArray(session?.proSequence) ? session.proSequence : [];
  /** @type {{ value: string, label: string }[]} */
  const out = [];
  for (const it of seq) {
    if (it && it.kind === 'wall' && typeof it.id === 'string') {
      out.push({ value: it.id, label: `Parede ${it.order}` });
    }
  }
  return out;
}

/**
 * @param {import('../domain/session.js').Session} session
 * @returns {{ value: string, label: string }[]}
 */
function listHostOpenings(session) {
  const seq = Array.isArray(session?.proSequence) ? session.proSequence : [];
  const labels = { door: 'Porta', window: 'Janela', niche: 'Nicho', curtain: 'Cortina/persiana' };
  /** @type {{ value: string, label: string }[]} */
  const out = [];
  for (const it of seq) {
    if (it && it.kind === 'opening' && typeof it.id === 'string') {
      const kind = labels[/** @type {keyof typeof labels} */ (it.typeId)] || it.typeId;
      out.push({ value: it.id, label: `${kind} ${it.order}` });
    }
  }
  return out;
}

function kindLabel(kind) {
  const map = {
    cabinet: 'Armário',
    curtain: 'Cortina/persiana',
    ceiling: 'Rebaixo/teto',
    generic: 'Genérica',
  };
  return map[/** @type {keyof typeof map} */ (kind)] || kind || '—';
}

/**
 * @param {import('../domain/session.js').Session} session
 * @param {'plumb'|'floor'} type
 * @returns {{ value: string, label: string }[]}
 */
function buildRefOptions(session, type) {
  const measures = session?.measures || {};
  const focused = isFocusedProject(session);
  const activeProj = session ? activeSurveyProject(session) : null;
  /** @type {{ value: string, label: string }[]} */
  const out = [];
  if (focused && activeProj) {
    if (type === 'plumb') {
      const pid = projectMeasureId(activeProj, 'plumb');
      const dx = measures[pid];
      if (dx?.asBuiltMm != null) {
        out.push({ value: pid, label: `Desvio de prumo (${activeProj.name || 'projeto'})` });
      }
    }
    return out;
  }
  if (type === 'plumb') {
    for (const it of Array.isArray(session?.proSequence) ? session.proSequence : []) {
      if (it?.kind !== 'wall' || !Number.isFinite(it.order)) continue;
      const n = it.order;
      const dx = measures[`pro_wall_${n}_plumb_delta_x`];
      const H = measures[`pro_wall_${n}_plumb_height`];
      if (dx?.asBuiltMm != null || H?.asBuiltMm != null) {
        out.push({ value: `pro_wall_${n}_plumb_delta_x`, label: `Parede ${n} — prumo` });
      }
    }
  }
  for (let n = 1; n <= 4; n++) {
    if (type === 'plumb') {
      const dx = measures[`wall_plumb_${n}_delta_x`];
      const H = measures[`wall_plumb_${n}_height`];
      if (dx?.asBuiltMm != null || H?.asBuiltMm != null) {
        out.push({ value: `wall_plumb_${n}`, label: `Desaprumo ${n}` });
      }
    } else {
      const h1 = measures[`floor_level_${n}_h1`];
      const h2 = measures[`floor_level_${n}_h2`];
      const L = measures[`floor_level_${n}_L`];
      if (h1?.asBuiltMm != null || h2?.asBuiltMm != null || L?.asBuiltMm != null) {
        out.push({ value: `floor_level_${n}`, label: `Par de piso ${n}` });
      }
    }
  }
  return out;
}
