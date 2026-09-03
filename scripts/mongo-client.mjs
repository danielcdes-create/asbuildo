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

/**
 * @param {{ uri?: string, dbName?: string }} [opts]
 */
export async function connectAsbuildoMongo(opts = {}) {
  const uri = String(opts.uri || process.env.MONGO_URI || '').trim();
  if (!uri) {
    throw new Error('MONGO_URI ausente. Copie a URI do cluster Atlas para asbuildo/.env.');
  }
  if (sharedClient && sharedUri === uri) return sharedClient;
  if (sharedClient) {
    await sharedClient.close().catch(() => {});
    sharedClient = null;
  }
  const client = new MongoClient(uri, {
    maxPoolSize: 10,
    minPoolSize: 0,
    maxIdleTimeMS: 60_000,
    serverSelectionTimeoutMS: 8_000,
    appName: 'asbuildo',
  });
  await client.connect();
  sharedClient = client;
  sharedUri = uri;
  return client;
}

/**
 * @param {{ uri?: string, dbName?: string, client?: import('mongodb').MongoClient }} [opts]
 */
export async function getAsbuildoDb(opts = {}) {
  const client = opts.client || (await connectAsbuildoMongo(opts));
  const dbName =
    String(opts.dbName || process.env.MONGO_DB || MONGO_DB_NAME).trim() || MONGO_DB_NAME;
  return client.db(dbName);
}

export async function closeAsbuildoMongo() {
  if (!sharedClient) return;
  await sharedClient.close().catch(() => {});
  sharedClient = null;
  sharedUri = '';
}
