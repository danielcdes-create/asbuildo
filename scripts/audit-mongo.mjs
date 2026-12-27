import { createHash } from 'node:crypto';
/** Read-only audit of the Asbuildo MongoDB model and document references. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDotEnv } from '../js/domain/aiConfig.js';
import { isSafeImageDataUrl } from '../js/domain/mediaPolicy.js';
import { joinMeasurementMedia } from './measurement-media-chunks.mjs';
import { resolveCanonicalMeasureId } from '../js/domain/measureIds.js';
import {
  COLLECTIONS,
  MEDIA_KIND,
  splitSessionForMongo,
  joinSessionFromMongo,
  mediaReferenceIds,
  snapshotFromMongoDoc,
} from './mongo-documents.mjs';
import {
  VALIDATORS,
  INDEXES,
  MONGO_SCHEMA_REVISION,
  formatMongoSetupError,
} from './ensure-mongo.mjs';
import { getAsbuildoDb, closeAsbuildoMongo } from './mongo-client.mjs';

function isRecord(value) {
  return Boolean(value && Object.prototype.toString.call(value) === '[object Object]');
}

/** Recurse measureConflicts (and nested variants) for leftover data:image. */
function valueHasDataImage(value) {
  if (typeof value === 'string') return /data:image\//i.test(value);
  if (Array.isArray(value)) return value.some(valueHasDataImage);
  if (isRecord(value)) return Object.values(value).some(valueHasDataImage);
  return false;
}

// Object order does not change a validator. Array order is retained, including
// ordered index key pairs: compound index prefixes determine supported queries.
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, canonical(value[key])])
  );
}

function equivalent(left, right) {
  return JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
}

function sameIndexKey(left, right) {
  return (
    isRecord(left) && isRecord(right) && equivalent(Object.entries(left), Object.entries(right))
  );
}

/** Enumerate raw metadata without silently treating malformed arrays as empty. */
function mediaDescriptors(body, malformed = () => {}) {
  const descriptors = [];
  function photos(value, kind, field, stepId = null) {
    if (value == null) return;
    if (!Array.isArray(value)) {
      malformed(field);
      return;
    }
    for (const photo of value) {
      if (!isRecord(photo)) {
        malformed(field);
        continue;
      }
      if (!photo.measurementPhotoId) descriptors.push({ ...photo, kind, stepId });
    }
  }
  photos(body.widePhotos, MEDIA_KIND.wide, 'widePhotos');
  photos(body.clarifiedPhotos, MEDIA_KIND.clarified, 'clarifiedPhotos');
  if (body.measures != null && !isRecord(body.measures)) malformed('measures');
  for (const [stepId, entry] of Object.entries(isRecord(body.measures) ? body.measures : {})) {
    if (!isRecord(entry)) {
      malformed(`measures.${stepId}`);
      continue;
    }
    photos(
      entry.attachments,
      MEDIA_KIND.attachment,
      `measures.${stepId}.attachments`,
      resolveCanonicalMeasureId(stepId)
    );
  }
  if (body.widePhotoDataUrl === '' || isSafeImageDataUrl(body.widePhotoDataUrl))
    descriptors.push({
      id: 'legacy',
      kind: MEDIA_KIND.legacyWide,
      stepId: null,
      dataUrl: body.widePhotoDataUrl,
    });
  return descriptors;
}

function descriptorKey(descriptor) {
  return JSON.stringify([descriptor.kind, descriptor.stepId, descriptor.id]);
}

/** @param {import('mongodb').Db} db */
export async function auditMongo(db) {
  const acceptedMissingMedia = JSON.parse(
    await fs.readFile(
      new URL('../asbuildo-server/src/audit-accepted-missing-media.json', import.meta.url),
      'utf8'
    )
  );
  const report = {
    capturedAt: new Date().toISOString(),
    database: db.databaseName,
    expectedSchemaRevision: MONGO_SCHEMA_REVISION,
    collections: {},
    findings: [],
  };
  const present = new Set();
  for (const name of Object.values(COLLECTIONS)) {
    const info = await db.listCollections({ name }).toArray();
    if (!info.length) {
      report.findings.push({ kind: 'missing_collection', collection: name });
      continue;
    }
    if (info[0].type && info[0].type !== 'collection') {
      report.findings.push({
        kind: 'unexpected_collection_type',
        collection: name,
        type: info[0].type,
      });
      continue;
    }
    const collection = db.collection(name);
    present.add(name);
    const indexes = await collection.listIndexes().toArray();
    const options = info[0].options || {};
    const invalidFilter = { $nor: [VALIDATORS[name]] };
    const invalidCount = await collection.countDocuments(invalidFilter);
    const invalidIds = invalidCount
      ? (
          await collection
            .find(invalidFilter, { projection: { _id: 1 } })
            .limit(20)
            .toArray()
        ).map((row) => row._id)
      : [];
    const sizes = await collection
      .aggregate([{ $group: { _id: null, maxBsonBytes: { $max: { $bsonSize: '$$ROOT' } } } }])
      .toArray();
    report.collections[name] = {
      count: await collection.countDocuments({}),
      invalidCount,
      invalidIds,
      maxBsonBytes: sizes[0]?.maxBsonBytes || 0,
      indexes,
      options,
    };
    if (invalidCount)
      report.findings.push({
        kind: 'invalid_documents',
        collection: name,
        count: invalidCount,
        ids: invalidIds,
      });
    if (!equivalent(options.validator || {}, VALIDATORS[name]))
      report.findings.push({ kind: 'validator_drift', collection: name });
    if (
      options.validationAction !== 'error' ||
      !['moderate', 'strict'].includes(options.validationLevel)
    )
      report.findings.push({ kind: 'validation_options_drift', collection: name });
    for (const expected of INDEXES[name] || []) {
      const keyMatches = indexes.filter((index) => sameIndexKey(index.key, expected.key));
      if (!keyMatches.length) {
        report.findings.push({ kind: 'missing_index', collection: name, name: expected.name });
        continue;
      }
      const expUnique = Boolean(expected.unique);
      const expPartial = expected.partialFilterExpression ?? null;
      const expExpire = expected.expireAfterSeconds ?? null;
      const optionsMatch = keyMatches.some(
        (index) =>
          Boolean(index.unique) === expUnique &&
          equivalent(index.partialFilterExpression ?? null, expPartial) &&
          (index.expireAfterSeconds ?? null) === expExpire
      );
      if (!optionsMatch) {
        report.findings.push({
          kind: 'index_options_drift',
          collection: name,
          name: expected.name,
        });
      }
    }
  }
  const scan = (name, options = {}) =>
    present.has(name) ? db.collection(name).find({}, { batchSize: 8, ...options }) : [];
  const mediaCol = db.collection('media');
  const mediaChunksCol = db.collection('mediaChunks');
  const fetchAssetChunks = async (sessionId, assetId) =>
    mediaChunksCol.find({ sessionId, assetId }).toArray();
  const fetchInlineDataUrl = async (row) => {
    if (!isRecord(row) || row.storage === 'chunks-v1') return '';
    if (row.dataUrl !== undefined) return row.dataUrl;
    const docs = await mediaCol
      .find({ _id: row._id }, { projection: { _id: 1, dataUrl: 1 } })
      .limit(1)
      .toArray();
    const hit = docs.find((d) => isRecord(d) && d._id === row._id);
    return hit?.dataUrl;
  };
  const sessions = new Map();
  const sessionsByProject = new Map();
  const media = new Map();
  const mediaBySession = new Map();
  const tombstones = new Set();
  for await (const row of scan('sessionTombstones', { projection: { _id: 1 } }))
    if (isRecord(row)) tombstones.add(row._id);
  for await (const row of scan('media', { projection: { dataUrl: 0 } })) {
    if (!isRecord(row)) continue;
    media.set(row._id, row);
    if (!mediaBySession.has(row.sessionId))
      mediaBySession.set(row.sessionId, { rows: [], assets: new Map() });
    const room = mediaBySession.get(row.sessionId);
    room.rows.push(row);
    if (row.assetId) room.assets.set(row.assetId, row);
  }
  const referenced = new Set();
  for await (const session of scan('sessions')) {
    if (!isRecord(session)) continue;
    const { _id, projectId, measureCount, stage, title } = session;
    sessions.set(_id, { _id, projectId, measureCount, stage, title });
    if (projectId) {
      if (!sessionsByProject.has(projectId)) sessionsByProject.set(projectId, []);
      sessionsByProject.get(projectId).push(_id);
    }
    if (!isRecord(session.body)) {
      report.findings.push({ kind: 'unreadable_session', id: session._id });
      continue;
    }
    if (valueHasDataImage(session.body.measureConflicts))
      report.findings.push({ kind: 'embedded_conflict_media', id: session._id });
    if (tombstones.has(session._id))
      report.findings.push({ kind: 'deleted_session_resurrected', id: session._id });
    for (const asset of Object.values(session.body.measurementPhotoAssets || {})) {
      const row = mediaBySession.get(session._id)?.assets.get(asset.id);
      if (row) {
        referenced.add(row._id);
        let bytesHash;
        try {
          const dataUrl =
            row.storage === 'chunks-v1'
              ? joinMeasurementMedia(row, await fetchAssetChunks(row.sessionId, row.assetId))
              : await fetchInlineDataUrl(row);
          bytesHash = createHash('sha256')
            .update(
              Buffer.from(
                String(dataUrl || '').slice(String(dataUrl || '').indexOf(',') + 1),
                'base64'
              )
            )
            .digest('hex');
        } catch {
          bytesHash = '';
        }
        if (row.sha256 !== asset.sha256 || bytesHash !== asset.sha256)
          report.findings.push({ kind: 'measurement_asset_hash_mismatch', id: row._id });
      } else {
        report.warnings = report.warnings || [];
        report.warnings.push({
          kind: 'measurement_asset_pending',
          id: asset.id,
          sessionId: session._id,
        });
      }
    }
    const malformedFields = new Set();
    mediaDescriptors(session.body, (field) => malformedFields.add(field));
    for (const field of malformedFields)
      report.findings.push({ kind: 'malformed_session_field', id: session._id, field });
    if (session._id !== session.body?.id)
      report.findings.push({ kind: 'session_id_mismatch', id: session._id });
    if (session.stage !== session.body?.stage)
      report.findings.push({ kind: 'session_stage_mismatch', id: session._id });
    if (session.schemaVersion !== session.body?.sessionSchemaVersion)
      report.findings.push({ kind: 'session_version_mismatch', id: session._id });
    let split;
    try {
      split = splitSessionForMongo(session.body);
    } catch {
      report.findings.push({ kind: 'unreadable_session', id: session._id });
      continue;
    }
    if (split.media.length)
      report.findings.push({
        kind: 'embedded_session_media',
        id: session._id,
        count: split.media.length,
      });
    if (split.sessionDoc.measureCount !== session.measureCount)
      report.findings.push({
        kind: 'session_count_mismatch',
        id: session._id,
        expected: split.sessionDoc.measureCount,
        actual: session.measureCount,
      });
    const ownMedia = [];
    for (const row of mediaBySession.get(session._id)?.rows || []) {
      if (row.assetId) continue;
      ownMedia.push(
        row.dataUrl !== undefined ? row : { ...row, dataUrl: await fetchInlineDataUrl(row) }
      );
    }
    const ownMediaById = new Map(ownMedia.map((row) => [row._id, row]));
    let joined = null;
    try {
      joined = joinSessionFromMongo(session, ownMedia);
    } catch {
      // Keep examining other documents if a legacy body cannot be hydrated.
    }
    if (!joined) report.findings.push({ kind: 'unreadable_session', id: session._id });
    const restored = new Map(
      (joined ? mediaDescriptors(joined) : []).map((descriptor) => [
        descriptorKey(descriptor),
        descriptor,
      ])
    );
    for (const descriptor of mediaDescriptors(split.sessionDoc.body)) {
      const alternatives = mediaReferenceIds(session._id, descriptor);
      const hit = alternatives
        .map((id) => ownMediaById.get(id) || media.get(id))
        .find(
          (row) =>
            row?.sessionId === session._id &&
            row.kind === descriptor.kind &&
            (descriptor.kind !== MEDIA_KIND.attachment ||
              resolveCanonicalMeasureId(typeof row.stepId === 'string' ? row.stepId : '') ===
                descriptor.stepId) &&
            isSafeImageDataUrl(row.dataUrl)
        );
      // The real reader must restore bytes, not merely find an ID that belongs
      // to another kind/step (legacy attachment IDs could collide across steps).
      const resolved =
        descriptor.kind === MEDIA_KIND.legacyWide
          ? joined &&
            (isSafeImageDataUrl(joined.widePhotoDataUrl) ||
              (Array.isArray(joined.widePhotos) &&
                joined.widePhotos.some((photo) => isSafeImageDataUrl(photo?.dataUrl))))
          : isSafeImageDataUrl(restored.get(descriptorKey(descriptor))?.dataUrl);
      const acceptedAbsence =
        db.databaseName === acceptedMissingMedia.database &&
        session._id === acceptedMissingMedia.sessionId &&
        descriptor.kind === acceptedMissingMedia.mediaKind &&
        descriptor.id === acceptedMissingMedia.referenceId &&
        !alternatives.some((id) => media.has(id));
      if (hit && resolved) referenced.add(hit._id);
      else if (!acceptedAbsence)
        report.findings.push({
          kind: 'missing_media',
          sessionId: session._id,
          candidateIds: alternatives,
          mediaKind: descriptor.kind,
          stepId: descriptor.stepId,
          referenceId: descriptor.id,
          fileName: typeof descriptor.fileName === 'string' ? descriptor.fileName : undefined,
        });
    }
  }
  for (const row of media.values()) {
    if (row.state === 'staged' && row.assetId) continue;
    if (!sessions.has(row.sessionId))
      report.findings.push({ kind: 'orphan_media', id: row._id, sessionId: row.sessionId });
    else if (!referenced.has(row._id))
      report.findings.push({ kind: 'unreferenced_media', id: row._id, sessionId: row.sessionId });
    if (row.storage === 'chunks-v1') {
      try {
        joinMeasurementMedia(row, await fetchAssetChunks(row.sessionId, row.assetId));
      } catch {
        report.findings.push({ kind: 'invalid_media_bytes', id: row._id });
      }
    } else {
      const inlineDataUrl = await fetchInlineDataUrl(row);
      if (!isSafeImageDataUrl(inlineDataUrl))
        report.findings.push({ kind: 'invalid_media_bytes', id: row._id });
      else {
        const bytes = Buffer.from(
          inlineDataUrl.slice(inlineDataUrl.indexOf(',') + 1),
          'base64'
        ).byteLength;
        if (bytes !== row.byteLength)
          report.findings.push({
            kind: 'media_size_mismatch',
            id: row._id,
            expected: bytes,
            actual: row.byteLength,
          });
      }
    }
  }
  for await (const chunk of scan('mediaChunks', { projection: { payload: 0 } })) {
    if (!isRecord(chunk)) continue;
    const parent = mediaBySession.get(chunk.sessionId)?.assets.get(chunk.assetId);
    if (!parent)
      report.findings.push({
        kind: 'orphan_media_chunk',
        id: chunk._id,
        sessionId: chunk.sessionId,
        assetId: chunk.assetId,
      });
  }
  const projects = new Set();
  for await (const project of scan('projects')) {
    if (!isRecord(project)) continue;
    projects.add(project._id);
    const expected = sessionsByProject.get(project._id) || [];
    const expectedIds = new Set(expected);
    const expectedCapped = Math.min(expected.length, 2000);
    const actual = Array.isArray(project.rooms) ? project.rooms.filter(isRecord) : [];
    if (!Array.isArray(project.rooms) || actual.length !== project.rooms.length)
      report.findings.push({ kind: 'malformed_project_rooms', id: project._id });
    if (
      project.roomCount !== expectedCapped ||
      (project.totalRoomCount !== undefined && project.totalRoomCount !== expected.length)
    )
      report.findings.push({
        kind: 'project_count_mismatch',
        id: project._id,
        expected: project.roomCount !== expectedCapped ? expectedCapped : expected.length,
        actual: project.roomCount !== expectedCapped ? project.roomCount : project.totalRoomCount,
      });
    if (
      actual.length !== new Set(actual.map((row) => row.sessionId)).size ||
      (expected.length <= 2000 &&
        expected.some((id) => !actual.some((room) => room.sessionId === id))) ||
      (expected.length > 2000 && actual.length !== 2000) ||
      actual.some((row) => !expectedIds.has(row.sessionId))
    )
      report.findings.push({ kind: 'project_membership_mismatch', id: project._id });
    for (const room of actual) {
      const source = sessions.get(room.sessionId);
      if (
        source &&
        (room.measureCount !== source.measureCount ||
          room.stage !== source.stage ||
          room.title !== source.title)
      )
        report.findings.push({
          kind: 'project_room_summary_mismatch',
          projectId: project._id,
          sessionId: room.sessionId,
        });
    }
  }
  for (const session of sessions.values())
    if (session.projectId && !projects.has(session.projectId))
      report.findings.push({
        kind: 'missing_project',
        id: session._id,
        projectId: session.projectId,
      });
  for await (const snapshot of scan('snapshots')) {
    if (!isRecord(snapshot)) continue;
    const deletion = snapshot.deletedSnapshot;
    if (
      deletion !== undefined &&
      (!isRecord(deletion) ||
        deletion.version !== 1 ||
        !(deletion.deletedAt instanceof Date) ||
        Number.isNaN(deletion.deletedAt.getTime()) ||
        typeof deletion.operationId !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          deletion.operationId
        ))
    )
      report.findings.push({ kind: 'malformed_snapshot_tombstone', id: snapshot._id });
    let readable = false;
    try {
      // A retired snapshot retains its original body as history. Validate that
      // body independently of the marker that hides it from active readers.
      readable =
        isRecord(snapshot.session) &&
        Boolean(snapshotFromMongoDoc({ ...snapshot, deletedSnapshot: undefined }));
    } catch {
      // Corrupt snapshots should be findings, not stop the remaining audit.
    }
    if (!readable) report.findings.push({ kind: 'unreadable_snapshot', id: snapshot._id });
    if (!isRecord(snapshot.session)) continue;
    const malformedFields = new Set();
    const photos = mediaDescriptors(snapshot.session, (field) => malformedFields.add(field));
    for (const field of malformedFields)
      report.findings.push({ kind: 'malformed_snapshot_field', id: snapshot._id, field });
    if (photos.some((photo) => isSafeImageDataUrl(photo.dataUrl)))
      report.findings.push({ kind: 'embedded_snapshot_media', id: snapshot._id });
  }
  report.ok = report.findings.length === 0;
  return report;
}

async function main() {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const env = parseDotEnv(await fs.readFile(path.join(root, '.env'), 'utf8').catch(() => ''));
  const outputAt = process.argv.indexOf('--output');
  const output = outputAt >= 0 ? process.argv[outputAt + 1] : null;
  try {
    const db = await getAsbuildoDb({
      uri: process.env.MONGO_URI || env.MONGO_URI,
      dbName: process.env.MONGO_DB || env.MONGO_DB || 'asbuildo',
    });
    const report = await auditMongo(db);
    if (output) await fs.writeFile(path.resolve(output), JSON.stringify(report, null, 2));
    console.log(
      JSON.stringify(
        {
          database: report.database,
          collections: Object.fromEntries(
            Object.entries(report.collections).map(([name, data]) => [
              name,
              {
                count: data.count,
                invalidCount: data.invalidCount,
                maxBsonBytes: data.maxBsonBytes,
              },
            ])
          ),
          findings: report.findings,
          ok: report.ok,
        },
        null,
        2
      )
    );
    if (!report.ok) process.exitCode = 1;
  } finally {
    await closeAsbuildoMongo();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error('[asbuildo] Auditoria MongoDB:', formatMongoSetupError(error));
    process.exitCode = 1;
  });
}
