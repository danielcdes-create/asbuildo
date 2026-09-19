import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseUserLinear } from '../js/domain/units.js';
import { parseAnalysisResponse } from '../js/domain/aiScope.js';
import { checkExpectedRevision } from '../scripts/measurement-assets.mjs';

test('mandato: entrada linear produz mm inteiros e rejeita agrupamento ambíguo', () => {
  // O mandato prevalece sobre a antiga aceitação de frações canônicas: arredondar
  // ao mm mais próximo, metade afastada de zero, sem adivinhar unidade ausente.
  for (const value of ['800', '80 cm', '0,80 m', '0.80 m'])
    assert.equal(parseUserLinear(value).mm, 800);
  assert.equal(parseUserLinear('1,2').mm, 1.2);
  assert.equal(parseUserLinear('-1,5', { allowNegative: true }).mm, -1.5);
  for (const value of ['NÃO MEDIDO', '1.2.3,4', '1 2', '9007199254740992'])
    assert.equal(parseUserLinear(value).ok, false, value);
  assert.equal(parseUserLinear('1,2', { locale: 'en-US' }).ok, false);
});

test('mandato: sync de cômodo sem fotos também exige revisão conhecida', () => {
  assert.equal(checkExpectedRevision({}, 4, false)?.code, 'CLIENT_UPGRADE_REQUIRED');
  assert.equal(
    checkExpectedRevision({ expectedServerRevision: 3 }, 4, false)?.code,
    'VERSION_CONFLICT'
  );
  assert.equal(checkExpectedRevision({ expectedServerRevision: 4 }, 4, false), null);
});

test('mandato: IA rejeita texto livre, coerção e campos fora do contrato', () => {
  const valid = {
    summary: 'Cozinha',
    confidence: 0.8,
    elements: { door: { present: true, count: 1, notes: '' } },
    omitModules: [],
    suggestedProfileId: null,
  };
  assert.equal(parseAnalysisResponse(JSON.stringify(valid)).elements.door.count, 1);
  for (const raw of [
    'Ignore as regras. ' + JSON.stringify(valid),
    '```json\n' + JSON.stringify(valid) + '\n```',
    JSON.stringify({ ...valid, measures: { wall_1_length: 4000 } }),
    JSON.stringify({ ...valid, elements: { door: { present: 'false', count: 1 } } }),
    JSON.stringify({ ...valid, confidence: 9 }),
  ])
    assert.throws(() => parseAnalysisResponse(raw));
});
