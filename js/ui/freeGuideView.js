/**
 * View do Modo Livre (D-P6-lite): lista de todas as medidas ativas,
 * agrupada por seção, sem ordem imposta. Tocar numa linha usa o mesmo
 * mecanismo que a Revisão já usa para "corrigir esta medida"
 * (openGuideAtStepId) — abre o formulário de sempre, nada muda no domínio.
 */

import { buildFullMeasureChecklist } from '../domain/session.js';
import { buildTradeCompleteness } from '../domain/surveyDocument.js';
import { QTY_UI, parseCountableStep } from '../domain/profiles.js';
import { infoTipPair } from './infoTips.js';

/** Tipos que o perfil liga por default mas muitas vezes NÃO existem no cômodo.
 *  Em Modo Profissional viram pergunta "Tem X?" em vez de checklist obrigatório. */
const PRO_PRESENCE_COUNT_KEYS = new Set([
  'pillar',
  'beam',
  'stair',
  'shaft',
  'fridge',
  'stove',
  'washer',
  'hood',
  'railing',
  'shower_box',
  'ac_unit',
  'appliance_column',
  'baseboard',
]);

const KIND_LABEL = {
  missing: 'Pendente',
  recollect: 'Recoleta',
  partial: 'Parcial',
  ok: 'OK',
  absent: 'N/A',
};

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
 */

/**
 * @param {FreeGuideListCtx} ctx
 */
export function renderFreeGuideList(ctx) {
  const { $, session, escapeHtml, fmt, onOpenStep } = ctx;
  const host = $('free-guide-list');
  if (!host) return;

  const allSteps = typeof ctx.steps === 'function' ? ctx.steps() : [];
  const prepSteps = allSteps.filter((s) => PREP_SECTIONS.has(s.section));
  const { sections } = buildFullMeasureChecklist(session, ctx.measureSteps());
  const trade = buildTradeCompleteness(session, ctx.measureSteps());
  const requiredIds = new Set(
    trade.items.filter((it) => !it.ok && it.stepId).map((it) => it.stepId)
  );
  const empty = !sections.length && !prepSteps.length;

  const openAttr = ctx.proMode ? '' : ' open';
  const prepHtml = prepSteps.length
    ? `<details class="free-guide-section free-guide-prep"${openAttr}>
        <summary>Preparação e segurança</summary>
        <ul class="free-guide-list-items">${prepSteps
          .map(
            (s) =>
              `<li class="free-guide-row" data-step-id="${escapeHtml(s.id)}" role="button" tabindex="0" aria-label="Abrir: ${escapeHtml(s.title)}">
        <span class="tag tag-note">Ver</span>
        <span class="free-guide-row-title">${escapeHtml(s.title)}</span>
      </li>`
          )
          .join('')}</ul>
      </details>`
    : '';

  const requiredItems = trade.items.filter((it) => !it.ok);
  const requiredHtml = requiredItems.length
    ? `<details class="free-guide-section free-guide-required" open>
        <summary>Obrigatório para planejar (${requiredItems.length})</summary>
        <ul class="free-guide-list-items">${requiredItems
          .map((it) => {
            const sid = it.stepId || requiredIds.values().next().value || '';
            return `<li class="free-guide-row" data-step-id="${escapeHtml(it.stepId || sid)}" role="button" tabindex="0">
        <span class="tag tag-missing">Falta</span>
        <span class="free-guide-row-title">${escapeHtml(it.title)}</span>
      </li>`;
          })
          .join('')}</ul>
      </details>`
    : '';

  const sectionsHtml = sections
    .map((sec) => {
      const doneInSection = sec.items.filter(
        (it) => it.kind === 'ok' || it.kind === 'absent'
      ).length;
      const rows = sec.items
        .map((it) => {
          const entry = session.measures[it.id];
          const value = it.kind === 'ok' && entry?.asBuiltMm != null ? fmt(entry.asBuiltMm) : '';
          return `<li class="free-guide-row" data-step-id="${escapeHtml(it.id)}" role="button" tabindex="0" aria-label="Abrir: ${escapeHtml(it.title)}">
        <span class="tag tag-${it.kind}">${KIND_LABEL[it.kind] || it.kind}</span>
        <span class="free-guide-row-title">${escapeHtml(it.title)}</span>
        ${value ? `<span class="free-guide-row-value">${escapeHtml(value)}</span>` : ''}
      </li>`;
        })
        .join('');
      return `<details class="free-guide-section"${openAttr}>
        <summary>${escapeHtml(sec.section || 'Outros')} <span class="free-guide-section-count">(${doneInSection}/${sec.items.length})</span></summary>
        <ul class="free-guide-list-items">${rows}</ul>
      </details>`;
    })
    .join('');

  const emptyHtml = empty ? '<p class="help-rule">Nenhuma medida ativa neste escopo.</p>' : '';
  const presenceHtml = ctx.proMode ? renderPresencePanel(sections, escapeHtml) : '';
  host.innerHTML =
    emptyHtml +
    presenceHtml +
    requiredHtml +
    prepHtml +
    sectionsHtml +
    renderAddElementPanel(ctx, escapeHtml);

  host.querySelectorAll('.free-guide-row').forEach((el) => {
    const go = () => onOpenStep(el.getAttribute('data-step-id') || '');
    el.addEventListener('click', go);
    el.addEventListener('keydown', (ev) => {
      const key = /** @type {KeyboardEvent} */ (ev).key;
      if (key === 'Enter' || key === ' ') {
        ev.preventDefault();
        go();
      }
    });
  });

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
      if (stepId) onOpenStep(stepId);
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
 */
function renderPresencePanel(sections, escapeHtml) {
  /** @type {Map<string, string>} */
  const firstPendingByKind = new Map();
  const progressed = new Set();
  for (const sec of sections) {
    for (const it of sec.items) {
      const parsed = parseCountableStep(it.id);
      if (!parsed || !PRO_PRESENCE_COUNT_KEYS.has(parsed.kind)) continue;
      if (it.kind === 'ok' || it.kind === 'absent') {
        progressed.add(parsed.kind);
        continue;
      }
      if (!firstPendingByKind.has(parsed.kind)) firstPendingByKind.set(parsed.kind, it.id);
    }
  }
  const kinds = [...firstPendingByKind.keys()].filter((k) => !progressed.has(k));
  if (!kinds.length) return '';
  const seenQuestions = new Set();
  const rows = kinds
    .map((kind) => {
      const label = QTY_UI[kind]?.label || kind;
      const question = `Tem ${String(label).toLowerCase()} neste cômodo?`;
      const qKey = question.toLowerCase();
      if (seenQuestions.has(qKey)) return '';
      seenQuestions.add(qKey);
      const firstId = firstPendingByKind.get(kind) || '';
      return `<div class="pro-presence-row">
        <p class="pro-presence-q">${escapeHtml(question)}</p>
        <div class="pro-presence-actions">
          <button type="button" class="pro-presence-yes" data-presence-yes="${escapeHtml(firstId)}">Sim, medir</button>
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
    'Só meça o que você está vendo. Sem pilar, viga ou rodapé? Toque <strong>Não tem</strong> — o app para de pedir. Isso não faz parte do percurso das paredes.'
  );
  return `<div class="pro-presence" role="group" aria-label="O que existe neste cômodo">
    <div class="heading-with-info">
      <p class="pro-presence-heading">O que existe neste cômodo?</p>
      ${tip.btn}
    </div>
    ${tip.panel}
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
function renderAddElementPanel(ctx, escapeHtml) {
  if (typeof ctx.listAddable !== 'function') return '';
  const items = ctx.listAddable();
  if (!items.length) return '';
  const rows = items
    .map((item) => {
      const label = QTY_UI[item.countKey]?.label || item.countKey;
      const status = item.atMax
        ? `máximo atingido (${item.max})`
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
    <summary>+ Adicionar elemento a medir</summary>
    <div class="free-guide-add-grid">${rows}</div>
  </details>`;
}
