import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MODULE_DEFS,
  PROFILES,
  createSurveyScope,
  setQuantity,
  isStepActive,
  QTY_UI,
} from '../js/domain/profiles.js';
import { getAllSteps, getMeasureSteps, GUIDE_STEPS } from '../js/domain/guide.js';
import { faceAppliesToMeasure } from '../js/domain/intExt.js';
import { ELEMENT_GROUPS, getMeasureRole } from '../js/domain/dimensions.js';

describe('módulo Cortinas / persianas', () => {
  it('MODULE_DEFS.curtains e QTY_UI.curtain existem com ajuda leiga', () => {
    assert.ok(MODULE_DEFS.curtains);
    assert.match(MODULE_DEFS.curtains.label, /cortina|persiana/i);
    assert.ok(MODULE_DEFS.curtains.hint.length >= 80);
    assert.equal(MODULE_DEFS.curtains.countKey, 'curtain');
    assert.match(QTY_UI.curtain.label, /vão|cortina/i);
    assert.ok(QTY_UI.curtain.shortHelp?.length >= 40);
    assert.match(QTY_UI.curtain.shortHelp, /porta|varanda|vão|não substitui/i);
    assert.match(MODULE_DEFS.curtains.hint, /não substitui|Porta|paralelo/i);
  });

  it('perfil living liga cortinas por padrão; generic não', () => {
    const living = createSurveyScope('living');
    const generic = createSurveyScope('generic');
    assert.equal(living.modules.curtains, true);
    assert.equal(generic.modules.curtains, false);
    assert.ok(PROFILES.living.modules.includes('curtains'));
  });

  it('quantidade filtra cortina 1..N', () => {
    let scope = createSurveyScope('living');
    scope = setQuantity(scope, 'curtain', 1);
    assert.equal(isStepActive('curtain_1_opening_width', scope), true);
    assert.equal(isStepActive('curtain_2_opening_width', scope), false);

    scope = setQuantity(scope, 'curtain', 2);
    assert.equal(isStepActive('curtain_2_side_right', scope), true);
    assert.equal(isStepActive('curtain_3_opening_width', scope), false);
  });

  it('passos de cortina estão no catálogo e no living', () => {
    const ids = GUIDE_STEPS.map((s) => s.id);
    assert.ok(ids.includes('curtain_intro'));
    assert.ok(ids.includes('curtain_1_opening_width'));
    assert.ok(ids.includes('curtain_1_depth_clearance'));
    assert.ok(ids.includes('curtain_1_notes'));

    const living = createSurveyScope('living');
    const steps = getAllSteps(living);
    assert.ok(steps.some((s) => s.id === 'curtain_1_opening_width'));
    assert.ok(steps.some((s) => s.id === 'curtain_intro'));

    const generic = createSurveyScope('generic');
    assert.equal(
      getAllSteps(generic).some((s) => s.id.startsWith('curtain_')),
      false
    );
  });

  it('cada measure de cortina tem unit mm e toolTip útil', () => {
    for (const s of getMeasureSteps()) {
      if (!s.id.startsWith('curtain_')) continue;
      assert.equal(s.unit, 'mm');
      assert.ok(s.toolTip.length >= 40, s.id);
      assert.ok(s.how.length >= 20, s.id);
    }
  });

  it('face Int aplica a vão e laterais; não a folga de profundidade', () => {
    assert.equal(faceAppliesToMeasure('curtain_1_opening_width'), true);
    assert.equal(faceAppliesToMeasure('curtain_1_opening_height'), true);
    assert.equal(faceAppliesToMeasure('curtain_1_side_left'), true);
    assert.equal(faceAppliesToMeasure('curtain_1_depth_clearance'), false);
    assert.equal(faceAppliesToMeasure('curtain_1_drop_height'), false);
    assert.equal(faceAppliesToMeasure('curtain_intro'), false);
  });

  it('ELEMENT_GROUPS e MEASURE_ROLES cobrem cortina 1', () => {
    assert.ok(ELEMENT_GROUPS.curtain || ELEMENT_GROUPS.curtain_1);
    const g = ELEMENT_GROUPS.curtain || ELEMENT_GROUPS.curtain_1;
    assert.equal(g.module, 'curtains');
    assert.equal(g.width, 'curtain_1_opening_width');
    assert.match(getMeasureRole('curtain_1_opening_width').label, /cortina|vão/i);
    assert.match(getMeasureRole('curtain_1_depth_clearance').label, /folga|profundidade/i);
  });
});
