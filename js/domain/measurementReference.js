// @ts-check
import { sinkMeasurementReference } from './sinkAssembly.js';
import { getMeasureRole } from './dimensions.js';

export { PLAN_REFERENCE, DIAGONAL_REFERENCE } from './coordinateAxes.js';
import { PLAN_REFERENCE, DIAGONAL_REFERENCE } from './coordinateAxes.js';

/** Orientação da coleta, compartilhada pelos modos Guiado, Lista e Profissional.
 * @param {{id:string, kind:string, how:string}} step
 * @returns {{title:string, text:string, details?:string}|null}
 */
export function measurementReference(step) {
  if (step.kind !== 'measure') return null;
  const sinkReference = sinkMeasurementReference(step.id);
  if (sinkReference) return sinkReference;
  const diagonal = step.id.match(/(?:^|_)diagonal_([12])$/);
  if (diagonal) {
    const room = /^diagonal_/.test(step.id);
    return {
      title: room ? 'Diagonais · vista de cima' : 'Diagonais · vista de frente',
      text:
        DIAGONAL_REFERENCE[/** @type {'1'|'2'} */ (diagonal[1])] +
        (room
          ? ' Mantenha a orientação do croqui nos dois pares.'
          : ' Olhe o vão de frente pelo interior.') +
        ' O zero da vista permanece à esquerda e embaixo. Em uma coleta antiga, confira os cantos anotados antes de comparar.',
    };
  }
  if (/^floor_level_/.test(step.id))
    return {
      title: 'Piso · pontos A e B',
      text:
        'Zero no canto inferior esquerdo do croqui. X para a direita e Z para cima; Y continua sendo altura. ' +
        (/_L$/.test(step.id)
          ? 'Meça A → B no piso, mesmo se a linha for oblíqua.'
          : 'Leia a cota deste ponto com a mesma referência de nível usada no par.'),
      details:
        PLAN_REFERENCE +
        ' Marque A antes de B, da esquerda para a direita; se estiverem alinhados verticalmente no croqui, de baixo para cima. Use a mesma referência de nível em h1 e h2. A distância L une A e B e pode atravessar X e Z.',
    };
  if (/^width_/.test(step.id))
    return { title: 'Planta · referência da vista', text: PLAN_REFERENCE + ' ' + step.how };
  const role = getMeasureRole(step.id);
  return {
    title:
      'Referência da medida' +
      (role.axis
        ? ' · ' + ({ X: 'X →', Y: 'Y ↑', Z: 'Z · profundidade' }[role.axis] || role.axis)
        : ''),
    text: step.how,
  };
}

/** Zero da vista de cima, independente do ponto de início do percurso.
 * Não altera as coordenadas geométricas ou leituras armazenadas.
 * @param {{x:number,y:number}[]} points
 */
export function planViewOrigin(points) {
  return { x: Math.min(...points.map((p) => p.x)), y: Math.min(...points.map((p) => p.y)) };
}

/** Marcador SVG no canto inferior esquerdo do envelope da planta.
 * @param {{x:number,y:number}} p Coordenada já projetada para a tela.
 * @param {string} color
 */
export function planOriginSvg(p, color = '#8b9cb3') {
  return `<g class="plan-origin" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})" fill="${color}" font-family="Segoe UI,system-ui,sans-serif" font-size="10" aria-label="Zero da vista: X para a direita, Z para cima; Y é altura">
    <title>Zero no limite inferior esquerdo da vista. Em plantas irregulares, pode ficar fora do cômodo. A entrada só inicia a numeração.</title>
    <path d="M0,-22 V0 H22 M-3,-18 L0,-22 L3,-18 M18,-3 L22,0 L18,3" fill="none" stroke="${color}" stroke-width="1.5"/>
    <circle r="2.5"/><text x="25" y="-5">X</text><text x="6" y="-25">Z</text>
    <text x="0" y="17">0 da vista</text>
  </g>`;
}
