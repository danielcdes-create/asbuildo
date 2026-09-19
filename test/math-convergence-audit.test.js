/**
 * Auditoria de convergência matemática — drives shipped domain APIs only.
 * Critérios: safe ≤ asBuilt; slope % = (Δh/L)×100; plumb mm/m; zone min safe;
 * cut-list ceil never understates; schema v3 migrate idempotent.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { finalizeTriple } from '../js/domain/consensus.js';
import { computeSlope } from '../js/domain/slope.js';
import { computeWallPlumb, computeFloorLevelness } from '../js/domain/plumb.js';
import {
  computeZoneFit,
  createPlanningZone,
  DEFAULT_CLEARANCES,
} from '../js/domain/planningZones.js';
import { buildCutList, ceilMaterial } from '../js/domain/cutList.js';
import {
  createSession,
  recordTripleMeasure,
  setSurveyModule,
  SESSION_SCHEMA_VERSION,
  migrateSessionSchema,
  hydrateSession,
} from '../js/domain/session.js';

describe('math convergence audit (shipped APIs)', () => {
  it('finalizeTriple: safeMm ≤ asBuiltMm and spread = max−min', () => {
    const t = finalizeTriple(1000, 1002, 1001, 5);
    assert.equal(t.needsRecollect, false);
    assert.ok(t.safeMm != null && t.asBuiltMm != null);
    assert.ok(t.safeMm <= t.asBuiltMm);
    assert.equal(t.spreadMm, 2);
    const wide = finalizeTriple(1000, 1020, 1010, 5);
    assert.equal(wide.needsRecollect, true);
    assert.ok(wide.spreadMm > 5);
  });

  it('finalizeTriple: decimals cannot yield safeMm > asBuiltMm (roundMm mean)', () => {
    // Skeptic repro: mean roundMm(1000.04) → 1000 while raw min stays 1000.04
    const r = finalizeTriple(1000.04, 1000.04, 1000.04, 5);
    assert.equal(r.ok, true);
    assert.ok(r.safeMm != null && r.asBuiltMm != null);
    assert.ok(
      r.safeMm <= r.asBuiltMm,
      `safe=${r.safeMm} asBuilt=${r.asBuiltMm} mean=${r.meanMm} min=${r.minMm}`
    );
    const r2 = finalizeTriple(1000.05, 1000.05, 1000.05, 5);
    assert.ok(r2.safeMm <= r2.asBuiltMm);
    const r3 = finalizeTriple(1000.04, 1000.14, 1000.24, 5);
    assert.ok(r3.safeMm <= r3.asBuiltMm);
  });

  it('recordTripleMeasure: after precisionMm, safeMm ≤ asBuiltMm (shipped UI path)', () => {
    for (const precisionMm of [1, 5, 10]) {
      let s = createSession({ profileId: 'essential' });
      s = {
        ...s,
        settings: { ...s.settings, precisionMm, unit: 'mm', toleranceMm: 5 },
      };
      // 1000.4 → asBuilt raw 1000.4, roundToPrecision(1)=1000 → must clamp safe
      const r = recordTripleMeasure(s, 'wall_1_length', 1000.4, 1000.4, 1000.4);
      const m = r.session.measures.wall_1_length;
      assert.ok(m, `precision=${precisionMm}`);
      assert.equal(m.needsRecollect, false);
      assert.ok(m.asBuiltMm != null && m.safeMm != null);
      assert.ok(
        m.safeMm <= m.asBuiltMm,
        `precision=${precisionMm} safe=${m.safeMm} asBuilt=${m.asBuiltMm}`
      );
      // NT T13: stored as-built stays on the 0.1 mm grid; display precision is not stored.
    }
  });

  it('computeSlope: percent = (Δh/L)×100 (1 casa decimal)', () => {
    const r = computeSlope(2700, 2680, 2000);
    assert.equal(r.ok, true);
    assert.equal(r.deltaHMm, 20);
    assert.equal(r.percent, 1); // 20/2000*100 = 1.0
  });

  it('computeWallPlumb: mmPerM = (Δx/H)×1000', () => {
    const r = computeWallPlumb(2, 1000);
    assert.equal(r.ok, true);
    assert.equal(r.mmPerM, 2);
  });

  it('computeFloorLevelness: example Δh 6 mm em L 3000 → 0,2%', () => {
    const r = computeFloorLevelness(1000, 1006, 3000);
    assert.equal(r.ok, true);
    assert.equal(r.deltaHMm, 6);
    assert.equal(r.percent, 0.2);
  });

  it('ceilMaterial never underestimates positive totals', () => {
    assert.ok(ceilMaterial(1.001) >= 1.001);
    assert.ok(ceilMaterial(2.341) >= 2.341);
    assert.equal(ceilMaterial(0), 0);
  });

  it('computeZoneFit: controlling width is min of safeMm, not mean', () => {
    let s = createSession({ profileId: 'living' });
    s = setSurveyModule(s, 'cabinet_run', true);
    s = recordTripleMeasure(s, 'cabinet_run_1_width_top', 2400, 2400, 2400).session;
    s = recordTripleMeasure(s, 'cabinet_run_1_width_mid', 2380, 2380, 2380).session;
    s = recordTripleMeasure(s, 'cabinet_run_1_width_bottom', 2410, 2410, 2410).session;
    const zone = createPlanningZone({
      kind: 'cabinet',
      label: 'Armário suíte',
      widthIds: [
        'cabinet_run_1_width_top',
        'cabinet_run_1_width_mid',
        'cabinet_run_1_width_bottom',
      ],
      heightIds: [],
      depthIds: [],
      clearances: DEFAULT_CLEARANCES.cabinet,
    });
    const fit = computeZoneFit(s, zone, {});
    assert.equal(fit.controllingWidthMm, 2380);
    assert.equal(fit.widthSpreadMm, 30);
    if (fit.recommended?.widthMm != null) {
      assert.ok(fit.recommended.widthMm >= 0);
    }
    const cl = buildCutList(s, [zone], { materialThicknessMm: 18, edgeBandMm: 0.4 });
    assert.ok(cl && typeof cl === 'object');
  });

  it('SESSION_SCHEMA_VERSION migrate is idempotent', () => {
    const m1 = migrateSessionSchema({ sessionSchemaVersion: 2, measures: {} });
    assert.equal(m1.session.sessionSchemaVersion, SESSION_SCHEMA_VERSION);
    assert.ok(Array.isArray(m1.session.planningZones));
    assert.ok(Array.isArray(m1.session.proSequence));
    const m2 = migrateSessionSchema(m1.session);
    assert.equal(m2.session.sessionSchemaVersion, SESSION_SCHEMA_VERSION);
    const h = hydrateSession({
      sessionSchemaVersion: 2,
      measures: {},
      basicDescription: 'audit',
    });
    assert.ok(Array.isArray(h.planningZones));
  });
});
