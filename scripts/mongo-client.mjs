/**
 * Cliente MongoDB do Asbuildo — um MongoClient por processo.
 * URI vem do .env (mesmo cluster Atlas do Cruzeiro; database próprio).
 *
 * Contexto: servidor local de campo, 1–3 aparelhos. Pool pequeno de propósito:
 * maxPoolSize 10 cobre PC + tablet + celular; minPoolSize 0 evita conexão
 * ociosa no Atlas enquanto o atalho não está aberto.
 */
import { MongoClient } from 'mongodb';
import { MONGO_DB_NAME } from './mongo-documents.mjs';

/** @type {MongoClient|null} */
let sharedClient = null;
/** @type {string} */
let sharedUri = '';
/** @type {Promise<MongoClient>|null} */
let sharedConnection = null;

/**
 * Keep application collections inside the Asbuildo database family. Resolve
 * before connecting so a typo or another app's .env cannot select its database.
 * @param {unknown} [value]
 */
export function resolveAsbuildoDbName(value = process.env.MONGO_DB) {
  const dbName = String(value ?? '').trim() || MONGO_DB_NAME;
  if (!/^asbuildo(?:[_-][a-z0-9][a-z0-9_-]*)?$/.test(dbName) || dbName.length > 63) {
    throw Object.assign(
      new Error('Database recusado. Use asbuildo ou um ambiente asbuildo_* / asbuildo-*.'),
      { code: 'ASBUILDO_DB_NAME' }
    );
  }
  return dbName;
}

/**
 * @param {{ uri?: string, dbName?: string }} [opts]
 */
export async function connectAsbuildoMongo(opts = {}) {
  resolveAsbuildoDbName(opts.dbName);
  const uri = String(opts.uri || process.env.MONGO_URI || '').trim();
  if (!uri) {
    throw Object.assign(
      new Error('MONGO_URI ausente. Copie a URI do cluster Atlas para asbuildo/.env.'),
      { code: 'ASBUILDO_MONGO_URI_MISSING' }
    );
  }
  if (sharedConnection && sharedUri === uri) return sharedConnection;
  if (sharedClient) await closeAsbuildoMongo();
  const client = new MongoClient(uri, {
    maxPoolSize: 10,
    minPoolSize: 0,
    maxIdleTimeMS: 60_000,
    serverSelectionTimeoutMS: 8_000,
    appName: 'asbuildo',
  });
  sharedClient = client;
  sharedUri = uri;
  sharedConnection = client.connect().then(
    () => client,
    async (error) => {
      if (sharedClient === client) {
        sharedClient = null;
        sharedConnection = null;
        sharedUri = '';
      }
      await client.close().catch(() => {});
      throw error;
    }
  );
  return sharedConnection;
}

/**
 * @param {{ uri?: string, dbName?: string, client?: import('mongodb').MongoClient }} [opts]
 */
export async function getAsbuildoDb(opts = {}) {
  const dbName = resolveAsbuildoDbName(opts.dbName);
  const client = opts.client || (await connectAsbuildoMongo(opts));
  return client.db(dbName);
}

export async function closeAsbuildoMongo() {
  const client = sharedClient;
  sharedClient = null;
  sharedConnection = null;
  sharedUri = '';
  if (client) await client.close().catch(() => {});
}
