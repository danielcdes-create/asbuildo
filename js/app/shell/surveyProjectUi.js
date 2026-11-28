import { surveyProjectText } from '../../domain/surveyProjectI18n.js';
import {
  activeSurveyProject,
  addSurveyProject,
  archiveSurveyProject,
  completeSurveyProject,
  isRealSurveyProject,
  listSurveyProjects,
  projectLifecycleStatus,
  reopenSurveyProject,
  selectSurveyProject,
  restoreSurveyProject,
  updateSurveyProject,
  PROJECT_KINDS,
  CEILING_KINDS,
  projectSteps,
  sharedMeasurementSignature,
  projectReviewWarnings,
  applyIntervention,
  applyInterventionPreset,
  INTERVENTION_PRESETS,
} from '../../domain/surveyProjects.js';
import {
  effectiveElectricalCount,
  evaluateIntervention,
  normalizeIntervention,
  scopeControlsToIntervention,
} from '../../domain/interventionChecklist.js';
import { stepsForSession } from '../sessionHelpers.js';
import { infoTipPair } from '../../ui/infoTips.js';
import { applySurveyDocument, patchSurveyDocument } from '../../domain/surveyDocument.js';

function interventionPanel(project, tr, esc, measures = null) {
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

/** Inline, labelled controls; no modal stack and no horizontal toolbar. */
function countStepper(id, label, value) {
  const shown = Math.max(0, Math.min(12, Math.floor(Number(value) || 0)));
  const safeLabel = String(label)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return `<div class="count-stepper">
      <span class="count-stepper-label" id="${id}-label">${safeLabel}</span>
      <div class="count-stepper-controls" role="group" aria-labelledby="${id}-label">
        <button type="button" class="count-stepper-btn" data-count-target="${id}" data-count-delta="-1" aria-label="Diminuir">−</button>
        <output id="${id}-value" class="count-stepper-value" for="${id}">${shown}</output>
        <button type="button" class="count-stepper-btn" data-count-target="${id}" data-count-delta="1" aria-label="Aumentar">+</button>
      </div>
      <input id="${id}" class="sr-only" type="text" inputmode="none" tabindex="-1" value="${shown}" />
    </div>`;
}

export function createSurveyProjectUi(api) {
  const { $, getSession, store, escapeHtml: esc } = api;
  const tr = (text) => surveyProjectText(text, getSession().settings?.locale);
  const options = (values, selected) =>
    Object.entries(values)
      .map(
        ([value, label]) =>
          `<option value="${esc(value)}" ${value === selected ? 'selected' : ''}>${esc(tr(label))}</option>`
      )
      .join('');
  function commit(next, focus, redraw = true, persistOpts = undefined) {
    if (api.prepareLeaveMeasure?.().blocked) return false;
    const draft = api.intakeDraft.persistIntakeDraftNow();
    if (draft?.ok === false) return false;
    const previous = store.getState();
    store.setState({
      session: next,
      stepIndex: 0,
      guideListSubview: 'menu',
      proPendingAction: null,
      proActiveCreationQueue: null,
    });
    const result = api.persist(persistOpts);
    if (!result?.ok) {
      store.setState(previous);
      if ($('survey-project-message'))
        $('survey-project-message').textContent = tr(
          'Não foi possível salvar. Exporte um backup antes de sair.'
        );
      return false;
    }
    if (redraw) renderSurveyProjects();
    api.updateAppChrome();
    if (focus && redraw) $(focus)?.focus();
    return true;
  }
  function renderSurveyProjects() {
    const host = $('survey-project-panel');
    if (!host) return;
    const session = getSession(),
      p = activeSurveyProject(session),
      steps = projectSteps(session);
    const projects = listSurveyProjects(session, { includeArchived: true });
    const live = projects.filter((row) => !row.archived);
    const hasProject = isRealSurveyProject(session, p);
    const hasWhole = projects.some((row) => row.id === 'whole');
    const shared = Object.entries(session.measures || {}).filter(
      ([id]) => !id.startsWith('target_')
    );
    const roomSteps = stepsForSession({ ...session, activeProjectId: 'whole' });
    const projectOptions = projects
      .map(
        (row) =>
          `<option value="${esc(row.id)}" ${p.id === row.id ? 'selected' : ''}>${esc(row.id === 'whole' && row.name === PROJECT_KINDS.room ? tr(row.name) : row.name)}${row.archived ? tr(' (arquivado)') : ''}</option>`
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
          'Escolher o objetivo não cria nem troca projetos. Toque em Criar projeto para iniciar este novo registro.'
        )
      )
    );
    const roster = projects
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
        const statusLabel = tr(
          status === 'completed'
            ? 'Concluído'
            : status === 'in_progress'
              ? 'Em andamento'
              : 'Iniciado'
        );
        const statusHtml = `<span class="survey-project-status" data-status="${esc(status)}">${esc(statusLabel)}</span>`;
        const main =
          row.id === p.id
            ? `<div class="survey-project-roster-main" aria-current="true"><p class="survey-project-roster-name">${label}</p>${kind}${statusHtml}</div>`
            : `<button type="button" class="survey-project-roster-main survey-project-open" data-project-id="${esc(row.id)}"><span class="survey-project-roster-name">${label}</span>${kind}${statusHtml}</button>`;
        const archive =
          row.id !== 'whole' && !row.archived && row.id !== p.id
            ? `<button type="button" class="secondary survey-project-archive-one" data-project-id="${esc(row.id)}">${tr('Arquivar')}</button>`
            : '';
        const restore = row.archived
          ? `<button type="button" class="secondary survey-project-restore" data-project-id="${esc(row.id)}">${tr('Restaurar')}</button>`
          : '';
        const lifecycle = row.archived
          ? ''
          : `<button type="button" class="secondary ${status === 'completed' ? 'survey-project-reopen' : 'survey-project-complete'}" data-project-id="${esc(row.id)}">${tr(status === 'completed' ? 'Reabrir' : 'Concluir')}</button>`;
        return `<div class="survey-project-roster-row${row.id === p.id ? ' is-active' : ''}${row.archived ? ' is-archived' : ''}" role="listitem">
          ${main}
          <div class="survey-project-roster-actions">${lifecycle}${archive}${restore}</div>
        </div>`;
      })
      .join('');
    const warningText = projectReviewWarnings(session).map(esc).join(' ');
    host.innerHTML = `<legend class="identity-legend heading-with-info"><span>${tr('Projetos deste local')}</span>${organizeHelp.btn}</legend>
      ${organizeHelp.panel}
      <div class="survey-project-roster" role="list" aria-label="${esc(tr('Projetos deste local'))}">
        ${roster || `<p class="help-rule survey-project-empty">${tr('Nenhum projeto iniciado neste local. Crie o primeiro projeto abaixo.')}</p>`}
      </div>
      <select id="survey-project-select" hidden>${projectOptions || '<option value=""></option>'}</select>
      <div class="survey-project-editor" ${hasProject ? '' : 'hidden'}>
      <p class="survey-project-editor-heading">${tr('Projeto aberto')}: <strong>${esc(projectLabel(p))}</strong></p>
      <div class="label-with-info">
        <label for="survey-project-kind-readonly">${tr('Objetivo')}</label>
        ${objectiveHelp.btn}
      </div>
      ${objectiveHelp.panel}
      <p id="survey-project-kind-readonly" class="help-rule survey-project-kind-fixed">${esc(tr(PROJECT_KINDS[p.kind]))}</p>
      <label for="survey-project-name">${tr('Nome do projeto')}</label>
      <input type="text" id="survey-project-name" maxlength="160" value="${esc(p.name)}" />
      <p class="help-rule" id="survey-project-point-summary">${esc(tr(PROJECT_KINDS[p.kind]))}${steps ? ` · ${steps.length} ${tr('pontos de coleta')}` : ''}</p>
      ${
        steps
          ? `<div class="label-with-info"><span class="field-group-label">${tr('Vãos e obstáculos no trecho')}</span>${openingsHelp.btn}</div>${openingsHelp.panel}<div class="survey-project-grid">
        ${countStepper('survey-project-openings', tr('Portas / janelas no trecho'), p.openingCount)}
        ${countStepper('survey-project-obstacles', tr('Obstáculos no trecho'), p.obstacleCount)}
        ${['wall', 'niche'].includes(p.kind) ? countStepper('survey-project-electrical', tr('Pontos elétricos / dados no trecho'), effectiveElectricalCount(p)) : ''}
      </div>`
          : ''
      }
      ${
        ['curtain', 'blind'].includes(p.kind)
          ? `<div class="label-with-info"><label for="survey-project-ceiling">${tr('Forro e cortineiro')}</label>${ceilingHelp.btn}</div>
        ${ceilingHelp.panel}
        <select id="survey-project-ceiling">${options(CEILING_KINDS, p.ceiling)}</select>
        <label for="survey-project-mounting">${tr('Instalação prevista')}</label>
        <select id="survey-project-mounting">${options({ unknown: tr('A definir'), inside: tr('Dentro do vão'), outside: tr('Fora do vão / parede'), ceiling: tr('No teto / cortineiro') }, p.mounting)}</select>`
          : ''
      }
      ${interventionPanel(p, tr, esc, session.measures)}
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
        <ul>${shared.map(([id, m]) => `<li>${esc(m.customLabel || roomSteps.find((step) => step.id === id)?.title || id)}: ${esc(m.asBuiltMm == null ? tr('Não medido / pendente') : api.fmt(m.asBuiltMm))} · ${esc(m.status || 'pending')}</li>`).join('')}</ul>
        </details><p class="help-rule${warningText ? '' : ' hidden'}" id="survey-project-warnings">${warningText}</p>
        <button type="button" class="secondary" id="survey-project-reviewed">${tr('Conferi as medidas compartilhadas do local')}</button>`
          : ''
      }
      ${p.id !== 'whole' ? `<button type="button" class="secondary" id="survey-project-archive">${tr('Arquivar este projeto')}</button>` : ''}
      </div>
      <details id="survey-project-create" ${live.length ? '' : 'open'}><summary>${tr('+ Novo projeto neste local')}</summary>
        <div class="label-with-info">
          <label for="survey-project-kind">${tr('Objetivo')}</label>
          ${createHelp.btn}
        </div>
        ${createHelp.panel}
        <select id="survey-project-kind">${Object.entries(PROJECT_KINDS)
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
    const patch = (changes, focus, persistOpts = undefined) => {
      if (!commit(updateSurveyProject(getSession(), changes), focus, false, persistOpts)) return;
      const saved = activeSurveyProject(getSession());
      if ($('survey-project-installation'))
        $('survey-project-installation').checked = saved.installationVerified;
      const option = $('survey-project-select').selectedOptions[0];
      if (option) option.textContent = saved.name;
      const rosterName = host.querySelector(
        '.survey-project-roster-row.is-active .survey-project-roster-name'
      );
      if (rosterName) rosterName.textContent = saved.name;
      const headingName = host.querySelector('.survey-project-editor-heading strong');
      if (headingName) headingName.textContent = saved.name;
      const activeRow = host.querySelector('.survey-project-roster-row.is-active');
      const status = projectLifecycleStatus(getSession(), saved);
      const statusNode = activeRow?.querySelector('.survey-project-status');
      if (statusNode) {
        statusNode.setAttribute('data-status', status);
        statusNode.textContent = tr(
          status === 'completed'
            ? 'Concluído'
            : status === 'in_progress'
              ? 'Em andamento'
              : 'Iniciado'
        );
      }
      const lifecycleButton = activeRow?.querySelector(
        '.survey-project-complete, .survey-project-reopen'
      );
      if (lifecycleButton) {
        lifecycleButton.classList.toggle('survey-project-complete', status !== 'completed');
        lifecycleButton.classList.toggle('survey-project-reopen', status === 'completed');
        lifecycleButton.textContent = tr(status === 'completed' ? 'Reabrir' : 'Concluir');
      }
      const warnEl = $('survey-project-warnings');
      if (warnEl) {
        const nextWarn = projectReviewWarnings(getSession()).join(' ');
        warnEl.textContent = nextWarn;
        warnEl.classList.toggle('hidden', !nextWarn);
      }
      const currentSteps = projectSteps(getSession());
      if (currentSteps && $('survey-project-point-summary'))
        $('survey-project-point-summary').textContent =
          `${tr(PROJECT_KINDS[saved.kind])} · ${currentSteps.length} ${tr('pontos de coleta')}`;
    };
    $('survey-project-kind')?.addEventListener('change', () => {
      const name = $('survey-project-new-name');
      const kind = $('survey-project-kind')?.value;
      if (name && kind && !name.value.trim()) name.placeholder = tr(PROJECT_KINDS[kind]);
    });
    const openProject = (id) => {
      let next = getSession();
      const archived = next.surveyProjects.find((row) => row.id === id)?.archived;
      if (archived) next = restoreSurveyProject(next, id);
      if (!commit(selectSurveyProject(next, id), 'survey-project-name')) return;
      api.renderIntake();
    };
    $('survey-project-select').onchange = (event) => {
      openProject(event.target.value);
      $('survey-project-select')?.focus();
    };
    host.querySelectorAll('.survey-project-open').forEach((btn) => {
      btn.addEventListener('click', () => openProject(btn.getAttribute('data-project-id')));
    });
    host.querySelectorAll('.survey-project-complete, .survey-project-reopen').forEach((btn) =>
      btn.addEventListener('click', () => {
        try {
          const session = getSession();
          const id = btn.getAttribute('data-project-id');
          const change =
            projectLifecycleStatus(session, id) === 'completed'
              ? reopenSurveyProject
              : completeSurveyProject;
          if (commit(change(session, id))) api.renderIntake();
        } catch (error) {
          $('survey-project-message').textContent = tr(error.message);
        }
      })
    );
    host.querySelectorAll('.survey-project-restore').forEach((btn) => {
      btn.addEventListener('click', () => {
        try {
          if (!commit(restoreSurveyProject(getSession(), btn.getAttribute('data-project-id'))))
            return;
          api.renderIntake();
        } catch (e) {
          $('survey-project-message').textContent = e.message;
        }
      });
    });
    host.querySelectorAll('.survey-project-archive-one').forEach((btn) => {
      btn.addEventListener('click', () => {
        try {
          if (!commit(archiveSurveyProject(getSession(), btn.getAttribute('data-project-id'))))
            return;
          api.renderIntake();
        } catch (e) {
          $('survey-project-message').textContent = e.message;
        }
      });
    });
    host.querySelectorAll('[data-count-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-count-target') || '';
        const input = /** @type {HTMLInputElement|null} */ ($(targetId));
        if (!input) return;
        const delta = Number(btn.getAttribute('data-count-delta')) || 0;
        const next = Math.max(0, Math.min(12, (Number(input.value) || 0) + delta));
        input.value = String(next);
        const out = $(`${targetId}-value`);
        if (out) out.textContent = String(next);
        input.dispatchEvent(new Event('change', { bubbles: true }));
      });
    });
    /** @type {Map<string, ReturnType<typeof setTimeout>>} */
    const inputTimers = new Map();
    for (const [id, key] of [
      ['name', 'name'],
      ['notes', 'notes'],
      ['ceiling', 'ceiling'],
      ['mounting', 'mounting'],
      ['openings', 'openingCount'],
      ['obstacles', 'obstacleCount'],
      ['electrical', 'electricalCount'],
    ]) {
      const el = $(`survey-project-${id}`);
      if (el) {
        const flushDeferredChrome = () => {
          const pending = inputTimers.get(key);
          if (!pending) return;
          clearTimeout(pending);
          inputTimers.delete(key);
          api.refreshStorageQuotaBanners();
          api.renderLibraryPanel();
          void api.library?.syncOnlineNow?.({ includePhoto: false });
        };
        el.onchange = () => {
          const hadPending = inputTimers.has(key);
          flushDeferredChrome();
          if (!hadPending) {
            if (key === 'electricalCount') {
              commit(updateSurveyProject(getSession(), { electricalCount: el.value }), el.id);
              return;
            }
            patch({ [key]: el.value }, el.id);
          }
        };
        if (['name', 'notes'].includes(key)) {
          el.onblur = () => {
            flushDeferredChrome();
          };
          el.oninput = () => {
            patch({ [key]: el.value }, el.id, { online: false, lightweight: true });
            const prev = inputTimers.get(key);
            if (prev) clearTimeout(prev);
            const timer = setTimeout(() => {
              inputTimers.delete(key);
              api.refreshStorageQuotaBanners();
              api.renderLibraryPanel();
              void api.library?.syncOnlineNow?.({ includePhoto: false });
            }, 250);
            /** @type {any} */ (timer)?.unref?.();
            inputTimers.set(key, timer);
          };
        }
      }
    }
    const datumOriginEl = /** @type {HTMLInputElement|null} */ ($('survey-project-datum-origin'));
    if (datumOriginEl) {
      let datumTimer = null;
      const flushDatum = () => {
        if (!datumTimer) return;
        clearTimeout(datumTimer);
        datumTimer = null;
        api.refreshStorageQuotaBanners();
        api.renderLibraryPanel();
        void api.library?.syncOnlineNow?.({ includePhoto: false });
      };
      datumOriginEl.onchange = () => {
        const hadPending = Boolean(datumTimer);
        flushDatum();
        if (!hadPending) {
          commit(
            patchSurveyDocument(getSession(), { datum: { originNote: datumOriginEl.value } }),
            datumOriginEl.id
          );
        }
      };
      datumOriginEl.onblur = () => {
        flushDatum();
      };
      datumOriginEl.oninput = () => {
        commit(
          patchSurveyDocument(getSession(), { datum: { originNote: datumOriginEl.value } }),
          datumOriginEl.id,
          false,
          { online: false, lightweight: true }
        );
        if (datumTimer) clearTimeout(datumTimer);
        datumTimer = setTimeout(() => {
          datumTimer = null;
          api.refreshStorageQuotaBanners();
          api.renderLibraryPanel();
          void api.library?.syncOnlineNow?.({ includePhoto: false });
        }, 250);
        /** @type {any} */ (datumTimer)?.unref?.();
      };
    }
    $('survey-project-reviewed')?.addEventListener('click', () =>
      patch({ reviewedShared: sharedMeasurementSignature(getSession()) }, 'survey-project-reviewed')
    );
    $('survey-project-installation')?.addEventListener('change', (e) =>
      patch({ installationVerified: e.target.checked }, 'survey-project-installation')
    );
    const saveIntervention = () => {
      if (!$('lev-placement')) return;
      commit(
        applyIntervention(
          getSession(),
          scopeControlsToIntervention({
            placement: $('lev-placement').value,
            sides: $('lev-sides').value,
            top: $('lev-top').value,
            support: $('lev-support').value,
            column: Boolean($('lev-column')?.checked),
            shelves: Boolean($('lev-shelves')?.checked),
            installMethod: $('lev-install').value,
            electrical: $('lev-electrical').value,
            baseboardPresent: $('lev-bb-present').value,
            baseboardAction: $('lev-bb-action').value,
            baseboardInterference: $('lev-bb-inter').value,
          })
        ),
        'lev-placement'
      );
    };
    for (const id of [
      'lev-placement',
      'lev-sides',
      'lev-top',
      'lev-support',
      'lev-column',
      'lev-shelves',
      'lev-install',
      'lev-electrical',
      'lev-bb-present',
      'lev-bb-action',
      'lev-bb-inter',
    ]) {
      $(id)?.addEventListener('change', saveIntervention);
    }
    host.querySelectorAll('[data-lev-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const presetId = btn.getAttribute('data-lev-preset') || '';
        if (!presetId) return;
        commit(applyInterventionPreset(getSession(), presetId), 'lev-placement');
      });
    });
    $('survey-project-add').onclick = () => {
      try {
        const kind = $('survey-project-kind').value;
        const typed = $('survey-project-new-name').value;
        if (
          !commit(
            addSurveyProject(getSession(), {
              name: typed.trim() || PROJECT_KINDS[kind],
              kind,
            })
          )
        )
          return;
        api.renderIntake();
        $('survey-project-select')?.focus();
      } catch (e) {
        $('survey-project-message').textContent = e.message;
      }
    };
    $('survey-project-archive')?.addEventListener('click', () => {
      try {
        if (!commit(archiveSurveyProject(getSession(), activeSurveyProject(getSession()).id)))
          return;
        api.renderIntake();
        $('survey-project-select')?.focus();
      } catch (e) {
        $('survey-project-message').textContent = e.message;
      }
    });
    const kind = $('location-kind');
    if (kind) {
      kind.value = session.locationKind || 'room';
      kind.onchange = () => {
        if (!commit({ ...getSession(), locationKind: kind.value })) return;
        api.renderIntake();
        kind.focus();
      };
    }
    const roomLabel = document.querySelector('label[for="room-name"]');
    if (roomLabel)
      roomLabel.textContent =
        session.locationKind === 'work'
          ? tr('Nome desta coleta (obrigatório)')
          : tr('Nome do cômodo (obrigatório)');
    document.body.classList.toggle('focused-survey-project', Boolean(steps));
  }
  return { renderSurveyProjects };
}
