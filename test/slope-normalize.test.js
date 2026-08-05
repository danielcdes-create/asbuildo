import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSlopeEntry, normalizeSessionSlopes, computeSlope } from '../js/domain/slope.js';
import { hydrateSession, createSession, addSlope } from '../js/domain/session.js';
import { auditAndRepairSession } from '../js/domain/audit.js';
import { exportHumanReport, exportCadBimText, exportCadBimJson } from '../js/domain/export.js';
import { GUIDE_STEPS } from '../js/domain/guide.js';

describe('EXP-01 normalize slopes', () => {
  it('normalizeSlopeEntry revalida com computeSlope', () => {
    const good = normalizeSlopeEntry({
      id: 'slope_a',
      point1Id: 'a',
      point2Id: 'b',
      h1Mm: 2700,
      h2Mm: 2650,
      lengthMm: 4000,
      percent: 999,
      deltaHMm: null,
    });
    assert.equal(good.ok, true);
    const expected = computeSlope(2700, 2650, 4000);
    assert.equal(good.entry.percent, expected.percent);
    assert.equal(good.entry.deltaHMm, expected.deltaHMm);
    assert.notEqual(good.entry.percent, 999);
  });

  it('remove entradas inválidas com finding', () => {
    const { slopes, findings } = normalizeSessionSlopes([
      { id: 'ok', h1Mm: 2700, h2Mm: 2700, lengthMm: 3000 },
      { id: 'bad', h1Mm: null, h2Mm: 2700, lengthMm: 3000 },
      { id: 'badL', h1Mm: 2700, h2Mm: 2650, lengthMm: 0 },
    ]);
    assert.equal(slopes.length, 1);
    assert.equal(slopes[0].percent, 0);
    assert.ok(findings.some((f) => f.code === 'slope_invalid_removed'));
    assert.ok(!JSON.stringify(slopes).includes('null'));
  });

  it('hydrateSession descarta slopes inválidos', () => {
    const s = hydrateSession({
      id: 'sess_slope',
      slopes: [
        {
          id: 'keep',
          h1Mm: 2800,
          h2Mm: 2700,
          lengthMm: 5000,
          point1Id: 'p1',
          point2Id: 'p2',
        },
        { id: 'drop', h1Mm: 'x', h2Mm: 2700, lengthMm: 1000 },
      ],
    });
    assert.equal(s.slopes.length, 1);
    assert.equal(s.slopes[0].id, 'keep');
    assert.ok(typeof s.slopes[0].percent === 'number');
    assert.ok(s.auditLog.some((f) => f.code === 'slope_invalid_removed'));
  });

  it('auditoria remove inválidos com autoFix', () => {
    let s = createSession();
    s = {
      ...s,
      slopes: [{ id: 'bad', h1Mm: 1, h2Mm: 2, lengthMm: -5 }],
    };
    const audited = auditAndRepairSession(s, { autoFix: true });
    assert.equal(audited.session.slopes.length, 0);
    assert.ok(audited.findings.some((f) => f.code === 'slope_invalid_removed'));
  });

  it('exports humano/CAD/JSON só publicam slopes revalidados', () => {
    let s = createSession();
    const added = addSlope(s, {
      point1Id: 'c1',
      point2Id: 'c2',
      h1Mm: 2700,
      h2Mm: 2600,
      lengthMm: 4000,
      lengthAlreadyMm: true,
    });
    assert.equal(added.ok, true);
    s = {
      ...added.session,
      slopes: [
        ...added.session.slopes,
        { id: 'poison', h1Mm: null, h2Mm: null, lengthMm: null, percent: undefined },
      ],
    };
    const human = exportHumanReport(s, GUIDE_STEPS);
    assert.ok(!/null mm/i.test(human));
    assert.ok(!/undefined%/i.test(human));
    assert.match(human, /i = /);

    const cad = exportCadBimText(s, GUIDE_STEPS);
    assert.ok(!cad.includes('delta_mm=null'));
    assert.ok(!cad.includes('i_percent=undefined'));
    assert.ok(!cad.includes('poison'));

    const json = exportCadBimJson(s, GUIDE_STEPS);
    assert.equal(json.slopes.length, 1);
    assert.equal(typeof json.slopes[0].percent, 'number');
    assert.equal(typeof json.slopes[0].deltaHMm, 'number');
  });
});
