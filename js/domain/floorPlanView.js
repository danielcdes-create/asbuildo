// @ts-check
import { segmentLabelPosition } from './drawingLayout.js';
import { drawingColor, drawingTheme } from './drawingPalette.js';
import { planViewOrigin, planOriginSvg } from './measurementReference.js';
import { systemText, uiText } from './uiSystemText.js';
/**
 * Renderiza `floorPlanLayout.js` como SVG (string pura, sem DOM — mesmo
 * padrão de `surveySketch.js`, por isso mora em `js/domain/` e não em
 * `js/ui/`: gerar uma string de SVG não depende de nenhuma API de browser,
 * então é 100% testável em Node como o resto do domain).
 */

/**
 * Converte um ponto em mm (y cresce para o norte) para px de SVG (y cresce
 * para baixo), com escala e centralização dentro do viewport.
 * @param {{ x: number, y: number }} p
 * @param {{ scale: number, offsetX: number, padTop: number }} t
 */
export function toSvg(p, t) {
  return { x: p.x * t.scale + t.offsetX, y: t.padTop - p.y * t.scale };
}

/**
 * @param {import('./floorPlanLayout.js').PlanBounds} bounds
 * @param {number} w
 * @param {number} h
 * @param {number} pad
 */
export function fitTransform(bounds, w, h, pad) {
  const availW = Math.max(1, w - pad * 2);
  const availH = Math.max(1, h - pad * 2);
  const spanX = Math.max(1, bounds.width);
  const spanY = Math.max(1, bounds.height);
  const scale = Math.min(availW / spanX, availH / spanY);
  const drawnW = spanX * scale;
  const drawnH = spanY * scale;
  const offsetX = pad + (availW - drawnW) / 2 - bounds.minX * scale;
  const offsetY = pad + (availH - drawnH) / 2;
  // padTop: mm=bounds.maxY (topo real) tem que cair em offsetY (topo do SVG);
  // mm=bounds.minY (base real) cai em offsetY+drawnH (base do SVG).
  const padTop = offsetY + bounds.maxY * scale;
  return { scale, offsetX, padTop };
}

/**
 * @param {number|null|undefined} mm
 * @returns {string}
 */
export function fmtMm(mm) {
  if (typeof mm !== 'number' || !Number.isFinite(mm)) return '—';
  return `${Math.round(mm).toLocaleString('pt-BR')} mm`;
}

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
 * SVG de "planta indisponível" com o motivo (mesma moldura visual do plano
 * real, para o painel na revisão não pular de layout quando alterna).
 * @param {string} reason
 * @param {{ width?: number, height?: number, theme?: 'dark'|'sun', locale?: string }} [opts]
 */
export function unavailableSvg(reason, opts = {}) {
  reason = systemText(reason, opts.locale);
  const theme = safeTheme(opts.theme);
  const pal = drawingTheme(theme);
  const W = safeDim(opts.width, 360);
  const H = safeDim(opts.height, 320);
  return `<svg data-drawing-theme="${theme}" data-review-drawing="plan" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${uiText('Planta à escala indisponível:', 'Scaled plan unavailable:', opts.locale)} ${escapeXml(reason)}">
  <style>
    [data-drawing-theme="${theme}"] .fp-bg { fill: ${pal.bg}; }
    [data-drawing-theme="${theme}"] .fp-msg { fill: ${pal.muted}; font: 12px "Segoe UI", system-ui, sans-serif; }
  </style>
  <rect class="fp-bg" width="${W}" height="${H}" rx="10"/>
  <foreignObject x="16" y="${H / 2 - 30}" width="${Math.max(1, W - 32)}" height="60">
    <div xmlns="http://www.w3.org/1999/xhtml" style="color:${pal.muted};font:12px 'Segoe UI',system-ui,sans-serif;text-align:center">${escapeXml(reason)}</div>
  </foreignObject>
</svg>`;
}

/**
 * @param {unknown} theme
 */
function contextStroke(theme) {
  return theme === 'sun' ? '#ffffff' : '#1a2332';
}

/**
 * Rótulos de superfície sobre geometria já medida. Não inventa mm.
 * @param {'plan'|'front'|'profile'} kind
 * @param {{ x: number, y: number }[]} anchors  plan:[center] front:[floor,wall,ceil] profile:[floor,wall,ceil]
 * @param {'dark'|'sun'} [theme]
 */
export function surfaceContextLabels(kind, anchors, theme = 'dark') {
  const stroke = contextStroke(theme);
  const style =
    'class="fp-context" text-anchor="middle" dominant-baseline="middle" paint-order="stroke fill" stroke-width="4" stroke-linejoin="round"';
  const label = (text, p, fill, dy = 0) =>
    `<text ${style} x="${p.x.toFixed(1)}" y="${(p.y + dy).toFixed(1)}" fill="${fill}" stroke="${stroke}" font-size="11" font-weight="700" font-family='"Segoe UI",system-ui,sans-serif'>${escapeXml(text)}</text>`;
  if (kind === 'plan' && anchors[0]) {
    return label('Piso', anchors[0], drawingColor('floor', theme));
  }
  if (kind === 'front' && anchors.length >= 3) {
    return [
      label('Piso', anchors[0], drawingColor('floor', theme), 11),
      label('Parede', anchors[1], drawingColor('wall', theme)),
      label('Teto', anchors[2], drawingColor('ceiling', theme), -11),
    ].join('\n  ');
  }
  if (kind === 'profile' && anchors.length >= 3) {
    return [
      label('Piso', anchors[0], drawingColor('floor', theme), 11),
      label('Parede', anchors[1], drawingColor('wall', theme)),
      label('Teto', anchors[2], drawingColor('ceiling', theme), -11),
    ].join('\n  ');
  }
  return '';
}

export function escapeXml(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Gera o SVG da planta à escala (ou um placeholder explicando por que não
 * dá para desenhar ainda).
 * @param {ReturnType<typeof import('./floorPlanLayout.js').buildFloorPlanLayout>} layout
 * @param {{ id: string, title: string, mm: number, notes: string }[]} [openings]
 * @param {{ width?: number, height?: number, theme?: 'dark'|'sun', locale?: string, idPrefix?: string, positioned?: { id: string, title: string, mm: number, wallN: number, offsetMm: number|null, kind: string }[] }} [opts]
 * @returns {string}
 */
export function generateFloorPlanSvg(layout, openings = [], opts = {}) {
  if (!layout.ok) return unavailableSvg(layout.reason, opts);

  const theme = safeTheme(opts.theme);
  const pal = drawingTheme(theme);
  const W = safeDim(opts.width, 380);
  const H = safeDim(opts.height, 340);

  const shapeLabel =
    layout.shape === 'l-shape'
      ? 'planta em "L"'
      : layout.shape === 'envelope'
        ? 'envelope do projeto'
        : layout.shape === 'polyline'
          ? 'paredes medidas'
          : 'planta retangular';
  const approxNote = layout.approximate
    ? layout.shape === 'l-shape'
      ? `Aproximada — ajuste entre as 6 paredes: Δ${fmtMm(layout.fitErrorMm)}. Comprimentos reais na tabela.`
      : layout.shape === 'polyline'
        ? layout.nudgePro
          ? `Não fecha retângulo (Δ${fmtMm(layout.fitErrorMm)} nas opostas). Use o Profissional para ângulos reais.`
          : 'Parcial — só as paredes já medidas, ângulos de 90° por convenção do catálogo. Não inventa o lado que falta.'
        : 'Aproximado — retângulo pela média das paredes opostas; comprimentos reais na tabela.'
    : '';
  // Máx. 4 itens no rodapé (até 9 são possíveis — 3 portas+3 janelas+3
  // pilares — o resto conta na tabela de medidas, o rodapé é só um aviso).
  const shownOpenings = openings.slice(0, 4);
  const extraOpenings = openings.length - shownOpenings.length;
  const openingsNote = openings.length
    ? `Não posicionados (sem parede associada na coleta): ${shownOpenings
        .map((o) => `${o.title} (${fmtMm(o.mm)})`)
        .join(' · ')}${extraOpenings > 0 ? ` · +${extraOpenings} mais (ver tabela)` : ''}`
    : '';
  const footerLines = [approxNote, openingsNote].filter(Boolean);
  // Rodapé em foreignObject (não <text> puro) porque o texto quebra linha
  // sozinho via CSS — uma <text> de SVG nunca quebra e vazava do viewBox.
  // Orçamento generoso (cada linha lógica pode quebrar em 2 linhas visuais).
  const footerH = footerLines.length ? 30 * footerLines.length + 10 : 0;

  const titleH = 42;
  const pad = 34;
  const t = fitTransform(layout.boundsMm, W, H - titleH - footerH, pad);
  // fitTransform assume origem em (0,0); desloca tudo titleH px pra baixo
  // pra abrir espaço pro título no topo.
  const shiftedT = { ...t, padTop: t.padTop + titleH };
  const pts = layout.points.map((p) => toSvg(p, shiftedT));
  const poly = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const closed = layout.closed !== false && pts.length >= 3;
  const roomMark = closed
    ? `<polygon class="fp-room" points="${poly}"/>`
    : layout.walls
        .map((w) => {
          const a = toSvg(w.from, shiftedT);
          const b = toSvg(w.to, shiftedT);
          return `<line class="fp-room" x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" fill="none"/>`;
        })
        .join('\n  ');
  const center = pts.reduce(
    (acc, p) => ({ x: acc.x + p.x / pts.length, y: acc.y + p.y / pts.length }),
    { x: 0, y: 0 }
  );

  const labels = layout.walls.map((w) => {
    const label = 'P' + w.n + ' · ' + fmtMm(w.mm);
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
    return `<text x="${pos.x.toFixed(1)}" y="${pos.y.toFixed(1)}"${rot} text-anchor="middle" dominant-baseline="middle" class="fp-label">${escapeXml(label)}</text>`;
  });

  const footer = footerLines.length
    ? `<foreignObject x="10" y="${H - footerH}" width="${W - 20}" height="${footerH}">
    <div xmlns="http://www.w3.org/1999/xhtml" style="color:${pal.muted};font:10.5px 'Segoe UI',system-ui,sans-serif;text-align:center;line-height:1.4">${footerLines
      .map((l) => escapeXml(l))
      .join('<br/>')}</div>
  </foreignObject>`
    : '';

  const planHeading = layout.approximate ? 'Planta aproximada' : 'Planta à escala';
  const scaleMmCandidate = [2000, 1000, 500, 200].find(
    (mm) => shiftedT.scale > 0 && mm * shiftedT.scale >= 44 && mm * shiftedT.scale <= W * 0.42
  );
  const scaleBarSvg =
    !layout.approximate && scaleMmCandidate
      ? (() => {
          const barW = (scaleMmCandidate * shiftedT.scale).toFixed(1);
          const bx = W - 18 - Number(barW);
          const by = H - footerH - 12;
          const barLabel =
            scaleMmCandidate >= 1000 ? `${scaleMmCandidate / 1000} m` : `${scaleMmCandidate} mm`;
          return `<g class="fp-scale-bar" aria-label="Escala gráfica ${barLabel}"><line x1="${bx.toFixed(1)}" y1="${by}" x2="${(W - 18).toFixed(1)}" y2="${by}" stroke="${pal.muted}" stroke-width="2"/><line x1="${bx.toFixed(1)}" y1="${by - 3}" x2="${bx.toFixed(1)}" y2="${by + 3}" stroke="${pal.muted}" stroke-width="1.5"/><line x1="${(W - 18).toFixed(1)}" y1="${by - 3}" x2="${(W - 18).toFixed(1)}" y2="${by + 3}" stroke="${pal.muted}" stroke-width="1.5"/><text x="${(bx + Number(barW) / 2).toFixed(1)}" y="${by - 5}" text-anchor="middle" fill="${pal.muted}" font-size="9.5" font-family="Segoe UI,system-ui,sans-serif">${barLabel}</text></g>`;
        })()
      : '';

  return `<svg data-drawing-theme="${theme}" data-review-drawing="plan" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${planHeading}: ${escapeXml(shapeLabel)}, ${layout.wallCount} paredes">
  <style>
    [data-drawing-theme="${theme}"] .fp-bg { fill: ${pal.bg}; }
    [data-drawing-theme="${theme}"] .fp-room { fill: ${drawingColor('floor', theme)}18; stroke: ${drawingColor('wall', theme)}; stroke-width: 2.5; stroke-linejoin: round; stroke-linecap: round; }
    [data-drawing-theme="${theme}"] .fp-label { paint-order: stroke fill; stroke: ${pal.bg}; stroke-width: 5px; stroke-linejoin: round; fill: ${pal.text}; font: 700 14px "Segoe UI", system-ui, sans-serif; }
    [data-drawing-theme="${theme}"] .fp-entry { fill: ${pal.entry}; }
    [data-drawing-theme="${theme}"] .fp-title { fill: ${pal.text}; font: 600 15px "Segoe UI", system-ui, sans-serif; }
    [data-drawing-theme="${theme}"] .fp-open { stroke: ${pal.bg}; stroke-width: 1; }
    [data-drawing-theme="${theme}"] .fp-open-lab { paint-order: stroke fill; stroke: ${pal.bg}; stroke-width: 3px; fill: ${pal.text}; font: 600 10px "Segoe UI", system-ui, sans-serif; }
  </style>
  <rect class="fp-bg" width="${W}" height="${H}" rx="10"/>
  <text class="fp-title" x="${W / 2}" y="16" text-anchor="middle">${planHeading} · ${shapeLabel}</text>
  <text x="${W / 2}" y="32" text-anchor="middle" fill="${pal.muted}" font-size="10" font-family="Segoe UI,system-ui,sans-serif">Vista de cima · piso · X → · Z ↑ · Y = altura</text>
  ${roomMark}
  ${surfaceContextLabels('plan', [center], theme)}
  ${labels.join('\n  ')}
  ${openingMarks(layout, opts.positioned || [], shiftedT, theme).join('\n  ')}
  ${planOriginSvg(toSvg(planViewOrigin(layout.points), shiftedT), pal.muted)}
  ${scaleBarSvg}
  ${footer}
</svg>`;
}

/**
 * @param {{ walls?: { n: number, mm: number, from: {x:number,y:number}, to: {x:number,y:number} }[] }} layout
 * @param {{ wallN: number, offsetMm: number|null, kind: string }[]} positioned
 * @param {{ scale: number, offsetX: number, padTop: number }} t
 */
function openingMarks(layout, positioned, t, theme = 'dark') {
  /** @type {string[]} */
  const marks = [];
  const walls = Array.isArray(layout?.walls) ? layout.walls : [];
  for (const o of positioned) {
    const wall = walls.find((w) => w.n === o.wallN);
    if (!wall) continue;
    const len = wall.mm || 1;
    const ratio =
      o.offsetMm != null && Number.isFinite(o.offsetMm)
        ? Math.min(0.92, Math.max(0.08, o.offsetMm / len))
        : 0.5;
    const x = wall.from.x + (wall.to.x - wall.from.x) * ratio;
    const y = wall.from.y + (wall.to.y - wall.from.y) * ratio;
    const p = toSvg({ x, y }, t);
    const fill = drawingColor(o.kind, theme);
    const short =
      o.kind === 'door' ? 'Pt' : o.kind === 'window' ? 'Jn' : o.kind === 'pillar' ? 'Pl' : '·';
    marks.push(
      `<circle class="fp-open" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5.5" fill="${fill}"/>`
    );
    marks.push(
      `<text class="fp-open-lab" x="${p.x.toFixed(1)}" y="${(p.y - 9).toFixed(1)}" text-anchor="middle">${escapeXml(short)}</text>`
    );
  }
  return marks;
}
