import { scene, reading, mem } from './helpers/audit-v233-scene.js';
import { createStorageAdapter } from '../js/app/adapters/storageAdapter.js';
import { createLibraryController } from '../js/app/controllers/libraryController.js';
import { createNetworkAdapter } from '../js/app/adapters/networkAdapter.js';
import { saveSyncToken } from '../js/domain/sessionSync.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
for (const mode of ['baseline', 'duringPut', 'remoteMove', '410direct'])
  test('ASB-12 e 13: sincronização ' + mode, async () => {
    const { s, mid } = scene(),
      id = s.id;
    const local = mem(),
      storage = createStorageAdapter({ local, session: mem() }),
      start = reading(s, mid, 100);
    storage.saveSessionToLibrary(start);
    saveSyncToken('f'.repeat(30), local);
    let st = { session: start, library: storage.loadLibrary() };
    const store = {
      getState: () => st,
      setState: (p) => (st = { ...st, ...p }),
      subscribe: () => {},
    };
    let n = 0;
    const data = [];
    const json = (v, status = 200) =>
      new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } });
    const remote =
      mode === 'remoteMove' ? { ...start, workId: 'obra_xyz', workName: 'Obra B' } : start;
    const network = createNetworkAdapter({
      fetch: async (url, opts) => {
        if (opts.method !== 'PUT')
          return json({
            session: remote,
            serverRevision: 2,
            entry: { projectId: remote.workId, projectName: remote.workName, title: 'Sala' },
          });
        const b = JSON.parse(opts.body);
        n++;
        data.push([
          n,
          b.expectedServerRevision,
          b.session.measures[mid].asBuiltMm,
          b.libraryMeta.projectId,
          b.session.workId,
        ]);
        if (n === 1 && mode !== '410direct') return json({ code: 'VERSION_CONFLICT' }, 409);
        if ((n === 2 && mode === 'duringPut') || (n === 1 && mode === '410direct')) {
          store.setState({ session: reading(st.session, mid, 110) });
          assert.equal(ctrl.persist({ online: false }).ok, true);
          assert.equal(storage.loadSessionById(id).measures[mid].asBuiltMm, 110);
        }
        if (mode === '410direct' || (mode === 'duringPut' && n > 2))
          return json({ code: 'SESSION_DELETED' }, 410);
        return json({ ok: true, id, serverRevision: n + 1, measurementMediaAvailability: {} });
      },
    });
    await network.acceptSyncBase(id, start, 1);
    const ctrl = createLibraryController(store, {
      storage,
      sessionStorage: local,
      ensureSession: (s) => s,
      restoreStepIndex: () => {},
      setTimeout: () => 0,
      network,
    });
    for (let i = 0; i < (mode === '410direct' ? 1 : 2); i++) {
      const r = await ctrl.pushActiveToSync();
      const base = await network.getSyncBase(id);
      if (mode === 'duringPut' && i === 0) assert.equal(base.session.measures[mid].asBuiltMm, 100);
      if (mode === 'remoteMove') {
        assert.equal(base.session.workId, 'obra_xyz');
        assert.equal(data.at(-1)[3], 'obra_xyz');
      }
      if (mode === '410direct' || (mode === 'duringPut' && i === 1)) {
        assert.ok(r.recoveredId);
        assert.equal(storage.loadSessionById(r.recoveredId).measures[mid].asBuiltMm, 110);
      }
    }
  });

const { createSession, hydrateSession } = await import('../js/domain/session.js');
const {
  addSurveyProject,
  deleteSurveyProject,
  duplicateSurveyProject,
  transferSurveyProjectBetweenRooms,
} = await import('../js/domain/surveyProjects.js');
const { reconcileSessionRevision } = await import('../js/domain/sessionReconciliation.js');
const { photo } = await import('./helpers/audit-v233-scene.js');

test('ASB-15, 17 e 18: conflito em transferência, cópia de fotos e exclusão concorrente', () => {
  const { s, pid, mid } = scene();
  const conflict = reconcileSessionRevision(s, reading(s, mid, 100), reading(s, mid, 110));
  assert.throws(
    () =>
      transferSurveyProjectBetweenRooms(conflict, createSession(), pid, {
        confirmedWithMeasures: true,
      }),
    /conflitos/
  );
  const withPhoto = photo(reading(s, mid, 100), mid);
  const copies = new Map();
  const duplicate = hydrateSession(
    duplicateSurveyProject(withPhoto, pid, { includeMeasures: true, assetCopies: copies })
  );
  assert.equal(Object.keys(duplicate.measurementPhotos).length, 2);
  assert.deepEqual([...copies.values()], ['assetprobe']);
  const sibling = addSurveyProject(s, { kind: 'wall', name: 'Parede B' });
  const taken = photo(sibling, mid);
  const deleted = deleteSurveyProject(sibling, pid);
  for (const [local, remote] of [
    [taken, deleted],
    [deleted, taken],
  ]) {
    const merged = reconcileSessionRevision(sibling, local, remote);
    assert.equal(merged.measurementPhotos.photoprobe, undefined);
    assert.equal(merged.measurementPhotoAssets.assetprobe, undefined);
  }
});

test('ASB-14: mesma chave após reinício conserva nova leitura e variantes pós-reset', () => {
  const id = 'pro_ceiling_height_default';
  const whole = addSurveyProject(createSession(), { kind: 'room', name: 'Original' });
  const old = reading(whole, id, 2599);
  const clean = addSurveyProject(deleteSurveyProject(old, 'whole'), { kind: 'room', name: 'Novo' });
  function withHeight(value) {
    const next = reading(whole, id, value);
    next.measures[id].updatedAt = new Date(Date.parse(clean.wholeResetAt) + 100).toISOString();
    return hydrateSession({ ...clean, measures: next.measures });
  }
  const fresh = withHeight(2610);
  for (const [local, remote] of [
    [fresh, old],
    [old, fresh],
  ]) {
    assert.equal(reconcileSessionRevision(old, local, remote).measures[id]?.asBuiltMm, 2610);
  }
  const merged = reconcileSessionRevision(clean, fresh, withHeight(2620));
  assert.ok(
    Object.values(merged.measureConflicts).some(
      (c) => c.measureId === id && c.variants.length === 2
    )
  );
});

test('ASB-20: backup parcial restaura os metadados e só aceita ausências declaradas', async () => {
  const { buildMeasurementPhotoBackup } =
    await import('../js/app/adapters/measurementPhotoExportAdapter.js');
  const { prepareMeasurementBackupImport } =
    await import('../js/app/adapters/measurementPhotoTransfer.js');
  const { s, mid } = scene();
  const session = photo(s, mid);
  const partial = await buildMeasurementPhotoBackup(
    session,
    { getAsset: async () => null },
    { allowPartial: true }
  );
  const journals = [];
  const media = { putJournal: async (entry) => journals.push(entry) };
  await prepareMeasurementBackupImport(partial, 'sess_new', media);
  assert.deepEqual(journals[0].assetIds, []);
  await assert.rejects(
    () =>
      prepareMeasurementBackupImport(
        { ...partial, missingMeasurementAssetIds: [] },
        'sess_new',
        media
      ),
    /faltando imagens/
  );
});

test('ASB-16: movimentação com foto sem bytes conserva o projeto na origem', async () => {
  const { copyMeasurementSessionAssets } =
    await import('../js/app/adapters/measurementPhotoTransfer.js');
  const { s, pid, mid } = scene();
  const source = photo(reading(s, mid, 100), mid);
  const target = { ...createSession(), roomName: 'Cozinha' };
  const local = mem();
  const storage = createStorageAdapter({ local, session: mem() });
  storage.saveSessionToLibrary(target);
  storage.saveSessionToLibrary(source);
  let state = { session: source, library: storage.loadLibrary() };
  const store = {
    getState: () => state,
    setState: (patch) => {
      state = { ...state, ...patch };
    },
    subscribe: () => {},
  };
  storage.copySessionAssets = (session, id) =>
    copyMeasurementSessionAssets(session, id, {
      getAsset: async () => null,
      putJournal: async () => {},
    });
  const controller = createLibraryController(store, {
    storage,
    sessionStorage: local,
    ensureSession: (value) => value,
    restoreStepIndex: () => {},
    setTimeout: () => 0,
  });
  const moved = await controller.moveProjectBetweenRooms(source.id, target.id, pid, {
    confirmedWithMeasures: true,
  });
  assert.equal(moved.ok, false);
  assert.ok(
    storage.loadSessionById(source.id).surveyProjects.some((project) => project.id === pid)
  );
  assert.equal(storage.loadSessionById(target.id).measurementPhotos.photoprobe, undefined);
});
