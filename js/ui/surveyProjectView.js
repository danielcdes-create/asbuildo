// @ts-check
/**
 * Renderização pura (sem efeitos colaterais de DOM) do painel de projetos de coleta
 * e do resumo contextual em `1 · Escopo`.
 */
import {
  PROJECT_KINDS,
  CEILING_KINDS,
  INTERVENTION_PRESETS,
  projectLifecycleStatus,
  projectReviewWarnings,
} from '../domain/surveyProjects.js';
import {
  effectiveElectricalCount,
  evaluateIntervention,
  normalizeIntervention,
} from '../domain/interventionChecklist.js';
import { applySurveyDocument } from '../domain/surveyDocument.js';
import { infoTipPair } from './infoTips.js';
import { projectGoalIconHtml } from './icons.js';

/**
 * @param {any} project
 * @param {(s: string) => string} tr
 * @param {(s: string) => string} esc
 * @param {Record<string, any>|null} [measures]
 * @returns {string}
 */
export function renderInterventionPanelHtml(project, tr, esc, measures = null) {
  if (project.kind !== 'wall' && project.kind !== 'niche') return '';
  const ctx = normalizeIntervention(project.intervention) || {
    placement: 'unknown',
    installMethod: 'unknown',
    electrical: 'unknown',
    components: [],
    baseboard: { present: 'unknown', action: null, interference: 'unknown' },
  };
  const main =
    ctx.components.find((c) => c.role !== 'shelves' && c.role !== 'column') || ctx.components[0];
  const column = ctx.components.find((c) => c.role === 'column');
  const ready = evaluateIntervention(project, measures);
  const opt = (value, label, selected) =>
    `<option value="${value}" ${selected === value ? 'selected' : ''}>${esc(tr(label))}</option>`;
  const edge = main?.edges?.left || 'unknown';
  const top = main?.edges?.top || 'unknown';
  const shelvesHelp = infoTipPair(
    'lev-shelves-help',
    tr('Sobre nichos do móvel'),
    esc(tr('Isso não cria um vão na parede.'))
  );
  return `<fieldset class="survey-intervention">
      <legend>${tr('Intervenção neste trecho')}</legend>
      <p class="help-rule">${tr('Atalhos rápidos (1 toque) — preenchem as opções abaixo sem alterar leituras já gravadas:')}</p>
      <div class="preset-chip-grid" role="group" aria-label="${esc(tr('Presets de intervenção'))}">
        ${INTERVENTION_PRESETS.map((preset) => `<button type="button" class="secondary preset-chip-btn" data-lev-preset="${esc(preset.id)}">${esc(tr(preset.label))}</button>`).join('')}
      </div>
      <label for="lev-placement">${tr('Onde a intervenção será instalada?')}</label>
      <select id="lev-placement">
        ${opt('unknown', 'Ainda não sei', ctx.placement)}
        ${opt('overlay', 'À frente da parede', ctx.placement)}
        ${opt('cavity', 'Dentro de um vão existente', ctx.placement)}
        ${opt('mixed', 'Combinação', ctx.placement)}
      </select>
      <label for="lev-sides">${tr('Bordas esquerda e direita')}</label>
      <select id="lev-sides">
        ${opt('unknown', 'Ainda não sei', edge)}
        ${opt('free', 'Livres', edge)}
        ${opt('near', 'Próximas de um limite', edge)}
        ${opt('fit', 'Encaixe ajustado', edge)}
      </select>
      <label for="lev-top">${tr('Encontro superior')}</label>
      <select id="lev-top">
        ${opt('unknown', 'Ainda não sei', top)}
        ${opt('free', 'Topo livre', top)}
        ${opt('near', 'Próximo do teto ou limite', top)}
        ${opt('fit', 'Encaixe no teto', top)}
      </select>
      <label for="lev-support">${tr('Como a parte principal é sustentada?')}</label>
      <select id="lev-support">
        ${opt('unknown', 'Ainda não sei', main?.support || 'unknown')}
        ${opt('wall', 'Na parede', main?.support || 'unknown')}
        ${opt('floor', 'No piso', main?.support || 'unknown')}
        ${opt('mixed', 'Parede e piso', main?.support || 'unknown')}
      </select>
      <label class="survey-project-check"><input id="lev-column" type="checkbox" ${column ? 'checked' : ''} />${tr(' Há uma coluna até o encontro superior.')}</label>
      <div class="label-with-info">
        <label class="survey-project-check"><input id="lev-shelves" type="checkbox" ${ctx.components.some((c) => c.role === 'shelves') ? 'checked' : ''} />${tr(' Há nichos do móvel.')}</label>
        ${shelvesHelp.btn}
      </div>
      ${shelvesHelp.panel}
      <label for="lev-install">${tr('Como será instalada?')}</label>
      <select id="lev-install">
        ${opt('unknown', 'Ainda não sei', ctx.installMethod)}
        ${opt('adjustable', 'Estrutura ou trilho com ajuste', ctx.installMethod)}
        ${opt('glue', 'Colagem direta', ctx.installMethod)}
        ${opt('direct_fix', 'Fixação direta', ctx.installMethod)}
        ${opt('apparent_gap', 'Folga aparente', ctx.installMethod)}
        ${opt('site_scribe', 'Arremate ajustado no local', ctx.installMethod)}
        ${opt('precut', 'Contorno pré-cortado', ctx.installMethod)}
      </select>
      <label for="lev-electrical">${tr('Pontos elétricos afetados')}</label>
      <select id="lev-electrical">
        ${opt('unknown', 'Ainda não sei', ctx.electrical)}
        ${opt('no', 'Não há', ctx.electrical)}
        ${opt('yes', 'Há, e preciso registrá-los', ctx.electrical)}
      </select>
      <label for="lev-bb-present">${tr('Rodapé neste trecho')}</label>
      <select id="lev-bb-present">
        ${opt('unknown', 'Ainda não sei', ctx.baseboard.present)}
        ${opt('yes', 'Permanece ou existe', ctx.baseboard.present)}
        ${opt('no', 'Não há', ctx.baseboard.present)}
      </select>
      <label for="lev-bb-action">${tr('Ação prevista para o rodapé')}</label>
      <select id="lev-bb-action">
        ${opt('', 'Ainda não sei', ctx.baseboard.action || '')}
        ${opt('keep', 'Manter', ctx.baseboard.action || '')}
        ${opt('remove', 'Remover depois', ctx.baseboard.action || '')}
        ${opt('alter', 'Alterar', ctx.baseboard.action || '')}
        ${opt('later', 'Definir depois', ctx.baseboard.action || '')}
      </select>
      <label for="lev-bb-inter">${tr('O rodapé interfere no móvel?')}</label>
      <select id="lev-bb-inter">
        ${opt('unknown', 'Ainda não sei', ctx.baseboard.interference)}
        ${opt('yes', 'Interfere', ctx.baseboard.interference)}
        ${opt('no', 'Não interfere', ctx.baseboard.interference)}
      </select>
      ${ready.scopeQuestion ? `<p class="help-rule" id="lev-scope-question">${esc(tr(ready.scopeQuestion))}</p>` : ''}
    </fieldset>`;
}

/**
 * Stepper numérico inline acessível sem barra horizontal.
 * @param {string} id
 * @param {string} label
 * @param {number} value
 * @param {(text: string) => string} [tr]
 * @returns {string}
 */
export function renderCountStepperHtml(id, label, value, tr = (text) => text) {
  const shown = Math.max(0, Math.min(12, Math.floor(Number(value) || 0)));
  const escape = (text) =>
    String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const safeLabel = escape(label);
  return `<div class="count-stepper">
      <span class="count-stepper-label" id="${id}-label">${safeLabel}</span>
      <div class="count-stepper-controls" role="group" aria-labelledby="${id}-label">
        <button type="button" class="count-stepper-btn" data-count-target="${id}" data-count-delta="-1" aria-label="${escape(tr('Diminuir'))}">−</button>
        <output id="${id}-value" class="count-stepper-value" for="${id}">${shown}</output>
        <button type="button" class="count-stepper-btn" data-count-target="${id}" data-count-delta="1" aria-label="${escape(tr('Aumentar'))}">+</button>
      </div>
      <input id="${id}" class="sr-only" type="text" inputmode="none" tabindex="-1" aria-hidden="true" value="${shown}" />
    </div>`;
}

/**
 * @param {string} status
 * @param {boolean} archived
 * @param {(s: string) => string} tr
 * @param {(s: string) => string} esc
 * @returns {string}
 */
export function surveyProjectStatusBadgeHtml(status, archived, tr, esc) {
  if (archived) {
    return `<span class="survey-project-status" data-status="archived"><span aria-hidden="true">▣</span> ${esc(tr('Arquivar'))}</span>`;
  }
  const icon = status === 'completed' ? '✓' : status === 'in_progress' ? '◐' : '○';
  const label = tr(
    status === 'completed' ? 'Concluído' : status === 'in_progress' ? 'Em andamento' : 'Iniciado'
  );
  return `<span class="survey-project-status" data-status="${esc(status)}"><span aria-hidden="true">${icon}</span> ${esc(label)}</span>`;
}

/**
 * @param {{
 *   session: any,
 *   project: any,
 *   hasProject: boolean,
 *   liveCount: number,
 *   showSetup: boolean,
 *   workName: string,
 *   tr: (s: string) => string,
 *   esc: (s: string) => string,
 * }} params
 * @returns {string}
 */
export function renderScopeContextSummaryHtml(params) {
  const { session, project: p, hasProject, liveCount, showSetup, workName, tr, esc } = params;
  const roomTrim = String(session.roomName || '').trim();
  const workLabel = String(workName || session.workName || '').trim() || tr('Avulso (sem obra)');
  const roomKindLabel = session.locationKind === 'work' ? tr('Coleta geral') : tr('Cômodo');
  const roomLabel = roomTrim || tr('Sem nome');
  const projDisplay = p.id === 'whole' && p.name === PROJECT_KINDS.room ? tr(p.name) : p.name;
  const statusHtml = hasProject
    ? surveyProjectStatusBadgeHtml(projectLifecycleStatus(session, p), Boolean(p.archived), tr, esc)
    : `<span class="survey-project-status" data-status="empty">${esc(tr('Nenhum projeto selecionado'))}</span>`;
  const movedHtml =
    hasProject && p.movedFrom?.sourceRoomName
      ? `<span class="scope-context-provenance">⇄ ${esc(tr('Movido de'))} ${esc(p.movedFrom.sourceRoomName)}</span>`
      : '';

  return `
      <div class="scope-context-summary-main">
        <div class="scope-context-kv">
          <span class="scope-context-item"><span class="scope-context-k">${esc(tr('Obra'))}:</span> <strong>${esc(workLabel)}</strong></span>
          <span class="scope-context-sep" aria-hidden="true">›</span>
          <span class="scope-context-item"><span class="scope-context-k">${esc(roomKindLabel)}:</span> <strong>${esc(roomLabel)}</strong></span>
          <span class="scope-context-sep" aria-hidden="true">›</span>
          <span class="scope-context-item"><span class="scope-context-k">${esc(tr('Projeto'))}:</span> <strong>${hasProject ? esc(projDisplay) : esc(tr('Nenhum projeto selecionado'))}</strong></span>
        </div>
        <div class="scope-context-badges">
          ${hasProject ? `<span class="entity-open-pill"><span aria-hidden="true">●</span> ${esc(tr('Aberto'))}</span>` : ''}
          ${statusHtml}
          ${movedHtml}
        </div>
      </div>
      <div class="scope-context-summary-actions">
        <button type="button" class="secondary btn-compact" id="btn-scope-manage-projects">${esc(tr('Projetos do cômodo'))} (${liveCount})</button>
        <button type="button" class="secondary btn-compact" id="btn-scope-edit-context" aria-expanded="${showSetup ? 'true' : 'false'}">${esc(showSetup ? tr('Ocultar local') : tr('Editar local'))}</button>
      </div>`;
}

/**
 * @param {{
 *   session: any,
 *   project: any,
 *   steps: any[]|null,
 *   projects: any[],
 *   hasProject: boolean,
 *   hasWhole: boolean,
 *   shared: Array<[string, any]>,
 *   roomSteps: any[],
 *   pointMetricsText: string,
 *   fmt: (mm: number) => string,
 *   tr: (s: string) => string,
 *   esc: (s: string) => string,
 * }} params
 * @returns {string}
 */
export function renderSurveyProjectPanelHtml(params) {
  const {
    session,
    project: p,
    steps,
    projects,
    hasProject,
    hasWhole,
    shared,
    roomSteps,
    pointMetricsText,
    fmt,
    tr,
    esc,
  } = params;

  const options = (values, selected) =>
    Object.entries(values)
      .map(
        ([value, label]) =>
          `<option value="${esc(value)}" ${value === selected ? 'selected' : ''}>${esc(tr(label))}</option>`
      )
      .join('');

  const projectOptions = projects
    .map(
      (row) =>
        `<option value="${esc(row.id)}" ${hasProject && p.id === row.id ? 'selected' : ''}>${esc(row.id === 'whole' && row.name === PROJECT_KINDS.room ? tr(row.name) : row.name)}${row.archived ? tr(' (arquivado)') : ''}</option>`
    )
    .join('');
  const projectLabel = (row) =>
    row.id === 'whole' && row.name === PROJECT_KINDS.room ? tr(row.name) : row.name;

  const organizeHelp = infoTipPair(
    'survey-project-organize-help',
    tr('Como organizar os projetos?'),
    esc(
      tr(
        'Obra é o imóvel; cômodo é o local; projeto é o objetivo. As fotos gerais e as medidas do local são compartilhadas. Cada projeto específico tem suas próprias leituras.'
      )
    )
  );
  const objectiveHelp = infoTipPair(
    'survey-project-objective-help',
    tr('Sobre o objetivo'),
    esc(
      tr(
        'O objetivo é definido ao criar o projeto. Abrir um projeto retoma o mesmo registro e suas medidas.'
      ) +
        ' ' +
        (steps
          ? tr('pontos de coleta. Não exige medir o perímetro inteiro.')
          : tr(' · Usa o roteiro e o modo escolhidos abaixo.').replace(/^\s*·\s*/, ''))
    )
  );
  const openingsHelp = infoTipPair(
    'survey-project-openings-help',
    tr('Sobre vãos e obstáculos'),
    esc(
      tr(
        'Ex.: painel de TV, ar-condicionado, puxadores, móveis ou instalações. Use 0 quando não houver. Diminuir a quantidade oculta os pontos, preservando as leituras.'
      )
    )
  );
  const ceilingHelp = infoTipPair(
    'survey-project-ceiling-help',
    tr('Sobre forro e instalação'),
    esc(
      tr(
        'Meça piso → teto existente e, quando houver, piso → face inferior do forro. Identifique a superfície de fixação, reforço confirmado ou desconhecido, lado do comando/motor, energia e acesso. Gesso sozinho não confirma suporte. Dimensões futuras ficam nas notas como PREVISTO.'
      )
    )
  );
  const sharedHelp = infoTipPair(
    'survey-project-shared-help',
    tr('Sobre medidas compartilhadas'),
    esc(
      tr(
        'Para corrigir estas medidas, selecione “Levantamento completo”. Os outros projetos verão a alteração e pedirão nova conferência. As medidas deste projeto ficam em “2 · Medir”.'
      )
    )
  );
  const createHelp = infoTipPair(
    'survey-project-create-help',
    tr('Sobre criar projeto'),
    esc(
      tr(
        'Escolha o objetivo e toque em Criar projeto (ou em Começar medição no primeiro levantamento do cômodo) para iniciar o roteiro específico.'
      )
    )
  );

  if (hasProject) {
    const warningText = projectReviewWarnings(session).map(esc).join(' ');
    const activeStatus = projectLifecycleStatus(session, p);
    const movedNoteHtml = p.movedFrom?.sourceRoomName
      ? `<p class="help-rule survey-project-provenance" id="survey-project-provenance">Origem registrada: projeto movido do cômodo <strong>${esc(p.movedFrom.sourceRoomName)}</strong>. Verifique se as medidas correspondem geometricamente a este ambiente.</p>`
      : '';

    return `<legend class="identity-legend heading-with-info"><span>${tr('Configuração técnica do projeto')}</span>${organizeHelp.btn}</legend>
      ${organizeHelp.panel}
      <select id="survey-project-select" hidden>${projectOptions || '<option value=""></option>'}</select>
      <div class="survey-project-editor">
        <div class="survey-project-editor-bar">
          <div class="survey-project-editor-title-group">
            <p class="survey-project-editor-heading">${tr('Projeto aberto')}: <strong>${esc(projectLabel(p))}</strong></p>
            ${surveyProjectStatusBadgeHtml(activeStatus, Boolean(p.archived), tr, esc)}
          </div>
          <div class="survey-project-editor-actions">
            <button type="button" class="secondary ${activeStatus === 'completed' ? 'survey-project-reopen' : 'survey-project-complete'}" data-project-id="${esc(p.id)}">${tr(activeStatus === 'completed' ? 'Reabrir' : 'Concluir')}</button>
            ${p.id !== 'whole' ? `<button type="button" class="secondary" id="survey-project-archive">${tr('Arquivar este projeto')}</button>` : ''}
          </div>
        </div>
        ${movedNoteHtml}
        <div class="label-with-info">
          <label for="survey-project-kind-readonly">${tr('Objetivo')}</label>
          ${objectiveHelp.btn}
        </div>
        ${objectiveHelp.panel}
        <p id="survey-project-kind-readonly" class="help-rule survey-project-kind-fixed">${esc(tr(PROJECT_KINDS[p.kind]))}</p>
        <label for="survey-project-name">${tr('Nome do projeto')}</label>
        <input type="text" id="survey-project-name" maxlength="160" value="${esc(p.name)}" />
        <p class="help-rule" id="survey-project-point-summary">${esc(pointMetricsText)}</p>
        ${
          steps
            ? `<div class="label-with-info"><span class="field-group-label">${tr('Vãos e obstáculos no trecho')}</span>${openingsHelp.btn}</div>${openingsHelp.panel}<div class="survey-project-grid">
          ${renderCountStepperHtml('survey-project-openings', tr('Portas / janelas no trecho'), p.openingCount, tr)}
          ${renderCountStepperHtml('survey-project-obstacles', tr('Obstáculos no trecho'), p.obstacleCount, tr)}
          ${['wall', 'niche'].includes(p.kind) ? renderCountStepperHtml('survey-project-electrical', tr('Pontos elétricos / dados no trecho'), effectiveElectricalCount(p), tr) : ''}
        </div>`
            : ''
        }
        ${
          steps
            ? `<div class="label-with-info"><label for="survey-project-ceiling">${tr('Forro e cortineiro')}</label>${ceilingHelp.btn}</div>
          ${ceilingHelp.panel}
          <select id="survey-project-ceiling">${options(CEILING_KINDS, p.ceiling)}</select>${
            ['curtain', 'blind'].includes(p.kind)
              ? `
          <label for="survey-project-mounting">${tr('Instalação prevista')}</label>
          <select id="survey-project-mounting">${options({ unknown: tr('A definir'), inside: tr('Dentro do vão'), outside: tr('Fora do vão / parede'), ceiling: tr('No teto / cortineiro') }, p.mounting)}</select>`
              : ''
          }`
            : ''
        }
        ${renderInterventionPanelHtml(p, tr, esc, session.measures)}
        <label for="survey-project-datum-origin">${tr('Origem física / datum de referência')}</label>
        <input type="text" id="survey-project-datum-origin" maxlength="120" value="${esc(applySurveyDocument(session).datum.originNote || '')}" placeholder="${tr('Ex.: canto inferior esquerdo sobre piso acabado')}" />
        <label for="survey-project-notes">${tr('Limites, referências e decisões do projeto')}</label>
        <textarea id="survey-project-notes" rows="3" maxlength="4000" placeholder="${tr('Ex.: trecho entre pilar e porta; origem no piso acabado / limite esquerdo. Identifique obstáculos, manutenção e dimensões PREVISTAS.')}">${esc(p.notes)}</textarea>
        ${['curtain', 'blind'].includes(p.kind) ? `<label class="survey-project-check"><input id="survey-project-installation" type="checkbox" ${p.installationVerified ? 'checked' : ''} />${tr(' Conferi e registrei fixação, interferências, comando/energia e manutenção.')}</label>` : ''}
        ${
          steps
            ? `<details><summary>${tr('Medidas compartilhadas do local (')}${shared.length})</summary>
          <div class="label-with-info" style="margin-top:0.35rem"><span>${tr('Medidas compartilhadas do local (')}${shared.length})</span>${sharedHelp.btn}</div>
          ${sharedHelp.panel}
          <ul>${shared.map(([id, m]) => `<li>${esc(m.customLabel || roomSteps.find((step) => step.id === id)?.title || id)}: ${esc(m.asBuiltMm == null ? tr('Não medido / pendente') : fmt(m.asBuiltMm))} · ${esc(m.status || 'pending')}</li>`).join('')}</ul>
          </details><p class="help-rule${warningText ? '' : ' hidden'}" id="survey-project-warnings">${warningText}</p>
          <button type="button" class="secondary" id="survey-project-reviewed">${tr('Conferi as medidas compartilhadas do local')}</button>`
            : `<p class="help-rule survey-project-whole-note">${esc(tr('O levantamento completo guarda a geometria geral deste cômodo. Para gerenciá-lo ou excluí-lo, abra Projetos do cômodo.'))}</p>`
        }
      </div>
      <p id="survey-project-message" role="status" aria-live="polite"></p>`;
  }

  const emptyStateRoster = projects
    .map((row) => {
      const label = `${esc(projectLabel(row))}${row.archived ? esc(tr(' (arquivado)')) : ''}`;
      const kindLabel = tr(PROJECT_KINDS[row.kind]);
      const showKind =
        kindLabel.trim().toLocaleLowerCase('pt-BR') !==
        projectLabel(row).trim().toLocaleLowerCase('pt-BR');
      const kind = showKind
        ? `<span class="survey-project-roster-kind">${esc(kindLabel)}</span>`
        : '';
      const status = projectLifecycleStatus(session, row);
      const statusHtml = surveyProjectStatusBadgeHtml(status, Boolean(row.archived), tr, esc);
      const restore = row.archived
        ? `<button type="button" class="secondary survey-project-restore" data-project-id="${esc(row.id)}">${tr('Restaurar')}</button>`
        : `<button type="button" class="survey-project-open" data-project-id="${esc(row.id)}">${tr('Abrir')}</button>`;
      return `<div class="survey-project-roster-row${row.archived ? ' is-archived' : ''}" role="listitem">
              <div class="survey-project-roster-info">
                <p class="survey-project-roster-name">${label}</p>
                <div class="survey-project-roster-sub">${kind}${statusHtml}</div>
              </div>
              <div class="survey-project-roster-actions">${restore}</div>
            </div>`;
    })
    .join('');

  return `<legend class="identity-legend heading-with-info"><span>${tr('Projetos deste cômodo')}</span>${organizeHelp.btn}</legend>
      ${organizeHelp.panel}
      <p class="help-rule survey-project-empty">${esc(
        projects.length
          ? tr(
              'Nenhum projeto aberto neste cômodo. Selecione um projeto existente para continuar ou crie um novo abaixo.'
            )
          : tr(
              'Nenhum projeto de coleta iniciado neste cômodo. Defina o objetivo abaixo para criar o primeiro projeto.'
            )
      )}</p>
      ${
        projects.length
          ? `<div class="survey-project-roster" role="list" aria-label="${esc(tr('Projetos deste cômodo'))}">${emptyStateRoster}</div>`
          : ''
      }
      <select id="survey-project-select" hidden>${projectOptions || '<option value=""></option>'}</select>
      <details id="survey-project-create" open><summary>${tr('+ Novo projeto neste cômodo')}</summary>
        <div class="label-with-info">
          <label for="survey-project-kind">${tr('Objetivo')}</label>
          ${createHelp.btn}
        </div>
        ${createHelp.panel}
        <div class="breeze-goal-grid" role="group" aria-label="${esc(tr('Objetivo'))}">
          ${Object.entries(PROJECT_KINDS)
            .map(([kind, label]) => {
              const isDefault = kind === (hasWhole ? 'wall' : 'room');
              const isDisabled = kind === 'room' && hasWhole;
              return `<button type="button" class="breeze-goal-card${isDefault ? ' is-selected' : ''}" data-goal-kind="${esc(kind)}" aria-pressed="${isDefault ? 'true' : 'false'}"${isDisabled ? ' disabled' : ''}>
                <span class="breeze-goal-icon">${projectGoalIconHtml(kind)}</span>
                <span class="breeze-goal-copy">
                  <span class="breeze-goal-title">${esc(tr(label))}</span>
                  ${isDisabled ? `<small class="breeze-goal-sub">${esc(tr('já criado'))}</small>` : ''}
                </span>
              </button>`;
            })
            .join('')}
        </div>
        <select id="survey-project-kind" class="sr-only" tabindex="-1" aria-hidden="true">${Object.entries(
          PROJECT_KINDS
        )
          .map(
            ([kind, label]) =>
              `<option value="${esc(kind)}" ${kind === (hasWhole ? 'wall' : 'room') ? 'selected' : ''} ${kind === 'room' && hasWhole ? 'disabled' : ''}>${esc(tr(label))}${kind === 'room' && hasWhole ? ` — ${tr('já criado')}` : ''}</option>`
          )
          .join('')}</select>
        <label for="survey-project-new-name">${tr('Nome do novo projeto')}</label>
        <input type="text" id="survey-project-new-name" maxlength="160" placeholder="${tr('Ex.: Guarda-roupa da suíte')}" />
        <button type="button" id="survey-project-add">${tr('Criar projeto')}</button>
      </details>
      <p id="survey-project-message" role="status" aria-live="polite"></p>`;
}
