/**
 * AUD-01 a AUD-09: planta, DXF, publicação, papel geométrico, chaves e cota.
 * Chama as funções enviadas. Não reimplementa o motor.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createSession,
  hydrateSession,
  recordTripleMeasure,
  markMeasureAbsent,
} from '../js/domain/session.js';
import { acceptSpreadMeasure } from '../js/domain/sessionMeasures.js';
import { setSurveyQuantity } from '../js/domain/sessionScope.js';
import { buildFloorPlanLayout } from '../js/domain/floorPlanLayout.js';
import { exportCadBimJson, exportDxfR12, exportMeasuresCsv } from '../js/domain/export.js';
import { mergeMeasureRevisions } from '../js/domain/measureConflicts.js';
import {
  conservativeReferenceMm,
  geometricRoleForMeasureId,
} from '../js/domain/validationEngine.js';
import {
  normalizeProjectState,
  projectMeasureId,
  unambiguousLegacyProjectMeasureId,
} from '../js/domain/surveyProjects.js';
import { writeSessionBody } from '../js/domain/sessionLibrary.js';

function walls(lengths) {
  let s = createSession({ profileId: 'generic' });
  if (lengths.length !== 4) s = setSurveyQuantity(s, 'wall', lengths.length);
  for (let i = 0; i < lengths.length; i++) {
    const mm = lengths[i];
    if (mm == null) continue;
    s = recordTripleMeasure(s, `wall_${i + 1}_length`, mm, mm, mm).session;
  }
  return s;
}

function lineCount(dxf) {
  return (dxf.match(/^LINE$/gm) || []).length;
}

const wallSteps = [1, 2, 3, 4].map((n) => ({
  id: `wall_${n}_length`,
  kind: 'measure',
  title: `Parede ${n}`,
}));

describe('AUD-01 planta e DXF sem milímetro fantasma', () => {
  it('quatro lados finitos dentro do limiar fecham retângulo', () => {
    const layout = buildFloorPlanLayout(walls([4000, 3000, 4005, 2995]));
    assert.equal(layout.shape, 'rectangle');
    assert.equal(layout.closed, true);
    assert.equal(layout.fitErrorMm, 10);
    assert.equal(layout.nudgePro, false);
  });

  it('acima do limiar permanece polilinha com os mm medidos', () => {
    const layout = buildFloorPlanLayout(walls([4000, 3000, 4010, 2990]));
    assert.equal(layout.shape, 'polyline');
    assert.notEqual(layout.closed, true);
    assert.equal(layout.nudgePro, true);
    assert.equal(layout.fitErrorMm, 20);
    assert.deepEqual(
      layout.walls.map((w) => w.mm),
      [4000, 3000, 4010, 2990]
    );
  });

  it('N/A, lado nunca medido e conflito não herdam o oposto nem viram LINE', () => {
    const absent = buildFloorPlanLayout(
      markMeasureAbsent(walls([4000, 3000, 4000, 3000]), 'wall_3_length')
    );
    assert.notEqual(absent.shape, 'rectangle');
    assert.equal(
      absent.walls.some((w) => w.id === 'wall_3_length'),
      false
    );
    const absentDxf = exportDxfR12(
      markMeasureAbsent(walls([4000, 3000, 4000, 3000]), 'wall_3_length'),
      wallSteps
    );
    assert.equal(lineCount(absentDxf), 3);
    assert.doesNotMatch(absentDxf, /\n1\nP3 /);
    assert.match(absentDxf, /\[wall_3_length\][^\n]*N\/A/);

    const partial = buildFloorPlanLayout(walls([4000, 3000, null, null]));
    assert.equal(partial.shape, 'polyline');
    assert.deepEqual(
      partial.walls.map((w) => w.n),
      [1, 2]
    );
    const partialDxf = exportDxfR12(walls([4000, 3000, null, null]), wallSteps);
    assert.equal(lineCount(partialDxf), 2);
    assert.doesNotMatch(partialDxf, /\n1\nP3 /);
    assert.doesNotMatch(partialDxf, /\n1\nP4 /);

    const base = createSession({ profileId: 'generic' });
    let local = base;
    for (const [id, mm] of [
      ['wall_1_length', 4000],
      ['wall_2_length', 3000],
      ['wall_3_length', 4000],
      ['wall_4_length', 3000],
    ]) {
      local = recordTripleMeasure(local, id, mm, mm, mm).session;
    }
    const remote = recordTripleMeasure(local, 'wall_1_length', 4100, 4100, 4100).session;
    const conflicted = { ...local, ...mergeMeasureRevisions(base, local, remote) };
    const conflictLayout = buildFloorPlanLayout(conflicted);
    assert.equal(
      conflictLayout.walls.some((w) => w.id === 'wall_1_length'),
      false
    );
    const dxf = exportDxfR12(conflicted, wallSteps);
    assert.doesNotMatch(dxf, /\n1\nP1 /);
    assert.match(dxf, /\[wall_1_length\][^\n]*sem as-built/);
    assert.equal(lineCount(dxf), conflictLayout.walls.length);
  });
});

describe('AUD-02 e AUD-03 exportação sem cota limpa', () => {
  it('DXF de spread aceite escreve a restrição gravada', () => {
    let s = createSession({ settings: { toleranceMm: 5 } });
    s = recordTripleMeasure(s, 'outlet_1_height', 1000, 1020, 1010).session;
    const accepted = acceptSpreadMeasure(s, 'outlet_1_height', {
      reason: 'obra',
      responsible: 'Ada',
      purpose: 'registro',
      remainingRestriction: 'não libera o corte',
    });
    assert.equal(accepted.ok, true);
    assert.equal(accepted.entry.asBuiltMm, 1010);
    assert.equal(accepted.entry.repeatRuleStatus, 'fail');
    assert.equal(accepted.entry.spreadAccepted, true);
    const dxf = exportDxfR12(accepted.session, [
      { id: 'outlet_1_height', kind: 'measure', title: 'Tomada 1' },
    ]);
    assert.match(dxf, /as-built=1010/);
    assert.match(dxf, /não libera o corte/);
  });

  it('conflito esvazia estatística no CSV e no JSON', () => {
    const base = createSession();
    const a = recordTripleMeasure(base, 'wall_1_length', 4000, 4000, 4000).session;
    const b = recordTripleMeasure({ ...base, id: a.id }, 'wall_1_length', 4000, 4000, 4100).session;
    const s = { ...base, id: a.id, ...mergeMeasureRevisions(base, a, b) };
    const steps = [{ id: 'wall_1_length', kind: 'measure', title: 'Parede 1' }];
    const csv = exportMeasuresCsv(s, steps);
    const header = csv.split('\n')[0].split(',');
    const row = csv.split('\n')[1].split(',');
    for (const name of [
      'as_built_mm',
      'safe_mm',
      'mean_mm_statistical',
      'median_mm_statistical',
      'min_mm',
      'max_mm',
      'conservative_reference_mm',
    ]) {
      assert.equal(row[header.indexOf(name)], '', name);
    }
    assert.equal(row[header.indexOf('status')], 'conflict');
    const json = exportCadBimJson(s, steps).measures.wall_1_length;
    assert.equal(json.status, 'conflict');
    assert.equal(json.as_built_mm, null);
    assert.equal(json.safe_mm, null);
    assert.equal(json.adopted_value_mm, null);
    assert.equal(json.mean_mm, null);
    assert.equal(json.median_mm, null);
    assert.equal(json.min_mm, null);
    assert.equal(json.max_mm, null);
    assert.equal(json.conservative_reference.valueMm, null);
  });
});

describe('AUD-04 e AUD-09 papel geométrico', () => {
  it('viga até a parede usa o mínimo; largura, queda e tubo usam o máximo', () => {
    assert.equal(geometricRoleForMeasureId('beam_1_to_wall'), 'clearance');
    assert.equal(geometricRoleForMeasureId('beam_1_width'), 'obstacle_extent');
    assert.equal(geometricRoleForMeasureId('beam_1_drop'), 'obstacle_extent');
    assert.equal(geometricRoleForMeasureId('pipe_pt_1_width'), 'obstacle_extent');
    assert.equal(geometricRoleForMeasureId('pipe_pt_1_depth'), 'obstacle_extent');
    assert.equal(geometricRoleForMeasureId('target_p_x_pipe_pt_1_width'), 'obstacle_extent');
    assert.equal(geometricRoleForMeasureId('target_p_x::pipe_pt_1_depth'), 'obstacle_extent');
    assert.equal(geometricRoleForMeasureId('target_p_x_pipe_width'), 'obstacle_extent');
    assert.equal(geometricRoleForMeasureId('target_p_x_pipe_depth'), 'obstacle_extent');
    assert.equal(geometricRoleForMeasureId('target_sink1_bowl_width'), 'obstacle_extent');

    const beam = recordTripleMeasure(createSession(), 'beam_1_to_wall', 800, 820, 900).session;
    assert.equal(
      conservativeReferenceMm(
        beam.measures.beam_1_to_wall,
        geometricRoleForMeasureId('beam_1_to_wall')
      ).valueMm,
      800
    );
    const width = recordTripleMeasure(createSession(), 'pipe_pt_1_width', 20, 30, 40).session;
    const depth = recordTripleMeasure(width, 'target_p_x_pipe_pt_1_depth', 20, 30, 40).session;
    assert.equal(
      conservativeReferenceMm(
        width.measures.pipe_pt_1_width,
        geometricRoleForMeasureId('pipe_pt_1_width')
      ).valueMm,
      40
    );
    assert.equal(
      conservativeReferenceMm(
        depth.measures.target_p_x_pipe_pt_1_depth,
        geometricRoleForMeasureId('target_p_x_pipe_pt_1_depth')
      ).valueMm,
      40
    );
  });
});

describe('AUD-06 chaves de projeto', () => {
  it('separa id e campo, migra chave inequívoca e rejeita prefixo', () => {
    assert.equal(projectMeasureId({ id: 'p_ab' }, 'c_width'), 'target_p_ab::c_width');
    assert.equal(projectMeasureId({ id: 'p_ab_c' }, 'width'), 'target_p_ab_c::width');
    assert.notEqual(
      projectMeasureId({ id: 'p_ab' }, 'c_width'),
      projectMeasureId({ id: 'p_ab_c' }, 'width')
    );
    assert.equal(
      unambiguousLegacyProjectMeasureId('target_p_ab_c_width', ['p_ab', 'p_ab_c']),
      null
    );
    assert.equal(
      unambiguousLegacyProjectMeasureId('target_p_sink_width_1', ['p_sink', 'whole']),
      'target_p_sink::width_1'
    );

    const rejected = normalizeProjectState({
      surveyProjects: [
        { id: 'p_ab', kind: 'niche', name: 'Curto' },
        { id: 'p_ab_c', kind: 'wall', name: 'Longo' },
      ],
      activeProjectId: 'p_ab',
      measures: {
        target_p_ab_c_width: { id: 'target_p_ab_c_width', asBuiltMm: 10 },
      },
    });
    assert.equal(
      rejected.surveyProjects.some((p) => p.id === 'p_ab'),
      false
    );
    assert.equal(
      rejected.surveyProjects.some((p) => p.id === 'p_ab_c'),
      true
    );
    assert.equal(rejected.measures['target_p_ab_c::width'].asBuiltMm, 10);

    const migrated = hydrateSession({
      id: 'sess_migrate_key',
      sessionSchemaVersion: 9,
      activeProjectId: 'p_sink',
      surveyProjects: [
        { id: 'whole', kind: 'room', name: 'Levantamento completo' },
        { id: 'p_sink', kind: 'sink', name: 'Pia' },
      ],
      measures: {
        target_p_sink_width_1: {
          asBuiltMm: 500,
          reading1: 500,
          reading2: 500,
          reading3: 500,
          status: 'ok',
        },
        wall_1_length: { asBuiltMm: 1000, status: 'ok' },
      },
    });
    assert.equal(migrated.sessionSchemaVersion, 10);
    assert.equal(migrated.measures['target_p_sink::width_1'].asBuiltMm, 500);
    assert.equal(migrated.measures.target_p_sink_width_1, undefined);
    assert.equal(migrated.measures.wall_1_length.asBuiltMm, 1000);
  });
});

describe('AUD-07 cota cheia', () => {
  it('segundo QuotaExceededError devolve a frase em português', () => {
    const session = recordTripleMeasure(createSession(), 'wall_1_length', 2000, 2000, 2000).session;
    const store = {
      setItem() {
        const error = new Error('QuotaExceededError: raw browser quota');
        error.name = 'QuotaExceededError';
        throw error;
      },
    };
    const result = writeSessionBody(store, 'asbuildo_sess_quota', session);
    assert.equal(result.ok, false);
    assert.equal(
      result.error,
      'Espaço do navegador cheio. Apague ambientes antigos ou baixe o arquivo de sessão.'
    );
    assert.doesNotMatch(result.error, /raw browser quota/);
    assert.equal(session.measures.wall_1_length.asBuiltMm, 2000);
  });
});

describe('AUD-08 a view não importa js/app', () => {
  it('editor e diálogo recebem I/O só por callback', () => {
    const editor = readFileSync(
      new URL('../js/ui/measurementPhotoEditor.js', import.meta.url),
      'utf8'
    );
    const dialog = readFileSync(
      new URL('../js/ui/photoManagementDialog.js', import.meta.url),
      'utf8'
    );
    assert.doesNotMatch(editor, /from ['"][^'"]*js\/app/);
    assert.doesNotMatch(dialog, /from ['"][^'"]*js\/app/);
    assert.doesNotMatch(editor, /measurementPhotoExportAdapter/);
    assert.doesNotMatch(dialog, /legacyMediaAdapter/);
    assert.match(editor, /onDownload/);
    assert.match(editor, /onCompose/);
    assert.match(dialog, /onPrepareLegacy/);
  });
});
