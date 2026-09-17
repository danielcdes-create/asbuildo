import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
  hydrateSession,
  recordTripleMeasure,
  emptyMeasureEntry,
  markMeasureUnmeasured,
  markMeasureAbsent,
  markMeasureLater,
  clearMeasureAbsent,
  addStepAttachment,
  setDesignMeasure,
  isMeasureResolved,
  classifyMeasureForChecklist,
  buildMissingChecklist,
  classifyPointMapState,
  listReviewPendencies,
} from '../js/domain/session.js';
import { pickMeasureEntry } from '../js/domain/sessionMerge.js';
import { migrateMeasureIds } from '../js/domain/measureIds.js';
const ID = 'wall_1_length';
const PHOTO =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const steps = [{ id: ID, kind: 'measure', title: 'Parede', required: true }];
function withPhoto(session = createSession(), id = ID) {
  const added = addStepAttachment(session, id, { dataUrl: PHOTO, fileName: 'restricao.png' });
  assert.equal(added.ok, true);
  return added.session;
}

describe('NÃO MEDIDO — restrição documentada, distinta de ausência', () => {
  it('exige motivo e foto ou referência; falha sem modificar a sessão', () => {
    const session = createSession();
    for (const [reason, evidence] of [
      ['', 'Foto 2'],
      ['  ', 'Foto 2'],
      ['Tubo encoberto', ''],
    ]) {
      const result = markMeasureUnmeasured(session, ID, reason, evidence);
      assert.equal(result.ok, false);
      assert.equal(result.session, session);
      assert.ok(result.reason);
    }
    const result = markMeasureUnmeasured(session, ID, ' Tubo encoberto ', ' Foto 2, marca A ');
    assert.equal(result.ok, true);
    assert.equal(result.session.measures[ID].unmeasuredReason, 'Tubo encoberto');
    assert.equal(result.session.measures[ID].evidenceRef, 'Foto 2, marca A');
  });

  it('aceita somente fotos válidas e conserva evidência e cota de projeto sem publicar medidas', () => {
    let session = recordTripleMeasure(createSession(), ID, 100, 100, 100, 'Nota de campo').session;
    session = setDesignMeasure(withPhoto(session), ID, 120);
    const before = session.measures[ID];
    const result = markMeasureUnmeasured(session, ID, 'Revestimento impede acesso');
    assert.equal(result.ok, true);
    const entry = result.session.measures[ID];
    assert.equal(entry.status, 'unmeasured');
    assert.equal(entry.notApplicable, false);
    assert.equal(entry.measureLater, false);
    assert.equal(entry.designMm, 120);
    assert.equal(entry.notes, 'Nota de campo');
    assert.deepEqual(entry.attachments, before.attachments);
    for (const key of [
      'reading1',
      'reading2',
      'reading3',
      'asBuiltMm',
      'finalMm',
      'safeMm',
      'minMm',
      'maxMm',
      'meanMm',
      'medianMm',
      'spreadMm',
    ])
      assert.equal(entry[key], null, key);
    const unsafe = {
      ...session,
      measures: {
        [ID]: { ...before, attachments: [{ id: 'bad', dataUrl: 'javascript:alert(1)' }] },
      },
    };
    assert.equal(markMeasureUnmeasured(unsafe, ID, 'Sem acesso').ok, false);
  });

  it('mantém pendência mesmo documentada; Não existe é resolvido e Medir depois é diferente', () => {
    const session = markMeasureUnmeasured(createSession(), ID, 'Sem acesso', 'Croqui A').session;
    const entry = session.measures[ID];
    assert.equal(isMeasureResolved(entry), false);
    assert.equal(classifyMeasureForChecklist(entry), 'partial');
    assert.equal(classifyPointMapState(entry), 'unmeasured');
    assert.equal(buildMissingChecklist(session, steps).complete, false);
    assert.equal(listReviewPendencies(session, steps)[0].kind, 'unmeasured');
    const absent = markMeasureAbsent(session, ID, 'Não existe').measures[ID];
    assert.equal(isMeasureResolved(absent), true);
    assert.equal(absent.unmeasuredReason, undefined);
    const later = markMeasureLater(session, ID).measures[ID];
    assert.equal(later.status, 'later');
    assert.equal(later.unmeasuredReason, undefined);
  });

  it('hidratação conserva motivo/evidência e remove valores incompatíveis do estado NÃO MEDIDO', () => {
    const session = markMeasureUnmeasured(withPhoto(), ID, 'Sem acesso', 'Foto 1').session;
    const entry = session.measures[ID];
    const malformed = {
      ...entry,
      notApplicable: true,
      measureLater: true,
      asBuiltMm: 400,
      safeMm: 400,
      reading1: 400,
      needsRecollect: true,
    };
    const restored = hydrateSession({ ...session, measures: { [ID]: malformed } }).measures[ID];
    assert.equal(restored.status, 'unmeasured');
    assert.equal(restored.unmeasuredReason, 'Sem acesso');
    assert.equal(restored.evidenceRef, 'Foto 1');
    assert.equal(restored.asBuiltMm, null);
    assert.equal(restored.reading1, null);
    assert.equal(restored.notApplicable, false);
    assert.equal(restored.measureLater, false);
    assert.equal(restored.needsRecollect, false);
    assert.equal(restored.attachments.length, 1);
    const empty = emptyMeasureEntry(ID, '', malformed);
    assert.equal(empty.asBuiltMm, null);
    assert.equal(isMeasureResolved(empty), false);
  });

  it('desfazer a restrição ou ausência preserva notas, projeto e fotos', () => {
    let session = recordTripleMeasure(withPhoto(), ID, 100, 100, 100, 'Evidência de campo').session;
    session = setDesignMeasure(session, ID, 120);
    for (const marked of [
      markMeasureAbsent(session, ID),
      markMeasureLater(session, ID),
      markMeasureUnmeasured(session, ID, 'Sem acesso').session,
    ]) {
      const cleared = clearMeasureAbsent(marked, ID).measures[ID];
      assert.equal(cleared.status, 'pending');
      assert.equal(cleared.asBuiltMm, null);
      assert.equal(cleared.designMm, 120);
      assert.equal(cleared.attachments.length, 1);
      assert.equal(cleared.notes, 'Evidência de campo');
      assert.equal(cleared.unmeasuredReason, null);
      assert.equal(cleared.evidenceRef, null);
    }
  });

  it('tentativa inválida preserva a restrição; medição válida a substitui sem perder a foto', () => {
    const session = markMeasureUnmeasured(withPhoto(), ID, 'Sem acesso').session;
    const invalid = recordTripleMeasure(session, ID, '', '', '').session;
    assert.equal(invalid.measures[ID].status, 'unmeasured');
    assert.equal(invalid.measures[ID].unmeasuredReason, 'Sem acesso');
    const measured = recordTripleMeasure(session, ID, 200, 200, 200).session.measures[ID];
    assert.equal(measured.status, 'ok');
    assert.equal(measured.asBuiltMm, 200);
    assert.equal(measured.unmeasuredReason, undefined);
    assert.equal(measured.evidenceRef, undefined);
    assert.equal(measured.attachments.length, 1);
  });

  it('merge e migração de aliases mantêm a restrição mais recente contra números antigos', () => {
    const measured = {
      ...recordTripleMeasure(createSession(), ID, 300, 300, 300).session.measures[ID],
      updatedAt: '2026-09-08T10:00:00Z',
    };
    const restriction = {
      ...markMeasureUnmeasured(createSession(), ID, 'Sem acesso', 'Foto A').session.measures[ID],
      updatedAt: '2026-09-09T10:00:00Z',
    };
    assert.equal(pickMeasureEntry(measured, restriction).entry.status, 'unmeasured');
    assert.equal(pickMeasureEntry(restriction, measured).entry.status, 'unmeasured');
    const aliases = migrateMeasureIds({
      baseboard_height: { ...restriction, id: 'baseboard_height' },
      baseboard_1_height: { ...measured, id: 'baseboard_1_height' },
    });
    assert.equal(aliases.baseboard_1_height.status, 'unmeasured');
  });
});

describe('Coordenadas locais da pia', () => {
  it('X aceita deslocamento à esquerda da pedra e persiste o sinal após hidratação', () => {
    const id = 'proo_sink_1_sink_bracket_1_x';
    const result = recordTripleMeasure(createSession(), id, -113, '-113 mm', -113);
    assert.equal(result.result.ok, true);
    assert.equal(result.session.measures[id].asBuiltMm, -113);
    assert.equal(hydrateSession(result.session).measures[id].asBuiltMm, -113);
    assert.equal(result.session.measures[id].safeMm, -113);
  });
  it('zero é válido nas posições; dimensões físicas continuam sem aceitar valores negativos', () => {
    for (const key of ['x', 'y', 'z', 'drain_x', 'drain_y', 'drain_z', 'wall_x']) {
      const id = `proo_sink_1_sink_basin_1_${key}`;
      assert.equal(recordTripleMeasure(createSession(), id, 0, 0, 0).result.ok, true, key);
    }
    for (const key of ['width', 'height', 'depth', 'y']) {
      const id = `proo_sink_1_sink_bracket_1_${key}`;
      assert.equal(recordTripleMeasure(createSession(), id, -10, -10, -10).result.ok, false, key);
    }
  });
  it('referência de evidência também é preservada em nota sem leitura numérica', () => {
    const entry = emptyMeasureEntry('proo_sink_1_sink_stone_1_photo_under', 'Vista inferior', {
      status: 'ok',
      evidenceRef: ' Foto 4, ponto A ',
    });
    assert.equal(entry.evidenceRef, 'Foto 4, ponto A');
    assert.equal(entry.asBuiltMm, null);
  });
});
