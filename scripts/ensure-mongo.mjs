/**
 * Cria database `asbuildo` + coleções, validadores e índices no Atlas.
 * Uso: node scripts/ensure-mongo.mjs
 * Não toca o database `aic_cruzeiro`.
 */
import { COLLECTIONS } from './mongo-documents.mjs';
import {
  closeAsbuildoMongo,
  connectAsbuildoMongo,
  getAsbuildoDb,
  resolveAsbuildoDbName,
} from './mongo-client.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(dirnameFrom(import.meta.url), '..');

function dirnameFrom(metaUrl) {
  return path.dirname(fileURLToPath(metaUrl));
}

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

const sessionIdPattern = '^[A-Za-z0-9._-]{6,80}$';

// DDL revision is independent from body.sessionSchemaVersion. Do not require a
// new document field or pin old/future session bodies to today's app version.
export const MONGO_SCHEMA_REVISION = 7;
export const VALIDATION_OPTIONS = Object.freeze({
  validationLevel: 'moderate',
  validationAction: 'error',
});

// JS integers may be stored as BSON int, long or double. Keep all three types
// while rejecting negative, fractional and unsafe values in counters/versions.
const nonnegativeInteger = {
  bsonType: ['int', 'long', 'double'],
  minimum: 0,
  maximum: Number.MAX_SAFE_INTEGER,
  multipleOf: 1,
};

const signedInteger = {
  bsonType: ['int', 'long', 'double'],
  minimum: -Number.MAX_SAFE_INTEGER,
  maximum: Number.MAX_SAFE_INTEGER,
  multipleOf: 1,
};

// Lifecycle fields are optional so existing project records remain valid until
// their next ordinary save. The session schema handles historical inference.
const surveyProjectSchema = {
  bsonType: 'array',
  items: {
    bsonType: 'object',
    required: ['id', 'name', 'kind', 'archived'],
    properties: {
      id: { bsonType: 'string', pattern: '^[a-zA-Z0-9_-]{1,100}$' },
      name: { bsonType: 'string', maxLength: 160 },
      kind: { enum: ['room', 'niche', 'wall', 'sink', 'curtain', 'blind'] },
      archived: { bsonType: 'bool' },
      status: { enum: ['not_started', 'started', 'in_progress', 'completed'] },
      startedAt: { bsonType: 'string', maxLength: 40 },
      completedAt: { bsonType: 'string', maxLength: 40 },
      statusUpdatedAt: { bsonType: 'string', maxLength: 40 },
      completionSignature: { bsonType: 'string', maxLength: 80 },
      ceiling: { enum: ['unknown', 'none', 'lining', 'recess', 'planned'] },
      mounting: { enum: ['unknown', 'inside', 'outside', 'ceiling'] },
      electricalCount: nonnegativeInteger,
      obstacleCount: nonnegativeInteger,
      openingCount: nonnegativeInteger,
      intervention: { bsonType: ['object', 'null'] },
      installationVerified: { bsonType: 'bool' },
      docRevisionState: { bsonType: ['object', 'null'] },
    },
  },
};

export const VALIDATORS = {
  [COLLECTIONS.mediaChunks]: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['_id', 'sessionId', 'assetId', 'seq', 'payload'],
      properties: {
        _id: { bsonType: 'string' },
        sessionId: { bsonType: 'string', pattern: sessionIdPattern },
        assetId: { bsonType: 'string' },
        seq: { ...nonnegativeInteger, maximum: 3 },
        payload: { bsonType: 'binData' },
      },
    },
  },
  [COLLECTIONS.sessionMutationGuards]: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['_id', 'nonce', 'updatedAt'],
      properties: {
        _id: { bsonType: 'string', pattern: sessionIdPattern },
        nonce: { bsonType: 'string' },
        updatedAt: { bsonType: 'date' },
      },
    },
  },
  [COLLECTIONS.sessionTombstones]: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['_id', 'deletedAt', 'deletionRevision', 'operationId'],
      properties: {
        _id: { bsonType: 'string', pattern: sessionIdPattern },
        deletedAt: { bsonType: 'date' },
        deletionRevision: { ...nonnegativeInteger },
        operationId: { bsonType: 'string' },
      },
    },
  },
  [COLLECTIONS.measurementPhotoJobs]: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['sessionId', 'requestId', 'state', 'updatedAt'],
      properties: {
        sessionId: { bsonType: 'string', pattern: sessionIdPattern },
        requestId: { bsonType: 'string' },
        state: {
          enum: [
            'queued',
            'sending',
            'ready',
            'acknowledged',
            'failed',
            'cancelled',
            'outcome_unknown',
            'expired',
          ],
        },
        updatedAt: { bsonType: 'date' },
      },
    },
  },
  [COLLECTIONS.projects]: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['_id', 'name', 'roomCount', 'rooms', 'updatedAt', 'createdAt'],
      properties: {
        _id: { bsonType: 'string', pattern: sessionIdPattern },
        name: { bsonType: 'string', maxLength: 120 },
        roomCount: { ...nonnegativeInteger, maximum: 2000 },
        totalRoomCount: { ...nonnegativeInteger },
        rooms: {
          bsonType: 'array',
          maxItems: 2000,
          items: {
            bsonType: 'object',
            required: ['sessionId'],
            properties: {
              sessionId: { bsonType: 'string', pattern: sessionIdPattern },
              title: { bsonType: 'string', maxLength: 160 },
              roomName: { bsonType: 'string', maxLength: 80 },
              stage: { enum: ['intake', 'guided_measure', 'review'] },
              updatedAt: { bsonType: 'date' },
              measureCount: { ...nonnegativeInteger },
              hasPhoto: { bsonType: 'bool' },
            },
          },
        },
        updatedAt: { bsonType: 'date' },
        createdAt: { bsonType: 'date' },
      },
    },
  },
  [COLLECTIONS.sessions]: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['_id', 'stage', 'schemaVersion', 'body', 'updatedAt', 'createdAt'],
      properties: {
        _id: { bsonType: 'string', pattern: sessionIdPattern },
        projectId: { bsonType: ['string', 'null'], pattern: sessionIdPattern },
        projectName: { bsonType: 'string', maxLength: 120 },
        title: { bsonType: 'string', maxLength: 160 },
        roomName: { bsonType: 'string', maxLength: 80 },
        roomType: { bsonType: 'string' },
        profileId: { bsonType: 'string' },
        stage: { enum: ['intake', 'guided_measure', 'review'] },
        schemaVersion: { ...nonnegativeInteger, minimum: 1 },
        serverRevision: { ...nonnegativeInteger },
        measureCount: { ...nonnegativeInteger },
        hasPhoto: { bsonType: 'bool' },
        guideViewMode: { enum: ['wizard', 'list', 'pro'] },
        locationKind: { enum: ['room', 'work'] },
        archived: { bsonType: 'bool' },
        surveyProjectCount: { ...nonnegativeInteger },
        surveyProjects: surveyProjectSchema,
        surveyType: { enum: ['preliminary', 'check', 'final', '', null] },
        surveyRevision: { ...nonnegativeInteger, minimum: 1 },
        body: {
          bsonType: 'object',
          properties: {
            guideViewMode: { enum: ['wizard', 'list', 'pro'] },
            locationKind: { enum: ['room', 'work'] },
            activeProjectId: { bsonType: 'string' },
            surveyProjects: surveyProjectSchema,
            finishedFloorStatus: { enum: ['existing', 'pending', ''] },
            workCondition: {
              bsonType: 'object',
              properties: { floor: { enum: ['subfloor', 'finished', 'mixed', ''] } },
            },
            widePhotos: { bsonType: 'array', maxItems: 5 },
            surveyPoints: {
              bsonType: 'object',
              additionalProperties: {
                bsonType: 'object',
                required: ['id', 'wallId', 'x', 'y', 'z', 'source', 'accepted', 'version'],
                properties: {
                  x: { ...signedInteger },
                  y: { ...signedInteger },
                  z: { ...signedInteger },
                  source: { enum: ['photo'] },
                  accepted: { enum: [false] },
                },
              },
            },
            finishedFloorThicknessMm: {
              ...nonnegativeInteger,
              bsonType: ['int', 'long', 'double', 'null'],
            },
            photoOverlays: {
              bsonType: 'object',
              additionalProperties: {
                bsonType: 'object',
                required: ['id', 'width', 'height', 'view', 'annotations', 'version'],
                properties: {
                  id: { bsonType: 'string' },
                  width: { ...nonnegativeInteger, minimum: 1, maximum: 32000 },
                  height: { ...nonnegativeInteger, minimum: 1, maximum: 32000 },
                  wallId: { bsonType: ['string', 'null'] },
                  view: { bsonType: 'object' },
                  calibration: { bsonType: ['object', 'null'] },
                  annotations: { bsonType: 'object' },
                  version: { bsonType: 'object' },
                },
              },
            },
            measures: {
              bsonType: 'object',
              additionalProperties: {
                bsonType: 'object',
                properties: Object.fromEntries(
                  ['asBuiltMm', 'safeMm', 'finalMm', 'designMm'].map((key) => [
                    key,
                    {
                      bsonType: ['int', 'long', 'double', 'null'],
                      multipleOf: 0.1,
                      minimum: -Number.MAX_SAFE_INTEGER,
                      maximum: Number.MAX_SAFE_INTEGER,
                    },
                  ])
                ),
              },
            },
          },
        },
        updatedAt: { bsonType: 'date' },
        createdAt: { bsonType: 'date' },
      },
    },
  },
  [COLLECTIONS.media]: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['_id', 'sessionId', 'kind', 'dataUrl'],
      properties: {
        _id: { bsonType: 'string', maxLength: 80 },
        sessionId: { bsonType: 'string', pattern: sessionIdPattern },
        kind: {
          enum: [
            'wide',
            'clarified',
            'attachment',
            'legacyWide',
            'measurementOriginal',
            'measurementImagine',
          ],
        },
        stepId: { bsonType: ['string', 'null'] },
        fileName: { bsonType: 'string' },
        contentType: { bsonType: 'string' },
        byteLength: { ...nonnegativeInteger },
        dataUrl: { bsonType: 'string' },
        addedAt: { bsonType: 'date' },
        sourceIndex: { ...nonnegativeInteger, bsonType: ['int', 'long', 'double', 'null'] },
      },
    },
  },
  [COLLECTIONS.snapshots]: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['_id', 'sessionId', 'savedAt', 'session'],
      properties: {
        _id: { bsonType: 'string', pattern: sessionIdPattern },
        sessionId: { bsonType: 'string', pattern: sessionIdPattern },
        savedAt: { bsonType: 'date' },
        title: { bsonType: 'string' },
        reason: { bsonType: 'string' },
        description: { bsonType: 'string' },
        measureCount: { ...nonnegativeInteger },
        session: { bsonType: 'object' },
      },
    },
  },
  [COLLECTIONS.catalog]: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['_id', 'items', 'updatedAt'],
      properties: {
        _id: { bsonType: 'string', pattern: sessionIdPattern },
        items: { bsonType: 'array' },
        updatedAt: { bsonType: 'date' },
      },
    },
  },
};

export const INDEXES = {
  [COLLECTIONS.mediaChunks]: [
    { key: { sessionId: 1, assetId: 1, seq: 1 }, name: 'media_chunk_unique', unique: true },
  ],
  [COLLECTIONS.sessionMutationGuards]: [
    { key: { updatedAt: 1 }, name: 'guard_updatedAt_ttl', expireAfterSeconds: 7 * 24 * 3600 },
  ],
  [COLLECTIONS.sessionTombstones]: [],
  [COLLECTIONS.measurementPhotoJobs]: [
    { key: { sessionId: 1, requestId: 1 }, name: 'session_request_unique', unique: true },
    { key: { state: 1, updatedAt: 1 }, name: 'job_state_updated' },
  ],
  [COLLECTIONS.projects]: [
    { key: { updatedAt: -1 }, name: 'projects_updatedAt' },
    { key: { 'rooms.sessionId': 1 }, name: 'projects_room_sessionId' },
  ],
  [COLLECTIONS.sessions]: [
    { key: { projectId: 1, updatedAt: -1 }, name: 'sessions_project_updated' },
    { key: { updatedAt: -1 }, name: 'sessions_updatedAt' },
  ],
  [COLLECTIONS.media]: [
    { key: { sessionId: 1, kind: 1 }, name: 'media_session_kind' },
    {
      key: { sessionId: 1, assetId: 1 },
      name: 'measurement_asset_unique',
      unique: true,
      partialFilterExpression: { assetId: { $type: 'string' } },
    },
  ],
  [COLLECTIONS.snapshots]: [
    { key: { sessionId: 1, savedAt: -1 }, name: 'snapshots_session_saved' },
    { key: { savedAt: -1 }, name: 'snapshots_savedAt' },
    { key: { 'deletedSnapshot.version': 1, savedAt: -1 }, name: 'snapshots_active_saved' },
    { key: { 'deletedSnapshot.expireAt': 1 }, name: 'snapshots_unseen_ttl', expireAfterSeconds: 0 },
  ],
  [COLLECTIONS.catalog]: [],
};

/**
 * @param {import('mongodb').Db} db
 * @param {string} name
 */
async function ensureCollection(db, name) {
  const existing = await db.listCollections({ name }).toArray();
  const validator = VALIDATORS[name];
  if (existing.length === 0) {
    try {
      await db.createCollection(name, { validator, ...VALIDATION_OPTIONS });
      return 'created';
    } catch (error) {
      // Another installer may have created it between listCollections and DDL.
      if (error?.code !== 48) throw error;
    }
  } else if (existing[0].type && existing[0].type !== 'collection') {
    throw new Error(`A coleção ${name} é uma view; instalação recusada.`);
  }
  await db.command({
    collMod: name,
    validator,
    ...VALIDATION_OPTIONS,
  });
  return 'updated';
}

/**
 * Explicit DDL entry point. Importing this module only exposes the schema.
 * Existing documents are not rewritten, indexes are not dropped, and legacy
 * documents remain writable under MongoDB's moderate validation policy.
 * @param {import('mongodb').Db} db
 */
export async function ensureMongoSchema(db) {
  if (
    typeof db?.databaseName !== 'string' ||
    resolveAsbuildoDbName(db.databaseName) !== db.databaseName
  )
    throw Object.assign(new Error('Database Asbuildo explícito obrigatório.'), {
      code: 'ASBUILDO_DB_NAME',
    });
  const report = [];
  for (const name of Object.values(COLLECTIONS)) {
    const status = await ensureCollection(db, name);
    report.push(`${name}: ${status}`);
    for (const idx of INDEXES[name] || []) {
      const { key, ...options } = idx;
      await db.collection(name).createIndex(key, options);
      report.push(`  index ${idx.name}`);
    }
  }
  return report;
}

/** Do not forward driver messages: URI parse errors may contain credentials.
 * @param {unknown} error
 */
export function formatMongoSetupError(error) {
  const detail = error && typeof error === 'object' ? error : {};
  if (detail.code === 'ASBUILDO_DB_NAME')
    return 'Database recusado. Use asbuildo ou um ambiente asbuildo_* / asbuildo-*.';
  if (detail.code === 'ASBUILDO_MONGO_URI_MISSING')
    return 'MONGO_URI ausente. Configure a conexão em asbuildo/.env.';
  const code = Number.isInteger(detail.code) ? ` (código ${detail.code})` : '';
  return `Falha na instalação MongoDB${code}. Verifique a conexão, as permissões e possíveis conflitos de índices.`;
}

async function main() {
  loadLocalEnv();
  const dbName = resolveAsbuildoDbName();
  try {
    const client = await connectAsbuildoMongo({ dbName });
    const db = await getAsbuildoDb({ client, dbName });
    const report = await ensureMongoSchema(db);
    console.log(`[asbuildo] MongoDB db=${dbName} · DDL v${MONGO_SCHEMA_REVISION}`);
    for (const line of report) console.log(`  ${line}`);
  } finally {
    await closeAsbuildoMongo();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error('[asbuildo] ensure-mongo falhou:', formatMongoSetupError(error));
    process.exitCode = 1;
  });
}
