/**
 * Auditoria profunda: catálogo ↔ scope ↔ medidas ↔ export ↔ plumb/floor/int.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { GUIDE_STEPS, getMeasureSteps } from '../js/domain/guide.js';
import {
  PROFILES,
  MODULE_IDS,
  MODULE_DEFS,
  COUNTABLE_KINDS,
  createSurveyScope,
  isStepActive,
  STEP_MODULES,
  parseCountableStep,
  filterStepsByScope,
} from '../js/domain/profiles.js';
import {
  createSession,
  recordTripleMeasure,
  markMeasureAbsent,
  exportSummaryText,
  setSurveyQuantity,
  goToReview,
  setWidePhoto,
  setBasicDescription,
  setGuideViewMode,
} from '../js/domain/session.js';
import { addProWall, addProOpening } from '../js/domain/proSequence.js';
import { MEASURE_ID_ALIASES, resolveCanonicalMeasureId } from '../js/domain/measureIds.js';
import { ELEMENT_GROUPS, MEASURE_ROLES, getMeasureRole } from '../js/domain/dimensions.js';
import { faceAppliesToMeasure, defaultFaceForMeasure } from '../js/domain/intExt.js';
import {
  auditAndRepairSession,
  listFloorLevelResults,
  listWallPlumbResults,
} from '../js/domain/audit.js';
import { exportCadBimJson, exportHumanReport } from '../js/domain/export.js';
import { GUIDE_STEP_IMAGES, getStepImage } from '../js/domain/guideImages.js';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FAKE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('auditoria profunda — catálogo e módulos', () => {
  it('todo measure step tem STEP_MODULES e unit mm', () => {
    for (const s of GUIDE_STEPS) {
      assert.ok(STEP_MODULES[s.id], `sem módulo: ${s.id}`);
      if (s.kind === 'measure') {
        assert.equal(s.unit, 'mm', s.id);
        assert.ok(s.toolTip, s.id);
      }
    }
  });

  it('todo MODULE_ID tem def e todo perfil referencia módulos válidos', () => {
    for (const id of MODULE_IDS) {
      assert.ok(MODULE_DEFS[id], id);
    }
    for (const [pid, p] of Object.entries(PROFILES)) {
      for (const m of p.modules) {
        assert.ok(MODULE_IDS.includes(m), `${pid} → ${m}`);
      }
    }
  });

  it('COUNTABLE_KINDS cobrem padrões de id multi-instância do guia', () => {
    const ids = GUIDE_STEPS.filter((s) => s.kind === 'measure').map((s) => s.id);
    const countable = ids.filter((id) => parseCountableStep(id));
    assert.ok(countable.length > 20, `só ${countable.length} contáveis`);
    for (const id of countable) {
      const inst = parseCountableStep(id);
      assert.ok(COUNTABLE_KINDS[inst.kind], id);
    }
  });

  it('imagens de steps existem em disco', () => {
    for (const s of GUIDE_STEPS) {
      const img = getStepImage(s.id) || GUIDE_STEP_IMAGES[s.id];
      if (!img) continue;
      const path = join(root, img);
      assert.ok(existsSync(path), `falta ${img} para ${s.id}`);
    }
  });
});

describe('auditoria profunda — integração de dados', () => {
  it('fluxo genérico: paredes + porta Int + export com face e convenção', () => {
    let s = createSession({ profileId: 'generic' });
    s = setWidePhoto(s, FAKE);
    s = setBasicDescription(s, 'Sala retangular 1 porta 2 janelas');
    s = setSurveyQuantity(s, 'wall', 4);
    s = setSurveyQuantity(s, 'window', 2);
    s = recordTripleMeasure(s, 'wall_1_length', 4000, 4000, 4000, '', undefined, {
      face: 'int',
    }).session;
    s = recordTripleMeasure(s, 'wall_2_length', 3000, 3000, 3000).session;
    s = recordTripleMeasure(s, 'door_1_width', 820, 818, 821, 'entrada', undefined, {
      face: 'int',
    }).session;
    s = recordTripleMeasure(s, 'window_1_width', 1200, 1200, 1200, '', undefined, {
      face: 'ext',
    }).session;
    s = markMeasureAbsent(s, 'baseboard_1_height', 'sem rodapé');

    assert.equal(s.measures.wall_1_length.face, 'int');
    assert.equal(s.measures.window_1_width.face, 'ext');
    assert.equal(s.measures.baseboard_1_height.notApplicable, true);

    s = goToReview(s);
    const steps = getMeasureSteps(s.surveyScope);
    assert.ok(!steps.some((x) => x.id === 'wall_5_length'));
    assert.ok(steps.some((x) => x.id === 'window_2_width'));
    assert.ok(!steps.some((x) => x.id === 'fridge_1_width'));

    const human = exportHumanReport(s, steps);
    assert.match(human, /Int|Lint|face/i);
    assert.match(human, /ANTI-HORÁR|anti-horár/i);
    assert.match(human, /Parede|comprimento/i);
    assert.doesNotMatch(human, /\[wall_1_length\]/);
    assert.match(human, /AUSENTE|N\/A/);
    assert.doesNotMatch(human, /fridge_1_width/);

    const json = exportCadBimJson(s, steps);
    assert.equal(json.measures.door_1_width.face, 'int');
    assert.equal(json.measures.window_1_width.face, 'ext');
    assert.ok(json.survey_scope.quantities.wall >= 4);
  });

  it('desnível piso + desaprumo integram com list* e export', () => {
    let s = createSession({ profileId: 'generic' });
    s = setWidePhoto(s, FAKE);
    s = setBasicDescription(s, 'teste desnivel');
    s = recordTripleMeasure(s, 'floor_level_1_h1', 0, 0, 0).session;
    s = recordTripleMeasure(s, 'floor_level_1_h2', 12, 12, 12).session;
    s = recordTripleMeasure(s, 'floor_level_1_L', 2000, 2000, 2000).session;
    s = recordTripleMeasure(s, 'wall_plumb_1_delta_x', 5, 5, 5).session;
    s = recordTripleMeasure(s, 'wall_plumb_1_height', 2800, 2800, 2800).session;

    const floors = listFloorLevelResults(s.measures, 1);
    assert.equal(floors[0].complete, true);
    assert.ok(floors[0].result.ok);
    assert.equal(floors[0].result.deltaHMm, 12);

    const plumbs = listWallPlumbResults(s.measures, 1);
    assert.equal(plumbs[0].complete, true);
    assert.ok(plumbs[0].result.mmPerM > 0);

    const text = exportSummaryText(s, getMeasureSteps(s.surveyScope));
    assert.match(text, /Desnível de piso/i);
    assert.match(text, /Desaprumo|desaprumo|mm\/m/i);
  });

  it('ELEMENT_GROUPS e MEASURE_ROLES alinhados a IDs canônicos', () => {
    for (const g of Object.values(ELEMENT_GROUPS)) {
      for (const key of ['width', 'depth', 'height', 'length']) {
        const mid = g[key];
        if (!mid) continue;
        assert.ok(
          GUIDE_STEPS.some((s) => s.id === mid) || MEASURE_ROLES[mid],
          `grupo ${g.id} → ${mid}`
        );
        // sem IDs legados sem número
        assert.doesNotMatch(mid, /^(fridge_width|door_width|wall_A)/);
      }
    }
    for (const [oldId, newId] of Object.entries(MEASURE_ID_ALIASES)) {
      assert.equal(resolveCanonicalMeasureId(oldId), newId);
      assert.notEqual(oldId, newId);
    }
  });

  it('quantidades e isStepActive coerentes em todos os perfis', () => {
    for (const pid of Object.keys(PROFILES)) {
      const scope = createSurveyScope(pid);
      const active = filterStepsByScope(GUIDE_STEPS, scope);
      assert.ok(active.length > 10, pid);
      for (const st of active) {
        assert.equal(isStepActive(st.id, scope), true, `${pid} ${st.id}`);
      }
      // 2026-08-06 (F2): pilar ligado por padrão em living (comum em
      // sala/quarto de apartamento) — ver test/audit.test.js.
      if (pid === 'living') {
        assert.equal(scope.modules.pillar, true);
        assert.equal(isStepActive('pillar_1_width', scope), true);
      }
      // floor + plumb on generic
      if (pid === 'generic') {
        assert.equal(scope.modules.floor_levelness, true);
        assert.equal(scope.modules.wall_plumb, true);
        assert.equal(scope.modules.finishes, true);
        assert.equal(isStepActive('tile_note', scope), true);
      }
    }
  });

  it('auditoria não apaga dados fora do escopo, só avisa', () => {
    let s = createSession({ profileId: 'generic' });
    s = recordTripleMeasure(s, 'fridge_1_width', 700, 700, 700).session;
    const r = auditAndRepairSession(s, { autoFix: true });
    assert.ok(r.session.measures.fridge_1_width);
    assert.ok(
      r.findings.some(
        (f) =>
          f.code === 'out_of_scope' ||
          f.code === 'orphan_measure' ||
          f.code === 'face_defaulted' ||
          f.severity === 'info'
      )
    );
  });

  it('getMeasureRole resolve aliases legados', () => {
    const r = getMeasureRole('fridge_width');
    assert.match(r.label, /Largura/i);
  });

  it('Modo Profissional: medidas pro_* não geram orphan_measure falso-positivo (audit.js precisa do catálogo dinâmico)', () => {
    let s = createSession({ profileId: 'essential' });
    s = setGuideViewMode(s, 'pro');
    const wall = addProWall(s);
    s = wall.session;
    s = recordTripleMeasure(s, wall.item.lengthMeasureId, 4000, 4000, 4000).session;
    const opening = addProOpening(s, 'door', wall.item.id);
    s = opening.session;
    s = recordTripleMeasure(s, opening.item.offsetMeasureId, 500, 500, 500).session;
    s = recordTripleMeasure(s, opening.item.dimMeasureIds.width, 800, 800, 800).session;

    const r = auditAndRepairSession(s, { autoFix: true });
    const orphans = r.findings.filter((f) => f.code === 'orphan_measure');
    assert.deepEqual(
      orphans,
      [],
      `esperava zero orphan_measure, achou: ${orphans.map((f) => f.message).join(' | ')}`
    );
  });

  it('sessão não-pro continua detectando orphan_measure normalmente (guarda de regressão)', () => {
    let s = createSession({ profileId: 'essential' });
    s = {
      ...s,
      measures: {
        ...s.measures,
        totally_unknown_id_xyz: { id: 'totally_unknown_id_xyz', asBuiltMm: 100 },
      },
    };
    const r = auditAndRepairSession(s, { autoFix: true });
    assert.ok(r.findings.some((f) => f.code === 'orphan_measure'));
  });

  it('face padrão Int em todas as cotas de planta do escopo generic', () => {
    const scope = createSurveyScope('generic');
    const ms = getMeasureSteps(scope);
    for (const st of ms) {
      if (!faceAppliesToMeasure(st.id)) continue;
      assert.equal(defaultFaceForMeasure(st.id, st), 'int', st.id);
    }
  });

  it('JSON export inclui floor_level_pairs e wall_plumbs quando completos', () => {
    let s = createSession({ profileId: 'generic' });
    s = setWidePhoto(s, FAKE);
    s = setBasicDescription(s, 'json plumb');
    s = recordTripleMeasure(s, 'floor_level_1_h1', 0, 0, 0).session;
    s = recordTripleMeasure(s, 'floor_level_1_h2', 10, 10, 10).session;
    s = recordTripleMeasure(s, 'floor_level_1_L', 2000, 2000, 2000).session;
    s = recordTripleMeasure(s, 'wall_plumb_1_delta_x', 4, 4, 4).session;
    s = recordTripleMeasure(s, 'wall_plumb_1_height', 2500, 2500, 2500).session;
    const json = exportCadBimJson(s, getMeasureSteps(s.surveyScope));
    assert.ok(Array.isArray(json.floor_level_pairs));
    assert.ok(json.floor_level_pairs.length >= 1);
    assert.ok(Array.isArray(json.wall_plumbs));
    assert.ok(json.wall_plumbs.length >= 1);
    assert.ok(
      json.standards.some((x) =>
        /mm-canonical|mm/i.test(typeof x === 'string' ? x : x.id || x.note)
      )
    );
  });
});
