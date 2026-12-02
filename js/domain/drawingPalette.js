// @ts-check
/** Paleta semântica dos desenhos. Temas mantêm a categoria e ajustam contraste. */
import { systemText } from './uiSystemText.js';
export const DRAWING_CATEGORIES = Object.freeze({
  wall: { label: 'Parede', dark: '#b5c3d3', sun: '#4b5563' },
  floor: { label: 'Piso', dark: '#6ebfa0', sun: '#27765c' },
  ceiling: { label: 'Teto / gesso', dark: '#c497ed', sun: '#7d46aa' },
  baseboard: { label: 'Rodapé', dark: '#d59a62', sun: '#98572c' },
  electrical: { label: 'Elétrica', dark: '#f2c94c', sun: '#946f08' },
  plumbing: { label: 'Hidráulica', dark: '#5eb7ee', sun: '#246da1' },
  door: { label: 'Porta', dark: '#69c887', sun: '#27733d' },
  window: { label: 'Janela', dark: '#71d7e6', sun: '#267b88' },
  niche: { label: 'Nicho', dark: '#ad9bdf', sun: '#6b5299' },
  curtain: { label: 'Cortina', dark: '#e19abd', sun: '#9b5279' },
  counter: { label: 'Bancada / pedra', dark: '#dfb479', sun: '#896027' },
  structure: { label: 'Estrutura', dark: '#dd8383', sun: '#9f4242' },
  gas: { label: 'Gás', dark: '#f5a25d', sun: '#a45b1f' },
  hvac: { label: 'Climatização', dark: '#7abcb1', sun: '#326f66' },
  other: { label: 'Outro elemento', dark: '#b6b6c0', sun: '#62626e' },
});
const ALIASES = {
  gas_valve: 'gas',
  gas_point: 'gas',
  water_valve: 'plumbing',
  water_tap: 'plumbing',
  water_point: 'plumbing',
  ceiling_drop: 'ceiling',
  ceiling_panel: 'ceiling',
  gypsum: 'ceiling',
  plumb: 'wall',
  outlet: 'electrical',
  switch: 'electrical',
  electrical_panel: 'electrical',
  electrical_point: 'electrical',
  light: 'electrical',
  water: 'plumbing',
  sewer: 'plumbing',
  drain: 'plumbing',
  faucet: 'plumbing',
  siphon: 'plumbing',
  basin: 'plumbing',
  sink: 'plumbing',
  pillar: 'structure',
  beam: 'structure',
  shaft: 'structure',
  bracket: 'structure',
  support: 'structure',
  ac_unit: 'hvac',
  ac_drain: 'plumbing',
  stone: 'counter',
  backsplash: 'counter',
  rim: 'counter',
  apron: 'counter',
  access: 'other',
};
export function drawingCategory(type) {
  const key = String(type || '').replace(/^sink_/, '');
  return Object.hasOwn(DRAWING_CATEGORIES, key) ? key : ALIASES[key] || 'other';
}
export function drawingColor(type, theme = 'dark') {
  return DRAWING_CATEGORIES[drawingCategory(type)][theme === 'sun' ? 'sun' : 'dark'];
}

/** Shared drawing background and annotation contrast; category colors remain independent. */
export function drawingTheme(theme = 'dark') {
  return theme === 'sun'
    ? { bg: '#ffffff', text: '#0a0a0a', muted: '#333333', accent: '#0052cc', entry: '#0a7a3d' }
    : { bg: '#1a2332', text: '#e8eef6', muted: '#8b9cb3', accent: '#3d9cf0', entry: '#3ecf8e' };
}

function escLegendHtml(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Static legend for standalone reports; labels also identify categories in monochrome. */
export function drawingLegendListHtml(theme = 'dark', locale = 'pt-BR') {
  return (
    '<ul class="drawing-color-legend">' +
    Object.values(DRAWING_CATEGORIES)
      .map(
        (c) =>
          '<li><span aria-hidden="true" style="display:inline-block;width:16px;height:16px;border:1px solid currentColor;border-radius:3px;background-color:var(--drawing-chip,' +
          (theme === 'sun' ? c.sun : c.dark) +
          ');--drawing-dark:' +
          c.dark +
          ';--drawing-sun:' +
          c.sun +
          '"></span> ' +
          escLegendHtml(systemText(c.label, locale)) +
          '</li>'
      )
      .join('') +
    '</ul>'
  );
}
