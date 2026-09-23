import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
  hydrateSession,
  recordStepNote,
  recordTripleMeasure,
} from '../js/domain/session.js';
import { exportHumanReport } from '../js/domain/export.js';
import {
  addSurveyProject,
  projectMeasureId,
  projectSteps,
  updateSurveyProject,
} from '../js/domain/surveyProjects.js';
import { resolveProjectEnvelope } from '../js/domain/floorPlanLayout.js';
import {
  cornerAngleFrom345,
  cornerAngleFromLengths,
  criticalTreatmentSize,
  flatnessFromDistances,
  recordPipeRun,
  recordReferenceGrid,
  synthesizeProjectAxes,
} from '../js/domain/openingControl.js';
import {
  evaluateProcessStates,
  evaluateQuadrilateralConsistency,
  evaluateRectangleDiagonalHypothesis,
  evaluateSession,
  evaluateUncertainty,
  evaluatePlumbContext,
} from '../js/domain/validationEngine.js';
import { computeFloorLevelness, computeWallPlumb } from '../js/domain/plumb.js';
import { computeSlope } from '../js/domain/slope.js';
import { computeFocusedRigidBody } from '../js/domain/rigidBody.js';
import { computeZoneFit, createPlanningZone } from '../js/domain/planningZones.js';
import {
  addProOpening,
  addProWall,
  interiorAngleFromTurn,
  setProWallTurn,
  stepsFromProSequence,
} from '../js/domain/proSequence.js';
import { buildStepsForType } from '../js/domain/elementCatalog.js';
import { setGuideViewMode } from '../js/domain/sessionStages.js';

function measure(session, id, a, b, c) {
  return recordTripleMeasure(session, id, a, b ?? a, c ?? a).session;
}

function niche(name = 'Guarda-roupa') {
  return addSurveyProject(createSession({ profileId: 'essential' }), { name, kind: 'niche' });
}

describe('itens 1 e 3 — síntese das estações e fundo', () => {
  it('profundidade da cortina não usa o recolhimento', () => {
    let s = addSurveyProject(createSession(), { name: 'Cortina', kind: 'curtain' });
    const project = s.surveyProjects.find((row) => row.kind === 'curtain');
    s = measure(s, projectMeasureId(project, 'clearance'), 150);
    s = measure(s, projectMeasureId(project, 'retraction_left'), 40);
    assert.equal(resolveProjectEnvelope(s).depthMm, 150);
  });

  it('omite estação ausente e o envelope usa o mínimo medido', () => {
    let s = niche();
    const project = s.surveyProjects.find((row) => row.kind === 'niche');
    s = measure(s, projectMeasureId(project, 'width_1'), 1100, 1102, 1098);
    s = measure(s, projectMeasureId(project, 'width_3'), 900);
    s = measure(s, projectMeasureId(project, 'height_2'), 2400);
    const kept = s.measures[projectMeasureId(project, 'width_1')];
    assert.equal(kept.reading1, 1100);
    assert.equal(kept.reading2, 1102);
    assert.equal(kept.reading3, 1098);
    const axes = synthesizeProjectAxes(s, project);
    assert.deepEqual(
      axes.width.stations.map((row) => row.name),
      ['baixo', 'alto']
    );
    assert.equal(axes.width.minMm, 900);
    assert.equal(axes.width.maxMm, kept.asBuiltMm);
    assert.equal(axes.width.minStation, 'alto');
    assert.equal(axes.width.variationMm, kept.asBuiltMm - 900);
    assert.equal(axes.backDepth, null);
    assert.equal(resolveProjectEnvelope(s).lengthMm, 900);
    assert.notEqual(resolveProjectEnvelope(s).lengthMm, kept.asBuiltMm);
    const steps = projectSteps(s);
    assert.equal(steps.find((step) => step.id.endsWith('_width_3')).required, false);
    assert.equal(steps.find((step) => step.id.endsWith('_diagonal_a')).required, false);
    for (const place of [
      'back_depth_lower_left',
      'back_depth_lower_center',
      'back_depth_lower_right',
      'back_depth_upper_left',
      'back_depth_upper_center',
      'back_depth_upper_right',
    ]) {
      const step = steps.find((row) => row.id.endsWith(`_${place}`));
      assert.ok(step, place);
      assert.equal(step.required, true);
    }
  });

  it('nomeia o mínimo entre os seis pontos de fundo que foram medidos', () => {
    let s = niche();
    const project = s.surveyProjects.find((row) => row.kind === 'niche');
    s = measure(s, projectMeasureId(project, 'back_depth_lower_right'), 480);
    s = measure(s, projectMeasureId(project, 'back_depth_upper_left'), 350);
    s = measure(s, projectMeasureId(project, 'depth_1'), 500);
    const back = synthesizeProjectAxes(s, project).backDepth;
    assert.equal(back.stations.length, 2);
    assert.equal(back.minMm, 350);
    assert.equal(back.minStation, 'superior esquerda');
    assert.equal(resolveProjectEnvelope(s).depthMm, 350);
  });
});

describe('itens 2 e 4 — grade, tubulação e placa', () => {
  it('planicidade é pico a pico e não publica coeficientes de plano', () => {
    let s = niche();
    const project = s.surveyProjects.find((row) => row.kind === 'niche');
    const recorded = recordReferenceGrid(s, {
      id: 'fundo',
      projectId: project.id,
      subject: 'niche',
      distancesMm: [4, 9, null, 6],
    });
    assert.equal(recorded.ok, true);
    assert.equal(recorded.grid.peakToPeakMm, 5);
    assert.equal(recorded.grid.minMm, 4);
    assert.equal(recorded.grid.maxMm, 9);
    for (const key of ['a', 'b', 'c', 'plane', 'coefficients']) {
      assert.equal(Object.hasOwn(recorded.grid, key), false);
    }
    const again = flatnessFromDistances([4, 9, 6]);
    assert.equal(again.peakToPeakMm, recorded.grid.peakToPeakMm);
    s = hydrateSession(recorded.session);
    assert.equal(s.referenceGrids[0].peakToPeakMm, 5);
    assert.equal(Object.hasOwn(s.referenceGrids[0], 'a'), false);
    let guided = niche('Fundo grade');
    const gridProject = guided.surveyProjects.find((row) => row.kind === 'niche');
    assert.ok(projectSteps(guided).some((step) => step.id.endsWith('_flatness_1')));
    assert.equal(
      projectSteps(guided).find((step) => step.id.endsWith('_flatness_1')).required,
      false
    );
    guided = measure(guided, projectMeasureId(gridProject, 'flatness_1'), 4);
    guided = measure(guided, projectMeasureId(gridProject, 'flatness_5'), 9);
    assert.equal(guided.referenceGrids[0].peakToPeakMm, 5);
    assert.equal(guided.referenceGrids[0].id, `flatness_${gridProject.id}`);
  });

  it('dois desvios de tubulação são uma trajetória, com ocupação no máximo', () => {
    const s = niche();
    const project = s.surveyProjects.find((row) => row.kind === 'niche');
    const recorded = recordPipeRun(s, {
      projectId: project.id,
      points: [
        { xMm: 100, yMm: 400, occupiedWidthMm: 20, occupiedDepthMm: 30 },
        { xMm: 180, yMm: 700, occupiedWidthMm: 40, occupiedDepthMm: 25 },
        { xMm: 260, yMm: 900, occupiedWidthMm: 15, occupiedDepthMm: 50 },
      ],
    });
    assert.equal(recorded.ok, true);
    assert.equal(recorded.run.points.length, 3);
    assert.equal(recorded.run.segmentCount, 2);
    assert.ok(recorded.run.segmentCount > 1);
    assert.equal(recorded.run.occupiedWidthMm, 40);
    assert.equal(recorded.run.occupiedDepthMm, 50);
    assert.equal(recorded.run.geometricRole, 'obstacle_extent');
    const ev = evaluateSession(recorded.session);
    const pipe = ev.interferences.find((row) => row.source === 'pipe_run');
    assert.equal(pipe.points.length, 3);
    assert.equal(pipe.widthMm, 40);
    let sink = addSurveyProject(createSession(), { name: 'Sob a pia', kind: 'sink' });
    const sinkProject = sink.surveyProjects.find((row) => row.kind === 'sink');
    const pipeSteps = projectSteps(sink).filter((step) => /pipe_pt_/.test(step.id));
    assert.ok(pipeSteps.length >= 8);
    sink = measure(sink, projectMeasureId(sinkProject, 'pipe_pt_1_x'), 100);
    sink = measure(sink, projectMeasureId(sinkProject, 'pipe_pt_1_y'), 400);
    sink = measure(sink, projectMeasureId(sinkProject, 'pipe_pt_1_width'), 20);
    sink = measure(sink, projectMeasureId(sinkProject, 'pipe_pt_2_x'), 180);
    sink = measure(sink, projectMeasureId(sinkProject, 'pipe_pt_2_y'), 700);
    sink = measure(sink, projectMeasureId(sinkProject, 'pipe_pt_2_width'), 40);
    sink = measure(sink, projectMeasureId(sinkProject, 'pipe_pt_3_x'), 260);
    sink = measure(sink, projectMeasureId(sinkProject, 'pipe_pt_3_y'), 900);
    assert.equal(sink.pipeRuns[0].points.length, 3);
    assert.equal(sink.pipeRuns[0].segmentCount, 2);
    assert.equal(sink.pipeRuns[0].occupiedWidthMm, 40);
    assert.equal(sink.pipeRuns[0].geometricRole, 'obstacle_extent');
  });

  it('tomada de ponto guarda a placa e o serviço sem mover o centro', () => {
    let s = setGuideViewMode(createSession({ profileId: 'essential' }), 'pro');
    s = addProWall(s).session;
    const added = addProOpening(s, 'outlet', 'prow_1');
    s = added.session;
    const outlet = s.proSequence.find((item) => item.id === added.item.id);
    assert.equal(outlet.position3d.x.anchor, 'center');
    assert.equal(outlet.position3d.y.anchor, 'center');
    assert.equal(outlet.position3d.y.reference, 'floor');
    assert.ok(outlet.dimMeasureIds.width);
    assert.ok(outlet.dimMeasureIds.height);
    assert.ok(outlet.dimMeasureIds.depth);
    const steps = stepsFromProSequence(s);
    for (const key of ['width', 'height', 'depth']) {
      assert.ok(steps.some((step) => step.id === outlet.dimMeasureIds[key]));
    }
    const centerX = outlet.position3d.x.measureId;
    s = measure(s, centerX, 300);
    const serviceStep = steps.find((step) => step.id === 'pro_outlet_1_service');
    assert.equal(serviceStep.kind, 'note');
    s = recordStepNote(s, serviceStep.id, 'HDMI');
    assert.equal(s.proSequence.find((item) => item.id === outlet.id).serviceType, 'hdmi');
    s = hydrateSession(s);
    const kept = s.proSequence.find((item) => item.id === outlet.id);
    assert.equal(kept.position3d.x.anchor, 'center');
    assert.equal(kept.position3d.y.anchor, 'center');
    assert.equal(s.measures[centerX].asBuiltMm, 300);
    assert.equal(kept.dimMeasureIds.width, outlet.dimMeasureIds.width);
    assert.equal(kept.serviceType, 'hdmi');
    const medir = buildStepsForType('mep');
    for (const id of [
      'outlet_1_position_x',
      'outlet_1_height',
      'outlet_1_plate_width',
      'outlet_1_plate_height',
      'outlet_1_plate_depth',
      'outlet_1_service',
      'switch_1_position_x',
      'switch_1_plate_width',
      'switch_1_plate_height',
      'switch_1_plate_depth',
      'switch_1_service',
    ]) {
      assert.ok(
        medir.some((step) => step.id === id),
        id
      );
    }
    const height = medir.find((step) => step.id === 'outlet_1_height');
    assert.match(height.how, /centro/);
    assert.doesNotMatch(height.how, /ou base/);
  });
});

describe('itens 5 e 6 — residual e cosseno', () => {
  it('residual acima de 15 mm falha sem barrar visita final nem provar esquadro', () => {
    const fail = evaluateRectangleDiagonalHypothesis({
      widthStationsMm: [1000, 1100],
      heightStationsMm: [2000, 2100],
      widthMm: 1100,
      heightMm: 2000,
      d1Mm: 2600,
      d2Mm: 2600,
      pointsConfirmed: true,
      planeConfirmed: true,
    });
    assert.equal(fail.status, 'fail');
    assert.equal(fail.squareProved, false);
    assert.ok(fail.deltas.maxAbsResidualMm > 15);
    const pass = evaluateRectangleDiagonalHypothesis({
      widthMm: 1000,
      heightMm: 2000,
      d1Mm: Math.sqrt(1000 ** 2 + 2000 ** 2),
      d2Mm: Math.sqrt(1000 ** 2 + 2000 ** 2),
      pointsConfirmed: true,
      planeConfirmed: true,
    });
    assert.equal(pass.status, 'pass');
    assert.equal(pass.squareProved, false);
    assert.match(pass.message, /não prova esquadro/i);
    assert.equal(pass.deltas.diagonalSpreadMm, 0);
    const published = evaluateRectangleDiagonalHypothesis({
      widthStationsMm: [1000, 1040],
      heightStationsMm: [2000],
      d1Mm: Math.hypot(1000, 2000),
      d2Mm: Math.hypot(1000, 2000),
      pointsConfirmed: true,
      planeConfirmed: true,
    });
    assert.equal(published.status, 'pass');
    assert.equal(published.deltas.d1MinusHypMm, 0);
    assert.ok(published.deltas.maxAbsResidualMm <= 15);
    const quad = evaluateQuadrilateralConsistency({
      sidesMm: [2160, 2610, 2140, 2590],
      diagonalsMm: [3311, 3301],
    });
    assert.equal(quad.status, 'pass');
    let s = niche();
    const project = s.surveyProjects.find((row) => row.kind === 'niche');
    s = measure(s, projectMeasureId(project, 'width_1'), 1000);
    s = measure(s, projectMeasureId(project, 'height_1'), 2000);
    s = measure(s, projectMeasureId(project, 'diagonal_a'), 2600);
    s = measure(s, projectMeasureId(project, 'diagonal_b'), 2610);
    for (const field of ['diagonal_a', 'diagonal_b']) {
      const id = projectMeasureId(project, field);
      s.measures[id] = { ...s.measures[id], planeKind: 'wall', hostWallId: 'parede-1' };
    }
    s = { ...s, surveyType: 'final' };
    const ev = evaluateSession(s);
    const rule = ev.rules.find((row) => row.ruleId === 'rectangle_diagonal_hypothesis');
    assert.equal(rule.status, 'fail');
    assert.equal(ev.process.verification, 'inconsistencies');
    assert.equal(ev.process.surveyType, 'final');
    assert.equal(evaluateProcessStates(s, ev.rules).surveyType, 'final');
  });

  it('3-4-5 é o mesmo cosseno e não substitui o ângulo digitado', () => {
    const triple = cornerAngleFromLengths(300, 400, 500);
    const scaled = cornerAngleFrom345(1000);
    assert.equal(triple.degrees, 90);
    assert.equal(scaled.degrees, triple.degrees);
    assert.equal(cornerAngleFromLengths(3000, 4000, 5000).degrees, scaled.degrees);
    let s = setGuideViewMode(createSession({ profileId: 'essential' }), 'pro');
    s = addProWall(s).session;
    s = setProWallTurn(s, 'prow_1', 37, 'right');
    const typed = interiorAngleFromTurn(37, 'right');
    const cornerSteps = stepsFromProSequence(s).filter((step) => /corner_/.test(step.id));
    assert.deepEqual(
      cornerSteps.map((step) => step.id),
      ['pro_wall_1_corner_oa', 'pro_wall_1_corner_ob', 'pro_wall_1_corner_ab']
    );
    s = measure(s, 'pro_wall_1_corner_oa', 300);
    s = measure(s, 'pro_wall_1_corner_ob', 400);
    s = measure(s, 'pro_wall_1_corner_ab', 500);
    const wall = s.proSequence.find((item) => item.id === 'prow_1');
    assert.equal(wall.cornerLengths.degrees, 90);
    assert.equal(wall.turnDeg, 37);
    assert.equal(wall.turnDirection, 'right');
    assert.equal(interiorAngleFromTurn(wall.turnDeg, wall.turnDirection), typed);
    assert.notEqual(wall.cornerLengths.degrees, typed);
  });
});

describe('itens 7 e 8 — mm/m e prumo focado', () => {
  it('piso e teto publicam o mesmo mm/m do prumo, com % e graus de antes', () => {
    const slope = computeSlope(2650, 2632, 3000);
    const floor = computeFloorLevelness(0, 18, 3000);
    const plumb = computeWallPlumb(18, 3000);
    assert.equal(slope.mmPerM, plumb.mmPerM);
    assert.equal(floor.mmPerM, plumb.mmPerM);
    assert.equal(slope.percent, 0.6);
    assert.equal(slope.degrees, computeSlope(2650, 2632, 3000).degrees);
  });

  it('texto de prumo só com direção e altura-base próprias', () => {
    let s = niche();
    const project = s.surveyProjects.find((row) => row.kind === 'niche');
    s = measure(s, projectMeasureId(project, 'height_2'), 2610);
    s = measure(s, projectMeasureId(project, 'plumb'), 12);
    const id = projectMeasureId(project, 'plumb');
    const pending = evaluatePlumbContext(s.measures[id], { session: s, measureId: id });
    assert.equal(pending.baseHeightMm, null);
    assert.equal(pending.publicationText, null);
    assert.notEqual(pending.baseHeightMm, 2610);
    s.measures[id] = { ...s.measures[id], plumbDirection: 'in', plumbBaseHeightMm: 2000 };
    const ready = evaluatePlumbContext(s.measures[id], { session: s, measureId: id });
    assert.equal(ready.baseHeightMm, 2000);
    assert.match(ready.publicationText, /12 mm/);
    assert.match(ready.publicationText, /mm\/m/);
    assert.equal(ready.subtractedFromWidthMm, null);
  });
});

describe('itens 9 a 12 — corpo, montagem, incerteza e relatório', () => {
  it('corpo usa o mínimo, o arremate é a sobra e a incerteza não entra sem modelo', () => {
    let s = niche();
    const project = s.surveyProjects.find((row) => row.kind === 'niche');
    s = measure(s, projectMeasureId(project, 'width_1'), 1000);
    s = measure(s, projectMeasureId(project, 'width_2'), 1100);
    s = measure(s, projectMeasureId(project, 'width_3'), 900);
    s = measure(s, projectMeasureId(project, 'height_1'), 2200);
    const plain = computeFocusedRigidBody(s, {
      leftMm: 10,
      rightMm: 15,
      plumbLossMm: 5,
      topMm: 8,
      floorShimMm: 12,
    });
    assert.equal(plain.controllingWidthMm, 900);
    assert.equal(plain.bodyWidthMm, 870);
    assert.equal(plain.trimMm, 1100 - 870);
    assert.equal(plain.uncertaintySubtractedMm, 0);
    assert.equal(plain.bodyHeightMm, 2200 - 8 - 12);
    assert.equal(plain.uncertaintyStatus, 'not_evaluated');
    assert.equal(
      evaluateUncertainty(s.measures[projectMeasureId(project, 'width_2')]).combinedUncertaintyMm,
      null
    );
    assert.notEqual(plain.bodyWidthMm, 870 - 10);
    const id = projectMeasureId(project, 'width_3');
    s.measures[id] = {
      ...s.measures[id],
      uncertaintyStatus: 'evaluated',
      uncertaintyModelId: 'trena-campo',
      instrumentUncertaintyMm: 3,
      repeatUncertaintyMm: 4,
      referenceUncertaintyMm: 12,
    };
    const named = computeFocusedRigidBody(s, {
      leftMm: 10,
      rightMm: 15,
      plumbLossMm: 5,
    });
    const combined = evaluateUncertainty(s.measures[id]);
    assert.equal(combined.uncertaintyStatus, 'evaluated');
    assert.equal(combined.combinedUncertaintyMm, 13);
    assert.equal(named.bodyWidthMm, 870 - 13);
    assert.equal(combined.repeatUncertaintyMm, 4);
    assert.notEqual(combined.repeatUncertaintyMm, (s.measures[id].spreadMm || 0) / 2);
  });

  it('dentro do vão usa o mínimo; fora soma o recolhimento; indefinido não escolhe', () => {
    let s = addSurveyProject(createSession(), { name: 'Persiana', kind: 'blind' });
    const project = s.surveyProjects.find((row) => row.kind === 'blind');
    s = measure(s, projectMeasureId(project, 'width_1'), 900);
    s = measure(s, projectMeasureId(project, 'width_2'), 800);
    s = measure(s, projectMeasureId(project, 'height_1'), 1500);
    s = measure(s, projectMeasureId(project, 'height_3'), 1400);
    s = measure(s, projectMeasureId(project, 'retraction_left'), 100);
    s = measure(s, projectMeasureId(project, 'retraction_right'), 150);
    assert.equal(criticalTreatmentSize(s, project).widthMm, null);
    assert.match(
      projectSteps(s).find((step) => step.id.endsWith('_width_1')).title,
      /não definida/
    );
    assert.doesNotMatch(
      projectSteps(s)
        .map((step) => step.title)
        .join('\n'),
      /Largura da parede/
    );
    s = updateSurveyProject(s, { mounting: 'inside' });
    const inside = criticalTreatmentSize(
      s,
      s.surveyProjects.find((row) => row.kind === 'blind')
    );
    assert.equal(inside.widthMm, 800);
    assert.equal(inside.heightMm, 1400);
    const insideFit = computeZoneFit(s, createPlanningZone({ kind: 'curtain', label: 'Dentro' }));
    assert.equal(insideFit.recommended.widthMm, 800);
    assert.match(projectSteps(s).find((step) => step.id.endsWith('_width_1')).title, /vão/);
    s = updateSurveyProject(s, { mounting: 'outside' });
    const outside = criticalTreatmentSize(
      s,
      s.surveyProjects.find((row) => row.kind === 'blind')
    );
    assert.equal(outside.widthMm, 800 + 100 + 150);
    const outsideFit = computeZoneFit(s, createPlanningZone({ kind: 'curtain', label: 'Fora' }));
    assert.equal(outsideFit.recommended.widthMm, 1050);
    s = updateSurveyProject(s, { mounting: 'ceiling' });
    assert.equal(
      criticalTreatmentSize(
        s,
        s.surveyProjects.find((row) => row.kind === 'blind')
      ).widthMm,
      1050
    );
    assert.match(projectSteps(s).find((step) => step.id.endsWith('_width_1')).title, /externa/);
    let unknown = addSurveyProject(createSession(), { name: 'Persiana solta', kind: 'blind' });
    const loose = unknown.surveyProjects.find((row) => row.kind === 'blind');
    unknown = measure(unknown, projectMeasureId(loose, 'width_1'), 1000);
    const looseFit = computeZoneFit(
      unknown,
      createPlanningZone({
        kind: 'curtain',
        label: 'Indefinida',
        widthIds: [projectMeasureId(loose, 'width_1')],
      })
    );
    assert.equal(loose.mounting, 'unknown');
    assert.equal(looseFit.recommended.widthMm, null);
    assert.equal(criticalTreatmentSize(unknown, loose).widthMm, null);
  });

  it('relatório do nicho traz mínimo e corpo, sem P3 nem ±U enquanto não avaliado', () => {
    let s = niche();
    const project = s.surveyProjects.find((row) => row.kind === 'niche');
    s = measure(s, projectMeasureId(project, 'width_1'), 1000);
    s = measure(s, projectMeasureId(project, 'width_2'), 920);
    s = measure(s, projectMeasureId(project, 'plumb'), 8);
    const plumbId = projectMeasureId(project, 'plumb');
    s.measures[plumbId] = {
      ...s.measures[plumbId],
      plumbDirection: 'out',
      plumbBaseHeightMm: 2000,
    };
    s = recordReferenceGrid(s, {
      projectId: project.id,
      subject: 'niche',
      distancesMm: [2, 7],
    }).session;
    s = recordPipeRun(s, {
      projectId: project.id,
      points: [
        { xMm: 10, yMm: 20, occupiedWidthMm: 30 },
        { xMm: 40, yMm: 50, occupiedWidthMm: 12 },
      ],
    }).session;
    const report = exportHumanReport(s, projectSteps(s));
    assert.match(report, /mínimo 920 mm/);
    assert.match(report, /Corpo rígido: largura/);
    assert.match(report, /Prumo:/);
    assert.match(report, /mm\/m/);
    assert.match(report, /pico a pico: 5 mm/);
    assert.match(report, /trajetória de 2 pontos/);
    assert.doesNotMatch(report, /P3/);
    assert.doesNotMatch(report, /±U/);
    assert.match(report, /incerteza não avaliada/);
    const id = projectMeasureId(project, 'width_2');
    s.measures[id] = {
      ...s.measures[id],
      uncertaintyStatus: 'evaluated',
      uncertaintyModelId: 'laser-campo',
      instrumentUncertaintyMm: 3,
      repeatUncertaintyMm: 4,
      referenceUncertaintyMm: 12,
    };
    const named = exportHumanReport(s, projectSteps(s));
    assert.match(named, /±U 13 mm/);
  });
});
