// @ts-check
import { drawingColor } from './drawingPalette.js';
/**
 * SVG puro (sem DOM) da elevação/corte de UMA parede do Modo Profissional —
 * sem precedente no app (só existia planta horizontal até aqui). Escopo
 * deliberado: visualização gerada a partir do que já é coletado (pé-direito,
 * rebaixo de teto, aberturas posicionadas, desaprumo), NÃO modelagem 3D nem
 * análise estrutural — mesmo princípio já usado na planta horizontal
 * ("visualização gerada, não CAD editável").
 *
 * Reaproveita os helpers de coordenada/string de floorPlanView.js (mesmo
 * transform mm→SVG usado na planta — uma elevação é só outro plano 2D:
 * X = posição ao longo da parede, Y = altura a partir do piso).
 */

import { frontSpan } from './wallFrame.js';
import {
  toSvg,
  fitTransform,
  escapeXml,
  fmtMm,
  unavailableSvg,
  surfaceContextLabels,
} from './floorPlanView.js';
import { buildProElevationModel } from './proElevationModel.js';
import { openingBoxSize, resolveWallPosition, wallDetailBoxSize } from './wallPosition.js';
import { resolveWallHeightMm, resolveMm, walkProSequence } from './proSequence.js';
import { listWallSlots } from './perimeter.js';
import { buildFloorPlanLayout, resolveProjectEnvelope } from './floorPlanLayout.js';
import { publishableMeasure, withPublicationMeasures } from './measureAvailability.js';
import {
  activeSurveyProject,
  isFocusedProject,
  listFocusedProjectFrontElements,
  projectMeasureId,
} from './surveyProjects.js';
import { analyzeFlatnessGrid, generateFlatnessHeatmapSvg } from './geometricIntelligence.js';

/**
 * @param {unknown} v
 * @param {number} fallback
 */
function safeDim(v, fallback) {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : fallback;
}

/**
 * @param {unknown} t
 * @returns {'dark'|'sun'}
 */
function safeTheme(t) {
  return t === 'sun' ? 'sun' : 'dark';
}

/** Amplificação visual do desaprumo — sem isso, um Δx real (poucos mm) é invisível na escala da parede inteira. */
const PLUMB_AMPLIFY = 8;

/**
 * Paletas do SVG — mesma dualidade de proPlanView.js: 'sun' espelha os
 * tokens de body.sun-mode (css/styles.css) pro Modo sol.
 * @type {Record<'dark'|'sun', { bg: string, wall: string, wallStroke: string, title: string, opening: string, plumb: string, plumbLabel: string, baseboard: string, baseboardWarn: string }>}
 */
const PALETTES = {
  dark: {
    bg: '#1a2332',
    wall: drawingColor('wall') + '18',
    wallStroke: drawingColor('wall'),
    title: '#e8eef6',
    opening: 'rgba(255, 255, 255, 0.08)',
    plumb: '#e0703d',
    plumbLabel: '#e0703d',
    baseboard: drawingColor('baseboard'),
    baseboardWarn: '#f0b93d',
  },
  sun: {
    bg: '#ffffff',
    wall: drawingColor('wall', 'sun') + '18',
    wallStroke: drawingColor('wall', 'sun'),
    title: '#0a0a0a',
    opening: 'rgba(0, 82, 204, 0.08)',
    plumb: '#b30000',
    plumbLabel: '#b30000',
    baseboard: drawingColor('baseboard', 'sun'),
    baseboardWarn: '#9a6200',
  },
};

/**
 * @param {import('./session.js').Session} session
 * @param {import('./proSequence.js').ProWallItem} wallItem
 * @param {import('./proSequence.js').ProWalkResult} walkResult
 * @param {{ width?: number, height?: number, theme?: 'dark'|'sun', includeLegend?: boolean, interactive?: boolean }} [opts]
 * @returns {string}
 */
export function generateProWallElevationSvg(session, wallItem, walkResult, opts = {}) {
  session = withPublicationMeasures(session);
  const W = safeDim(opts.width, 380);
  const H = safeDim(opts.height, 260);
  const theme = safeTheme(opts.theme);
  const pal = PALETTES[theme];

  const seg = walkResult.wallSegments.find((s) => s.id === wallItem.id);
  if (!seg) {
    return unavailableSvg(`Parede ${wallItem.order} ainda sem comprimento medido.`, opts);
  }
  const heightMm = resolveWallHeightMm(session, wallItem);
  if (heightMm == null) {
    return unavailableSvg(
      `Parede ${wallItem.order}: sem pé-direito ainda (nem próprio, nem o padrão do ambiente).`,
      opts
    );
  }
  const lengthMm = seg.mm;

  const model = buildProElevationModel(session, wallItem);
  const drop = model.drop
    ? {
        startMm: model.drop.start,
        endMm: model.drop.end,
        depthMm: model.drop.depth,
        topMm: model.drop.top ?? heightMm,
        bottomMm: model.drop.bottom ?? heightMm - model.drop.depth,
      }
    : null;
  const drawn = model.items.filter((item) => item.drawable);
  const bounds = {
    minX: Math.min(0, ...drawn.map((i) => i.x0 ?? 0)),
    minY: Math.min(0, ...drawn.map((i) => i.y0 ?? 0)),
    maxX: Math.max(lengthMm, ...drawn.map((i) => i.x1 ?? 0)),
    maxY: Math.max(heightMm, ...drawn.map((i) => i.y1 ?? 0)),
    width: 0,
    height: 0,
  };
  bounds.width = bounds.maxX - bounds.minX;
  bounds.height = bounds.maxY - bounds.minY;
  const titleH = 48;
  const pad = 44;
  const t = fitTransform(bounds, W, H - titleH, pad);
  const shiftedT = { ...t, padTop: t.padTop + titleH };
  const P = (/** @type {number} */ x, /** @type {number} */ y) => toSvg({ x, y }, shiftedT);

  // Contorno: piso→topo esquerdo→(degrau do rebaixo, se houver)→topo direito→piso.
  /** @type {{x:number,y:number}[]} */
  const outlinePts = [
    { x: 0, y: 0 },
    { x: 0, y: heightMm },
  ];
  const ceilingDrops = model.drops.filter((d) => d.top != null && Math.abs(d.top - heightMm) < 0.5);
  const breaks = [...new Set([0, lengthMm, ...ceilingDrops.flatMap((d) => [d.start, d.end])])]
    .filter((x) => x >= 0 && x <= lengthMm)
    .sort((a, b) => a - b);
  for (let i = 0; i < breaks.length - 1; i++) {
    const a = breaks[i],
      b = breaks[i + 1],
      mid = (a + b) / 2;
    const ceiling = Math.min(
      heightMm,
      ...ceilingDrops
        .filter((d) => mid > d.start && mid < d.end && d.bottom != null)
        .map((d) => Number(d.bottom))
    );
    outlinePts.push({ x: a, y: ceiling }, { x: b, y: ceiling });
  }
  outlinePts.push({ x: lengthMm, y: heightMm });
  outlinePts.push({ x: lengthMm, y: 0 });
  const outline = outlinePts
    .filter((p, i) => i === 0 || p.x !== outlinePts[i - 1].x || p.y !== outlinePts[i - 1].y)
    .map((p) => P(p.x, p.y))
    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(' ');

  // Draw only measured extents; older rodapés without positions remain in the table.
  let baseboardMark = '';
  const b = wallItem.baseboard;
  if (b?.startMeasureId && b.endMeasureId) {
    let start = resolveMm(session, b.startMeasureId);
    let end = resolveMm(session, b.endMeasureId);
    if (!b.position3d) ({ start, end } = frontSpan(b, start, end, lengthMm));
    let baseZ = 0;
    if (b.position3d) {
      const size = wallDetailBoxSize(wallItem, 'baseboard', session.measures);
      const box = resolveWallPosition(
        b.position3d,
        size,
        { length: lengthMm, height: heightMm },
        session.measures
      );
      start = box.base.x;
      end = start != null && size.width != null ? start + size.width : null;
      baseZ = box.base.y ?? NaN;
    }
    const height = resolveMm(session, b.heightMeasureId);
    if (
      start != null &&
      end != null &&
      height != null &&
      end > start &&
      height > 0 &&
      height + baseZ <= heightMm &&
      baseZ >= 0
    ) {
      // A revisão continua sinalizando um trecho que ultrapassa a parede,
      // mas a elevação mostra a parte fisicamente desenhável. Antes este
      // caso descartava o rodapé inteiro, inclusive a faixa válida no piso.
      const visibleStart = Math.max(0, start);
      const visibleEnd = Math.min(lengthMm, end);
      if (visibleEnd > visibleStart) {
        const clipped = visibleStart !== start || visibleEnd !== end;
        // Door openings interrupt the measured run at floor level.
        let runs = [[visibleStart, visibleEnd]];
        for (const opening of walkResult.openings.filter(
          (o) => o.hostWallId === wallItem.id && o.typeId === 'door'
        )) {
          if (opening.positioned3d) {
            const doorBase = opening.point3d?.y;
            const doorHeight = opening.dimsMm.height;
            if (
              doorBase == null ||
              doorHeight == null ||
              doorBase >= baseZ + height ||
              doorBase + doorHeight <= baseZ
            )
              continue;
          }
          const left = opening.offsetMm;
          const width = opening.dimsMm.width;
          if (left == null || width == null) continue;
          const right = left + width;
          runs = runs.flatMap(([a, z]) =>
            right <= a || left >= z
              ? [[a, z]]
              : [
                  [a, Math.max(a, left)],
                  [Math.min(z, right), z],
                ].filter(([x, y]) => y > x)
          );
        }
        baseboardMark = runs
          .map(([a, z]) => {
            const top = P(a, baseZ + height);
            const color = pal.baseboard;
            const endLabel = clipped
              ? `fim informado ${fmtMm(end)}; desenhado até ${fmtMm(visibleEnd)} (ultrapassa a parede)`
              : `fim ${fmtMm(z)}`;
            return `<rect class="pev-baseboard"${clipped ? ' data-baseboard-clipped="true"' : ''} x="${top.x.toFixed(1)}" y="${top.y.toFixed(1)}" width="${((z - a) * shiftedT.scale).toFixed(1)}" height="${(height * shiftedT.scale).toFixed(1)}" fill="${color}" fill-opacity="0.58" stroke="${color}" stroke-width="1.5"${clipped ? ' stroke-dasharray="4 2"' : ''}><title>Rodapé: início ${escapeXml(fmtMm(visibleStart))}, ${escapeXml(endLabel)}, altura ${escapeXml(fmtMm(height))}</title></rect>`;
          })
          .join('');
      }
    }
  }

  const openingRects = model.items
    .filter((o) => o.drawable)
    .map((o) => {
      if (o.x0 == null || o.x1 == null || o.y0 == null || o.y1 == null) return '';
      if (o.point) {
        const at = P(o.x0, o.y0);
        const index = model.items.indexOf(o) + 1;
        return (
          '<g data-elevation-element="' +
          escapeXml(o.id) +
          '"' +
          (opts.interactive
            ? ' tabindex="0" role="button" aria-label="Abrir coleta de ' + escapeXml(o.label) + '"'
            : '') +
          '>' +
          (opts.interactive
            ? `<path class="pev-hit-target" d="M${(at.x - 44).toFixed(1)},${(at.y - 44).toFixed(1)}h88v88h-88Z" fill="transparent"/>`
            : '') +
          '<circle class="pev-point" cx="' +
          at.x.toFixed(1) +
          '" cy="' +
          at.y.toFixed(1) +
          '" r="5" fill="' +
          drawingColor(o.typeId, opts.theme) +
          '" stroke="' +
          pal.wallStroke +
          '"><title>' +
          escapeXml(o.label + ' — ' + o.details.join('; ')) +
          '</title></circle><text x="' +
          (at.x + 7).toFixed(1) +
          '" y="' +
          (at.y - 5).toFixed(1) +
          '" class="pev-element-label">' +
          index +
          '</text></g>'
        );
      }
      const top = P(o.x0, o.y1);
      const color = drawingColor(o.typeId, opts.theme);
      const w = (o.x1 - o.x0) * shiftedT.scale;
      const h = (o.y1 - o.y0) * shiftedT.scale;
      const hitW = Math.max(w, 88);
      const hitH = Math.max(h, 88);
      const hitX = top.x + w / 2 - hitW / 2;
      const hitY = top.y + h / 2 - hitH / 2;
      const hitPath = opts.interactive
        ? `<path class="pev-hit-target" d="M${hitX.toFixed(1)},${hitY.toFixed(1)}h${hitW.toFixed(1)}v${hitH.toFixed(1)}h-${hitW.toFixed(1)}Z" fill="transparent"/>`
        : '';
      return `<g data-elevation-element="${escapeXml(o.id)}" ${opts.interactive ? `tabindex="0" role="button" aria-label="Abrir coleta de ${escapeXml(o.label)}"` : ''}>${hitPath}<rect x="${top.x.toFixed(1)}" y="${top.y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" class="pev-opening" style="stroke:${color};${o.issues.length ? 'stroke-dasharray:5 3;' : ''}"><title>${escapeXml(o.label)} — ${escapeXml(o.details.join('; '))}</title></rect><text x="${(top.x + 3).toFixed(1)}" y="${(top.y - 4).toFixed(1)}" class="pev-element-label">${model.items.indexOf(o) + 1}${o.issues.length ? ' !' : ''}</text></g>`;
    });
  let dropMark = '';
  if (drop) {
    const top = P(drop.startMm, drop.topMm);
    dropMark = `<rect x="${top.x.toFixed(1)}" y="${top.y.toFixed(1)}" width="${((drop.endMm - drop.startMm) * shiftedT.scale).toFixed(1)}" height="${(drop.depthMm * shiftedT.scale).toFixed(1)}" class="pev-drop"><title>Rebaixo de gesso: largura ${escapeXml(fmtMm(drop.endMm - drop.startMm))}, queda do teto ${escapeXml(fmtMm(drop.depthMm))}, piso à face inferior ${escapeXml(fmtMm(drop.bottomMm))}</title></rect><text x="${(top.x + 3).toFixed(1)}" y="${(top.y - 4).toFixed(1)}" class="pev-element-label">Gesso</text>`;
  }
  const sharedMarks = model.shared
    .map((c) => {
      const top = P(c.start, c.top),
        source = c.source;
      const color = drawingColor(source.typeId, opts.theme);
      return (
        '<g data-shared-source="' +
        escapeXml(source.key) +
        '"' +
        (opts.interactive
          ? ' data-shared-edit="' +
            escapeXml(source.editMeasureId) +
            '" tabindex="0" role="button" aria-label="Editar ' +
            escapeXml(source.label) +
            ' compartilhado"'
          : '') +
        '><rect class="pev-shared" x="' +
        top.x.toFixed(1) +
        '" y="' +
        top.y.toFixed(1) +
        '" width="' +
        ((c.end - c.start) * shiftedT.scale).toFixed(1) +
        '" height="' +
        ((c.top - c.bottom) * shiftedT.scale).toFixed(1) +
        '" fill="' +
        color +
        '" fill-opacity="0.4" stroke="' +
        color +
        '" stroke-width="2"><title>' +
        escapeXml(
          source.label +
            (c.projected
              ? ' · projeção frontal do volume medido; posição Z preservada'
              : ' · mesmo cadastro, outra superfície')
        ) +
        '</title></rect><text x="' +
        (top.x + 3).toFixed(1) +
        '" y="' +
        (top.y + 12).toFixed(1) +
        '" class="pev-element-label">' +
        (c.projected ? '◦' : '↗') +
        '</text></g>'
      );
    })
    .join('');
  const lines = (
    opts.includeLegend === false
      ? []
      : [
          ...model.notices,
          ...model.items.flatMap((o, index) => [
            index +
              1 +
              '. ' +
              o.label +
              (o.missing.length
                ? ' — falta medir: ' + o.missing.join(', ')
                : ' — ' + o.details.join('; ')),
            ...o.issues.map((issue) => 'Conferir ' + o.label + ': ' + issue),
          ]),
        ]
  ).flatMap((line) => wrapLegendLine(line, Math.max(28, Math.floor((W - 24) / 8))));
  const totalH = H + (lines.length ? 12 + lines.length * 20 : 0);
  const legend = lines
    .map(
      (line, index) =>
        `<text x="12" y="${H + 16 + index * 20}" class="pev-legend">${escapeXml(line)}</text>`
    )
    .join('');

  // Prumo: linha de referência anotada e amplificada — nunca inclina o
  // contorno de fato (mantém "visualização gerada", não análise estrutural).
  let plumbMark = '';
  if (wallItem.plumb) {
    const deltaMm = resolveMm(session, wallItem.plumb.deltaMeasureId);
    const refHeightMm = resolveMm(session, wallItem.plumb.heightMeasureId);
    if (deltaMm != null && refHeightMm != null && refHeightMm > 0 && refHeightMm <= heightMm) {
      const base = P(0, 0);
      const top = P(Math.min(lengthMm, Math.abs(deltaMm) * PLUMB_AMPLIFY), refHeightMm);
      plumbMark = `<line x1="${base.x.toFixed(1)}" y1="${base.y.toFixed(1)}" x2="${top.x.toFixed(1)}" y2="${top.y.toFixed(1)}" class="pev-plumb"/>
  <text x="${top.x.toFixed(1)}" y="${(top.y - 6).toFixed(1)}" class="pev-plumb-label">Delta x ${escapeXml(fmtMm(deltaMm))} (${PLUMB_AMPLIFY}× ampliado)</text>`;
    }
  }

  return `<svg data-drawing-theme="${theme}" data-review-drawing="front" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${totalH}" width="100%" role="img" aria-label="Elevação Parede ${wallItem.order}: ${escapeXml(fmtMm(lengthMm))} × ${escapeXml(fmtMm(heightMm))}">
  <style>
    [data-drawing-theme="${theme}"] .pev-element-label { fill: ${pal.title}; font: 600 11px "Segoe UI", system-ui, sans-serif; paint-order: stroke; stroke: ${pal.bg}; stroke-width: 3px; }
    [data-drawing-theme="${theme}"] .pev-legend { fill: ${pal.title}; font: 14px "Segoe UI", system-ui, sans-serif; }
    [data-drawing-theme="${theme}"] .pev-drop { fill: ${drawingColor('ceiling', theme)}; fill-opacity: 0.65; stroke: ${drawingColor('ceiling', theme)}; stroke-width: 2; }
    [data-drawing-theme="${theme}"] .pev-bg { fill: ${pal.bg}; }
    [data-drawing-theme="${theme}"] .pev-wall { fill: ${pal.wall}; stroke: ${pal.wallStroke}; stroke-width: 2.5; stroke-linejoin: round; }
    [data-drawing-theme="${theme}"] .pev-title { fill: ${pal.title}; font: 600 15px "Segoe UI", system-ui, sans-serif; }
    [data-drawing-theme="${theme}"] .pev-opening { fill: ${pal.opening}; stroke-width: 2; }
    [data-drawing-theme="${theme}"] .pev-plumb { stroke: ${pal.plumb}; stroke-width: 2; stroke-dasharray: 3 3; }
    [data-drawing-theme="${theme}"] .pev-plumb-label { fill: ${pal.plumbLabel}; font: 600 10px "Segoe UI", system-ui, sans-serif; text-anchor: end; }
  </style>
  <rect class="pev-bg" width="${W}" height="${totalH}" rx="10"/>
  <text class="pev-title" x="${W / 2}" y="16" text-anchor="middle">Parede ${wallItem.order} · ${escapeXml(fmtMm(lengthMm))} × ${escapeXml(fmtMm(heightMm))}</text>
  <text x="${W / 2}" y="33" text-anchor="middle" fill="${pal.title}" font-size="11">Vista de frente · interior · X → · Y ↑</text>
  <circle cx="${P(0, 0).x}" cy="${P(0, 0).y}" r="3" fill="${pal.title}"/>
  <text x="${P(0, 0).x}" y="${P(0, 0).y + 26}" text-anchor="start" fill="${pal.title}" font-size="10">0 · esquerda / piso</text>
  <text x="${P(lengthMm, 0).x}" y="${P(lengthMm, 0).y + (P(lengthMm, 0).x - P(0, 0).x < 165 ? 38 : 26)}" text-anchor="end" fill="${pal.title}" font-size="10">direita</text>
  <polygon class="pev-wall" points="${outline}"/>
  ${surfaceContextLabels(
    'front',
    [P(lengthMm / 2, 0), P(lengthMm / 2, heightMm / 2), P(lengthMm / 2, heightMm)],
    theme
  )}
  ${dropMark}
  ${baseboardMark}
  ${sharedMarks}
  ${openingRects.join('\n  ')}
  ${plumbMark}
  ${legend}
</svg>`;
}

export const CATALOG_PROFILE_EMPTY_REASON =
  'Vista de perfil: falta profundidade (Z) ou altura medida neste projeto.';

export const CATALOG_FRONT_EMPTY_REASON =
  'Vista frontal: falta comprimento e altura medidos neste projeto.';

/**
 * Pé-direito para desenhos da Revisão: padrão Pro, depois malha de teto do catálogo.
 * Não inventa mm.
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {number|null}
 */
export function resolveReviewCeilingHeightMm(session) {
  const measures = session?.measures || {};
  const preferred = [
    'pro_ceiling_height_default',
    'ceiling_center',
    'ceiling_corner_1',
    'ceiling_corner_3',
  ];
  for (const id of preferred) {
    const m = publishableMeasure(session, id);
    if (m?.asBuiltMm != null && Number.isFinite(m.asBuiltMm) && m.asBuiltMm > 0) {
      return m.asBuiltMm;
    }
  }
  for (const id of Object.keys(measures)) {
    if (!String(id).startsWith('ceiling_')) continue;
    if (/sampling|note|slope|drop/i.test(id)) continue;
    const m = publishableMeasure(session, id);
    if (m?.asBuiltMm != null && Number.isFinite(m.asBuiltMm) && m.asBuiltMm > 0) {
      return m.asBuiltMm;
    }
  }
  return null;
}

/**
 * Envelope L×H×Z para desenhos da Revisão (projeto focado ou cômodo).
 * Altura do cômodo vem da malha de teto se o alvo não tiver a própria.
 * @param {import('./session.js').Session|null|undefined} session
 */
export function resolveReviewDrawingEnvelope(session) {
  const env = resolveProjectEnvelope(session);
  if (env.heightMm != null) return env;
  return { ...env, heightMm: resolveReviewCeilingHeightMm(session) };
}

/**
 * @typedef {{
 *   baseboardHeightMm?: number|null,
 *   baseboardProjectionMm?: number|null,
 *   widthStations?: { key: string, stepId?: string, mm: number, minMm?: number|null }[],
 *   heightStations?: { key: string, stepId?: string, mm: number, minMm?: number|null }[],
 *   diagonals?: { d1Mm?: number|null, d2Mm?: number|null }|null,
 *   plumb?: { maxMm: number, direction?: string, effectiveHeightMm?: number|null }|null,
 *   datumRegistered?: boolean,
 *   fidelityMode?: 'scale'|'schematic',
 *   electricalPoints?: { index: number, label: string, stepId?: string, xMm: number, yMm: number, widthMm?: number|null, heightMm?: number|null, functionLabel?: string|null }[],
 *   openings?: { index: number, label: string, xMm: number, yMm: number, widthMm: number, heightMm: number }[],
 *   obstacles?: { index: number, label: string, xMm: number, yMm: number, widthMm: number, heightMm: number, projectionMm?: number|null }[],
 * }} CatalogFrontElements
 */

function svgDimLineH(x1, x2, y, label, strokeColor, textColor, bgFill) {
  const xa = Math.min(x1, x2);
  const xb = Math.max(x1, x2);
  const xm = (xa + xb) / 2;
  return `<g class="pev-dim">
    <line x1="${xa.toFixed(1)}" y1="${y.toFixed(1)}" x2="${xb.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${strokeColor}" stroke-width="1.2"/>
    <line x1="${xa.toFixed(1)}" y1="${(y - 3.5).toFixed(1)}" x2="${xa.toFixed(1)}" y2="${(y + 3.5).toFixed(1)}" stroke="${strokeColor}" stroke-width="1.3"/>
    <line x1="${xb.toFixed(1)}" y1="${(y - 3.5).toFixed(1)}" x2="${xb.toFixed(1)}" y2="${(y + 3.5).toFixed(1)}" stroke="${strokeColor}" stroke-width="1.3"/>
    <text x="${xm.toFixed(1)}" y="${(y - 3.5).toFixed(1)}" text-anchor="middle" fill="${textColor}" stroke="${bgFill}" stroke-width="3" paint-order="stroke fill" font-size="9.5" font-weight="600" font-family="Segoe UI,system-ui,sans-serif">${escapeXml(label)}</text>
  </g>`;
}

function svgDimLineV(x, y1, y2, label, strokeColor, textColor, bgFill) {
  const ya = Math.min(y1, y2);
  const yb = Math.max(y1, y2);
  const ym = (ya + yb) / 2;
  return `<g class="pev-dim">
    <line x1="${x.toFixed(1)}" y1="${ya.toFixed(1)}" x2="${x.toFixed(1)}" y2="${yb.toFixed(1)}" stroke="${strokeColor}" stroke-width="1.2"/>
    <line x1="${(x - 3.5).toFixed(1)}" y1="${ya.toFixed(1)}" x2="${(x + 3.5).toFixed(1)}" y2="${ya.toFixed(1)}" stroke="${strokeColor}" stroke-width="1.3"/>
    <line x1="${(x - 3.5).toFixed(1)}" y1="${yb.toFixed(1)}" x2="${(x + 3.5).toFixed(1)}" y2="${yb.toFixed(1)}" stroke="${strokeColor}" stroke-width="1.3"/>
    <text x="${x.toFixed(1)}" y="${ym.toFixed(1)}" transform="rotate(-90 ${x.toFixed(1)} ${ym.toFixed(1)})" dy="-4" text-anchor="middle" fill="${textColor}" stroke="${bgFill}" stroke-width="3" paint-order="stroke fill" font-size="9.5" font-weight="600" font-family="Segoe UI,system-ui,sans-serif">${escapeXml(label)}</text>
  </g>`;
}

/**
 * Elevação frontal ortográfica automaticamente cotada (§20):
 * Representa limites, larguras por estação, alturas por estação, rodapé, pontos elétricos
 * (sem inventar altura quando ausente), obstáculos, diagonais, datum e distinção explícita
 * entre Croqui Esquemático e Desenho à Escala.
 * @param {{ n?: number, mm: number|null, label?: string }} slot
 * @param {number|null} heightMm
 * @param {{ width?: number, height?: number, theme?: 'dark'|'sun', note?: string, elements?: CatalogFrontElements|null }} [opts]
 */
export function generateCatalogWallElevationSvg(slot, heightMm, opts = {}) {
  const n = slot?.n ?? 0;
  const title = slot?.label || `Parede ${n || '?'}`;
  if (slot?.mm == null) {
    return unavailableSvg(`${title}: falta comprimento medido.`, opts);
  }
  if (heightMm == null) {
    return unavailableSvg(`${title}: falta altura medida.`, opts);
  }
  const W = safeDim(opts.width, 480);
  const H = safeDim(opts.height, 362);
  const theme = safeTheme(opts.theme);
  const pal = PALETTES[theme];
  const lengthMm = slot.mm;
  const els = opts.elements || null;
  const elecPts = Array.isArray(els?.electricalPoints) ? els.electricalPoints : [];
  const openings = Array.isArray(els?.openings) ? els.openings : [];
  const obstacles = Array.isArray(els?.obstacles) ? els.obstacles : [];
  const wStations = Array.isArray(els?.widthStations) ? els.widthStations : [];
  const hStations = Array.isArray(els?.heightStations) ? els.heightStations : [];
  const fidelity = els?.fidelityMode === 'scale' ? 'scale' : 'schematic';
  const bbHeight =
    typeof els?.baseboardHeightMm === 'number' &&
    Number.isFinite(els.baseboardHeightMm) &&
    els.baseboardHeightMm > 0
      ? els.baseboardHeightMm
      : null;

  const maxW = Math.max(
    lengthMm,
    ...wStations.map((s) => s.mm),
    ...elecPts.map((pt) => pt.xMm + (pt.widthMm != null && pt.widthMm > 0 ? pt.widthMm / 2 : 0)),
    ...openings.map((op) => op.xMm + op.widthMm),
    ...obstacles.map((ob) => ob.xMm + ob.widthMm)
  );
  const maxH = Math.max(
    heightMm,
    ...hStations.map((s) => s.mm),
    ...elecPts.map((pt) => pt.yMm + (pt.heightMm != null && pt.heightMm > 0 ? pt.heightMm / 2 : 0)),
    ...openings.map((op) => op.yMm + op.heightMm),
    ...obstacles.map((ob) => ob.yMm + ob.heightMm)
  );
  const bounds = {
    minX: 0,
    minY: 0,
    maxX: maxW,
    maxY: maxH,
    width: maxW,
    height: maxH,
  };
  const titleH = 66;
  const pad = 60;
  const t = fitTransform(bounds, W, H - titleH, pad);
  const shiftedT = { ...t, padTop: t.padTop + titleH };
  const P = (/** @type {number} */ x, /** @type {number} */ y) => toSvg({ x, y }, shiftedT);

  const wBot = wStations.find((s) => s.key === 'baixo')?.mm ?? lengthMm;
  const wTop = wStations.find((s) => s.key === 'alto')?.mm ?? wBot;
  const topDeltaHalf = fidelity === 'scale' ? Math.max(0, (wTop - wBot) / 2) : 0;
  const outlinePts = [
    P(0, 0),
    P(-topDeltaHalf, heightMm),
    P(wBot + topDeltaHalf, heightMm),
    P(wBot, 0),
  ];
  const outline = outlinePts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  const bbColor = drawingColor('baseboard', theme);
  const openingColor = drawingColor('window', theme);
  const obstacleColor = drawingColor('structure', theme);
  const elecColor = drawingColor('electrical', theme);
  const dimStroke = theme === 'dark' ? '#94a3b8' : '#475569';

  const fmtDetail = (/** @type {number} */ mm) =>
    mm.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  const bbProjection = els?.baseboardProjectionMm;
  const bbLabel =
    bbHeight == null
      ? ''
      : `Rodapé: altura máx. ${fmtDetail(bbHeight)} mm${bbProjection != null ? ` · projeção ${fmtDetail(bbProjection)} mm` : ''}`;
  const baseboardSvg =
    bbHeight != null
      ? (() => {
          const top = P(0, Math.min(bbHeight, heightMm));
          const w = Math.max(1, wBot * shiftedT.scale);
          const h = Math.max(2, Math.min(bbHeight, heightMm) * shiftedT.scale);
          return `<g data-front-baseboard="1"><title>${escapeXml(bbLabel)}</title>
            <rect x="${top.x.toFixed(1)}" y="${top.y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${bbColor}" fill-opacity="0.28" stroke="${bbColor}" stroke-width="1.5"/>
          </g>`;
        })()
      : '';

  const openingRects = openings
    .map((op) => {
      const top = P(op.xMm, op.yMm + op.heightMm);
      const w = Math.max(4, op.widthMm * shiftedT.scale);
      const h = Math.max(4, op.heightMm * shiftedT.scale);
      const center = P(op.xMm + op.widthMm / 2, op.yMm + op.heightMm / 2);
      return `<g data-front-opening="${op.index}"><rect x="${top.x.toFixed(1)}" y="${top.y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${openingColor}" fill-opacity="0.22" stroke="${openingColor}" stroke-width="2"/><text x="${center.x.toFixed(1)}" y="${(center.y + 4).toFixed(1)}" text-anchor="middle" fill="${pal.title}" font-size="10" font-weight="600">${escapeXml(op.label)} (${Math.round(op.widthMm)}×${Math.round(op.heightMm)})</text></g>`;
    })
    .join('');

  const obstacleRects = obstacles
    .map((ob) => {
      const top = P(ob.xMm, ob.yMm + opSafeH(ob));
      const w = Math.max(4, ob.widthMm * shiftedT.scale);
      const h = Math.max(4, ob.heightMm * shiftedT.scale);
      const center = P(ob.xMm + ob.widthMm / 2, ob.yMm + ob.heightMm / 2);
      return `<g data-front-obstacle="${ob.index}"><rect x="${top.x.toFixed(1)}" y="${top.y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${obstacleColor}" fill-opacity="0.26" stroke="${obstacleColor}" stroke-width="2" stroke-dasharray="4 2"/><text x="${center.x.toFixed(1)}" y="${(center.y + 4).toFixed(1)}" text-anchor="middle" fill="${pal.title}" font-size="10" font-weight="600">${escapeXml(ob.label)}</text></g>`;
    })
    .join('');

  function opSafeH(ob) {
    return ob.heightMm;
  }

  // §15.2 / §20: NUNCA inventar 120 mm quando apenas largura do espelho foi medida!
  const sortedForCallouts = [...elecPts].sort((a, b) => a.xMm - b.xMm);
  const electricalDetails = sortedForCallouts.map((pt) => {
    const size =
      pt.widthMm != null && pt.widthMm > 0 && pt.heightMm != null && pt.heightMm > 0
        ? ` · Espelho ${fmtDetail(pt.widthMm)} × ${fmtDetail(pt.heightMm)} mm`
        : '';
    return `${pt.label}${pt.functionLabel ? ` · ${pt.functionLabel}` : ''} · X ${fmtDetail(pt.xMm)} / Y ${fmtDetail(pt.yMm)} mm${size}`;
  });
  const p00 = P(0, 0);
  const pW0 = P(wBot, 0);
  const p0H = P(0, heightMm);
  const pWH = P(wBot, heightMm);
  const wallCenter = P(wBot / 2, heightMm / 2);
  const elecSvg = sortedForCallouts
    .map((pt, idx) => {
      const c = P(pt.xMm, pt.yMm);
      const wMm = pt.widthMm != null && pt.widthMm > 0 ? pt.widthMm : null;
      const hMm = pt.heightMm != null && pt.heightMm > 0 ? pt.heightMm : null;
      const shape =
        wMm != null && hMm != null
          ? (() => {
              const w = Math.max(8, wMm * shiftedT.scale);
              const h = Math.max(10, hMm * shiftedT.scale);
              return `<rect x="${(c.x - w / 2).toFixed(1)}" y="${(c.y - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${elecColor}" fill-opacity="0.32" stroke="${elecColor}" stroke-width="2"/>`;
            })()
          : `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="6" fill="${elecColor}" fill-opacity="0.32" stroke="${elecColor}" stroke-width="2"/><line x1="${(c.x - 8).toFixed(1)}" y1="${c.y.toFixed(1)}" x2="${(c.x + 8).toFixed(1)}" y2="${c.y.toFixed(1)}" stroke="${elecColor}" stroke-width="1.4"/><line x1="${c.x.toFixed(1)}" y1="${(c.y - 8).toFixed(1)}" x2="${c.x.toFixed(1)}" y2="${(c.y + 8).toFixed(1)}" stroke="${elecColor}" stroke-width="1.4"/>`;
      const upDist = idx % 2 === 0 ? 14 : 26;
      const downDist = idx % 2 === 0 ? 18 : 30;
      const flipDown = c.y - upDist < p0H.y + 8;
      let labelY = flipDown ? c.y + downDist : c.y - upDist;
      if (Math.abs(c.x - wallCenter.x) < 34 && Math.abs(labelY - wallCenter.y) < 14) {
        labelY += labelY <= wallCenter.y ? -15 : 15;
      }
      const leaderY1 = flipDown ? c.y + 5 : c.y - 5;
      const leaderY2 = flipDown ? labelY - 8 : labelY + 2;
      const leader = `<line x1="${c.x.toFixed(1)}" y1="${leaderY1.toFixed(1)}" x2="${c.x.toFixed(1)}" y2="${leaderY2.toFixed(1)}" stroke="${elecColor}" stroke-width="1"/>`;
      const stepAttr = pt.stepId ? ` data-step-id="${escapeXml(pt.stepId)}"` : '';
      return `<g data-front-electrical="${pt.index}"${stepAttr}><title>${escapeXml(electricalDetails[idx])}</title>${shape}${leader}<text x="${c.x.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" fill="${pal.title}" stroke="${pal.bg}" stroke-width="3" paint-order="stroke fill" font-size="10" font-weight="700" font-family="Segoe UI,system-ui,sans-serif">${escapeXml(pt.label)}</text></g>`;
    })
    .join('');
  const dimLines = [
    svgDimLineH(
      p00.x,
      pW0.x,
      p00.y + 36,
      `L mín. ${fmtMm(lengthMm)}`,
      dimStroke,
      pal.title,
      pal.bg
    ),
    svgDimLineV(
      p00.x - 18,
      p0H.y,
      p00.y,
      `H mín. ${fmtMm(heightMm)}`,
      dimStroke,
      pal.title,
      pal.bg
    ),
  ];

  const details = [
    wStations.length
      ? `Larguras · ${wStations.map((st) => `${st.key} ${fmtDetail(st.mm)}`).join(' / ')} mm`
      : '',
    hStations.length
      ? `Alturas · ${hStations.map((st) => `${st.key} ${fmtDetail(st.mm)}`).join(' / ')} mm`
      : '',
    ...electricalDetails,
    bbLabel,
  ];
  if (sortedForCallouts.length === 2) {
    const [left, right] = sortedForCallouts;
    const separation = right.xMm - left.xMm;
    const edgeGap =
      left.widthMm != null && left.widthMm > 0 && right.widthMm != null && right.widthMm > 0
        ? separation - (left.widthMm + right.widthMm) / 2
        : null;
    details.push(
      `Centros ${left.label}–${right.label}: ${fmtDetail(separation)} mm em X${edgeGap != null ? ` · Entre bordas: ${fmtDetail(edgeGap)} mm` : ''}`
    );
  }

  const diagSvg =
    els?.diagonals && (els.diagonals.d1Mm != null || els.diagonals.d2Mm != null)
      ? `<g class="pev-diagonals" stroke="${dimStroke}" stroke-dasharray="5 4" stroke-width="1">
          ${els.diagonals.d1Mm != null ? `<line x1="${p00.x.toFixed(1)}" y1="${p00.y.toFixed(1)}" x2="${pWH.x.toFixed(1)}" y2="${pWH.y.toFixed(1)}"/>` : ''}
          ${els.diagonals.d2Mm != null ? `<line x1="${pW0.x.toFixed(1)}" y1="${pW0.y.toFixed(1)}" x2="${p0H.x.toFixed(1)}" y2="${p0H.y.toFixed(1)}"/>` : ''}
        </g>`
      : '';

  // Marcador explícito do Datum e sentido dos eixos (§9.2 / §20.1)
  const datumOriginLabel = els?.datumRegistered
    ? 'Datum (0,0) NPA'
    : 'Origem convencionada (datum n/reg.)';
  const datumSvg = `<g class="pev-datum" transform="translate(${p00.x.toFixed(1)}, ${p00.y.toFixed(1)})">
    <circle r="3.5" fill="${pal.plumb}"/>
    <path d="M0,-20 V0 H20 M-2.5,-16.5 L0,-20 L2.5,-16.5 M16.5,-2.5 L20,0 L16.5,2.5" fill="none" stroke="${pal.plumb}" stroke-width="1.5" stroke-linejoin="round"/>
    <text x="5" y="-15" fill="${pal.plumb}" font-size="8.5" font-weight="700" font-family="Segoe UI,system-ui,sans-serif">+Y</text>
    <text x="23" y="3" fill="${pal.plumb}" font-size="8.5" font-weight="700" font-family="Segoe UI,system-ui,sans-serif">+X</text>
    <title>${escapeXml(datumOriginLabel)}</title>
  </g>`;

  const fidelityBadge =
    fidelity === 'scale'
      ? 'DESENHO À ESCALA (geometria verificada)'
      : 'CROQUI ESQUEMÁTICO · Encaixe retangular ainda não verificado';
  const titleDimensions = fidelity === 'scale' ? ` · ${fmtMm(lengthMm)} × ${fmtMm(heightMm)}` : '';
  const plumbBadge = els?.plumb
    ? ` · Desaprumo máx. ${els.plumb.maxMm} mm (${els.plumb.direction === 'in' ? 'avanço +Z' : els.plumb.direction === 'out' ? 'recuo −Z' : 'direção n/d'})`
    : '';
  const note = opts.note ?? `${datumOriginLabel}${plumbBadge}`;
  const detailLines = [...details.filter(Boolean), note].flatMap((line) =>
    wrapLegendLine(line, Math.max(24, Math.floor((W - 32) / 5.9)))
  );
  const totalHeight = H + 13 + detailLines.length * 15;
  return `<svg data-drawing-theme="${theme}" data-catalog-front="1" data-fidelity-mode="${fidelity}" data-review-drawing="front" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${totalHeight}" width="100%" role="img" aria-label="Elevação frontal ${escapeXml(title + titleDimensions)} (${escapeXml(fidelityBadge)})">
  <style>
    [data-drawing-theme="${theme}"] .pev-bg { fill: ${pal.bg}; }
    [data-drawing-theme="${theme}"] .pev-wall { fill: ${pal.wall}; stroke: ${pal.wallStroke}; stroke-width: 2.5; stroke-linejoin: round; }
    [data-drawing-theme="${theme}"] .pev-title { fill: ${pal.title}; font: 600 14.5px "Segoe UI", system-ui, sans-serif; }
    [data-drawing-theme="${theme}"] .pev-legend { fill: ${pal.title}; font: 9.6px "Segoe UI", system-ui, sans-serif; }
  </style>
  <rect class="pev-bg" width="${W}" height="${totalHeight}" rx="10"/>
  <text class="pev-title" x="${W / 2}" y="17" text-anchor="middle">${escapeXml(title + titleDimensions)}</text>
  <text x="${W / 2}" y="33" text-anchor="middle" fill="${pal.plumb}" font-size="10" font-weight="700" font-family="Segoe UI,system-ui,sans-serif">${escapeXml(fidelityBadge)}</text>
  <polygon class="pev-wall" points="${outline}"/>
  ${diagSvg}
  ${baseboardSvg}
  ${openingRects}
  ${obstacleRects}
  ${elecSvg}
  ${dimLines.join('\n  ')}
  ${datumSvg}
  ${surfaceContextLabels(
    'front',
    [P(wBot / 2, 0), P(wBot / 2, heightMm / 2), P(wBot / 2, heightMm)],
    theme
  )}
  <line x1="12" y1="${H + 3}" x2="${W - 12}" y2="${H + 3}" stroke="${dimStroke}" stroke-opacity="0.4"/>
  ${detailLines.map((line, idx) => `<text x="14" y="${H + 17 + idx * 15}" class="pev-legend">${escapeXml(line)}</text>`).join('')}
</svg>`;
}

/**
 * Vista de perfil do catálogo / projeto focado: Y = altura, Z = profundidade medida.
 * Não inventa hospedagem de vão.
 * @param {{ heightMm: number|null, depthMm: number|null, label?: string }} env
 * @param {{ width?: number, height?: number, theme?: 'dark'|'sun' }} [opts]
 */
export function generateCatalogProfileSvg(env, opts = {}) {
  const title = env?.label || 'Perfil';
  if (env?.heightMm == null) {
    return unavailableSvg(`${title}: falta altura medida.`, opts);
  }
  if (env?.depthMm == null) {
    return unavailableSvg(CATALOG_PROFILE_EMPTY_REASON, opts);
  }
  const W = safeDim(opts.width, 380);
  const H = safeDim(opts.height, 260);
  const theme = safeTheme(opts.theme);
  const pal = PALETTES[theme];
  const heightMm = env.heightMm;
  const depthMm = env.depthMm;
  const bounds = {
    minX: 0,
    minY: 0,
    maxX: depthMm,
    maxY: heightMm,
    width: depthMm,
    height: heightMm,
  };
  const titleH = 48;
  const pad = 44;
  const t = fitTransform(bounds, W, H - titleH, pad);
  const shiftedT = { ...t, padTop: t.padTop + titleH };
  const P = (/** @type {number} */ z, /** @type {number} */ y) => toSvg({ x: z, y }, shiftedT);
  const outline = [P(0, 0), P(0, heightMm), P(depthMm, heightMm), P(depthMm, 0)]
    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(' ');
  const face = [P(0, 0), P(0, heightMm)];
  return `<svg data-drawing-theme="${theme}" data-profile-elevation="1" data-review-drawing="profile" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H + 16}" width="100%" role="img" aria-label="Vista de perfil ${escapeXml(title)}: ${escapeXml(fmtMm(heightMm))} × ${escapeXml(fmtMm(depthMm))}">
  <style>
    [data-drawing-theme="${theme}"] .pev-bg { fill: ${pal.bg}; }
    [data-drawing-theme="${theme}"] .pev-title { fill: ${pal.title}; font: 600 15px "Segoe UI", system-ui, sans-serif; }
    [data-drawing-theme="${theme}"] .pev-wall { fill: ${pal.wall}; stroke: ${pal.wallStroke}; stroke-width: 2.5; stroke-linejoin: round; }
  </style>
  <rect class="pev-bg" width="${W}" height="${H + 16}" rx="10"/>
  <text class="pev-title" x="${W / 2}" y="16" text-anchor="middle">${escapeXml(title)} · perfil · ${escapeXml(fmtMm(heightMm))} × ${escapeXml(fmtMm(depthMm))}</text>
  <text x="${W / 2}" y="33" text-anchor="middle" fill="${pal.title}" font-size="11">Vista de perfil · interior · Z → (para o cômodo) · Y ↑</text>
  <polygon class="pev-wall" points="${outline}"/>
  <line x1="${face[0].x.toFixed(1)}" y1="${face[0].y.toFixed(1)}" x2="${face[1].x.toFixed(1)}" y2="${face[1].y.toFixed(1)}" stroke="${pal.wallStroke}" stroke-width="3"/>
  ${surfaceContextLabels(
    'profile',
    [P(depthMm / 2, 0), P(0, heightMm / 2), P(depthMm / 2, heightMm)],
    theme
  )}
</svg>`;
}

/**
 * Vista de perfil (corte): Y = altura, Z = profundidade a partir da face.
 * Só desenha profundidade medida (projeção de rebaixo ou peça com Z/depth).
 * @param {import('./session.js').Session} session
 * @param {import('./proSequence.js').ProWallItem} wallItem
 * @param {import('./proSequence.js').ProWalkResult} walkResult
 * @param {{ width?: number, height?: number, theme?: 'dark'|'sun' }} [opts]
 */
export function generateProWallProfileSvg(session, wallItem, walkResult, opts = {}) {
  session = withPublicationMeasures(session);
  const W = safeDim(opts.width, 380);
  const H = safeDim(opts.height, 260);
  const theme = safeTheme(opts.theme);
  const pal = PALETTES[theme];
  const seg = walkResult.wallSegments.find((s) => s.id === wallItem.id);
  if (!seg) {
    return unavailableSvg(`Parede ${wallItem.order} ainda sem comprimento medido.`, opts);
  }
  const heightMm = resolveWallHeightMm(session, wallItem);
  if (heightMm == null) {
    return unavailableSvg(
      `Parede ${wallItem.order}: sem pé-direito ainda (nem próprio, nem o padrão do ambiente).`,
      opts
    );
  }
  const lengthMm = seg.mm;
  const model = buildProElevationModel(session, wallItem);
  /** @type {{ id: string, label: string, typeId: string, z0: number, z1: number, y0: number, y1: number }[]} */
  const volumes = [];
  if (model.drop?.projection != null && model.drop.projection > 0 && model.drop.bottom != null) {
    const z0 = model.drop.y != null && Number.isFinite(model.drop.y) ? model.drop.y : 0;
    volumes.push({
      id: `${wallItem.id}-drop`,
      label: 'Rebaixo de gesso',
      typeId: 'ceiling',
      z0,
      z1: z0 + model.drop.projection,
      y0: model.drop.bottom,
      y1: model.drop.top ?? heightMm,
    });
  }
  for (const item of session.proSequence || []) {
    if (item.kind !== 'opening' || item.hostWallId !== wallItem.id) continue;
    const size = openingBoxSize(item, session.measures);
    let z0 = 0;
    /** @type {number|null} */
    let y0 = null;
    /** @type {number|null} */
    let y1 = null;
    const depth = size.depth;
    if (item.position3d) {
      const box = resolveWallPosition(
        item.position3d,
        size,
        { length: lengthMm, height: heightMm },
        session.measures
      );
      if (box.base.z != null && Number.isFinite(box.base.z)) z0 = box.base.z;
      y0 = box.base.y;
      y1 = y0 != null && size.height != null ? y0 + size.height : null;
    }
    if (depth == null || depth <= 0 || y0 == null || y1 == null) continue;
    volumes.push({
      id: item.id,
      label: (item.typeId || 'vão') + ' ' + (item.order || ''),
      typeId: item.typeId || 'opening',
      z0,
      z1: z0 + depth,
      y0,
      y1,
    });
  }
  const segs = walkResult.wallSegments;
  const idx = segs.findIndex((s) => s.id === wallItem.id);
  const nextSeg =
    idx >= 0 ? segs[idx + 1] || (walkResult.closed && segs.length > 1 ? segs[0] : null) : null;
  const roomDepthMm = nextSeg && nextSegmentPerpendicular(seg, nextSeg) ? nextSeg.mm : null;
  const maxZ = Math.max(0, ...volumes.map((v) => v.z1), roomDepthMm ?? 0);
  if (!(maxZ > 0)) {
    return unavailableSvg(CATALOG_PROFILE_EMPTY_REASON, opts);
  }
  const viewZ = Math.max(maxZ, 120);
  const bounds = { minX: 0, minY: 0, maxX: viewZ, maxY: heightMm, width: viewZ, height: heightMm };
  const titleH = 48;
  const pad = 44;
  const t = fitTransform(bounds, W, H - titleH, pad);
  const shiftedT = { ...t, padTop: t.padTop + titleH };
  const P = (/** @type {number} */ z, /** @type {number} */ y) => toSvg({ x: z, y }, shiftedT);
  const face = [P(0, 0), P(0, heightMm)];
  const roomSlice =
    roomDepthMm != null && roomDepthMm > 0
      ? `<polygon class="pev-wall" points="${[
          P(0, 0),
          P(0, heightMm),
          P(roomDepthMm, heightMm),
          P(roomDepthMm, 0),
        ]
          .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
          .join(' ')}"/>`
      : '';
  const volumeRects = volumes
    .map((v) => {
      const top = P(v.z0, v.y1);
      const w = Math.max(1, (v.z1 - v.z0) * shiftedT.scale);
      const h = Math.max(1, (v.y1 - v.y0) * shiftedT.scale);
      const color = drawingColor(v.typeId, theme);
      return `<g data-profile-element="${escapeXml(v.id)}"><rect class="pev-opening" x="${top.x.toFixed(1)}" y="${top.y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" style="stroke:${color};fill:${color};fill-opacity:0.35"><title>${escapeXml(v.label)}</title></rect></g>`;
    })
    .join('');
  return `<svg data-drawing-theme="${theme}" data-profile-elevation="1" data-review-drawing="profile" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H + 8}" width="100%" role="img" aria-label="Vista de perfil Parede ${wallItem.order}: ${escapeXml(fmtMm(heightMm))} de altura">
  <style>
    [data-drawing-theme="${theme}"] .pev-bg { fill: ${pal.bg}; }
    [data-drawing-theme="${theme}"] .pev-title { fill: ${pal.title}; font: 600 15px "Segoe UI", system-ui, sans-serif; }
    [data-drawing-theme="${theme}"] .pev-legend { fill: ${pal.title}; font: 12px "Segoe UI", system-ui, sans-serif; }
    [data-drawing-theme="${theme}"] .pev-opening { stroke-width: 2; }
    [data-drawing-theme="${theme}"] .pev-wall { fill: ${pal.wall}; stroke: ${pal.wallStroke}; stroke-width: 2; }
  </style>
  <rect class="pev-bg" width="${W}" height="${H + 8}" rx="10"/>
  <text class="pev-title" x="${W / 2}" y="16" text-anchor="middle">Parede ${wallItem.order} · perfil · ${escapeXml(fmtMm(heightMm))}</text>
  <text x="${W / 2}" y="33" text-anchor="middle" fill="${pal.title}" font-size="11">Vista de perfil · interior · Z → (para o cômodo) · Y ↑</text>
  ${roomSlice}
  <line x1="${face[0].x.toFixed(1)}" y1="${face[0].y.toFixed(1)}" x2="${face[1].x.toFixed(1)}" y2="${face[1].y.toFixed(1)}" stroke="${pal.wallStroke}" stroke-width="3"/>
  ${surfaceContextLabels(
    'profile',
    [P(Math.max(viewZ, 1) / 2, 0), P(0, heightMm / 2), P(Math.max(viewZ, 1) / 2, heightMm)],
    theme
  )}
  ${volumeRects}
</svg>`;
}

/**
 * O segmento seguinte só vira profundidade do perfil quando o giro é perpendicular.
 * @param {{ heading?: number }|null|undefined} seg
 * @param {{ heading?: number, mm?: number }|null|undefined} nextSeg
 */
function nextSegmentPerpendicular(seg, nextSeg) {
  if (
    !seg ||
    !nextSeg ||
    typeof seg.heading !== 'number' ||
    typeof nextSeg.heading !== 'number' ||
    !Number.isFinite(seg.heading) ||
    !Number.isFinite(nextSeg.heading)
  )
    return false;
  let delta = nextSeg.heading - seg.heading;
  delta = ((delta % 360) + 360) % 360;
  if (delta > 180) delta -= 360;
  return Math.abs(Math.abs(delta) - 90) < 0.51;
}

/** @param {import('./session.js').Session|null|undefined} session */
export function listCatalogElevationSlots(session) {
  return listWallSlots(session);
}

/**
 * Perfil lateral esquemático (Y × Z) para parede/painel sobreposto quando não há cavidade,
 * mas existem interferências em Z medidas (rodapé, desaprumo, circulação frontal, obstáculos).
 * Evita inventar planta horizontal (ex.: 2420 × 12 mm) e representa Z na vista correta (§14, §21.2).
 * @param {import('./session.js').Session|null|undefined} session
 * @param {{ width?: number, height?: number, theme?: 'dark'|'sun' }} [opts]
 * @returns {string|null}
 */
export function generateWallInterferenceProfileSvg(session, opts = {}) {
  if (!session) return null;
  const project = activeSurveyProject(session);
  if (!project || project.kind !== 'wall') return null;
  const env = resolveReviewDrawingEnvelope(session);
  if (env.heightMm == null || env.depthMm != null) return null;
  const els = /** @type {CatalogFrontElements|null} */ (listFocusedProjectFrontElements(session));
  const clearEntry = publishableMeasure(session, projectMeasureId(project, 'clearance_front'));
  const clearMinMm =
    clearEntry && clearEntry.status === 'ok' && !clearEntry.needsRecollect
      ? (clearEntry.minMm ?? clearEntry.asBuiltMm ?? null)
      : null;
  const bbProj = els?.baseboardProjectionMm ?? null;
  const bbHeight = els?.baseboardHeightMm ?? 70;
  const plumbMax = els?.plumb?.maxMm ?? null;
  const plumbDir = els?.plumb?.direction || 'unknown';
  const maxObsProj = Math.max(
    0,
    ...(els?.obstacles || []).map((o) => (typeof o.projectionMm === 'number' ? o.projectionMm : 0))
  );

  if (bbProj == null && plumbMax == null && clearMinMm == null && !(maxObsProj > 0)) {
    return null;
  }

  const W = safeDim(opts.width, 480);
  const H = safeDim(opts.height, 275);
  const theme = safeTheme(opts.theme);
  const pal = PALETTES[theme];
  const dimStroke = theme === 'dark' ? '#94a3b8' : '#475569';
  const bbColor = drawingColor('baseboard', theme);
  const clearColor = theme === 'dark' ? '#38bdf8' : '#0284c7';

  const padL = 62;
  const padR = 28;
  const topY = 56;
  const botY = H - 36;
  const wallX = padL + 28;
  const spanY = botY - topY;
  const heightMm = env.heightMm;

  const yToSvg = (/** @type {number} */ yMm) =>
    botY - (Math.max(0, Math.min(heightMm, yMm)) / heightMm) * spanY;

  // Escala esquemática horizontal para tornar visíveis projeções milimétricas ao lado da zona frontal
  const zoneWidthPx = W - wallX - padR;
  const parts = [];

  // Face teórica a prumo (Z = 0)
  parts.push(
    `<line x1="${wallX}" y1="${topY}" x2="${wallX}" y2="${botY}" stroke="${pal.wallStroke}" stroke-width="3"/>`
  );
  parts.push(
    `<line x1="${wallX - 18}" y1="${botY}" x2="${W - padR}" y2="${botY}" stroke="${dimStroke}" stroke-width="1.5"/>`
  );
  parts.push(
    svgDimLineV(wallX - 24, topY, botY, `H mín: ${fmtMm(heightMm)}`, dimStroke, pal.title, pal.bg)
  );

  if (plumbMax != null && plumbMax > 0) {
    const dxPx = Math.min(48, Math.max(12, plumbMax * 1.1));
    const leanX = plumbDir === 'out' ? wallX - dxPx : wallX + dxPx;
    parts.push(
      `<line x1="${wallX}" y1="${botY}" x2="${leanX.toFixed(1)}" y2="${topY}" stroke="${pal.plumb}" stroke-width="2" stroke-dasharray="4 3"/>`
    );
    const dirLabel =
      plumbDir === 'in' ? 'avanço +Z' : plumbDir === 'out' ? 'recuo −Z' : 'direção não registrada';
    const plumbTxtMm = String(plumbMax).replace('.', ',');
    parts.push(
      `<text x="${(Math.max(wallX, leanX) + 6).toFixed(1)}" y="${topY + 13}" fill="${pal.plumbLabel}" font-size="9.5" font-weight="600" font-family="Segoe UI,system-ui,sans-serif">Desaprumo máx. ${escapeXml(plumbTxtMm)} mm (${escapeXml(dirLabel)})</text>`
    );
    if (els?.plumb?.effectiveHeightMm == null) {
      parts.push(
        `<text x="${(Math.max(wallX, leanX) + 6).toFixed(1)}" y="${topY + 25}" fill="${pal.plumbLabel}" font-size="7.8" font-style="italic" font-family="Segoe UI,system-ui,sans-serif">Representação esquemática sem escala vertical de vão (H efetivo não informado)</text>`
      );
    }
  }

  if (bbProj != null && bbProj > 0) {
    const bbTopY = Math.min(botY - 12, yToSvg(bbHeight));
    const bbW = Math.min(42, Math.max(14, bbProj * 1.6));
    const bbProjTxt = String(bbProj).replace('.', ',');
    parts.push(
      `<rect x="${wallX}" y="${bbTopY.toFixed(1)}" width="${bbW.toFixed(1)}" height="${(botY - bbTopY).toFixed(1)}" fill="${bbColor}" fill-opacity="0.34" stroke="${bbColor}" stroke-width="1.5"/>`
    );
    parts.push(
      `<text x="${(wallX + bbW + 6).toFixed(1)}" y="${(botY - 5).toFixed(1)}" fill="${bbColor}" font-size="9.5" font-weight="600" font-family="Segoe UI,system-ui,sans-serif">Rodapé: H ${Math.round(bbHeight)} × proj. ${escapeXml(bbProjTxt)} mm</text>`
    );
  }

  if (clearMinMm != null && clearMinMm > 0) {
    const clearX = wallX + zoneWidthPx * 0.85;
    const midY = (topY + botY) / 2;
    parts.push(
      `<line x1="${clearX.toFixed(1)}" y1="${(topY + 18).toFixed(1)}" x2="${clearX.toFixed(1)}" y2="${botY}" stroke="${clearColor}" stroke-width="1.5" stroke-dasharray="5 3"/>`
    );
    parts.push(
      svgDimLineH(
        wallX,
        clearX,
        midY,
        `Espaço livre Z mín.: ${fmtMm(clearMinMm)}`,
        clearColor,
        pal.title,
        pal.bg
      )
    );
  }

  return `<svg data-drawing-theme="${theme}" data-profile-elevation="1" data-schematic-z-profile="1" data-review-drawing="profile" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Perfil lateral esquemático de interferências Z: ${escapeXml(project.name)}">
  <style>
    [data-drawing-theme="${theme}"] .pev-bg { fill: ${pal.bg}; }
    [data-drawing-theme="${theme}"] .pev-title { fill: ${pal.title}; font: 600 14px "Segoe UI", system-ui, sans-serif; }
  </style>
  <rect class="pev-bg" width="${W}" height="${H}" rx="10"/>
  <text class="pev-title" x="${W / 2}" y="17" text-anchor="middle">${escapeXml(project.name)} · Perfil esquemático Y × Z</text>
  <text x="${W / 2}" y="33" text-anchor="middle" fill="${pal.plumb}" font-size="10" font-weight="700" font-family="Segoe UI,system-ui,sans-serif">CROQUI ESQUEMÁTICO · Face Z=0 · Interferências e circulação frontal</text>
  ${parts.join('\n  ')}
  <text x="12" y="${H - 10}" fill="${pal.title}" font-size="9.5" font-family="Segoe UI,system-ui,sans-serif">Planta horizontal dispensada (sem cavidade); cotas em Z representadas em perfil vertical.</text>
</svg>`;
}

/**
 * Seleção inteligente de vistas aplicáveis segundo a tipologia do levantamento (§21).
 * @param {import('./session.js').Session|null|undefined} session
 * @param {{ theme?: 'dark'|'sun', measureSteps?: { id: string, title?: string, kind?: string }[] }} [opts]
 */
export function selectViewsForSession(session, opts = {}) {
  const theme = safeTheme(opts.theme);
  const project = session ? activeSurveyProject(session) : null;
  const kind = project?.kind || 'room';
  const focused = Boolean(session && isFocusedProject(session));
  const proWalls =
    !session || focused ? [] : (session.proSequence || []).filter((it) => it.kind === 'wall');
  const env = resolveReviewDrawingEnvelope(session);
  const heightMm = env.heightMm ?? resolveReviewCeilingHeightMm(session);
  const flatness = analyzeFlatnessGrid(session);

  /** @type {{ id: string, role: 'primary'|'secondary'|'dispensed', title: string, applicable: boolean, reason: string, svg: string|null }[]} */
  const views = [];

  // 1. Elevação frontal (principal em parede, nicho, cortina, persiana, pia)
  if (session && focused && kind !== 'room') {
    const ok = env.lengthMm != null && heightMm != null;
    views.push({
      id: 'front_elevation',
      role: 'primary',
      title: 'Elevação frontal cotada',
      applicable: ok,
      reason: ok ? 'Vista principal da tipologia selecionada.' : CATALOG_FRONT_EMPTY_REASON,
      svg: ok
        ? generateCatalogWallElevationSvg({ n: 1, mm: env.lengthMm, label: env.label }, heightMm, {
            theme,
            elements: /** @type {CatalogFrontElements|null} */ (
              listFocusedProjectFrontElements(session)
            ),
          })
        : null,
    });
  } else if (session && proWalls.length) {
    const walk = walkProSequence(session);
    const withH = proWalls.filter((w) => resolveWallHeightMm(session, w) != null);
    views.push({
      id: 'front_elevation',
      role: 'secondary',
      title: 'Elevações frontais por parede',
      applicable: withH.length > 0,
      reason:
        withH.length > 0
          ? `${withH.length} parede(s) com pé-direito medido.`
          : 'Falta pé-direito medido para elevar as paredes.',
      svg:
        withH.length > 0
          ? withH.map((w) => generateProWallElevationSvg(session, w, walk, { theme })).join('\n')
          : null,
    });
  } else {
    const slots = listCatalogElevationSlots(session).filter((s) => s.mm != null);
    const ok = slots.length > 0 && heightMm != null;
    views.push({
      id: 'front_elevation',
      role: 'secondary',
      title: 'Elevações frontais',
      applicable: ok,
      reason: ok ? `${slots.length} parede(s) elevada(s).` : CATALOG_FRONT_EMPTY_REASON,
      svg: ok
        ? slots.map((s) => generateCatalogWallElevationSvg(s, heightMm, { theme })).join('\n')
        : null,
    });
  }

  // 2. Mapa de desvios de planicidade (§11 / §21.2)
  if (kind === 'wall' || kind === 'niche' || flatness.measuredCount > 0) {
    const hasFlat = Boolean(flatness.evaluated);
    views.push({
      id: 'flatness_heatmap',
      role: 'secondary',
      title: 'Mapa de desvios da superfície (planicidade)',
      applicable: hasFlat,
      reason: hasFlat
        ? `Completude da malha: ${flatness.measuredCount}/${flatness.totalCells} pontos (${flatness.completenessPct}%).`
        : 'Malha 3×3 de planicidade / régua não coletada nesta etapa.',
      svg: flatness.measuredCount > 0 ? generateFlatnessHeatmapSvg(flatness, { theme }) : null,
    });
  }

  // 3. Planta horizontal (§14 / §21.2)
  const layout = !proWalls.length ? buildFloorPlanLayout(session) : null;
  if (kind === 'wall' && env.depthMm == null) {
    views.push({
      id: 'floor_plan',
      role: 'dispensed',
      title: 'Planta horizontal',
      applicable: false,
      reason:
        'Parede ou painel sobreposto sem profundidade de cavidade: planta horizontal dispensada para evitar retângulo degenerado (projeção de rodapé não é profundidade de planta).',
      svg: null,
    });
  } else if (kind === 'curtain' || kind === 'blind') {
    const hasRecess = env.depthMm != null;
    views.push({
      id: 'floor_plan',
      role: hasRecess ? 'secondary' : 'dispensed',
      title: 'Planta horizontal do cortineiro/vão',
      applicable: Boolean(hasRecess && layout?.ok),
      reason: hasRecess
        ? 'Detalhe em planta do cortineiro/afastamento.'
        : 'Sem cortineiro/rebaixo em planta aplicável.',
      svg: null,
    });
  } else {
    const planOk = proWalls.length > 0 || Boolean(layout?.ok);
    const failReason = layout && !layout.ok ? layout.reason : CATALOG_PROFILE_EMPTY_REASON;
    views.push({
      id: 'floor_plan',
      role: kind === 'room' || kind === 'sink' ? 'primary' : 'secondary',
      title: 'Planta horizontal',
      applicable: planOk,
      reason: planOk ? 'Geometria em planta disponível.' : failReason,
      svg: null,
    });
  }

  // 4. Vista de perfil / corte lateral (Y × Z)
  const interferenceProfile = generateWallInterferenceProfileSvg(session, { theme });
  if (session && proWalls.length > 0) {
    const walk = walkProSequence(session);
    const withH = proWalls.filter((w) => resolveWallHeightMm(session, w) != null);
    const svgs = withH
      .map((w) => generateProWallProfileSvg(session, w, walk, { theme }))
      .filter((svg) => !svg.includes('data-floor-plan-unavailable'));
    views.push({
      id: 'profile_elevation',
      role: 'secondary',
      title: 'Corte / perfil lateral (Y × Z)',
      applicable: svgs.length > 0,
      reason:
        svgs.length > 0 ? 'Perfil lateral com profundidade medida.' : CATALOG_PROFILE_EMPTY_REASON,
      svg: svgs.length > 0 ? svgs.join('\n') : null,
    });
  } else if (env.heightMm != null && env.depthMm != null) {
    views.push({
      id: 'profile_elevation',
      role: 'secondary',
      title: 'Corte / perfil lateral (Y × Z)',
      applicable: true,
      reason: 'Perfil lateral com altura e profundidade medidas.',
      svg: generateCatalogProfileSvg(env, { theme }),
    });
  } else if (interferenceProfile) {
    views.push({
      id: 'profile_elevation',
      role: 'secondary',
      title: 'Perfil lateral esquemático de interferências (Y × Z)',
      applicable: true,
      reason: 'Representa projeção do rodapé, desaprumo e espaço livre frontal em Z.',
      svg: interferenceProfile,
    });
  } else {
    views.push({
      id: 'profile_elevation',
      role: 'dispensed',
      title: 'Vista de perfil (Y × Z)',
      applicable: false,
      reason: CATALOG_PROFILE_EMPTY_REASON,
      svg: null,
    });
  }

  return {
    typology: kind,
    focused,
    views,
  };
}

/** @param {string} text @param {number} max */
function wrapLegendLine(text, max) {
  const lines = [''];
  for (const word of text.split(' ')) {
    const last = lines.length - 1;
    if (lines[last] && lines[last].length + word.length + 1 > max) lines.push(word);
    else lines[last] += (lines[last] ? ' ' : '') + word;
  }
  return lines;
}
