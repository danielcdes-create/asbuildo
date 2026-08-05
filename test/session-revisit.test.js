// @ts-check
/**
 * js/domain/sessionRevisit.js — diff as-built entre duas visitas (sessões)
 * da mesma sala. Foco na lógica de classificação (same/changed/new/removed),
 * que concentra as regras de negócio deste módulo.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  diffSessionMeasures,
  summarizeRevisitDiff,
  formatRevisitRow,
} from '../js/domain/sessionRevisit.js';
import { createSession, recordTripleMeasure, markMeasureAbsent } from '../js/domain/session.js';
import { getMeasureSteps } from '../js/domain/guide.js';

/** Sessão base — mesmo perfil/escopo em ambas as visitas (mesma sala). */
function baseSession() {
  return createSession({ profileId: 'generic' });
}

const STEPS = getMeasureSteps(baseSession().surveyScope);

/** @param {string} id */
function stepTitle(id) {
  const step = STEPS.find((s) => s.id === id);
  assert.ok(step, `step ${id} deve existir no escopo de teste`);
  return step.title;
}

describe('diffSessionMeasures — classificação linha a linha', () => {
  it('mesmo valor dentro da tolerância → "same"', () => {
    let oldS = baseSession();
    let newS = baseSession();
    oldS = recordTripleMeasure(oldS, 'wall_1_length', 800, 800, 800).session;
    newS = recordTripleMeasure(newS, 'wall_1_length', 802, 802, 802).session;

    const rows = diffSessionMeasures(oldS, newS, STEPS, 5);
    const row = rows.find((r) => r.id === 'wall_1_length');
    assert.ok(row);
    assert.equal(row.kind, 'same');
    assert.equal(row.oldMm, 800);
    assert.equal(row.newMm, 802);
    assert.equal(row.deltaMm, 2);
    assert.equal(row.title, stepTitle('wall_1_length'));
  });

  it('valor mudou além da tolerância → "changed", deltaMm = new - old (positivo)', () => {
    let oldS = baseSession();
    let newS = baseSession();
    oldS = recordTripleMeasure(oldS, 'wall_1_length', 800, 800, 800).session;
    newS = recordTripleMeasure(newS, 'wall_1_length', 850, 850, 850).session;

    const rows = diffSessionMeasures(oldS, newS, STEPS, 5);
    const row = rows.find((r) => r.id === 'wall_1_length');
    assert.equal(row.kind, 'changed');
    assert.equal(row.oldMm, 800);
    assert.equal(row.newMm, 850);
    assert.equal(row.deltaMm, 50);
  });

  it('mudança negativa além da tolerância → deltaMm negativo, ainda "changed"', () => {
    let oldS = baseSession();
    let newS = baseSession();
    oldS = recordTripleMeasure(oldS, 'wall_1_length', 850, 850, 850).session;
    newS = recordTripleMeasure(newS, 'wall_1_length', 800, 800, 800).session;

    const rows = diffSessionMeasures(oldS, newS, STEPS, 5);
    const row = rows.find((r) => r.id === 'wall_1_length');
    assert.equal(row.kind, 'changed');
    assert.equal(row.deltaMm, -50);
  });

  it('presente na visita antiga, N/A na nova → "removed", newMm null, sem deltaMm', () => {
    let oldS = baseSession();
    let newS = baseSession();
    oldS = recordTripleMeasure(oldS, 'door_1_width', 800, 800, 800).session;
    newS = recordTripleMeasure(newS, 'door_1_width', 800, 800, 800).session;
    newS = markMeasureAbsent(newS, 'door_1_width');

    const rows = diffSessionMeasures(oldS, newS, STEPS, 5);
    const row = rows.find((r) => r.id === 'door_1_width');
    assert.equal(row.kind, 'removed');
    assert.equal(row.oldMm, 800);
    assert.equal(row.newMm, null);
    assert.equal(row.deltaMm, null);
  });

  it('presente na visita antiga, totalmente ausente (nunca medido) na nova → também "removed"', () => {
    let oldS = baseSession();
    const newS = baseSession(); // window_1_width nunca tocado na sessão nova
    oldS = recordTripleMeasure(oldS, 'window_1_width', 900, 900, 900).session;

    const rows = diffSessionMeasures(oldS, newS, STEPS, 5);
    const row = rows.find((r) => r.id === 'window_1_width');
    assert.equal(row.kind, 'removed');
    assert.equal(row.oldMm, 900);
    assert.equal(row.newMm, null);
  });

  it('N/A (ou ausente) na visita antiga, valor real na nova → "new", oldMm null', () => {
    let oldS = baseSession();
    let newS = baseSession();
    oldS = markMeasureAbsent(oldS, 'custom_1');
    newS = recordTripleMeasure(newS, 'custom_1', 500, 500, 500).session;

    const rows = diffSessionMeasures(oldS, newS, STEPS, 5);
    const row = rows.find((r) => r.id === 'custom_1');
    assert.equal(row.kind, 'new');
    assert.equal(row.oldMm, null);
    assert.equal(row.newMm, 500);
    assert.equal(row.deltaMm, null);
  });

  it('N/A em AMBAS as visitas → linha totalmente omitida do resultado (nem "same" aparece)', () => {
    let oldS = baseSession();
    let newS = baseSession();
    oldS = markMeasureAbsent(oldS, 'custom_2');
    newS = markMeasureAbsent(newS, 'custom_2');

    const rows = diffSessionMeasures(oldS, newS, STEPS, 5);
    assert.equal(
      rows.some((r) => r.id === 'custom_2'),
      false
    );
  });

  it('needsRecollect=true não torna a entrada "ausente" para fins de diff — asBuiltMm numérico ainda conta', () => {
    // Nota / discrepância vs. o enunciado da tarefa: via recordTripleMeasure
    // "real" não existe caminho onde um spread alto o bastante para marcar
    // needsRecollect:true preserve asBuiltMm numérico — consensus.js
    // (finalizeTriple) zera explicitamente asBuiltMm sempre que
    // suspectSpread é true, e recordTripleMeasure repassa esse asBuiltMm
    // nulo para a entry. needsRecollect:true e asBuiltMm populado são
    // mutuamente exclusivos nesse fluxo específico. Para exercitar a regra
    // documentada em sessionRevisit.js — isPresent(): "needsRecollect
    // sozinho NÃO torna a entrada ausente" — construímos a entrada
    // diretamente (equivalente a um estado legado/hidratado onde o flag
    // ficou setado sem apagar o valor), em vez de via uma tripla de spread
    // alto.
    let oldS = baseSession();
    let newS = baseSession();
    oldS = recordTripleMeasure(oldS, 'custom_3', 700, 700, 700).session;
    newS = recordTripleMeasure(newS, 'custom_3', 700, 701, 699).session; // spread baixo → ok, asBuiltMm numérico
    newS = {
      ...newS,
      measures: {
        ...newS.measures,
        custom_3: { ...newS.measures.custom_3, needsRecollect: true },
      },
    };
    assert.equal(newS.measures.custom_3.needsRecollect, true);
    assert.equal(Number.isFinite(newS.measures.custom_3.asBuiltMm), true);

    const rows = diffSessionMeasures(oldS, newS, STEPS, 5);
    const row = rows.find((r) => r.id === 'custom_3');
    assert.ok(row, 'linha não deve ser omitida por causa de needsRecollect');
    assert.notEqual(row.kind, 'removed');
    assert.notEqual(row.kind, 'new');
    assert.equal(row.kind, 'same'); // 700 vs 700 (média de 700/701/699), dentro da tolerância
  });

  it('boundary: delta exatamente igual a toleranceMm → "same" (regra é <=, não <)', () => {
    let oldS = baseSession();
    let newS = baseSession();
    oldS = recordTripleMeasure(oldS, 'custom_4', 800, 800, 800).session;
    newS = recordTripleMeasure(newS, 'custom_4', 805, 805, 805).session;

    const rows = diffSessionMeasures(oldS, newS, STEPS, 5);
    const row = rows.find((r) => r.id === 'custom_4');
    assert.equal(row.deltaMm, 5);
    // Implementação real (sessionRevisit.js): kind = Math.abs(deltaMm) > tol ? 'changed' : 'same'
    // 5 > 5 é false → 'same'. Confirma a regra "<=" descrita no enunciado; sem discrepância aqui.
    assert.equal(row.kind, 'same');
  });

  it('boundary: delta um único mm acima da tolerância → "changed"', () => {
    let oldS = baseSession();
    let newS = baseSession();
    oldS = recordTripleMeasure(oldS, 'custom_5', 800, 800, 800).session;
    newS = recordTripleMeasure(newS, 'custom_5', 806, 806, 806).session;

    const rows = diffSessionMeasures(oldS, newS, STEPS, 5);
    const row = rows.find((r) => r.id === 'custom_5');
    assert.equal(row.deltaMm, 6);
    assert.equal(row.kind, 'changed');
  });
});

describe('diffSessionMeasures — casos vazios', () => {
  it('nenhuma medida preenchida em nenhuma sessão → array vazio, sem lançar', () => {
    const oldS = baseSession();
    const newS = baseSession();
    assert.doesNotThrow(() => diffSessionMeasures(oldS, newS, STEPS, 5));
    assert.deepEqual(diffSessionMeasures(oldS, newS, STEPS, 5), []);
  });

  it('measureSteps vazio → array vazio mesmo com sessões preenchidas', () => {
    let oldS = baseSession();
    let newS = baseSession();
    oldS = recordTripleMeasure(oldS, 'wall_1_length', 800, 800, 800).session;
    newS = recordTripleMeasure(newS, 'wall_1_length', 802, 802, 802).session;
    assert.deepEqual(diffSessionMeasures(oldS, newS, [], 5), []);
  });
});

describe('summarizeRevisitDiff', () => {
  it('conta corretamente por tipo em um array fixo e conhecido', () => {
    /** @type {import('../js/domain/sessionRevisit.js').RevisitDiffRow[]} */
    const rows = [
      { id: 'a', title: 'A', oldMm: 800, newMm: 802, deltaMm: 2, kind: 'same' },
      { id: 'b', title: 'B', oldMm: 800, newMm: 803, deltaMm: 3, kind: 'same' },
      { id: 'c', title: 'C', oldMm: 800, newMm: 850, deltaMm: 50, kind: 'changed' },
      { id: 'd', title: 'D', oldMm: null, newMm: 500, deltaMm: null, kind: 'new' },
      { id: 'e', title: 'E', oldMm: 900, newMm: null, deltaMm: null, kind: 'removed' },
      { id: 'f', title: 'F', oldMm: 900, newMm: null, deltaMm: null, kind: 'removed' },
    ];
    const summary = summarizeRevisitDiff(rows);
    assert.deepEqual(summary, {
      total: 6,
      sameCount: 2,
      changedCount: 1,
      newCount: 1,
      removedCount: 2,
    });
  });

  it('array vazio → todas as contagens zero, sem lançar', () => {
    assert.doesNotThrow(() => summarizeRevisitDiff([]));
    assert.deepEqual(summarizeRevisitDiff([]), {
      total: 0,
      sameCount: 0,
      changedCount: 0,
      newCount: 0,
      removedCount: 0,
    });
  });

  it('combinado com diffSessionMeasures real (mix same/changed/new/removed)', () => {
    let oldS = baseSession();
    let newS = baseSession();
    // same
    oldS = recordTripleMeasure(oldS, 'wall_1_length', 800, 800, 800).session;
    newS = recordTripleMeasure(newS, 'wall_1_length', 801, 801, 801).session;
    // changed
    oldS = recordTripleMeasure(oldS, 'wall_2_length', 800, 800, 800).session;
    newS = recordTripleMeasure(newS, 'wall_2_length', 850, 850, 850).session;
    // new
    newS = recordTripleMeasure(newS, 'door_1_width', 700, 700, 700).session;
    // removed
    oldS = recordTripleMeasure(oldS, 'window_1_width', 600, 600, 600).session;
    newS = markMeasureAbsent(newS, 'window_1_width');

    const rows = diffSessionMeasures(oldS, newS, STEPS, 5);
    const summary = summarizeRevisitDiff(rows);
    assert.equal(summary.total, 4);
    assert.equal(summary.sameCount, 1);
    assert.equal(summary.changedCount, 1);
    assert.equal(summary.newCount, 1);
    assert.equal(summary.removedCount, 1);
  });
});

describe('formatRevisitRow — smoke tests', () => {
  const fmt = (mm) => `${mm}mm`;

  it('linha "changed": mostra Δ com sinal', () => {
    const row = {
      id: 'x',
      title: 'Parede P1',
      oldMm: 800,
      newMm: 850,
      deltaMm: 50,
      kind: 'changed',
    };
    const line = formatRevisitRow(row, fmt);
    assert.equal(line, 'Parede P1: 800mm → 850mm (Δ +50mm)');
  });

  it('linha "removed": usa travessão para o lado ausente, sem Δ', () => {
    const row = {
      id: 'y',
      title: 'Porta 1',
      oldMm: 800,
      newMm: null,
      deltaMm: null,
      kind: 'removed',
    };
    const line = formatRevisitRow(row, fmt);
    assert.equal(line, 'Porta 1: 800mm → —');
  });
});
