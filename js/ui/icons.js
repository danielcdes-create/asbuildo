// @ts-check
/**
 * Biblioteca centralizada de ícones SVG inline 100% offline (zero dependência de CDN
 * ou fontes externas de ícones, compatível com CSP `default-src 'self'`).
 * Todos os ícones herdam `currentColor` e marcam `aria-hidden="true"`.
 */

/**
 * @param {string} paths
 * @param {'xs'|'sm'|'md'|'lg'} [size]
 * @returns {string}
 */
function svgWrap(paths, size = 'md') {
  const sizeClass = size === 'md' ? '' : ` ui-icon--${size}`;
  return `<svg class="ui-icon${sizeClass}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths}</svg>`;
}

export const BREEZE_ICONS = Object.freeze({
  // Chrome & Temas
  themeDark: svgWrap(
    '<path fill="currentColor" d="M12.1 3a9 9 0 1 0 8.9 10.4 7.2 7.2 0 0 1-8.9-8.9c0-.5.04-1 .1-1.5Z"/>',
    'sm'
  ),
  themeLight: svgWrap(
    '<path fill="currentColor" d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0-4a1 1 0 0 1 1 1v1.5a1 1 0 1 1-2 0V4a1 1 0 0 1 1-1Zm0 14.5a1 1 0 0 1 1 1V20a1 1 0 1 1-2 0v-1.5a1 1 0 0 1 1-1ZM4 11h1.5a1 1 0 1 1 0 2H4a1 1 0 1 1 0-2Zm14.5 0H20a1 1 0 1 1 0 2h-1.5a1 1 0 1 1 0-2ZM6.34 5.64a1 1 0 0 1 1.42 0l1.06 1.06a1 1 0 0 1-1.42 1.42L6.34 7.06a1 1 0 0 1 0-1.42Zm9.9 9.9a1 1 0 0 1 1.42 0l1.06 1.06a1 1 0 0 1-1.42 1.42l-1.06-1.06a1 1 0 0 1 0-1.42Zm1.42-9.9a1 1 0 0 1 0 1.42l-1.06 1.06a1 1 0 1 1-1.42-1.42l1.06-1.06a1 1 0 0 1 1.42 0Zm-9.9 9.9a1 1 0 0 1 0 1.42l-1.06 1.06a1 1 0 0 1-1.42-1.42l1.06-1.06a1 1 0 0 1 1.42 0Z"/>',
    'sm'
  ),
  themeSun: svgWrap(
    '<path fill="currentColor" d="M12 6.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM12 2a1 1 0 0 1 1 1v2a1 1 0 1 1-2 0V3a1 1 0 0 1 1-1Zm0 17a1 1 0 0 1 1 1v2a1 1 0 1 1-2 0v-2a1 1 0 0 1 1-1ZM2 12a1 1 0 0 1 1-1h2a1 1 0 1 1 0 2H3a1 1 0 0 1-1-1Zm17 0a1 1 0 0 1 1-1h2a1 1 0 1 1 0 2h-2a1 1 0 0 1-1-1ZM4.93 4.93a1 1 0 0 1 1.41 0l1.42 1.42a1 1 0 1 1-1.42 1.41L4.93 6.34a1 1 0 0 1 0-1.41Zm11.31 11.31a1 1 0 0 1 1.42 0l1.41 1.42a1 1 0 0 1-1.41 1.41l-1.42-1.41a1 1 0 0 1 0-1.42Zm2.83-11.31a1 1 0 0 1 0 1.41l-1.41 1.42a1 1 0 1 1-1.42-1.42l1.42-1.41a1 1 0 0 1 1.41 0ZM7.76 16.24a1 1 0 0 1 0 1.42l-1.42 1.41a1 1 0 0 1-1.41-1.41l1.41-1.42a1 1 0 0 1 1.42 0Z"/>',
    'sm'
  ),
  themeSystem: svgWrap(
    '<path fill="currentColor" d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 2v14a7 7 0 0 1 0-14Z"/>',
    'sm'
  ),
  settings: svgWrap(
    '<path fill="currentColor" d="M19.14 12.94c.04-.3.06-.61.06-.94s-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96a7.04 7.04 0 0 0-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84a.48.48 0 0 0-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.49.49 0 0 0-.59.22L2.74 8.87a.48.48 0 0 0 .12.61l2.03 1.58c-.05.3-.07.62-.07.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.49.49 0 0 0-.12-.61l-2.01-1.58ZM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2Z"/>',
    'sm'
  ),
  help: svgWrap(
    '<path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 16h-2v-2h2v2Zm2.07-7.75-.9.92C13.45 11.9 13 12.5 13 14h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41a2 2 0 0 0-4 0H8a4 4 0 0 1 8 0c0 .88-.36 1.68-.93 2.25Z"/>',
    'sm'
  ),

  // Objetivos de projeto (6 tipologias de 1 · Escopo)
  goalRoom: svgWrap(
    '<path fill="currentColor" d="M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm1 2v12h6v-5h2v5h6v-6h-4v-2h4V6h-6v4h-2V6H5Z"/>',
    'sm'
  ),
  goalWall: svgWrap(
    '<path fill="currentColor" d="M3 5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5Zm2 1v4h6V6H5Zm8 0v4h6V6h-6Zm-8 6v4h3v-4H5Zm5 0v4h4v-4h-4Zm6 0v4h3v-4h-3Z"/>',
    'sm'
  ),
  goalNiche: svgWrap(
    '<path fill="currentColor" d="M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm2 2v12h12V6H6Zm2 2h8v8H8V8Z"/>',
    'sm'
  ),
  goalSink: svgWrap(
    '<path fill="currentColor" d="M10 3a3 3 0 0 1 3 3v1h-2V6a1 1 0 0 0-2 0v2h11a1 1 0 0 1 1 1v2a4 4 0 0 1-3 3.87V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-5.13A4 4 0 0 1 3 11V9a1 1 0 0 1 1-1h3V6a3 3 0 0 1 3-3Zm-2 12v4h3v-4H8Zm5 0v4h3v-4h-3Z"/>',
    'sm'
  ),
  goalCurtain: svgWrap(
    '<path fill="currentColor" d="M3 4h18v2h-1v14h-5c0-3.5-1.5-6-3-7.5V20h-2v-7.5C8.5 14 7 16.5 7 20H4V6H3V4Zm3 2v9.2c1.2-1.3 2-3.2 2-5.7V6H6Zm10 0v3.5c0 2.5.8 4.4 2 5.7V6h-2Z"/>',
    'sm'
  ),
  goalBlind: svgWrap(
    '<path fill="currentColor" d="M3 4h18v3h-1v2h1v2h-1v2h1v2h-7v2.2a1.8 1.8 0 1 1-2 0V15H3v-2h1v-2H3V9h1V7H3V4Zm3 3v2h12V7H6Zm0 4v2h12v-2H6Z"/>',
    'sm'
  ),

  // Coleta, Câmera, Trena BLE, Voz e Navegação
  camera: svgWrap(
    '<path fill="currentColor" d="M9.4 4h5.2l1.4 2H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l1.4-2ZM12 17a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm0-2a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5Z"/>',
    'sm'
  ),
  gallery: svgWrap(
    '<path fill="currentColor" d="M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5Zm2 11 3.5-4.5 2.5 3 3.5-4.5L18 16H6Z"/>',
    'sm'
  ),
  laser: svgWrap(
    '<path fill="currentColor" d="M12 4a8 8 0 0 1 8 8h-2a6 6 0 0 0-12 0H4a8 8 0 0 1 8-8Zm0 4a4 4 0 0 1 4 4h-2a2 2 0 0 0-4 0H8a4 4 0 0 1 4-4Zm0 5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Zm-1 4.5h2V21h-2v-3.5Z"/>',
    'sm'
  ),
  mic: svgWrap(
    '<path fill="currentColor" d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2Z"/>',
    'sm'
  ),
  verified: svgWrap(
    '<path fill="currentColor" d="m12 2 2.4 1.8 3-.3.9 2.9 2.6 1.5-.9 2.9.9 2.9-2.6 1.5-.9 2.9-3-.3L12 19.6l-2.4-1.8-3 .3-.9-2.9-2.6-1.5.9-2.9-.9-2.9 2.6-1.5.9-2.9 3 .3L12 2Zm-1.1 12.6 5.3-5.3-1.4-1.4-3.9 3.9-1.9-1.9-1.4 1.4 3.3 3.3Z"/>',
    'sm'
  ),
  warning: svgWrap(
    '<path fill="currentColor" d="M1 21h22L12 2 1 21Zm12-3h-2v-2h2v2Zm0-4h-2v-4h2v4Z"/>',
    'sm'
  ),

  // Ferramentas do Editor de Foto Cotada (7 ferramentas Breeze)
  toolHand: svgWrap(
    '<path fill="currentColor" d="M18 8.5a1.5 1.5 0 0 0-1.5 1.5v3h-.5V5.5a1.5 1.5 0 0 0-3 0V12h-.5V4.5a1.5 1.5 0 0 0-3 0V12H9V6.5a1.5 1.5 0 0 0-3 0v8.2l-2.2-2.2a1.5 1.5 0 0 0-2.1 2.1l4.8 4.8A5.5 5.5 0 0 0 10.4 21h3.6a5.5 5.5 0 0 0 5.5-5.5V10A1.5 1.5 0 0 0 18 8.5Z"/>',
    'sm'
  ),
  toolPin: svgWrap(
    '<path fill="currentColor" d="M16 3v2h-1v5l2 3v2h-4v6h-2v-6H7v-2l2-3V5H8V3h8Z"/>',
    'sm'
  ),
  toolArrow: svgWrap(
    '<path fill="currentColor" d="M9 5v2h6.59L4 18.59 5.41 20 17 8.41V15h2V5H9Z"/>',
    'sm'
  ),
  toolDimension: svgWrap(
    '<path fill="currentColor" d="M3 6h18v12H3V6Zm2 2v8h14V8H5Zm2 0h2v3H7V8Zm4 0h2v4h-2V8Zm4 0h2v3h-2V8Z"/>',
    'sm'
  ),
  toolBox: svgWrap(
    '<path fill="currentColor" d="M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm1 2v12h14V6H5Z"/>',
    'sm'
  ),
  toolText: svgWrap('<path fill="currentColor" d="M5 4v3h5.5v12h3V7H19V4H5Z"/>', 'sm'),
  toolPolyline: svgWrap(
    '<path fill="currentColor" d="m3 17.25 6.5-6.5 4 4L20.75 7.5 19.34 6.1l-5.84 5.84-4-4L1.59 15.84 3 17.25Z"/>',
    'sm'
  ),
  toolCrop: svgWrap(
    '<path fill="currentColor" d="M7 2v3H2v2h3v10a2 2 0 0 0 2 2h10v3h2v-3h3v-2H7V2Zm10 13h2V7a2 2 0 0 0-2-2H9v2h8v8Z"/>',
    'sm'
  ),
  toolCalibrate: svgWrap(
    '<path fill="currentColor" d="M4 4h6v2H6v4H4V4Zm16 0v6h-2V6h-4V4h6ZM4 14h2v4h4v2H4v-6Zm14 4v-4h2v6h-6v-2h4Z"/>',
    'sm'
  ),
});

/**
 * Retorna o ícone SVG correspondente ao objetivo do projeto (`room`, `wall`, `niche`, `sink`, `curtain`, `blind`).
 * @param {string} kind
 * @returns {string}
 */
export function projectGoalIconHtml(kind) {
  switch (kind) {
    case 'room':
      return BREEZE_ICONS.goalRoom;
    case 'wall':
      return BREEZE_ICONS.goalWall;
    case 'niche':
      return BREEZE_ICONS.goalNiche;
    case 'sink':
      return BREEZE_ICONS.goalSink;
    case 'curtain':
      return BREEZE_ICONS.goalCurtain;
    case 'blind':
      return BREEZE_ICONS.goalBlind;
    default:
      return BREEZE_ICONS.goalRoom;
  }
}
