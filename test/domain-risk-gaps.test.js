// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAcquisition } from '../js/domain/measurementAcquisition.js';
import { clarifyMeasurementPhotoToLineDrawing } from '../js/domain/xaiClient.js';
import { createMongoStore } from '../scripts/mongo-store.mjs';
import { COLLECTIONS } from '../scripts/mongo-documents.mjs';
import { createAppStore } from '../js/app/store.js';
import { createStorageAdapter } from '../js/app/adapters/storageAdapter.js';
import { createLibraryController } from '../js/app/controllers/libraryController.js';
import { createPrivacyAiController } from '../js/app/controllers/privacyAiController.js';
import {
  createSession,
  hydrateSession,
  recordTripleMeasure,
  setBasicDescription,
} from '../js/domain/session.js';
import { addWidePhoto } from '../js/domain/sessionPhotos.js';
import { buildSessionFile } from '../js/domain/sessionFile.js';
import { setPhotoLibraryFlag, sessionForPhotoSync } from '../js/domain/photoManagement.js';
import {
  observePhotoPoint,
  projectSurveyPoints,
  resolveSurveyPointConflict,
} from '../js/domain/surveyPoints.js';
import {
  MAX_SAFE_LINEAR_MM,
  normalizeDecimalString,
  parseUserLinear,
  parseTripleToMm,
} from '../js/domain/units.js';
import { reconcileSessionRevision } from '../js/domain/sessionReconciliation.js';
import { addProWall, undoLastProItem } from '../js/domain/proSequence.js';

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8AARAwMjDAGACwBA/9/8/9OAAAAAElFTkSuQmCC';

function makeMockStorage() {
  const map = new Map();
  return /** @type {any} */ ({
    get length() {
      return map.size;
    },
    key(i) {
      return [...map.keys()][i] ?? null;
    },
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(String(k), String(v));
    },
    removeItem(k) {
      map.delete(String(k));
    },
    clear() {
      map.clear();
    },
  });
}

function jsonRes(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Lacunas críticas de domínio, Mongo e sincronização resiliente (Fase 2 P0/P1)', () => {
  it('normalizeAcquisition rejeita timestamps +00:00, ciclo remoto incompleto, slots duplicados e aceita .sssZ válido (BUG-01)', () => {
    const entry = { reading1: 2450, reading2: 2450, reading3: 2450 };
    const validSample = {
      slot: 'reading1',
      mm: 2450,
      transport: 'tuya-ble',
      trigger: 'app',
      appliedAt: '2026-11-22T18:00:00.123Z',
      eventId: 'ev_1',
      receivedAt: '2026-11-22T18:00:00.120Z',
      frameSeq: 4,
      connectionEpoch: 'ep_1',
      operationId: 'op_1',
      correlation: 'verified-cycle',
      capabilityEvidenceId: 'cap_d9',
      unitEvidence: { dpId: 9, rawValue: 2450, dp8Raw: 118, canonicalUnit: 'mm' },
      reference: { mode: 'rear', source: 'userConfirmed', confirmedAt: '2026-11-22T17:59:00.000Z' },
    };

    const ok = normalizeAcquisition(
      {
        schemaVersion: 1,
        collectionRevisionId: 'mrev_1',
        sampleMode: 'repeat',
        samples: [validSample],
      },
      entry
    );
    assert.ok(ok);
    assert.equal(ok.samples[0].receivedAt, '2026-11-22T18:00:00.120Z');
    assert.equal(ok.samples[0].unitEvidence.dp8Raw, 118);

    // +00:00 (antigo to_rfc3339 sem millis Z) deve falhar com INVALID_ACQUISITION
    assert.throws(
      () =>
        normalizeAcquisition(
          {
            schemaVersion: 1,
            collectionRevisionId: 'mrev_1',
            sampleMode: 'repeat',
            samples: [{ ...validSample, receivedAt: '2026-11-22T18:00:00+00:00' }],
          },
          entry
        ),
      { code: 'INVALID_ACQUISITION' }
    );

    // trigger: 'app' sem capabilityEvidenceId ou correlation !== 'verified-cycle'
    assert.throws(
      () =>
        normalizeAcquisition(
          {
            schemaVersion: 1,
            collectionRevisionId: 'mrev_1',
            sampleMode: 'repeat',
            samples: [{ ...validSample, capabilityEvidenceId: '' }],
          },
          entry
        ),
      { code: 'INVALID_ACQUISITION' }
    );

    // sampleMode: 'spatial' sem spatialPointKey
    assert.throws(
      () =>
        normalizeAcquisition(
          {
            schemaVersion: 1,
            collectionRevisionId: 'mrev_1',
            sampleMode: 'spatial',
            samples: [validSample],
          },
          entry
        ),
      { code: 'INVALID_ACQUISITION' }
    );

    // Slots duplicados
    assert.throws(
      () =>
        normalizeAcquisition(
          {
            schemaVersion: 1,
            collectionRevisionId: 'mrev_1',
            sampleMode: 'repeat',
            samples: [validSample, { ...validSample }],
          },
          entry
        ),
      { code: 'INVALID_ACQUISITION' }
    );
  });

  it('clarifyMeasurementPhotoToLineDrawing aceita foto de ponto >6 MiB até 16 MiB e rejeita >16 MiB (BUG-03)', async () => {
    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const image = Buffer.from(TINY_PNG.split(',')[1], 'base64');
    const ancillary = Buffer.alloc(7 * 1024 * 1024 + 12);
    ancillary.writeUInt32BE(ancillary.length - 12, 0);
    ancillary.write('vpAg', 4);
    const sevenMiB = Buffer.concat([image.subarray(0, -12), ancillary, image.subarray(-12)]);
    const dataUrl7MiB = `data:image/png;base64,${sevenMiB.toString('base64')}`;
    const config = {
      apiKey: 'fake',
      configured: true,
      baseUrl: 'https://api.x.ai/v1',
      imageModel: 'test-edit',
      customBaseUrl: false,
    };

    let capturedBody = null;
    const okRes = await clarifyMeasurementPhotoToLineDrawing(dataUrl7MiB, {
      config,
      fetchImpl: async (_url, init) => {
        capturedBody = JSON.parse(String(init?.body || '{}'));
        return jsonRes(200, {
          data: [{ b64_json: TINY_PNG.split(',')[1] }],
        });
      },
    });
    assert.equal(okRes.dataUrl.startsWith('data:image/png;base64,'), true);
    assert.equal(typeof capturedBody?.image?.url, 'string');

    const seventeenMiB = Buffer.concat([pngHeader, Buffer.alloc(17 * 1024 * 1024)]);
    const dataUrl17MiB = `data:image/png;base64,${seventeenMiB.toString('base64')}`;
    await assert.rejects(
      () =>
        clarifyMeasurementPhotoToLineDrawing(dataUrl17MiB, {
          config,
          fetchImpl: async () => {
            throw new Error('não deve chamar rede para >16 MiB');
          },
        }),
      /16\s*MB|inválida|limite/i
    );
  });

  it('mongo-store getSession devolve 410 SESSION_DELETED quando o ID consta em sessionTombstones (BUG-10)', async () => {
    const tombstones = new Map([['sess_deleted_1', { _id: 'sess_deleted_1', kind: 'session' }]]);
    const fakeDb = {
      databaseName: 'asbuildo_test',
      collection(name) {
        return {
          async findOne(filter) {
            if (name === COLLECTIONS.sessionTombstones) {
              return tombstones.get(filter._id) || null;
            }
            return null;
          },
          find() {
            return { sort: () => ({ toArray: async () => [] }), toArray: async () => [] };
          },
        };
      },
    };

    const store = await createMongoStore({
      db: /** @type {any} */ (fakeDb),
    });

    const deleted = await store.getSession('sess_deleted_1');
    assert.equal(deleted?.ok, false);
    assert.equal(deleted?.status, 410);
    assert.equal(deleted?.code, 'SESSION_DELETED');

    const missing = await store.getSession('sess_never_existed');
    assert.equal(missing?.ok, false);
    assert.equal(missing?.status, 404);
  });

  it('libraryController.syncOnlineNow continua sincronizando demais cômodos, snapshots e catálogo após falha parcial (BUG-10 / AUD-25)', async () => {
    const local = makeMockStorage();
    const tokenStore = makeMockStorage();
    const storage = createStorageAdapter({ local });

    let room1 = setBasicDescription(createSession(), 'Quarto 1 Falha');
    room1 = recordTripleMeasure(room1, 'wall_1_length', 3000, 3000, 3000).session;
    let room2 = setBasicDescription(createSession(), 'Quarto 2 Sucesso');
    room2 = recordTripleMeasure(room2, 'wall_1_length', 3500, 3500, 3500).session;
    let remoteRoom3 = setBasicDescription(createSession(), 'Quarto 3 Remoto');
    remoteRoom3 = recordTripleMeasure(remoteRoom3, 'wall_1_length', 4200, 4200, 4200).session;

    storage.saveSessionToLibrary(room1);
    storage.saveSessionToLibrary(room2);
    storage.pushSessionSnapshot(room2, { reason: 'manual', title: 'Snap Q2' });
    const deadSnap = storage.pushSessionSnapshot(room1, {
      reason: 'manual',
      title: 'Snap Tombstone',
    });

    const store = createAppStore({
      session: room1,
      library: storage.loadLibrary(),
    });

    /** @type {string[]} */
    const pushedIds = [];
    let catalogSynced = false;
    let catalogItems = [];

    const network = {
      resetSyncState: () => {},
      fetchSyncStatus: async () => jsonRes(200, { ok: true, syncEnabled: true, entryCount: 2 }),
      retryMeasurementTransfers: async () => ({ ok: true, pendingCount: 0, failedCount: 0 }),
      putSyncSession: async (id) => {
        pushedIds.push(id);
        if (id === room1.id) {
          return jsonRes(500, { ok: false, error: 'Falha transitória no Quarto 1' });
        }
        return jsonRes(200, { ok: true, id, serverRevision: 1, entry: { id } });
      },
      fetchSyncLibrary: async () =>
        jsonRes(200, {
          ok: true,
          library: {
            entries: [
              { id: room2.id, title: 'Quarto 2 Sucesso', updatedAt: room2.updatedAt },
              { id: remoteRoom3.id, title: 'Quarto 3 Remoto', updatedAt: remoteRoom3.updatedAt },
            ],
          },
        }),
      fetchSyncSession: async (id) => {
        if (id === remoteRoom3.id) {
          return jsonRes(200, {
            ...buildSessionFile(remoteRoom3),
            serverRevision: 1,
            measurementMediaAvailability: {},
            entry: { id, title: 'Quarto 3 Remoto' },
          });
        }
        return jsonRes(404, { ok: false });
      },
      acceptSyncBase: async () => ({ ok: true }),
      putSyncSnapshot: async (id) => {
        if (id === deadSnap.snapshot?.id) {
          return jsonRes(410, { ok: false, code: 'SNAPSHOT_DELETED' });
        }
        return jsonRes(200, { ok: true, id });
      },
      fetchSyncSnapshots: async () => jsonRes(200, { ok: true, items: [] }),
      fetchSyncCatalog: async () => jsonRes(200, { ok: true, items: [] }),
      putSyncCatalog: async (body) => {
        catalogSynced = true;
        catalogItems = body.items;
        return jsonRes(200, { ok: true, items: catalogItems });
      },
    };

    const ctl = createLibraryController(store, {
      storage,
      files: /** @type {any} */ ({ downloadSessionFile: async () => ({ ok: true }) }),
      network: /** @type {any} */ (network),
      sessionStorage: tokenStore,
      ensureSession: (s) => hydrateSession(s),
      restoreStepIndex: () => {},
      confirm: async () => true,
      customProfiles: /** @type {any} */ ({
        list: () => catalogItems,
        mergeFromRemote: (items) => items,
      }),
      onlineSyncDelayMs: -1,
    });
    assert.equal(ctl.saveSyncToken('tok-resilience-2026-valid').ok, true);

    const res = await ctl.syncOnlineNow();
    assert.equal(res.ok, false);
    assert.match(String(res.error), /Quarto 1/);
    assert.deepEqual(pushedIds, [room1.id, room2.id]);
    assert.equal(res.pushed, 1);
    assert.equal(res.pulled, 1);
    assert.equal(catalogSynced, true);
    assert.ok(storage.loadSessionById(remoteRoom3.id));
    assert.equal(
      storage.listSnapshotSummaries().some((s) => s.id === deadSnap.snapshot?.id),
      false
    );
  });

  it('privacyAiController respeita deps.navigator offline e deps.localStorage isolado sem vazar para globais (BUG-10)', async () => {
    let s = createSession();
    s = addWidePhoto(s, { dataUrl: TINY_PNG, fileName: 'p.png' }).session;
    const store = createAppStore({ session: s });
    const ls = makeMockStorage();
    let statusCalled = false;
    const ctl = createPrivacyAiController(store, {
      localStorage: ls,
      navigator: /** @type {any} */ ({ onLine: false }),
      confirm: async () => true,
      persist: () => ({ ok: true }),
      network: /** @type {any} */ ({
        fetchAiStatus: async () => {
          statusCalled = true;
          return jsonRes(200, { ok: true });
        },
      }),
    });

    const status = await ctl.refreshAiStatus();
    assert.equal(status.aiProxyAvailable, false);
    assert.equal(store.getState().aiProxyAvailable, false);
    assert.equal(statusCalled, false);
    const consentOk = await ctl.ensureAiPhotoConsent();
    assert.deepEqual(consentOk, { ok: true, granted: true });
    assert.ok(ls.getItem('asbuildo_ai_photo_consent_v1'));
  });

  it('sessionForPhotoSync, surveyPoints, reconcileSessionRevision e units cobrem invariantes críticos de borda', () => {
    // 1. units: MAX_SAFE_LINEAR_MM, milhar assinado pt-BR, rejeição de espaço inválido e m²/m³
    assert.equal(normalizeDecimalString('-1.250', 'pt-BR', 'mm'), '-1250');
    assert.equal(normalizeDecimalString('1 2', 'pt-BR', 'mm'), 'NaN');
    assert.equal(parseUserLinear('12 m²').ok, false);
    assert.equal(parseUserLinear(MAX_SAFE_LINEAR_MM + 1000).ok, false);
    const negTriple = parseTripleToMm('-1.250', '-1.250', '-1.250', {
      defaultUnit: 'mm',
      locale: 'pt-BR',
      allowNegative: true,
    });
    assert.equal(negTriple.ok, true);
    if (negTriple.ok) assert.deepEqual(negTriple.mm, [-1250, -1250, -1250]);

    // 2. sessionForPhotoSync oculta foto marcada syncExcluded e seus descendentes
    let photoSess = createSession();
    photoSess = addWidePhoto(photoSess, { dataUrl: TINY_PNG, fileName: 'secret.png' }).session;
    const wideId = photoSess.widePhotos[0].id;
    photoSess.photoOverlays = {
      [wideId]: {
        id: wideId,
        width: 100,
        height: 100,
        calibration: null,
        annotations: {},
        library: { favorite: false, cover: false, syncExcluded: false },
        version: { vector: { w1: 1 }, writerId: 'w1', opId: 'op_1' },
      },
    };
    photoSess.clarifiedPhotos = [
      {
        id: 'clar_1',
        sourceImageId: wideId,
        dataUrl: TINY_PNG,
        addedAt: '2026-11-22T00:00:00.000Z',
      },
    ];
    photoSess = setPhotoLibraryFlag(photoSess, wideId, 'syncExcluded', true, 'w1');
    const filtered = sessionForPhotoSync(photoSess);
    assert.equal(filtered.widePhotos.length, 0);
    assert.equal(filtered.clarifiedPhotos.length, 0);
    assert.equal(filtered.widePhotoDataUrl, null);

    // 3. surveyPoints: observação, reuso em raio <=2 mm, bloqueio de export com conflito e resolução
    let spSess = recordTripleMeasure(createSession(), 'wall_1_length', 1000, 1000, 1000).session;
    const calibratedOverlay = {
      id: 'img_1',
      width: 1000,
      height: 500,
      view: { rotation: 0, flip: false, crop: { u: 0, v: 0, w: 1, h: 1 } },
      calibration: {
        kind: 'baseline',
        wallId: 'wall_1',
        measureId: 'wall_1_length',
        lengthMm: 1000,
        a: { u: 0, v: 0.5 },
        b: { u: 1, v: 0.5 },
      },
      annotations: {},
    };
    const obs1 = observePhotoPoint(spSess, calibratedOverlay, { u: 0.5, v: 0.5 }, 'w1');
    spSess = { ...spSess, surveyPoints: obs1.surveyPoints };
    const obsReuse = observePhotoPoint(spSess, calibratedOverlay, { u: 0.501, v: 0.5 }, 'w1');
    assert.equal(obsReuse.pointId, obs1.pointId);

    const pt = spSess.surveyPoints[obs1.pointId];
    spSess = {
      ...spSess,
      surveyPointConflicts: {
        spc_1: {
          id: 'spc_1',
          entityId: obs1.pointId,
          variants: [
            pt,
            { ...pt, x: 600, version: { vector: { w2: 1 }, writerId: 'w2', opId: 'op_b' } },
          ],
        },
      },
    };
    const overlayWithPoint = {
      ...calibratedOverlay,
      annotations: {
        ann_1: { id: 'ann_1', pointId: obs1.pointId, deleted: false, points: [{ u: 0.5, v: 0.5 }] },
      },
    };
    assert.throws(
      () => projectSurveyPoints(overlayWithPoint, spSess, { forExport: true }),
      /Resolva o conflito/
    );
    const resolved = resolveSurveyPointConflict(spSess, 'spc_1', 1, 'w1');
    assert.equal(resolved.surveyPoints[obs1.pointId].x, 600);
    assert.equal(Object.keys(resolved.surveyPointConflicts).length, 0);

    // 4. reconcileSessionRevision purga medidas de item removido em proSequenceRemovedIds
    let base = createSession();
    const added = addProWall(base);
    base = recordTripleMeasure(added.session, added.item.lengthMeasureId, 2800, 2800, 2800).session;
    const undone = undoLastProItem(base);
    assert.equal(undone.ok, true);
    const reconciled = reconcileSessionRevision(base, undone.session, base);
    assert.equal(reconciled.measures[added.item.lengthMeasureId], undefined);
  });
});
