/**
 * F4 (PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE.md): backup exportável da
 * biblioteca inteira + lembrete de backup. Os ambientes vivem só no
 * localStorage de um browser — este é o caminho para um arquivo fora.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLibraryBackup,
  serializeLibraryBackup,
  parseLibraryBackup,
  parseSessionFile,
  libraryBackupFileName,
  LIBRARY_BACKUP_FORMAT,
} from '../js/domain/sessionFile.js';
import { createSession, recordTripleMeasure, addWidePhoto } from '../js/domain/session.js';
import {
  getLastBackupAt,
  setLastBackupAt,
  shouldRemindBackup,
  LAST_BACKUP_AT_KEY,
} from '../js/domain/fieldPrefs.js';

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function sessionWithPhoto(desc) {
  let s = createSession();
  s = { ...s, basicDescription: desc };
  s = recordTripleMeasure(s, 'wall_1_length', 3000, 3001, 3000).session;
  const r = addWidePhoto(s, { dataUrl: TINY_PNG, fileName: 'foto.png' });
  assert.equal(r.ok, true);
  return r.session;
}

describe('buildLibraryBackup / parseLibraryBackup — roundtrip', () => {
  it('sem mídia por padrão: nenhum data:image no JSON; com opt-in, fotos entram', () => {
    const sessions = [sessionWithPhoto('Sala A'), sessionWithPhoto('Cozinha B')];
    const noMedia = JSON.stringify(buildLibraryBackup(sessions));
    assert.doesNotMatch(noMedia, /data:image/);
    const withMedia = JSON.stringify(buildLibraryBackup(sessions, { includeMedia: true }));
    assert.match(withMedia, /data:image/);
  });

  it('roundtrip: serialize → parse devolve os mesmos ambientes (ids e descrições)', () => {
    const sessions = [sessionWithPhoto('Sala A'), sessionWithPhoto('Cozinha B')];
    const text = serializeLibraryBackup(sessions);
    const parsed = parseLibraryBackup(text);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.sessions.length, 2);
    assert.deepEqual(
      parsed.sessions.map((s) => s.id),
      sessions.map((s) => s.id)
    );
    assert.deepEqual(
      parsed.sessions.map((s) => s.basicDescription),
      ['Sala A', 'Cozinha B']
    );
    // medidas sobrevivem à hidratação
    assert.equal(
      parsed.sessions[0].measures.wall_1_length.asBuiltMm,
      sessions[0].measures.wall_1_length.asBuiltMm
    );
    assert.equal(parsed.meta.total, 2);
    assert.equal(parsed.meta.valid, 2);
  });

  it('malformado: JSON inválido, format errado e lista vazia são rejeitados com erro amigável', () => {
    assert.equal(parseLibraryBackup('{nope').ok, false);
    assert.equal(parseLibraryBackup({ format: 'outra-coisa', sessions: [] }).ok, false);
    assert.equal(parseLibraryBackup({ format: LIBRARY_BACKUP_FORMAT, sessions: [] }).ok, false);
    const r = parseLibraryBackup({ format: LIBRARY_BACKUP_FORMAT, sessions: [{ semId: true }] });
    assert.equal(r.ok, false);
  });

  it('sessão sem id é pulada; as válidas passam (meta.total vs meta.valid)', () => {
    const good = createSession();
    const r = parseLibraryBackup({
      format: LIBRARY_BACKUP_FORMAT,
      sessions: [{ semId: true }, { ...good }],
    });
    assert.equal(r.ok, true);
    assert.equal(r.sessions.length, 1);
    assert.equal(r.meta.total, 2);
    assert.equal(r.meta.valid, 1);
  });

  it('nome de arquivo carrega a data', () => {
    assert.match(libraryBackupFileName(), /^asbuildo-backup_\d{4}-\d{2}-\d{2}\.json$/);
  });

  // Achado da revisão adversarial (2026-08-05): título renomeado e vínculo de
  // projeto vivem SÓ no índice da biblioteca (entryFromSession deriva o título
  // de basicDescription). Sem levá-los no arquivo, restaurar apagava a
  // organização inteira em silêncio.
  it('leva título renomeado e projeto (que vivem só no índice) e devolve no parse', () => {
    const s = sessionWithPhoto('cozinha 3x4');
    const backup = buildLibraryBackup([s], {
      entriesById: {
        [s.id]: { title: 'Cozinha do Silva', projectId: 'proj_1', projectName: 'Obra Silva' },
      },
    });
    assert.deepEqual(backup.libraryMeta, [
      { id: s.id, title: 'Cozinha do Silva', projectId: 'proj_1', projectName: 'Obra Silva' },
    ]);
    const parsed = parseLibraryBackup(JSON.stringify(backup));
    assert.equal(parsed.ok, true);
    assert.deepEqual(parsed.libraryMeta[s.id], {
      title: 'Cozinha do Silva',
      projectId: 'proj_1',
      projectName: 'Obra Silva',
    });
  });

  it('backup antigo sem libraryMeta continua válido (libraryMeta vazio, sem lançar)', () => {
    const s = createSession();
    const r = parseLibraryBackup({ format: LIBRARY_BACKUP_FORMAT, sessions: [{ ...s }] });
    assert.equal(r.ok, true);
    assert.deepEqual(r.libraryMeta, {});
  });

  it('abrir um backup de biblioteca em "Abrir arquivo de sessão" dá erro com a saída certa', () => {
    const backup = buildLibraryBackup([createSession()]);
    const r = parseSessionFile(JSON.stringify(backup));
    assert.equal(r.ok, false);
    assert.match(r.error, /Restaurar backup/);
  });
});

describe('lembrete de backup (fieldPrefs)', () => {
  function mockStore(init = {}) {
    const map = new Map(Object.entries(init));
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => void map.set(k, String(v)),
      removeItem: (k) => void map.delete(k),
    };
  }

  it('get/setLastBackupAt: roundtrip via store injetado; valor lixo vira null', () => {
    const store = mockStore();
    assert.equal(getLastBackupAt(store), null);
    setLastBackupAt('2026-08-05T12:00:00.000Z', store);
    assert.equal(getLastBackupAt(store), Date.parse('2026-08-05T12:00:00.000Z'));
    store.setItem(LAST_BACKUP_AT_KEY, 'não-é-data');
    assert.equal(getLastBackupAt(store), null);
  });

  it('shouldRemindBackup: <2 ambientes nunca; sem backup sim; backup recente não; >30 dias sim', () => {
    const now = Date.parse('2026-08-05T12:00:00.000Z');
    const day = 86_400_000;
    assert.equal(shouldRemindBackup({ entryCount: 1, lastBackupAt: null, now }), false);
    assert.equal(shouldRemindBackup({ entryCount: 2, lastBackupAt: null, now }), true);
    assert.equal(shouldRemindBackup({ entryCount: 2, lastBackupAt: now - 5 * day, now }), false);
    assert.equal(shouldRemindBackup({ entryCount: 2, lastBackupAt: now - 31 * day, now }), true);
    assert.equal(
      shouldRemindBackup({ entryCount: 2, lastBackupAt: now - 8 * day, now, maxAgeDays: 7 }),
      true
    );
  });
});

describe('AUD-04: completude do backup e preservação do rascunho ativo em memória', () => {
  it('identifica cômodo ilegível sem avançar backup completo e preserva versão ativa em memória quando o save falha', async () => {
    const { createAppStore } = await import('../js/app/store.js');
    const { createStorageAdapter } = await import('../js/app/adapters/storageAdapter.js');
    const { createLibraryController } = await import('../js/app/controllers/libraryController.js');
    const { setRoomName } = await import('../js/domain/session.js');
    const { sessionStorageKey } = await import('../js/domain/sessionLibrary.js');

    const map = new Map();
    let blockWrites = false;
    const local = {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => {
        if (blockWrites) throw new Error('QuotaExceededError');
        map.set(k, String(valueOrEmpty(v)));
      },
      removeItem: (k) => void map.delete(k),
      key: (i) => [...map.keys()][i] ?? null,
      get length() {
        return map.size;
      },
    };
    function valueOrEmpty(v) {
      return v ?? '';
    }

    const storage = createStorageAdapter({ local });
    let room1 = setRoomName(createSession(), 'Antigo');
    room1 = recordTripleMeasure(room1, 'wall_1_length', 3000, 3000, 3000).session;
    let room2 = setRoomName(createSession(), 'Quarto Corrompido');
    room2 = recordTripleMeasure(room2, 'wall_1_length', 2500, 2500, 2500).session;
    assert.equal(storage.saveSessionToLibrary(room2).ok, true);
    assert.equal(storage.saveSessionToLibrary(room1).ok, true);

    // Active room edited in memory to 'Atual', while room2 becomes unreadable and writes fail
    const activeUpdated = {
      ...setRoomName(room1, 'Atual'),
      updatedAt: new Date(Date.now() + 5000).toISOString(),
    };
    map.set(sessionStorageKey(room2.id), '{corrompido');
    blockWrites = true;

    let exportedSessions = null;
    const store = createAppStore({ session: activeUpdated, library: storage.loadLibrary() });
    const controller = createLibraryController(store, {
      storage,
      files: {
        downloadLibraryBackup(sessions) {
          exportedSessions = sessions;
          return { ok: true };
        },
      },
      ensureSession: (s) => s,
      restoreStepIndex() {},
      onlineSyncDelayMs: -1,
    });

    // 1. Default backup refuses silent partial export and names the unreadable room
    const refused = controller.downloadLibraryBackup();
    assert.equal(refused.ok, false);
    assert.equal(refused.incomplete, true);
    assert.equal(refused.partialAvailable, true);
    assert.deepEqual(refused.omittedIds, [room2.id]);
    assert.match(refused.error, /Quarto Corrompido/);
    assert.equal(exportedSessions, null);

    // 2. Explicit partial export preserves in-memory 'Atual' (never stale 'Antigo') and marks partial=true / complete=false
    const partial = controller.downloadLibraryBackup({ allowPartial: true });
    assert.equal(partial.ok, true);
    assert.equal(partial.partial, true);
    assert.equal(partial.complete, false);
    assert.equal(partial.count, 1);
    assert.equal(partial.expectedCount, 2);
    assert.deepEqual(partial.omittedIds, [room2.id]);
    assert.equal(exportedSessions.length, 1);
    assert.equal(exportedSessions[0].roomName, 'Atual');
  });
});
