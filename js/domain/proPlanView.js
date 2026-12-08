// @ts-check
import { segmentLabelPosition } from './drawingLayout.js';
import { drawingColor } from './drawingPalette.js';
import { planViewOrigin, planOriginSvg } from './measurementReference.js';
/**
 * SVG puro (sem DOM) da planta horizontal do Modo Profissional — desenha o
 * polígono livre (N paredes, ângulos reais) de walkProSequence(), incluindo
 * aberturas REALMENTE posicionadas (diferença central em relação ao modo
 * antigo: floorPlanLayout.js's listUnpositionedOpenings() só listava texto
 * porque nunca havia parede-anfitriã estruturada — aqui há).
 *
 * Auto-contido: não envolve generateFloorPlanSvg (floorPlanView.js), cujo
 * tratamento de abertura é só rodapé de texto e cujo transform interno não
 * é reaproveitável para posições reais — mas importa os helpers de
 * coordenada/string já exportados de lá (toSvg/fitTransform/escapeXml/
 * fmtMm/unavailableSvg) em vez de reimplementá-los.
 */

import { toSvg, fitTransform, escapeXml, fmtMm, unavailableSvg } from './floorPlanView.js';
import { OPENING_LABEL } from './proSequence.js';
import { headingVector, computeBounds } from './floorPlanLayout.js';

/** @type {Record<string, string>} */
/** @type {Record<string, string>} */
const TYPE_LABEL = {
  ...OPENING_LABEL,
  ceiling_drop: 'Rebaixo de gesso',
  baseboard: 'Rodapé',
  door: 'Porta',
  window: 'Janela',
  niche: 'Nicho',
  curtain: 'Cortina',
  sink: 'Pia/tanque',
  counter: 'Bancada',
};

/**
 * Paletas do SVG — 'dark' é a original; 'sun' espelha os tokens de
 * body.sun-mode (css/styles.css) pro Modo sol (alto contraste, leitura sob
 * sol de obra), onde a paleta escura fixa ficava ilegível.
 * @type {Record<'dark'|'sun', { bg: string, room: string, roomStroke: string, label: string, entry: string, title: string, gap: string, footerText: string, warn: string }>}
 */
const PALETTES = {
  dark: {
    bg: '#1a2332',
    room: drawingColor('floor') + '18',
    roomStroke: drawingColor('wall'),
    label: '#3d9cf0',
    entry: '#3ecf8e',
    title: '#e8eef6',
    gap: '#e0703d',
    footerText: '#8b9cb3',
    warn: '#e0703d',
  },
  sun: {
    bg: '#ffffff',
    room: drawingColor('floor', 'sun') + '18',
    roomStroke: drawingColor('wall', 'sun'),
    label: '#0052cc',
    entry: '#0a7a3d',
    title: '#0a0a0a',
    gap: '#b30000',
    footerText: '#333333',
    warn: '#b30000',
  },
};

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

/**
 * Croqui de partida (zero paredes medidas): origem na entrada + sentido
 * anti-horário. Substitui o placeholder "Nenhuma parede com leitura" — o
 * usuário precisa ver ONDE começar, não um retângulo vazio.
 * @param {{ width?: number, height?: number, theme?: 'dark'|'sun', spatial?: import('./spatialElements.js').SpatialElementsModel }} [opts]
 * @returns {string}
 */
export function generateProStarterSketchSvg(opts = {}) {
  const W = safeDim(opts.width, 380);
  const H = safeDim(opts.height, 300);
  const theme = safeTheme(opts.theme);
  const pal = PALETTES[theme];
  const ox = Math.round(W * 0.22);
  const oy = Math.round(H * 0.58);
  const ex = Math.round(W * 0.78);
  return `<svg data-drawing-theme="${theme}" data-review-drawing="plan" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Comece pela Parede 1 no batente interno da porta de entrada, percurso anti-horário">
  <style>
    [data-drawing-theme="${theme}"] .pfp-bg { fill: ${pal.bg}; }
    [data-drawing-theme="${theme}"] .pfp-title { fill: ${pal.title}; font: 600 14px "Segoe UI", system-ui, sans-serif; }
    [data-drawing-theme="${theme}"] .pfp-hint { fill: ${pal.footerText}; font: 11px "Segoe UI", system-ui, sans-serif; }
    [data-drawing-theme="${theme}"] .pfp-entry { fill: ${pal.entry}; }
    [data-drawing-theme="${theme}"] .pfp-ghost { stroke: ${pal.label}; stroke-width: 2.5; stroke-dasharray: 7 5; fill: none; stroke-linecap: round; }
    [data-drawing-theme="${theme}"] .pfp-arrow { fill: ${pal.label}; }
  </style>
  <rect class="pfp-bg" width="${W}" height="${H}" rx="10"/>
  <text class="pfp-title" x="${W / 2}" y="22" text-anchor="middle">Comece pela Parede 1</text>
  <circle class="pfp-entry" cx="${ox}" cy="${oy}" r="6"/>
  <text fill="${pal.entry}" x="${ox}" y="${oy + 22}" text-anchor="middle" font-size="11" font-weight="700" font-family="Segoe UI, system-ui, sans-serif">ENTRADA</text>
  <line class="pfp-ghost" style="stroke:${pal.roomStroke}" x1="${ox}" y1="${oy}" x2="${ex}" y2="${oy}"/>
  <polygon class="pfp-arrow" points="${ex},${oy} ${ex - 12},${oy - 6} ${ex - 12},${oy + 6}"/>
  <text class="pfp-title" x="${Math.round((ox + ex) / 2)}" y="${oy - 14}" text-anchor="middle" font-size="13">P1 →</text>
  <path class="pfp-ghost" d="M ${ox + 36} ${oy - 8} A 26 26 0 0 0 ${ox + 62} ${oy - 34}"/>
  <text class="pfp-hint" x="${ox + 80}" y="${oy - 38}">anti-horário</text>
</svg>`;
}

/**
 * @param {import('./proSequence.js').ProWalkResult} walkResult
 * @param {{ width?: number, height?: number, theme?: 'dark'|'sun', spatial?: import('./spatialElements.js').SpatialElementsModel }} [opts]
 * @returns {string}
 */
export function generateProFloorPlanSvg(walkResult, opts = {}) {
  walkResult = {
    ...walkResult,
    wallSegments: walkResult.wallSegments.filter((segment) => segment.positionKnown !== false),
  };
  const W = safeDim(opts.width, 380);
  const H = safeDim(opts.height, 340);
  const theme = safeTheme(opts.theme);
  const pal = PALETTES[theme];

  if (!walkResult.ok) {
    return generateProStarterSketchSvg(opts);
  }
  if (walkResult.selfIntersections.length) {
    const names = walkResult.selfIntersections.map((s) => `${s.aId} × ${s.bId}`).join(', ');
    return unavailableSvg(
      `O percurso se cruza — sentido de giro provavelmente errado em algum canto (${names}). Confira antes de continuar.`,
      opts
    );
  }

  const titleH = 42;
  /** @type {string[]} */
  const footerLines = [];
  if (walkResult.hasInteriorGap) {
    // Buraco no MEIO do percurso (não só cauda pendente) desloca todo o
    // resto do desenho — nunca é só "prévia parcial" (achado P2-2 da
    // auditoria de UX: o desenho fica geometricamente errado até a leitura
    // que falta ser preenchida).
    footerLines.push(
      'Parede(s) sem leitura no meio do percurso — o desenho está deslocado até você medir. Não use esta prévia para conferir a forma.'
    );
  } else if (walkResult.missingWallCount > 0) {
    footerLines.push(
      `${walkResult.missingWallCount} parede(s) ainda sem leitura — prévia parcial.`
    );
  }
  if (walkResult.open) {
    footerLines.push(
      walkResult.openGapMm != null
        ? `Ambiente aberto · vão ${fmtMm(walkResult.openGapMm)}`
        : 'Ambiente aberto (U / integrado).'
    );
  } else if (
    walkResult.closed &&
    walkResult.closeGapMm != null &&
    walkResult.closeGapMm > walkResult.toleranceMm
  ) {
    footerLines.push(
      `Fechamento não bate: desvio de ${fmtMm(walkResult.closeGapMm)} (tolerância ${fmtMm(walkResult.toleranceMm)}).`
    );
  }
  const footerH = footerLines.length ? 30 * footerLines.length + 10 : 0;
  const pad = 34;

  // A planta mostra apenas o que já foi medido. A antiga extensão fantasma
  // da próxima parede parecia uma segunda cópia do último trecho no celular.
  const bounds = opts.spatial?.volumes.length
    ? computeBounds([...walkResult.points, ...opts.spatial.volumes.flatMap((v) => v.footprint)])
    : walkResult.boundsMm;
  const t = fitTransform(bounds, W, H - titleH - footerH, pad);
  const shiftedT = { ...t, padTop: t.padTop + titleH };
  const pts = walkResult.points.map((p) => toSvg(p, shiftedT));
  const poly = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const center = pts.reduce(
    (acc, p) => ({ x: acc.x + p.x / pts.length, y: acc.y + p.y / pts.length }),
    { x: 0, y: 0 }
  );

  const labels = walkResult.wallSegments.map((w) => {
    const label = 'P' + w.order + ' · ' + fmtMm(w.mm);
    const pos = segmentLabelPosition(
      toSvg(w.from, shiftedT),
      toSvg(w.to, shiftedT),
      center,
      label,
      { width: W, top: titleH, bottom: H - footerH }
    );
    const rot = pos.angleDeg
      ? ` transform="rotate(${pos.angleDeg.toFixed(1)} ${pos.x.toFixed(1)} ${pos.y.toFixed(1)})"`
      : '';
    return `<text x="${pos.x.toFixed(1)}" y="${pos.y.toFixed(1)}"${rot} text-anchor="middle" dominant-baseline="middle" class="pfp-label">${escapeXml(label)}</text>`;
  });

  const entrySeg = walkResult.wallSegments.find((w) => w.order === 1);
  const entryMark = entrySeg
    ? (() => {
        const p = toSvg(entrySeg.from, shiftedT);
        return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" class="pfp-entry-dot"/>`;
      })()
    : '';

  // Marca de abertura: um traço SOBRE a parede, do comprimento real da
  // abertura quando a largura já foi medida (proporcional — antes era um
  // traço perpendicular de tamanho fixo, então uma porta de 800 mm e uma de
  // 2.400 mm desenhavam idênticas — achado P2-3 da auditoria de UX).
  // Sem largura ainda: mantém o traço perpendicular fixo como indicador de
  // posição, sem inventar tamanho.
  const FALLBACK_HALF_MARK_MM = 120;
  const openingMarks = walkResult.openings
    .filter(
      (o) =>
        o.point &&
        !opts.spatial?.volumes.some(
          (v) => v.key === o.id || (v.detail === 'sinkAssembly' && v.itemId === o.id)
        ) &&
        !opts.spatial?.pending.some((v) => v.detail === 'sinkAssembly' && v.itemId === o.id)
    )
    .map((o) => {
      const point = /** @type {{x:number,y:number}} */ (o.point);
      const widthMm =
        o.dimsMm.width ?? o.dimsMm.opening_width ?? o.dimsMm.outer ?? o.dimsMm.length ?? null;
      const color = drawingColor(o.typeId, opts.theme);
      const label = TYPE_LABEL[o.typeId] || o.typeId;
      if (o.positioned3d && widthMm != null && widthMm > 0 && o.depthMm != null && o.depthMm > 0) {
        const along = headingVector(o.wallHeading),
          normal = headingVector(o.normalHeading ?? o.wallHeading + 90);
        const vertices = [
          [0, 0],
          [widthMm, 0],
          [widthMm, o.depthMm],
          [0, o.depthMm],
        ]
          .map(([x, y]) =>
            toSvg(
              {
                x: point.x + along.dx * x + normal.dx * y,
                y: point.y + along.dy * x + normal.dy * y,
              },
              shiftedT
            )
          )
          .map((p) => p.x.toFixed(1) + ',' + p.y.toFixed(1))
          .join(' ');
        return (
          '<polygon class="pfp-element-footprint" points="' +
          vertices +
          '" fill="' +
          color +
          '" fill-opacity="0.22" stroke="' +
          color +
          '"><title>' +
          escapeXml(label) +
          ' · ' +
          escapeXml(fmtMm(widthMm)) +
          ' × ' +
          escapeXml(fmtMm(o.depthMm)) +
          ' · Z ' +
          escapeXml(fmtMm(o.point3d?.z ?? 0)) +
          '</title></polygon>'
        );
      }
      if (o.positioned3d && widthMm == null) {
        const p = toSvg(point, shiftedT);
        return (
          '<circle class="pfp-technical-point" cx="' +
          p.x.toFixed(1) +
          '" cy="' +
          p.y.toFixed(1) +
          '" r="4" fill="' +
          color +
          '"><title>' +
          escapeXml(label) +
          ' — símbolo de posição, tamanho não medido</title></circle>'
        );
      }
      if (widthMm != null && widthMm > 0) {
        const { dx, dy } = headingVector(o.wallHeading);
        const extentMm = widthMm;
        const mmA = { x: point.x, y: point.y };
        const mmB = { x: point.x + dx * extentMm, y: point.y + dy * extentMm };
        const a = toSvg(mmA, shiftedT);
        const b = toSvg(mmB, shiftedT);
        return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${color}" stroke-width="5" stroke-linecap="round"><title>${escapeXml(label)} — ${escapeXml(fmtMm(widthMm))}</title></line>`;
      }
      const { dx, dy } = headingVector(o.wallHeading + 90);
      const mmA = {
        x: point.x - dx * FALLBACK_HALF_MARK_MM,
        y: point.y - dy * FALLBACK_HALF_MARK_MM,
      };
      const mmB = {
        x: point.x + dx * FALLBACK_HALF_MARK_MM,
        y: point.y + dy * FALLBACK_HALF_MARK_MM,
      };
      const a = toSvg(mmA, shiftedT);
      const b = toSvg(mmB, shiftedT);
      return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${color}" stroke-width="3" stroke-linecap="round"><title>${escapeXml(label)} — largura ainda não medida</title></line>`;
    });

  // Vão: ambiente aberto (integração) ou desvio de fechamento. Nunca fecha
  // o polígono em silêncio.
  let gapMark = '';
  const showOpenSpan = Boolean(walkResult.open && walkResult.wallSegments.length);
  const showCloseGap = Boolean(
    walkResult.closed &&
    walkResult.closeGapMm != null &&
    walkResult.closeGapMm > walkResult.toleranceMm
  );
  if (walkResult.wallSegments.length && (showOpenSpan || showCloseGap)) {
    const last = walkResult.wallSegments[walkResult.wallSegments.length - 1];
    const first = walkResult.wallSegments[0];
    const a = toSvg(last.to, shiftedT);
    const b = toSvg(first.from, shiftedT);
    const gapClass = showOpenSpan ? 'pfp-open-span' : 'pfp-gap';
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    const gapLabel = showOpenSpan
      ? `<text x="${midX.toFixed(1)}" y="${(midY - 8).toFixed(1)}" text-anchor="middle" class="pfp-open-label">vão</text>`
      : '';
    gapMark = `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" class="${gapClass}"/>${gapLabel}`;
  }

  const footerColor = walkResult.hasInteriorGap ? pal.warn : pal.footerText;
  const footer = footerLines.length
    ? `<foreignObject x="10" y="${H - footerH}" width="${W - 20}" height="${footerH}">
    <div xmlns="http://www.w3.org/1999/xhtml" style="color:${footerColor};font:10.5px 'Segoe UI',system-ui,sans-serif;text-align:center;line-height:1.4">${footerLines
      .map((l) => escapeXml(l))
      .join('<br/>')}</div>
  </foreignObject>`
    : '';

  const volumeMarks = (opts.spatial?.volumes || [])
    .map((v) => {
      const pts = v.footprint
        .map((p) => toSvg(p, shiftedT))
        .map((p) => p.x.toFixed(1) + ',' + p.y.toFixed(1))
        .join(' ');
      const color = drawingColor(v.typeId, theme);
      return (
        '<polygon class="pfp-element-footprint" data-shared-source="' +
        escapeXml(v.key) +
        '" points="' +
        pts +
        '" fill="' +
        color +
        '" fill-opacity="0.35" stroke="' +
        color +
        '" stroke-width="1.5"><title>' +
        escapeXml(v.label) +
        ' · cadastro único</title></polygon>'
      );
    })
    .join('');
  const shapeLabel = `${walkResult.wallSegments.length} parede(s)`;
  const scaleMmCandidate = [2000, 1000, 500, 200].find(
    (mm) => shiftedT.scale > 0 && mm * shiftedT.scale >= 44 && mm * shiftedT.scale <= W * 0.42
  );
  const scaleBarSvg = scaleMmCandidate
    ? (() => {
        const barW = (scaleMmCandidate * shiftedT.scale).toFixed(1);
        const bx = W - 18 - Number(barW);
        const by = H - footerH - 12;
        const barLabel =
          scaleMmCandidate >= 1000 ? `${scaleMmCandidate / 1000} m` : `${scaleMmCandidate} mm`;
        return `<g class="pfp-scale-bar" aria-label="Escala gráfica ${barLabel}"><line x1="${bx.toFixed(1)}" y1="${by}" x2="${(W - 18).toFixed(1)}" y2="${by}" stroke="${pal.footerText}" stroke-width="2"/><line x1="${bx.toFixed(1)}" y1="${by - 3}" x2="${bx.toFixed(1)}" y2="${by + 3}" stroke="${pal.footerText}" stroke-width="1.5"/><line x1="${(W - 18).toFixed(1)}" y1="${by - 3}" x2="${(W - 18).toFixed(1)}" y2="${by + 3}" stroke="${pal.footerText}" stroke-width="1.5"/><text x="${(bx + Number(barW) / 2).toFixed(1)}" y="${by - 5}" text-anchor="middle" fill="${pal.footerText}" font-size="9.5" font-family="Segoe UI,system-ui,sans-serif">${barLabel}</text></g>`;
      })()
    : '';

  return `<svg data-drawing-theme="${theme}" data-review-drawing="plan" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Planta livre: ${escapeXml(shapeLabel)}">
  <style>
    [data-drawing-theme="${theme}"] .pfp-bg { fill: ${pal.bg}; }
    [data-drawing-theme="${theme}"] .pfp-room { fill: ${pal.room}; stroke: ${pal.roomStroke}; stroke-width: 2.5; stroke-linejoin: round; }
    [data-drawing-theme="${theme}"] .pfp-label { fill: ${pal.title}; paint-order: stroke fill; stroke: ${pal.bg}; stroke-width: 5px; stroke-linejoin: round; font: 700 13px "Segoe UI", system-ui, sans-serif; }
    [data-drawing-theme="${theme}"] .pfp-entry { fill: ${pal.entry}; }
    [data-drawing-theme="${theme}"] .pfp-entry-dot { fill: ${pal.entry}; }
    [data-drawing-theme="${theme}"] .pfp-title { fill: ${pal.title}; font: 600 15px "Segoe UI", system-ui, sans-serif; }
    [data-drawing-theme="${theme}"] .pfp-gap { stroke: ${pal.gap}; stroke-width: 2; stroke-dasharray: 4 3; }
    [data-drawing-theme="${theme}"] .pfp-open-span { stroke: ${pal.entry}; stroke-width: 2.5; stroke-dasharray: 7 5; }
    [data-drawing-theme="${theme}"] .pfp-open-label { fill: ${pal.entry}; font: 700 11px "Segoe UI", system-ui, sans-serif; }
  </style>
  <rect class="pfp-bg" width="${W}" height="${H}" rx="10"/>
  <text class="pfp-title" x="${W / 2}" y="16" text-anchor="middle">Planta livre · ${shapeLabel}</text>
  <text x="${W / 2}" y="32" text-anchor="middle" fill="${pal.footerText}" font-size="10" font-family="Segoe UI,system-ui,sans-serif">Vista de cima · piso · X → · Z ↑ · Y = altura</text>
  ${
    walkResult.closed && pts.length >= 3
      ? `<polygon class="pfp-room" points="${poly}"/>`
      : walkResult.wallSegments
          .map((w) => {
            const a = toSvg(w.from, shiftedT);
            const b = toSvg(w.to, shiftedT);
            return `<line class="pfp-room" x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" fill="none"/>`;
          })
          .join('\n  ')
  }
  ${gapMark}
  ${volumeMarks}
  ${openingMarks.join('\n  ')}
  ${entryMark}
  ${labels.join('\n  ')}
  ${planOriginSvg(toSvg(planViewOrigin(walkResult.points), shiftedT), pal.footerText)}
  ${scaleBarSvg}
  ${footer}
</svg>`;
}
