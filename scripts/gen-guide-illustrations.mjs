import { drawingColor } from '../js/domain/drawingPalette.js';
/**
 * Gera ilustrações SVG simples e padronizadas para cada etapa do guia.
 * Estilo: flat, fundo escuro do app, setas de cota, leigo-friendly.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'guide');
mkdirSync(outDir, { recursive: true });

const BG = '#1a2332';
const STROKE = drawingColor('wall');
const ACCENT = '#3d9cf0';
const ACCENT2 = '#3ecf8e';
const FILL = '#243044';
const TEXT = '#e8eef6';
const MUTED = '#8b9cb3';
const WARN = '#f0b429';

function svg(inner, w = 640, h = 360) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img">
  <rect width="100%" height="100%" rx="16" fill="${BG}"/>
  ${inner}
</svg>
`;
}

function label(x, y, text, opts = {}) {
  const fill = opts.fill || TEXT;
  const size = opts.size || 15;
  const anchor = opts.anchor || 'middle';
  const weight = opts.weight || '600';
  return `<text x="${x}" y="${y}" fill="${fill}" stroke="${BG}" stroke-width="4" stroke-linejoin="round" paint-order="stroke fill" font-family="Segoe UI, system-ui, sans-serif" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}">${escapeXml(text)}</text>`;
}

function escapeXml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Seta de cota horizontal */
function dimH(x1, x2, y, caption) {
  const mid = (x1 + x2) / 2;
  return `
  <line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${ACCENT}" stroke-width="2.5"/>
  <polygon points="${x1},${y} ${x1 + 10},${y - 5} ${x1 + 10},${y + 5}" fill="${ACCENT}"/>
  <polygon points="${x2},${y} ${x2 - 10},${y - 5} ${x2 - 10},${y + 5}" fill="${ACCENT}"/>
  ${caption ? label(mid, y - 10, caption, { fill: ACCENT, size: 14 }) : ''}
  <line x1="${x1}" y1="${y - 14}" x2="${x1}" y2="${y + 14}" stroke="${ACCENT}" stroke-width="1.5" opacity="0.7"/>
  <line x1="${x2}" y1="${y - 14}" x2="${x2}" y2="${y + 14}" stroke="${ACCENT}" stroke-width="1.5" opacity="0.7"/>
  `;
}

/** Seta de cota vertical */
function dimV(x, y1, y2, caption) {
  const mid = (y1 + y2) / 2;
  return `
  <line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="${ACCENT}" stroke-width="2.5"/>
  <polygon points="${x},${y1} ${x - 5},${y1 + 10} ${x + 5},${y1 + 10}" fill="${ACCENT}"/>
  <polygon points="${x},${y2} ${x - 5},${y2 - 10} ${x + 5},${y2 - 10}" fill="${ACCENT}"/>
  ${caption ? label(x + 14, mid + 5, caption, { fill: ACCENT, size: 13, anchor: 'start' }) : ''}
  `;
}

function _roomPlan() {
  // simple L-ish kitchen rectangle with walls
  return `
  <rect x="80" y="60" width="400" height="240" fill="none" stroke="${STROKE}" stroke-width="8" rx="4"/>
  <rect x="88" y="68" width="384" height="224" fill="${FILL}" opacity="0.35"/>
  `;
}

function laserDot(x, y) {
  return `<circle cx="${x}" cy="${y}" r="6" fill="${ACCENT2}"/><circle cx="${x}" cy="${y}" r="12" fill="none" stroke="${ACCENT2}" stroke-width="2" opacity="0.5"/>`;
}

function tapeDevice(x, y) {
  return `
  <rect x="${x}" y="${y}" width="36" height="22" rx="4" fill="${ACCENT}" />
  <rect x="${x + 6}" y="${y + 5}" width="14" height="8" rx="1" fill="${BG}"/>
  ${label(x + 18, y + 38, 'D9 Pro', { size: 11, fill: MUTED })}
  `;
}

const illustrations = {
  // —— safety / setup ——
  safety_shoes: svg(`
    ${label(320, 40, 'Calçado antiderrapante', { size: 18 })}
    <ellipse cx="320" cy="280" rx="160" ry="18" fill="${FILL}"/>
    <path d="M200 250 Q240 180 280 220 L300 260 Q260 270 220 260 Z" fill="${ACCENT}" opacity="0.9"/>
    <path d="M360 250 Q400 180 440 220 L420 260 Q400 270 360 260 Z" fill="${ACCENT}" opacity="0.9"/>
    ${label(320, 320, 'Piso pode estar molhado perto da pia/tanque', { size: 13, fill: MUTED })}
  `),

  safety_pets_ladder: svg(`
    ${label(320, 36, 'Escada firme · não suba em móveis', { size: 17 })}
    <rect x="120" y="200" width="120" height="80" rx="6" fill="${FILL}" stroke="${STROKE}"/>
    ${label(180, 245, 'bancada', { size: 12, fill: MUTED })}
    <line x1="320" y1="80" x2="280" y2="300" stroke="${STROKE}" stroke-width="6"/>
    <line x1="360" y1="80" x2="400" y2="300" stroke="${STROKE}" stroke-width="6"/>
    <line x1="295" y1="140" x2="375" y2="140" stroke="${ACCENT}" stroke-width="4"/>
    <line x1="290" y1="200" x2="380" y2="200" stroke="${ACCENT}" stroke-width="4"/>
    <line x1="285" y1="260" x2="385" y2="260" stroke="${ACCENT}" stroke-width="4"/>
    ${label(480, 180, 'use escada', { fill: ACCENT2, size: 14 })}
    <path d="M480 200 L500 220 L460 220 Z" fill="${WARN}"/>
    ${label(480, 250, 'não!', { fill: WARN, size: 14 })}
    <line x1="150" y1="180" x2="210" y2="220" stroke="${WARN}" stroke-width="3"/>
    <line x1="210" y1="180" x2="150" y2="220" stroke="${WARN}" stroke-width="3"/>
  `),

  setup_photos: svg(`
    ${label(320, 36, 'Fotos de todos os ângulos', { size: 18 })}
    <rect x="80" y="70" width="140" height="100" rx="8" fill="${FILL}" stroke="${STROKE}"/>
    <rect x="250" y="70" width="140" height="100" rx="8" fill="${FILL}" stroke="${STROKE}"/>
    <rect x="420" y="70" width="140" height="100" rx="8" fill="${FILL}" stroke="${STROKE}"/>
    ${label(150, 125, 'ângulo 1', { size: 13, fill: MUTED })}
    ${label(320, 125, 'ângulo 2', { size: 13, fill: MUTED })}
    ${label(490, 125, 'ângulo 3', { size: 13, fill: MUTED })}
    <rect x="200" y="200" width="240" height="110" rx="10" fill="${FILL}" stroke="${ACCENT}" stroke-width="2"/>
    ${label(320, 250, 'croqui no papel', { size: 14 })}
    ${label(320, 275, 'Parede 1, 2, 3…', { size: 15 })}
  `),

  setup_datum: svg(`
    ${label(163, 54, 'Percurso em planta', { size: 20 })}
    ${label(474, 54, 'Parede vista pelo interior', { size: 20 })}
    <path d="M164 263 H281 V94 H44 V263 H120" fill="none" stroke="${STROKE}" stroke-width="5"/>
    <path d="M185 245 H261 V114 H64 V239 H104" fill="none" stroke="${ACCENT2}" stroke-width="3"/>
    <path d="M261 149 L254 162 H268 Z M149 114 L162 107 V121 Z M64 195 L57 182 H71 Z" fill="${ACCENT2}"/>
    <circle cx="164" cy="263" r="7" fill="${ACCENT2}"/>
    ${label(142, 303, 'Entrada / início', { size: 17 })}
    ${label(163, 334, 'Sentido anti-horário', { size: 15, fill: ACCENT2 })}
    <path d="M362 263 V94 H586 V263 Z" fill="${FILL}" stroke="${STROKE}" stroke-width="4"/>
    <path d="M362 128 V263 H548" fill="none" stroke="${ACCENT}" stroke-width="4"/>
    <path d="M362 121 L355 136 H369 Z M554 263 L539 256 V270 Z" fill="${ACCENT}"/>
    <circle cx="362" cy="263" r="8" fill="${ACCENT}"/>
    ${label(573, 269, 'X', { size: 17, fill: ACCENT })}
    ${label(379, 126, 'Y', { size: 17, fill: ACCENT })}
    <circle cx="409" cy="225" r="10" fill="none" stroke="${ACCENT}" stroke-width="2"/>
    <circle cx="409" cy="225" r="3" fill="${ACCENT}"/>
    ${label(424, 230, 'Z em sua direção', { size: 15, anchor: 'start', fill: ACCENT })}
    ${label(474, 303, 'Zero local no canto esquerdo', { size: 17 })}
    ${label(474, 334, 'Y = 0 no piso acabado', { size: 15, fill: ACCENT })}
  `),

  // —— walls ——
  wall_length: svg(`
    ${label(320, 36, 'Comprimento da parede', { size: 18 })}
    <rect x="60" y="100" width="520" height="28" fill="${STROKE}" rx="2"/>
    <rect x="60" y="128" width="520" height="12" fill="${FILL}"/>
    ${dimH(70, 570, 220, 'comprimento')}
    ${tapeDevice(80, 160)}
    <line x1="116" y1="171" x2="560" y2="171" stroke="${ACCENT2}" stroke-width="2" stroke-dasharray="8 5"/>
    ${laserDot(560, 171)}
    ${label(320, 300, 'Do canto ao canto · 3 leituras no mesmo vão', { size: 13, fill: MUTED })}
  `),

  room_width: svg(`
    ${label(320, 36, 'Largura do espaço (parede a parede)', { size: 17 })}
    <rect x="100" y="70" width="24" height="240" fill="${STROKE}"/>
    <rect x="516" y="70" width="24" height="240" fill="${STROKE}"/>
    ${dimH(124, 516, 190, 'largura')}
    ${tapeDevice(200, 240)}
    <line x1="236" y1="251" x2="500" y2="251" stroke="${ACCENT2}" stroke-width="2" stroke-dasharray="6 4"/>
    ${label(320, 320, 'Aponte o laser bem de frente (não na diagonal)', { size: 13, fill: MUTED })}
  `),

  pillar_width: svg(`
    ${label(320, 36, 'Pilar — largura', { size: 18 })}
    <rect x="240" y="80" width="160" height="200" fill="${drawingColor('structure')}22" stroke="${drawingColor('structure')}" stroke-width="4"/>
    ${dimH(240, 400, 300, 'largura')}
    ${label(320, 180, 'Pilar', { size: 16, fill: MUTED })}
  `),

  pillar_depth: svg(`
    ${label(320, 36, 'Pilar — profundidade', { size: 18 })}
    <rect x="220" y="90" width="200" height="120" fill="${drawingColor('structure')}22" stroke="${drawingColor('structure')}" stroke-width="4"/>
    ${dimV(450, 90, 210, 'profundidade')}
    ${label(320, 155, 'Pilar', { size: 16, fill: MUTED })}
    ${label(320, 300, 'Quanto o pilar “entra” no ambiente', { size: 13, fill: MUTED })}
  `),

  pillar_to_wall: svg(`
    ${label(320, 36, 'Pilar → parede adjacente', { size: 18 })}
    <rect x="80" y="80" width="20" height="220" fill="${STROKE}"/>
    <rect x="280" y="120" width="100" height="140" fill="${drawingColor('structure')}22" stroke="${drawingColor('structure')}" stroke-width="3"/>
    ${dimH(100, 280, 190, 'distância')}
    ${label(330, 195, 'pilar', { size: 13, fill: MUTED })}
    ${label(90, 320, 'parede', { size: 12, fill: MUTED, anchor: 'start' })}
  `),

  clearance: svg(`
    ${label(320, 36, 'Vão livre de circulação', { size: 18 })}
    <rect x="80" y="100" width="80" height="180" fill="${FILL}" stroke="${STROKE}"/>
    ${label(120, 195, 'pilar', { size: 12, fill: MUTED })}
    <rect x="480" y="100" width="80" height="180" fill="${FILL}" stroke="${STROKE}"/>
    ${label(520, 195, 'sala', { size: 12, fill: MUTED })}
    ${dimH(160, 480, 190, 'vão livre')}
    <path d="M220 250 L400 250" stroke="${ACCENT2}" stroke-width="3" marker-end="url(#a)"/>
    ${label(320, 310, 'Passagem mais estreita no caminho principal', { size: 13, fill: MUTED })}
  `),

  diagonal: svg(`
    ${label(320, 32, 'Diagonais · mantenha a orientação da vista', { size: 18 })}
    <rect x="120" y="85" width="400" height="205" fill="none" stroke="${STROKE}" stroke-width="4"/>
    <line x1="120" y1="290" x2="520" y2="85" stroke="${ACCENT}" stroke-width="3"/>
    <line x1="520" y1="290" x2="120" y2="85" stroke="${ACCENT2}" stroke-width="3" stroke-dasharray="10 6"/>
    ${label(98, 312, '0 · A', { fill: ACCENT, size: 14 })}
    ${label(538, 312, 'B', { fill: ACCENT2, size: 14 })}
    ${label(98, 75, 'D', { fill: ACCENT2, size: 14 })}
    ${label(538, 75, 'C', { fill: ACCENT, size: 14 })}
    ${label(225, 328, 'D1: A ↗ C', { fill: ACCENT, size: 14 })}
    ${label(425, 328, 'D2: B ↖ D', { fill: ACCENT2, size: 14 })}
    ${label(320, 58, 'Frontal: X → / Y ↑   ·   Piso: X → / Z ↑', { fill: MUTED, size: 13 })}
  `),

  // —— ceiling ——
  ceiling_plan: svg(`
    ${label(320, 32, 'Onde medir o pé-direito', { size: 21 })}
    <rect x="94" y="58" width="452" height="232" fill="none" stroke="${STROKE}" stroke-width="5"/>
    ${[
      [112, 76],
      [528, 76],
      [528, 272],
      [112, 272],
      [320, 76],
      [528, 174],
      [320, 272],
      [112, 174],
      [320, 174],
      [473, 216],
    ]
      .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7" fill="${ACCENT}"/>`)
      .join('')}
    <rect x="485" y="221" width="35" height="34" fill="${drawingColor('structure')}22" stroke="${drawingColor('structure')}" stroke-width="3"/>
    ${label(145, 97, 'Canto', { size: 17 })}
    ${label(320, 103, 'Meio da parede', { size: 17 })}
    ${label(320, 199, 'Centro', { size: 17 })}
    ${label(462, 199, 'Junto ao pilar', { size: 17 })}
    ${label(320, 328, 'Repita em cada canto e meio de parede', { size: 18 })}
  `),

  ceiling_height: svg(`
    ${label(320, 36, 'Pé-direito (piso → teto)', { size: 18 })}
    <rect x="100" y="70" width="360" height="18" fill="${drawingColor('ceiling')}"/>
    <rect x="100" y="280" width="360" height="18" fill="${drawingColor('floor')}"/>
    ${label(480, 84, 'teto', { size: 12, fill: MUTED, anchor: 'start' })}
    ${label(480, 294, 'piso (NPA)', { size: 12, fill: MUTED, anchor: 'start' })}
    ${dimV(280, 88, 280, 'altura')}
    ${tapeDevice(140, 160)}
    <line x1="158" y1="160" x2="158" y2="90" stroke="${ACCENT2}" stroke-width="2" stroke-dasharray="5 4"/>
    ${laserDot(158, 90)}
  `),

  ceiling_slope: svg(`
    ${label(320, 36, 'Inclinação do teto (Δh / L)', { size: 17 })}
    <line x1="80" y1="280" x2="560" y2="280" stroke="${drawingColor('floor')}" stroke-width="4"/>
    <line x1="80" y1="120" x2="560" y2="180" stroke="${drawingColor('ceiling')}" stroke-width="5"/>
    <path d="M120 280 V310 M500 280 V310" fill="none" stroke="${ACCENT}" stroke-dasharray="4 4"/>
    ${dimV(120, 125, 280, 'h1')}
    ${dimV(500, 172.5, 280, 'h2')}
    ${dimH(120, 500, 310, 'L no piso')}
    ${label(320, 90, 'Δh = |h1 − h2|  →  i% = (Δh/L)×100', { size: 13, fill: ACCENT })}
  `),

  // —— baseboard (rodapé) ——
  baseboard_height: svg(`
    ${label(320, 36, 'Rodapé — altura (NPA → topo)', { size: 17 })}
    <rect x="120" y="70" width="28" height="220" fill="${STROKE}"/>
    <rect x="148" y="240" width="36" height="50" fill="${drawingColor('baseboard')}" opacity="0.85"/>
    <rect x="100" y="290" width="400" height="16" fill="${drawingColor('floor')}"/>
    ${dimV(220, 240, 290, 'altura')}
    ${label(320, 200, 'parede', { size: 13, fill: MUTED })}
    ${label(166, 270, 'rodapé', { size: 12, fill: TEXT, anchor: 'start' })}
    ${label(320, 330, 'Do piso acabado até o topo do rodapé', { size: 13, fill: MUTED })}
  `),

  baseboard_thickness: svg(`
    ${label(320, 36, 'Rodapé — espessura / projeção', { size: 17 })}
    <rect x="200" y="80" width="24" height="200" fill="${STROKE}"/>
    <rect x="224" y="220" width="50" height="60" fill="${drawingColor('baseboard')}" opacity="0.85"/>
    <rect x="160" y="280" width="320" height="16" fill="${drawingColor('floor')}"/>
    ${dimH(224, 274, 200, 'espessura')}
    ${label(212, 150, 'parede', { size: 12, fill: MUTED })}
    ${label(320, 320, 'Quanto o rodapé “sai” da parede', { size: 13, fill: MUTED })}
  `),

  baseboard_note: svg(`
    ${label(320, 36, 'Rodapé — onde existe e observações', { size: 16 })}
    <rect x="80" y="90" width="480" height="18" fill="${STROKE}"/>
    <rect x="80" y="108" width="480" height="40" fill="${drawingColor('baseboard')}" opacity="0.5"/>
    <rect x="200" y="90" width="80" height="58" fill="${BG}" stroke="${WARN}" stroke-width="2" stroke-dasharray="5 4"/>
    ${label(240, 125, 'vão', { size: 12, fill: WARN })}
    ${label(320, 180, 'Marque no croqui: paredes com / sem rodapé', { size: 14 })}
    ${label(320, 220, 'Material · se mantém ou remove · trechos quebrados', { size: 13, fill: MUTED })}
    ${label(320, 280, 'Importante para sapatas e módulos baixos', { size: 13, fill: ACCENT2 })}
  `),

  // —— openings ——
  door_width: svg(`
    ${label(320, 36, 'Porta — largura do vão', { size: 18 })}
    <rect x="200" y="60" width="20" height="250" fill="${drawingColor('door')}"/>
    <rect x="420" y="60" width="20" height="250" fill="${drawingColor('door')}"/>
    <rect x="220" y="70" width="200" height="230" fill="${drawingColor('door')}22" opacity="0.5" stroke="${drawingColor('door')}" stroke-dasharray="6 4"/>
    ${dimH(220, 420, 320, 'largura livre')}
  `),

  door_height: svg(`
    ${label(320, 36, 'Porta — altura do vão', { size: 18 })}
    <rect x="200" y="50" width="240" height="16" fill="${drawingColor('door')}"/>
    <rect x="200" y="66" width="16" height="230" fill="${drawingColor('door')}"/>
    <rect x="424" y="66" width="16" height="230" fill="${drawingColor('door')}"/>
    <rect x="200" y="296" width="240" height="16" fill="${drawingColor('floor')}"/>
    ${dimV(480, 66, 296, 'altura')}
    ${label(320, 330, 'Do piso até a verga (topo do vão)', { size: 13, fill: MUTED })}
  `),

  door_to_corner: svg(`
    ${label(320, 36, 'Porta — distância até o canto', { size: 17 })}
    <rect x="80" y="80" width="16" height="220" fill="${STROKE}"/>
    <rect x="250" y="100" width="18" height="180" fill="${drawingColor('door')}"/>
    <rect x="268" y="100" width="18" height="180" fill="${drawingColor('door')}"/>
    ${dimH(96, 250, 200, 'até o batente')}
    ${label(90, 320, 'canto', { size: 12, fill: MUTED, anchor: 'start' })}
    ${label(270, 320, 'porta', { size: 12, fill: MUTED })}
  `),

  window_width: svg(`
    ${label(320, 36, 'Janela — largura do vão', { size: 18 })}
    <rect x="140" y="100" width="360" height="160" fill="${drawingColor('window')}22" stroke="${drawingColor('window')}" stroke-width="5"/>
    <line x1="320" y1="100" x2="320" y2="260" stroke="${drawingColor('window')}" stroke-width="3"/>
    ${dimH(140, 500, 300, 'largura total')}
    ${label(320, 180, 'vidro / folhas', { size: 13, fill: MUTED })}
  `),

  window_sill: svg(`
    ${label(320, 36, 'Peitoril — altura do piso', { size: 18 })}
    <rect x="120" y="280" width="400" height="16" fill="${drawingColor('floor')}"/>
    <rect x="180" y="120" width="280" height="100" fill="${drawingColor('window')}22" stroke="${drawingColor('window')}" stroke-width="4"/>
    <rect x="180" y="220" width="280" height="20" fill="${ACCENT}" opacity="0.7"/>
    ${dimV(500, 240, 280, 'peitoril')}
    ${label(320, 330, 'Do NPA até a face superior do peitoril', { size: 13, fill: MUTED })}
  `),

  window_opening_h: svg(`
    ${label(320, 36, 'Altura do vão da janela', { size: 18 })}
    <rect x="180" y="80" width="280" height="180" fill="${drawingColor('window')}22" stroke="${drawingColor('window')}" stroke-width="5"/>
    ${dimV(500, 80, 260, 'altura do vão')}
    ${label(320, 300, 'Do peitoril até o topo do vão', { size: 13, fill: MUTED })}
  `),

  // —— appliances ——
  fridge_width: svg(`
    ${label(320, 36, 'Geladeira — largura', { size: 18 })}
    <rect x="220" y="70" width="200" height="230" rx="8" fill="${drawingColor('other')}22" stroke="${drawingColor('other')}" stroke-width="4"/>
    <line x1="320" y1="70" x2="320" y2="300" stroke="${drawingColor('other')}" stroke-width="2"/>
    <circle cx="300" cy="180" r="4" fill="${MUTED}"/>
    <circle cx="340" cy="180" r="4" fill="${MUTED}"/>
    ${dimH(220, 420, 320, 'largura')}
  `),

  fridge_depth: svg(`
    ${label(320, 36, 'Geladeira — profundidade', { size: 18 })}
    <rect x="160" y="100" width="280" height="160" rx="6" fill="${drawingColor('other')}22" stroke="${drawingColor('other')}" stroke-width="4"/>
    ${label(200, 180, 'parede', { size: 12, fill: MUTED, anchor: 'start' })}
    ${label(380, 180, 'frente', { size: 12, fill: MUTED })}
    ${dimH(160, 440, 300, 'profundidade')}
  `),

  fridge_height: svg(`
    ${label(320, 36, 'Geladeira — altura', { size: 18 })}
    <rect x="240" y="70" width="160" height="220" rx="8" fill="${drawingColor('other')}22" stroke="${drawingColor('other')}" stroke-width="4"/>
    <rect x="200" y="290" width="240" height="12" fill="${drawingColor('floor')}"/>
    ${dimV(430, 70, 290, 'altura')}
  `),

  stove_width: svg(`
    ${label(320, 36, 'Fogão — largura', { size: 18 })}
    <rect x="180" y="140" width="280" height="120" rx="6" fill="${drawingColor('other')}22" stroke="${drawingColor('other')}" stroke-width="4"/>
    <circle cx="240" cy="190" r="22" fill="none" stroke="${MUTED}" stroke-width="3"/>
    <circle cx="320" cy="190" r="22" fill="none" stroke="${MUTED}" stroke-width="3"/>
    <circle cx="400" cy="190" r="22" fill="none" stroke="${MUTED}" stroke-width="3"/>
    ${dimH(180, 460, 300, 'largura')}
  `),

  counter_length: svg(`
    ${label(320, 36, 'Bancada — comprimento', { size: 18 })}
    <rect x="80" y="140" width="480" height="70" rx="4" fill="${drawingColor('counter')}22" stroke="${drawingColor('counter')}" stroke-width="3"/>
    <rect x="80" y="210" width="480" height="40" fill="${drawingColor('counter')}" opacity="0.5"/>
    ${dimH(80, 560, 280, 'comprimento do trecho')}
  `),

  counter_depth: svg(`
    ${label(320, 36, 'Bancada — profundidade', { size: 18 })}
    <rect x="200" y="100" width="240" height="160" rx="4" fill="${drawingColor('counter')}22" stroke="${drawingColor('counter')}" stroke-width="3"/>
    ${label(220, 140, 'parede', { size: 12, fill: MUTED, anchor: 'start' })}
    ${label(360, 240, 'borda', { size: 12, fill: MUTED })}
    ${dimV(480, 100, 260, 'profundidade')}
  `),

  countertop_height: svg(`
    ${label(320, 36, 'Altura da bancada (NPA)', { size: 18 })}
    <rect x="160" y="160" width="280" height="24" fill="${drawingColor('counter')}" opacity="0.8"/>
    <rect x="160" y="184" width="280" height="90" fill="${drawingColor('counter')}22" stroke="${drawingColor('counter')}"/>
    <rect x="140" y="280" width="320" height="16" fill="${drawingColor('floor')}"/>
    ${dimV(480, 160, 280, 'altura')}
    ${label(320, 320, 'Piso acabado → face superior do tampo', { size: 13, fill: MUTED })}
  `),

  tank_height: svg(`
    ${label(320, 36, 'Altura do tanque (borda)', { size: 18 })}
    <rect x="200" y="120" width="240" height="100" rx="8" fill="${drawingColor('plumbing')}22" stroke="${drawingColor('plumbing')}" stroke-width="4"/>
    <ellipse cx="320" cy="170" rx="70" ry="30" fill="${BG}" stroke="${drawingColor('plumbing')}" stroke-width="2"/>
    <rect x="180" y="280" width="280" height="16" fill="${drawingColor('floor')}"/>
    ${dimV(480, 120, 280, 'até a borda')}
  `),

  sink_outer: svg(`
    ${label(320, 36, 'Tanque/cuba — largura externa', { size: 17 })}
    <rect x="160" y="100" width="320" height="160" rx="10" fill="${drawingColor('plumbing')}22" stroke="${drawingColor('plumbing')}" stroke-width="4"/>
    <ellipse cx="320" cy="180" rx="90" ry="45" fill="${BG}" stroke="${drawingColor('plumbing')}" stroke-width="2"/>
    ${dimH(160, 480, 300, 'largura externa')}
  `),

  // —— MEP ——
  outlet_height: svg(`
    ${label(320, 36, 'Tomada — altura do piso (NPA)', { size: 17 })}
    <rect x="280" y="100" width="80" height="60" rx="6" fill="${drawingColor('electrical')}22" stroke="${drawingColor('electrical')}" stroke-width="3"/>
    <circle cx="305" cy="130" r="8" fill="none" stroke="${MUTED}" stroke-width="2"/>
    <circle cx="335" cy="130" r="8" fill="none" stroke="${MUTED}" stroke-width="2"/>
    <rect x="200" y="280" width="240" height="14" fill="${drawingColor('floor')}"/>
    ${dimV(400, 130, 280, 'altura')}
    ${label(320, 320, 'Do piso acabado até o centro da tomada', { size: 13, fill: MUTED })}
  `),

  switch_height: svg(`
    ${label(320, 36, 'Interruptor — altura do piso', { size: 17 })}
    <rect x="290" y="90" width="60" height="90" rx="6" fill="${drawingColor('electrical')}22" stroke="${drawingColor('electrical')}" stroke-width="3"/>
    <rect x="305" y="110" width="30" height="40" rx="3" fill="${BG}" stroke="${MUTED}"/>
    <rect x="200" y="280" width="240" height="14" fill="${drawingColor('floor')}"/>
    ${dimV(400, 135, 280, 'altura')}
  `),

  water_note: svg(`
    ${label(320, 36, 'Pontos de água, esgoto e gás', { size: 17 })}
    <circle cx="180" cy="160" r="36" fill="none" stroke="${drawingColor('plumbing')}" stroke-width="3"/>
    ${label(180, 165, 'água', { size: 13, fill: drawingColor('plumbing') })}
    <circle cx="320" cy="160" r="36" fill="none" stroke="${drawingColor('plumbing')}" stroke-width="3"/>
    ${label(320, 165, 'esgoto', { size: 12, fill: drawingColor('plumbing') })}
    <circle cx="460" cy="160" r="36" fill="none" stroke="${drawingColor('gas')}" stroke-width="3"/>
    ${label(460, 165, 'gás', { size: 13, fill: drawingColor('gas') })}
    ${label(320, 260, 'Anote no croqui a posição aproximada', { size: 14, fill: MUTED })}
    ${label(320, 290, 'Não desconecte registros sem necessidade', { size: 13, fill: MUTED })}
  `),

  tile_note: svg(`
    ${label(320, 36, 'Piso, azulejo e irregularidades', { size: 17 })}
    ${[0, 1, 2, 3]
      .map((r) =>
        [0, 1, 2, 3]
          .map((c) => {
            const x = 160 + c * 70;
            const y = 80 + r * 50;
            return `<rect x="${x}" y="${y}" width="66" height="46" fill="${FILL}" stroke="${drawingColor('floor')}" stroke-width="1.5"/>`;
          })
          .join('')
      )
      .join('')}
    ${label(320, 310, 'Anote tamanho, desnível, rachadura, o que é fixo/móvel', { size: 13, fill: MUTED })}
  `),

  esquadro: svg(`
    ${label(320, 36, 'Conferir diagonais e lados', { size: 21 })}
    <path d="M106 85 H534 L472 256 H168 Z" fill="none" stroke="${STROKE}" stroke-width="5"/>
    <line x1="168" y1="256" x2="534" y2="85" stroke="${ACCENT}" stroke-width="3"/>
    <line x1="472" y1="256" x2="106" y2="85" stroke="${ACCENT2}" stroke-width="3"/>
    ${label(399, 126, 'D1', { size: 17, fill: ACCENT })}
    ${label(241, 126, 'D2', { size: 17, fill: ACCENT2 })}
    ${label(320, 296, 'Até um trapézio pode ter diagonais iguais.', { size: 18 })}
    ${label(320, 328, 'Confira também lados e ângulos dos cantos.', { size: 17 })}
  `),

  generic_note: svg(`
    ${label(320, 40, 'Anotação desta etapa', { size: 18 })}
    <rect x="140" y="90" width="360" height="200" rx="12" fill="${FILL}" stroke="${STROKE}" stroke-width="2"/>
    <line x1="180" y1="140" x2="460" y2="140" stroke="${MUTED}" stroke-width="2"/>
    <line x1="180" y1="180" x2="420" y2="180" stroke="${MUTED}" stroke-width="2"/>
    <line x1="180" y1="220" x2="400" y2="220" stroke="${MUTED}" stroke-width="2"/>
    ${label(320, 320, 'Escreva o que observar — sem número de trena', { size: 13, fill: MUTED })}
  `),
};

// Write unique illustration files. O mapeamento step id → arquivo .svg de
// verdade (usado em runtime) vive só em js/domain/guideImages.js — um
// `stepMap`/manifest.json duplicado aqui já tinha divergido para IDs de
// etapa legados/pré-migração (wall_A_length, width_zone_1, etc.) e não era
// lido por nenhum código (achado baixo da auditoria 2026-07-25). Gerar só
// os arquivos .svg evita ter duas fontes de verdade para a mesma coisa.
for (const [key, content] of Object.entries(illustrations)) {
  writeFileSync(join(outDir, `${key}.svg`), content, 'utf8');
}

console.log('Generated', Object.keys(illustrations).length, 'SVG templates');
console.log('Out:', outDir);
