import { describe, it } from 'node:test';
import { readAppWiringSource } from './helpers/appWiringSource.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createSession,
  recordTripleMeasure,
  markMeasureAbsent,
  buildMissingChecklist,
  buildFullMeasureChecklist,
  classifyMeasureForChecklist,
  isMeasureResolved,
  isSurveyDebtStep,
  OPTIONAL_UNTIL_OPTIN_KINDS,
  optIntoSurveyKind,
  hydrateSession,
} from '../js/domain/session.js';
import {
  createEssentialScope,
  createSurveyScope,
  parseCountableStep,
} from '../js/domain/profiles.js';
import { getMeasureSteps } from '../js/domain/guide.js';
import { measureProgressForSession, measureStepsForSession } from '../js/app/sessionHelpers.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('checklist o que falta (D-P3)', () => {
  it('classifyMeasureForChecklist cobre estados', () => {
    assert.equal(classifyMeasureForChecklist(null), 'missing');
    assert.equal(classifyMeasureForChecklist({ notApplicable: true }), 'absent');
    assert.equal(classifyMeasureForChecklist({ status: 'absent' }), 'absent');
    assert.equal(
      classifyMeasureForChecklist({ needsRecollect: true, asBuiltMm: 100 }),
      'recollect'
    );
    assert.equal(
      classifyMeasureForChecklist({ asBuiltMm: 1000, needsRecollect: false, status: 'ok' }),
      'ok'
    );
    assert.equal(classifyMeasureForChecklist({ reading1: 10, asBuiltMm: null }), 'partial');
  });

  it('buildMissingChecklist prioriza recoletas → parciais → pendentes', () => {
    let s = createSession({ profileId: 'essential' });
    const steps = getMeasureSteps(s.surveyScope);
    assert.ok(steps.length >= 5);
    s = optIntoSurveyKind(s, 'door');
    s = optIntoSurveyKind(s, 'window');
    const debtSteps = steps.filter(
      (step) => step.required !== false && isSurveyDebtStep(s, step.id)
    );

    // all missing initially
    let cl = buildMissingChecklist(s, steps);
    assert.equal(cl.total, debtSteps.length);
    assert.equal(cl.actionItems.length, debtSteps.length);
    assert.equal(cl.missing.length, debtSteps.length);
    assert.equal(
      measureProgressForSession(s).total,
      buildMissingChecklist(s, measureStepsForSession(s)).total
    );
    assert.equal(cl.complete, false);
    assert.match(cl.summaryLine, /Faltam|pendentes/i);

    // mark one OK
    const door = steps.find((x) => x.id === 'door_1_width') || steps[0];
    const wall = steps.find((x) => x.id === 'wall_1_length') || steps[1];
    const win = steps.find((x) => x.id === 'window_1_width') || steps[2];

    s = recordTripleMeasure(s, door.id, 800, 801, 799).session;
    s = markMeasureAbsent(s, win.id, 'sem janela');
    // recollect: force entry
    s = {
      ...s,
      measures: {
        ...s.measures,
        [wall.id]: {
          ...(s.measures[wall.id] || {}),
          id: wall.id,
          asBuiltMm: 3000,
          needsRecollect: true,
          status: 'recollect',
          reading1: 3000,
          reading2: 3100,
          reading3: 2900,
          notApplicable: false,
          notes: '',
          attachments: [],
        },
      },
    };
    // partial on diagonal if present
    const diag = steps.find((x) => x.id === 'diagonal_1');
    if (diag) {
      s = {
        ...s,
        measures: {
          ...s.measures,
          [diag.id]: {
            id: diag.id,
            reading1: 4000,
            reading2: null,
            reading3: null,
            asBuiltMm: null,
            needsRecollect: false,
            notApplicable: false,
            status: 'pending',
            notes: '',
            attachments: [],
          },
        },
      };
    }

    cl = buildMissingChecklist(s, steps);
    assert.ok(cl.ok >= 1);
    assert.ok(cl.absent >= 1);
    assert.ok(cl.recollect.some((i) => i.id === wall.id));
    if (diag) assert.ok(cl.partial.some((i) => i.id === diag.id));
    // priority order: first action is recollect
    assert.equal(cl.actionItems[0].kind, 'recollect');
    const kinds = cl.actionItems.map((i) => i.kind);
    const firstPartial = kinds.indexOf('partial');
    const firstMissing = kinds.indexOf('missing');
    if (firstPartial >= 0 && firstMissing >= 0) {
      assert.ok(firstPartial < firstMissing);
    }
    // N/A is resolved
    assert.equal(isMeasureResolved(s.measures[win.id]), true);
    assert.equal(cl.complete, false);
  });

  it('coleta completa quando todos OK ou N/A', () => {
    let s = createSession({ profileId: 'essential' });
    const steps = getMeasureSteps(s.surveyScope).slice(0, 4);
    for (const st of steps) {
      s = recordTripleMeasure(s, st.id, 1000, 1000, 1000).session;
    }
    const cl = buildMissingChecklist(s, steps);
    assert.equal(cl.complete, true);
    assert.equal(cl.actionItems.length, 0);
    assert.match(cl.summaryLine, /completa|OK/i);
  });

  it('determinístico 2x', () => {
    const s = createSession({ profileId: 'essential' });
    const steps = getMeasureSteps(createEssentialScope());
    const a = buildMissingChecklist(s, steps);
    const b = buildMissingChecklist(s, steps);
    assert.deepEqual(
      a.actionItems.map((i) => i.id),
      b.actionItems.map((i) => i.id)
    );
    assert.equal(a.summaryLine, b.summaryLine);
  });

  it('UI revisão tem checklist; essential é default no select', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    assert.match(html, /id="missing-checklist"/);
    assert.match(html, /O que falta/i);
    assert.match(html, /value="essential"[^>]*selected|selected[^>]*value="essential"/);
    const app = readAppWiringSource(root);
    assert.match(app, /buildMissingChecklist/);
    assert.match(app, /renderMissingChecklist/);
    assert.match(app, /openGuideAtStepId/);
    assert.match(app, /checklist-go|data-step-id/);
  });

  it('nova sessão default profile essential', () => {
    const s = createSession();
    assert.equal(s.surveyScope.profileId, 'essential');
    assert.equal(createSurveyScope().profileId, 'essential');
  });

  describe('buildFullMeasureChecklist (Modo Livre — D-P6-lite)', () => {
    it('inclui TODOS os pontos (não só os pendentes), agrupados por seção', () => {
      let s = createSession({ profileId: 'essential' });
      const steps = getMeasureSteps(s.surveyScope);
      s = optIntoSurveyKind(s, 'door');
      s = optIntoSurveyKind(s, 'window');
      const door = steps.find((x) => x.id === 'door_1_width') || steps[0];
      const win = steps.find((x) => x.id === 'window_1_width') || steps[1];

      s = recordTripleMeasure(s, door.id, 800, 801, 799).session;
      s = markMeasureAbsent(s, win.id, 'sem janela');

      const full = buildFullMeasureChecklist(s, steps);
      const allIds = full.sections.flatMap((sec) => sec.items.map((it) => it.id));
      // buildMissingChecklist só listaria os pendentes; aqui TODOS os steps
      // de medida do escopo aparecem, inclusive door (ok) e window (absent).
      assert.equal(allIds.length, steps.filter((step) => isSurveyDebtStep(s, step.id)).length);
      assert.ok(allIds.includes(door.id));
      assert.ok(allIds.includes(win.id));

      const doorItem = full.sections.flatMap((sec) => sec.items).find((it) => it.id === door.id);
      assert.equal(doorItem.kind, 'ok');
      const winItem = full.sections.flatMap((sec) => sec.items).find((it) => it.id === win.id);
      assert.equal(winItem.kind, 'absent');

      // Agrupado por section: cada item aparece na seção correta do catálogo.
      for (const sec of full.sections) {
        for (const item of sec.items) {
          const catalogStep = steps.find((st) => st.id === item.id);
          assert.equal(catalogStep.section, sec.section);
        }
      }
    });

    it('não confunde absent/ok com o resto — cada kind vem de classifyMeasureForChecklist', () => {
      const s = createSession({ profileId: 'essential' });
      const steps = getMeasureSteps(s.surveyScope);
      const full = buildFullMeasureChecklist(s, steps);
      // Sessão nova: tudo ainda 'missing'.
      const kinds = new Set(full.sections.flatMap((sec) => sec.items.map((it) => it.kind)));
      assert.deepEqual([...kinds], ['missing']);
    });

    it('determinístico 2x (mesma sessão → mesmo agrupamento)', () => {
      const s = createSession({ profileId: 'essential' });
      const steps = getMeasureSteps(createEssentialScope());
      const a = buildFullMeasureChecklist(s, steps);
      const b = buildFullMeasureChecklist(s, steps);
      assert.deepEqual(a, b);
    });

    it('ignora steps não-measure (setup/safety/check/note)', () => {
      const s = createSession({ profileId: 'essential' });
      const steps = getMeasureSteps(s.surveyScope); // já filtrado a kind==='measure' via getMeasureSteps
      const full = buildFullMeasureChecklist(s, steps);
      const total = full.sections.reduce((n, sec) => n + sec.items.length, 0);
      assert.equal(total, steps.filter((step) => isSurveyDebtStep(s, step.id)).length);
    });
  });

  describe('extras opcionais até opt-in', () => {
    const OPTIONAL_KINDS = ['table', 'rug', 'floor_pair', 'outlet', 'switch', 'panel', 'custom'];

    function idsOfKinds(steps, kinds) {
      return steps
        .filter((st) => {
          const parsed = parseCountableStep(st.id);
          return parsed && kinds.includes(parsed.kind);
        })
        .map((st) => st.id);
    }

    function requiredIds(steps, ids) {
      const set = new Set(ids);
      return steps.filter((st) => set.has(st.id) && st.required !== false).map((st) => st.id);
    }

    it('mesa, tapete, desnível e MEP não saem como PENDENTE nem no denominador', () => {
      const s = createSession({ profileId: 'living' });
      const steps = getMeasureSteps(s.surveyScope);
      const extraIds = idsOfKinds(steps, OPTIONAL_KINDS);
      assert.ok(extraIds.some((id) => parseCountableStep(id)?.kind === 'table'));
      assert.ok(extraIds.some((id) => parseCountableStep(id)?.kind === 'rug'));
      assert.ok(extraIds.some((id) => parseCountableStep(id)?.kind === 'floor_pair'));
      assert.ok(extraIds.some((id) => parseCountableStep(id)?.kind === 'outlet'));

      const full = buildFullMeasureChecklist(s, steps);
      const listed = new Set(full.sections.flatMap((sec) => sec.items.map((it) => it.id)));
      for (const id of extraIds) {
        assert.equal(isSurveyDebtStep(s, id), false, id);
        assert.equal(listed.has(id), false, `${id} não deveria aparecer no checklist`);
      }
      const missing = buildMissingChecklist(s, steps);
      for (const id of extraIds) {
        assert.equal(
          missing.missing.some((it) => it.id === id),
          false,
          `${id} não é missing`
        );
      }
      const progress = measureProgressForSession(s);
      const activeSteps = measureStepsForSession(s);
      const debtTotal = activeSteps.filter(
        (st) => st.required !== false && isSurveyDebtStep(s, st.id)
      ).length;
      assert.equal(progress.total, debtTotal);
      assert.ok(progress.total < steps.length);
      assert.ok(OPTIONAL_UNTIL_OPTIN_KINDS.has('table'));
    });

    it('Sim, medir / + Adicionar (optIntoSurveyKind) já conta sem trio', () => {
      let s = createSession({ profileId: 'living' });
      const steps = getMeasureSteps(s.surveyScope);
      const tableIds = idsOfKinds(steps, ['table']);
      const requiredTableIds = requiredIds(steps, tableIds);
      const before = measureProgressForSession(s);
      s = optIntoSurveyKind(s, 'table');
      const full = buildFullMeasureChecklist(s, steps);
      const listed = new Set(full.sections.flatMap((sec) => sec.items.map((it) => it.id)));
      for (const id of tableIds) assert.equal(listed.has(id), true, id);
      const progress = measureProgressForSession(s);
      assert.equal(progress.total, before.total + requiredTableIds.length);
      const restored = hydrateSession(JSON.parse(JSON.stringify(s)));
      assert.equal(isSurveyDebtStep(restored, tableIds[0]), true);
    });

    it('depois de gravar o trio, o tipo passa a contar', () => {
      let s = createSession({ profileId: 'living' });
      const steps = getMeasureSteps(s.surveyScope);
      const tableIds = idsOfKinds(steps, ['table']);
      const requiredTableIds = requiredIds(steps, tableIds);
      assert.ok(requiredTableIds.length >= 1);
      const before = measureProgressForSession(s);
      s = recordTripleMeasure(s, requiredTableIds[0], 1200, 1200, 1200).session;
      const full = buildFullMeasureChecklist(s, steps);
      const listed = new Set(full.sections.flatMap((sec) => sec.items.map((it) => it.id)));
      for (const id of tableIds) assert.equal(listed.has(id), true, id);
      const progress = measureProgressForSession(s);
      assert.equal(progress.total, before.total + requiredTableIds.length);
      assert.equal(progress.measured, 1);
      const missing = buildMissingChecklist(s, steps);
      if (requiredTableIds.length > 1) {
        assert.ok(
          missing.missing.some(
            (it) => requiredTableIds.includes(it.id) && it.id !== requiredTableIds[0]
          )
        );
      }
    });
  });
});
