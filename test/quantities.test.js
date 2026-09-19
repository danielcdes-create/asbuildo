import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSurveyScope,
  isStepActive,
  setQuantity,
  normalizeSurveyScope,
  countActiveMeasures,
} from '../js/domain/profiles.js';
import { GUIDE_STEPS, getMeasureSteps, getAllSteps } from '../js/domain/guide.js';
import {
  createSession,
  setSurveyQuantity,
  setSurveyModule,
  hydrateSession,
  exportSummaryText,
} from '../js/domain/session.js';
import { migrateMeasureIds } from '../js/domain/measureIds.js';

describe('quantidades de portas / janelas / rebaixos / paredes / desníveis', () => {
  it('paredes default 4; qty filtra wall_N', () => {
    const scope = createSurveyScope('generic');
    assert.equal(scope.quantities.wall, 4);
    assert.equal(isStepActive('wall_1_length', scope), true);
    assert.equal(isStepActive('wall_4_length', scope), true);
    assert.equal(isStepActive('wall_5_length', scope), false);
  });

  it('com 1 janela só ativa window_1_*', () => {
    const scope = createSurveyScope('generic');
    assert.equal(scope.quantities.window, 1);
    assert.equal(isStepActive('window_1_width', scope), true);
    assert.equal(isStepActive('window_2_width', scope), false);
    assert.equal(isStepActive('window_3_width', scope), false);
  });

  it('com 2 janelas ativa Janela 1 e 2, não a 3', () => {
    let scope = createSurveyScope('generic');
    scope = setQuantity(scope, 'window', 2);
    assert.equal(isStepActive('window_1_width', scope), true);
    assert.equal(isStepActive('window_2_sill_height', scope), true);
    assert.equal(isStepActive('window_3_width', scope), false);
    const steps = getAllSteps(scope);
    assert.ok(steps.some((s) => s.id === 'window_2_width'));
    assert.ok(!steps.some((s) => s.id === 'window_3_width'));
  });

  it('aumentar portas aumenta contagem de medidas', () => {
    const one = countActiveMeasures(GUIDE_STEPS, createSurveyScope('generic'));
    const two = countActiveMeasures(
      GUIDE_STEPS,
      setQuantity(createSurveyScope('generic'), 'door', 2)
    );
    assert.ok(two > one);
    assert.equal(two - one, 6); // width, height, to_corner, thickness, diagonal_1, diagonal_2
  });

  it('módulo rebaixamento gera steps e respeita quantidade', () => {
    let s = createSession({ profileId: 'generic' });
    s = setSurveyModule(s, 'ceiling_drop', true);
    s = setSurveyQuantity(s, 'ceiling_drop', 2);
    assert.equal(isStepActive('ceiling_drop_1_height_useful', s.surveyScope), true);
    assert.equal(isStepActive('ceiling_drop_2_drop_depth', s.surveyScope), true);
    assert.equal(isStepActive('ceiling_drop_3_height_useful', s.surveyScope), false);
    const titles = getMeasureSteps(s.surveyScope).map((x) => x.title);
    assert.ok(titles.some((t) => /Rebaixo 1/i.test(t)));
    assert.ok(titles.some((t) => /Rebaixo 2/i.test(t)));
  });

  it('migra door_width legado → door_1_width', () => {
    const m = migrateMeasureIds({
      door_width: { id: 'door_width', asBuiltMm: 800 },
      window_sill_height: { id: 'window_sill_height', asBuiltMm: 900 },
    });
    assert.equal(m.door_1_width.asBuiltMm, 800);
    assert.equal(m.window_1_sill_height.asBuiltMm, 900);
    assert.equal(m.door_width, undefined);
  });

  it('hydrateSession preserva quantities', () => {
    const h = hydrateSession({
      id: 'x',
      stage: 'intake',
      surveyScope: {
        profileId: 'generic',
        modules: { core: true, door: true, window: true },
        quantities: { door: 2, window: 3, ceiling_drop: 1 },
      },
    });
    assert.equal(h.surveyScope.quantities.door, 2);
    assert.equal(h.surveyScope.quantities.window, 3);
  });

  it('export menciona quantidades e Janela N', () => {
    let s = createSession({ profileId: 'generic' });
    s = setSurveyQuantity(s, 'window', 2);
    const text = exportSummaryText(s, getMeasureSteps(s.surveyScope));
    assert.match(text, /janelas=0/i);
    assert.match(text, /window_2_width|Janela 2/i);
  });

  it('normalizeSurveyScope preenche quantities se faltar', () => {
    const n = normalizeSurveyScope({
      profileId: 'generic',
      modules: { core: true, door: true },
    });
    assert.equal(n.quantities.door, 1);
    assert.equal(n.quantities.window, 1);
  });
});
