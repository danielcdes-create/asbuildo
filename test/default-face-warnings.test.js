/**
 * Os 28 avisos defaultFace eram um carimbo Int em cotas que a regra já
 * recusa. Mesa, tapete e planta do rebaixo continuam sem seletor Int/Ext.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GUIDE_STEPS } from '../js/domain/guide.js';
import { faceAppliesToMeasure, defaultFaceForMeasure } from '../js/domain/intExt.js';

const NON_FACE = [];
for (let n = 1; n <= 4; n += 1) {
  NON_FACE.push(
    `ceiling_drop_${n}_plan_length`,
    `ceiling_drop_${n}_plan_width`,
    `table_${n}_length`,
    `table_${n}_width`,
    `rug_${n}_length`,
    `rug_${n}_width`,
    `rug_${n}_wall_offset`
  );
}

test('medida sem face não carrega defaultFace e medida com face tem carimbo', () => {
  const measures = GUIDE_STEPS.filter((step) => step.kind === 'measure');
  const stampedNonFace = measures
    .filter((step) => step.defaultFace && !faceAppliesToMeasure(step.id))
    .map((step) => step.id);
  const missingFace = measures
    .filter((step) => faceAppliesToMeasure(step.id) && !step.defaultFace)
    .map((step) => step.id);
  assert.deepEqual(stampedNonFace, []);
  assert.deepEqual(missingFace, []);
  assert.equal(NON_FACE.length, 28);
  for (const id of NON_FACE) {
    const step = GUIDE_STEPS.find((item) => item.id === id);
    assert.ok(step, id);
    assert.equal(Object.hasOwn(step, 'defaultFace'), false, id);
    assert.equal(faceAppliesToMeasure(id), false, id);
    assert.equal(defaultFaceForMeasure(id), null, id);
    console.log(`${id} face=none defaultFace=absent resolved=${defaultFaceForMeasure(id)}`);
  }
});
