// @ts-check
import { segmentLabelPosition } from './drawingLayout.js';
import { drawingColor, drawingTheme } from './drawingPalette.js';
/**
 * Croqui SVG esquemático da convenção de levantamento (D-P2).
 * Planta: entrada embaixo, perímetro anti-horário Parede 1…N.
 * Puro (sem DOM) — testável em Node.
 */

import { wallQuantity, clampQty, COUNTABLE_KINDS, MAX_WALLS } from './profiles.js';

/**
 * @typedef {{
 *   walls: number,
 *   doors: number,
 *   windows: number,
 *   profileId: string,
 * }} SketchMeta
 */

/**
 * @param {import('./profiles.js').SurveyScope|null|undefined} scope
 * @returns {SketchMeta}
 */
export function getSurveySketchMeta(scope) {
  const q = scope?.quantities || {};
  const walls = wallQuantity(scope);
  const doors = scope?.modules?.door ? clampQty(q.door ?? 1, COUNTABLE_KINDS.door.max) : 0;
  const windows = scope?.modules?.window ? clampQty(q.window ?? 1, COUNTABLE_KINDS.window.max) : 0;
  return {
    walls,
    doors,
    windows,
    profileId: scope?.profileId || 'essential',
  };
}

/**
 * Vértices de um polígono regular (n lados), achatado para “planta”.
 * Índice 0 = canto SE (direita da entrada embaixo); lados CCW.
 * Lado i = de vertices[i] a vertices[(i+1)%n] = Parede i+1.
 *
 * @param {number} n
 * @param {number} cx
 * @param {number} cy
 * @param {number} rx
 * @param {number} ry
 * @returns {{ x: number, y: number }[]}
 */
export function polygonVertices(n, cx, cy, rx, ry) {
  const sides = Math.max(3, Math.min(MAX_WALLS, Math.floor(n) || 4));
  /** @type {{ x: number, y: number }[]} */
  const pts = [];
  // Regular n-gon in SVG (y down). Vertices increase → clockwise on screen.
  // Labelling uses reverse index so wall order from ENTRADA is CCW in north-up plant.
  const start = Math.PI / 2 + Math.PI / sides;
  for (let i = 0; i < sides; i++) {
    const a = start + (i * 2 * Math.PI) / sides;
    pts.push({
      x: cx + rx * Math.cos(a),
      y: cy + ry * Math.sin(a),
    });
  }
  return pts;
}

/**
 * Ordem de paredes P1…N (índice de aresta) em sentido anti-horário na planta
 * (norte em cima, entrada = parede de baixo = P1).
 * @param {number} n
 * @param {number} entryEdge índice da aresta de entrada
 * @returns {number[]} edge index for P1, P2, …
 */
export function wallEdgesCcwFromEntry(n, entryEdge) {
  const sides = Math.max(3, Math.floor(n) || 4);
  const e = ((entryEdge % sides) + sides) % sides;
  /** @type {number[]} */
  const edges = [];
  for (let k = 0; k < sides; k++) {
    // decreasing edge index = CCW on north-up plant when verts increase CW on SVG
    edges.push((e - k + sides) % sides);
  }
  return edges;
}

/**
 * Ponto médio de um segmento.
 * @param {{ x: number, y: number }} a
 * @param {{ x: number, y: number }} b
 */
function mid(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/**
 * Gera SVG do croqui (string).
 * @param {import('./profiles.js').SurveyScope|null|undefined} scope
 * @param {{ width?: number, height?: number, theme?: 'dark'|'sun', idPrefix?: string }} [opts]
 * @returns {string}
 */
export function generateSurveySketchSvg(scope, opts = {}) {
  const theme = opts.theme === 'sun' ? 'sun' : 'dark';
  const pal = drawingTheme(theme);
  const meta = getSurveySketchMeta(scope);
  const n = meta.walls;
  const W =
    typeof opts.width === 'number' && Number.isFinite(opts.width) && opts.width > 0
      ? opts.width
      : 320;
  const H =
    typeof opts.height === 'number' && Number.isFinite(opts.height) && opts.height > 0
      ? opts.height
      : 300;
  // Unique marker id when multiple croquis exist on the same page (intake + guia).
  const prefix = String(opts.idPrefix || 'sk').replace(/[^a-zA-Z0-9_-]/g, '') || 'sk';
  const markerId = `${prefix}-arrow`;
  const cx = W / 2;
  const cy = H / 2 - 18;
  const rx = Math.min(W, H) * 0.32;
  const ry = Math.min(W, H) * 0.25;
  const verts = polygonVertices(n, cx, cy, rx, ry);
  const poly = verts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  // Entry wall = edge with maximum midpoint Y (bottom of plant); that wall is P1.
  let entryEdge = 0;
  let maxMidY = -Infinity;
  for (let i = 0; i < n; i++) {
    const m = mid(verts[i], verts[(i + 1) % n]);
    if (m.y > maxMidY) {
      maxMidY = m.y;
      entryEdge = i;
    }
  }

  // P1 = entry; P2…N follow CCW on north-up plant (south→east→north→west for n=4)
  const edgeOrder = wallEdgesCcwFromEntry(n, entryEdge);
  /** @type {Map<number, number>} */
  const edgeToPn = new Map(edgeOrder.map((edgeIdx, k) => [edgeIdx, k + 1]));

  /** @type {string[]} */
  const labels = [];
  /** @type {{x: number, y: number}|null} posição já usada pelo rótulo "P1" — ENTRADA ancora nela (ver abaixo). */
  let entryLabelPos = null;
  for (let i = 0; i < n; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % n];
    const pn = edgeToPn.get(i) || ((entryEdge - i + n) % n) + 1;
    const pos = segmentLabelPosition(a, b, { x: cx, y: cy }, 'P' + pn, {
      width: W,
      top: 40,
      bottom: H - 44,
    });
    if (i === entryEdge) entryLabelPos = pos;
    labels.push(
      `<text x="${pos.x.toFixed(1)}" y="${pos.y.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" class="sk-label">P${pn}</text>`
    );
  }

  const ea = verts[entryEdge];
  const eb = verts[(entryEdge + 1) % n];
  const em = mid(ea, eb);
  // door gap on entry wall
  const t0 = 0.35;
  const t1 = 0.65;
  const d1 = {
    x: ea.x + (eb.x - ea.x) * t0,
    y: ea.y + (eb.y - ea.y) * t0,
  };
  const d2 = {
    x: ea.x + (eb.x - ea.x) * t1,
    y: ea.y + (eb.y - ea.y) * t1,
  };

  // Arrow along CCW plant walk (from right of entry toward east/right side)
  const ar = Math.min(rx, ry) * 0.45;
  // SVG y-down: sweep-flag 1 draws clockwise on screen ≈ CCW in north-up plan sense for our labels
  const arrowPath = `M ${cx - ar * 0.2} ${cy + ar * 0.85} A ${ar} ${ar} 0 1 1 ${cx + ar * 0.85} ${cy + ar * 0.2}`;

  const doorNote = meta.doors > 0 ? `${meta.doors} porta(s)` : 'sem módulo porta';
  const winNote = meta.windows > 0 ? `${meta.windows} janela(s)` : 'sem módulo janela';

  // ENTRADA ancorado a partir da posição REAL do rótulo "P1" (entryLabelPos),
  // não recalculado com uma fórmula independente a partir do meio da parede
  // (em). As duas fórmulas antigas (label a +16 do meio da parede, ENTRADA a
  // +22) coincidiam a só 6 unidades de distância — visualmente colidiam em
  // qualquer tamanho de tela, mais perceptível em telas pequenas (achado do
  // usuário no celular). +22 a partir do rótulo já colocado garante a mesma
  // folga não importa a geometria (funciona para qualquer n/orientação da
  // parede de entrada, não só a parede horizontal do caso de 4 lados).
  const entradaPos = entryLabelPos || em;
  const entradaY = entradaPos.y + 22;

  // Inline SVG fragment (no XML declaration) so it injects cleanly into HTML.
  return `<svg data-drawing-theme="${theme}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" role="img" aria-label="Croqui esquemático: ${n} paredes, anti-horário desde a entrada">
  <defs>
    <marker id="${markerId}" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
      <path d="M0,0 L6,3 L0,6 Z" fill="${pal.accent}"/>
    </marker>
  </defs>
  <style>
    [data-drawing-theme="${theme}"] .sk-bg { fill: ${pal.bg}; }
    [data-drawing-theme="${theme}"] .sk-room { fill: ${drawingColor('floor', theme)}18; stroke: ${drawingColor('wall', theme)}; stroke-width: 2.5; }
    [data-drawing-theme="${theme}"] .sk-label { fill: ${pal.text}; paint-order: stroke fill; stroke: ${pal.bg}; stroke-width: 4px; stroke-linejoin: round; font: 700 13px "Segoe UI", system-ui, sans-serif; }
    [data-drawing-theme="${theme}"] .sk-caption { fill: ${pal.muted}; font: 11px "Segoe UI", system-ui, sans-serif; }
    [data-drawing-theme="${theme}"] .sk-entry { fill: ${pal.entry}; font: 700 11px "Segoe UI", system-ui, sans-serif; }
    [data-drawing-theme="${theme}"] .sk-arrow-path { fill: none; stroke: ${pal.accent}; stroke-width: 2; marker-end: url(#${markerId}); }
    [data-drawing-theme="${theme}"] .sk-door { stroke: ${drawingColor('door', theme)}; stroke-width: 4; stroke-linecap: square; }
    [data-drawing-theme="${theme}"] .sk-title { fill: ${pal.text}; font: 600 12px "Segoe UI", system-ui, sans-serif; }
  </style>
  <rect class="sk-bg" width="${W}" height="${H}" rx="10"/>
  <text class="sk-title" x="${cx}" y="18" text-anchor="middle">Croqui · convenção anti-horária</text>
  <text class="sk-caption" x="${cx}" y="35" text-anchor="middle">Zero da vista: inferior esquerdo · X → · Z ↑</text>
  <polygon class="sk-room" points="${poly}"/>
  <line class="sk-door" x1="${d1.x.toFixed(1)}" y1="${d1.y.toFixed(1)}" x2="${d2.x.toFixed(1)}" y2="${d2.y.toFixed(1)}"/>
  <path class="sk-arrow-path" d="${arrowPath}"/>
  <text class="sk-caption" x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="middle">CCW</text>
  ${labels.join('\n  ')}
  <text class="sk-entry" x="${entradaPos.x.toFixed(1)}" y="${entradaY.toFixed(1)}" text-anchor="middle">ENTRADA</text>
  <text class="sk-caption" x="${cx}" y="${H - 28}" text-anchor="middle">Parede 1…${n} · ${doorNote} · ${winNote}</text>
  <text class="sk-caption" x="${cx}" y="${H - 12}" text-anchor="middle">Entrada = início do percurso · faces internas (Int)</text>
</svg>`;
}

/**
 * Data URL do SVG (para img src se precisar).
 * @param {import('./profiles.js').SurveyScope|null|undefined} scope
 * @returns {string}
 */
export function surveySketchDataUrl(scope) {
  const svg = generateSurveySketchSvg(scope);
  const encoded = encodeURIComponent(svg).replace(/'/g, '%27').replace(/"/g, '%22');
  return `data:image/svg+xml;charset=utf-8,${encoded}`;
}
