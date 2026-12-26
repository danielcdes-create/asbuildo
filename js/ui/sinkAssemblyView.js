// @ts-check
import { isLightThemeActive } from '../domain/fieldPrefs.js';
import { drawingColor } from '../domain/drawingPalette.js';
import { uiText } from '../domain/uiSystemText.js';
import { contextHelpHtml } from './contextHelp.js';
import { infoTipPair } from './infoTips.js';
/** Coleta progressiva do conjunto da pia, sem sugerir dimensões de projeto. */
import {
  SINK_COMPONENT_TYPES,
  SINK_REFERENCE_HELP,
  sinkAssemblySteps,
  sinkAssemblySummary,
  sinkComponentWallBounds,
} from '../domain/sinkAssembly.js';

const GROUPS = [
  { title: '1 · Pedra e referências', en: '1 · Worktop and references', kinds: ['stone'] },
  { title: '2 · Cubas e recortes', en: '2 · Bowls and cutouts', kinds: ['basin'] },
  {
    title: '3 · Acabamentos da pedra',
    en: '3 · Worktop finishes',
    kinds: ['backsplash', 'rim', 'apron'],
  },
  {
    title: '4 · Hidráulica e interferências',
    en: '4 · Plumbing and obstructions',
    kinds: ['faucet', 'siphon', 'shaft', 'water', 'sewer', 'gas', 'outlet'],
  },
  {
    title: '5 · Sustentação e acesso',
    en: '5 · Supports and access',
    kinds: ['bracket', 'support', 'access'],
  },
];
const STATUS = {
  ok: ['Medido', 'Measured'],
  unmeasured: ['NÃO MEDIDO', 'NOT MEASURED'],
  absent: ['Rever: componente presente', 'Check: component present'],
  later: ['Medir depois', 'Measure later'],
  recollect: ['Conferir leituras', 'Check readings'],
};
const COMPONENT_NAMES = {
  stone: 'Worktop',
  basin: 'Bowl',
  backsplash: 'Backsplash',
  rim: 'Trim',
  apron: 'Apron',
  faucet: 'Faucet',
  siphon: 'Trap',
  shaft: 'Service shaft',
  water: 'Water supply',
  sewer: 'Drain',
  gas: 'Gas',
  outlet: 'Electrical outlet',
  bracket: 'Bracket',
  support: 'Support',
  access: 'Maintenance access',
};

export function sinkAssemblyHtml(ctx, opening) {
  if (opening.typeId !== 'sink') return '';
  const tr = (pt, en) => uiText(pt, en, ctx.session.settings?.locale);
  const e = ctx.escapeHtml,
    id = e(opening.id),
    assembly = opening.sinkAssembly;
  if (!assembly)
    return `<section class="sink-assembly"><strong>${tr('Conjunto da pia · coleta detalhada', 'Sink assembly · detailed collection')}</strong>${contextHelpHtml(tr('O que registrar no conjunto', 'What to record'), '<p>' + tr('Pedra, cubas, sifão, shaft, mãos-francesas e acessos, medidos por componente.', 'Measure the worktop, bowls, trap, service shaft, brackets and access points individually.') + '</p>')}<button type="button" class="primary" data-sink-action="enable" data-sink-id="${id}">${tr('Detalhar conjunto da pia', 'Measure sink assembly')}</button></section>`;
  const steps = sinkAssemblySteps(opening),
    report = sinkAssemblySummary(ctx.session, opening);
  const action = (a, label, kind = '', component = '') =>
    `<button type="button" class="pro-chip-edit" data-sink-action="${a}" data-sink-id="${id}" data-sink-kind="${kind}" data-sink-component="${e(component)}">${e(label)}</button>`;
  const wall = ctx.session.proSequence?.find(
    (w) => w.kind === 'wall' && w.id === opening.hostWallId
  );
  const wallLabel = wall
    ? tr('Parede ', 'Wall ') + wall.order
    : tr('parede de referência não encontrada', 'reference wall missing');
  const stone = report.groups.find((g) => g.kind === 'stone')?.components[0];
  const stoneWallX = stone?.values.wall_x ?? null;
  const wallXId = stone?.fields.find((f) => f.fieldKey === 'wall_x')?.id;
  function componentHtml(component) {
    const own = steps.filter((s) => s.sinkComponentId === component.id);
    const measured = report.fields.filter(
      (f) => f.componentId === component.id && f.status === 'measured'
    ).length;
    const spec = SINK_COMPONENT_TYPES.find((s) => s.kind === component.kind);
    const resolved = report.groups.flatMap((g) => g.components).find((c) => c.id === component.id);
    const wallBounds = resolved ? sinkComponentWallBounds(resolved, stoneWallX) : null;
    const positionCheck = wallBounds
      ? '<p class="sink-wall-bounds">Na ' +
        e(wallLabel) +
        ': X ' +
        e(ctx.fmt(wallBounds.minX)) +
        ' → ' +
        e(ctx.fmt(wallBounds.maxX)) +
        '; Y ' +
        e(ctx.fmt(wallBounds.minY)) +
        ' → ' +
        e(ctx.fmt(wallBounds.maxY)) +
        '; Z ' +
        e(ctx.fmt(wallBounds.minZ)) +
        ' → ' +
        e(ctx.fmt(wallBounds.maxZ)) +
        '.</p>'
      : '';
    return `<details class="sink-component" data-sink-expand="${id}-${e(component.id)}"><summary>${e(spec?.prefix || '')}-${String(component.ordinal).padStart(2, '0')} · ${e(tr(spec?.label || component.kind, COMPONENT_NAMES[component.kind]))} <small>${measured}/${own.length} ${tr('registros', 'records')}</small></summary><div class="sink-component-body">
      ${positionCheck}
      ${action('collect', tr('Coletar / continuar este componente', 'Measure or resume this component'), component.kind, component.id)}
      <ul class="sink-fields">${own
        .map((s) => {
          const m = ctx.session.measures[s.id];
          const state =
            m?.status === 'ok' && s.kind === 'note'
              ? tr('Registrado', 'Recorded')
              : tr(...(STATUS[m?.status] || ['Pendente', 'Pending']));
          const field = report.fields.find((f) => f.id === s.id);
          const value =
            field?.status === 'measured'
              ? field.mm == null
                ? tr('Registrado', 'Recorded')
                : ctx.fmt(field.mm)
              : field?.status === 'unmeasured'
                ? tr('NÃO MEDIDO', 'NOT MEASURED')
                : m?.status === 'ok'
                  ? tr('Pendente', 'Pending')
                  : state;
          const restriction =
            m?.status === 'unmeasured'
              ? `<small>${e(m.unmeasuredReason || '')} · ${e(m.evidenceRef || 'Foto anexada nesta medida')}</small>`
              : '';
          return `<li><button type="button" class="${field?.status !== 'measured' ? 'measure-pending' : ''}" data-shared-edit="${e(s.id)}"><span>${e(s.title.replace(/^.*? — /, ''))}</span><strong>${e(value)}</strong></button>${restriction}</li>`;
        })
        .join('')}</ul>
      ${component.kind !== 'stone' ? action('remove', tr('Remover este componente', 'Remove this component'), component.kind, component.id) : ''}
    </div></details>`;
  }
  return `<section class="sink-assembly" data-sink-assembly="${id}">
    <div class="sink-heading"><strong>${tr('Conjunto da pia · coleta de precisão', 'Sink assembly · precision survey')}</strong><span class="sink-status ${report.status !== 'complete' ? 'measure-pending' : ''}">${report.status === 'complete' ? tr('COMPLETO', 'COMPLETE') : tr('INCOMPLETO', 'INCOMPLETE')}</span></div>
    <p class="sink-progress">${report.counts.measured}/${report.counts.total} registros · ${report.counts.unmeasured} não medido${report.counts.unmeasured === 1 ? '' : 's'} · ${report.counts.presencePending} presenças a verificar</p>
    <div class="sink-wall-reference"><strong>Vinculado à ${e(wallLabel)}</strong>
    ${wallXId ? '<button type="button" class="pro-chip-edit' + (stoneWallX == null ? ' measure-pending' : '') + '" data-shared-edit="' + e(wallXId) + '">Parede → borda esquerda da pedra: ' + (stoneWallX == null ? 'medir' : e(ctx.fmt(stoneWallX))) + '</button>' : ''}
    </div>
    <details class="sink-reference context-help"><summary>Referências e identificação das peças</summary><p>Olhando a parede de frente pelo interior: X → direita, Y ↑ desde o piso, Z da parede para o ambiente.</p><p>X na parede = posição da pedra + X local da peça. Y e Z mantêm o zero no piso e na parede.</p><p>Cada peça tem suas próprias medidas, fotos e pendências.</p><p>${e(SINK_REFERENCE_HELP)}</p>${sinkReferenceSvg()}<p>As vistas representam os limites externos medidos de cada peça; não detalham recortes nem comprovam colisões. Medidas em milímetros. Marque as peças da esquerda para a direita. Em L/U, cadastre cada trecho reto na parede correspondente e identifique a junção nas notas. Os eixos permanecem X lateral, Y altura e Z profundidade.</p></details>
    ${GROUPS.map(
      (g) =>
        `<details class="sink-stage" data-sink-expand="${id}-${g.kinds[0]}"${g.kinds.includes('stone') ? ' open' : ''}><summary>${tr(g.title, g.en)}</summary><div>${g.kinds
          .map((kind) => {
            const spec = SINK_COMPONENT_TYPES.find((s) => s.kind === kind);
            if (!spec) return '';
            const presence = assembly.presence[kind] || 'unknown';
            const components = assembly.components.filter((c) => c.kind === kind);
            const label = tr(spec.label, COMPONENT_NAMES[kind]);
            const specTip = infoTipPair(
              `info-sink-${id}-${kind}`,
              tr(`Como conferir: ${label}`, `How to check ${label}`),
              e(spec.description)
            );
            return `<section class="sink-kind"><div class="sink-kind-head"><div class="label-with-info"><strong>${e(label)}</strong>${specTip.btn}</div>${kind === 'stone' ? '' : `<label>${tr('Presença', 'Presence')}<select aria-label="${tr('Presença', 'Presence')}: ${e(label)}" data-sink-presence="${kind}" data-sink-id="${id}"><option value="unknown"${presence === 'unknown' ? ' selected' : ''}>${tr('A verificar', 'Unchecked')}</option><option value="present"${presence === 'present' ? ' selected' : ''}>${tr('Existe', 'Present')}</option><option value="absent"${presence === 'absent' ? ' selected' : ''}>${tr('NÃO EXISTE', 'ABSENT')}</option></select></label>`}</div>${specTip.panel}
        ${presence === 'present' ? components.map(componentHtml).join('') + (spec.multiple ? action('add', 'Adicionar outra peça / ponto', kind) : '') : `<p class="sink-presence-status">${presence === 'absent' ? 'Ausência registrada. Nenhuma medida presumida.' : 'Confirme a presença no local. Se não conseguir verificar, mantenha a pendência.'}</p>`}
      </section>`;
          })
          .join('')}</div></details>`
    ).join('')}
    <details class="context-help"><summary>Critérios de conclusão</summary><p class="sink-completion-hint ${report.status !== 'complete' ? 'measure-pending' : ''}">${report.status === 'complete' ? 'Coleta registrada. Confira as evidências e condições observadas antes de usar os dados.' : 'Coleta incompleta: existem verificações, medidas ou evidências pendentes. NÃO MEDIDO documenta a restrição e mantém a pendência.'}</p></details>
    ${report.issues?.length ? `<ul>${report.issues.map((i) => `<li>${e(typeof i === 'string' ? i : i.message || '')}</li>`).join('')}</ul>` : ''}
  </section>`;
}

function sinkReferenceSvg() {
  const theme = isLightThemeActive() ? 'sun' : 'dark';
  return `<svg class="sink-reference-svg" viewBox="0 0 380 240" role="img" aria-label="Esquema de identificação, sem escala. X parte da esquerda da pedra; Y parte do piso; Z parte da parede."><g fill="none" stroke="currentColor" stroke-width="2"><path stroke="${drawingColor('floor', theme)}" d="M30 209H360"/><path stroke="${drawingColor('counter', theme)}" d="M55 75H326V86H55Z"/><path stroke="${drawingColor('plumbing', theme)}" d="M151 86V113Q194 136 237 113V86 M196 125V161Q220 177 221 151"/><path stroke="${drawingColor('structure', theme)}" d="M76 87V150L122 87 M303 87V150L256 87 M211 163H236V209H211Z"/><path d="M55 209V180M55 209H106 M51 186L55 180L59 186 M100 205L106 209L100 213"/></g><g fill="currentColor" font-size="12" font-family="system-ui"><text x="55" y="68">Pedra</text><text x="180" y="103">Cuba</text><text x="79" y="167">MF-01</text><text x="280" y="167">MF-02</text><text x="159" y="150">Sifão</text><text x="239" y="191">Shaft</text><text x="43" y="225">0</text><text x="110" y="213">X →</text><text x="35" y="170">Y ↑</text><text x="45" y="23">Frente · olhando pelo interior</text><text x="45" y="42">Z: da parede para a frente da peça</text></g></svg>`;
}

export function bindSinkAssemblyEvents(host, ctx) {
  host
    .querySelectorAll('[data-sink-action]')
    .forEach((el) =>
      el.addEventListener('click', () =>
        ctx.onSinkAction?.(
          el.dataset.sinkId,
          el.dataset.sinkAction,
          el.dataset.sinkKind,
          el.dataset.sinkComponent
        )
      )
    );
  host
    .querySelectorAll('[data-sink-presence]')
    .forEach((el) =>
      el.addEventListener('change', () =>
        ctx.onSinkAction?.(el.dataset.sinkId, 'presence', el.dataset.sinkPresence, el.value)
      )
    );
}
