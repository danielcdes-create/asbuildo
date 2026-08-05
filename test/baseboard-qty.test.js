/**
 * Rodapé multi-trecho (quantidade 1..N) + migração legado.
 */
import { describe, it } from 'node:test';
import { readAppWiringSource } from './helpers/appWiringSource.js';
import assert from 'node:assert/strict';
import {
  COUNTABLE_KINDS,
  QTY_UI,
  MODULE_DEFS,
  isStepActive,
  createSurveyScope,
  setQuantity,
  parseCountableStep,
} from '../js/domain/profiles.js';
import { GUIDE_STEPS, getMeasureSteps } from '../js/domain/guide.js';
import { migrateMeasureIds, resolveCanonicalMeasureId } from '../js/domain/measureIds.js';
import {
  ELEMENT_GROUPS,
  MEASURE_ROLES,
  formatElementGroup,
  listFilledElementGroups,
  deriveBaseboardCabinetryHints,
} from '../js/domain/dimensions.js';
import { createProjectSettings } from '../js/domain/settings.js';
import {
  createSession,
  setSurveyModule,
  setSurveyQuantity,
  recordTripleMeasure,
  hydrateSession,
} from '../js/domain/session.js';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const settings = createProjectSettings({ unit: 'mm' });

describe('baseboard multi-trecho (quantidade)', () => {
  it('COUNTABLE + MODULE + QTY_UI', () => {
    assert.ok(COUNTABLE_KINDS.baseboard);
    assert.equal(COUNTABLE_KINDS.baseboard.max, 4);
    assert.match(COUNTABLE_KINDS.baseboard.idPattern.source, /baseboard_/);
    assert.equal(MODULE_DEFS.baseboard.countKey, 'baseboard');
    assert.ok(!MODULE_DEFS.baseboard.fixedGuideLabel);
    assert.ok(QTY_UI.baseboard.label);
    assert.match(QTY_UI.baseboard.shortHelp || '', /trecho/i);
  });

  it('guia: intro + height/thickness 1..3; qty filtra', () => {
    assert.ok(GUIDE_STEPS.some((s) => s.id === 'baseboard_intro'));
    assert.ok(GUIDE_STEPS.some((s) => s.id === 'baseboard_1_height'));
    assert.ok(GUIDE_STEPS.some((s) => s.id === 'baseboard_2_thickness'));
    assert.ok(!GUIDE_STEPS.some((s) => s.id === 'baseboard_height')); // legado fora do catálogo

    let scope = createSurveyScope('kitchen_service');
    scope = { ...scope, modules: { ...scope.modules, baseboard: true } };
    scope = setQuantity(scope, 'baseboard', 1);
    assert.equal(isStepActive('baseboard_intro', scope), true);
    assert.equal(isStepActive('baseboard_1_height', scope), true);
    assert.equal(isStepActive('baseboard_2_height', scope), false);

    scope = setQuantity(scope, 'baseboard', 2);
    assert.equal(isStepActive('baseboard_2_thickness', scope), true);
    assert.equal(isStepActive('baseboard_3_height', scope), false);

    const steps = getMeasureSteps(scope);
    const bb = steps.filter((s) => s.id.startsWith('baseboard_'));
    assert.equal(bb.length, 4); // 2 trechos × height+thickness
  });

  it('parseCountableStep baseboard_N', () => {
    assert.deepEqual(parseCountableStep('baseboard_2_height'), {
      kind: 'baseboard',
      instance: 2,
    });
    assert.equal(parseCountableStep('baseboard_intro'), null);
  });

  it('aliases legado → trecho 1', () => {
    assert.equal(resolveCanonicalMeasureId('baseboard_height'), 'baseboard_1_height');
    assert.equal(resolveCanonicalMeasureId('baseboard_thickness'), 'baseboard_1_thickness');
    const m = migrateMeasureIds({
      baseboard_height: { asBuiltMm: 100, id: 'baseboard_height' },
      baseboard_thickness: { asBuiltMm: 15, id: 'baseboard_thickness' },
    });
    assert.equal(m.baseboard_1_height.asBuiltMm, 100);
    assert.equal(m.baseboard_1_thickness.asBuiltMm, 15);
    assert.equal(m.baseboard_height, undefined);
  });

  it('hydrateSession migra medidas legadas', () => {
    const s = hydrateSession({
      id: 'x',
      stage: 'intake',
      measures: {
        baseboard_height: {
          id: 'baseboard_height',
          asBuiltMm: 90,
          status: 'complete',
        },
        baseboard_thickness: {
          id: 'baseboard_thickness',
          asBuiltMm: 12,
          status: 'complete',
        },
      },
      surveyScope: createSurveyScope('generic'),
    });
    assert.equal(s.measures.baseboard_1_height?.asBuiltMm, 90);
    assert.equal(s.measures.baseboard_1_thickness?.asBuiltMm, 12);
  });

  it('ELEMENT_GROUPS multi + format + listFilled', () => {
    assert.ok(ELEMENT_GROUPS.baseboard_1);
    assert.equal(ELEMENT_GROUPS.baseboard_1.height, 'baseboard_1_height');
    assert.equal(ELEMENT_GROUPS.baseboard_2.depth, 'baseboard_2_thickness');
    assert.equal(MEASURE_ROLES.baseboard_1_height.group, 'baseboard_1');

    const measures = {
      baseboard_1_height: { asBuiltMm: 100 },
      baseboard_1_thickness: { asBuiltMm: 15 },
      baseboard_2_height: { asBuiltMm: 80 },
      baseboard_2_thickness: { asBuiltMm: 10 },
    };
    const g1 = formatElementGroup(measures, 'baseboard_1', settings);
    assert.ok(g1);
    assert.match(g1.label, /1/);
    assert.ok(g1.derivedLines?.length);

    const filled = listFilledElementGroups(measures, settings, {
      enabledModules: new Set(['core', 'baseboard']),
    });
    const bb = filled.filter((g) => String(g.id).startsWith('baseboard'));
    assert.equal(bb.length, 2); // sem duplicar alias baseboard
  });

  it('deriveBaseboardCabinetryHints multi-trecho + legado', () => {
    const multi = deriveBaseboardCabinetryHints({
      baseboard_1_height: { asBuiltMm: 100 },
      baseboard_2_height: { asBuiltMm: 80 },
      baseboard_2_thickness: { asBuiltMm: 10 },
    });
    assert.equal(multi.segments.length, 2);
    assert.ok(multi.lines.some((l) => /trecho 2/i.test(l)));

    const leg = deriveBaseboardCabinetryHints({
      baseboard_height: { asBuiltMm: 100 },
      baseboard_thickness: { asBuiltMm: 15 },
    });
    assert.ok(leg.heightMm === 100 || leg.segments[0]?.heightMm === 100);
  });

  it('session: set qty 2 grava dois trechos', () => {
    let s = createSession({ profileId: 'kitchen_service' });
    s = setSurveyModule(s, 'baseboard', true);
    s = setSurveyQuantity(s, 'baseboard', 2);
    assert.equal(s.surveyScope.quantities.baseboard, 2);
    s = recordTripleMeasure(s, 'baseboard_1_height', 100, 100, 100).session;
    s = recordTripleMeasure(s, 'baseboard_1_thickness', 15, 15, 15).session;
    s = recordTripleMeasure(s, 'baseboard_2_height', 80, 80, 80).session;
    s = recordTripleMeasure(s, 'baseboard_2_thickness', 12, 12, 12).session;
    assert.equal(s.measures.baseboard_1_height.asBuiltMm, 100);
    assert.equal(s.measures.baseboard_2_thickness.asBuiltMm, 12);
  });

  it('UI app: rodapé tem countKey (não fixedGuideLabel)', () => {
    const app = readAppWiringSource(root);
    // still builds qty for countKey modules
    assert.match(app, /countKey|countKeys/);
    assert.equal(MODULE_DEFS.baseboard.countKey, 'baseboard');
  });
});
