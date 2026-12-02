// @ts-check
import { contextHelpHtml } from './contextHelp.js';
import { systemHtml, systemText } from '../domain/uiSystemText.js';
/**
 * Revisão: setores, trechos e panos de forro (opt-in). Sem DOM store.
 */
import {
  addCeilingPanel,
  positionCeilingPanel,
  addProWallSegment,
  addSpatialSector,
  assignWallSector,
  normalizeCeilingPanels,
  normalizeSpatialSectors,
  normalizeWallSegments,
  removeCeilingPanel,
  removeProWallSegment,
  removeSpatialSector,
  toggleCeilingPanelDetail,
  toggleProWallSegmentDetail,
} from '../domain/spatialLayout.js';

/**
 * @param {HTMLElement|null} panel
 * @param {object} ctx
 * @param {import('../domain/session.js').Session} ctx.session
 * @param {(s: string) => string} ctx.escapeHtml
 * @param {(session: import('../domain/session.js').Session) => void} ctx.onSession
 */
export function renderSpatialLayoutPanel(panel, ctx) {
  if (!panel) return;
  const { session, escapeHtml, onSession } = ctx;
  const html = systemHtml(session.settings?.locale);
  const tr = (text) => systemText(text, session.settings?.locale);
  const sectors = normalizeSpatialSectors(session.spatialSectors);
  const panels = normalizeCeilingPanels(session.ceilingPanels);
  const walls = (session.proSequence || []).filter((it) => it && it.kind === 'wall');
  const sectorRows = sectors.length
    ? sectors
        .map(
          (s) =>
            html`<li>
              <strong>${escapeHtml(s.label || s.id)}</strong>
              <button
                type="button"
                class="secondary del-sector"
                data-sec="${escapeHtml(s.id)}"
                style="min-height:44px;margin-left:0.35rem"
              >
                Remover
              </button>
            </li>`
        )
        .join('')
    : html`<li style="color:var(--muted)">
        ${
          session.settings?.locale === 'en-US'
            ? 'No extra area added.'
            : 'Sem área extra cadastrada.'
        }
      </li>`;

  const wallRows = walls
    .map((w) => {
      const segs = normalizeWallSegments(w.segments, w.order);
      const segList = segs
        .map((seg) => {
          const hOn = Boolean(seg.heightMeasureId);
          const dOn = Boolean(seg.ceilingDrop);
          return html`<div style="margin:0.25rem 0 0 1rem;font-size:0.85rem">
            Trecho ${seg.order}
            <button
              type="button"
              class="secondary seg-h"
              data-wall="${escapeHtml(w.id)}"
              data-seg="${escapeHtml(seg.id)}"
              data-on="${hOn ? '1' : '0'}"
              style="min-height:44px;margin-left:0.35rem"
            >
              ${tr(hOn ? 'Remover altura' : '+ Altura')}
            </button>
            <button
              type="button"
              class="secondary seg-d"
              data-wall="${escapeHtml(w.id)}"
              data-seg="${escapeHtml(seg.id)}"
              data-on="${dOn ? '1' : '0'}"
              style="min-height:44px"
            >
              ${tr(dOn ? 'Remover rebaixo' : '+ Rebaixo')}
            </button>
            <button
              type="button"
              class="secondary del-seg"
              data-wall="${escapeHtml(w.id)}"
              data-seg="${escapeHtml(seg.id)}"
              style="min-height:44px"
            >
              Remover trecho
            </button>
          </div>`;
        })
        .join('');
      return html`<div class="card" style="padding:0.6rem;margin:0.4rem 0">
        <div style="display:flex;flex-wrap:wrap;gap:0.4rem;align-items:center">
          <strong>Parede ${w.order}</strong>
          <label style="font-size:0.85rem"
            >Área
            <select class="wall-sector" data-wall="${escapeHtml(w.id)}" style="min-height:44px">
              <option value="">(espaço inteiro)</option>
              ${sectors
                .map(
                  (s) =>
                    html`<option
                      value="${escapeHtml(s.id)}"
                      ${w.sectorId === s.id ? ' selected' : ''}
                    >
                      ${escapeHtml(s.label || s.id)}
                    </option>`
                )
                .join('')}
            </select>
          </label>
          <button
            type="button"
            class="secondary add-seg"
            data-wall="${escapeHtml(w.id)}"
            style="min-height:44px"
          >
            + Trecho
          </button>
        </div>
        ${segList}
      </div>`;
    })
    .join('');

  const panelRows = panels.length
    ? panels
        .map((p) => {
          const faces = (p.hostFaceIds || []).join(', ') || tr('sem face');
          return html`<div class="card" style="padding:0.6rem;margin:0.4rem 0">
            <strong>${escapeHtml(p.label || p.id)}</strong>
            <span style="color:var(--muted);font-size:0.85rem"> · faces ${escapeHtml(faces)}</span>
            ${contextHelpHtml(tr('Como posicionar este pano'), html`<p>Defina uma parede de referência e meça X, Z, tamanho e queda no guia.</p>`)}
            <label
              >Parede de referência
              <select class="pan-reference" data-pan="${escapeHtml(p.id)}">
                <option value="">Selecione…</option>
                ${walls.map((w) => html`<option value="` + escapeHtml(w.id) + '"' + (p.placement?.wallId === w.id ? ' selected' : '') + '>' + tr('Parede') + ' ' + w.order + html`</option>`).join('')}
              </select></label
            >
            <div style="margin-top:0.35rem">
              <button
                type="button"
                class="secondary pan-d"
                data-pan="${escapeHtml(p.id)}"
                data-on="${p.dropMeasureId ? '1' : '0'}"
                style="min-height:44px"
              >
                ${tr(p.dropMeasureId ? 'Remover queda' : '+ Queda')}
              </button>
              <button
                type="button"
                class="secondary pan-h"
                data-pan="${escapeHtml(p.id)}"
                data-on="${p.heightMeasureId ? '1' : '0'}"
                style="min-height:44px"
              >
                ${tr(p.heightMeasureId ? 'Remover altura sob o pano' : '+ Altura sob o pano')}
              </button>
              <button
                type="button"
                class="secondary del-pan"
                data-pan="${escapeHtml(p.id)}"
                style="min-height:44px"
              >
                Remover pano
              </button>
            </div>
          </div>`;
        })
        .join('')
    : html`<p style="color:var(--muted);font-size:0.9rem">
        ${
          session.settings?.locale === 'en-US'
            ? 'No ceiling panels added.'
            : 'Sem panos de forro cadastrados.'
        }
      </p>`;

  const faceChecks = walls
    .map(
      (w) =>
        html`<label style="display:flex;align-items:center;gap:0.4rem;min-height:44px"
          ><input type="checkbox" class="pan-face" value="${escapeHtml(w.id)}" /> Parede
          ${w.order}</label
        >`
    )
    .join('');

  const wasOpen = Boolean(
    /** @type {HTMLDetailsElement|null} */ (panel.querySelector?.('.review-builder-details'))?.open
  );
  const hasSpatialItems =
    wasOpen ||
    sectors.length > 0 ||
    panels.length > 0 ||
    walls.some((w) => normalizeWallSegments(w.segments, w.order).length > 0);
  const summaryLabel = tr('Configurar áreas, trechos e panos de forro');

  panel.innerHTML = html`
    <details class="review-builder-details" ${hasSpatialItems ? 'open' : ''}>
      <summary>${escapeHtml(summaryLabel)}</summary>
      <div class="review-builder-body">
        <div class="card" style="padding:0.75rem;margin-bottom:0.75rem">
          <strong>Áreas do cômodo</strong>
          <ul style="margin:0.35rem 0">
            ${sectorRows}
          </ul>
          <div style="display:flex;flex-wrap:wrap;gap:0.4rem;align-items:center">
            <input
              id="spatial-sector-label"
              type="text"
              maxlength="80"
              placeholder="Ex.: Cozinha"
              style="min-height:44px;flex:1"
            />
            <button type="button" id="spatial-add-sector" style="min-height:44px">
              Adicionar área
            </button>
          </div>
        </div>
        <div class="card" style="padding:0.75rem;margin-bottom:0.75rem">
          <strong>Trechos de parede</strong>
          ${wallRows || html`<p style="color:var(--muted)">Insira paredes no Profissional para fatiar um trecho.</p>`}
        </div>
        <div class="card" style="padding:0.75rem">
          <strong>Planta de forro (panos)</strong>
          ${panelRows}
          <div style="margin-top:0.5rem">
            <input
              id="spatial-panel-label"
              type="text"
              maxlength="80"
              placeholder="Ex.: Rebaixo sobre a bancada"
              style="min-height:44px;width:100%"
            />
            <fieldset
              style="border:1px solid var(--border,#ccc);border-radius:6px;margin-top:0.35rem"
            >
              <legend style="font-size:0.85rem">Paredes que o pano toca</legend>
              ${faceChecks || html`<p style="color:var(--muted);padding:0.4rem">Sem paredes ainda.</p>`}
            </fieldset>
            <button type="button" id="spatial-add-panel" style="min-height:44px;margin-top:0.4rem">
              Adicionar pano de forro
            </button>
          </div>
        </div>
      </div>
    </details>
  `;

  panel.querySelectorAll('.del-sector').forEach((btn) => {
    btn.addEventListener('click', () => {
      onSession(removeSpatialSector(session, btn.getAttribute('data-sec') || ''));
    });
  });
  panel.querySelector('#spatial-add-sector')?.addEventListener('click', () => {
    const label =
      /** @type {HTMLInputElement|null} */ (panel.querySelector('#spatial-sector-label'))?.value ||
      '';
    const r = addSpatialSector(session, label);
    onSession(r.session);
  });
  panel.querySelectorAll('.wall-sector').forEach((sel) => {
    sel.addEventListener('change', () => {
      const wallId = sel.getAttribute('data-wall') || '';
      const val = /** @type {HTMLSelectElement} */ (sel).value || null;
      onSession(assignWallSector(session, wallId, val));
    });
  });
  panel.querySelectorAll('.del-seg').forEach((btn) => {
    btn.addEventListener('click', () => {
      onSession(
        removeProWallSegment(
          session,
          btn.getAttribute('data-wall') || '',
          btn.getAttribute('data-seg') || ''
        )
      );
    });
  });
  panel.querySelectorAll('.add-seg').forEach((btn) => {
    btn.addEventListener('click', () => {
      const wallId = btn.getAttribute('data-wall') || '';
      const r = addProWallSegment(session, wallId);
      onSession(r.session);
    });
  });
  panel.querySelectorAll('.seg-h').forEach((btn) => {
    btn.addEventListener('click', () => {
      const on = btn.getAttribute('data-on') === '1';
      onSession(
        toggleProWallSegmentDetail(
          session,
          btn.getAttribute('data-wall') || '',
          btn.getAttribute('data-seg') || '',
          'height',
          !on
        )
      );
    });
  });
  panel.querySelectorAll('.seg-d').forEach((btn) => {
    btn.addEventListener('click', () => {
      const on = btn.getAttribute('data-on') === '1';
      onSession(
        toggleProWallSegmentDetail(
          session,
          btn.getAttribute('data-wall') || '',
          btn.getAttribute('data-seg') || '',
          'ceilingDrop',
          !on
        )
      );
    });
  });
  panel.querySelectorAll('.del-pan').forEach((btn) => {
    btn.addEventListener('click', () => {
      onSession(removeCeilingPanel(session, btn.getAttribute('data-pan') || ''));
    });
  });
  panel.querySelector('#spatial-add-panel')?.addEventListener('click', () => {
    const label =
      /** @type {HTMLInputElement|null} */ (panel.querySelector('#spatial-panel-label'))?.value ||
      '';
    const hostFaceIds = [...panel.querySelectorAll('.pan-face:checked')].map(
      (i) => /** @type {HTMLInputElement} */ (i).value
    );
    const r = addCeilingPanel(session, { label, hostFaceIds });
    onSession(r.session);
  });
  panel.querySelectorAll('.pan-reference').forEach((select) =>
    select.addEventListener('change', () => {
      const wallId = /** @type {HTMLSelectElement} */ (select).value;
      if (wallId)
        onSession(positionCeilingPanel(session, select.getAttribute('data-pan') || '', wallId));
    })
  );
  panel.querySelectorAll('.pan-d').forEach((btn) => {
    btn.addEventListener('click', () => {
      const on = btn.getAttribute('data-on') === '1';
      onSession(toggleCeilingPanelDetail(session, btn.getAttribute('data-pan') || '', 'drop', !on));
    });
  });
  panel.querySelectorAll('.pan-h').forEach((btn) => {
    btn.addEventListener('click', () => {
      const on = btn.getAttribute('data-on') === '1';
      onSession(
        toggleCeilingPanelDetail(session, btn.getAttribute('data-pan') || '', 'height', !on)
      );
    });
  });
}
