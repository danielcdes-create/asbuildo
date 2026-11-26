import { contextHelpHtml } from './contextHelp.js';
/**
 * View do Modo Livre (D-P6-lite): lista de todas as medidas ativas,
 * agrupada por seção, sem ordem imposta. Tocar numa linha usa o mesmo
 * mecanismo que a Revisão já usa para "corrigir esta medida"
 * (openGuideAtStepId) — abre o formulário de sempre, nada muda no domínio.
 */

import {
  buildFullMeasureChecklist,
  OPTIONAL_UNTIL_OPTIN_KINDS,
  hasOptedIntoSurveyKind,
} from '../domain/session.js';
import { QTY_UI, parseCountableStep } from '../domain/profiles.js';
import { infoTipPair } from './infoTips.js';
import { collectionCountsAsDone, collectionPresentation } from '../domain/interventionChecklist.js';

/** Tipos que o perfil liga por default mas muitas vezes NÃO existem no cômodo.
 *  Em Modo Profissional viram pergunta "Tem X?" em vez de checklist obrigatório. */
export const PRO_PRESENCE_COUNT_KEYS = new Set(
  [...OPTIONAL_UNTIL_OPTIN_KINDS].filter((k) => k !== 'custom' && k !== 'switch' && k !== 'panel')
);

/** Pergunta de presença — viga ≠ forro/gesso (achado de campo 2026-09-07). */
const PRESENCE_QUESTION = {
  pillar: 'Tem pilar/coluna estrutural neste cômodo?',
  beam: 'Tem viga estrutural (concreto/aço — não forro de gesso)?',
  stair: 'Tem vão sob escada para armário neste cômodo?',
  shaft: 'Tem prumada/tubulação aparente neste cômodo?',
  fridge: 'Tem nicho de geladeira neste cômodo?',
  stove: 'Tem vão de fogão/cooktop neste cômodo?',
  washer: 'Tem máquina de lavar/secar neste cômodo?',
  hood: 'Tem coifa/depurador neste cômodo?',
  railing: 'Tem guarda-corpo neste cômodo?',
  shower_box: 'Tem box de vidro neste cômodo?',
  ac_unit: 'Tem split/evaporadora neste cômodo?',
  appliance_column: 'Tem torre quente neste cômodo?',
  table: 'Tem mesa (jantar / centro / lateral) neste cômodo?',
  rug: 'Tem tapete neste cômodo?',
  floor_pair: 'Tem desnível de piso para medir neste cômodo?',
  outlet: 'Tem tomadas, interruptores ou quadro neste cômodo?',
  switch: 'Tem interruptor para registrar a altura neste cômodo?',
  panel: 'Tem quadro elétrico neste cômodo?',
};

/**
 * @param {import('../domain/session.js').Session|null|undefined} session
 * @returns {boolean}
 */
export function sessionHasProWall(session) {
  const seq = session?.proSequence;
  return Array.isArray(seq) && seq.some((it) => it && it.kind === 'wall');
}

/**
 * @param {string} kind
 * @returns {string}
 */
export function presenceQuestionFor(kind) {
  if (PRESENCE_QUESTION[kind]) return PRESENCE_QUESTION[kind];
  const label = QTY_UI[kind]?.label || kind;
  return `Tem ${String(label).toLowerCase()} neste cômodo?`;
}

/**
 * "Sim, medir" numa viga abre a queda (o que a pessoa viu no teto), não a
 * largura de seção — que reusava o desenho de pilar e parecia outro objeto.
 * @param {string} kind
 * @param {ReturnType<typeof buildFullMeasureChecklist>['sections']} sections
 * @param {string} fallbackId
 * @returns {string}
 */
export function preferredPresenceStepId(kind, sections, fallbackId) {
  if (kind === 'beam') {
    for (const sec of sections) {
      for (const it of sec.items) {
        if (/^beam_\d+_drop$/.test(it.id) && it.kind !== 'ok' && it.kind !== 'absent') {
          return it.id;
        }
      }
    }
  }
  return fallbackId;
}

// Achado #8 da auditoria de fluidez: buildFullMeasureChecklist só cobre
// kind==='measure' (correto — ela é sobre status de medida), então as
// etapas de segurança/preparação (origem, sentido anti-horário, Int/Ext,
// NPA) nunca apareciam na Lista livre. Como sessão nova já abre em Lista
// livre, dava pra levantar o ambiente inteiro sem nunca ver essa
// explicação. Fixado com um card fixo no topo, reaproveitando a mesma
// linha/clique das medidas — sem tocar em buildFullMeasureChecklist, que
// continua sendo só sobre medidas.
const PREP_SECTIONS = new Set(['Segurança', 'Preparação']);

/**
 * @typedef {object} FreeGuideListCtx
 * @property {(id: string) => HTMLElement|null} $
 * @property {import('../domain/session.js').Session} session
 * @property {() => import('../domain/guide.js').GuideStep[]} steps
 * @property {() => import('../domain/guide.js').GuideStep[]} measureSteps
 * @property {(mm: number|null|undefined) => string} fmt
 * @property {(s: string) => string} escapeHtml
 * @property {(stepId: string) => void} onOpenStep
 * @property {() => { countKey: string, moduleId: string|null, current: number, max: number, atMax: boolean }[]} [listAddable]
 * @property {(countKey: string) => void} [onAddElement]
 * @property {boolean} [proMode]
 * @property {(countKey: string) => void} [onDismissCountKey]
 * @property {(kind: string, stepId: string) => void} [onPresenceYes]
 * @property {{ supportsElectrical?: boolean, electricalCount: number, obstacleCount: number, openingCount: number }|null} [focusedProjectCounts]
 * @property {(family: 'electrical'|'obstacle'|'opening', delta: number) => void} [onAdjustProjectCount]
 */

/**
 * @param {FreeGuideListCtx} ctx
 */
export function renderFreeGuideList(ctx) {
  const { $, session, escapeHtml, fmt, onOpenStep } = ctx;
  const host = $('free-guide-list');
  if (!host) return;
  // No app, este host fica antes do título "Outras medidas". O fallback
  // conserva o renderizador utilizável por integrações antigas e pelos testes
  // unitários que oferecem apenas o host principal.
  const prerequisitesHost = $('free-guide-prerequisites');

  const allSteps = typeof ctx.steps === 'function' ? ctx.steps() : [];
  const prepSteps = allSteps.filter((s) => PREP_SECTIONS.has(s.section));
  const { sections } = buildFullMeasureChecklist(session, ctx.measureSteps());
  const empty = !sections.length && !prepSteps.length;

  const openAttr = ctx.proMode ? '' : ' open';
  const prepHtml = prepSteps.length
    ? `<details class="free-guide-section free-guide-prep"${openAttr}>
        <summary>Preparação e segurança</summary>
        <ul class="free-guide-list-items">${prepSteps
          .map(
            (s) =>
              `<li class="free-guide-row" data-step-id="${escapeHtml(s.id)}" role="button" tabindex="0">
        <span class="tag tag-note">Ver</span>
        <span class="free-guide-row-title">${escapeHtml(s.title)}</span>
      </li>`
          )
          .join('')}</ul>
      </details>`
    : '';

  const renderMeasureRow = (it, step, entry) => {
    const presented = collectionPresentation(step, it.kind);
    const value = it.kind === 'ok' && entry?.asBuiltMm != null ? fmt(entry.asBuiltMm) : '';
    const extra =
      step?.dispensed && step.reason
        ? `<span class="free-guide-row-value">${escapeHtml(step.reason)}</span>`
        : value
          ? `<span class="free-guide-row-value">${escapeHtml(value)}</span>`
          : '';
    return `<li class="free-guide-row" data-step-id="${escapeHtml(it.id)}" role="button" tabindex="0">
        <span class="tag tag-${presented.kind}">${escapeHtml(presented.label)}</span>
        <span class="free-guide-row-title">${escapeHtml(it.title)}</span>
        ${extra}
      </li>`;
  };
  const dispensed = [];
  const recommended = [];
  const bonus = [];
  const sectionsHtml = sections
    .map((sec) => {
      const rows = [];
      let shown = 0;
      let doneInSection = 0;
      for (const it of sec.items) {
        const entry = session.measures[it.id];
        const step = allSteps.find((s) => s.id === it.id);
        const row = renderMeasureRow(it, step, entry);
        if (step?.dispensed) {
          dispensed.push(row);
          continue;
        }
        if (step?.resolvedRequirement === 'bonus' || step?.collectionTier === 'bonus') {
          bonus.push(row);
          continue;
        }
        if (
          step?.required === false &&
          step?.emptyIsAttention === false &&
          step?.resolvedRequirement !== 'confirm'
        ) {
          recommended.push(row);
          continue;
        }
        shown += 1;
        if (collectionCountsAsDone(step, it.kind)) doneInSection += 1;
        rows.push(row);
      }
      if (!shown) return '';
      return `<details class="free-guide-section"${openAttr}>
        <summary>${escapeHtml(sec.section || 'Outros')} <span class="free-guide-section-count">(${doneInSection}/${shown})</span></summary>
        <ul class="free-guide-list-items">${rows.join('')}</ul>
      </details>`;
    })
    .join('');
  const recommendedHtml = recommended.length
    ? `<details class="free-guide-section"><summary>Recomendável (${recommended.length})</summary><ul class="free-guide-list-items">${recommended.join('')}</ul></details>`
    : '';
  const bonusHtml = bonus.length
    ? `<details class="free-guide-section"><summary>Bônus / extras opcionais (${bonus.length})</summary><ul class="free-guide-list-items">${bonus.join('')}</ul></details>`
    : '';
  const dispensedHtml = dispensed.length
    ? `<details class="free-guide-section"><summary>Itens dispensados e motivos (${dispensed.length})</summary><ul class="free-guide-list-items">${dispensed.join('')}</ul></details>`
    : '';

  const emptyHtml = empty ? '<p class="help-rule">Nenhuma medida ativa neste escopo.</p>' : '';
  // Extras ficam todos no seletor "Adicionar medidas opcionais". A antiga
  // bateria de perguntas "Tem X?" transformava o que era uma possibilidade
  // em uma lista de obrigações e ainda crescia a cada perfil.
  const presenceHtml = '';
  // Sem parede, o checklist do catálogo espera o percurso. O que já foi
  // medido continua na lista, e o elemento que aparecer ainda pode ser
  // acrescentado — não existe outro modo para isso.
  const recordedInList = sections.some((sec) => sec.items.some((it) => session?.measures?.[it.id]));
  const showCatalogMeasures = !ctx.proMode || sessionHasProWall(session) || recordedInList;
  const prerequisitesHtml = prepHtml;
  if (prerequisitesHost) prerequisitesHost.innerHTML = prerequisitesHtml;
  host.innerHTML =
    (showCatalogMeasures ? emptyHtml : '') +
    presenceHtml +
    (prerequisitesHost ? '' : prerequisitesHtml) +
    (showCatalogMeasures ? sectionsHtml + recommendedHtml + bonusHtml + dispensedHtml : '') +
    renderFocusedCountsPanel(ctx) +
    renderAddElementPanel(ctx, escapeHtml);

  const rowHosts = prerequisitesHost ? [prerequisitesHost, host] : [host];
  rowHosts.forEach((rowHost) =>
    rowHost.querySelectorAll('.free-guide-row').forEach((el) => {
      const go = () => {
        const stepId = el.getAttribute('data-step-id') || '';
        if (stepId) onOpenStep(stepId);
      };
      el.addEventListener('click', go);
      el.addEventListener('keydown', (ev) => {
        const key = /** @type {KeyboardEvent} */ (ev).key;
        if (key === 'Enter' || key === ' ') {
          ev.preventDefault();
          go();
        }
      });
    })
  );

  if (typeof ctx.onAdjustProjectCount === 'function') {
    const onAdjust = ctx.onAdjustProjectCount;
    host.querySelectorAll('[data-focused-project-count]').forEach((el) => {
      el.addEventListener('click', () => {
        const family = /** @type {'electrical'|'obstacle'|'opening'|null} */ (
          el.getAttribute('data-focused-project-count')
        );
        const delta = Number(el.getAttribute('data-focused-project-delta')) || 0;
        if (family && delta) onAdjust(family, delta);
      });
    });
  }

  if (typeof ctx.onAddElement === 'function') {
    const onAddElement = ctx.onAddElement;
    host.querySelectorAll('.free-guide-add-row').forEach((el) => {
      el.addEventListener('click', () => {
        const countKey = el.getAttribute('data-count-key') || '';
        if (countKey) onAddElement(countKey);
      });
    });
  }

  host.querySelectorAll('[data-presence-yes]').forEach((el) => {
    el.addEventListener('click', () => {
      const stepId = el.getAttribute('data-presence-yes') || '';
      const kind = el.getAttribute('data-presence-kind') || '';
      if (typeof ctx.onPresenceYes === 'function' && kind) {
        ctx.onPresenceYes(kind, stepId);
      } else if (stepId) {
        onOpenStep(stepId);
      }
    });
  });
  if (typeof ctx.onDismissCountKey === 'function') {
    const onDismiss = ctx.onDismissCountKey;
    host.querySelectorAll('[data-presence-no]').forEach((el) => {
      el.addEventListener('click', () => {
        const countKey = el.getAttribute('data-presence-no') || '';
        if (countKey) onDismiss(countKey);
      });
    });
  }
}

/**
 * @param {ReturnType<typeof buildFullMeasureChecklist>['sections']} sections
 * @param {(s: string) => string} escapeHtml
 * @param {import('../domain/session.js').Session} session
 * @param {{ id: string, kind?: string }[]} [measureSteps]
 */
export function renderPresencePanel(sections, escapeHtml, session, measureSteps = []) {
  if (!sessionHasProWall(session)) {
    return `<p class="pro-presence-wait" role="status">Pilar, viga e rodapé só depois da primeira parede. Pé-direito (3 pontos) e rebaixo de gesso ligam <strong>na parede</strong> — não aqui.</p>`;
  }
  /** @type {Map<string, string>} */
  const firstPendingByKind = new Map();
  const progressed = new Set();
  const source = measureSteps.length
    ? measureSteps.map((s) => ({ id: s.id, kind: 'missing' }))
    : sections.flatMap((sec) => sec.items);
  for (const it of source) {
    const parsed = parseCountableStep(it.id);
    if (!parsed || !PRO_PRESENCE_COUNT_KEYS.has(parsed.kind)) continue;
    if (hasOptedIntoSurveyKind(session, parsed.kind)) {
      progressed.add(parsed.kind);
      continue;
    }
    if (!firstPendingByKind.has(parsed.kind)) firstPendingByKind.set(parsed.kind, it.id);
  }
  const kinds = [...firstPendingByKind.keys()].filter((k) => !progressed.has(k));
  if (!kinds.length) return '';
  const seenQuestions = new Set();
  const rows = kinds
    .map((kind) => {
      const question = presenceQuestionFor(kind);
      const qKey = question.toLowerCase();
      if (seenQuestions.has(qKey)) return '';
      seenQuestions.add(qKey);
      const firstId = preferredPresenceStepId(kind, sections, firstPendingByKind.get(kind) || '');
      return `<div class="pro-presence-row">
        <p class="pro-presence-q">${escapeHtml(question)}</p>
        <div class="pro-presence-actions">
          <button type="button" class="pro-presence-yes" data-presence-yes="${escapeHtml(firstId)}" data-presence-kind="${escapeHtml(kind)}">Sim, medir</button>
          <button type="button" class="pro-presence-no" data-presence-no="${escapeHtml(kind)}">Não tem</button>
        </div>
      </div>`;
    })
    .filter(Boolean)
    .join('');
  if (!rows) return '';
  const tip = infoTipPair(
    'info-pro-presence',
    'Ajuda: o que existe neste cômodo',
    'Forro/gesso que desce é <strong>rebaixo na parede</strong>. Rodapé, prumo, porta e janela também ligam na parede e dão para remover. Viga = concreto/aço com seção visível. Sem o extra de cômodo? Toque <strong>Não tem</strong>.'
  );
  return `<div class="pro-presence" role="group" aria-label="O que existe neste cômodo">
    <div class="heading-with-info">
      <p class="pro-presence-heading">O que existe neste cômodo?</p>
      ${tip.btn}
    </div>
    ${tip.panel}
    ${contextHelpHtml('Onde cadastrar cada elemento', '<p>Pé-direito em 3 pontos e rebaixo de gesso: use os controles da parede. Esta lista reúne os extras do cômodo.</p>')}
    ${rows}
  </div>`;
}

/**
 * Rodapé fixo da Lista livre: "+ Adicionar elemento a medir" (F1.b,
 * PLANO-EVOLUCAO-PLANEJAMENTO.md) — deixa o usuário incluir um tipo de
 * elemento durante a coleta, em vez de declarar quantidades no intake antes
 * de ver o cômodo. Paredes/larguras ficam fora de propósito (não vêm em
 * ctx.listAddable() — ver STRUCTURAL_COUNT_KEYS em profiles.js): mudar a
 * quantidade de paredes no meio da coleta reabre a convenção de numeração
 * inteira, diferente de simplesmente medir mais uma janela.
 *
 * Texto fixo em pt-BR de propósito (sem data-i18n/t()) — asbuildo é usado
 * só em pt-BR; ver decisão registrada para os outros painéis gerados por
 * string (relatório ilustrado, planta, anotador de fotos, revisita).
 * @param {FreeGuideListCtx} ctx
 * @param {(s: string) => string} escapeHtml
 * @returns {string}
 */
function renderFocusedCountsPanel(ctx) {
  const counts = ctx.focusedProjectCounts;
  if (!counts || typeof ctx.onAdjustProjectCount !== 'function') return '';
  const buttons = [];
  if (counts.supportsElectrical) {
    buttons.push(
      `<button type="button" class="secondary preset-chip-btn" data-focused-project-count="electrical" data-focused-project-delta="1">${counts.electricalCount === 0 ? '+ Ponto elétrico' : '+ Mais 1 ponto elétrico'}</button>`
    );
    if (counts.electricalCount > 0) {
      buttons.push(
        `<button type="button" class="secondary preset-chip-btn" data-focused-project-count="electrical" data-focused-project-delta="-1">− Ponto elétrico (${counts.electricalCount})</button>`
      );
    }
  }
  buttons.push(
    `<button type="button" class="secondary preset-chip-btn" data-focused-project-count="obstacle" data-focused-project-delta="1">+ Obstáculo</button>`
  );
  if (counts.obstacleCount > 0) {
    buttons.push(
      `<button type="button" class="secondary preset-chip-btn" data-focused-project-count="obstacle" data-focused-project-delta="-1">− Obstáculo (${counts.obstacleCount})</button>`
    );
  }
  buttons.push(
    `<button type="button" class="secondary preset-chip-btn" data-focused-project-count="opening" data-focused-project-delta="1">+ Porta / janela</button>`
  );
  if (counts.openingCount > 0) {
    buttons.push(
      `<button type="button" class="secondary preset-chip-btn" data-focused-project-count="opening" data-focused-project-delta="-1">− Porta / janela (${counts.openingCount})</button>`
    );
  }
  return `<details class="free-guide-add" open>
    <summary>+ Obstáculos, vãos ou pontos neste projeto</summary>
    <div class="preset-chip-grid" style="margin-top:0.5rem">${buttons.join('')}</div>
  </details>`;
}

function renderAddElementPanel(ctx, escapeHtml) {
  if (typeof ctx.listAddable !== 'function') return '';
  const items = ctx.listAddable();
  if (!items.length) return '';
  const rows = items
    .map((item) => {
      const label = QTY_UI[item.countKey]?.label || item.countKey;
      const opted = hasOptedIntoSurveyKind(ctx.session, item.countKey);
      const status = item.atMax
        ? `máximo atingido (${item.max})`
        : !opted
          ? 'Disponível'
          : item.current === 0
            ? 'Nenhum ainda'
            : `${item.current} no escopo`;
      return `<button type="button" class="free-guide-add-row" data-count-key="${escapeHtml(item.countKey)}" ${item.atMax ? 'disabled' : ''}>
        <span class="free-guide-add-row-label">${escapeHtml(label)}</span>
        <span class="free-guide-add-row-status">${escapeHtml(status)}</span>
      </button>`;
    })
    .join('');
  return `<details class="free-guide-add">
    <summary>+ Adicionar medidas opcionais</summary>
    <div class="free-guide-add-grid">${rows}</div>
  </details>`;
}
