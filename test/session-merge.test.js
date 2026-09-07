/**
 * Multi-aba: merge de medidas (D-S2) — não é CRDT completo.
 */
import { describe, it } from 'node:test';
import { readAppWiringSource } from './helpers/appWiringSource.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  mergeSessionBodies,
  pickMeasureEntry,
  measureCompleteness,
} from '../js/domain/sessionMerge.js';
import {
  createSession,
  setBasicDescription,
  setWidePhoto,
  setCurrentStepId,
  recordTripleMeasure,
  markMeasureAbsent,
  setSurveyModule,
} from '../js/domain/session.js';
import {
  saveSessionToLibrary,
  loadSessionById,
  reconcileLibraryFromStorage,
  sessionStorageKey,
} from '../js/domain/sessionLibrary.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FAKE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function mockStorage() {
  /** @type {Map<string, string>} */
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => {
      m.set(String(k), String(v));
    },
    removeItem: (k) => {
      m.delete(String(k));
    },
    clear: () => m.clear(),
    get length() {
      return m.size;
    },
    key: (i) => [...m.keys()][i] ?? null,
  };
}

function baseSess(label) {
  let s = createSession();
  s = setBasicDescription(s, label);
  s = setWidePhoto(s, FAKE, 'w.png');
  return s;
}

describe('measureCompleteness / pickMeasureEntry', () => {
  it('complete e N/A empatam (mesma completude) > recollect > empty', () => {
    // N/A e leitura completa são ambas decisões finais do usuário — nenhuma
    // vence a outra por tipo; o desempate é por updatedAt (achado médio #2
    // da auditoria 2026-07-25, ver testes de mergeSessionBodies abaixo).
    assert.equal(measureCompleteness({ asBuiltMm: 100, needsRecollect: false }), 2);
    assert.equal(measureCompleteness({ notApplicable: true, status: 'absent' }), 2);
    assert.equal(measureCompleteness({ needsRecollect: true }), 1);
    assert.equal(measureCompleteness({ status: 'pending' }), 0);
  });

  it('empate usa updatedAt mais recente', () => {
    const older = {
      id: 'wall_1_length',
      asBuiltMm: 1000,
      needsRecollect: false,
      updatedAt: '2020-01-01T00:00:00.000Z',
    };
    const newer = {
      id: 'wall_1_length',
      asBuiltMm: 2000,
      needsRecollect: false,
      updatedAt: '2024-06-01T00:00:00.000Z',
    };
    const p = pickMeasureEntry(older, newer, 'base');
    assert.equal(p.entry.asBuiltMm, 2000);
    assert.equal(p.source, 'other');
    assert.equal(p.conflict, true);
  });

  it('recoleta MAIS RECENTE vence número antigo (remedir com spread alto não pode ser descartado em silêncio)', () => {
    const antigaOk = {
      id: 'wall_1_length',
      asBuiltMm: 3202,
      needsRecollect: false,
      status: 'ok',
      updatedAt: '2026-08-05T10:00:00.000Z',
    };
    const novaRecoleta = {
      id: 'wall_1_length',
      asBuiltMm: null,
      needsRecollect: true,
      status: 'recollect',
      reading1: 2400,
      reading2: 2435,
      reading3: 2410,
      updatedAt: '2026-08-05T10:05:00.000Z',
    };
    const p = pickMeasureEntry(antigaOk, novaRecoleta, 'other');
    assert.equal(p.source, 'other');
    assert.equal(p.entry.status, 'recollect');
  });

  it('mas uma entrada NUNCA TOCADA (pending), ainda que mais recente, não apaga medida real', () => {
    const medidaReal = {
      id: 'wall_1_length',
      asBuiltMm: 3202,
      needsRecollect: false,
      status: 'ok',
      updatedAt: '2026-08-05T10:00:00.000Z',
    };
    const vaziaRecente = {
      id: 'wall_1_length',
      status: 'pending',
      updatedAt: '2026-08-05T11:00:00.000Z',
    };
    const p = pickMeasureEntry(medidaReal, vaziaRecente, 'other');
    assert.equal(p.source, 'base');
    assert.equal(p.entry.asBuiltMm, 3202);
  });

  it('N/A mais recente continua vencendo número antigo (regressão do achado #2 de 2026-07-25)', () => {
    const numeroAntigo = {
      id: 'wall_1_length',
      asBuiltMm: 3202,
      needsRecollect: false,
      status: 'ok',
      updatedAt: '2026-08-05T10:00:00.000Z',
    };
    const naNovo = {
      id: 'wall_1_length',
      notApplicable: true,
      status: 'absent',
      updatedAt: '2026-08-05T10:30:00.000Z',
    };
    const p = pickMeasureEntry(numeroAntigo, naNovo, 'other');
    assert.equal(p.source, 'other');
    assert.equal(p.entry.status, 'absent');
  });

  it('entradas IDÊNTICAS nos dois lados não contam conflito (eco de escrita própria — R3 novatos)', () => {
    const entry = {
      id: 'wall_1_length',
      asBuiltMm: 1000,
      needsRecollect: false,
      updatedAt: '2024-06-01T00:00:00.000Z',
    };
    const p = pickMeasureEntry({ ...entry }, { ...entry }, 'other');
    assert.equal(p.entry.asBuiltMm, 1000);
    assert.equal(p.conflict, false);
  });
});

describe('mergeSessionBodies — medidas multi-aba', () => {
  it('ids distintos: união preserva ambos', () => {
    let a = baseSess('Tab A');
    a = recordTripleMeasure(a, 'wall_1_length', 3000, 3000, 3000).session;
    let b = { ...baseSess('Tab B'), id: a.id };
    b = recordTripleMeasure(b, 'door_1_width', 800, 800, 800).session;

    const m = mergeSessionBodies(a, b, { preferOnTie: 'other' });
    assert.equal(m.session.id, a.id);
    assert.equal(m.session.measures.wall_1_length.asBuiltMm, 3000);
    assert.equal(m.session.measures.door_1_width.asBuiltMm, 800);
    assert.equal(m.hadMeasureMerge, true);
    assert.ok(m.mergedMeasureIds.includes('wall_1_length'));
    assert.ok(m.mergedMeasureIds.includes('door_1_width'));
  });

  it('pull sem bytes de foto preserva JPEG local', () => {
    const local = baseSess('Local');
    let remote = {
      ...baseSess('Remoto'),
      id: local.id,
      widePhotos: [],
      clarifiedPhotos: [],
      widePhotoDataUrl: null,
    };
    remote = recordTripleMeasure(remote, 'wall_1_length', 1111, 1111, 1111).session;
    const m = mergeSessionBodies(local, remote, { preferOnTie: 'other' });
    assert.equal(m.session.measures.wall_1_length.asBuiltMm, 1111);
    assert.equal(m.session.widePhotos.length, 1);
    assert.match(m.session.widePhotos[0].dataUrl, /^data:image/);
  });

  it('mesmo id: complete vence partial/pending', () => {
    let a = baseSess('A');
    a = {
      ...a,
      measures: {
        wall_1_length: {
          id: 'wall_1_length',
          reading1: 1000,
          reading2: null,
          reading3: null,
          asBuiltMm: null,
          needsRecollect: false,
          notApplicable: false,
          status: 'pending',
          notes: 'parcial',
          updatedAt: '2024-01-01T00:00:00.000Z',
          attachments: [],
          face: null,
          customLabel: null,
        },
      },
    };
    let b = { ...baseSess('B'), id: a.id };
    b = recordTripleMeasure(b, 'wall_1_length', 3100, 3100, 3100).session;

    const m = mergeSessionBodies(a, b);
    assert.equal(m.session.measures.wall_1_length.asBuiltMm, 3100);
    assert.ok(m.conflictIds.includes('wall_1_length'));
  });

  it('mesmo id ambos complete: updatedAt mais recente vence', () => {
    const id = 'wall_1_length';
    const base = {
      ...baseSess('base'),
      measures: {
        [id]: {
          id,
          asBuiltMm: 1000,
          needsRecollect: false,
          notApplicable: false,
          status: 'ok',
          updatedAt: '2023-01-01T00:00:00.000Z',
          attachments: [],
          notes: '',
          face: 'int',
        },
      },
    };
    const other = {
      ...baseSess('other'),
      id: base.id,
      measures: {
        [id]: {
          id,
          asBuiltMm: 9999,
          needsRecollect: false,
          notApplicable: false,
          status: 'ok',
          updatedAt: '2025-01-01T00:00:00.000Z',
          attachments: [],
          notes: '',
          face: 'int',
        },
      },
    };
    const m = mergeSessionBodies(base, other, { preferOnTie: 'base' });
    assert.equal(m.session.measures[id].asBuiltMm, 9999);
  });

  it('N/A vence pending vazio (sem entrada no lado base)', () => {
    const id = 'door_1_width';
    const empty = {
      ...baseSess('e'),
      measures: {},
    };
    let withNa = { ...baseSess('n'), id: empty.id };
    withNa = markMeasureAbsent(withNa, id, 'sem porta');
    const m = mergeSessionBodies(empty, withNa);
    assert.equal(m.session.measures[id].notApplicable, true);
  });

  it('N/A e complete têm a mesma completude: quem for mais recente vence, nas duas direções (achado médio #2 auditoria 2026-07-25)', () => {
    const id = 'door_1_width';
    const naOlder = {
      id,
      notApplicable: true,
      status: 'absent',
      asBuiltMm: null,
      updatedAt: '2023-01-01T00:00:00.000Z',
      attachments: [],
      notes: '',
      face: null,
    };
    const numNewer = {
      id,
      asBuiltMm: 900,
      needsRecollect: false,
      notApplicable: false,
      status: 'ok',
      updatedAt: '2024-01-01T00:00:00.000Z',
      attachments: [],
      notes: '',
      face: null,
    };
    // Número mais recente vence N/A mais antigo (comportamento já existia).
    let base = { ...baseSess('o1'), measures: { [id]: naOlder } };
    let other = { ...baseSess('o2'), id: base.id, measures: { [id]: numNewer } };
    let m = mergeSessionBodies(base, other, { preferOnTie: 'base' });
    assert.equal(m.session.measures[id].asBuiltMm, 900);
    assert.equal(m.session.measures[id].notApplicable, false);

    // N/A mais recente (correção intencional do usuário) agora vence um
    // número antigo — antes do fix, o número sempre ganhava por "completude"
    // maior, mesmo sendo o lado desatualizado.
    const naNewer = { ...naOlder, updatedAt: '2025-01-01T00:00:00.000Z' };
    const numOlder = { ...numNewer, updatedAt: '2022-01-01T00:00:00.000Z' };
    base = { ...baseSess('o3'), measures: { [id]: numOlder } };
    other = { ...baseSess('o4'), id: base.id, measures: { [id]: naNewer } };
    m = mergeSessionBodies(base, other, { preferOnTie: 'base' });
    assert.equal(m.session.measures[id].notApplicable, true);
    assert.equal(m.session.measures[id].asBuiltMm, null);
  });

  it('preferStep other: currentStepId do writer (simula save)', () => {
    const base = setCurrentStepId(baseSess('storage'), 'wall_1_length');
    const other = setCurrentStepId({ ...baseSess('writer'), id: base.id }, 'wall_2_length');
    const m = mergeSessionBodies(base, other, {
      preferOnTie: 'other',
      preferStep: 'other',
    });
    assert.equal(m.session.currentStepId, 'wall_2_length');
  });

  it('preferStep base: currentStepId da aba local (simula reconcile)', () => {
    const base = setCurrentStepId(baseSess('local'), 'wall_2_length');
    const other = setCurrentStepId({ ...baseSess('remote'), id: base.id }, 'door_1_width');
    const m = mergeSessionBodies(base, other, {
      preferOnTie: 'other',
      preferStep: 'base',
    });
    assert.equal(m.session.currentStepId, 'wall_2_length');
  });

  it('preferStage other: writer pode voltar a intake (Voltar ao início)', () => {
    // Repro: storage no guia + clique “Voltar ao início” → save merge não pode reverter a guided_measure
    const base = { ...baseSess('storage'), stage: 'guided_measure' };
    const other = { ...baseSess('writer'), id: base.id, stage: 'intake' };
    const m = mergeSessionBodies(base, other, {
      preferOnTie: 'other',
      preferStep: 'other',
    });
    assert.equal(m.session.stage, 'intake', 'writer stage wins even when “less advanced”');
  });

  it('preferStage base: reconcile não puxa aba local para o stage do storage', () => {
    const base = { ...baseSess('local'), stage: 'intake' };
    const other = {
      ...baseSess('remote'),
      id: base.id,
      stage: 'guided_measure',
    };
    const m = mergeSessionBodies(base, other, {
      preferOnTie: 'other',
      preferStep: 'base',
    });
    assert.equal(m.session.stage, 'intake');
  });

  it('preferFields preserva draft local e permite exclusão intencional no save', () => {
    const local = {
      ...baseSess('RASCUNHO LOCAL'),
      surveyorName: 'Responsável local',
    };
    const remote = {
      ...baseSess('Texto remoto muito maior que não deve vencer o draft'),
      id: local.id,
      surveyorName: 'Responsável remoto',
    };
    const reconciled = mergeSessionBodies(local, remote, {
      preferOnTie: 'other',
      preferFields: 'base',
    });
    assert.equal(reconciled.session.basicDescription, 'RASCUNHO LOCAL');
    assert.equal(reconciled.session.surveyorName, 'Responsável local');

    const writerEmpty = { ...remote, basicDescription: '', surveyorName: '' };
    const saved = mergeSessionBodies(local, writerEmpty, {
      preferOnTie: 'other',
      preferFields: 'other',
    });
    assert.equal(saved.session.basicDescription, '');
    assert.equal(saved.session.surveyorName, '');
  });
});

describe('save + reconcile usam merge (storage mock)', () => {
  it('saveSessionToLibrary mescla com corpo pré-existente no storage', () => {
    const store = mockStorage();
    let a = baseSess('Aba A');
    a = recordTripleMeasure(a, 'wall_1_length', 3000, 3000, 3000).session;
    const r1 = saveSessionToLibrary(a, store);
    assert.equal(r1.ok, true);

    let b = {
      ...baseSess('Aba A concurrent'),
      id: a.id,
      measures: {},
    };
    b = recordTripleMeasure(b, 'door_1_width', 800, 800, 800).session;
    const r2 = saveSessionToLibrary(b, store);
    assert.equal(r2.ok, true);

    const loaded = loadSessionById(a.id, store);
    assert.equal(loaded.measures.wall_1_length.asBuiltMm, 3000, 'wall sobrevive save merge');
    assert.equal(loaded.measures.door_1_width.asBuiltMm, 800, 'door do writer entra');
  });

  it('save merge preserva currentStepId do writer (não congela no storage antigo)', () => {
    // Repro skeptic: save step A, advance to B, save → must remain B
    const store = mockStorage();
    let s = baseSess('Nav tab');
    s = setCurrentStepId(s, 'wall_1_length');
    s = { ...s, stage: 'guided_measure' };
    s = recordTripleMeasure(s, 'wall_1_length', 3000, 3000, 3000).session;
    const r1 = saveSessionToLibrary(s, store);
    assert.equal(r1.ok, true);
    assert.equal(r1.session.currentStepId, 'wall_1_length');

    s = setCurrentStepId(r1.session, 'wall_2_length');
    s = { ...s, stage: 'guided_measure' };
    const r2 = saveSessionToLibrary(s, store);
    assert.equal(r2.ok, true);
    assert.equal(
      r2.session.currentStepId,
      'wall_2_length',
      'writer progression of currentStepId must win on save merge'
    );
    const loaded = loadSessionById(s.id, store);
    assert.equal(loaded.currentStepId, 'wall_2_length');
  });

  it('save merge: Voltar ao início (guided → intake) persiste intake', () => {
    const store = mockStorage();
    let s = baseSess('Mid survey');
    s = { ...s, stage: 'guided_measure' };
    s = setCurrentStepId(s, 'wall_1_length');
    s = recordTripleMeasure(s, 'wall_1_length', 3000, 3000, 3000).session;
    const r1 = saveSessionToLibrary(s, store);
    assert.equal(r1.ok, true);
    assert.equal(r1.session.stage, 'guided_measure');

    // Simula btn-back-intake: stage intake + persist
    s = { ...r1.session, stage: 'intake' };
    const r2 = saveSessionToLibrary(s, store);
    assert.equal(r2.ok, true);
    assert.equal(
      r2.session.stage,
      'intake',
      'save merge must not force max-stage back to guided_measure'
    );
    assert.equal(r2.session.measures.wall_1_length.asBuiltMm, 3000, 'medidas intactas');
    const loaded = loadSessionById(s.id, store);
    assert.equal(loaded.stage, 'intake');
  });

  it('save merge: setSurveyModule(false) persiste false (não OR reativa módulo)', () => {
    // Repro skeptic: storage com door on; writer desliga door; save não pode reativar
    const store = mockStorage();
    let s = baseSess('Scope toggle');
    s = setSurveyModule(s, 'door', true);
    s = setSurveyModule(s, 'window', true);
    const r1 = saveSessionToLibrary(s, store);
    assert.equal(r1.ok, true);
    assert.equal(r1.session.surveyScope.modules.door, true);
    assert.equal(r1.session.surveyScope.modules.window, true);

    s = setSurveyModule(r1.session, 'door', false);
    s = setSurveyModule(s, 'window', false);
    assert.equal(s.surveyScope.modules.door, false);
    assert.equal(s.surveyScope.modules.window, false);

    const r2 = saveSessionToLibrary(s, store);
    assert.equal(r2.ok, true);
    assert.equal(
      r2.session.surveyScope.modules.door,
      false,
      'writer off door must survive save merge (no modules OR)'
    );
    assert.equal(r2.session.surveyScope.modules.window, false);
    assert.equal(r2.session.surveyScope.modules.core, true, 'core always on');

    const loaded = loadSessionById(s.id, store);
    assert.equal(loaded.surveyScope.modules.door, false);
    assert.equal(loaded.surveyScope.modules.window, false);
    assert.equal(loaded.surveyScope.modules.core, true);
  });

  it('mergeSessionBodies preferOnTie other: modules do writer vencem (false não vira true)', () => {
    let base = baseSess('storage door on');
    base = setSurveyModule(base, 'door', true);
    base = setSurveyModule(base, 'window', true);
    let other = { ...baseSess('writer door off'), id: base.id };
    other = setSurveyModule(other, 'door', false);
    other = setSurveyModule(other, 'window', false);
    const m = mergeSessionBodies(base, other, { preferOnTie: 'other' });
    assert.equal(m.session.surveyScope.modules.door, false);
    assert.equal(m.session.surveyScope.modules.window, false);
    assert.equal(m.session.surveyScope.modules.core, true);
  });

  it('reconcileLibraryFromStorage com localSession une medidas e mantém step local', () => {
    const store = mockStorage();
    let local = baseSess('Local tab');
    local = recordTripleMeasure(local, 'wall_1_length', 3000, 3000, 3000).session;
    local = setCurrentStepId(local, 'wall_2_length');
    saveSessionToLibrary(local, store);

    // remote body on storage with door only + different step
    let remote = {
      ...baseSess('Remote'),
      id: local.id,
      measures: {},
      currentStepId: 'door_1_width',
      stage: 'guided_measure',
    };
    remote = recordTripleMeasure(remote, 'door_1_width', 810, 810, 810).session;
    remote = setCurrentStepId(remote, 'door_1_width');
    store.setItem(sessionStorageKey(local.id), JSON.stringify(remote));

    // local memory still has wall + step wall_2
    const localMem = {
      ...local,
      currentStepId: 'wall_2_length',
      stage: 'guided_measure',
      measures: {
        wall_1_length: {
          id: 'wall_1_length',
          asBuiltMm: 3000,
          needsRecollect: false,
          notApplicable: false,
          status: 'ok',
          updatedAt: '2024-01-01T00:00:00.000Z',
          attachments: [],
          notes: '',
          face: 'int',
          reading1: 3000,
          reading2: 3000,
          reading3: 3000,
          customLabel: null,
        },
      },
    };

    const rec = reconcileLibraryFromStorage(
      { local: store, session: mockStorage() },
      { currentSessionId: localMem.id, localSession: localMem }
    );
    assert.ok(rec.merge);
    assert.equal(rec.session.measures.wall_1_length.asBuiltMm, 3000);
    assert.equal(rec.session.measures.door_1_width.asBuiltMm, 810);
    assert.equal(rec.merge.hadMeasureMerge, true);
    assert.equal(
      rec.session.currentStepId,
      'wall_2_length',
      'local tab step preserved on reconcile'
    );
  });
});

describe('UI wiring multi-tab merge', () => {
  it('app passa localSession e menciona merge no banner', () => {
    const app = readAppWiringSource(root);
    assert.match(app, /localSession:\s*(session|state\.session)/);
    assert.match(app, /hadMeasureMerge|mesclad/i);
    assert.match(app, /rec\.merge/);
  });

  it('sessionMerge.js exporta mergeSessionBodies', () => {
    const mod = readFileSync(join(root, 'js/domain/sessionMerge.js'), 'utf8');
    assert.match(mod, /export function mergeSessionBodies/);
    assert.match(mod, /preferStep|preferOnTie|updatedAt/i);
  });
});
