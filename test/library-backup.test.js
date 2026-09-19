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
