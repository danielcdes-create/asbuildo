import { drawingLegendHtml } from './drawingLegend.js';
import { buildSpatialElements } from '../domain/spatialElements.js';
/**
 * Painéis da revisão: cota de storage + perímetro (D-P6 / D-S1 / D-G1).
 */

import {
  estimateAsbuildoStorage,
  evaluateStoragePressure,
  formatStorageBytes,
} from '../domain/storageQuota.js';
import { analyzePerimeterClosure } from '../domain/perimeter.js';
import {
  buildFloorPlanLayout,
  listUnpositionedOpenings,
  listPositionedOpenings,
} from '../domain/floorPlanLayout.js';
import { generateFloorPlanSvg } from '../domain/floorPlanView.js';
import {
  walkProSequence,
  resolveWallHeightMm,
  resolveFaceHeight,
  resolveFaceFreeHeight,
  formatEnvelopeOrigin,
} from '../domain/proSequence.js';
import { generateProFloorPlanSvg } from '../domain/proPlanView.js';
import { generateProWallElevationSvg } from '../domain/proElevationView.js';

/**
 * @param {string} s
 */
function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Tema atual das SVGs do Modo Profissional — 'sun' espelha o Modo sol
 * (body.sun-mode, alto contraste pra leitura sob sol de obra), onde a
 * paleta escura fixa das plantas/elevações ficava ilegível (achado P3-3 da
 * auditoria de UX). `document` pode não existir em teste puro de domínio —
 * mesma guarda já usada em js/domain/photo.js/js/ui/photoThumbs.js.
 * @returns {'dark'|'sun'}
 */
function currentSvgTheme() {
  return typeof document !== 'undefined' && document.body?.classList.contains('sun-mode')
    ? 'sun'
    : 'dark';
}

/**
 * @param {HTMLElement|null} el
 * @param {Storage|null|undefined} [store]
 */
export function renderStorageQuotaBanner(el, store) {
  if (!el) return;
  const est = estimateAsbuildoStorage(store);
  const pressure = evaluateStoragePressure(est.bytes);
  if (pressure.level === 'ok') {
    el.classList.add('hidden');
    el.innerHTML = '';
    el.className = 'alert hidden';
    return;
  }
  el.classList.remove('hidden');
  el.className = pressure.level === 'hard' ? 'alert error' : 'alert warn';
  const actions = pressure.actions.map((a) => `<li>${escapeHtml(a)}</li>`).join('');
  el.innerHTML = `<strong>Armazenamento:</strong> ${escapeHtml(pressure.message)}
    <span style="display:block;margin-top:0.35rem;font-size:0.85rem">Uso estimado: ${formatStorageBytes(pressure.bytes)} · ${est.keys} chave(s)${est.photoHeavyKeys ? ` · ${est.photoHeavyKeys} com foto/pesado` : ''}</span>
    <ul style="margin:0.4rem 0 0;padding-left:1.2rem;font-size:0.85rem">${actions}</ul>`;
}

/**
 * @param {HTMLElement|null} el
 * @param {import('../domain/session.js').Session} session
 */
export function renderPerimeterPanel(el, session) {
  if (!el) return;
  const proWalls = (session.proSequence || []).filter((it) => it.kind === 'wall');
  if (proWalls.length) {
    renderProPerimeterPanel(el, session, proWalls);
    return;
  }
  const report = analyzePerimeterClosure(session);
  const warn = report.alerts.filter((a) => a.severity === 'warn');
  el.classList.remove('hidden');
  if (report.wallCount === 0) {
    el.className = 'alert hidden';
    el.innerHTML = '';
    el.classList.add('hidden');
    return;
  }
  el.className = report.ok && warn.length === 0 ? 'alert success' : 'alert warn';
  const pairs =
    report.oppositePairs.length > 0
      ? `<ul style="margin:0.35rem 0 0;padding-left:1.2rem;font-size:0.85rem">${report.oppositePairs
          .map(
            (p) =>
              `<li>${escapeHtml(p.a)} ${p.aMm} mm ↔ ${escapeHtml(p.b)} ${p.bMm} mm (Δ ${p.deltaMm} mm) ${p.ok ? '✓' : '⚠'}</li>`
          )
          .join('')}</ul>`
      : '';
  const alerts =
    report.alerts.length > 0
      ? `<ul style="margin:0.35rem 0 0;padding-left:1.2rem;font-size:0.85rem">${report.alerts
          .map((a) => `<li>${escapeHtml(a.message)}</li>`)
          .join('')}</ul>`
      : '';
  el.innerHTML = `<strong>Perímetro:</strong> ${escapeHtml(report.summaryLine)}${pairs}${alerts}`;
}

/**
 * Fechamento de perímetro do Modo Profissional — mesma vitrine do painel
 * antigo (analyzePerimeterClosure), mas lendo walkProSequence (ângulos
 * reais, N paredes) em vez de wallQuantity/wall_N_length.
 * @param {HTMLElement} el
 * @param {import('../domain/session.js').Session} session
 * @param {import('../domain/proSequence.js').ProWallItem[]} proWalls
 */
function renderProPerimeterPanel(el, session, proWalls) {
  const walk = walkProSequence(session);
  el.classList.remove('hidden');
  if (walk.open) {
    el.className = 'alert success';
    const gap =
      walk.openGapMm != null
        ? `vão de integração ${Math.round(walk.openGapMm)} mm`
        : 'vão de integração';
    el.innerHTML = `<strong>Percurso (Modo Profissional):</strong> ${proWalls.length} parede(s), ambiente aberto — ${escapeHtml(gap)}.`;
    return;
  }
  if (!walk.closed) {
    el.className = 'alert warn';
    el.innerHTML = `<strong>Percurso (Modo Profissional):</strong> ${proWalls.length} parede(s), em andamento no guia.`;
    return;
  }
  const gapOk = walk.closeGapMm != null && walk.closeGapMm <= walk.toleranceMm;
  el.className = gapOk && !walk.selfIntersections.length ? 'alert success' : 'alert warn';
  const gapText =
    walk.closeGapMm == null
      ? 'sem paredes suficientes com leitura pra calcular o fechamento.'
      : `desvio de fechamento ${Math.round(walk.closeGapMm)} mm (tolerância ${Math.round(walk.toleranceMm)} mm)${gapOk ? ' ✓' : ' ⚠'}.`;
  const crossWarning = walk.selfIntersections.length
    ? `<div>⚠ O percurso se cruza — confira o sentido de giro de alguma parede.</div>`
    : '';
  el.innerHTML = `<strong>Perímetro (Modo Profissional):</strong> ${proWalls.length} parede(s), fechado — ${escapeHtml(gapText)}${crossWarning}`;
}

/**
 * Planta 2D à escala, gerada do as-built (não é CAD editável). Porta/janela/
 * pilar aparecem como lista ao lado — o guia não coleta qual parede.
 * @param {HTMLElement|null} el
 * @param {import('../domain/session.js').Session} session
 * @param {{ id: string, title?: string, kind?: string }[]} measureSteps
 */
export function renderFloorPlanPanel(el, session, measureSteps) {
  if (!el) return;
  const legend = el.ownerDocument?.getElementById('review-drawing-legend');
  if (legend) legend.innerHTML = drawingLegendHtml();
  const proWalls = (session.proSequence || []).filter((it) => it.kind === 'wall');
  if (proWalls.length) {
    el.innerHTML = generateProFloorPlanSvg(walkProSequence(session), {
      theme: currentSvgTheme(),
      spatial: buildSpatialElements(session),
    });
    return;
  }
  const layout = buildFloorPlanLayout(session);
  const openings = listUnpositionedOpenings(session, measureSteps);
  const positioned = listPositionedOpenings(session, measureSteps);
  el.innerHTML = generateFloorPlanSvg(layout, openings, { positioned, theme: currentSvgTheme() });
}

/**
 * Elevações por parede do Modo Profissional — sem equivalente nos outros 2
 * modos (nunca coletam pé-direito por parede nem posição de abertura).
 * Escondido por completo fora do Modo Profissional.
 * @param {HTMLElement|null} el
 * @param {import('../domain/session.js').Session} session
 */
export function renderProElevationsPanel(el, session) {
  if (!el) return;
  const proWalls = (session.proSequence || []).filter((it) => it.kind === 'wall');
  if (!proWalls.length) {
    el.classList.add('hidden');
    el.innerHTML = '';
    return;
  }
  el.classList.remove('hidden');
  const walk = walkProSequence(session);
  const heading = '<h3>Elevações por parede (Modo Profissional)</h3>';
  const withHeight = proWalls.filter((w) => resolveWallHeightMm(session, w) != null);
  const withoutHeight = proWalls.filter((w) => resolveWallHeightMm(session, w) == null);
  const originLines = proWalls
    .map((w) => {
      const h = resolveFaceHeight(session, w);
      const free = resolveFaceFreeHeight(session, w);
      const origin = formatEnvelopeOrigin(h.origin);
      const heightTxt = h.valueMm != null ? `${h.valueMm} mm` : '—';
      const freeTxt = free.valueMm != null ? `; altura livre ${free.valueMm} mm` : '';
      return `Parede ${w.order}: ${heightTxt} (${origin})${freeTxt}`;
    })
    .join(' · ');
  const originBlock = `<p class="help-rule" data-envelope-origin="1">${originLines}</p>`;
  if (!withHeight.length) {
    // Achado P3-2 da auditoria de UX: sem NENHUM pé-direito resolvido (nem
    // próprio, nem o padrão do ambiente), cada parede gerava sua PRÓPRIA
    // caixa de erro idêntica — 4 paredes = 4 caixas repetindo a mesma
    // frase. Um aviso só, com o caminho de correção.
    el.innerHTML = `${heading}${originBlock}<p class="alert warn">Elevações indisponíveis: falta o pé-direito padrão do ambiente (ou um pé-direito próprio por parede). Meça no guia para gerar ${proWalls.length === 1 ? 'a elevação' : `as ${proWalls.length} elevações`}.</p>`;
    return;
  }
  const theme = currentSvgTheme();
  const svgs = withHeight
    .map(
      (wall) =>
        `<div class="pro-elevation-card">${generateProWallElevationSvg(session, wall, walk, { theme })}</div>`
    )
    .join('');
  const missingLine = withoutHeight.length
    ? `<p class="help-rule">Sem elevação ainda: ${withoutHeight
        .map((w) => `Parede ${w.order}`)
        .join(', ')} (falta pé-direito — nem próprio, nem o padrão do ambiente).</p>`
    : '';
  el.innerHTML = `${heading}${originBlock}<div class="pro-elevations-grid">${svgs}</div>${missingLine}`;
}
