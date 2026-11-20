import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAppStore } from '../js/app/store.js';
import {
  createSession,
  isMeasureResolved,
  classifyMeasureForChecklist,
} from '../js/domain/session.js';
import { createLibraryController } from '../js/app/controllers/libraryController.js';
import { buildSessionFile, parseSessionFile } from '../js/domain/sessionFile.js';
import { measureProgressForSession, measureStepsForSession } from '../js/app/sessionHelpers.js';

test('progresso e checklist concordam para todos os estados, inclusive resíduos de valores antigos', () => {
  const s = createSession({ profileId: 'generic' });
  const id = measureStepsForSession(s).find(
    (m) => m.required !== false && m.countsInProgress !== false
  ).id;
  for (const entry of [
    { status: 'ok', asBuiltMm: 1200 },
    { status: 'unmeasured', asBuiltMm: 1200 },
    { status: 'later', asBuiltMm: 1200 },
    { status: 'pending', asBuiltMm: 1200 },
    { status: 'recollect', asBuiltMm: 1200 },
    { status: 'ok', asBuiltMm: NaN },
    { status: 'ok', asBuiltMm: '1200' },
    { status: 'absent', asBuiltMm: null },
    { status: 'ok', asBuiltMm: 1200, needsRecollect: true },
  ]) {
    const kind = classifyMeasureForChecklist(entry);
    const session = { ...s, measures: { [id]: entry } };
    const progress = measureProgressForSession(session);
    assert.equal(progress.measured, kind === 'ok' ? 1 : 0, JSON.stringify(entry));
    assert.equal(isMeasureResolved(entry), kind === 'ok' || kind === 'absent');
  }
});

test('importação atrasada não substitui nem mescla o ambiente aberto depois', async () => {
  for (const mode of ['new', 'replace', 'merge']) {
    const origin = createSession(),
      store = createAppStore({ session: origin });
    let release,
      writes = 0;
    const pending = new Promise((r) => {
      release = r;
    });
    const controller = createLibraryController(store, {
      files: { readTextFile: () => pending, parseSessionFile },
      storage: {
        saveSessionToLibrary: () => {
          writes++;
        },
      },
      ensureSession: (s) => s,
      restoreStepIndex: () => {},
    });
    const job = controller.importSessionFile({}, { mode });
    const next = createSession();
    store.setState({ session: next });
    release({ ok: true, text: JSON.stringify(buildSessionFile(origin)) });
    const result = await job;
    assert.equal(result.cancelled, true);
    assert.equal(store.getState().session.id, next.id);
    assert.equal(writes, 0);
  }
});

test('restauração de backup termina na biblioteca sem tirar o usuário de outro ambiente', async () => {
  const origin = createSession(),
    next = createSession(),
    restored = createSession();
  const store = createAppStore({ session: origin });
  let release, activeId;
  const pending = new Promise((r) => {
    release = r;
  });
  const controller = createLibraryController(store, {
    files: {
      readTextFile: () => pending,
      parseLibraryBackup: () => ({ ok: true, sessions: [restored], meta: { total: 1 } }),
    },
    storage: {
      saveSessionToLibrary: () => ({ ok: true }),
      importSessionAsNew: (s) => ({ ok: true, session: s, library: { entries: [] } }),
      loadLibrary: () => ({ activeId, entries: [] }),
      setActiveSessionId: (id) => {
        activeId = id;
      },
    },
    ensureSession: (s) => s,
    restoreStepIndex: () => {
      throw Error('Não deve navegar');
    },
  });
  const job = controller.restoreLibraryBackup({});
  store.setState({ session: next });
  release({ ok: true, text: '{}' });
  const result = await job;
  assert.equal(result.background, true);
  assert.equal(result.restored, 1);
  assert.equal(store.getState().session.id, next.id);
  assert.equal(activeId, next.id);
});

test('download de sync não mescla no ambiente aberto enquanto a resposta estava pendente', async () => {
  const origin = createSession(),
    remote = createSession(),
    store = createAppStore({ session: origin });
  let release;
  const pending = new Promise((r) => {
    release = r;
  });
  const controller = createLibraryController(store, {
    sessionStorage: { getItem: () => 'valid-test-token-1234' },
    network: { fetchSyncSession: () => pending },
    storage: {
      saveSessionToLibrary: () => {
        throw Error('Não deve gravar');
      },
    },
    ensureSession: (s) => s,
    restoreStepIndex: () => {},
  });
  const job = controller.pullFromSync({ remoteId: remote.id, mode: 'merge' });
  const next = createSession();
  store.setState({ session: next });
  release({ ok: true, json: async () => buildSessionFile(remote) });
  const result = await job;
  assert.equal(result.ok, false);
  assert.match(result.error, /ambiente mudou/);
  assert.equal(store.getState().session.id, next.id);
});
