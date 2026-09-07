import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { normalizeDesignMm, computeDesignDelta } from '../js/domain/designCompare.js';
import {
  createSession,
  setDesignMeasure,
  recordTripleMeasure,
  markMeasureAbsent,
  migrateSessionSchema,
  SESSION_SCHEMA_VERSION,
} from '../js/domain/session.js';
import { exportMeasuresCsv, exportDxfR12, exportCadBimJson } from '../js/domain/export.js';
import { mergeSessionBodies } from '../js/domain/sessionMerge.js';

const STEP = {
  id: 'wall_1_length',
  kind: 'measure',
  title: 'Parede P1 — comprimento',
};

describe('D-P8 design vs as-built', () => {
  it('normalizeDesignMm rejeita inválidos e arredonda', () => {
    assert.equal(normalizeDesignMm(null), null);
    assert.equal(normalizeDesignMm(''), null);
    assert.equal(normalizeDesignMm(-1), null);
    assert.equal(normalizeDesignMm('800,5'), 800.5);
    assert.equal(normalizeDesignMm(1000.1234), 1000.123);
  });

  it('computeDesignDelta calcula Δ e tolera', () => {
    const ok = computeDesignDelta({ designMm: 800, asBuiltMm: 805 }, 5);
    assert.equal(ok.comparable, true);
    assert.equal(ok.deltaMm, 5);
    assert.equal(ok.exceedsTolerance, false);

    const warn = computeDesignDelta({ designMm: 800, asBuiltMm: 810 }, 5);
    assert.equal(warn.exceedsTolerance, true);
    assert.equal(warn.deltaMm, 10);

    const skip = computeDesignDelta({ designMm: 800, asBuiltMm: null }, 5);
    assert.equal(skip.comparable, false);
  });

  it('setDesignMeasure + recordTriple preservam designMm', () => {
    let s = createSession({
      settings: { unit: 'mm', toleranceMm: 20, designToleranceMm: 5 },
    });
    s = setDesignMeasure(s, STEP.id, 3000);
    const { session } = recordTripleMeasure(s, STEP.id, 3010, 3000, 2990);
    assert.equal(session.measures[STEP.id].designMm, 3000);
    assert.equal(session.measures[STEP.id].asBuiltMm, 3000);
    const delta = computeDesignDelta(session.measures[STEP.id], 5);
    assert.equal(delta.deltaMm, 0);
  });

  it('setDesignMeasure carimba designFace; trio Ext não emite Δ', () => {
    let s = createSession({
      settings: { unit: 'mm', toleranceMm: 20, designToleranceMm: 5 },
    });
    s = setDesignMeasure(s, STEP.id, 800);
    assert.equal(s.measures[STEP.id].designFace, 'int');
    const { session } = recordTripleMeasure(s, STEP.id, 810, 810, 810, '', undefined, {
      face: 'ext',
    });
    const entry = session.measures[STEP.id];
    assert.equal(entry.face, 'ext');
    assert.equal(entry.designFace, 'int');
    const delta = computeDesignDelta(entry, 5);
    assert.equal(delta.comparable, false);
    assert.equal(delta.deltaMm, null);
  });

  it('trio Pro Ext vs design Int não emite Δ', () => {
    let s = createSession({
      settings: { unit: 'mm', toleranceMm: 20, designToleranceMm: 5 },
    });
    s = setDesignMeasure(s, 'pro_door_1_width', 800);
    assert.equal(s.measures['pro_door_1_width'].designFace, 'int');
    const { session } = recordTripleMeasure(s, 'pro_door_1_width', 810, 810, 810, '', undefined, {
      face: 'ext',
    });
    const entry = session.measures['pro_door_1_width'];
    assert.equal(entry.face, 'ext');
    const delta = computeDesignDelta(entry, 5);
    assert.equal(delta.comparable, false);
  });

  it('markMeasureAbsent preserva designMm', () => {
    let s = createSession();
    s = setDesignMeasure(s, STEP.id, 1200);
    s = markMeasureAbsent(s, STEP.id, 'sem vão');
    assert.equal(s.measures[STEP.id].designMm, 1200);
    assert.equal(s.measures[STEP.id].notApplicable, true);
  });

  it('migrateSessionSchema v1→v2 normaliza designMm e designToleranceMm', () => {
    const raw = {
      id: 'sess_v1',
      sessionSchemaVersion: 1,
      stage: 'intake',
      measures: {
        wall_1_length: { id: 'wall_1_length', projectMm: 900, asBuiltMm: 910 },
      },
      settings: { unit: 'mm' },
    };
    const { session, to, findings } = migrateSessionSchema(raw);
    assert.equal(to, SESSION_SCHEMA_VERSION);
    assert.equal(session.sessionSchemaVersion, SESSION_SCHEMA_VERSION);
    assert.equal(session.measures.wall_1_length.designMm, 900);
    assert.equal(session.settings.designToleranceMm, 5);
    assert.ok(findings.some((f) => f.code === 'schema_migrated_v2'));
    assert.ok(Array.isArray(session.planningZones));
  });

  it('merge preserva designMm do lado que tiver', () => {
    const a = createSession({ settings: { unit: 'mm' } });
    const base = {
      ...a,
      measures: {
        [STEP.id]: {
          id: STEP.id,
          asBuiltMm: 2000,
          finalMm: 2000,
          status: 'ok',
          designMm: null,
          updatedAt: '2020-01-01T00:00:00.000Z',
        },
      },
    };
    const other = {
      ...a,
      measures: {
        [STEP.id]: {
          id: STEP.id,
          asBuiltMm: 2000,
          finalMm: 2000,
          status: 'ok',
          designMm: 1950,
          updatedAt: '2020-01-02T00:00:00.000Z',
        },
      },
    };
    const { session: merged } = mergeSessionBodies(base, other);
    assert.equal(merged.measures[STEP.id].designMm, 1950);
  });

  it('CSV e JSON incluem design_mm / delta', () => {
    let s = createSession({
      settings: { unit: 'mm', toleranceMm: 20, designToleranceMm: 5 },
    });
    s = setDesignMeasure(s, STEP.id, 2990);
    s = recordTripleMeasure(s, STEP.id, 3010, 3000, 2990).session;
    const csv = exportMeasuresCsv(s, [STEP]);
    assert.match(csv, /design_mm/);
    assert.match(csv, /delta_mm/);
    assert.match(csv, /2990/);
    const parsed = exportCadBimJson(s, [STEP]);
    const row = parsed.measures[STEP.id];
    assert.equal(row.design_mm, 2990);
    assert.equal(row.delta_mm, 10);
  });
});

describe('export DXF R12', () => {
  it('exportDxfR12 gera SECTION ENTITIES com TEXT e cotas', () => {
    let s = createSession({
      settings: { unit: 'mm', toleranceMm: 20, designToleranceMm: 5 },
    });
    s = setDesignMeasure(s, STEP.id, 3000);
    s = recordTripleMeasure(s, STEP.id, 3010, 3000, 2990).session;
    const dxf = exportDxfR12(s, [STEP]);
    assert.match(dxf, /SECTION/);
    assert.match(dxf, /ENTITIES/);
    assert.match(dxf, /TEXT/);
    assert.match(dxf, /AC1009/);
    assert.match(dxf, /wall_1_length/);
    assert.match(dxf, /projeto=3000/);
    assert.match(dxf, /as-built=3000/);
    assert.match(dxf, /EOF/);
  });
});
