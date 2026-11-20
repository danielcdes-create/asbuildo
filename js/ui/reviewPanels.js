import { drawingLegendHtml } from './drawingLegend.js';
import { systemText } from '../domain/uiSystemText.js';
import { isFocusedProject } from '../domain/surveyProjects.js';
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
import {
  CATALOG_FRONT_EMPTY_REASON,
  CATALOG_PROFILE_EMPTY_REASON,
  generateCatalogProfileSvg,
  generateCatalogWallElevationSvg,
  generateProWallElevationSvg,
  generateProWallProfileSvg,
  listCatalogElevationSlots,
  resolveReviewCeilingHeightMm,
  resolveReviewDrawingEnvelope,
} from '../domain/proElevationView.js';

/**
 * @param {unknown} s
 */
function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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
  if (isFocusedProject(session)) {
    el.innerHTML = '';
    el.classList.add('hidden');
    return;
  }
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
  if (legend) legend.innerHTML = drawingLegendHtml(session.settings?.locale);
  const proWalls = isFocusedProject(session)
    ? []
    : (session.proSequence || []).filter((it) => it.kind === 'wall');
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
  el.innerHTML = generateFloorPlanSvg(layout, openings, {
    positioned,
    theme: currentSvgTheme(),
    locale: session.settings?.locale,
  });
}

/**
 * Vista frontal de elevação. Com paredes no percurso, desenha cada parede.
 * Sem percurso, desenha o retângulo medido e não posiciona vão sem parede
 * hospedeira. Sempre visível; empty state honesto quando falta geometria.
 * @param {HTMLElement|null} el
 * @param {import('../domain/session.js').Session} session
 */
export function renderProElevationsPanel(el, session) {
  if (!el) return;
  el.classList.remove('hidden');
  el.removeAttribute?.('hidden');
  const theme = currentSvgTheme();
  const proWalls = isFocusedProject(session)
    ? []
    : (session.proSequence || []).filter((it) => it.kind === 'wall');
  if (proWalls.length) {
    const walk = walkProSequence(session);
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
      el.innerHTML = `${originBlock}<p class="alert warn">Vista frontal indisponível: falta o pé-direito padrão do ambiente (ou um pé-direito próprio por parede). Meça no guia para gerar ${proWalls.length === 1 ? 'a elevação' : `as ${proWalls.length} elevações`}.</p>`;
      return;
    }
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
    el.innerHTML = `${originBlock}<div class="pro-elevations-grid">${svgs}</div>${missingLine}`;
    return;
  }
  const env = resolveReviewDrawingEnvelope(session);
  const heightMm = env.heightMm ?? resolveReviewCeilingHeightMm(session);
  const slots = listCatalogElevationSlots(session).filter((s) => s.mm != null);
  if (env.kind !== 'room') {
    if (env.lengthMm == null || heightMm == null) {
      el.innerHTML = `<p class="help-rule" data-catalog-front-empty="1">${escapeHtml(systemText(CATALOG_FRONT_EMPTY_REASON, session.settings?.locale))}</p>`;
      return;
    }
    el.innerHTML = `<div class="pro-elevations-grid"><div class="pro-elevation-card">${generateCatalogWallElevationSvg(
      { n: 1, mm: env.lengthMm, label: env.label },
      heightMm,
      { theme, note: 'Envelope do projeto ativo — sem inventar hospedagem de vão.' }
    )}</div></div>`;
    return;
  }
  if (!slots.length || heightMm == null) {
    el.innerHTML = `<p class="help-rule" data-catalog-front-empty="1">${escapeHtml(systemText(CATALOG_FRONT_EMPTY_REASON, session.settings?.locale))}</p>`;
    return;
  }
  const svgs = slots
    .map(
      (slot) =>
        `<div class="pro-elevation-card">${generateCatalogWallElevationSvg(slot, heightMm, { theme })}</div>`
    )
    .join('');
  el.innerHTML = `<div class="pro-elevations-grid">${svgs}</div>
    <p class="help-rule" data-catalog-opening-unplaced="1">Porta e janela não entram neste desenho: um vão sem parede hospedeira não fica posicionado.</p>`;
}

/**
 * Vista de perfil (Y altura × Z profundidade). No Profissional usa
 * projeção/peça com profundidade; fora dele, empty state honesto.
 * @param {HTMLElement|null} el
 * @param {import('../domain/session.js').Session} session
 */
export function renderProfileElevationsPanel(el, session) {
  if (!el) return;
  el.classList.remove('hidden');
  el.removeAttribute?.('hidden');
  const theme = currentSvgTheme();
  const proWalls = isFocusedProject(session)
    ? []
    : (session.proSequence || []).filter((it) => it.kind === 'wall');
  if (proWalls.length) {
    const walk = walkProSequence(session);
    const withHeight = proWalls.filter((w) => resolveWallHeightMm(session, w) != null);
    if (!withHeight.length) {
      el.innerHTML = `<p class="alert warn">Vista de perfil indisponível: falta o pé-direito da parede ou o padrão do ambiente.</p>`;
      return;
    }
    const svgs = withHeight
      .map(
        (wall) =>
          `<div class="pro-profile-card">${generateProWallProfileSvg(session, wall, walk, { theme })}</div>`
      )
      .join('');
    el.innerHTML = `<div class="pro-elevations-grid">${svgs}</div>`;
    return;
  }
  const env = resolveReviewDrawingEnvelope(session);
  if (env.heightMm == null || env.depthMm == null) {
    el.innerHTML = `<p class="help-rule" data-catalog-profile-empty="1">${escapeHtml(systemText(CATALOG_PROFILE_EMPTY_REASON, session.settings?.locale))}</p>`;
    return;
  }
  el.innerHTML = `<div class="pro-elevations-grid"><div class="pro-profile-card">${generateCatalogProfileSvg(
    env,
    { theme }
  )}</div></div>`;
}
