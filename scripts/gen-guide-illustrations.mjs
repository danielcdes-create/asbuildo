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
const STROKE = '#8b9cb3';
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
  return `<text x="${x}" y="${y}" fill="${fill}" font-family="Segoe UI, system-ui, sans-serif" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}">${escapeXml(text)}</text>`;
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

function roomPlan() {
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
    ${label(320, 275, 'parede A, B, C…', { size: 12, fill: MUTED })}
  `),

  setup_datum: svg(`
    ${label(320, 36, 'Ponto de origem (datum)', { size: 18 })}
    <rect x="100" y="80" width="420" height="220" fill="none" stroke="${STROKE}" stroke-width="6"/>
    <circle cx="120" cy="280" r="14" fill="${ACCENT2}"/>
    ${label(120, 310, 'ORIGEM', { fill: ACCENT2, size: 13 })}
    ${dimH(120, 480, 200, 'medir a partir daqui')}
    ${tapeDevice(140, 100)}
    <line x1="176" y1="111" x2="480" y2="111" stroke="${ACCENT2}" stroke-width="2" stroke-dasharray="6 4"/>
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
    <rect x="240" y="80" width="160" height="200" fill="${FILL}" stroke="${STROKE}" stroke-width="4"/>
    ${dimH(240, 400, 300, 'largura')}
    ${label(320, 180, 'Pilar', { size: 16, fill: MUTED })}
  `),

  pillar_depth: svg(`
    ${label(320, 36, 'Pilar — profundidade', { size: 18 })}
    <rect x="220" y="90" width="200" height="120" fill="${FILL}" stroke="${STROKE}" stroke-width="4"/>
    ${dimV(450, 90, 210, 'profundidade')}
    ${label(320, 155, 'Pilar', { size: 16, fill: MUTED })}
    ${label(320, 300, 'Quanto o pilar “entra” no ambiente', { size: 13, fill: MUTED })}
  `),

  pillar_to_wall: svg(`
    ${label(320, 36, 'Pilar → parede adjacente', { size: 18 })}
    <rect x="80" y="80" width="20" height="220" fill="${STROKE}"/>
    <rect x="280" y="120" width="100" height="140" fill="${FILL}" stroke="${STROKE}" stroke-width="3"/>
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
    ${label(320, 36, 'Diagonal do ambiente (esquadro)', { size: 18 })}
    <rect x="120" y="80" width="400" height="220" fill="none" stroke="${STROKE}" stroke-width="6"/>
    <line x1="120" y1="80" x2="520" y2="300" stroke="${ACCENT}" stroke-width="3" stroke-dasharray="10 6"/>
    <circle cx="120" cy="80" r="8" fill="${ACCENT2}"/>
    <circle cx="520" cy="300" r="8" fill="${ACCENT2}"/>
    ${label(320, 180, 'diagonal', { fill: ACCENT, size: 15 })}
    ${label(320, 330, 'Compare as duas diagonais do retângulo', { size: 13, fill: MUTED })}
  `),

  // —— ceiling ——
  ceiling_plan: svg(`
    ${label(320, 32, 'Onde medir o pé-direito', { size: 17 })}
    <rect x="100" y="60" width="440" height="240" fill="none" stroke="${STROKE}" stroke-width="5"/>
    ${['M120,80', 'M520,80', 'M120,280', 'M520,280', 'M320,180', 'M400,200'].map((p, i) => {
      const [x, y] = p.slice(1).split(',').map(Number);
      return `<circle cx="${x}" cy="${y}" r="10" fill="${i < 4 ? ACCENT : ACCENT2}"/>`;
    }).join('')}
    ${label(120, 100, 'cantos', { size: 11, fill: MUTED })}
    ${label(320, 200, 'centro', { size: 11, fill: ACCENT2 })}
    ${label(420, 220, 'pilar', { size: 11, fill: ACCENT2 })}
    ${label(320, 330, 'A cada 1–1,5 m na parede · densificar se desnível', { size: 12, fill: MUTED })}
  `),

  ceiling_height: svg(`
    ${label(320, 36, 'Pé-direito (piso → teto)', { size: 18 })}
    <rect x="100" y="70" width="360" height="18" fill="${STROKE}"/>
    <rect x="100" y="280" width="360" height="18" fill="${STROKE}"/>
    ${label(480, 84, 'teto', { size: 12, fill: MUTED, anchor: 'start' })}
    ${label(480, 294, 'piso (NPA)', { size: 12, fill: MUTED, anchor: 'start' })}
    ${dimV(280, 88, 280, 'altura')}
    ${tapeDevice(140, 160)}
    <line x1="158" y1="160" x2="158" y2="90" stroke="${ACCENT2}" stroke-width="2" stroke-dasharray="5 4"/>
    ${laserDot(158, 90)}
  `),

  ceiling_slope: svg(`
    ${label(320, 36, 'Inclinação do teto (Δh / L)', { size: 17 })}
    <line x1="80" y1="280" x2="560" y2="280" stroke="${STROKE}" stroke-width="4"/>
    <line x1="80" y1="120" x2="560" y2="180" stroke="${STROKE}" stroke-width="5"/>
    ${dimV(120, 120, 280, 'h1')}
    ${dimV(500, 180, 280, 'h2')}
    ${dimH(120, 500, 310, 'L no piso')}
    ${label(320, 90, 'Δh = |h1 − h2|  →  i% = (Δh/L)×100', { size: 13, fill: ACCENT })}
  `),

  // —— baseboard (rodapé) ——
  baseboard_height: svg(`
    ${label(320, 36, 'Rodapé — altura (NPA → topo)', { size: 17 })}
    <rect x="120" y="70" width="28" height="220" fill="${STROKE}"/>
    <rect x="148" y="240" width="36" height="50" fill="${ACCENT}" opacity="0.85"/>
    <rect x="100" y="290" width="400" height="16" fill="${STROKE}"/>
    ${dimV(220, 240, 290, 'altura')}
    ${label(320, 200, 'parede', { size: 13, fill: MUTED })}
    ${label(166, 270, 'rodapé', { size: 12, fill: TEXT, anchor: 'start' })}
    ${label(320, 330, 'Do piso acabado até o topo do rodapé', { size: 13, fill: MUTED })}
  `),

  baseboard_thickness: svg(`
    ${label(320, 36, 'Rodapé — espessura / projeção', { size: 17 })}
    <rect x="200" y="80" width="24" height="200" fill="${STROKE}"/>
    <rect x="224" y="220" width="50" height="60" fill="${ACCENT}" opacity="0.85"/>
    <rect x="160" y="280" width="320" height="16" fill="${STROKE}"/>
    ${dimH(224, 274, 200, 'espessura')}
    ${label(212, 150, 'parede', { size: 12, fill: MUTED })}
    ${label(320, 320, 'Quanto o rodapé “sai” da parede', { size: 13, fill: MUTED })}
  `),

  baseboard_note: svg(`
    ${label(320, 36, 'Rodapé — onde existe e observações', { size: 16 })}
    <rect x="80" y="90" width="480" height="18" fill="${STROKE}"/>
    <rect x="80" y="108" width="480" height="40" fill="${ACCENT}" opacity="0.5"/>
    <rect x="200" y="90" width="80" height="58" fill="${BG}" stroke="${WARN}" stroke-width="2" stroke-dasharray="5 4"/>
    ${label(240, 125, 'vão', { size: 12, fill: WARN })}
    ${label(320, 180, 'Marque no croqui: paredes com / sem rodapé', { size: 14 })}
    ${label(320, 220, 'Material · se mantém ou remove · trechos quebrados', { size: 13, fill: MUTED })}
    ${label(320, 280, 'Importante para sapatas e módulos baixos', { size: 13, fill: ACCENT2 })}
  `),

  // —— openings ——
  door_width: svg(`
    ${label(320, 36, 'Porta — largura do vão', { size: 18 })}
    <rect x="200" y="60" width="20" height="250" fill="${STROKE}"/>
    <rect x="420" y="60" width="20" height="250" fill="${STROKE}"/>
    <rect x="220" y="70" width="200" height="230" fill="${FILL}" opacity="0.5" stroke="${ACCENT}" stroke-dasharray="6 4"/>
    ${dimH(220, 420, 320, 'largura livre')}
  `),

  door_height: svg(`
    ${label(320, 36, 'Porta — altura do vão', { size: 18 })}
    <rect x="200" y="50" width="240" height="16" fill="${STROKE}"/>
    <rect x="200" y="66" width="16" height="230" fill="${STROKE}"/>
    <rect x="424" y="66" width="16" height="230" fill="${STROKE}"/>
    <rect x="200" y="296" width="240" height="16" fill="${STROKE}"/>
    ${dimV(480, 66, 296, 'altura')}
    ${label(320, 330, 'Do piso até a verga (topo do vão)', { size: 13, fill: MUTED })}
  `),

  door_to_corner: svg(`
    ${label(320, 36, 'Porta — distância até o canto', { size: 17 })}
    <rect x="80" y="80" width="16" height="220" fill="${STROKE}"/>
    <rect x="250" y="100" width="18" height="180" fill="${STROKE}"/>
    <rect x="268" y="100" width="18" height="180" fill="${STROKE}"/>
    ${dimH(96, 250, 200, 'até o batente')}
    ${label(90, 320, 'canto', { size: 12, fill: MUTED, anchor: 'start' })}
    ${label(270, 320, 'porta', { size: 12, fill: MUTED })}
  `),

  window_width: svg(`
    ${label(320, 36, 'Janela — largura do vão', { size: 18 })}
    <rect x="140" y="100" width="360" height="160" fill="${FILL}" stroke="${STROKE}" stroke-width="5"/>
    <line x1="320" y1="100" x2="320" y2="260" stroke="${STROKE}" stroke-width="3"/>
    ${dimH(140, 500, 300, 'largura total')}
    ${label(320, 180, 'vidro / folhas', { size: 13, fill: MUTED })}
  `),

  window_sill: svg(`
    ${label(320, 36, 'Peitoril — altura do piso', { size: 18 })}
    <rect x="120" y="280" width="400" height="16" fill="${STROKE}"/>
    <rect x="180" y="120" width="280" height="100" fill="${FILL}" stroke="${STROKE}" stroke-width="4"/>
    <rect x="180" y="220" width="280" height="20" fill="${ACCENT}" opacity="0.7"/>
    ${dimV(500, 240, 280, 'peitoril')}
    ${label(320, 330, 'Do NPA até a face superior do peitoril', { size: 13, fill: MUTED })}
  `),

  window_opening_h: svg(`
    ${label(320, 36, 'Altura do vão da janela', { size: 18 })}
    <rect x="180" y="80" width="280" height="180" fill="${FILL}" stroke="${STROKE}" stroke-width="5"/>
    ${dimV(500, 80, 260, 'altura do vão')}
    ${label(320, 300, 'Do peitoril até o topo do vão', { size: 13, fill: MUTED })}
  `),

  // —— appliances ——
  fridge_width: svg(`
    ${label(320, 36, 'Geladeira — largura', { size: 18 })}
    <rect x="220" y="70" width="200" height="230" rx="8" fill="${FILL}" stroke="${STROKE}" stroke-width="4"/>
    <line x1="320" y1="70" x2="320" y2="300" stroke="${STROKE}" stroke-width="2"/>
    <circle cx="300" cy="180" r="4" fill="${MUTED}"/>
    <circle cx="340" cy="180" r="4" fill="${MUTED}"/>
    ${dimH(220, 420, 320, 'largura')}
  `),

  fridge_depth: svg(`
    ${label(320, 36, 'Geladeira — profundidade', { size: 18 })}
    <rect x="160" y="100" width="280" height="160" rx="6" fill="${FILL}" stroke="${STROKE}" stroke-width="4"/>
    ${label(200, 180, 'parede', { size: 12, fill: MUTED, anchor: 'start' })}
    ${label(380, 180, 'frente', { size: 12, fill: MUTED })}
    ${dimH(160, 440, 300, 'profundidade')}
  `),

  fridge_height: svg(`
    ${label(320, 36, 'Geladeira — altura', { size: 18 })}
    <rect x="240" y="70" width="160" height="220" rx="8" fill="${FILL}" stroke="${STROKE}" stroke-width="4"/>
    <rect x="200" y="290" width="240" height="12" fill="${STROKE}"/>
    ${dimV(430, 70, 290, 'altura')}
  `),

  stove_width: svg(`
    ${label(320, 36, 'Fogão — largura', { size: 18 })}
    <rect x="180" y="140" width="280" height="120" rx="6" fill="${FILL}" stroke="${STROKE}" stroke-width="4"/>
    <circle cx="240" cy="190" r="22" fill="none" stroke="${MUTED}" stroke-width="3"/>
    <circle cx="320" cy="190" r="22" fill="none" stroke="${MUTED}" stroke-width="3"/>
    <circle cx="400" cy="190" r="22" fill="none" stroke="${MUTED}" stroke-width="3"/>
    ${dimH(180, 460, 300, 'largura')}
  `),

  counter_length: svg(`
    ${label(320, 36, 'Bancada — comprimento', { size: 18 })}
    <rect x="80" y="140" width="480" height="70" rx="4" fill="${FILL}" stroke="${STROKE}" stroke-width="3"/>
    <rect x="80" y="210" width="480" height="40" fill="${STROKE}" opacity="0.5"/>
    ${dimH(80, 560, 280, 'comprimento do trecho')}
  `),

  counter_depth: svg(`
    ${label(320, 36, 'Bancada — profundidade', { size: 18 })}
    <rect x="200" y="100" width="240" height="160" rx="4" fill="${FILL}" stroke="${STROKE}" stroke-width="3"/>
    ${label(220, 140, 'parede', { size: 12, fill: MUTED, anchor: 'start' })}
    ${label(360, 240, 'borda', { size: 12, fill: MUTED })}
    ${dimV(480, 100, 260, 'profundidade')}
  `),

  countertop_height: svg(`
    ${label(320, 36, 'Altura da bancada (NPA)', { size: 18 })}
    <rect x="160" y="160" width="280" height="24" fill="${ACCENT}" opacity="0.8"/>
    <rect x="160" y="184" width="280" height="90" fill="${FILL}" stroke="${STROKE}"/>
    <rect x="140" y="280" width="320" height="16" fill="${STROKE}"/>
    ${dimV(480, 160, 280, 'altura')}
    ${label(320, 320, 'Piso acabado → face superior do tampo', { size: 13, fill: MUTED })}
  `),

  tank_height: svg(`
    ${label(320, 36, 'Altura do tanque (borda)', { size: 18 })}
    <rect x="200" y="120" width="240" height="100" rx="8" fill="${FILL}" stroke="${STROKE}" stroke-width="4"/>
    <ellipse cx="320" cy="170" rx="70" ry="30" fill="${BG}" stroke="${ACCENT}" stroke-width="2"/>
    <rect x="180" y="280" width="280" height="16" fill="${STROKE}"/>
    ${dimV(480, 120, 280, 'até a borda')}
  `),

  sink_outer: svg(`
    ${label(320, 36, 'Tanque/cuba — largura externa', { size: 17 })}
    <rect x="160" y="100" width="320" height="160" rx="10" fill="${FILL}" stroke="${STROKE}" stroke-width="4"/>
    <ellipse cx="320" cy="180" rx="90" ry="45" fill="${BG}" stroke="${ACCENT}" stroke-width="2"/>
    ${dimH(160, 480, 300, 'largura externa')}
  `),

  // —— MEP ——
  outlet_height: svg(`
    ${label(320, 36, 'Tomada — altura do piso (NPA)', { size: 17 })}
    <rect x="280" y="100" width="80" height="60" rx="6" fill="${FILL}" stroke="${ACCENT}" stroke-width="3"/>
    <circle cx="305" cy="130" r="8" fill="none" stroke="${MUTED}" stroke-width="2"/>
    <circle cx="335" cy="130" r="8" fill="none" stroke="${MUTED}" stroke-width="2"/>
    <rect x="200" y="280" width="240" height="14" fill="${STROKE}"/>
    ${dimV(400, 130, 280, 'altura')}
    ${label(320, 320, 'Do piso até o centro (ou base) da tomada', { size: 13, fill: MUTED })}
  `),

  switch_height: svg(`
    ${label(320, 36, 'Interruptor — altura do piso', { size: 17 })}
    <rect x="290" y="90" width="60" height="90" rx="6" fill="${FILL}" stroke="${ACCENT}" stroke-width="3"/>
    <rect x="305" y="110" width="30" height="40" rx="3" fill="${BG}" stroke="${MUTED}"/>
    <rect x="200" y="280" width="240" height="14" fill="${STROKE}"/>
    ${dimV(400, 135, 280, 'altura')}
  `),

  water_note: svg(`
    ${label(320, 36, 'Pontos de água, esgoto e gás', { size: 17 })}
    <circle cx="180" cy="160" r="36" fill="none" stroke="${ACCENT}" stroke-width="3"/>
    ${label(180, 165, 'água', { size: 13, fill: ACCENT })}
    <circle cx="320" cy="160" r="36" fill="none" stroke="${ACCENT2}" stroke-width="3"/>
    ${label(320, 165, 'esgoto', { size: 12, fill: ACCENT2 })}
    <circle cx="460" cy="160" r="36" fill="none" stroke="${WARN}" stroke-width="3"/>
    ${label(460, 165, 'gás', { size: 13, fill: WARN })}
    ${label(320, 260, 'Anote no croqui a posição aproximada', { size: 14, fill: MUTED })}
    ${label(320, 290, 'Não desconecte registros sem necessidade', { size: 13, fill: MUTED })}
  `),

  tile_note: svg(`
    ${label(320, 36, 'Piso, azulejo e irregularidades', { size: 17 })}
    ${[0, 1, 2, 3].map((r) =>
      [0, 1, 2, 3]
        .map((c) => {
          const x = 160 + c * 70;
          const y = 80 + r * 50;
          return `<rect x="${x}" y="${y}" width="66" height="46" fill="${FILL}" stroke="${STROKE}" stroke-width="1.5"/>`;
        })
        .join('')
    ).join('')}
    ${label(320, 310, 'Anote tamanho, desnível, rachadura, o que é fixo/móvel', { size: 13, fill: MUTED })}
  `),

  esquadro: svg(`
    ${label(320, 36, 'Conferir esquadro e consistência', { size: 17 })}
    <rect x="140" y="80" width="360" height="200" fill="none" stroke="${STROKE}" stroke-width="5"/>
    <line x1="140" y1="80" x2="500" y2="280" stroke="${ACCENT}" stroke-width="2" stroke-dasharray="8 5"/>
    <line x1="500" y1="80" x2="140" y2="280" stroke="${ACCENT2}" stroke-width="2" stroke-dasharray="8 5"/>
    ${label(320, 170, 'D1 ≈ D2?', { size: 16, fill: TEXT })}
    ${label(320, 320, 'Diagonais parecidas = ambiente “no esquadro”', { size: 13, fill: MUTED })}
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

// Map step id → illustration key (reuse templates)
const stepMap = {
  safety_shoes: 'safety_shoes',
  safety_pets_ladder: 'safety_pets_ladder',
  setup_photos: 'setup_photos',
  setup_datum: 'setup_datum',
  wall_A_length: 'wall_length',
  wall_B_length: 'wall_length',
  wall_C_length: 'wall_length',
  width_zone_1: 'room_width',
  width_zone_2: 'room_width',
  width_zone_3: 'room_width',
  extras_intro: 'generic_note',
  custom_1: 'room_width',
  custom_2: 'room_width',
  custom_3: 'ceiling_height',
  custom_4: 'wall_length',
  custom_5: 'door_width',
  pillar_width: 'pillar_width',
  pillar_depth: 'pillar_depth',
  pillar_to_wall_left: 'pillar_to_wall',
  pillar_to_wall_right: 'pillar_to_wall',
  clearance_to_room: 'clearance',
  diagonal_1: 'diagonal',
  diagonal_2: 'diagonal',
  ceiling_sampling_plan: 'ceiling_plan',
  ceiling_corner_1: 'ceiling_height',
  ceiling_corner_2: 'ceiling_height',
  ceiling_corner_3: 'ceiling_height',
  ceiling_corner_4: 'ceiling_height',
  ceiling_center: 'ceiling_height',
  ceiling_near_pillar: 'ceiling_height',
  ceiling_wall_mid_A: 'ceiling_height',
  ceiling_wall_mid_B: 'ceiling_height',
  ceiling_extremes_note: 'ceiling_plan',
  ceiling_slope_howto: 'ceiling_slope',
  baseboard_height: 'baseboard_height',
  baseboard_thickness: 'baseboard_thickness',
  baseboard_note: 'baseboard_note',
  countertop_height: 'countertop_height',
  tank_height: 'tank_height',
  window_sill_height: 'window_sill',
  window_opening_height: 'window_opening_h',
  door_width: 'door_width',
  door_height: 'door_height',
  door_to_corner: 'door_to_corner',
  window_width: 'window_width',
  fridge_width: 'fridge_width',
  fridge_depth: 'fridge_depth',
  fridge_height: 'fridge_height',
  stove_width: 'stove_width',
  counter_length: 'counter_length',
  counter_depth: 'counter_depth',
  sink_outer: 'sink_outer',
  outlet_height_main: 'outlet_height',
  switch_height: 'switch_height',
  water_point_note: 'water_note',
  tile_note: 'tile_note',
  esquadro_check: 'esquadro',
};

// Write unique illustration files
for (const [key, content] of Object.entries(illustrations)) {
  writeFileSync(join(outDir, `${key}.svg`), content, 'utf8');
}

// Write per-step copies (optional aliases) + manifest
const manifest = {};
for (const [stepId, key] of Object.entries(stepMap)) {
  const file = `${key}.svg`;
  manifest[stepId] = `assets/guide/${file}`;
}
writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

console.log('Generated', Object.keys(illustrations).length, 'SVG templates');
console.log('Mapped', Object.keys(stepMap).length, 'steps');
console.log('Out:', outDir);
