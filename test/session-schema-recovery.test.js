import { describe, it } from 'node:test';
import { readAppWiringSource } from './helpers/appWiringSource.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createSession,
  hydrateSession,
  migrateSessionSchema,
  SESSION_SCHEMA_VERSION,
  recordTripleMeasure,
  setBasicDescription,
  setGuideViewMode,
  setCurrentStepId,
} from '../js/domain/session.js';
import {
  addProWall,
  addProOpening,
  insertProWallAfter,
  undoLastProItem,
  setProWallTurn,
  toggleProWallDetail,
  closeProSequence,
  finishProSequenceOpen,
  reopenProSequence,
} from '../js/domain/proSequence.js';
import { buildSessionFile, parseSessionFile } from '../js/domain/sessionFile.js';
import {
  LIBRARY_KEY,
  LIBRARY_INDEX_BACKUP_KEY,
  reindexOrphanSessionBodies,
  saveSessionToLibrary,
  loadLibrary,
  sessionStorageKey,
  importSessionAsNew,
} from '../js/domain/sessionLibrary.js';
import {
  pushSessionSnapshot,
  listSnapshotSummaries,
  deleteSessionSnapshot,
  restoreSnapshotAsNewEnvironment,
  describeSnapshotReason,
  MAX_SNAPSHOTS,
} from '../js/domain/sessionHistory.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function mockStorage() {
  /** @type {Record<string, string>} */
  const map = {};
  return {
    getItem: (k) => (k in map ? map[k] : null),
    setItem: (k, v) => {
      map[k] = String(v);
    },
    removeItem: (k) => {
      delete map[k];
    },
    clear: () => {
      for (const k of Object.keys(map)) delete map[k];
    },
    key: (i) => Object.keys(map)[i] ?? null,
    get length() {
      return Object.keys(map).length;
    },
  };
}

describe('DATA-06 schema versionado', () => {
  it('migrateSessionSchema v0→atual é idempotente', () => {
    const raw = { id: 'sess_legacy', stage: 'intake', measures: {} };
    const first = migrateSessionSchema(raw);
    assert.equal(first.from, 0);
    assert.equal(first.to, SESSION_SCHEMA_VERSION);
    assert.equal(first.session.sessionSchemaVersion, SESSION_SCHEMA_VERSION);
    assert.ok(first.findings.some((f) => f.code === 'schema_migrated_v1'));
    assert.ok(first.findings.some((f) => f.code === 'schema_migrated_v2'));
    assert.ok(first.findings.some((f) => f.code === 'schema_migrated_v3'));
    assert.ok(first.findings.some((f) => f.code === 'schema_migrated_v4'));
    assert.ok(first.findings.some((f) => f.code === 'schema_migrated_v5'));
    assert.ok(Array.isArray(first.session.planningZones));
    assert.ok(Array.isArray(first.session.proSequence));
    assert.equal(first.session.proSequence.length, 0);
    assert.equal(first.session.proSequenceClosed, false);
    assert.equal(first.session.proSequenceOpen, false);
    const second = migrateSessionSchema(first.session);
    assert.equal(second.from, SESSION_SCHEMA_VERSION);
    assert.equal(second.to, SESSION_SCHEMA_VERSION);
    assert.ok(!second.findings.some((f) => f.code === 'schema_migrated_v1'));
    assert.ok(!second.findings.some((f) => f.code === 'schema_migrated_v2'));
    assert.ok(!second.findings.some((f) => f.code === 'schema_migrated_v3'));
    assert.ok(!second.findings.some((f) => f.code === 'schema_migrated_v4'));
    assert.ok(!second.findings.some((f) => f.code === 'schema_migrated_v5'));
  });

  it('migrateSessionSchema v3→atual preserva proSequence já populado', () => {
    const raw = {
      id: 'sess_v3',
      sessionSchemaVersion: 3,
      stage: 'guided_measure',
      measures: {},
      planningZones: [],
      proSequence: [{ kind: 'wall', id: 'prow_1', order: 1, lengthMeasureId: 'pro_wall_1_length' }],
    };
    const migrated = migrateSessionSchema(raw);
    assert.equal(migrated.to, SESSION_SCHEMA_VERSION);
    assert.equal(migrated.session.proSequence.length, 1);
    assert.equal(migrated.session.proSequence[0].id, 'prow_1');
  });

  it('hydrateSession marca schema e preserva medidas', () => {
    const s = hydrateSession({
      id: 'sess_h1',
      basicDescription: 'Sala',
      measures: {
        wall_1_length: {
          id: 'wall_1_length',
          reading1: 3000,
          reading2: 3000,
          reading3: 3000,
          asBuiltMm: 3000,
          finalMm: 3000,
          status: 'ok',
        },
      },
    });
    assert.equal(s.sessionSchemaVersion, SESSION_SCHEMA_VERSION);
    assert.equal(s.measures.wall_1_length.asBuiltMm, 3000);
    assert.ok(s.auditLog.some((f) => f.code === 'schema_migrated_v1'));
  });

  it('buildSessionFile inclui sessionSchemaVersion', () => {
    const s = createSession();
    const file = buildSessionFile(s, { includePhoto: false });
    assert.equal(file.sessionSchemaVersion, SESSION_SCHEMA_VERSION);
    assert.equal(file.session.sessionSchemaVersion, SESSION_SCHEMA_VERSION);
    const parsed = parseSessionFile(JSON.stringify(file));
    assert.equal(parsed.ok, true);
    assert.equal(parsed.session.sessionSchemaVersion, SESSION_SCHEMA_VERSION);
  });
});

describe('DATA-06 reindexação de biblioteca', () => {
  it('reindexa órfão e remove entrada sem corpo; backup do índice', () => {
    const store = mockStorage();
    let s = createSession();
    s = setBasicDescription(s, 'Com índice');
    const saved = saveSessionToLibrary(s, store);
    assert.equal(saved.ok, true);

    // órfão: corpo sem entrada no índice
    const orphan = createSession();
    orphan.basicDescription = 'Órfão';
    store.setItem(
      sessionStorageKey(orphan.id),
      JSON.stringify({
        format: 'asbuildo-session-v1',
        app: 'asbuildo',
        session: orphan,
      })
    );

    // entrada fantasma sem corpo
    const lib = loadLibrary(store);
    lib.entries.push({
      id: 'sess_ghost',
      title: 'Fantasma',
      profileId: 'essential',
      updatedAt: new Date().toISOString(),
      stage: 'intake',
      measureCount: 0,
      hasPhoto: false,
    });
    store.setItem(LIBRARY_KEY, JSON.stringify(lib));

    const r = reindexOrphanSessionBodies(store);
    assert.equal(r.ok, true);
    assert.equal(r.reindexed, 1);
    assert.equal(r.removed, 1);
    assert.ok(store.getItem(LIBRARY_INDEX_BACKUP_KEY));
    const after = loadLibrary(store);
    assert.ok(after.entries.some((e) => e.id === orphan.id));
    assert.ok(!after.entries.some((e) => e.id === 'sess_ghost'));
  });

  it('autoridade do slot: id da chave prevalece sobre JSON', () => {
    const store = mockStorage();
    const slotId = 'sess_slot_auth';
    store.setItem(
      sessionStorageKey(slotId),
      JSON.stringify({
        format: 'asbuildo-session-v1',
        app: 'asbuildo',
        session: {
          id: 'sess_wrong_inside',
          stage: 'intake',
          measures: {},
          basicDescription: 'Slot',
        },
      })
    );
    store.setItem(LIBRARY_KEY, JSON.stringify({ activeId: null, entries: [] }));
    const r = reindexOrphanSessionBodies(store);
    assert.equal(r.ok, true);
    assert.ok(r.repairedIds >= 1);
    assert.ok(r.library.entries.some((e) => e.id === slotId));
  });

  it('boot sem nada para corrigir não grava backup nem reescreve o índice (achado baixo auditoria 2026-07-25)', () => {
    // Antes, bootstrapLibrary->reindexOrphanSessionBodies gravava backup +
    // reescrevia o índice em TODO boot, mesmo sem órfãos/remoções/reparos —
    // o que tornava LIBRARY_INDEX_BACKUP_KEY inútil como ponto de
    // restauração (sempre sobrescrito) e gerava escritas desnecessárias.
    const store = mockStorage();
    let s = createSession();
    s = setBasicDescription(s, 'Ambiente estável');
    const saved = saveSessionToLibrary(s, store);
    assert.equal(saved.ok, true);
    const libraryKeyBefore = store.getItem(LIBRARY_KEY);

    // Índice e corpo já estão consistentes entre si — chamar reindex (como
    // todo boot faz via bootstrapLibrary) não deve mudar nada.
    const r1 = reindexOrphanSessionBodies(store);
    assert.equal(r1.ok, true);
    assert.equal(r1.reindexed + r1.removed + r1.repairedIds, 0);
    assert.equal(store.getItem(LIBRARY_INDEX_BACKUP_KEY), null);
    assert.equal(store.getItem(LIBRARY_KEY), libraryKeyBefore);

    // Repetir (simula um 2º boot) continua sem efeito colateral.
    const r2 = reindexOrphanSessionBodies(store);
    assert.equal(r2.ok, true);
    assert.equal(store.getItem(LIBRARY_INDEX_BACKUP_KEY), null);
    assert.equal(store.getItem(LIBRARY_KEY), libraryKeyBefore);
  });
});

describe('DATA-04 Central de recuperação', () => {
  it('summaries com data/motivo/descrição/contagem', () => {
    const store = mockStorage();
    let s = createSession();
    s = setBasicDescription(s, 'Cozinha recovery');
    s = recordTripleMeasure(s, 'wall_1_length', 3500, 3500, 3500).session;
    pushSessionSnapshot(s, { reason: 'before_new_environment', store });
    const summaries = listSnapshotSummaries(store);
    assert.equal(summaries.length, 1);
    assert.equal(summaries[0].reason, 'before_new_environment');
    assert.match(summaries[0].description, /novo ambiente/i);
    assert.ok(summaries[0].measureCount >= 1);
    assert.ok(summaries[0].savedAt);
  });

  it('restore as new + before_restore + delete', () => {
    const store = mockStorage();
    let current = createSession();
    current = setBasicDescription(current, 'Atual');
    saveSessionToLibrary(current, store);

    let old = createSession();
    old = setBasicDescription(old, 'Snapshot antigo');
    old = recordTripleMeasure(old, 'wall_2_length', 2800, 2800, 2800).session;
    const pushed = pushSessionSnapshot(old, { reason: 'manual', store });
    assert.equal(pushed.ok, true);

    const r = restoreSnapshotAsNewEnvironment(
      pushed.snapshot.id,
      current,
      importSessionAsNew,
      store
    );
    assert.equal(r.ok, true);
    assert.ok(r.session);
    assert.notEqual(r.session.id, old.id);
    assert.equal(r.session.measures.wall_2_length.asBuiltMm, 2800);
    assert.ok(r.undoSnapshotId);

    const after = listSnapshotSummaries(store);
    assert.ok(after.some((s) => s.reason === 'before_restore'));

    const del = deleteSessionSnapshot(pushed.snapshot.id, store);
    assert.equal(del.ok, true);
    assert.ok(!listSnapshotSummaries(store).some((s) => s.id === pushed.snapshot.id));
  });

  it('describeSnapshotReason cobre before_restore', () => {
    assert.match(describeSnapshotReason('before_restore'), /desfazer/i);
  });

  it('HTML e app expõem Central de recuperação', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    assert.match(html, /id="recovery-center"/);
    assert.match(html, /id="btn-reindex-library"/);
    assert.match(html, /id="recovery-list"/);
    const app = readAppWiringSource(root);
    assert.match(app, /renderRecoveryCenter/);
    assert.match(app, /onRestoreSnapshotAsNew|restoreSnapshotAsNewEnvironment/);
    assert.match(app, /reindexOrphanSessionBodies/);
    const view = readFileSync(join(root, 'js/ui/recoveryView.js'), 'utf8');
    assert.match(view, /renderRecoveryCenterHtml/);
    assert.ok(MAX_SNAPSHOTS >= 8);
  });
});

describe('guideViewMode — só Profissional', () => {
  it('sessão nova já abre em pro, sem percurso sintetizado', () => {
    const s = createSession({ profileId: 'essential' });
    assert.equal(s.guideViewMode, 'pro');
    assert.deepEqual(s.proSequence, []);
  });

  it('setGuideViewMode grava pro para wizard, list e lixo', () => {
    let s = createSession({ profileId: 'essential' });
    s = setGuideViewMode(s, 'wizard');
    assert.equal(s.guideViewMode, 'pro');
    s = setGuideViewMode(s, 'list');
    assert.equal(s.guideViewMode, 'pro');
    s = setGuideViewMode(s, /** @type {any} */ ('nonsense'));
    assert.equal(s.guideViewMode, 'pro');
    assert.deepEqual(s.proSequence, []);
  });

  it('hydrateSession de sessão pro continua pro', () => {
    const s = createSession({ profileId: 'essential' });
    const h = hydrateSession(s);
    assert.equal(h.guideViewMode, 'pro');
  });

  it('hydrateSession de dado legado (sem o campo) cai em pro sem paredes', () => {
    const legacy = { ...createSession({ profileId: 'essential' }) };
    delete legacy.guideViewMode;
    const h = hydrateSession(legacy);
    assert.equal(h.guideViewMode, 'pro');
    assert.deepEqual(h.proSequence, []);
  });

  it('hydrateSession de valor corrompido cai em pro sem milímetros novos', () => {
    const corrupted = { ...createSession({ profileId: 'essential' }), guideViewMode: 'xyz' };
    const h = hydrateSession(corrupted);
    assert.equal(h.guideViewMode, 'pro');
    assert.deepEqual(h.measures, {});
  });

  it('setGuideViewMode aceita "pro"', () => {
    let s = createSession({ profileId: 'essential' });
    s = setGuideViewMode(s, 'pro');
    assert.equal(s.guideViewMode, 'pro');
  });

  it('hydrateSession preserva guideViewMode="pro" salvo explicitamente', () => {
    let s = createSession({ profileId: 'essential' });
    s = setGuideViewMode(s, 'pro');
    const h = hydrateSession(s);
    assert.equal(h.guideViewMode, 'pro');
  });

  it('hydrateSession de legado ou valor corrompido fica pro e não cria paredes', () => {
    const legacy = { ...createSession({ profileId: 'essential' }) };
    delete legacy.guideViewMode;
    assert.equal(hydrateSession(legacy).guideViewMode, 'pro');
    assert.deepEqual(hydrateSession(legacy).proSequence, []);
    const corrupted = {
      ...createSession({ profileId: 'essential' }),
      guideViewMode: 'professional',
    };
    assert.equal(hydrateSession(corrupted).guideViewMode, 'pro');
    assert.deepEqual(hydrateSession(corrupted).proSequence, []);
  });
});

describe('Modo Profissional — proSequence CRUD (session.js:proSequence)', () => {
  it('addProWall acrescenta parede com giro padrão 90° à esquerda', () => {
    let s = createSession({ profileId: 'essential' });
    const r1 = addProWall(s);
    s = r1.session;
    assert.equal(r1.item.order, 1);
    assert.equal(r1.item.lengthMeasureId, 'pro_wall_1_length');
    assert.equal(r1.item.turnDeg, 90);
    assert.equal(r1.item.turnDirection, 'left');
    const r2 = addProWall(s);
    s = r2.session;
    assert.equal(r2.item.order, 2);
    assert.equal(r2.item.lengthMeasureId, 'pro_wall_2_length');
    assert.equal(s.proSequence.length, 2);
  });

  it('insertProWallAfter mete parede a meio, compacta ordem e preserva medidas', () => {
    let s = createSession({ profileId: 'essential' });
    const w1 = addProWall(s);
    s = recordTripleMeasure(w1.session, w1.item.lengthMeasureId, 4000, 4000, 4000).session;
    const w2 = addProWall(s);
    s = recordTripleMeasure(w2.session, w2.item.lengthMeasureId, 3100, 3100, 3100).session;
    const door = addProOpening(s, 'door', w1.item.id);
    assert.equal(door.ok, true);
    s = door.session;
    s = closeProSequence(s);
    const inserted = insertProWallAfter(s, w1.item.id);
    assert.equal(inserted.ok, true);
    s = inserted.session;
    const walls = s.proSequence.filter((it) => it.kind === 'wall');
    assert.equal(walls.length, 3);
    assert.deepEqual(
      walls.map((w) => w.order),
      [1, 2, 3]
    );
    assert.equal(walls[0].id, w1.item.id);
    assert.equal(walls[1].id, inserted.item.id);
    assert.equal(walls[2].id, w2.item.id);
    assert.equal(s.measures[w1.item.lengthMeasureId].asBuiltMm, 4000);
    assert.equal(s.measures[w2.item.lengthMeasureId].asBuiltMm, 3100);
    assert.equal(s.proSequence.find((it) => it.kind === 'opening').hostWallId, w1.item.id);
    assert.equal(s.proSequenceClosed, false);
    const missing = insertProWallAfter(s, 'prow_missing');
    assert.equal(missing.ok, false);
    assert.equal(missing.session, s);
  });

  it('addProOpening recusa parede-anfitriã inexistente', () => {
    const s = createSession({ profileId: 'essential' });
    const r = addProOpening(s, 'door', 'prow_1');
    assert.equal(r.ok, false);
    assert.equal(r.session, s);
  });

  it('addProOpening recusa tipo não suportado (ex.: pilar)', () => {
    let s = createSession({ profileId: 'essential' });
    s = addProWall(s).session;
    const r = addProOpening(s, 'pillar', 'prow_1');
    assert.equal(r.ok, false);
  });

  it('addProOpening cria dimMeasureIds sem a dimensão de posição antiga (door.to_corner)', () => {
    let s = createSession({ profileId: 'essential' });
    s = addProWall(s).session;
    const r = addProOpening(s, 'door', 'prow_1');
    assert.equal(r.ok, true);
    assert.equal(r.item.hostWallId, 'prow_1');
    assert.equal(r.item.offsetMeasureId, 'pro_door_1_offset');
    assert.equal(r.item.endOffsetMeasureId, 'pro_door_1_end_offset');
    assert.ok(r.item.dimMeasureIds.width);
    assert.ok(r.item.dimMeasureIds.height);
    assert.equal(r.item.dimMeasureIds.to_corner, undefined);
  });

  it('addProOpening numera por tipo, não globalmente (2ª porta = _2_, 1ª janela = _1_)', () => {
    let s = createSession({ profileId: 'essential' });
    s = addProWall(s).session;
    s = addProOpening(s, 'door', 'prow_1').session;
    const window1 = addProOpening(s, 'window', 'prow_1');
    s = window1.session;
    const door2 = addProOpening(s, 'door', 'prow_1');
    assert.equal(window1.item.offsetMeasureId, 'pro_window_1_offset');
    assert.equal(door2.item.offsetMeasureId, 'pro_door_2_offset');
  });

  it('undoLastProItem remove só o último item', () => {
    let s = createSession({ profileId: 'essential' });
    s = addProWall(s).session;
    s = addProWall(s).session;
    const r = undoLastProItem(s);
    assert.equal(r.ok, true);
    assert.equal(r.removed.id, 'prow_2');
    assert.equal(r.session.proSequence.length, 1);
  });

  it('undoLastProItem desfaz abertura e depois a parede-anfitriã, em ordem', () => {
    let s = createSession({ profileId: 'essential' });
    s = addProWall(s).session;
    s = addProOpening(s, 'door', 'prow_1').session;
    assert.equal(s.proSequence.length, 2);
    const r1 = undoLastProItem(s);
    assert.equal(r1.ok, true);
    assert.equal(r1.removed.kind, 'opening');
    assert.equal(r1.session.proSequence.length, 1);
    const r2 = undoLastProItem(r1.session);
    assert.equal(r2.ok, true);
    assert.equal(r2.removed.kind, 'wall');
    assert.equal(r2.session.proSequence.length, 0);
  });

  it('undoLastProItem em sequência vazia retorna ok:false', () => {
    const s = createSession({ profileId: 'essential' });
    const r = undoLastProItem(s);
    assert.equal(r.ok, false);
  });

  // Achado P0-5 da auditoria de UX: desfazer uma parede não apagava a
  // leitura salva — o próximo "+ Adicionar parede" reemitia o MESMO id
  // (nextWallOrder) e reabria o formulário já preenchido com o valor
  // apagado, gravando a medida errada em silêncio.
  it('undoLastProItem apaga session.measures do item removido (leitura + notas + anexos moram juntos ali)', () => {
    let s = createSession({ profileId: 'essential' });
    const w1 = addProWall(s);
    s = recordTripleMeasure(w1.session, w1.item.lengthMeasureId, 3200, 3200, 3200).session;
    const w2 = addProWall(s);
    s = recordTripleMeasure(w2.session, w2.item.lengthMeasureId, 2400, 2400, 2400).session;
    assert.ok(s.measures[w2.item.lengthMeasureId]);
    const r = undoLastProItem(s);
    assert.equal(r.ok, true);
    assert.equal(r.session.measures[w2.item.lengthMeasureId], undefined);
    // A parede anterior não é afetada.
    assert.ok(r.session.measures[w1.item.lengthMeasureId]);
  });

  it('undoLastProItem apaga TODOS os measureIds de um item multi-campo (abertura: offset + dims)', () => {
    let s = createSession({ profileId: 'essential' });
    s = addProWall(s).session;
    const op = addProOpening(s, 'door', 'prow_1');
    s = recordTripleMeasure(op.session, op.item.offsetMeasureId, 500, 500, 500).session;
    s = recordTripleMeasure(s, op.item.dimMeasureIds.width, 800, 800, 800).session;
    const r = undoLastProItem(s);
    assert.equal(r.ok, true);
    assert.equal(r.session.measures[op.item.offsetMeasureId], undefined);
    assert.equal(r.session.measures[op.item.dimMeasureIds.width], undefined);
  });

  it('undoLastProItem zera currentStepId quando ele apontava pro item removido', () => {
    let s = createSession({ profileId: 'essential' });
    const w1 = addProWall(s);
    s = w1.session;
    s = setCurrentStepId(s, w1.item.lengthMeasureId);
    assert.equal(s.currentStepId, w1.item.lengthMeasureId);
    const r = undoLastProItem(s);
    assert.equal(r.session.currentStepId, null);
  });

  it('undoLastProItem NÃO mexe em currentStepId quando ele aponta pra outro item', () => {
    let s = createSession({ profileId: 'essential' });
    const w1 = addProWall(s);
    s = w1.session;
    const w2 = addProWall(s);
    s = w2.session;
    s = setCurrentStepId(s, w1.item.lengthMeasureId);
    const r = undoLastProItem(s); // remove w2, não w1
    assert.equal(r.session.currentStepId, w1.item.lengthMeasureId);
  });

  it('undoLastProItem de uma parede reabre o perímetro fechado — um lado sumiu, o fechamento não é mais válido', () => {
    let s = createSession({ profileId: 'essential' });
    s = addProWall(s).session;
    s = addProWall(s).session;
    s = addProWall(s).session;
    s = closeProSequence(s);
    assert.equal(s.proSequenceClosed, true);
    const r = undoLastProItem(s);
    assert.equal(r.removed.kind, 'wall');
    assert.equal(r.session.proSequenceClosed, false);
  });

  it('undoLastProItem de uma ABERTURA não reabre o perímetro (só paredes afetam o fechamento)', () => {
    let s = createSession({ profileId: 'essential' });
    s = addProWall(s).session;
    s = addProOpening(s, 'door', 'prow_1').session;
    s = closeProSequence(s);
    const r = undoLastProItem(s);
    assert.equal(r.removed.kind, 'opening');
    assert.equal(r.session.proSequenceClosed, true);
  });

  it('setProWallTurn edita ângulo/sentido in-place sem renumerar', () => {
    let s = createSession({ profileId: 'essential' });
    s = addProWall(s).session;
    s = setProWallTurn(s, 'prow_1', 135, 'right');
    assert.equal(s.proSequence[0].turnDeg, 135);
    assert.equal(s.proSequence[0].turnDirection, 'right');
  });

  it('setProWallTurn clampa 0..180', () => {
    let s = createSession({ profileId: 'essential' });
    s = addProWall(s).session;
    s = setProWallTurn(s, 'prow_1', 999, 'left');
    assert.equal(s.proSequence[0].turnDeg, 180);
    s = setProWallTurn(s, 'prow_1', -50, 'left');
    assert.equal(s.proSequence[0].turnDeg, 0);
  });

  it('toggleProWallDetail liga/desliga pé-direito próprio/rebaixo/prumo', () => {
    let s = createSession({ profileId: 'essential' });
    s = addProWall(s).session;
    s = toggleProWallDetail(s, 'prow_1', 'height', true);
    assert.equal(s.proSequence[0].heightMeasureId, 'pro_wall_1_height');
    s = toggleProWallDetail(s, 'prow_1', 'ceilingDrop', true);
    assert.ok(s.proSequence[0].ceilingDrop.depthMeasureId);
    s = toggleProWallDetail(s, 'prow_1', 'plumb', true);
    assert.ok(s.proSequence[0].plumb.deltaMeasureId);
    s = toggleProWallDetail(s, 'prow_1', 'baseboard', true);
    assert.ok(s.proSequence[0].baseboard.heightMeasureId);
    s = toggleProWallDetail(s, 'prow_1', 'height', false);
    assert.equal(s.proSequence[0].heightMeasureId, null);
    s = toggleProWallDetail(s, 'prow_1', 'plumb', false);
    assert.equal(s.proSequence[0].plumb, null);
  });

  it('closeProSequence/reopenProSequence alternam proSequenceClosed', () => {
    let s = createSession({ profileId: 'essential' });
    s = closeProSequence(s);
    assert.equal(s.proSequenceClosed, true);
    s = reopenProSequence(s);
    assert.equal(s.proSequenceClosed, false);
  });

  it('finishProSequenceOpen marca ambiente aberto e reopen zera os dois', () => {
    let s = createSession({ profileId: 'essential' });
    s = finishProSequenceOpen(s);
    assert.equal(s.proSequenceOpen, true);
    assert.equal(s.proSequenceClosed, false);
    s = reopenProSequence(s);
    assert.equal(s.proSequenceOpen, false);
    assert.equal(s.proSequenceClosed, false);
  });

  it('hydrateSession descarta item de proSequence com forma inválida', () => {
    const s = {
      ...createSession({ profileId: 'essential' }),
      proSequence: [
        { kind: 'wall', id: 'prow_1', order: 1, lengthMeasureId: 'pro_wall_1_length' },
        { kind: 'wall' }, // sem id/order — inválido
        { kind: 'opening', id: 'proo_pillar_1', typeId: 'pillar', hostWallId: 'prow_1' }, // tipo não suportado
        { garbage: true },
      ],
    };
    const h = hydrateSession(s);
    assert.equal(h.proSequence.length, 1);
    assert.equal(h.proSequence[0].id, 'prow_1');
  });
});
