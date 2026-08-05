/**
 * F6 (docs/PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE) / item 7 do
 * PLANO-MELHORIAS-FUTURAS: leitura de medida por voz. Só a parte
 * determinística é testável em CI — texto reconhecido → mm. O
 * reconhecimento de voz em si (Web Speech API, varia por browser/ruído de
 * obra) fica fora dos gates automáticos, como o plano já registrava.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { speechToReading } from '../js/domain/voiceInput.js';
import { createProjectSettings } from '../js/domain/settings.js';

const MM = createProjectSettings({ unit: 'mm' });
const CM = createProjectSettings({ unit: 'cm' });

describe('speechToReading — texto reconhecido → leitura', () => {
  it('número puro na unidade do projeto (Chrome pt-BR já entrega dígitos)', () => {
    const r = speechToReading('2650', MM);
    assert.equal(r.ok, true);
    assert.equal(r.mm, 2650);
    assert.equal(r.fieldText, '2650');
  });

  it('mesma frase em projeto com unidade cm vale 2650 cm', () => {
    const r = speechToReading('2650', CM);
    assert.equal(r.ok, true);
    assert.equal(r.mm, 26500);
  });

  it('unidade falada por extenso vira sufixo: "265 centímetros" → 2650 mm', () => {
    const r = speechToReading('265 centímetros', MM);
    assert.equal(r.ok, true);
    assert.equal(r.mm, 2650);
  });

  it('"2 metros e meio" não inventa: só o primeiro número com unidade conta', () => {
    const r = speechToReading('2 metros', MM);
    assert.equal(r.ok, true);
    assert.equal(r.mm, 2000);
  });

  it('milímetros por extenso: "800 milímetros" → 800 mm mesmo em projeto cm', () => {
    const r = speechToReading('800 milímetros', CM);
    assert.equal(r.ok, true);
    assert.equal(r.mm, 800);
  });

  it('vírgula decimal pt-BR: "80,5 cm" → 805 mm', () => {
    const r = speechToReading('80,5 cm', MM);
    assert.equal(r.ok, true);
    assert.equal(r.mm, 805);
  });

  it('texto em volta: isola o número ("é 2650 mm certinho")', () => {
    const r = speechToReading('é 2650 mm certinho', MM);
    assert.equal(r.ok, true);
    assert.equal(r.mm, 2650);
  });

  it('sem número reconhecível → erro amigável, nunca um valor inventado', () => {
    const r = speechToReading('não sei quanto deu', MM);
    assert.equal(r.ok, false);
    assert.match(r.reason, /não entendi/i);
  });

  it('vazio/nulo → erro, sem lançar', () => {
    assert.equal(speechToReading('', MM).ok, false);
    assert.equal(speechToReading(null, MM).ok, false);
    assert.equal(speechToReading(undefined).ok, false);
  });

  it('maiúsculas e espaços extras não atrapalham', () => {
    const r = speechToReading('  265   CENTÍMETROS  ', MM);
    assert.equal(r.ok, true);
    assert.equal(r.mm, 2650);
  });
});
