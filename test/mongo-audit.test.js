import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { auditMongo } from '../scripts/audit-mongo.mjs';
import { VALIDATORS, INDEXES } from '../scripts/ensure-mongo.mjs';
import {
  COLLECTIONS,
  splitSessionForMongo,
  joinSessionFromMongo,
  projectDocFromSessions,
  snapshotToMongoDoc,
  mediaDocId,
} from '../scripts/mongo-documents.mjs';
import {
  splitMeasurementMedia,
  joinMeasurementMedia,
} from '../scripts/measurement-media-chunks.mjs';
import { createSession, recordTripleMeasure } from '../js/domain/session.js';
import { matchesMongoJsonSchema } from './helpers/recovery-readonly-mongo.js';

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const OTHER_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP4z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const photo = (id, dataUrl = PNG) => ({
  id,
  dataUrl,
  fileName: `${id}.png`,
  addedAt: '2026-01-01T00:00:00.000Z',
});

function reverseObjectKeys(value) {
  if (Array.isArray(value)) return value.map(reverseObjectKeys);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .reverse()
      .map(([key, item]) => [key, reverseObjectKeys(item)])
  );
}

function readonlyDb(data, overrides = {}) {
  const collections = Object.fromEntries(
    Object.values(COLLECTIONS).map((name) => [name, data[name] || []])
  );
  const mutations = [];
  const rejectMutation = () => {
    mutations.push('write');
    throw new Error('Auditoria tentou escrever.');
  };
  return {
    databaseName: overrides.databaseName ?? 'asbuildo_test',
    mutations,
    createCollection: rejectMutation,
    command: rejectMutation,
    listCollections({ name }) {
      return {
        toArray: async () => [
          {
            name,
            type: 'collection',
            options: {
              validator: reverseObjectKeys(VALIDATORS[name]),
              validationLevel: 'moderate',
              validationAction: 'error',
            },
          },
        ],
      };
    },
    collection(name) {
      const rows = collections[name];
      const invalidRows = () =>
        overrides.invalid?.[name] ??
        rows.filter((doc) => !matchesMongoJsonSchema(doc, VALIDATORS[name]));
      return {
        listIndexes: () => ({ toArray: async () => overrides.indexes?.[name] || INDEXES[name] }),
        countDocuments: async (filter) => (filter.$nor ? invalidRows().length : rows.length),
        aggregate: () => ({ toArray: async () => [{ maxBsonBytes: rows.length ? 1024 : 0 }] }),
        find(filter = {}) {
          let selected = filter.$nor ? invalidRows() : rows;
          return {
            limit(count) {
              selected = selected.slice(0, count);
              return this;
            },
            toArray: async () => selected,
            async *[Symbol.asyncIterator]() {
              yield* selected;
            },
          };
        },
        replaceOne: rejectMutation,
        updateOne: rejectMutation,
        deleteMany: rejectMutation,
        createIndex: rejectMutation,
      };
    },
  };
}

function measuredSession() {
  let session = { ...createSession(), id: 'sess_audit_valid', roomName: 'Cozinha' };
  session = recordTripleMeasure(session, 'wall_1_length', 3000, 3000, 3000).session;
  return session;
}

describe('auditoria MongoDB somente leitura', () => {
  it('omite só o croqui histórico ausente na produção e reporta as demais ausências', async () => {
    const rule = JSON.parse(
      readFileSync(
        new URL('../asbuildo-server/src/audit-accepted-missing-media.json', import.meta.url),
        'utf8'
      )
    );
    const approved = { ...measuredSession(), id: rule.sessionId };
    approved.clarifiedPhotos = [photo(rule.referenceId, ''), photo('clar_other', '')];
    approved.widePhotos = [photo(rule.referenceId, '')];
    const other = {
      ...measuredSession(),
      id: 'sess_other',
      clarifiedPhotos: [photo(rule.referenceId, '')],
    };
    const data = {
      sessions: [splitSessionForMongo(approved).sessionDoc, splitSessionForMongo(other).sessionDoc],
    };
    const production = readonlyDb(data, { databaseName: 'asbuildo' });
    const findings = (await auditMongo(production)).findings.filter(
      (f) => f.kind === 'missing_media'
    );
    assert.deepEqual(
      findings.map((f) => [f.sessionId, f.mediaKind, f.referenceId]),
      [
        [rule.sessionId, 'wide', rule.referenceId],
        [rule.sessionId, 'clarified', 'clar_other'],
        [other.id, 'clarified', rule.referenceId],
      ]
    );
    assert.deepEqual(production.mutations, []);
    const isolated = await auditMongo(readonlyDb(data));
    assert.ok(
      isolated.findings.some(
        (f) =>
          f.kind === 'missing_media' &&
          f.sessionId === rule.sessionId &&
          f.mediaKind === rule.mediaKind &&
          f.referenceId === rule.referenceId
      )
    );

    const improper = {
      _id: mediaDocId(rule.sessionId, 'clarified', rule.referenceId),
      sessionId: rule.sessionId,
      kind: 'clarified',
      fileName: 'invalid.jpg',
      byteLength: 7,
      dataUrl: 'invalid',
      addedAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    const bad = await auditMongo(
      readonlyDb({ ...data, media: [improper] }, { databaseName: 'asbuildo' })
    );
    assert.ok(
      bad.findings.some(
        (f) =>
          f.kind === 'missing_media' &&
          f.sessionId === rule.sessionId &&
          f.mediaKind === rule.mediaKind &&
          f.referenceId === rule.referenceId
      )
    );
    assert.ok(bad.findings.some((f) => f.kind === 'invalid_media_bytes' && f.id === improper._id));
  });

  it('aceita documentos válidos e validador reordenado, mas identifica índice composto invertido', async () => {
    const session = measuredSession();
    session.widePhotos = [photo('wide_valid')];
    session.measures.wall_1_length.attachments = [photo('att_valid')];
    const split = splitSessionForMongo(session, {
      projectId: 'proj_audit_valid',
      projectName: 'Casa',
    });
    const data = {
      sessions: [split.sessionDoc],
      media: split.media,
      projects: [projectDocFromSessions('proj_audit_valid', 'Casa', [split.sessionDoc])],
      snapshots: [snapshotToMongoDoc({ id: 'snap_audit_valid', sessionId: session.id, session })],
      catalog: [{ _id: 'custom_profiles', items: [], updatedAt: new Date() }],
    };
    const original = JSON.stringify(data);
    const db = readonlyDb(data);
    const report = await auditMongo(db);
    assert.deepEqual(report.findings, []);
    assert.equal(report.ok, true);
    assert.equal(
      JSON.stringify(data),
      original,
      'a auditoria não deve normalizar documentos em memória'
    );
    assert.deepEqual(db.mutations, []);

    const indexes = {
      snapshots: [
        { name: 'snapshots_session_saved', key: { savedAt: -1, sessionId: 1 } },
        { name: 'snapshots_savedAt', key: { savedAt: -1 } },
        { name: 'snapshots_active_saved', key: { 'deletedSnapshot.version': 1, savedAt: -1 } },
        {
          name: 'snapshots_unseen_ttl',
          key: { 'deletedSnapshot.expireAt': 1 },
          expireAfterSeconds: 0,
        },
      ],
    };
    const drift = await auditMongo(readonlyDb(data, { indexes }));
    assert.deepEqual(drift.findings, [
      { kind: 'missing_index', collection: 'snapshots', name: 'snapshots_session_saved' },
    ]);

    // AUD-22: chaves corretas com opções de unicidade/filtro divergentes emitem index_options_drift
    const nonUniqueMediaIndexes = {
      media: [
        { name: 'media_session_kind', key: { sessionId: 1, kind: 1 } },
        {
          name: 'measurement_asset_unique',
          key: { sessionId: 1, assetId: 1 },
          unique: false,
          partialFilterExpression: { assetId: { $type: 'string' } },
        },
      ],
    };
    const optionsDrift = await auditMongo(readonlyDb(data, { indexes: nonUniqueMediaIndexes }));
    assert.deepEqual(optionsDrift.findings, [
      {
        kind: 'index_options_drift',
        collection: 'media',
        name: 'measurement_asset_unique',
      },
    ]);
    assert.equal(optionsDrift.ok, false);
  });

  it('X12b: body live com raster em measureConflicts emite embedded_conflict_media', async () => {
    const session = measuredSession();
    const split = splitSessionForMongo(session, {
      projectId: 'proj_audit_conflict',
      projectName: 'Casa',
    });
    assert.doesNotMatch(JSON.stringify(split.sessionDoc.body), /data:image/);
    const dirty = {
      ...split.sessionDoc,
      body: {
        ...split.sessionDoc.body,
        measureConflicts: {
          wall_1_length: {
            id: 'wall_1_length',
            measureId: 'wall_1_length',
            variants: [
              {
                attachments: [{ id: 'att_conflict_live', dataUrl: PNG, fileName: 'a.png' }],
              },
            ],
          },
        },
      },
    };
    const data = {
      sessions: [dirty],
      media: split.media,
      projects: [projectDocFromSessions('proj_audit_conflict', 'Casa', [dirty])],
      snapshots: [],
      catalog: [{ _id: 'custom_profiles', items: [], updatedAt: new Date() }],
    };
    const report = await auditMongo(readonlyDb(data));
    assert.ok(
      report.findings.some((f) => f.kind === 'embedded_conflict_media' && f.id === dirty._id)
    );
    const clean = await auditMongo(
      readonlyDb({
        sessions: [split.sessionDoc],
        media: split.media,
        projects: [projectDocFromSessions('proj_audit_conflict', 'Casa', [split.sessionDoc])],
        snapshots: [],
        catalog: [{ _id: 'custom_profiles', items: [], updatedAt: new Date() }],
      })
    );
    assert.equal(
      clean.findings.some((f) => f.kind === 'embedded_conflict_media'),
      false
    );
  });

  it('relata arrays e corpos malformados e continua verificando snapshots e bytes', async () => {
    const split = splitSessionForMongo(measuredSession());
    const broken = { ...split.sessionDoc, _id: 'sess_broken_body', body: [] };
    const arrays = {
      ...split.sessionDoc,
      _id: 'sess_bad_arrays',
      body: {
        ...split.sessionDoc.body,
        id: 'sess_bad_arrays',
        widePhotos: {},
        clarifiedPhotos: [null, 7],
        measures: { wall_1_length: { attachments: 'invalid' } },
      },
    };
    const snapshot = {
      _id: 'snap_bad_arrays',
      sessionId: 'sess_bad_arrays',
      session: {
        ...split.sessionDoc.body,
        id: 'sess_bad_arrays',
        widePhotos: 'invalid',
        clarifiedPhotos: [null],
        measures: { wall_1_length: { attachments: [null, photo('embedded')] } },
      },
    };
    const invalidMedia = { _id: 'media_invalid', sessionId: broken._id, dataUrl: 'invalid' };
    const data = {
      sessions: [broken, arrays],
      media: [invalidMedia],
      projects: [{ _id: 'proj_bad_rooms', roomCount: 0, rooms: {} }],
      snapshots: [snapshot, { _id: 'snap_bad_body', session: [] }],
    };
    const db = readonlyDb(data, { invalid: { sessions: [broken], media: [invalidMedia] } });
    const report = await auditMongo(db);
    const has = (kind, id) =>
      report.findings.some((finding) => finding.kind === kind && finding.id === id);
    assert.ok(has('unreadable_session', broken._id));
    assert.ok(has('malformed_session_field', arrays._id));
    assert.ok(has('malformed_project_rooms', 'proj_bad_rooms'));
    assert.ok(has('malformed_snapshot_field', snapshot._id));
    assert.ok(has('embedded_snapshot_media', snapshot._id));
    assert.ok(has('unreadable_snapshot', 'snap_bad_body'));
    assert.ok(has('invalid_media_bytes', invalidMedia._id));
    assert.equal(report.collections.sessions.invalidCount, 1);
    assert.deepEqual(report.collections.sessions.invalidIds, [broken._id]);
    assert.equal(report.ok, false);
    assert.deepEqual(db.mutations, []);
  });

  it('detecta anexo legado colidido, kind trocado, outra sessão e documento sem bytes', async () => {
    let session = measuredSession();
    session = recordTripleMeasure(session, 'wall_2_length', 2000, 2000, 2000).session;
    session.measures.wall_1_length.attachments = [photo('att_shared')];
    session.measures.wall_2_length.attachments = [photo('att_shared', OTHER_PNG)];
    session.widePhotos = [photo('wide_kind'), photo('wide_foreign', OTHER_PNG)];
    session.clarifiedPhotos = [photo('clarified_empty')];
    const split = splitSessionForMongo(session);
    const legacyId = mediaDocId(session.id, 'att', 'att_shared');
    const media = split.media
      .filter((row) => row.kind !== 'attachment' || row.stepId === 'wall_2_length')
      .map((row) => {
        if (row.kind === 'attachment') return { ...row, _id: legacyId };
        if (row._id.endsWith('::wide::wide_kind')) return { ...row, kind: 'clarified' };
        if (row._id.endsWith('::wide::wide_foreign'))
          return { ...row, sessionId: 'sess_other_room' };
        return { ...row, dataUrl: '' };
      });
    const db = readonlyDb({ sessions: [split.sessionDoc], media });
    const report = await auditMongo(db);
    const missing = report.findings.filter((finding) => finding.kind === 'missing_media');
    assert.equal(missing.length, 4);
    assert.ok(
      missing.some(
        (finding) => finding.referenceId === 'att_shared' && finding.stepId === 'wall_1_length'
      )
    );
    assert.equal(
      missing.some((finding) => finding.stepId === 'wall_2_length'),
      false,
      'anexo legado correto deve continuar resolvendo'
    );
    assert.ok(missing.some((finding) => finding.referenceId === 'wide_kind'));
    assert.ok(missing.some((finding) => finding.referenceId === 'wide_foreign'));
    assert.ok(missing.some((finding) => finding.referenceId === 'clarified_empty'));
    assert.ok(report.findings.some((finding) => finding.kind === 'orphan_media'));
    assert.ok(report.findings.some((finding) => finding.kind === 'invalid_media_bytes'));
    assert.equal(
      report.findings.some(
        (finding) => finding.kind === 'unreferenced_media' && finding.id === legacyId
      ),
      false
    );
    assert.deepEqual(db.mutations, []);
  });

  it('referencia de croqui sem arquivo no banco permanece e é relatada', async () => {
    const session = measuredSession();
    session.clarifiedPhotos = [
      {
        id: 'clar_missing',
        dataUrl: '',
        fileName: 'croqui-imagine-1.jpg',
        addedAt: '2026-01-01T00:00:00.000Z',
        sourceIndex: 0,
      },
    ];
    const split = splitSessionForMongo(session);
    assert.equal(split.media.length, 0);
    const db = readonlyDb({ sessions: [split.sessionDoc], media: [] });
    const report = await auditMongo(db);
    assert.deepEqual(
      report.findings.filter((finding) => finding.kind === 'missing_media'),
      [
        {
          kind: 'missing_media',
          sessionId: session.id,
          candidateIds: [mediaDocId(session.id, 'clarified', 'clar_missing')],
          mediaKind: 'clarified',
          stepId: null,
          referenceId: 'clar_missing',
          fileName: 'croqui-imagine-1.jpg',
        },
      ]
    );
    assert.equal(joinSessionFromMongo(split.sessionDoc, []).clarifiedPhotos[0].id, 'clar_missing');
    assert.equal(report.ok, false);
    assert.deepEqual(db.mutations, []);
  });

  it('chunks-v1 com dataUrl vazio e chunks válidos não é invalid_media_bytes', async () => {
    const session = measuredSession();
    session.widePhotos = [photo('wide_chunked')];
    const split = splitSessionForMongo(session, {
      projectId: 'proj_chunk_ok',
      projectName: 'Casa',
    });
    const base = split.media.find((item) => item.kind === 'wide');
    assert.ok(base);
    const bytes = Buffer.from(String(base.dataUrl).split(',')[1] || '', 'base64');
    const row = {
      ...base,
      assetId: 'wide_chunked',
      sha256: createHash('sha256').update(bytes).digest('hex'),
      byteLength: bytes.length,
    };
    const { metadata, chunks } = splitMeasurementMedia(row);
    assert.equal(metadata.dataUrl, '');
    assert.equal(metadata.storage, 'chunks-v1');
    assert.equal(joinMeasurementMedia(metadata, chunks).startsWith('data:image/'), true);
    const data = {
      sessions: [split.sessionDoc],
      media: split.media.map((item) => (item._id === row._id ? metadata : item)),
      mediaChunks: chunks,
      projects: [projectDocFromSessions('proj_chunk_ok', 'Casa', [split.sessionDoc])],
      snapshots: [],
      catalog: [{ _id: 'custom_profiles', items: [], updatedAt: new Date() }],
    };
    const db = readonlyDb(data);
    const report = await auditMongo(db);
    assert.equal(
      report.findings.some(
        (finding) => finding.kind === 'invalid_media_bytes' && finding.id === metadata._id
      ),
      false,
      JSON.stringify(report.findings)
    );
    assert.equal(
      report.findings.some((finding) => finding.kind === 'invalid_media_bytes'),
      false,
      JSON.stringify(report.findings)
    );
    assert.deepEqual(db.mutations, []);
  });

  it('detecta violação real de schema DDL v7 (designMm fracionário de 0,25 mm e surveyPoint accepted=true) sem overrides artificiais (FP-07)', async () => {
    const session = measuredSession();
    const split = splitSessionForMongo(session, {
      projectId: 'proj_ddl7_check',
      projectName: 'Casa',
    });
    const badDesignDoc = globalThis.structuredClone(split.sessionDoc);
    badDesignDoc.body.measures.wall_1_length.designMm = 100.25;

    const badPointDoc = globalThis.structuredClone(split.sessionDoc);
    badPointDoc._id = 'sess_audit_bad_point';
    badPointDoc.body.surveyPoints = {
      pt_bad_1: {
        id: 'pt_bad_1',
        wallId: 'wall_1',
        x: 100,
        y: 0,
        z: 0,
        source: 'photo',
        accepted: true,
        deleted: false,
        imageId: 'img_1',
        version: { vector: { w1: 1 }, writerId: 'w1', opId: 'op_1' },
      },
    };

    const data = {
      sessions: [badDesignDoc, badPointDoc],
      media: [],
      projects: [projectDocFromSessions('proj_ddl7_check', 'Casa', [badDesignDoc, badPointDoc])],
      snapshots: [],
      catalog: [{ _id: 'custom_profiles', items: [], updatedAt: new Date() }],
    };
    const db = readonlyDb(data);
    const report = await auditMongo(db);
    assert.equal(report.ok, false);
    const invalidSessions = report.findings.find(
      (f) => f.kind === 'invalid_documents' && f.collection === 'sessions'
    );
    assert.ok(invalidSessions, JSON.stringify(report.findings));
    assert.equal(invalidSessions.count, 2);
  });
});
