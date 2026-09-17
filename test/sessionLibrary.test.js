import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  bootstrapLibrary,
  saveSessionToLibrary,
  upsertSessionInLibrary,
  loadSessionById,
  loadLibrary,
  deleteSessionFromLibrary,
  setActiveSessionId,
  renameLibraryEntry,
  deriveSessionTitle,
  entryFromSession,
  LIBRARY_KEY,
  sessionStorageKey,
  replaceSessionInLibrary,
  importSessionAsNew,
  mergeImportedSession,
  summarizeImportDiff,
} from '../js/domain/sessionLibrary.js';
import { STORAGE_KEY } from '../js/domain/sessionFile.js';
import {
  createSession,
  recordTripleMeasure,
  setBasicDescription,
  setWidePhoto,
} from '../js/domain/session.js';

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

const FAKE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('biblioteca multi-sessão', () => {
  it('deriveSessionTitle usa descrição', () => {
    let s = createSession();
    s = setBasicDescription(s, 'Cozinha apto 12');
    assert.equal(deriveSessionTitle(s), 'Cozinha apto 12');
  });

  it('deriveSessionTitle nunca usa id de perfil (essential) como nome do cômodo', () => {
    const s = createSession({ profileId: 'essential' });
    assert.equal(s.surveyScope.profileId, 'essential');
    assert.equal(String(s.basicDescription || '').trim(), '');
    const title = deriveSessionTitle(s);
    assert.notEqual(title, 'essential');
    assert.doesNotMatch(title, /^essential$/i);
    assert.equal(title, 'Sem nome');
    assert.equal(deriveSessionTitle(s, { locale: 'en-US' }), 'Unnamed room');
  });

  it('salva duas sessões e troca activeId', () => {
    const store = mockStorage();
    let a = createSession({ profileId: 'generic' });
    a = setBasicDescription(a, 'Sala');
    a = recordTripleMeasure(a, 'wall_1_length', 4000, 4000, 4000).session;
    const ra = saveSessionToLibrary(a, store);
    assert.equal(ra.ok, true);

    let b = createSession({ profileId: 'kitchen_service' });
    b = setBasicDescription(b, 'Cozinha');
    const rb = saveSessionToLibrary(b, store);
    assert.equal(rb.ok, true);

    const lib = loadLibrary(store);
    assert.equal(lib.entries.length, 2);
    assert.equal(lib.activeId, b.id);

    setActiveSessionId(a.id, store);
    const loaded = loadSessionById(a.id, store);
    assert.ok(loaded);
    assert.equal(loaded.measures.wall_1_length.asBuiltMm, 4000);
    assert.equal(loadLibrary(store).activeId, a.id);
  });

  it('upsertSessionInLibrary grava o cômodo sem promover activeId nem o espelho', () => {
    const store = mockStorage();
    let open = createSession({ profileId: 'generic' });
    open = setBasicDescription(open, 'Aberto');
    saveSessionToLibrary(open, store);
    assert.equal(loadLibrary(store).activeId, open.id);

    let missing = createSession({ profileId: 'generic' });
    missing = setBasicDescription(missing, 'Puxado');
    missing = recordTripleMeasure(missing, 'wall_1_length', 2100, 2100, 2100).session;
    const up = upsertSessionInLibrary(missing, store);
    assert.equal(up.ok, true);
    const lib = loadLibrary(store);
    assert.equal(lib.activeId, open.id);
    assert.ok(lib.entries.some((e) => e.id === missing.id));
    assert.equal(loadSessionById(missing.id, store).measures.wall_1_length.asBuiltMm, 2100);
    const mirror = JSON.parse(store.getItem(STORAGE_KEY));
    assert.equal(mirror.id, open.id);
  });

  it('migra STORAGE_KEY legado para biblioteca', () => {
    const store = mockStorage();
    let s = createSession();
    s = setBasicDescription(s, 'Legado único');
    store.setItem(STORAGE_KEY, JSON.stringify(s));

    const boot = bootstrapLibrary({ local: store, session: mockStorage() });
    assert.equal(boot.migrated, true);
    assert.ok(boot.session);
    assert.equal(boot.session.basicDescription, 'Legado único');
    assert.ok(store.getItem(LIBRARY_KEY));
    assert.ok(store.getItem(sessionStorageKey(s.id)));
  });

  it('delete remove slot e promove outro ativo', () => {
    const store = mockStorage();
    const a = setBasicDescription(createSession(), 'A');
    const b = setBasicDescription(createSession(), 'B');
    saveSessionToLibrary(a, store);
    saveSessionToLibrary(b, store);
    const del = deleteSessionFromLibrary(b.id, store);
    assert.equal(del.ok, true);
    assert.equal(del.library.entries.length, 1);
    assert.equal(del.library.entries[0].id, a.id);
    assert.equal(loadSessionById(b.id, store), null);
  });

  it('rename atualiza título no índice', () => {
    const store = mockStorage();
    const s = setBasicDescription(createSession(), 'Nome velho');
    saveSessionToLibrary(s, store);
    renameLibraryEntry(s.id, 'Nome novo', store);
    const e = loadLibrary(store).entries.find((x) => x.id === s.id);
    assert.equal(e.title, 'Nome novo');
  });

  it('rename sobrevive a saveSessionToLibrary subsequente (mesma descrição)', () => {
    const store = mockStorage();
    let s = setBasicDescription(createSession(), 'Descrição estável do ambiente');
    s = recordTripleMeasure(s, 'width_1', 1000, 1000, 1000).session;
    saveSessionToLibrary(s, store);
    renameLibraryEntry(s.id, 'Apelido custom na lista', store);
    assert.equal(
      loadLibrary(store).entries.find((x) => x.id === s.id).title,
      'Apelido custom na lista'
    );
    // Simula persist após medir / foto (mesmo basicDescription)
    s = recordTripleMeasure(s, 'width_1', 1010, 1010, 1010).session;
    const saved = saveSessionToLibrary(s, store);
    assert.equal(saved.ok, true);
    const e = loadLibrary(store).entries.find((x) => x.id === s.id);
    assert.equal(e.title, 'Apelido custom na lista');
    // corpo da sessão intacto
    const body = loadSessionById(s.id, store);
    assert.equal(body.basicDescription, 'Descrição estável do ambiente');
    assert.equal(body.measures.width_1.asBuiltMm, 1010);
  });

  it('entryFromSession conta medidas e foto', () => {
    let s = createSession();
    s = setWidePhoto(s, FAKE);
    s = recordTripleMeasure(s, 'width_1', 2000, 2000, 2000).session;
    const e = entryFromSession(s);
    assert.equal(e.hasPhoto, true);
    assert.ok(e.measureCount >= 1);
  });

  it('novo ambiente (segundo save) não apaga medidas do primeiro', () => {
    const store = mockStorage();
    let first = createSession();
    first = setBasicDescription(first, 'Primeiro');
    first = recordTripleMeasure(first, 'diagonal_1', 5000, 5000, 5000).session;
    saveSessionToLibrary(first, store);

    // Simula “Novo ambiente”: nova sessão + save sem delete do first
    let second = createSession();
    second = setBasicDescription(second, 'Segundo');
    saveSessionToLibrary(second, store);

    const lib = loadLibrary(store);
    assert.equal(lib.entries.length, 2);
    assert.equal(lib.activeId, second.id);
    const reloaded = loadSessionById(first.id, store);
    assert.ok(reloaded);
    assert.equal(reloaded.measures.diagonal_1.asBuiltMm, 5000);
    assert.equal(reloaded.basicDescription, 'Primeiro');
  });

  it('repara corpo sem ID no mesmo slot e registra finding', () => {
    const store = mockStorage();
    const slotId = 'sess_slot_authority';
    const raw = createSession();
    delete raw.id;
    store.setItem(sessionStorageKey(slotId), JSON.stringify(raw));

    const loaded = loadSessionById(slotId, store);
    assert.ok(loaded);
    assert.equal(loaded.id, slotId);
    assert.ok(loaded.auditLog.some((finding) => finding.code === 'session_id_repaired_from_slot'));
    const repaired = JSON.parse(store.getItem(sessionStorageKey(slotId)));
    assert.equal(repaired.id, slotId);
    const bodyKeys = Array.from({ length: store.length }, (_, i) => store.key(i)).filter((key) =>
      key?.startsWith('asbuildo_sess_')
    );
    assert.deepEqual(bodyKeys, [sessionStorageKey(slotId)]);
  });

  it('rejeita mismatch de ID e JSON truncado sem criar outro ambiente', () => {
    const store = mockStorage();
    const slotId = 'sess_expected';
    store.setItem(
      sessionStorageKey(slotId),
      JSON.stringify({ ...createSession(), id: 'sess_rogue' })
    );
    assert.equal(loadSessionById(slotId, store), null);
    assert.equal(store.getItem(sessionStorageKey('sess_rogue')), null);
    store.setItem(sessionStorageKey(slotId), '{"id":"sess_expected"');
    assert.equal(loadSessionById(slotId, store), null);
    assert.equal(store.length, 1);
  });

  it('replace fiel remove pontos ausentes no arquivo do mesmo ID', () => {
    const store = mockStorage();
    let current = createSession();
    current = recordTripleMeasure(current, 'wall_1_length', 4000, 4000, 4000).session;
    current = recordTripleMeasure(current, 'door_1_width', 800, 800, 800).session;
    saveSessionToLibrary(current, store);

    let imported = { ...createSession(), id: current.id };
    imported = recordTripleMeasure(imported, 'wall_1_length', 4100, 4100, 4100).session;
    const replaced = replaceSessionInLibrary(imported, store);
    assert.equal(replaced.ok, true);
    const loaded = loadSessionById(current.id, store);
    assert.equal(loaded.measures.wall_1_length.asBuiltMm, 4100);
    assert.equal(loaded.measures.door_1_width, undefined);
  });

  it('import-as-new troca ID e preserva o original', () => {
    const store = mockStorage();
    let original = setBasicDescription(createSession(), 'Arquivo original');
    original = recordTripleMeasure(original, 'wall_1_length', 4000, 4000, 4000).session;
    saveSessionToLibrary(original, store);

    const imported = importSessionAsNew(original, store);
    assert.equal(imported.ok, true);
    assert.notEqual(imported.session.id, original.id);
    assert.equal(loadLibrary(store).entries.length, 2);
    assert.equal(loadSessionById(original.id, store).measures.wall_1_length.asBuiltMm, 4000);
    assert.ok(
      imported.session.auditLog.some((finding) => finding.code === 'session_imported_as_new')
    );
  });

  it('merge preserva deleções implícitas e fornece resumo do diff', () => {
    const store = mockStorage();
    let current = createSession();
    current = recordTripleMeasure(current, 'wall_1_length', 4000, 4000, 4000).session;
    current = recordTripleMeasure(current, 'door_1_width', 800, 800, 800).session;
    saveSessionToLibrary(current, store);
    let imported = { ...createSession(), id: current.id };
    imported = recordTripleMeasure(imported, 'wall_1_length', 4100, 4100, 4100).session;
    imported = recordTripleMeasure(imported, 'window_1_width', 1200, 1200, 1200).session;

    const summary = summarizeImportDiff(current, imported);
    assert.equal(summary.added, 1);
    assert.equal(summary.changed, 1);
    assert.equal(summary.absentFromFile, 1);
    const merged = mergeImportedSession(current, imported);
    const saved = saveSessionToLibrary(merged.session, store);
    assert.equal(saved.ok, true);
    const loaded = loadSessionById(current.id, store);
    assert.equal(loaded.measures.door_1_width.asBuiltMm, 800);
    assert.deepEqual(
      Object.values(loaded.measureConflicts)
        .find((c) => c.measureId === 'wall_1_length')
        .variants.map((v) => v.asBuiltMm)
        .sort(),
      [4000, 4100]
    );
    assert.equal(loaded.measures.window_1_width.asBuiltMm, 1200);
  });
});
