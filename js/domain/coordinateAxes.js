// @ts-check
/** Application convention. SVG/canvas coordinates remain two-dimensional drawing coordinates. */
export const AXIS_CONVENTION = 'x-horizontal-y-height-z-depth';
export const AXIS_LABELS = { X: 'Largura/comprimento', Y: 'Altura', Z: 'Profundidade/afastamento' };
export const AXIS_DESCRIPTION =
  'X acompanha a parede · Y sobe desde o piso · Z aponta para o ambiente. Valores negativos de Z indicam embutimento.';
