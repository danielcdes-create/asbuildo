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
import { resolveWallHeightMm, resolveMm } from './proSequence.js';
import { listWallSlots } from './perimeter.js';
import { resolveProjectEnvelope } from './floorPlanLayout.js';
import { publishableMeasure, withPublicationMeasures } from './measureAvailability.js';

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
  const titleH = 43;
  const pad = 28;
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
          '><circle class="pev-point" cx="' +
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
      return `<g data-elevation-element="${escapeXml(o.id)}" ${opts.interactive ? `tabindex="0" role="button" aria-label="Abrir coleta de ${escapeXml(o.label)}"` : ''}><rect x="${top.x.toFixed(1)}" y="${top.y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" class="pev-opening" style="stroke:${color};${o.issues.length ? 'stroke-dasharray:5 3;' : ''}"><title>${escapeXml(o.label)} — ${escapeXml(o.details.join('; '))}</title></rect><text x="${(top.x + 3).toFixed(1)}" y="${(top.y - 4).toFixed(1)}" class="pev-element-label">${model.items.indexOf(o) + 1}${o.issues.length ? ' !' : ''}</text></g>`;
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
  <text x="${top.x.toFixed(1)}" y="${(top.y - 6).toFixed(1)}" class="pev-plumb-label">Δx ${escapeXml(fmtMm(deltaMm))} (${PLUMB_AMPLIFY}× ampliado)</text>`;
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
  <text x="${P(0, 0).x}" y="${P(0, 0).y + 15}" text-anchor="start" fill="${pal.title}" font-size="10">0 · esquerda / piso</text>
  <text x="${P(lengthMm, 0).x}" y="${P(lengthMm, 0).y + 15}" text-anchor="end" fill="${pal.title}" font-size="10">direita</text>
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
 *   electricalPoints?: { index: number, label: string, xMm: number, yMm: number, widthMm?: number|null, heightMm?: number|null, functionLabel?: string|null }[],
 *   openings?: { index: number, label: string, xMm: number, yMm: number, widthMm: number, heightMm: number }[],
 *   obstacles?: { index: number, label: string, xMm: number, yMm: number, widthMm: number, heightMm: number, projectionMm?: number|null }[],
 * }} CatalogFrontElements
 */

/**
 * Elevação frontal de uma parede do catálogo (Guiado/Lista) ou projeto focado:
 * retângulo comprimento × pé-direito, mais elementos posicionados em X/Y quando medidos.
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
  const W = safeDim(opts.width, 380);
  const H = safeDim(opts.height, 260);
  const theme = safeTheme(opts.theme);
  const pal = PALETTES[theme];
  const lengthMm = slot.mm;
  const els = opts.elements || null;
  const elecPts = Array.isArray(els?.electricalPoints) ? els.electricalPoints : [];
  const openings = Array.isArray(els?.openings) ? els.openings : [];
  const obstacles = Array.isArray(els?.obstacles) ? els.obstacles : [];
  const bbHeight =
    typeof els?.baseboardHeightMm === 'number' &&
    Number.isFinite(els.baseboardHeightMm) &&
    els.baseboardHeightMm > 0
      ? els.baseboardHeightMm
      : null;

  const extraMaxX = Math.max(
    lengthMm,
    ...elecPts.map((pt) => pt.xMm + (pt.widthMm != null && pt.widthMm > 0 ? pt.widthMm / 2 : 0)),
    ...openings.map((op) => op.xMm + op.widthMm),
    ...obstacles.map((ob) => ob.xMm + ob.widthMm)
  );
  const extraMaxY = Math.max(
    heightMm,
    ...elecPts.map((pt) => pt.yMm + (pt.heightMm != null && pt.heightMm > 0 ? pt.heightMm / 2 : 0)),
    ...openings.map((op) => op.yMm + op.heightMm),
    ...obstacles.map((ob) => ob.yMm + ob.heightMm)
  );
  const bounds = {
    minX: 0,
    minY: 0,
    maxX: extraMaxX,
    maxY: extraMaxY,
    width: extraMaxX,
    height: extraMaxY,
  };
  const titleH = 43;
  const pad = 28;
  const t = fitTransform(bounds, W, H - titleH, pad);
  const shiftedT = { ...t, padTop: t.padTop + titleH };
  const P = (/** @type {number} */ x, /** @type {number} */ y) => toSvg({ x, y }, shiftedT);
  const outline = [P(0, 0), P(0, heightMm), P(lengthMm, heightMm), P(lengthMm, 0)]
    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(' ');

  const bbColor = drawingColor('baseboard', theme);
  const openingColor = drawingColor('window', theme);
  const obstacleColor = drawingColor('structure', theme);
  const elecColor = drawingColor('electrical', theme);

  const baseboardSvg =
    bbHeight != null
      ? (() => {
          const top = P(0, Math.min(bbHeight, heightMm));
          const w = Math.max(1, lengthMm * shiftedT.scale);
          const h = Math.max(2, Math.min(bbHeight, heightMm) * shiftedT.scale);
          return `<rect data-front-baseboard="1" x="${top.x.toFixed(1)}" y="${top.y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${bbColor}" fill-opacity="0.28" stroke="${bbColor}" stroke-width="1.5"/>`;
        })()
      : '';

  const openingRects = openings
    .map((op) => {
      const top = P(op.xMm, op.yMm + op.heightMm);
      const w = Math.max(4, op.widthMm * shiftedT.scale);
      const h = Math.max(4, op.heightMm * shiftedT.scale);
      const center = P(op.xMm + op.widthMm / 2, op.yMm + op.heightMm / 2);
      return `<g data-front-opening="${op.index}"><rect x="${top.x.toFixed(1)}" y="${top.y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${openingColor}" fill-opacity="0.22" stroke="${openingColor}" stroke-width="2"/><text x="${center.x.toFixed(1)}" y="${(center.y + 4).toFixed(1)}" text-anchor="middle" fill="${pal.title}" font-size="10" font-weight="600">${escapeXml(op.label)}</text></g>`;
    })
    .join('');

  const obstacleRects = obstacles
    .map((ob) => {
      const top = P(ob.xMm, ob.yMm + ob.heightMm);
      const w = Math.max(4, ob.widthMm * shiftedT.scale);
      const h = Math.max(4, ob.heightMm * shiftedT.scale);
      const center = P(ob.xMm + ob.widthMm / 2, ob.yMm + ob.heightMm / 2);
      return `<g data-front-obstacle="${ob.index}"><rect x="${top.x.toFixed(1)}" y="${top.y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${obstacleColor}" fill-opacity="0.26" stroke="${obstacleColor}" stroke-width="2" stroke-dasharray="4 2"/><text x="${center.x.toFixed(1)}" y="${(center.y + 4).toFixed(1)}" text-anchor="middle" fill="${pal.title}" font-size="10" font-weight="600">${escapeXml(ob.label)}</text></g>`;
    })
    .join('');

  const elecSvg = elecPts
    .map((pt) => {
      const c = P(pt.xMm, pt.yMm);
      const wMm = pt.widthMm != null && pt.widthMm > 0 ? pt.widthMm : null;
      const hMm = pt.heightMm != null && pt.heightMm > 0 ? pt.heightMm : wMm != null ? 120 : null;
      const shape =
        wMm != null && hMm != null
          ? (() => {
              const w = Math.max(8, wMm * shiftedT.scale);
              const h = Math.max(10, hMm * shiftedT.scale);
              return `<rect x="${(c.x - w / 2).toFixed(1)}" y="${(c.y - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${elecColor}" fill-opacity="0.32" stroke="${elecColor}" stroke-width="2"/>`;
            })()
          : `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="6" fill="${elecColor}" fill-opacity="0.32" stroke="${elecColor}" stroke-width="2"/><line x1="${(c.x - 8).toFixed(1)}" y1="${c.y.toFixed(1)}" x2="${(c.x + 8).toFixed(1)}" y2="${c.y.toFixed(1)}" stroke="${elecColor}" stroke-width="1.4"/><line x1="${c.x.toFixed(1)}" y1="${(c.y - 8).toFixed(1)}" x2="${c.x.toFixed(1)}" y2="${(c.y + 8).toFixed(1)}" stroke="${elecColor}" stroke-width="1.4"/>`;
      return `<g data-front-electrical="${pt.index}">${shape}<text x="${c.x.toFixed(1)}" y="${(c.y - 10).toFixed(1)}" text-anchor="middle" fill="${pal.title}" font-size="10" font-weight="600">${escapeXml(pt.label)} (${Math.round(pt.xMm)};${Math.round(pt.yMm)})</text></g>`;
    })
    .join('');

  const note =
    opts.note ?? 'Vãos não posicionados: o guia não registra qual parede hospeda porta/janela.';
  return `<svg data-drawing-theme="${theme}" data-catalog-front="1" data-review-drawing="front" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H + 28}" width="100%" role="img" aria-label="Vista frontal ${escapeXml(title)}: ${escapeXml(fmtMm(lengthMm))} × ${escapeXml(fmtMm(heightMm))}">
  <style>
    [data-drawing-theme="${theme}"] .pev-bg { fill: ${pal.bg}; }
    [data-drawing-theme="${theme}"] .pev-wall { fill: ${pal.wall}; stroke: ${pal.wallStroke}; stroke-width: 2.5; stroke-linejoin: round; }
    [data-drawing-theme="${theme}"] .pev-title { fill: ${pal.title}; font: 600 15px "Segoe UI", system-ui, sans-serif; }
    [data-drawing-theme="${theme}"] .pev-legend { fill: ${pal.title}; font: 12px "Segoe UI", system-ui, sans-serif; }
  </style>
  <rect class="pev-bg" width="${W}" height="${H + 28}" rx="10"/>
  <text class="pev-title" x="${W / 2}" y="16" text-anchor="middle">${escapeXml(title)} · ${escapeXml(fmtMm(lengthMm))} × ${escapeXml(fmtMm(heightMm))}</text>
  <text x="${W / 2}" y="33" text-anchor="middle" fill="${pal.title}" font-size="11">Vista de frente · interior · X → · Y ↑</text>
  <polygon class="pev-wall" points="${outline}"/>
  ${baseboardSvg}
  ${openingRects}
  ${obstacleRects}
  ${elecSvg}
  ${surfaceContextLabels(
    'front',
    [P(lengthMm / 2, 0), P(lengthMm / 2, heightMm / 2), P(lengthMm / 2, heightMm)],
    theme
  )}
  <text x="12" y="${H + 16}" class="pev-legend">${escapeXml(note)}</text>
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
  const titleH = 43;
  const pad = 28;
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
  const titleH = 43;
  const pad = 28;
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
