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
  applyIntervention,
  projectMeasureId,
  projectSteps,
  updateSurveyProject,
} from '../js/domain/surveyProjects.js';
import { resolveProjectEnvelope } from '../js/domain/floorPlanLayout.js';
import {
  cornerAngleFrom345,
  cornerAngleFromLengths,
  criticalTreatmentSize,
  fitReferencePlane,
  flatnessFromDistances,
  listSoffitCornerRanges,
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
  precisionGrade,
} from '../js/domain/validationEngine.js';
import { computeFloorLevelness, computeWallPlumb } from '../js/domain/plumb.js';
import { computeSlope } from '../js/domain/slope.js';
import { computeFocusedRigidBody } from '../js/domain/rigidBody.js';
import { computeZoneFit, createPlanningZone } from '../js/domain/planningZones.js';
import {
  buildTradeCompleteness,
  doorLeafSweep,
  leafSweepAreaMm2,
} from '../js/domain/surveyDocument.js';
import {
  addProOpening,
  addProWall,
  interiorAngleFromTurn,
  setProWallTurn,
  insertProWallAfter,
  stepsFromProSequence,
  toggleProWallDetail,
  undoLastProItem,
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
    assert.equal(steps.find((step) => step.id.endsWith('::width_3')).required, false);
    assert.equal(steps.find((step) => step.id.endsWith('::diagonal_a')).required, false);
    for (const place of [
      'back_depth_lower_left',
      'back_depth_lower_center',
      'back_depth_lower_right',
      'back_depth_upper_left',
      'back_depth_upper_center',
      'back_depth_upper_right',
    ]) {
      const step = steps.find((row) => row.id.endsWith(`::${place}`));
      assert.ok(step, place);
      assert.equal(step.required, false, place);
      assert.equal(step.resolvedRequirement, 'confirm', place);
    }
    const cavity = applyIntervention(s, {
      placement: 'cavity',
      installMethod: 'adjustable',
      electrical: 'no',
      components: [
        {
          id: 'box',
          role: 'other',
          support: 'wall',
          edges: { left: 'near', right: 'near', top: 'fit', base: 'near' },
        },
      ],
      baseboard: { present: 'no', action: null, interference: 'no' },
    });
    for (const place of ['back_depth_lower_left', 'back_depth_upper_right']) {
      assert.equal(
        projectSteps(cavity).find((row) => row.id.endsWith(`::${place}`)).required,
        true,
        place
      );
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
    assert.ok(projectSteps(guided).some((step) => step.id.endsWith('::flatness_1')));
    assert.equal(
      projectSteps(guided).find((step) => step.id.endsWith('::flatness_1')).required,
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
      projectSteps(s).find((step) => step.id.endsWith('::width_1')).title,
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
    assert.match(projectSteps(s).find((step) => step.id.endsWith('::width_1')).title, /vão/);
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
    assert.match(projectSteps(s).find((step) => step.id.endsWith('::width_1')).title, /externa/);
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
    assert.match(named, /grau D/);
  });
});

describe('posterior — plano, grau, giro da folha e cantos do rebaixo', () => {
  it('a sessão mede a grade, o grau, o giro e os cantos sem mexer no corpo nem na completude', () => {
    let s = niche();
    const project = s.surveyProjects.find((row) => row.kind === 'niche');
    s = measure(s, projectMeasureId(project, 'width_1'), 1000);
    s = measure(s, projectMeasureId(project, 'width_3'), 900);
    const widthId = projectMeasureId(project, 'width_3');
    const safeBefore = s.measures[widthId].safeMm;
    const bodyBefore = computeFocusedRigidBody(s, {
      leftMm: 10,
      rightMm: 15,
      plumbLossMm: 5,
    }).bodyWidthMm;
    const tradeBefore = buildTradeCompleteness(s);

    for (let cell = 1; cell <= 9; cell++) {
      if (cell === 9) continue;
      const x = ((cell - 1) % 3) + 1;
      const y = Math.ceil(cell / 3);
      s = measure(s, projectMeasureId(project, `flatness_${cell}`), 10 * x + 2 * y);
    }
    const grid = s.referenceGrids.find((row) => row.id === `flatness_${project.id}`);
    const plane = s.referencePlanes.find((row) => row.gridId === grid.id);
    assert.ok(grid.peakToPeakMm > plane.peakToPeakMm);
    assert.equal(plane.peakToPeakMm, 0);
    assert.equal(plane.pointCount, 8);
    for (const key of ['a', 'b', 'c', 'plane', 'coefficients']) {
      assert.equal(Object.hasOwn(grid, key), false);
    }

    const coplanar = recordReferenceGrid(niche('Coplanar'), {
      id: 'tres',
      distancesMm: [10, 12, null, 11],
    });
    assert.deepEqual(coplanar.plane.residualsMm, [0, 0, 0]);
    assert.equal(coplanar.plane.pointCount, 3);
    assert.equal(Object.hasOwn(coplanar.grid, 'a'), false);
    assert.equal(fitReferencePlane([4, 9]), null);
    assert.equal(fitReferencePlane([1, 2, 3, null, null, null, null, null, null]), null);
    const two = recordReferenceGrid(createSession(), { distancesMm: [4, 9] });
    assert.equal(two.plane, null);
    assert.equal(two.session.referencePlanes.length, 0);
    const plumb = computeWallPlumb(12, 2000);
    assert.equal(plumb.mmPerM, 6);
    assert.equal(computeWallPlumb(12, 2000).mmPerM, plumb.mmPerM);

    const detached = evaluateUncertainty({
      ...s.measures[widthId],
      uncertaintyStatus: 'evaluated',
      uncertaintyModelId: 'trena-campo',
      instrumentUncertaintyMm: 3,
      repeatUncertaintyMm: 4,
      referenceUncertaintyMm: 12,
    });
    assert.equal(detached.combinedUncertaintyMm, 13);
    assert.equal(detached.grade, 'D');
    assert.equal(precisionGrade(Math.sqrt(3)), 'A');
    const gradeA = evaluateUncertainty({
      uncertaintyStatus: 'evaluated',
      uncertaintyModelId: 'iso',
      instrumentUncertaintyMm: 1,
      repeatUncertaintyMm: 1,
      referenceUncertaintyMm: 1,
      reading1: 10,
      reading2: 10,
      reading3: 10,
    });
    assert.equal(gradeA.grade, 'A');
    assert.ok(gradeA.combinedUncertaintyMm <= 3);
    const unnamed = evaluateUncertainty({
      reading1: 10,
      reading2: 10,
      reading3: 10,
      confidence: 0.95,
    });
    assert.equal(unnamed.grade, null);
    assert.equal(unnamed.label, 'incerteza não avaliada');
    const amplitudeOnly = evaluateUncertainty({
      reading1: 0,
      reading2: 10,
      reading3: 20,
      repeatUncertaintyMm: 10,
      confidence: 1,
    });
    assert.equal(amplitudeOnly.grade, null);
    assert.equal(amplitudeOnly.label, 'incerteza não avaliada');
    assert.equal(s.measures[widthId].safeMm, safeBefore);

    s = recordTripleMeasure(s, 'door_1_width', 800, 800, 800, '', undefined, {
      swing: 'in',
    }).session;
    const open = doorLeafSweep(s.measures.door_1_width);
    assert.equal(open.swing, 'in');
    assert.equal(open.widthMm, 800);
    assert.equal(open.areaMm2, leafSweepAreaMm2('in', 800));
    assert.equal(open.areaMm2, (Math.PI * 800 * 800) / 4);
    assert.equal(Object.hasOwn(open, 'radiusMm'), false);
    const swung = exportHumanReport(s, projectSteps(s));
    assert.match(swung, /Resíduo da grade/);
    assert.match(swung, /Área varrida pela folha/);
    s = recordTripleMeasure(s, 'door_1_width', 800, 800, 800, '', undefined, {
      swing: 'sliding',
    }).session;
    const sliding = doorLeafSweep(s.measures.door_1_width);
    assert.equal(sliding.swing, 'sliding');
    assert.equal(sliding.areaMm2, null);
    assert.equal(leafSweepAreaMm2('unknown', 800), null);
    assert.equal(leafSweepAreaMm2('in', null), null);

    s = measure(s, 'ceiling_drop_1_height_useful', 2600);
    s = measure(s, 'ceiling_drop_1_underside_corner_1', 2500);
    s = measure(s, 'ceiling_drop_1_underside_corner_2', 2480);
    s = measure(s, 'ceiling_drop_1_underside_corner_3', 2510);
    const range = listSoffitCornerRanges(s).find((row) => row.id === 'ceiling_drop_1');
    assert.equal(range.minMm, 2480);
    assert.equal(range.maxMm, 2510);
    assert.equal(range.count, 3);
    assert.equal(range.heightsMm.includes(2600), false);
    assert.equal(range.heightsMm.includes(0), false);
    const cornerStep = buildStepsForType('ceiling_drop').find(
      (step) => step.id === 'ceiling_drop_1_underside_corner_1'
    );
    assert.match(cornerStep.title, /cantos da face inferior/);
    assert.equal(cornerStep.required, false);
    assert.match(cornerStep.how, /Não copie a altura única/);

    let pro = setGuideViewMode(createSession({ profileId: 'essential' }), 'pro');
    pro = addProWall(pro).session;
    pro = toggleProWallDetail(pro, pro.proSequence[0].id, 'ceilingDrop', true);
    const proCorner = stepsFromProSequence(pro).find(
      (step) => step.id === 'pro_wall_1_ceiling_drop_underside_corner_4'
    );
    assert.match(proCorner.title, /cantos da face inferior/);
    assert.equal(proCorner.required, false);
    pro = measure(pro, 'pro_wall_1_ceiling_drop_depth', 200);
    pro = measure(pro, 'pro_wall_1_ceiling_drop_underside_corner_1', 2500);
    pro = measure(pro, 'pro_wall_1_ceiling_drop_underside_corner_2', 2480);
    pro = measure(pro, 'pro_wall_1_ceiling_drop_underside_corner_3', 2510);
    const proRange = listSoffitCornerRanges(pro).find(
      (row) => row.id === 'pro_wall_1_ceiling_drop'
    );
    assert.equal(proRange.count, 3);
    assert.equal(proRange.minMm, 2480);
    assert.equal(proRange.maxMm, 2510);
    assert.equal(proRange.heightsMm.includes(200), false);
    assert.equal(
      computeFocusedRigidBody(s, { leftMm: 10, rightMm: 15, plumbLossMm: 5 }).bodyWidthMm,
      bodyBefore
    );
    const tradeMid = buildTradeCompleteness(s);
    assert.equal(tradeMid.planningReady, tradeBefore.planningReady);
    assert.equal(tradeMid.complete, tradeBefore.complete);
    assert.equal(tradeMid.status, tradeBefore.status);

    s.measures[widthId] = {
      ...s.measures[widthId],
      uncertaintyStatus: 'evaluated',
      uncertaintyModelId: 'trena-campo',
      instrumentUncertaintyMm: 3,
      repeatUncertaintyMm: 4,
      referenceUncertaintyMm: 12,
    };
    const named = evaluateUncertainty(s.measures[widthId]);
    assert.equal(named.grade, 'D');
    assert.equal(s.measures[widthId].safeMm, safeBefore);
    const bodyAfter = computeFocusedRigidBody(s, {
      leftMm: 10,
      rightMm: 15,
      plumbLossMm: 5,
    });
    assert.equal(bodyAfter.uncertaintySubtractedMm, 13);
    assert.equal(bodyAfter.bodyWidthMm, bodyBefore - 13);
    assert.equal(
      computeFocusedRigidBody(s, { leftMm: 10, rightMm: 15, plumbLossMm: 5 }).bodyWidthMm,
      bodyAfter.bodyWidthMm
    );
    const tradeAfter = buildTradeCompleteness(s);
    assert.equal(tradeAfter.planningReady, tradeBefore.planningReady);
    assert.equal(tradeAfter.complete, tradeBefore.complete);
    assert.equal(tradeAfter.status, tradeBefore.status);
    const report = exportHumanReport(s, projectSteps(s));
    assert.match(report, /grau D/);
    assert.match(report, /Resíduo da grade/);
    assert.match(report, /cantos da face inferior/);
    assert.doesNotMatch(report, /Área varrida pela folha/);
  });

  it('inserir e desfazer parede não herda os cantos do rebaixo de outra parede', () => {
    let s = setGuideViewMode(createSession({ profileId: 'essential' }), 'pro');
    s = addProWall(s).session;
    s = addProWall(s).session;
    const first = s.proSequence.find((item) => item.kind === 'wall' && item.order === 1);
    const second = s.proSequence.find((item) => item.kind === 'wall' && item.order === 2);
    s = toggleProWallDetail(s, first.id, 'ceilingDrop', true);
    s = toggleProWallDetail(s, second.id, 'ceilingDrop', true);
    const firstIds = s.proSequence.find((item) => item.id === first.id).ceilingDrop
      .undersideCornerMeasureIds;
    const secondIds = s.proSequence.find((item) => item.id === second.id).ceilingDrop
      .undersideCornerMeasureIds;
    s = measure(s, firstIds[0], 2500);
    s = measure(s, secondIds[0], 2700);
    s = measure(s, secondIds[1], 2680);

    const inserted = insertProWallAfter(s, first.id);
    assert.equal(inserted.ok, true);
    s = inserted.session;
    const moved = s.proSequence.find((item) => item.id === second.id);
    const created = s.proSequence.find((item) => item.id === inserted.item.id);
    assert.equal(moved.order, 3);
    assert.equal(created.order, 2);
    assert.equal(moved.ceilingDrop.undersideCornerMeasureIds[0], secondIds[0]);
    const movedStep = stepsFromProSequence(s).find((step) => step.id === secondIds[0]);
    assert.equal(movedStep.title.includes(String(moved.order)), true);
    assert.equal(s.measures[secondIds[0]].asBuiltMm, 2700);
    const ranges = listSoffitCornerRanges(s);
    const movedRange = ranges.find((row) => row.id === `pro_wall_${moved.order}_ceiling_drop`);
    const createdRange = ranges.find((row) => row.id === `pro_wall_${created.order}_ceiling_drop`);
    assert.equal(movedRange.minMm, 2680);
    assert.equal(movedRange.maxMm, 2700);
    assert.equal(movedRange.count, 2);
    assert.equal(createdRange, undefined);
    s = toggleProWallDetail(s, created.id, 'ceilingDrop', true);
    const createdIds = s.proSequence.find((item) => item.id === created.id).ceilingDrop
      .undersideCornerMeasureIds;
    assert.equal(createdIds.includes(secondIds[0]), false);
    assert.equal(s.measures[createdIds[0]], undefined);
    assert.equal(
      listSoffitCornerRanges(s).find((row) => row.id === `pro_wall_${moved.order}_ceiling_drop`)
        .minMm,
      2680
    );

    let fresh = setGuideViewMode(createSession({ profileId: 'essential' }), 'pro');
    fresh = addProWall(fresh).session;
    fresh = toggleProWallDetail(fresh, fresh.proSequence[0].id, 'ceilingDrop', true);
    const born = fresh.proSequence[0].ceilingDrop.undersideCornerMeasureIds[0];
    fresh = measure(fresh, born, 2700);
    const removed = undoLastProItem(fresh);
    assert.equal(removed.ok, true);
    assert.equal(removed.session.measures[born], undefined);
    fresh = addProWall(removed.session).session;
    fresh = toggleProWallDetail(fresh, fresh.proSequence[0].id, 'ceilingDrop', true);
    const reused = fresh.proSequence[0].ceilingDrop.undersideCornerMeasureIds;
    assert.equal(fresh.measures[reused[0]], undefined);
    assert.equal(listSoffitCornerRanges(fresh).length, 0);
  });
});
