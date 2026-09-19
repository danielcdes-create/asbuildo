/**
 * Diagonal por vão — prova de esquadro de porta/janela/corrida.
 * Não substitui diagonal_1/diagonal_2 do ambiente.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSurveyScope, isStepActive, createEssentialScope } from '../js/domain/profiles.js';
import { GUIDE_STEPS, getMeasureSteps } from '../js/domain/guide.js';
import {
  createSession,
  recordTripleMeasure,
  runSessionAudit,
  setSurveyModule,
} from '../js/domain/session.js';
import { listOpeningSquareProofs, OPENING_DIAGONAL_SPREAD_MM } from '../js/domain/audit.js';
import { addProWall, addProOpening } from '../js/domain/proSequence.js';
import { exportCadBimJson, exportHumanReport, buildSurveyPackText } from '../js/domain/export.js';
import { defaultFaceForMeasure } from '../js/domain/intExt.js';
import { getMeasureRole } from '../js/domain/dimensions.js';

describe('diagonal por vão (prova de esquadro)', () => {
  it('catálogo gera diagonal_1/2 em porta, janela e corrida; reusa o SVG do ambiente', () => {
    const ids = GUIDE_STEPS.map((s) => s.id);
    assert.ok(ids.includes('door_1_diagonal_1'));
    assert.ok(ids.includes('door_1_diagonal_2'));
    assert.ok(ids.includes('window_1_diagonal_1'));
    assert.ok(ids.includes('window_1_diagonal_2'));
    assert.ok(ids.includes('cabinet_run_1_diagonal_1'));
    assert.ok(ids.includes('cabinet_run_1_diagonal_2'));
    const doorD1 = GUIDE_STEPS.find((s) => s.id === 'door_1_diagonal_1');
    assert.equal(doorD1?.required, false);
    assert.equal(doorD1?.defaultFace, 'int');
    assert.match(doorD1?.title || '', /diagonal 1 do vão/i);
    assert.equal(getMeasureRole('door_1_diagonal_1').role, 'diagonal');
    assert.equal(defaultFaceForMeasure('door_1_diagonal_1'), 'int');
    assert.equal(defaultFaceForMeasure('cabinet_run_1_diagonal_2'), 'int');
  });

  it('essencial permanece em 22 pontos e não pede diagonal de vão', () => {
    const ess = createEssentialScope();
    assert.equal(getMeasureSteps(ess).length, 22);
    assert.equal(isStepActive('door_1_diagonal_1', ess), false);
    assert.equal(isStepActive('window_1_diagonal_2', ess), false);
    assert.equal(isStepActive('diagonal_1', ess), true);
    assert.equal(isStepActive('diagonal_2', ess), true);
  });

  it('generic inclui diagonais de porta/janela; corrida só com módulo ligado', () => {
    const gen = createSurveyScope('generic');
    assert.equal(isStepActive('door_1_diagonal_1', gen), true);
    assert.equal(isStepActive('window_1_diagonal_2', gen), true);
    assert.equal(isStepActive('cabinet_run_1_diagonal_1', gen), false);
    assert.equal(isStepActive('door_2_diagonal_1', gen), false);
    const bathroom = createSurveyScope('bathroom');
    assert.equal(isStepActive('cabinet_run_1_diagonal_1', bathroom), true);
  });

  it('auditoria avisa se |D1−D2| do vão > 15 mm; não avisa com uma só diagonal', () => {
    let s = createSession({ profileId: 'generic' });
    s = recordTripleMeasure(s, 'door_1_diagonal_1', 2000, 2000, 2000).session;
    let audit = runSessionAudit(s);
    assert.ok(!audit.findings.some((f) => f.code === 'opening_diagonal_spread'));
    assert.equal(listOpeningSquareProofs(s)[0]?.squareOk, null);

    s = recordTripleMeasure(s, 'door_1_diagonal_2', 2015, 2015, 2015).session;
    audit = runSessionAudit(s);
    assert.ok(!audit.findings.some((f) => f.code === 'opening_diagonal_spread'));
    assert.equal(listOpeningSquareProofs(s)[0]?.geometryStatus, 'insufficient_data');
    assert.equal(listOpeningSquareProofs(s)[0]?.squareOk, null);
    assert.equal(listOpeningSquareProofs(s)[0]?.spreadOk, true);
    assert.equal(listOpeningSquareProofs(s)[0]?.spreadMm, 15);

    s = recordTripleMeasure(s, 'door_1_diagonal_2', 2016, 2016, 2016).session;
    audit = runSessionAudit(s);
    const hit = audit.findings.find((f) => f.code === 'opening_diagonal_spread');
    assert.ok(hit);
    assert.equal(hit.severity, 'warn');
    assert.match(hit.message, /16 mm/);
    assert.equal(OPENING_DIAGONAL_SPREAD_MM, 15);
  });

  it('diagonais do ambiente continuam com limite 30 mm e código próprio', () => {
    let s = createSession({ profileId: 'generic' });
    s = recordTripleMeasure(s, 'diagonal_1', 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, 'diagonal_2', 4031, 4031, 4031).session;
    const audit = runSessionAudit(s);
    assert.ok(audit.findings.some((f) => f.code === 'diagonal_spread'));
    assert.ok(!audit.findings.some((f) => f.code === 'opening_diagonal_spread'));
  });

  it('listOpeningSquareProofs cobre catálogo e Modo Pro; export JSON/relatório/pacote', () => {
    let s = createSession({ profileId: 'generic' });
    s = recordTripleMeasure(s, 'window_1_diagonal_1', 1500, 1500, 1500).session;
    s = recordTripleMeasure(s, 'window_1_diagonal_2', 1504, 1504, 1504).session;
    s = setSurveyModule(s, 'cabinet_run', true);
    s = recordTripleMeasure(s, 'cabinet_run_1_diagonal_1', 2400, 2400, 2400).session;
    s = recordTripleMeasure(s, 'cabinet_run_1_diagonal_2', 2420, 2420, 2420).session;

    const wall = addProWall(s);
    s = wall.session;
    const opening = addProOpening(s, 'door', wall.item.id);
    assert.ok(opening.ok);
    s = opening.session;
    const d1Id = opening.item.dimMeasureIds.diagonal_1;
    const d2Id = opening.item.dimMeasureIds.diagonal_2;
    assert.ok(d1Id);
    assert.ok(d2Id);
    assert.equal(opening.item.dimMeasureIds.to_corner, undefined);
    s = recordTripleMeasure(s, d1Id, 2247, 2247, 2247).session;
    s = recordTripleMeasure(s, d2Id, 2247, 2247, 2247).session;

    const rows = listOpeningSquareProofs(s);
    assert.equal(rows.length, 3);
    assert.ok(
      rows.some(
        (r) =>
          r.id === 'window_1' &&
          r.geometryStatus === 'insufficient_data' &&
          r.spreadOk === true &&
          r.source === 'catalog'
      )
    );
    assert.ok(rows.some((r) => r.id === 'cabinet_run_1' && r.spreadOk === false));
    assert.ok(rows.some((r) => r.id === 'door_1' && r.source === 'pro' && r.spreadOk === true));

    const json = exportCadBimJson(s, GUIDE_STEPS);
    assert.ok(Array.isArray(json.opening_square_proofs));
    assert.equal(json.opening_square_proofs.length, 3);
    assert.equal(json.opening_square_proofs.find((r) => r.id === 'cabinet_run_1')?.spread_mm, 20);

    const human = exportHumanReport(s, GUIDE_STEPS);
    assert.match(human, /Esquadro dos vãos/);
    assert.match(human, /Corrida de armário 1/);
    assert.match(human, /verificação incompleta|hipótese retangular/);

    const pack = buildSurveyPackText(s, GUIDE_STEPS);
    assert.match(pack, /Esquadro dos vãos/);
    assert.match(pack, /incompleto Δ=20 mm/);
  });
});
