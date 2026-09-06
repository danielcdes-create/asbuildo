/**
 * Cria database `asbuildo` + coleções, validadores e índices no Atlas.
 * Uso: node scripts/ensure-mongo.mjs
 * Não toca o database `aic_cruzeiro`.
 */
import { COLLECTIONS, MONGO_DB_NAME } from './mongo-documents.mjs';
import { closeAsbuildoMongo, connectAsbuildoMongo, getAsbuildoDb } from './mongo-client.mjs';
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

const VALIDATORS = {
  [COLLECTIONS.projects]: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['_id', 'name', 'roomCount', 'rooms', 'updatedAt', 'createdAt'],
      properties: {
        _id: { bsonType: 'string', pattern: sessionIdPattern },
        name: { bsonType: 'string', maxLength: 120 },
        roomCount: { bsonType: ['int', 'long', 'double'] },
        rooms: {
          bsonType: 'array',
          maxItems: 200,
          items: {
            bsonType: 'object',
            required: ['sessionId'],
            properties: {
              sessionId: { bsonType: 'string', pattern: sessionIdPattern },
              title: { bsonType: 'string' },
              roomName: { bsonType: 'string' },
              stage: { enum: ['intake', 'guided_measure', 'review'] },
              updatedAt: { bsonType: 'date' },
              measureCount: { bsonType: ['int', 'long', 'double'] },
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
        projectId: { bsonType: ['string', 'null'] },
        projectName: { bsonType: 'string' },
        title: { bsonType: 'string' },
        roomName: { bsonType: 'string' },
        roomType: { bsonType: 'string' },
        stage: { enum: ['intake', 'guided_measure', 'review'] },
        schemaVersion: { bsonType: ['int', 'long', 'double'] },
        measureCount: { bsonType: ['int', 'long', 'double'] },
        hasPhoto: { bsonType: 'bool' },
        guideViewMode: { enum: ['wizard', 'list', 'pro'] },
        surveyType: { enum: ['preliminary', 'check', 'final', '', null] },
        surveyRevision: { bsonType: ['int', 'long', 'double'] },
        body: { bsonType: 'object' },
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
        kind: { enum: ['wide', 'clarified', 'attachment', 'legacyWide'] },
        stepId: { bsonType: ['string', 'null'] },
        fileName: { bsonType: 'string' },
        contentType: { bsonType: 'string' },
        byteLength: { bsonType: ['int', 'long', 'double'] },
        dataUrl: { bsonType: 'string' },
        addedAt: { bsonType: 'date' },
        sourceIndex: { bsonType: ['int', 'long', 'double', 'null'] },
        stepId: { bsonType: ['string', 'null'] },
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
        measureCount: { bsonType: ['int', 'long', 'double'] },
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

const INDEXES = {
  [COLLECTIONS.projects]: [{ key: { updatedAt: -1 }, name: 'projects_updatedAt' }],
  [COLLECTIONS.sessions]: [
    { key: { projectId: 1, updatedAt: -1 }, name: 'sessions_project_updated' },
    { key: { updatedAt: -1 }, name: 'sessions_updatedAt' },
  ],
  [COLLECTIONS.media]: [{ key: { sessionId: 1, kind: 1 }, name: 'media_session_kind' }],
  [COLLECTIONS.snapshots]: [
    { key: { sessionId: 1, savedAt: -1 }, name: 'snapshots_session_saved' },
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
    await db.createCollection(name, {
      validator,
      validationLevel: 'moderate',
      validationAction: 'error',
    });
    return 'created';
  }
  await db.command({
    collMod: name,
    validator,
    validationLevel: 'moderate',
    validationAction: 'error',
  });
  return 'updated';
}

async function main() {
  loadLocalEnv();
  const dbName = String(process.env.MONGO_DB || MONGO_DB_NAME).trim() || MONGO_DB_NAME;
  if (dbName === 'aic_cruzeiro') {
    throw new Error('Recusado: não usar o database do Cruzeiro. Defina MONGO_DB=asbuildo.');
  }
  const client = await connectAsbuildoMongo();
  const db = await getAsbuildoDb({ client, dbName });
  const report = [];
  for (const name of Object.values(COLLECTIONS)) {
    const status = await ensureCollection(db, name);
    report.push(`${name}: ${status}`);
    for (const idx of INDEXES[name] || []) {
      await db.collection(name).createIndex(idx.key, { name: idx.name, background: true });
      report.push(`  index ${idx.name}`);
    }
  }
  await db.command({ ping: 1 });
  console.log(`[asbuildo] MongoDB db=${dbName}`);
  for (const line of report) console.log(`  ${line}`);
  await closeAsbuildoMongo();
}

main().catch(async (error) => {
  console.error('[asbuildo] ensure-mongo falhou:', error instanceof Error ? error.message : error);
  await closeAsbuildoMongo().catch(() => {});
  process.exit(1);
});
