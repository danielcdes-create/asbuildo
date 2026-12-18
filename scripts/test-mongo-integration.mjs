/**
 * Integração Atlas com banco temporário. Não usa nem altera `asbuildo`.
 * Uso: npm run mongo:test:integration
 */
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { recordTripleMeasure } from '../js/domain/session.js';
import { addPhotoDimension } from '../js/domain/photoDimensions.js';
import { nextPhotoVersion } from '../js/domain/photoDimensionMerge.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { addWidePhoto, createSession } from '../js/domain/session.js';
import { buildSessionFile } from '../js/domain/sessionFile.js';
import { auditMongo } from './audit-mongo.mjs';
import {
  closeAsbuildoMongo,
  connectAsbuildoMongo,
  getAsbuildoDb,
  resolveAsbuildoDbName,
} from './mongo-client.mjs';
import { ensureMongoSchema, formatMongoSetupError, VALIDATORS } from './ensure-mongo.mjs';
import { createMongoStore } from './mongo-store.mjs';
import { snapshotFromMongoDoc } from './mongo-documents.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const TINY_PNG_B =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP4z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function loadLocalEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  const text = fs.readFileSync(envPath, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] == null || process.env[key] === '') process.env[key] = value;
  }
}

function tempDbName() {
  const name = `asbuildo_it_${Date.now()}_${randomBytes(4).toString('hex')}`;
  return resolveAsbuildoDbName(name);
}

function sessionWithPhoto(fileName, dataUrl = TINY_PNG) {
  return addWidePhoto({ ...createSession(), roomName: fileName }, { dataUrl, fileName }).session;
}

async function restoreMediaValidator(db) {
  await db.command({
    collMod: 'media',
    validator: VALIDATORS.media,
    validationLevel: 'moderate',
    validationAction: 'error',
  });
}

async function run() {
  loadLocalEnv();
  const dbName = tempDbName();
  if (dbName === 'asbuildo' || !dbName.startsWith('asbuildo_it_')) {
    throw new Error('Database temporário recusado.');
  }
  const client = await connectAsbuildoMongo({ dbName });
  const db = await getAsbuildoDb({ client, dbName });
  let dropped = false;
  try {
    await ensureMongoSchema(db);
    const store = await createMongoStore({ db, client });
    const first = sessionWithPhoto('foto-a.png');
    const put = await store.putSession(
      { ...buildSessionFile(first, { includePhoto: true }), expectedServerRevision: 0 },
      {
        libraryMeta: {
          title: 'Cozinha IT',
          projectId: 'proj_integration_test',
          projectName: 'Obra IT',
        },
      }
    );
    assert.equal(put.ok, true, put.error);
    const tenthsSession = recordTripleMeasure(
      { ...createSession(), id: 'sess_it_tenths_10023', roomName: 'Grade décimos' },
      'wall_1_length',
      1002.3,
      1002.3,
      1002.3
    ).session;
    assert.equal(tenthsSession.measures.wall_1_length.asBuiltMm, 1002.3);
    const putTenths = await store.putSession(
      { ...buildSessionFile(tenthsSession, { includePhoto: false }), expectedServerRevision: 0 },
      {
        libraryMeta: {
          title: 'Grade 0,1',
          projectId: 'proj_it_tenths_x11',
          projectName: 'Obra tenths',
        },
      }
    );
    assert.equal(putTenths.ok, true, putTenths.error);
    const readTenths = await store.getSession(tenthsSession.id);
    assert.equal(readTenths.ok, true);
    assert.equal(readTenths.envelope.session.measures.wall_1_length.asBuiltMm, 1002.3);
    const offGrid = globalThis.structuredClone(
      await db.collection('sessions').findOne({ _id: tenthsSession.id })
    );
    offGrid._id = 'sess_it_offgrid_100237';
    offGrid.body.measures.wall_1_length.asBuiltMm = 1002.37;
    await assert.rejects(db.collection('sessions').insertOne(offGrid), (err) => {
      const code = err && typeof err === 'object' ? err.code : null;
      return code === 121 || /validat/i.test(String(err?.message || err));
    });
    const read = await store.getSession(first.id, { includePhoto: true });
    assert.equal(read.ok, true);
    assert.equal(read.envelope.session.widePhotos[0].dataUrl, TINY_PNG);
    assert.equal(
      (await db.collection('projects').findOne({ _id: 'proj_integration_test' })).roomCount,
      1
    );

    const metaOnly = buildSessionFile(first, { includePhoto: false, keepPhotoMeta: true });
    metaOnly.mediaSyncMode = 'merge';
    const kept = await store.putSession(
      { ...metaOnly, expectedServerRevision: put.serverRevision },
      { mediaSyncMode: 'merge' }
    );
    assert.equal(kept.ok, true, kept.error);
    const still = await store.getSession(first.id, { includePhoto: true });
    assert.equal(still.envelope.session.widePhotos[0].dataUrl, TINY_PNG);

    const second = sessionWithPhoto('foto-b.png', TINY_PNG_B);
    await db.command({
      collMod: 'media',
      validator: {
        $jsonSchema: {
          ...VALIDATORS.media.$jsonSchema,
          required: [...VALIDATORS.media.$jsonSchema.required, 'integrationLock'],
        },
      },
      validationLevel: 'moderate',
      validationAction: 'error',
    });
    await assert.rejects(
      store.putSession(
        { ...buildSessionFile(second, { includePhoto: true }), expectedServerRevision: 0 },
        {
          libraryMeta: {
            title: 'Banho IT',
            projectId: 'proj_integration_test',
            projectName: 'Obra IT',
          },
        }
      ),
      (error) => error?.code === 121 || /fail|validat/i.test(String(error?.message || error || ''))
    );
    await restoreMediaValidator(db);
    assert.equal(await db.collection('sessions').countDocuments({ _id: second.id }), 0);
    assert.equal(await db.collection('media').countDocuments({ sessionId: second.id }), 0);
    assert.equal(
      (await db.collection('projects').findOne({ _id: 'proj_integration_test' })).roomCount,
      1
    );
    assert.equal((await store.getSession(first.id, { includePhoto: true })).ok, true);

    const removed = await store.putSession(
      { ...metaOnly, expectedServerRevision: kept.serverRevision },
      {
        mediaSyncMode: 'merge',
        deletedMedia: [{ kind: 'wide', id: first.widePhotos[0].id }],
      }
    );
    assert.equal(removed.ok, true, removed.error);
    assert.equal(
      (await store.getSession(first.id, { includePhoto: true })).envelope.session.widePhotos.length,
      0
    );
    assert.equal(await db.collection('media').countDocuments({ sessionId: first.id }), 0);

    // New collection photos: separate immutable upload, optimistic commit and durable deletion.
    let photoSession = recordTripleMeasure(
      createSession({ profileId: 'essential' }),
      'wall_1_length',
      2383,
      2383,
      2383
    ).session;
    const photoStamp = new Date().toISOString();
    const sourceBytes = Buffer.from(TINY_PNG.split(',')[1], 'base64');
    const asset = {
      id: 'ma_integration',
      photoId: 'mp_integration',
      kind: 'original',
      mime: 'image/png',
      width: 1,
      height: 1,
      byteLength: sourceBytes.length,
      sha256: createHash('sha256').update(sourceBytes).digest('hex'),
      createdAt: photoStamp,
    };
    photoSession.measurementPhotoAssets = { [asset.id]: asset };
    photoSession.measurementPhotos = {
      [asset.photoId]: {
        id: asset.photoId,
        ownerStepId: 'wall_1_length',
        originalAssetId: asset.id,
        activeBaseId: asset.id,
        baseIds: [asset.id],
        caption: 'Fixture sintética de contrato',
        createdAt: photoStamp,
        version: nextPhotoVersion(null, 'device_test', 'op_fixture'),
        deleted: false,
      },
    };
    photoSession.measures.wall_1_length.attachments = [
      {
        id: 'att_fixture',
        measurementPhotoId: asset.photoId,
        dataUrl: '',
        fileName: 'fixture.png',
        addedAt: photoStamp,
      },
    ];
    photoSession = addPhotoDimension(
      photoSession,
      asset.photoId,
      { measureId: 'wall_1_length', valueKind: 'asBuilt' },
      'device_test'
    ).session;
    const upload = await store.putMeasurementAsset(photoSession.id, asset.id, {
      ...asset,
      dataUrl: TINY_PNG,
    });
    assert.equal(upload.ok, true, upload.error);
    assert.equal(upload.state, 'staged');
    const photoEnvelope = { ...buildSessionFile(photoSession), expectedServerRevision: 0 };
    const photoPut = await store.putSession(photoEnvelope);
    assert.equal(photoPut.ok, true, photoPut.error);
    assert.equal(photoPut.serverRevision, 1);
    assert.equal(photoPut.measurementMediaAvailability[asset.id], 'committed');
    assert.equal((await store.getMeasurementAsset(photoSession.id, asset.id)).state, 'committed');
    const photoRead = await store.getSession(photoSession.id);
    assert.deepEqual(photoRead.envelope.session.photoDimensions, photoSession.photoDimensions);
    assert.deepEqual(
      photoRead.envelope.session.measures.wall_1_length.acquisition,
      photoSession.measures.wall_1_length.acquisition
    );
    assert.equal((await store.putSession(photoEnvelope)).status, 409);
    const extraAsset = { ...asset, id: 'ma_integration_extra' };
    await store.putMeasurementAsset(photoSession.id, extraAsset.id, {
      ...extraAsset,
      dataUrl: TINY_PNG,
    });
    const changed = {
      ...photoSession,
      measurementPhotoAssets: {
        ...photoSession.measurementPhotoAssets,
        [extraAsset.id]: extraAsset,
      },
    };
    await db.command({
      collMod: 'projects',
      validator: {
        $jsonSchema: {
          ...VALIDATORS.projects.$jsonSchema,
          required: [...VALIDATORS.projects.$jsonSchema.required, 'integrationLock'],
        },
      },
      validationLevel: 'moderate',
      validationAction: 'error',
    });
    await assert.rejects(
      store.putSession(
        { ...buildSessionFile(changed), expectedServerRevision: 1 },
        { libraryMeta: { projectId: 'proj_photo_rollback', projectName: 'Rollback' } }
      )
    );
    await db.command({
      collMod: 'projects',
      validator: VALIDATORS.projects,
      validationLevel: 'moderate',
      validationAction: 'error',
    });
    assert.equal((await store.getSession(photoSession.id)).envelope.serverRevision, 1);
    assert.equal((await store.getMeasurementAsset(photoSession.id, extraAsset.id)).state, 'staged');
    await store.putSnapshot({
      id: 'snap_photo_test',
      sessionId: photoSession.id,
      savedAt: photoStamp,
      session: photoSession,
    });
    await store.deleteSession(photoSession.id);
    assert.equal(
      (await store.putSession({ ...photoEnvelope, expectedServerRevision: 1 })).status,
      410
    );
    assert.equal(
      (await store.putMeasurementAsset(photoSession.id, asset.id, { ...asset, dataUrl: TINY_PNG }))
        .status,
      410
    );
    assert.ok((await store.listSnapshots()).some((s) => s.id === 'snap_photo_test'));
    // SP07: retirement is durable authority in the existing collection, while
    // the exact historical body remains available for controlled data recovery.
    const snapshotBeforeDelete = await db
      .collection('snapshots')
      .findOne({ _id: 'snap_photo_test' });
    assert.equal((await store.deleteSnapshot('snap_photo_test')).ok, true);
    const retiredSnapshot = await db.collection('snapshots').findOne({ _id: 'snap_photo_test' });
    assert.equal(retiredSnapshot.deletedSnapshot.version, 1);
    assert.ok(Number.isFinite(Date.parse(retiredSnapshot.deletedSnapshot.deletedAt)));
    assert.ok(retiredSnapshot.deletedSnapshot.operationId);
    assert.deepEqual(retiredSnapshot.session, snapshotBeforeDelete.session);
    assert.ok(retiredSnapshot.savedAt instanceof Date);
    assert.ok(snapshotBeforeDelete.savedAt instanceof Date);
    assert.ok(Number.isFinite(retiredSnapshot.savedAt.getTime()));
    assert.equal(retiredSnapshot.savedAt.getTime(), snapshotBeforeDelete.savedAt.getTime());
    assert.equal(
      snapshotFromMongoDoc(retiredSnapshot),
      null,
      'Retired snapshot is hidden by the real reader'
    );
    const restartedStore = await createMongoStore({ db, client });
    assert.equal(
      (await restartedStore.listSnapshots()).some((s) => s.id === 'snap_photo_test'),
      false
    );
    const staleSnapshotPut = await restartedStore.putSnapshot({
      id: 'snap_photo_test',
      sessionId: photoSession.id,
      savedAt: photoStamp,
      session: photoSession,
    });
    assert.equal(staleSnapshotPut.ok, false);
    assert.equal(staleSnapshotPut.status, 410);
    assert.equal(staleSnapshotPut.code, 'SNAPSHOT_DELETED');
    assert.deepEqual(
      await db.collection('snapshots').findOne({ _id: 'snap_photo_test' }),
      retiredSnapshot
    );
    assert.equal((await restartedStore.deleteSnapshot('snap_photo_test')).ok, true);

    // DELETE of an identity not yet uploaded is still a durable intention.
    const absentSnapshotId = 'snap_absent_delete_it';
    assert.equal((await restartedStore.deleteSnapshot(absentSnapshotId)).status, 404);
    assert.equal(
      (
        await restartedStore.putSnapshot({
          id: absentSnapshotId,
          sessionId: first.id,
          savedAt: photoStamp,
          session: first,
        })
      ).status,
      410
    );
    const absentMarker = await db.collection('snapshots').findOne({ _id: absentSnapshotId });
    assert.equal(absentMarker.deletedSnapshot.version, 1);
    assert.equal(snapshotFromMongoDoc(absentMarker), null);
    const activeSnapshotId = 'snap_active_control_it';
    assert.equal(
      (
        await restartedStore.putSnapshot({
          id: activeSnapshotId,
          sessionId: tenthsSession.id,
          savedAt: photoStamp,
          session: tenthsSession,
        })
      ).ok,
      true
    );
    assert.deepEqual(
      (await restartedStore.listSnapshots()).map((s) => s.id),
      [activeSnapshotId]
    );

    const concurrentSnapshotId = 'snap_concurrent_delete_it';
    const snapshotRace = await Promise.all([
      restartedStore.putSnapshot({
        id: concurrentSnapshotId,
        sessionId: tenthsSession.id,
        savedAt: photoStamp,
        session: tenthsSession,
      }),
      restartedStore.deleteSnapshot(concurrentSnapshotId),
    ]);
    assert.ok(snapshotRace[0].ok || snapshotRace[0].status === 410);
    assert.ok(snapshotRace[1].ok || snapshotRace[1].status === 404);
    assert.equal(
      (await restartedStore.listSnapshots()).some((s) => s.id === concurrentSnapshotId),
      false
    );
    assert.equal(
      (
        await restartedStore.putSnapshot({
          id: concurrentSnapshotId,
          sessionId: tenthsSession.id,
          session: tenthsSession,
        })
      ).status,
      410
    );
    const stagedOnlyId = 'sess_concurrent_staging';
    await store.putMeasurementAsset(stagedOnlyId, asset.id, { ...asset, dataUrl: TINY_PNG });
    const concurrent = await Promise.all([
      store.putMeasurementAsset(stagedOnlyId, extraAsset.id, { ...extraAsset, dataUrl: TINY_PNG }),
      store.deleteSession(stagedOnlyId),
    ]);
    assert.equal(concurrent[1].ok, true);
    assert.ok(concurrent[0].ok || concurrent[0].status === 410);
    assert.equal(await db.collection('media').countDocuments({ sessionId: stagedOnlyId }), 0);
    assert.equal(
      (
        await store.putSession({
          ...buildSessionFile({ ...photoSession, id: stagedOnlyId }),
          expectedServerRevision: 0,
        })
      ).status,
      410
    );
    // A legal 16 MiB transport raster must never become a >16 MiB BSON document.
    const largeBytes = Buffer.alloc(16 * 1024 * 1024);
    Buffer.from(TINY_PNG.split(',')[1], 'base64').copy(largeBytes);
    const largeAsset = {
      ...asset,
      id: 'asset_large_transport',
      createdAt: '2026-11-01T12:00:00.000Z',
      byteLength: largeBytes.length,
      sha256: createHash('sha256').update(largeBytes).digest('hex'),
    };
    const largeBody = {
      ...largeAsset,
      dataUrl: 'data:image/png;base64,' + largeBytes.toString('base64'),
    };
    const largeId = 'sess_large_transport';
    assert.equal((await store.putMeasurementAsset(largeId, largeAsset.id, largeBody)).ok, true);
    assert.equal(await db.collection('mediaChunks').countDocuments({ sessionId: largeId }), 4);
    const largeRead = await store.getMeasurementAsset(largeId, largeAsset.id);
    assert.equal(largeRead.asset.dataUrl, largeBody.dataUrl);
    assert.equal((await store.putMeasurementAsset(largeId, largeAsset.id, largeBody)).ok, true);
    await store.deleteSession(largeId);
    assert.equal(await db.collection('mediaChunks').countDocuments({ sessionId: largeId }), 0);
    const report = await auditMongo(db);
    assert.equal(report.ok, true, JSON.stringify(report.findings));
    console.log(
      JSON.stringify({
        database: dbName,
        ok: true,
        checks: [
          'schema',
          'put-get',
          'mm-tenths-1002.3',
          'mm-off-grid-rejected',
          'keepPhotoMeta',
          'rollback',
          'delete',
          'measurement-assets',
          '16MiB-chunk-roundtrip-idempotence-delete',
          'photo-roundtrip',
          'optimistic-conflict',
          'asset-rollback',
          'tombstone',
          'concurrent-upload-delete-before-session',
          'snapshot-preserved',
          'SP07-snapshot-tombstone-durable-retained-body',
          'SP07-snapshot-reader-list-filter-restart',
          'SP07-stale-snapshot-upload-rejected',
          'SP07-absent-snapshot-delete-intention',
          'SP07-concurrent-snapshot-upload-delete',
          'SP03-media-ACK-committed-availability',
          'audit',
        ],
      })
    );
  } finally {
    await restoreMediaValidator(db).catch(() => {});
    if (db.databaseName.startsWith('asbuildo_it_') && db.databaseName !== 'asbuildo') {
      await db.dropDatabase();
      dropped = true;
    }
    await closeAsbuildoMongo();
  }
  if (!dropped) throw new Error('Database temporário não foi removido.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run().catch((error) => {
    console.error('[asbuildo] Integração MongoDB:', formatMongoSetupError(error));
    if (error instanceof Error && error.message) console.error(error.message);
    process.exitCode = 1;
  });
}
