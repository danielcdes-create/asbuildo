import { test } from 'node:test';
import assert from 'node:assert/strict';
import { laserEmissionText } from '../js/domain/laserEmissionText.js';
test('emissão estimada acompanha ciclo remoto e perde estimativa em interrupções', () => {
  const state = {
    connectionEpoch: 'test',
    observedLaserState: 'unknown',
    acquisitionPhase: 'idle',
  };
  assert.match(laserEmissionText(state, true), /desligada/);
  for (const acquisitionPhase of ['preparing', 'awaiting_measurement'])
    assert.match(laserEmissionText({ ...state, acquisitionPhase }, true), /ligada/);
  assert.match(laserEmissionText({ ...state, requiresReconnect: true }, true), /desconhecido/);
  assert.match(laserEmissionText({ ...state, connectionEpoch: null }, true), /sem conexão/);
  assert.match(laserEmissionText(state, false), /desconhecido/);
  assert.match(laserEmissionText({ ...state, observedLaserState: 'on' }, true), /ligada/);
  assert.equal(state.observedLaserState, 'unknown');
});
