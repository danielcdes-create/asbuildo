// @ts-check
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

import { toSvg, fitTransform, escapeXml, fmtMm, unavailableSvg } from './floorPlanView.js';
import { buildProElevationModel } from './proElevationModel.js';
import { resolveWallPosition, wallDetailBoxSize } from './wallPosition.js';
import { resolveWallHeightMm, resolveMm } from './proSequence.js';

/** @type {Record<string, string>} */
const TYPE_COLOR = {
  door: '#3ecf8e',
  window: '#3d9cf0',
  niche: '#f0b93d',
  curtain: '#c98af0',
  sink: '#48b9b1',
  counter: '#e6ad61',
};
/** @type {Record<string, string>} */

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
    wall: '#243044',
    wallStroke: '#e8eef6',
    title: '#e8eef6',
    opening: 'rgba(255, 255, 255, 0.08)',
    plumb: '#e0703d',
    plumbLabel: '#e0703d',
    baseboard: '#3ecf8e',
    baseboardWarn: '#f0b93d',
  },
  sun: {
    bg: '#ffffff',
    wall: '#f4f4f4',
    wallStroke: '#0a0a0a',
    title: '#0a0a0a',
    opening: 'rgba(0, 82, 204, 0.08)',
    plumb: '#b30000',
    plumbLabel: '#b30000',
    baseboard: '#087f3e',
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
  const W = opts.width || 380;
  const H = opts.height || 260;
  const pal = PALETTES[opts.theme || 'dark'];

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
  const titleH = 26;
  const pad = 20;
  const t = fitTransform(bounds, W, H - titleH, pad);
  const shiftedT = { ...t, padTop: t.padTop + titleH };
  const P = (/** @type {number} */ x, /** @type {number} */ y) => toSvg({ x, y }, shiftedT);

  // Contorno: piso→topo esquerdo→(degrau do rebaixo, se houver)→topo direito→piso.
  /** @type {{x:number,y:number}[]} */
  const outlinePts = [
    { x: 0, y: 0 },
    { x: 0, y: heightMm },
  ];
  if (drop && drop.topMm === heightMm) {
    outlinePts.push({ x: drop.startMm, y: heightMm });
    outlinePts.push({ x: drop.startMm, y: drop.bottomMm });
    outlinePts.push({ x: drop.endMm, y: heightMm - drop.depthMm });
    outlinePts.push({ x: drop.endMm, y: heightMm });
  }
  outlinePts.push({ x: lengthMm, y: heightMm });
  outlinePts.push({ x: lengthMm, y: 0 });
  const outline = outlinePts
    .map((p) => P(p.x, p.y))
    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(' ');

  // Draw only measured extents; older rodapés without positions remain in the table.
  let baseboardMark = '';
  const b = wallItem.baseboard;
  if (b?.startMeasureId && b.endMeasureId) {
    let start = resolveMm(session, b.startMeasureId);
    let end = resolveMm(session, b.endMeasureId);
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
            const color = clipped ? pal.baseboardWarn : pal.baseboard;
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
          '" r="5" fill="#48b9b1" stroke="' +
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
      const color = o.issues.length ? pal.plumb : TYPE_COLOR[o.typeId] || pal.wallStroke;
      const w = (o.x1 - o.x0) * shiftedT.scale;
      const h = (o.y1 - o.y0) * shiftedT.scale;
      return `<g data-elevation-element="${escapeXml(o.id)}" ${opts.interactive ? `tabindex="0" role="button" aria-label="Abrir coleta de ${escapeXml(o.label)}"` : ''}><rect x="${top.x.toFixed(1)}" y="${top.y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" class="pev-opening" style="stroke:${color};${o.issues.length ? 'stroke-dasharray:5 3;' : ''}"><title>${escapeXml(o.label)} — ${escapeXml(o.details.join('; '))}</title></rect><text x="${(top.x + 3).toFixed(1)}" y="${(top.y - 4).toFixed(1)}" class="pev-element-label">${model.items.indexOf(o) + 1}${o.issues.length ? ' !' : ''}</text></g>`;
    });
  let dropMark = '';
  if (drop) {
    const top = P(drop.startMm, drop.topMm);
    dropMark = `<rect x="${top.x.toFixed(1)}" y="${top.y.toFixed(1)}" width="${((drop.endMm - drop.startMm) * shiftedT.scale).toFixed(1)}" height="${(drop.depthMm * shiftedT.scale).toFixed(1)}" class="pev-drop"><title>Rebaixo de gesso: largura ${escapeXml(fmtMm(drop.endMm - drop.startMm))}, queda do teto ${escapeXml(fmtMm(drop.depthMm))}, piso à face inferior ${escapeXml(fmtMm(drop.bottomMm))}</title></rect><text x="${(top.x + 3).toFixed(1)}" y="${(top.y - 4).toFixed(1)}" class="pev-element-label">Gesso</text>`;
  }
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

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${totalH}" width="100%" height="auto" role="img" aria-label="Elevação Parede ${wallItem.order}: ${escapeXml(fmtMm(lengthMm))} × ${escapeXml(fmtMm(heightMm))}">
  <style>
    .pev-element-label { fill: ${pal.title}; font: 600 11px "Segoe UI", system-ui, sans-serif; paint-order: stroke; stroke: ${pal.bg}; stroke-width: 3px; }
    .pev-legend { fill: ${pal.title}; font: 14px "Segoe UI", system-ui, sans-serif; }
    .pev-drop { fill: ${opts.theme === 'sun' ? '#7c3aad' : '#c98af0'}; fill-opacity: 0.65; stroke: ${opts.theme === 'sun' ? '#60248c' : '#dbb1f5'}; stroke-width: 2; }
    .pev-bg { fill: ${pal.bg}; }
    .pev-wall { fill: ${pal.wall}; stroke: ${pal.wallStroke}; stroke-width: 2.5; stroke-linejoin: round; }
    .pev-title { fill: ${pal.title}; font: 600 15px "Segoe UI", system-ui, sans-serif; }
    .pev-opening { fill: ${pal.opening}; stroke-width: 2; }
    .pev-plumb { stroke: ${pal.plumb}; stroke-width: 2; stroke-dasharray: 3 3; }
    .pev-plumb-label { fill: ${pal.plumbLabel}; font: 600 10px "Segoe UI", system-ui, sans-serif; text-anchor: end; }
  </style>
  <rect class="pev-bg" width="${W}" height="${totalH}" rx="10"/>
  <text class="pev-title" x="${W / 2}" y="16" text-anchor="middle">Parede ${wallItem.order} · ${escapeXml(fmtMm(lengthMm))} × ${escapeXml(fmtMm(heightMm))}</text>
  <polygon class="pev-wall" points="${outline}"/>
  ${dropMark}
  ${baseboardMark}
  ${openingRects.join('\n  ')}
  ${plumbMark}
  ${legend}
</svg>`;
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
