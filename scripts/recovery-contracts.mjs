/** Behavioral smoke checks added by the recovery audit; synthetic data only. */
import assert from 'node:assert/strict';
import {
  createSession,
  recordTripleMeasure,
  setSurveyModule,
  setSurveyQuantity,
} from '../js/domain/session.js';
import { buildSessionFile, parseSessionFile } from '../js/domain/sessionFile.js';
import { canApproveTechnicalReview, evaluateSession } from '../js/domain/validationEngine.js';
import { cornerAngleFromLengths } from '../js/domain/openingControl.js';
import { mergeMeasureRevisions } from '../js/domain/measureConflicts.js';
import { createPlanningZone, computeZoneFit } from '../js/domain/planningZones.js';
import { buildCutList } from '../js/domain/cutList.js';
import { clearAllAsbuildoData } from '../js/domain/privacy.js';

export async function runRecoveryContractChecks() {
  const rows = [];
  async function check(name, run) {
    try {
      await run();
      rows.push({ name, ok: true, detail: 'ok' });
    } catch (error) {
      rows.push({
        name,
        ok: false,
        detail: error instanceof Error ? error.message : String(error),
      });
    }
  }
  const base = () =>
    setSurveyQuantity(
      setSurveyModule(
        { ...createSession({ profileId: 'generic' }), datum: { originNote: 'Synthetic zero' } },
        'door',
        true
      ),
      'door',
      1
    );
  const record = (session, id, value) =>
    recordTripleMeasure(session, id, value, value, value).session;
  for (const value of [null, { process: { canApproveTechnicalReview: true }, rules: [] }]) {
    await check(`DG05 imported evaluation ${value === null ? 'null' : 'forged'}`, () => {
      const envelope = buildSessionFile(base());
      envelope.session.__evaluation = value;
      const parsed = parseSessionFile(JSON.stringify(envelope));
      assert.equal(parsed.ok, true);
      assert.equal(Object.hasOwn(parsed.session, '__evaluation'), false);
      assert.equal(canApproveTechnicalReview(parsed.session).ok, false);
    });
  }
  await check('DG08 independent acquisition and verification policies', () => {
    const { session, result } = recordTripleMeasure(
      base(),
      'door_1_thickness',
      140,
      150,
      145,
      '',
      undefined,
      { instrument: 'tape' }
    );
    assert.equal(result.toleranceMm, 15);
    const rule = evaluateSession(session).rules.find(
      (row) => row.ruleId === 'repeat_amplitude' && row.inputIds.includes('door_1_thickness')
    );
    assert.equal(rule.status, 'fail');
    assert.match(rule.criterion, /5\s*mm/);
    assert.equal(canApproveTechnicalReview(session).ok, false);
  });
  await check('DG10 disputed observations cannot plan or cut', () => {
    const original = record(base(), 'door_1_width', 900);
    const local = record(original, 'door_1_width', 901);
    const remote = record(original, 'door_1_width', 902);
    const disputed = record(
      { ...original, ...mergeMeasureRevisions(original, local, remote) },
      'door_1_width',
      900
    );
    assert.equal(Object.keys(disputed.measureConflicts).length, 1);
    const zone = createPlanningZone({ kind: 'cabinet', widthIds: ['door_1_width'] });
    assert.equal(computeZoneFit(disputed, zone).controllingWidthMm, null);
    assert.equal(buildCutList(disputed, [zone]).pieces.length, 0);
  });
  for (const sides of [
    [300, 400, 800],
    [300, 400, 700],
    [Infinity, 400, 800],
  ]) {
    await check(`A-DG02 invalid triangle ${sides.join('/')}`, () => {
      const result = cornerAngleFromLengths(...sides);
      assert.equal(result.ok, false);
      assert.equal(result.degrees, null);
    });
  }
  await check('A-DG02 valid 3-4-5 control', () => {
    const result = cornerAngleFromLengths(300, 400, 500);
    assert.equal(result.ok, true);
    assert.equal(result.degrees, 90);
  });
  await check('OP03 failed cleanup remains explicit and retryable', async () => {
    const local = {
      length: 1,
      key: () => 'asbuildo_synthetic',
      getItem: () => 'draft',
      removeItem() {
        throw new Error('synthetic');
      },
    };
    const result = await clearAllAsbuildoData({ local, session: null, cacheStorage: null });
    assert.equal(result.ok, false);
    assert.equal(result.complete, false);
    assert.ok(result.errors.length > 0);
    assert.equal(local.getItem('asbuildo_synthetic'), 'draft');
  });
  return rows;
}
