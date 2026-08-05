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
import { resolveWallHeightMm, resolveMm } from './proSequence.js';

/** @type {Record<string, string>} */
const TYPE_COLOR = { door: '#3ecf8e', window: '#3d9cf0', niche: '#f0b93d', curtain: '#c98af0' };
/** @type {Record<string, string>} */
const TYPE_LABEL = { door: 'Porta', window: 'Janela', niche: 'Nicho', curtain: 'Cortina' };

/** Amplificação visual do desaprumo — sem isso, um Δx real (poucos mm) é invisível na escala da parede inteira. */
const PLUMB_AMPLIFY = 8;

/**
 * Paletas do SVG — mesma dualidade de proPlanView.js: 'sun' espelha os
 * tokens de body.sun-mode (css/styles.css) pro Modo sol.
 * @type {Record<'dark'|'sun', { bg: string, wall: string, wallStroke: string, title: string, opening: string, plumb: string, plumbLabel: string }>}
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
  },
  sun: {
    bg: '#ffffff',
    wall: '#f4f4f4',
    wallStroke: '#0a0a0a',
    title: '#0a0a0a',
    opening: 'rgba(0, 82, 204, 0.08)',
    plumb: '#b30000',
    plumbLabel: '#b30000',
  },
};

/**
 * Extensão vertical (y0..y1, mm a partir do piso) de uma abertura hospedada,
 * por tipo — cada tipo usa as dims que já coleta hoje, sem inventar nenhuma
 * nova. Pilar fica de fora de propósito: é solto no ambiente, não no plano
 * de uma parede (só aparece na planta horizontal).
 * @param {string} typeId
 * @param {Record<string, number|null>} dims
 * @returns {{ y0: number, y1: number } | null}
 */
function verticalExtentFor(typeId, dims) {
  if (typeId === 'door') {
    if (dims.height == null) return null;
    return { y0: 0, y1: dims.height };
  }
  if (typeId === 'window') {
    if (dims.sill_height == null || dims.opening_height == null) return null;
    return { y0: dims.sill_height, y1: dims.sill_height + dims.opening_height };
  }
  if (typeId === 'niche') {
    if (dims.floor_height == null || dims.height == null) return null;
    return { y0: dims.floor_height, y1: dims.floor_height + dims.height };
  }
  if (typeId === 'curtain') {
    if (dims.track_height == null || dims.drop_height == null) return null;
    return { y0: dims.track_height - dims.drop_height, y1: dims.track_height };
  }
  return null;
}

/**
 * @param {import('./session.js').Session} session
 * @param {import('./proSequence.js').ProWallItem} wallItem
 * @param {import('./proSequence.js').ProWalkResult} walkResult
 * @param {{ width?: number, height?: number, theme?: 'dark'|'sun' }} [opts]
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

  /** @type {{ startMm: number, endMm: number, depthMm: number } | null} */
  let drop = null;
  if (wallItem.ceilingDrop) {
    const startMm = resolveMm(session, wallItem.ceilingDrop.startMeasureId);
    const endMm = resolveMm(session, wallItem.ceilingDrop.endMeasureId);
    const depthMm = resolveMm(session, wallItem.ceilingDrop.depthMeasureId);
    if (startMm != null && endMm != null && depthMm != null && endMm > startMm && depthMm > 0) {
      drop = {
        startMm: Math.max(0, startMm),
        endMm: Math.min(lengthMm, endMm),
        depthMm: Math.min(depthMm, heightMm - 1),
      };
    }
  }

  const bounds = {
    minX: 0,
    minY: 0,
    maxX: lengthMm,
    maxY: heightMm,
    width: lengthMm,
    height: heightMm,
  };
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
  if (drop) {
    outlinePts.push({ x: drop.startMm, y: heightMm });
    outlinePts.push({ x: drop.startMm, y: heightMm - drop.depthMm });
    outlinePts.push({ x: drop.endMm, y: heightMm - drop.depthMm });
    outlinePts.push({ x: drop.endMm, y: heightMm });
  }
  outlinePts.push({ x: lengthMm, y: heightMm });
  outlinePts.push({ x: lengthMm, y: 0 });
  const outline = outlinePts
    .map((p) => P(p.x, p.y))
    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(' ');

  const openingRects = walkResult.openings
    .filter((o) => o.hostWallId === wallItem.id && o.offsetMm != null)
    .map((o) => {
      const ext = verticalExtentFor(o.typeId, o.dimsMm);
      const widthMm = o.dimsMm.width ?? o.dimsMm.opening_width;
      if (!ext || widthMm == null || o.offsetMm == null) return '';
      const x0 = Math.max(0, o.offsetMm);
      const x1 = Math.min(lengthMm, o.offsetMm + widthMm);
      const y0 = Math.max(0, ext.y0);
      const y1 = Math.min(heightMm, ext.y1);
      if (x1 <= x0 || y1 <= y0) return '';
      const topLeft = P(x0, y1);
      const w = (x1 - x0) * shiftedT.scale;
      const h = (y1 - y0) * shiftedT.scale;
      const color = TYPE_COLOR[o.typeId] || pal.wallStroke;
      const label = TYPE_LABEL[o.typeId] || o.typeId;
      return `<rect x="${topLeft.x.toFixed(1)}" y="${topLeft.y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" class="pev-opening" style="stroke:${color}"><title>${escapeXml(label)} — ${escapeXml(fmtMm(widthMm))} × ${escapeXml(fmtMm(y1 - y0))}</title></rect>`;
    })
    .filter(Boolean);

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

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" role="img" aria-label="Elevação Parede ${wallItem.order}: ${escapeXml(fmtMm(lengthMm))} × ${escapeXml(fmtMm(heightMm))}">
  <style>
    .pev-bg { fill: ${pal.bg}; }
    .pev-wall { fill: ${pal.wall}; stroke: ${pal.wallStroke}; stroke-width: 2.5; stroke-linejoin: round; }
    .pev-title { fill: ${pal.title}; font: 600 15px "Segoe UI", system-ui, sans-serif; }
    .pev-opening { fill: ${pal.opening}; stroke-width: 2; }
    .pev-plumb { stroke: ${pal.plumb}; stroke-width: 2; stroke-dasharray: 3 3; }
    .pev-plumb-label { fill: ${pal.plumbLabel}; font: 600 10px "Segoe UI", system-ui, sans-serif; text-anchor: end; }
  </style>
  <rect class="pev-bg" width="${W}" height="${H}" rx="10"/>
  <text class="pev-title" x="${W / 2}" y="16" text-anchor="middle">Parede ${wallItem.order} · ${escapeXml(fmtMm(lengthMm))} × ${escapeXml(fmtMm(heightMm))}</text>
  <polygon class="pev-wall" points="${outline}"/>
  ${openingRects.join('\n  ')}
  ${plumbMark}
</svg>`;
}
