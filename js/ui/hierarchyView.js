// @ts-check
/**
 * Templates HTML e especificações de diálogos puros para a navegação hierárquica
 * Obra -> Cômodo -> Projeto de coleta.
 */
import { PROJECT_KINDS } from '../domain/surveyProjects.js';
import { PROFILES } from '../domain/profiles.js';
import { t } from '../domain/i18n.js';
import { systemHtml, systemText, uiText } from '../domain/uiSystemText.js';

/** Ícones SVG inline (sem dependência de emoji; tema escuro; offline). */
export const HIERARCHY_ICON = {
  project:
    '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 20V6.5A1.5 1.5 0 0 1 5.5 5H10l2 2h6.5A1.5 1.5 0 0 1 20 8.5V20a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1Zm2-1.5h12v-9H11.2l-2-2H6.5v11Z"/></svg>',
  loose:
    '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 4h7l4 4v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm7 1.5V9h3.5L14 5.5ZM8.5 12h7v1.5h-7V12Zm0 3.5h7V17h-7v-1.5Z"/></svg>',
  room: '<svg class="ui-icon ui-icon--sm" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 20V9.5L12 4l8 5.5V20h-6.5v-6h-3v6H4Zm2-1.5h2.5V13H15v5.5H18v-8.2l-6-4.1-6 4.1v8.2Z"/></svg>',
  plus: '<svg class="ui-icon ui-icon--sm" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6V5Z"/></svg>',
  photo:
    '<svg class="ui-icon ui-icon--sm" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 5h4l1.2-1.5A1 1 0 0 1 10 3h4a1 1 0 0 1 .8.5L16 5h4a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm8 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm0-1.5a3 3 0 1 1 0-6 3 3 0 0 1 0 6Z"/></svg>',
  chevron:
    '<svg class="ui-icon ui-icon--xs" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9.5 6.5 15 12l-5.5 5.5-1.4-1.4L12.2 12 8.1 7.9z"/></svg>',
};

/**
 * @param {string} status
 * @param {boolean} archived
 * @param {string|undefined} loc
 * @param {(s: string) => string} escapeHtml
 * @returns {string}
 */
export function renderLibrarySurveyStatusHtml(status, archived, loc, escapeHtml) {
  const html = systemHtml(loc);
  if (archived) {
    return html`<span class="library-survey-status" data-status="archived"
      ><span aria-hidden="true">▣</span> ${escapeHtml(uiText('Arquivado', 'Archived', loc))}</span
    >`;
  }
  const icon = status === 'completed' ? '✓' : status === 'in_progress' ? '◐' : '○';
  const label =
    status === 'completed'
      ? uiText('Concluído', 'Completed', loc)
      : status === 'in_progress'
        ? uiText('Em andamento', 'In progress', loc)
        : uiText('Iniciado', 'Started', loc);
  return html`<span class="library-survey-status" data-status="${escapeHtml(status)}"
    ><span aria-hidden="true">${icon}</span> ${escapeHtml(label)}</span
  >`;
}

/**
 * Menu contextual "⋯" de um cômodo.
 * @param {import('../domain/sessionLibrary.js').LibraryEntry} entry
 * @param {string} menuId
 * @param {string} menuButtonId
 * @param {string|undefined} loc
 * @param {(s: string) => string} escapeHtml
 * @returns {string}
 */
export function renderRoomContextMenuHtml(entry, menuId, menuButtonId, loc, escapeHtml) {
  const html = systemHtml(loc);
  const entryLabel = entry.title;
  return html`<div class="library-card-menu">
    <button
      type="button"
      id="${escapeHtml(menuButtonId)}"
      class="secondary library-card-menu-btn"
      data-id="${escapeHtml(entry.id)}"
      aria-haspopup="menu"
      aria-controls="${escapeHtml(menuId)}"
      aria-expanded="false"
      aria-label="${escapeHtml(t('library.btn.moreActionsAria', loc, { title: entryLabel }))}"
    >
      ⋯
    </button>
    <div
      id="${escapeHtml(menuId)}"
      class="library-card-menu-list hidden"
      role="menu"
      aria-labelledby="${escapeHtml(menuButtonId)}"
      hidden
    >
      <button
        type="button"
        role="menuitem"
        tabindex="-1"
        class="library-open-room"
        data-id="${escapeHtml(entry.id)}"
        data-work-id="${escapeHtml(entry.projectId || '')}"
      >
        ${escapeHtml(uiText('Abrir projetos do cômodo', 'Open room projects', loc))}
      </button>
      <button
        type="button"
        role="menuitem"
        tabindex="-1"
        class="library-add-survey"
        data-session-id="${escapeHtml(entry.id)}"
      >
        + ${escapeHtml(uiText('Novo projeto de coleta…', 'New survey project…', loc))}
      </button>
      <button
        type="button"
        role="menuitem"
        tabindex="-1"
        class="library-rename"
        data-id="${escapeHtml(entry.id)}"
      >
        ✎ ${escapeHtml(uiText('Editar nome e tipologia…', 'Edit name and typology…', loc))}
      </button>
      <button
        type="button"
        role="menuitem"
        tabindex="-1"
        class="library-move-project"
        data-id="${escapeHtml(entry.id)}"
      >
        ⇄ ${escapeHtml(t('library.btn.moveProject', loc))}
      </button>
      <button
        type="button"
        role="menuitem"
        tabindex="-1"
        class="library-export-room"
        data-id="${escapeHtml(entry.id)}"
      >
        ⇩ ${escapeHtml(uiText('Exportar cômodo', 'Export room', loc))}
      </button>
      <button
        type="button"
        role="menuitem"
        tabindex="-1"
        class="library-archive-room"
        data-id="${escapeHtml(entry.id)}"
        data-archived="${entry.archived ? '1' : '0'}"
      >
        ${
          entry.archived
            ? '↺ ' + escapeHtml(uiText('Restaurar cômodo', 'Restore room', loc))
            : '▣ ' + escapeHtml(uiText('Arquivar cômodo', 'Archive room', loc))
        }
      </button>
      <div class="context-menu-sep" role="separator"></div>
      <button
        type="button"
        role="menuitem"
        tabindex="-1"
        class="danger library-del"
        data-id="${escapeHtml(entry.id)}"
      >
        ✕ ${escapeHtml(uiText('Excluir cômodo…', 'Delete room…', loc))}
      </button>
    </div>
  </div>`;
}

/**
 * Cartão de Obra na Tela de Obras (nível 1).
 * @param {any} g
 * @param {import('../domain/sessionLibrary.js').LibraryEntry|null} activeEntry
 * @param {Map<string, any>} workCatalogMap
 * @param {string|undefined} loc
 * @param {(s: string) => string} escapeHtml
 * @returns {string}
 */
export function renderWorkCardHtml(g, activeEntry, workCatalogMap, loc, escapeHtml) {
  const html = systemHtml(loc);
  const tr = (text) => systemText(text, loc);
  const isNamed = Boolean(g.projectId);
  const noProjectLabel = tr('Avulsos (sem obra)');
  const name = g.projectName || noProjectLabel;
  const wid = g.projectId || '';
  const workObj = wid ? workCatalogMap.get(wid) : null;
  const isArchived = Boolean(workObj?.archived);
  const isActiveWork = Boolean(
    activeEntry && (isNamed ? activeEntry.projectId === wid : !activeEntry.projectId)
  );
  const roomCount = g.entries.length;
  const countLabel = uiText(
    `${roomCount} ${roomCount === 1 ? 'cômodo' : 'cômodos'}`,
    `${roomCount} ${roomCount === 1 ? 'room' : 'rooms'}`,
    loc
  );
  const icon = isNamed ? HIERARCHY_ICON.project : HIERARCHY_ICON.loose;
  const menuId = html`work-actions-${encodeURIComponent(wid || 'loose')}`;
  const menuButtonId = html`${menuId}-trigger`;

  return html`<div
    class="library-project-group${isNamed ? '' : ' library-project-group--loose'}${isActiveWork ? ' active' : ''}${isArchived ? ' is-archived' : ''}"
    data-project-id="${escapeHtml(wid)}"
  >
    <div class="library-card-row">
      <button
        type="button"
        class="library-card-nav library-open-work"
        data-work-id="${escapeHtml(wid)}"
        aria-label="${escapeHtml(uiText(`Abrir cômodos de ${name}`, `Open rooms of ${name}`, loc))}"
      >
        <span class="library-project-icon" aria-hidden="true">${icon}</span>
        <span class="library-card-text">
          <span class="library-entity-label"
            >${escapeHtml(isNamed ? tr('Obra') : uiText('Sem obra', 'No property', loc))}</span
          >
          <strong class="library-project-name">${escapeHtml(name)}</strong>
          <span class="library-project-meta">${escapeHtml(countLabel)}</span>
        </span>
        <span class="library-card-chevron" aria-hidden="true">${HIERARCHY_ICON.chevron}</span>
      </button>
      <div class="library-card-actions">
        ${isActiveWork ? html`<span class="entity-open-pill"><span aria-hidden="true">●</span> ${escapeHtml(uiText('Em uso', 'In use', loc))}</span>` : ''}
        ${isArchived ? html`<span class="library-survey-status" data-status="archived"><span aria-hidden="true">▣</span> ${escapeHtml(uiText('Arquivada', 'Archived', loc))}</span>` : ''}
        <div class="library-card-menu">
          <button
            type="button"
            id="${escapeHtml(menuButtonId)}"
            class="secondary library-card-menu-btn"
            aria-haspopup="menu"
            aria-controls="${escapeHtml(menuId)}"
            aria-expanded="false"
            aria-label="${escapeHtml(t('library.btn.moreActionsAria', loc, { title: name }))}"
          >
            ⋯
          </button>
          <div
            id="${escapeHtml(menuId)}"
            class="library-card-menu-list hidden"
            role="menu"
            aria-labelledby="${escapeHtml(menuButtonId)}"
            hidden
          >
            <button
              type="button"
              role="menuitem"
              tabindex="-1"
              class="library-open-work"
              data-work-id="${escapeHtml(wid)}"
            >
              ${escapeHtml(uiText('Abrir cômodos', 'Open rooms', loc))}
            </button>
            ${
              isNamed
                ? html`<button
                      type="button"
                      role="menuitem"
                      tabindex="-1"
                      class="library-add-room-to-project"
                      data-project-id="${escapeHtml(wid)}"
                      data-project-name="${escapeHtml(name)}"
                    >
                      +
                      ${escapeHtml(uiText('Novo cômodo nesta obra', 'New room in this property', loc))}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      tabindex="-1"
                      class="library-rename-project"
                      data-project-id="${escapeHtml(wid)}"
                      data-project-name="${escapeHtml(name)}"
                    >
                      ✎ ${escapeHtml(t('library.btn.renameProject', loc))}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      tabindex="-1"
                      class="library-export-project"
                      data-project-id="${escapeHtml(wid)}"
                      data-project-name="${escapeHtml(name)}"
                    >
                      ⇩ ${escapeHtml(uiText('Exportar obra', 'Export property', loc))}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      tabindex="-1"
                      class="library-archive-work"
                      data-project-id="${escapeHtml(wid)}"
                      data-project-name="${escapeHtml(name)}"
                      data-archived="${isArchived ? '1' : '0'}"
                    >
                      ${
                        isArchived
                          ? '↺ ' + escapeHtml(uiText('Restaurar obra', 'Restore property', loc))
                          : '▣ ' + escapeHtml(uiText('Arquivar obra', 'Archive property', loc))
                      }
                    </button>
                    <div class="context-menu-sep" role="separator"></div>
                    <button
                      type="button"
                      role="menuitem"
                      tabindex="-1"
                      class="danger library-delete-project"
                      data-project-id="${escapeHtml(wid)}"
                      data-project-name="${escapeHtml(name)}"
                    >
                      ✕ ${escapeHtml(uiText('Excluir obra…', 'Delete property…', loc))}
                    </button>`
                : html`<button
                    type="button"
                    role="menuitem"
                    tabindex="-1"
                    class="library-add-room-loose"
                  >
                    + ${escapeHtml(uiText('Novo cômodo avulso', 'New standalone room', loc))}
                  </button>`
            }
          </div>
        </div>
      </div>
    </div>
  </div>`;
}

/**
 * Cartão de Projeto de Coleta na Tela de Projetos do Cômodo (nível 3).
 * @param {import('../domain/sessionLibrary.js').LibraryEntry} entry
 * @param {any} row
 * @param {boolean} isOpenHere
 * @param {string|undefined} loc
 * @param {(s: string) => string} escapeHtml
 * @returns {string}
 */
export function renderSurveyProjectCardHtml(entry, row, isOpenHere, loc, escapeHtml) {
  const html = systemHtml(loc);
  const tr = (text) => systemText(text, loc);
  const kinds = /** @type {Record<string, string>} */ (PROJECT_KINDS);
  const kindLabel = tr(kinds[row.kind] || '');
  const displayName =
    row.id === 'whole' && row.name === PROJECT_KINDS.room ? tr(row.name) : row.name;
  const showKind =
    kindLabel &&
    displayName.toLocaleLowerCase('pt-BR').trim() !== kindLabel.toLocaleLowerCase('pt-BR').trim();
  const status = row.status || 'started';
  const menuId = html`proj-actions-${encodeURIComponent(entry.id)}-${encodeURIComponent(row.id)}`;
  const menuButtonId = html`${menuId}-trigger`;

  const primaryActionLabel = row.archived
    ? uiText('Restaurar e abrir', 'Restore and open', loc)
    : status === 'completed'
      ? uiText('Consultar', 'Inspect', loc)
      : status === 'in_progress'
        ? uiText('Continuar coleta', 'Continue survey', loc)
        : uiText('Abrir projeto', 'Open project', loc);

  const subtitleBits = [];
  if (showKind) subtitleBits.push(kindLabel);
  if (row.id === 'whole') {
    subtitleBits.push(
      uiText('Geometria geral compartilhada do cômodo', 'Shared room geometry', loc)
    );
  }
  const movedHtml = row.movedFrom?.sourceRoomName
    ? html`<span class="library-survey-provenance"
        >⇄
        ${escapeHtml(uiText(`Movido de ${row.movedFrom.sourceRoomName}`, `Moved from ${row.movedFrom.sourceRoomName}`, loc))}</span
      >`
    : '';

  return html`<li
    class="library-survey-project${isOpenHere ? ' is-open' : ''}${row.archived ? ' is-archived' : ''}"
    data-project-id="${escapeHtml(row.id)}"
  >
    <div class="library-survey-project-main">
      <div class="library-survey-project-header">
        <h3 class="library-survey-title">${escapeHtml(displayName)}</h3>
        <div class="library-survey-badges">
          ${isOpenHere ? html`<span class="entity-open-pill"><span aria-hidden="true">●</span> ${escapeHtml(uiText('Aberto', 'Open', loc))}</span>` : ''}
          ${renderLibrarySurveyStatusHtml(status, Boolean(row.archived), loc, escapeHtml)}
        </div>
      </div>
      ${
        subtitleBits.length
          ? html`<p class="library-survey-description">${escapeHtml(subtitleBits.join(' · '))}</p>`
          : ''
      }
      ${movedHtml}
    </div>
    <div class="library-survey-actions">
      <button
        type="button"
        class="${isOpenHere || (!row.archived && status === 'in_progress') ? '' : 'secondary '}library-open-survey"
        data-session-id="${escapeHtml(entry.id)}"
        data-project-id="${escapeHtml(row.id)}"
        aria-label="${escapeHtml(`${primaryActionLabel}: ${displayName}`)}"
      >
        ${escapeHtml(primaryActionLabel)}
      </button>
      <div class="library-card-menu">
        <button
          type="button"
          id="${escapeHtml(menuButtonId)}"
          class="secondary library-card-menu-btn"
          aria-haspopup="menu"
          aria-controls="${escapeHtml(menuId)}"
          aria-expanded="false"
          aria-label="${escapeHtml(t('library.btn.moreActionsAria', loc, { title: displayName }))}"
        >
          ⋯
        </button>
        <div
          id="${escapeHtml(menuId)}"
          class="library-card-menu-list hidden"
          role="menu"
          aria-labelledby="${escapeHtml(menuButtonId)}"
          hidden
        >
          <button
            type="button"
            role="menuitem"
            tabindex="-1"
            class="library-edit-survey-scope"
            data-session-id="${escapeHtml(entry.id)}"
            data-project-id="${escapeHtml(row.id)}"
          >
            ⚙ ${escapeHtml(uiText('Editar escopo', 'Edit scope', loc))}
          </button>
          ${
            !row.archived
              ? html`<button
                  type="button"
                  role="menuitem"
                  tabindex="-1"
                  class="${status === 'completed' ? 'library-reopen-survey' : 'library-complete-survey'}"
                  data-session-id="${escapeHtml(entry.id)}"
                  data-project-id="${escapeHtml(row.id)}"
                >
                  ${
                    status === 'completed'
                      ? '↺ ' + escapeHtml(uiText('Reabrir projeto', 'Reopen project', loc))
                      : '✓ ' + escapeHtml(uiText('Concluir projeto', 'Complete project', loc))
                  }
                </button>`
              : ''
          }
          <button
            type="button"
            role="menuitem"
            tabindex="-1"
            class="library-rename-survey"
            data-session-id="${escapeHtml(entry.id)}"
            data-project-id="${escapeHtml(row.id)}"
            data-project-name="${escapeHtml(displayName)}"
          >
            ✎ ${escapeHtml(uiText('Renomear projeto…', 'Rename project…', loc))}
          </button>
          ${
            row.id !== 'whole'
              ? html`<button
                    type="button"
                    role="menuitem"
                    tabindex="-1"
                    class="library-duplicate-survey"
                    data-session-id="${escapeHtml(entry.id)}"
                    data-project-id="${escapeHtml(row.id)}"
                    data-project-name="${escapeHtml(displayName)}"
                  >
                    ⧉ ${escapeHtml(uiText('Duplicar projeto…', 'Duplicate project…', loc))}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    tabindex="-1"
                    class="library-move-survey"
                    data-session-id="${escapeHtml(entry.id)}"
                    data-project-id="${escapeHtml(row.id)}"
                    data-project-name="${escapeHtml(displayName)}"
                  >
                    ⇄
                    ${escapeHtml(uiText('Mover para outro cômodo…', 'Move to another room…', loc))}
                  </button>`
              : ''
          }
          <button
            type="button"
            role="menuitem"
            tabindex="-1"
            class="library-export-survey"
            data-session-id="${escapeHtml(entry.id)}"
            data-project-id="${escapeHtml(row.id)}"
          >
            ⇩ ${escapeHtml(uiText('Exportar projeto', 'Export project', loc))}
          </button>
          ${
            row.archived
              ? html`<button
                  type="button"
                  role="menuitem"
                  tabindex="-1"
                  class="library-restore-survey"
                  data-session-id="${escapeHtml(entry.id)}"
                  data-project-id="${escapeHtml(row.id)}"
                >
                  ↺ ${escapeHtml(uiText('Restaurar projeto', 'Restore project', loc))}
                </button>`
              : row.id !== 'whole'
                ? html`<button
                    type="button"
                    role="menuitem"
                    tabindex="-1"
                    class="library-archive-survey"
                    data-session-id="${escapeHtml(entry.id)}"
                    data-project-id="${escapeHtml(row.id)}"
                    data-project-name="${escapeHtml(displayName)}"
                  >
                    ▣ ${escapeHtml(uiText('Arquivar projeto', 'Archive project', loc))}
                  </button>`
                : html`<button
                    type="button"
                    role="menuitem"
                    tabindex="-1"
                    class="library-whole-archive-info"
                  >
                    ℹ
                    ${escapeHtml(uiText('Sobre arquivar levantamento completo', 'About archiving full survey', loc))}
                  </button>`
          }
          <div class="context-menu-sep" role="separator"></div>
          <button
            type="button"
            role="menuitem"
            tabindex="-1"
            class="danger library-delete-survey"
            data-session-id="${escapeHtml(entry.id)}"
            data-project-id="${escapeHtml(row.id)}"
            data-project-name="${escapeHtml(displayName)}"
          >
            ✕ ${escapeHtml(uiText('Excluir projeto…', 'Delete project…', loc))}
          </button>
        </div>
      </div>
    </div>
  </li>`;
}

/**
 * Estados vazios padronizados da hierarquia na Home.
 * @param {'welcome'|'no_works_match'|'empty_work'|'no_rooms_match'|'empty_room'} kind
 * @param {string|undefined} loc
 * @param {(s: string) => string} escapeHtml
 * @returns {string}
 */
export function renderHierarchyEmptyStateHtml(kind, loc, escapeHtml) {
  const html = systemHtml(loc);
  if (kind === 'welcome') {
    return html`<div class="library-empty-state">
      <div class="library-empty-art" aria-hidden="true">
        <img src="assets/ui/empty-home.svg" alt="" width="280" height="160" decoding="async" />
      </div>
      <p class="library-empty-title">
        ${escapeHtml(uiText('Comece pela obra', 'Start with the property', loc))}
      </p>
      <ol
        class="library-empty-steps"
        aria-label="${escapeHtml(uiText('Passos para começar', 'Getting started steps', loc))}"
      >
        <li>
          <span class="library-empty-step-n">1</span> ${escapeHtml(
            uiText('Crie a obra', 'Create the property', loc)
          )}
        </li>
        <li>
          <span class="library-empty-step-n">2</span> ${escapeHtml(
            uiText('Adicione o primeiro cômodo', 'Add the first room', loc)
          )}
        </li>
        <li>
          <span class="library-empty-step-n">3</span> ${escapeHtml(
            uiText('Abra a coleta e meça', 'Open the survey and measure', loc)
          )}
        </li>
      </ol>
    </div>`;
  }
  if (kind === 'no_works_match') {
    return html`<div class="library-empty-state">
      <p class="library-empty-title">
        ${escapeHtml(uiText('Nenhuma obra encontrada para o filtro atual.', 'No properties match the current filter.', loc))}
      </p>
    </div>`;
  }
  if (kind === 'no_rooms_match' || kind === 'empty_work') {
    return html`<div class="library-empty-state">
      <p class="library-empty-title">
        ${escapeHtml(
          kind === 'no_rooms_match'
            ? uiText('Nenhum cômodo corresponde à busca.', 'No room matches your search.', loc)
            : uiText(
                'Nenhum cômodo cadastrado nesta obra.',
                'No rooms registered in this property yet.',
                loc
              )
        )}
      </p>
      <p class="help-rule">
        ${escapeHtml(
          uiText(
            'Use “Novo cômodo” acima para criar o primeiro ambiente desta obra.',
            'Use “New room” above to create the first room in this property.',
            loc
          )
        )}
      </p>
    </div>`;
  }
  return html`<div class="library-empty-state">
    <p class="library-empty-title">
      ${escapeHtml(
        uiText(
          'Nenhum projeto de coleta neste cômodo.',
          'No survey projects in this room yet.',
          loc
        )
      )}
    </p>
    <p class="help-rule">
      ${escapeHtml(
        uiText(
          'Use “Novo projeto” acima para iniciar um levantamento completo, parede, nicho, pia, cortina ou persiana.',
          'Use “New project” above to start a full survey, wall, niche, sink, curtain or blind project.',
          loc
        )
      )}
    </p>
  </div>`;
}

/**
 * Especificação de modal para mover cômodo entre obras.
 * @param {import('../domain/sessionLibrary.js').LibraryEntry} entry
 * @param {Array<{ id: string, name: string, count: number }>} works
 * @param {string|undefined} loc
 * @returns {Parameters<typeof import('./appModal.js').formDialog>[0]}
 */
export function buildMoveRoomDialogSpec(entry, works, loc) {
  const tr = (text) => systemText(text, loc);
  const options = [
    { value: '', label: tr('Avulso (sem obra)') },
    ...works.map((w) => ({
      value: w.id,
      label: `${w.name} (${w.count} ${w.count === 1 ? uiText('cômodo', 'room', loc) : uiText('cômodos', 'rooms', loc)})`,
    })),
    { value: '__new__', label: uiText('+ Criar nova obra…', '+ Create new property…', loc) },
  ];
  return {
    title: uiText('Mover cômodo para outra obra', 'Move room to another property', loc),
    description: uiText(
      `Cômodo “${entry.title}”. Todos os projetos de coleta, medições e evidências acompanharão a movimentação.`,
      `Room “${entry.title}”. All survey projects, measurements and evidence will move together.`,
      loc
    ),
    fields: [
      {
        name: 'targetWorkId',
        label: uiText('Obra de destino', 'Destination property', loc),
        type: 'select',
        value: entry.projectId || '',
        options,
      },
      {
        name: 'newWorkName',
        label: uiText('Nome da nova obra', 'New property name', loc),
        type: 'text',
        placeholder: uiText('Ex.: 2304, Casa Silva', 'E.g. 2304, Silva House', loc),
        maxLength: 80,
        required: true,
        showWhen: { field: 'targetWorkId', equals: '__new__' },
      },
    ],
    confirmLabel: uiText('Mover cômodo', 'Move room', loc),
    locale: loc,
  };
}

/**
 * Especificação de modal para editar nome, tipologia e abrangência de cômodo.
 * @param {{ curTitle: string, curProfileId: string, curLocationKind: string, customList: any[], loc: string|undefined }} params
 * @returns {Parameters<typeof import('./appModal.js').formDialog>[0]}
 */
export function buildEditRoomDialogSpec({
  curTitle,
  curProfileId,
  curLocationKind,
  customList,
  loc,
}) {
  const profileOptions = [
    ...Object.keys(PROFILES).map((pid) => ({
      value: pid,
      label: t(`profiles.profile.${pid}.label`, loc) || PROFILES[pid].label,
    })),
    ...customList.map((cp) => ({ value: cp.id, label: cp.label || cp.id })),
  ];
  return {
    title: uiText('Editar cômodo', 'Edit room', loc),
    fields: [
      {
        name: 'title',
        label: uiText('Nome do cômodo', 'Room name', loc),
        type: 'text',
        value: curTitle,
        maxLength: 80,
        required: true,
      },
      {
        name: 'profileId',
        label: uiText('Tipologia / classificação', 'Room typology', loc),
        type: 'select',
        value: curProfileId,
        options: profileOptions,
      },
      {
        name: 'locationKind',
        label: uiText('Abrangência', 'Extent', loc),
        type: 'select',
        value: curLocationKind,
        options: [
          { value: 'room', label: uiText('Cômodo / ambiente', 'Room / space', loc) },
          {
            value: 'work',
            label: uiText('Coleta geral do imóvel', 'Whole-property general survey', loc),
          },
        ],
      },
    ],
    confirmLabel: uiText('Salvar alterações', 'Save changes', loc),
    locale: loc,
  };
}

/**
 * Especificação de modal para criar novo projeto de coleta dentro de um cômodo.
 * @param {string} roomName
 * @param {boolean} hasWhole
 * @param {string|undefined} loc
 * @returns {Parameters<typeof import('./appModal.js').formDialog>[0]}
 */
export function buildCreateSurveyProjectDialogSpec(roomName, hasWhole, loc) {
  const tr = (text) => systemText(text, loc);
  const kinds = /** @type {Record<string, string>} */ (PROJECT_KINDS);
  const kindOptions = Object.entries(kinds).map(([k, label]) => ({
    value: k,
    label:
      tr(label) +
      (k === 'room' && hasWhole ? ` — ${uiText('já criado', 'already created', loc)}` : ''),
    disabled: k === 'room' && hasWhole,
  }));
  return {
    title: uiText('Novo projeto de coleta', 'New survey project', loc),
    description: uiText(
      `Cômodo: ${roomName || 'Sem nome'}. Cada projeto possui escopo, medições e estado próprios.`,
      `Room: ${roomName || 'Unnamed'}. Each project has its own scope, measurements and status.`,
      loc
    ),
    fields: [
      {
        name: 'kind',
        label: uiText('Objetivo do projeto', 'Project purpose', loc),
        type: 'select',
        value: hasWhole ? 'wall' : 'room',
        options: kindOptions,
      },
      {
        name: 'name',
        label: uiText('Nome do projeto', 'Project name', loc),
        type: 'text',
        placeholder: uiText(
          'Ex.: Painel TV Suíte, Guarda-roupa planejado',
          'E.g. Master TV Panel, Built-in Wardrobe',
          loc
        ),
        maxLength: 160,
      },
      {
        name: 'openNow',
        label: uiText(
          'Abrir projeto imediatamente em Escopo',
          'Open project immediately in Scope',
          loc
        ),
        type: 'checkbox',
        value: true,
      },
    ],
    confirmLabel: uiText('Criar projeto', 'Create project', loc),
    locale: loc,
  };
}

/**
 * Especificação de modal para duplicar projeto de coleta.
 * @param {string} currentName
 * @param {number} mCount
 * @param {string|undefined} loc
 * @returns {Parameters<typeof import('./appModal.js').formDialog>[0]}
 */
export function buildDuplicateSurveyProjectDialogSpec(currentName, mCount, loc) {
  return {
    title: uiText('Duplicar projeto de coleta', 'Duplicate survey project', loc),
    description: uiText(
      `Criar novo projeto independente a partir de “${currentName}”.`,
      `Create a new independent project from “${currentName}”.`,
      loc
    ),
    fields: [
      {
        name: 'name',
        label: uiText('Nome do novo projeto', 'New project name', loc),
        type: 'text',
        value: `${currentName} (${uiText('cópia', 'copy', loc)})`,
        maxLength: 160,
        required: true,
      },
      {
        name: 'copyMode',
        label: uiText('O que duplicar', 'What to duplicate', loc),
        type: 'select',
        value: 'config_only',
        options: [
          {
            value: 'config_only',
            label: uiText(
              'Apenas configurações e escopo (sem medições)',
              'Configuration and scope only (without measurements)',
              loc
            ),
          },
          {
            value: 'with_measures',
            label: uiText(
              `Configurações e cópia das medições (${mCount} registrada(s))`,
              `Configuration and copy of measurements (${mCount} recorded)`,
              loc
            ),
          },
        ],
      },
    ],
    confirmLabel: uiText('Duplicar projeto', 'Duplicate project', loc),
    locale: loc,
  };
}

/**
 * Especificação de modal para mover projeto de coleta entre cômodos.
 * @param {string} currentName
 * @param {Array<import('../domain/sessionLibrary.js').LibraryEntry>} otherRooms
 * @param {number} mCount
 * @param {string|undefined} loc
 * @returns {Parameters<typeof import('./appModal.js').formDialog>[0]}
 */
export function buildMoveSurveyProjectDialogSpec(currentName, otherRooms, mCount, loc) {
  const tr = (text) => systemText(text, loc);
  /** @type {import('./appModal.js').FormDialogField[]} */
  const fields = [
    {
      name: 'targetSessionId',
      label: uiText('Cômodo de destino', 'Destination room', loc),
      type: 'select',
      value: otherRooms[0].id,
      options: otherRooms.map((r) => ({
        value: r.id,
        label: `${r.projectName ? `${r.projectName} › ` : `${tr('Avulso')} › `}${r.title}`,
      })),
    },
  ];
  if (mCount > 0) {
    fields.push({
      name: 'confirmMeasures',
      label: uiText(
        `Confirmo mover as ${mCount} medição(ões) coletada(s) ciente da diferença geométrica entre cômodos`,
        `I confirm moving ${mCount} collected measurement(s) aware of geometric differences between rooms`,
        loc
      ),
      type: 'checkbox',
      value: false,
      required: true,
    });
  }
  return {
    title: uiText('Mover projeto para outro cômodo', 'Move project to another room', loc),
    description: uiText(`Projeto: “${currentName}”.`, `Project: “${currentName}”.`, loc),
    warning: uiText(
      'Atenção: medidas coletadas no cômodo original podem não representar geometricamente o novo ambiente. A origem será preservada para rastreabilidade.',
      'Warning: measurements collected in the original room may not geometrically represent the new room. Provenance will be preserved.',
      loc
    ),
    fields,
    confirmLabel: uiText('Mover projeto', 'Move project', loc),
    locale: loc,
  };
}

/**
 * @param {string} title
 * @param {{ projectCount: number, measureCount: number }} impact
 * @param {string|undefined} loc
 */
export function buildDeleteRoomConfirmSpec(title, impact, loc) {
  const msg =
    impact.projectCount > 0 || impact.measureCount > 0
      ? uiText(
          `Excluir o cômodo “${title}”?\n\nEste cômodo contém ${impact.projectCount} projeto(s) de coleta e ${impact.measureCount} medição(ões) registrada(s). A exclusão afetará também as evidências associadas.`,
          `Delete room “${title}”?\n\nThis room contains ${impact.projectCount} survey project(s) and ${impact.measureCount} recorded measurement(s). Associated evidence will also be removed.`,
          loc
        )
      : t('library.confirm.delete', loc, { title });
  return {
    message: msg,
    options: {
      title: uiText('Excluir cômodo', 'Delete room', loc),
      confirmLabel: uiText('Excluir cômodo', 'Delete room', loc),
      danger: true,
      locale: loc,
    },
  };
}

/**
 * @param {string} projectName
 * @param {{ roomCount: number, projectCount: number }} impact
 * @param {string|undefined} loc
 */
export function buildDeleteWorkConfirmSpec(projectName, impact, loc) {
  const msg =
    impact.roomCount > 0
      ? uiText(
          `Excluir a obra “${projectName}”?\n\nEsta obra contém ${impact.roomCount} cômodo(s) e ${impact.projectCount} projeto(s) de coleta. A exclusão afetará também as medições e evidências associadas.`,
          `Delete property “${projectName}”?\n\nThis property contains ${impact.roomCount} room(s) and ${impact.projectCount} survey project(s). Associated measurements and evidence will also be removed.`,
          loc
        )
      : uiText(
          `Excluir a obra vazia “${projectName}”?\n\nNenhum cômodo está vinculado a esta obra.`,
          `Delete empty property “${projectName}”?\n\nNo rooms belong to this property.`,
          loc
        );
  return {
    message: msg,
    options: {
      title: uiText('Excluir obra', 'Delete property', loc),
      confirmLabel: uiText('Excluir obra', 'Delete property', loc),
      danger: true,
      locale: loc,
    },
  };
}

/**
 * @param {string} projectId
 * @param {string} projectName
 * @param {number} mCount
 * @param {string|undefined} loc
 */
export function buildDeleteSurveyProjectConfirmSpec(projectId, projectName, mCount, loc) {
  const wholeWarn =
    projectId === 'whole'
      ? uiText(
          '\n\nAtenção: este é o Levantamento completo do cômodo. Suas medidas gerais serão removidas, mas os projetos específicos (paredes, nichos, etc.) permanecerão.',
          '\n\nWarning: this is the room Full Survey. Its general measurements will be cleared, while focused projects remain intact.',
          loc
        )
      : '';
  const msg =
    mCount > 0
      ? uiText(
          `Excluir o projeto “${projectName}”?\n\nEste projeto contém ${mCount} medição(ões) registrada(s). Os demais projetos deste cômodo permanecerão intactos.${wholeWarn}`,
          `Delete project “${projectName}”?\n\nThis project contains ${mCount} recorded measurement(s). Other projects in this room will remain intact.${wholeWarn}`,
          loc
        )
      : uiText(
          `Excluir o projeto “${projectName}”?\n\nOs demais projetos deste cômodo permanecerão intactos.${wholeWarn}`,
          `Delete project “${projectName}”?\n\nOther projects in this room will remain intact.${wholeWarn}`,
          loc
        );
  return {
    message: msg,
    options: {
      title: uiText('Excluir projeto de coleta', 'Delete survey project', loc),
      confirmLabel: uiText('Excluir projeto', 'Delete project', loc),
      danger: true,
      locale: loc,
    },
  };
}

/**
 * Calcula textos e HTML de cabeçalho/breadcrumb da Home conforme o nível hierárquico.
 * @param {{
 *   level: 'works'|'rooms'|'projects',
 *   wid: string,
 *   workName: string,
 *   roomTitle: string,
 *   roomLocationLabel: string,
 *   loc: string|undefined,
 *   escapeHtml: (s: string) => string,
 * }} params
 */
export function computeHomeChromeDescriptor(params) {
  const { level, wid, workName, roomTitle, roomLocationLabel, loc, escapeHtml } = params;
  const tr = (text) => systemText(text, loc);
  if (level === 'works') {
    return {
      heading: uiText('Obras', 'Properties', loc),
      kicker: '',
      backLabel: uiText('← Voltar', '← Back', loc),
      breadcrumbHtml: '',
      showNewWork: true,
      showNewRoom: true,
      newRoomSecondary: true,
      showNewSurvey: false,
    };
  }
  if (level === 'rooms') {
    return {
      heading: workName,
      kicker: wid ? tr('Obra') : uiText('Sem obra', 'No property', loc),
      backLabel: uiText('← Obras', '← Properties', loc),
      breadcrumbHtml: `<button type="button" class="breadcrumb-link" data-nav-level="works">${escapeHtml(uiText('Obras', 'Properties', loc))}</button><span class="breadcrumb-sep" aria-hidden="true">›</span><span class="breadcrumb-current" aria-current="page">${escapeHtml(workName)}</span>`,
      showNewWork: false,
      showNewRoom: true,
      newRoomSecondary: false,
      showNewSurvey: false,
    };
  }
  return {
    heading: roomTitle,
    kicker: `${workName} › ${roomLocationLabel}`,
    backLabel: uiText('← Cômodos', '← Rooms', loc),
    breadcrumbHtml: `<button type="button" class="breadcrumb-link" data-nav-level="works">${escapeHtml(uiText('Obras', 'Properties', loc))}</button><span class="breadcrumb-sep" aria-hidden="true">›</span><button type="button" class="breadcrumb-link" data-nav-level="rooms" data-work-id="${escapeHtml(wid)}">${escapeHtml(workName)}</button><span class="breadcrumb-sep" aria-hidden="true">›</span><span class="breadcrumb-current" aria-current="page">${escapeHtml(roomTitle)}</span>`,
    showNewWork: false,
    showNewRoom: false,
    newRoomSecondary: false,
    showNewSurvey: true,
  };
}

/**
 * Monta envelope textual e nome de arquivo seguro para exportação de Obra, Cômodo ou Projeto.
 * @param {'work'|'room'|'survey'} kind
 * @param {{ title: string, workName?: string, roomName?: string, count?: number, body: string, loc: string|undefined }} params
 */
export function formatHierarchyReportEnvelope(kind, params) {
  const { title, workName, roomName, count = 0, body, loc } = params;
  const tr = (text) => systemText(text, loc);
  const safeSlug = (raw, fallback) =>
    String(raw || fallback)
      .replace(/[^\w\-]+/g, '_')
      .slice(0, 40) || fallback;
  const stamp = new Date().toISOString();
  if (kind === 'work') {
    const header = [
      uiText(`Asbuildo — obra: ${title}`, `Asbuildo — property: ${title}`, loc),
      uiText(`${count} cômodo(s)`, `${count} room(s)`, loc),
      stamp,
      '',
    ].join('\n');
    return {
      content: `${header}\n${body}\n`,
      fileName: `asbuildo-obra-${safeSlug(title, 'obra')}.txt`,
    };
  }
  if (kind === 'room') {
    const header = [
      uiText(`Asbuildo — cômodo: ${title}`, `Asbuildo — room: ${title}`, loc),
      workName
        ? uiText(`Obra: ${workName}`, `Property: ${workName}`, loc)
        : tr('Avulso (sem obra)'),
      stamp,
      '',
    ].join('\n');
    return {
      content: `${header}\n${body}\n`,
      fileName: `asbuildo-comodo-${safeSlug(title, 'comodo')}.txt`,
    };
  }
  const header = [
    uiText(`Asbuildo — projeto de coleta: ${title}`, `Asbuildo — survey project: ${title}`, loc),
    uiText(
      `Obra: ${workName || tr('Avulso')} · Cômodo: ${roomName || ''}`,
      `Property: ${workName || tr('Avulso')} · Room: ${roomName || ''}`,
      loc
    ),
    stamp,
    '',
  ].join('\n');
  return {
    content: `${header}\n${body}\n`,
    fileName: `asbuildo-levantamento-${safeSlug(title, 'projeto')}.txt`,
  };
}
