import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createSession, hydrateSession, recordTripleMeasure } from '../js/domain/session.js';
import { auditAndRepairSession } from '../js/domain/audit.js';
import {
  exportCadBimJson,
  exportCadBimText,
  exportHumanReport,
  exportMeasuresCsv,
} from '../js/domain/export.js';

const STEP = {
  id: 'wall_1_length',
  kind: 'measure',
  title: 'Parede P1 — comprimento',
};

function recordWithPrecision(precisionMm, readings = [1001, 1002, 1004]) {
  const session = createSession({
    profileId: 'essential',
    settings: {
      unit: 'mm',
      locale: 'pt-BR',
      toleranceMm: 20,
      precisionMm,
    },
  });
  return recordTripleMeasure(session, STEP.id, readings[0], readings[1], readings[2]);
}

describe('contrato de precisão canônica', () => {
  it('mantém evidências; asBuilt armazenado na grade 0,1 mm (arredondamento só na exibição)', () => {
    for (const precision of [1, 5, 10]) {
      const result = recordWithPrecision(precision);
      const measure = result.session.measures[STEP.id];
      assert.deepEqual([measure.reading1, measure.reading2, measure.reading3], [1001, 1002, 1004]);
      assert.equal(measure.meanMm, 1002.3);
      assert.equal(measure.minMm, 1001);
      assert.equal(measure.maxMm, 1004);
      assert.equal(measure.asBuiltMm, 1002.3);
      assert.equal(measure.finalMm, 1002.3);
      assert.equal(result.result.asBuiltMm, 1002.3);
    }
  });

  it('outlier usa mediana sem reescrever o armazenado na grade de exibição', () => {
    const result = recordWithPrecision(10, [1000, 1001, 1012]);
    const measure = result.session.measures[STEP.id];
    assert.equal(measure.usedMedianForOutlier, true);
    assert.equal(measure.medianMm, 1001);
    assert.equal(measure.meanMm, 1004.3);
    assert.equal(measure.asBuiltMm, 1001);
    assert.equal(measure.finalMm, 1001);
  });

  it('hidratação não reescreve asBuilt na grade de exibição; estatísticas intactas', () => {
    const raw = createSession({
      profileId: 'essential',
      settings: { precisionMm: 5, toleranceMm: 20 },
    });
    raw.measures = {
      [STEP.id]: {
        id: STEP.id,
        reading1: 1001,
        reading2: 1002,
        reading3: 1004,
        minMm: 1001,
        maxMm: 1004,
        meanMm: 1002.3,
        medianMm: 1002,
        asBuiltMm: 1002.3,
        finalMm: 1002.3,
        safeMm: 1001,
        spreadMm: 3,
        usedMedianForOutlier: false,
        needsRecollect: false,
        notApplicable: false,
        status: 'ok',
        notes: '',
        customLabel: null,
        face: null,
        attachments: [],
      },
    };
    const audited = auditAndRepairSession(raw, { autoFix: true });
    assert.equal(audited.session.measures[STEP.id].asBuiltMm, 1002.3);
    assert.equal(audited.session.measures[STEP.id].meanMm, 1002.3);
    assert.ok(
      audited.findings.some((finding) => finding.code === 'canonical_precision_display_only')
    );

    const hydrated = hydrateSession(raw);
    assert.equal(hydrated.measures[STEP.id].asBuiltMm, 1002.3);
    assert.ok(
      hydrated.auditLog.some((finding) => finding.code === 'canonical_precision_display_only')
    );
  });

  it('CSV, texto humano, CAD e JSON publicam a mesma cota armazenada', () => {
    const { session } = recordWithPrecision(5);
    const csv = exportMeasuresCsv(session, [STEP]);
    const [header, row] = csv.split('\n');
    const columns = header.split(',');
    const values = row.split(',');
    assert.equal(values[columns.indexOf('as_built_mm')], '1002.3');
    assert.equal(values[columns.indexOf('mean_mm_statistical')], '1002.3');

    const human = exportHumanReport(session, [STEP]);
    assert.match(human, /as-built 1\.000 mm/i);
    assert.match(human, /média estatística 1\.002,3 mm/i);

    const cad = exportCadBimText(session, [STEP]);
    assert.match(cad, /as_built_canonical/);
    assert.match(cad, /wall_1_length[^\n]*\|\s*1002\.3\s*\|/);

    const json = exportCadBimJson(session, [STEP]);
    assert.equal(json.canonical_value_field, 'as_built_mm');
    assert.equal(json.measures[STEP.id].as_built_mm, 1002.3);
    assert.equal(json.measures[STEP.id].mean_mm, 1002.3);
    assert.equal(json.measures[STEP.id].mean_mm_role, 'statistical_evidence');
  });
});
