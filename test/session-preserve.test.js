/**
 * Save incompleto não apaga as-built já OK (auditoria 2026-08-31).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, recordTripleMeasure, acceptSpreadMeasure } from '../js/domain/session.js';
import { measureHasRecordedValue, patchMeasureMeta } from '../js/domain/sessionMeasures.js';

describe('recordTripleMeasure — preserva ponto OK em save incompleto', () => {
  it('OK triple depois r1 vazio mantém as-built e leituras', () => {
    let s = createSession({ profileId: 'essential' });
    s = recordTripleMeasure(s, 'wall_1_length', 3200, 3201, 3199).session;
    const kept = s.measures.wall_1_length;
    assert.equal(kept.asBuiltMm, 3200);
    assert.equal(measureHasRecordedValue(kept), true);

    const again = recordTripleMeasure(s, 'wall_1_length', '', 10, 10);
    const after = again.session.measures.wall_1_length;
    assert.equal(after.asBuiltMm, kept.asBuiltMm);
    assert.equal(after.reading1, kept.reading1);
    assert.equal(after.reading2, kept.reading2);
    assert.equal(after.reading3, kept.reading3);
    assert.equal(after.status, kept.status);
    assert.equal(again.result.ok, false);
    assert.match(String(again.result.reason), /preservada/i);
  });

  it('patchMeasureMeta muda notas sem limpar spreadAccepted', () => {
    let s = createSession({ profileId: 'essential' });
    s = recordTripleMeasure(s, 'outlet_1_height', 1095, 1100, 1130).session;
    const accepted = acceptSpreadMeasure(s, 'outlet_1_height');
    assert.equal(accepted.ok, true);
    assert.equal(accepted.session.measures.outlet_1_height.spreadAccepted, true);
    const patched = patchMeasureMeta(accepted.session, 'outlet_1_height', {
      notes: 'parede da pia',
    });
    const e = patched.measures.outlet_1_height;
    assert.equal(e.spreadAccepted, true);
    assert.equal(e.status, 'ok');
    assert.equal(e.asBuiltMm, accepted.session.measures.outlet_1_height.asBuiltMm);
    assert.equal(e.notes, 'parede da pia');
  });

  it('primeira tentativa inválida ainda grava recoleta vazia', () => {
    const s = createSession({ profileId: 'essential' });
    const r = recordTripleMeasure(s, 'wall_1_length', '', 10, 10);
    const entry = r.session.measures.wall_1_length;
    assert.equal(entry.asBuiltMm, null);
    assert.equal(entry.status, 'recollect');
    assert.equal(r.result.ok, false);
  });
});
