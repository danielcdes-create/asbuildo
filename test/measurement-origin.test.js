import { it } from 'node:test';
import assert from 'node:assert/strict';
import { measurementReference, planViewOrigin } from '../js/domain/measurementReference.js';
import { GUIDE_STEPS } from '../js/domain/guide.js';
import { getMeasureRole } from '../js/domain/dimensions.js';
import { toSvg, fitTransform, generateFloorPlanSvg } from '../js/domain/floorPlanView.js';
import { generateProFloorPlanSvg } from '../js/domain/proPlanView.js';
import { buildFloorPlanLayout } from '../js/domain/floorPlanLayout.js';
import { createSession, recordTripleMeasure } from '../js/domain/session.js';
import { addProWall, walkProSequence } from '../js/domain/proSequence.js';

it('diagonais do ambiente e dos vãos usam pares distintos, ambos de baixo para cima', () => {
  for (const prefix of ['', 'door_1_', 'window_1_']) {
    const refs = [1, 2].map((n) =>
      measurementReference(GUIDE_STEPS.find((s) => s.id === prefix + 'diagonal_' + n))
    );
    assert.match(refs[0].text, /inferior esquerdo → canto superior direito/);
    assert.match(refs[1].text, /inferior direito → canto superior esquerdo/);
    assert.match(refs[0].title, prefix ? /frente/ : /cima/);
  }
});
it('piso mantém altura em Y e não atribui um segmento oblíquo apenas a X', () => {
  const step = GUIDE_STEPS.find((s) => s.id === 'floor_level_1_L');
  const ref = measurementReference(step);
  assert.match(ref.text, /X para a direita e Z para cima/);
  assert.match(ref.text, /Y continua sendo altura/);
  assert.equal(getMeasureRole(step.id).axis, null);
  assert.equal(getMeasureRole('floor_level_1_h1').axis, 'Y');
});
it('zero da planta é inferior esquerdo, inclusive com coordenadas negativas e percurso invertido', () => {
  const points = [
    { x: 300, y: 200 },
    { x: -900, y: 500 },
    { x: -200, y: -700 },
  ];
  const origin = planViewOrigin(points);
  assert.deepEqual(origin, { x: -900, y: -700 });
  assert.deepEqual(planViewOrigin([...points].reverse()), origin);
  const t = fitTransform(
    { minX: -900, maxX: 300, minY: -700, maxY: 500, width: 1200, height: 1200 },
    390,
    300,
    34
  );
  const screen = toSvg(origin, t);
  for (const p of points) {
    const rendered = toSvg(p, t);
    assert.ok(rendered.x >= screen.x);
    assert.ok(rendered.y <= screen.y);
  }
});
it('plantas Guiado/Lista e Pro exibem o mesmo zero sem alterar comprimentos', () => {
  let guided = createSession({ profileId: 'generic' }),
    pro = createSession({ profileId: 'generic' });
  for (const [i, mm] of [4000, 3000, 4000, 3000].entries()) {
    guided = recordTripleMeasure(guided, `wall_${i + 1}_length`, mm, mm, mm).session;
    pro = addProWall(pro).session;
    pro = recordTripleMeasure(pro, `pro_wall_${i + 1}_length`, mm, mm, mm).session;
  }
  const before = JSON.stringify([guided.measures, pro.measures]);
  for (const svg of [
    generateFloorPlanSvg(buildFloorPlanLayout(guided)),
    generateProFloorPlanSvg(walkProSequence(pro)),
  ]) {
    assert.match(svg, /class="plan-origin"/);
    assert.match(svg, /Vista de cima · piso · X → · Z ↑ · Y = altura/);
    assert.doesNotMatch(svg, /NaN|Infinity/);
  }
  assert.equal(JSON.stringify([guided.measures, pro.measures]), before);
});
