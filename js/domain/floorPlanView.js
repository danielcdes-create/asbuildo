// @ts-check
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
 * @param {number} mm
 * @returns {string}
 */
export function fmtMm(mm) {
  return `${Math.round(mm).toLocaleString('pt-BR')} mm`;
}

/**
 * SVG de "planta indisponível" com o motivo (mesma moldura visual do plano
 * real, para o painel na revisão não pular de layout quando alterna).
 * @param {string} reason
 * @param {{ width?: number, height?: number }} [opts]
 */
export function unavailableSvg(reason, opts = {}) {
  const W = opts.width || 360;
  const H = opts.height || 320;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" role="img" aria-label="Planta à escala indisponível: ${escapeXml(reason)}">
  <style>
    .fp-bg { fill: #1a2332; }
    .fp-msg { fill: #8b9cb3; font: 12px "Segoe UI", system-ui, sans-serif; }
  </style>
  <rect class="fp-bg" width="${W}" height="${H}" rx="10"/>
  <foreignObject x="16" y="${H / 2 - 30}" width="${W - 32}" height="60">
    <div xmlns="http://www.w3.org/1999/xhtml" style="color:#8b9cb3;font:12px 'Segoe UI',system-ui,sans-serif;text-align:center">${escapeXml(reason)}</div>
  </foreignObject>
</svg>`;
}

/**
 * @param {unknown} v
 */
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
 * @param {{ width?: number, height?: number, idPrefix?: string, positioned?: { id: string, title: string, mm: number, wallN: number, offsetMm: number|null, kind: string }[] }} [opts]
 * @returns {string}
 */
export function generateFloorPlanSvg(layout, openings = [], opts = {}) {
  if (!layout.ok) return unavailableSvg(layout.reason, opts);

  const W = opts.width || 380;
  const H = opts.height || 340;

  const shapeLabel = layout.shape === 'l-shape' ? 'planta em "L"' : 'planta retangular';
  const approxNote = layout.approximate
    ? layout.shape === 'l-shape'
      ? `Aproximada — ajuste entre as 6 paredes: Δ${fmtMm(layout.fitErrorMm)}. Comprimentos reais na tabela.`
      : 'Aproximado — retângulo pela média das paredes opostas; comprimentos reais na tabela.'
    : '';
  // Máx. 4 itens no rodapé (até 9 são possíveis — 3 portas+3 janelas+3
  // pilares — o resto conta na tabela de medidas, o rodapé é só um aviso).
  const shownOpenings = openings.slice(0, 4);
  const extraOpenings = openings.length - shownOpenings.length;
  const openingsNote = openings.length
    ? `Não posicionados (sem parede associada na coleta): ${shownOpenings
        .map((o) => `${escapeXml(o.title)} (${escapeXml(fmtMm(o.mm))})`)
        .join(' · ')}${extraOpenings > 0 ? ` · +${extraOpenings} mais (ver tabela)` : ''}`
    : '';
  const footerLines = [approxNote, openingsNote].filter(Boolean);
  // Rodapé em foreignObject (não <text> puro) porque o texto quebra linha
  // sozinho via CSS — uma <text> de SVG nunca quebra e vazava do viewBox.
  // Orçamento generoso (cada linha lógica pode quebrar em 2 linhas visuais).
  const footerH = footerLines.length ? 30 * footerLines.length + 10 : 0;

  const titleH = 26;
  const pad = 20;
  const t = fitTransform(layout.boundsMm, W, H - titleH - footerH, pad);
  // fitTransform assume origem em (0,0); desloca tudo titleH px pra baixo
  // pra abrir espaço pro título no topo.
  const shiftedT = { ...t, padTop: t.padTop + titleH };
  const pts = layout.points.map((p) => toSvg(p, shiftedT));
  const poly = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const center = pts.reduce(
    (acc, p) => ({ x: acc.x + p.x / pts.length, y: acc.y + p.y / pts.length }),
    { x: 0, y: 0 }
  );

  const labels = layout.walls.map((w) => {
    const mid = toSvg(w.midpoint, shiftedT);
    const dx = mid.x - center.x;
    const dy = mid.y - center.y;
    const len = Math.hypot(dx, dy) || 1;
    const offset = 13;
    const lx = mid.x + (dx / len) * offset;
    const ly = mid.y + (dy / len) * offset;
    const isEntry = w.n === 1;
    return `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" class="${
      isEntry ? 'fp-label fp-entry' : 'fp-label'
    }">P${w.n} · ${escapeXml(fmtMm(w.mm))}</text>`;
  });

  const footer = footerLines.length
    ? `<foreignObject x="10" y="${H - footerH}" width="${W - 20}" height="${footerH}">
    <div xmlns="http://www.w3.org/1999/xhtml" style="color:#8b9cb3;font:10.5px 'Segoe UI',system-ui,sans-serif;text-align:center;line-height:1.4">${footerLines
      .map((l) => escapeXml(l))
      .join('<br/>')}</div>
  </foreignObject>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" role="img" aria-label="Planta à escala: ${escapeXml(shapeLabel)}, ${layout.wallCount} paredes">
  <style>
    .fp-bg { fill: #1a2332; }
    .fp-room { fill: #243044; stroke: #e8eef6; stroke-width: 2.5; stroke-linejoin: round; }
    .fp-label { fill: #3d9cf0; font: 700 14px "Segoe UI", system-ui, sans-serif; }
    .fp-entry { fill: #3ecf8e; }
    .fp-title { fill: #e8eef6; font: 600 15px "Segoe UI", system-ui, sans-serif; }
    .fp-open { stroke: #1a2332; stroke-width: 1; }
    .fp-open-lab { fill: #e8eef6; font: 600 10px "Segoe UI", system-ui, sans-serif; }
  </style>
  <rect class="fp-bg" width="${W}" height="${H}" rx="10"/>
  <text class="fp-title" x="${W / 2}" y="16" text-anchor="middle">Planta à escala · ${shapeLabel}</text>
  <polygon class="fp-room" points="${poly}"/>
  ${labels.join('\n  ')}
  ${openingMarks(layout, opts.positioned || [], shiftedT).join('\n  ')}
  ${footer}
</svg>`;
}

/**
 * @param {{ walls?: { n: number, mm: number, from: {x:number,y:number}, to: {x:number,y:number} }[] }} layout
 * @param {{ wallN: number, offsetMm: number|null, kind: string }[]} positioned
 * @param {{ scale: number, offsetX: number, padTop: number }} t
 */
function openingMarks(layout, positioned, t) {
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
    const fill = o.kind === 'door' ? '#e8c547' : o.kind === 'window' ? '#3d9cf0' : '#c084fc';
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
