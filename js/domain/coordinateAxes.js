// @ts-check
/** Application convention. SVG/canvas coordinates remain two-dimensional drawing coordinates. */
export const AXIS_CONVENTION = 'x-horizontal-y-height-z-depth';
export const AXIS_LABELS = { X: 'Largura/comprimento', Y: 'Altura', Z: 'Profundidade/afastamento' };

export const PLAN_REFERENCE =
  'Vista de cima: zero no canto inferior esquerdo da vista, X para a direita e Z para cima do desenho. Y continua sendo altura, a partir do piso de referência.';
export const DIAGONAL_REFERENCE = {
  1: 'Diagonal 1: canto inferior esquerdo → canto superior direito.',
  2: 'Diagonal 2: canto inferior direito → canto superior esquerdo.',
};
