import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MongoClient } from 'mongodb';
import {
  closeAsbuildoMongo,
  connectAsbuildoMongo,
  getAsbuildoDb,
  resolveAsbuildoDbName,
} from '../scripts/mongo-client.mjs';
import { COLLECTIONS } from '../scripts/mongo-documents.mjs';

let ddl;

function fakeSchemaDb(existingNames = []) {
  const definitions = new Map(existingNames.map((name) => [name, { name, type: 'collection' }]));
  const calls = [];
  const indexes = new Map();
  return {
    databaseName: 'asbuildo_test',
    definitions,
    calls,
    indexes,
    listCollections({ name }) {
      calls.push(['list', name]);
      return { toArray: async () => (definitions.has(name) ? [definitions.get(name)] : []) };
    },
    async createCollection(name, options) {
      calls.push(['create', name, options]);
      definitions.set(name, { name, type: 'collection', options });
    },
    async command(command) {
      calls.push(['command', command]);
      assert.ok(command.collMod, 'DDL deve apenas configurar a coleção existente');
      definitions.get(command.collMod).options = command;
    },
    collection(name) {
      return {
        async createIndex(key, options) {
          calls.push(['index', name, key, options]);
          indexes.set(`${name}/${options.name}`, { key, ...options });
        },
      };
    },
  };
}

describe('DDL MongoDB importável e sem acesso à rede nos testes', () => {
  before(async () => {
    ddl = await import('../scripts/ensure-mongo.mjs');
  });

  it('importar DDL expõe esquema sem conectar nem alterar ambiente', async (t) => {
    const connect = t.mock.method(MongoClient.prototype, 'connect', () => {
      throw new Error('Conexão não autorizada no teste de importação.');
    });
    const beforeEnv = { ...process.env };
    const imported = await import('../scripts/ensure-mongo.mjs?import-safety');
    assert.equal(connect.mock.callCount(), 0);
    assert.deepEqual({ ...process.env }, beforeEnv);
    assert.equal(typeof imported.ensureMongoSchema, 'function');
    assert.equal(Number.isInteger(imported.MONGO_SCHEMA_REVISION), true);
    assert.deepEqual(Object.keys(imported.VALIDATORS).sort(), Object.values(COLLECTIONS).sort());
  });

  it('instala ou atualiza apenas as coleções conhecidas e preserva política moderate', async () => {
    const db = fakeSchemaDb([COLLECTIONS.projects, COLLECTIONS.catalog]);
    const report = await ddl.ensureMongoSchema(db);
    assert.equal(db.definitions.size, Object.keys(COLLECTIONS).length);
    assert.equal(
      db.calls.filter(([operation]) => operation === 'create').length,
      Object.keys(COLLECTIONS).length - 2
    );
    assert.equal(db.calls.filter(([operation]) => operation === 'command').length, 2);
    for (const [name, definition] of db.definitions) {
      assert.deepEqual(definition.options.validator, ddl.VALIDATORS[name]);
      assert.equal(definition.options.validationLevel, 'moderate');
      assert.equal(definition.options.validationAction, 'error');
    }
    assert.deepEqual(
      [...db.indexes.values()].sort((a, b) => a.name.localeCompare(b.name)),
      Object.values(ddl.INDEXES)
        .flat()
        .sort((a, b) => a.name.localeCompare(b.name)),
      'os índices declarados e aplicados devem coincidir'
    );
    assert.ok(report.includes('projects: updated'));
    assert.ok(report.includes('sessions: created'));
    assert.equal(db.indexes.get('snapshots/snapshots_savedAt').key.savedAt, -1);
    const indexCount = db.indexes.size;
    db.calls.length = 0;
    await ddl.ensureMongoSchema(db);
    assert.equal(db.calls.filter(([operation]) => operation === 'create').length, 0);
    assert.equal(
      db.calls.filter(([operation]) => operation === 'command').length,
      Object.keys(COLLECTIONS).length
    );
    assert.equal(
      db.indexes.size,
      indexCount,
      'repetir instalação não acrescenta índices redundantes'
    );
  });

  it('recusa database de outro produto e views antes de executar DDL', async () => {
    for (const databaseName of ['aic_cruzeiro', 'admin', 'asbuildo2', ' asbuildo', '', undefined]) {
      const db = fakeSchemaDb();
      db.databaseName = databaseName;
      await assert.rejects(ddl.ensureMongoSchema(db), /Database/);
      assert.equal(db.calls.length, 0);
    }
    const viewDb = fakeSchemaDb();
    viewDb.definitions.set(COLLECTIONS.projects, { name: COLLECTIONS.projects, type: 'view' });
    await assert.rejects(ddl.ensureMongoSchema(viewDb), /view/);
    assert.equal(viewDb.calls.filter(([operation]) => operation !== 'list').length, 0);
  });

  it('trata coleção criada simultaneamente sem esconder falhas de permissão', async () => {
    const db = fakeSchemaDb();
    db.createCollection = async (name) => {
      db.definitions.set(name, { name, type: 'collection' });
      throw Object.assign(new Error('NamespaceExists'), { code: 48 });
    };
    await ddl.ensureMongoSchema(db);
    assert.equal(
      db.calls.filter(([operation]) => operation === 'command').length,
      Object.keys(COLLECTIONS).length
    );
    const refused = fakeSchemaDb();
    refused.createCollection = async () => {
      throw Object.assign(new Error('Unauthorized'), { code: 13 });
    };
    await assert.rejects(ddl.ensureMongoSchema(refused), { code: 13 });
    assert.equal(refused.indexes.size, 0);
  });

  it('contagens aceitam BSON double inteiro e versões futuras sem fechar corpos antigos', () => {
    const projects = ddl.VALIDATORS.projects.$jsonSchema.properties;
    const sessions = ddl.VALIDATORS.sessions.$jsonSchema.properties;
    const media = ddl.VALIDATORS.media.$jsonSchema.properties;
    const snapshots = ddl.VALIDATORS.snapshots.$jsonSchema.properties;
    for (const rule of [
      projects.roomCount,
      projects.rooms.items.properties.measureCount,
      sessions.measureCount,
      media.byteLength,
      snapshots.measureCount,
    ]) {
      assert.deepEqual(rule.bsonType, ['int', 'long', 'double']);
      assert.equal(rule.minimum, 0);
      assert.equal(rule.multipleOf, 1);
      assert.ok(Number.isSafeInteger(rule.maximum));
    }
    for (const rule of [sessions.schemaVersion, sessions.surveyRevision]) {
      assert.equal(rule.minimum, 1);
      assert.equal(rule.multipleOf, 1);
      assert.equal(rule.maximum, Number.MAX_SAFE_INTEGER);
      assert.equal(rule.enum, undefined);
    }
    assert.equal(projects.roomCount.maximum, projects.rooms.maxItems);
    assert.ok(media.sourceIndex.bsonType.includes('null'));
    assert.equal(media.sourceIndex.minimum, 0);
    assert.equal(media.sourceIndex.multipleOf, 1);
    assert.equal(sessions.body.bsonType, 'object');
    assert.ok(sessions.body.properties.photoOverlays);
    assert.ok(sessions.body.properties.measures);
    const ptX = sessions.body.properties.surveyPoints.additionalProperties.properties.x;
    assert.equal(ptX.minimum, -Number.MAX_SAFE_INTEGER);
    assert.equal(ptX.maximum, Number.MAX_SAFE_INTEGER);
    const mmFields = sessions.body.properties.measures.additionalProperties.properties;
    for (const key of ['asBuiltMm', 'safeMm', 'finalMm', 'designMm']) {
      assert.equal(mmFields[key].multipleOf, 0.1, `${key} deve aceitar a grade 0,1 mm`);
      assert.deepEqual(mmFields[key].bsonType, ['int', 'long', 'double', 'null']);
    }
    assert.equal(ddl.MONGO_SCHEMA_REVISION, 7);
    assert.deepEqual(snapshots.session, { bsonType: 'object' });
    assert.equal(sessions.profileId.bsonType, 'string');
    assert.ok(sessions.projectId.bsonType.includes('null'));
    assert.equal(sessions.projectId.pattern, sessions._id.pattern);
    assert.equal(ddl.VALIDATORS.sessions.$jsonSchema.required.includes('surveyRevision'), false);
  });

  it('mensagens CLI nunca expõem URI, senha ou mensagem bruta do driver', () => {
    const secret = 'senha-do-teste';
    const message = `Falhou mongodb+srv://user:${secret}@atlas.invalid/asbuildo`;
    for (const error of [new Error(message), { message, code: 13 }, message, null]) {
      const output = ddl.formatMongoSetupError(error);
      assert.doesNotMatch(output, /mongodb\+srv|user|senha-do-teste|atlas\.invalid/);
      assert.match(output, /Falha na instalação MongoDB/);
    }
    assert.match(ddl.formatMongoSetupError({ code: 13 }), /código 13/);
    assert.match(ddl.formatMongoSetupError({ code: 'ASBUILDO_DB_NAME' }), /Database recusado/);
  });
});

describe('seleção e ciclo de conexão MongoDB', () => {
  it('seleciona somente Asbuildo e ambientes explícitos, incluindo cliente injetado', async () => {
    assert.equal(resolveAsbuildoDbName(null), 'asbuildo');
    assert.equal(resolveAsbuildoDbName('  asbuildo  '), 'asbuildo');
    for (const name of ['asbuildo_test', 'asbuildo-dev', 'asbuildo_staging_2'])
      assert.equal(resolveAsbuildoDbName(name), name);
    const selected = [];
    const client = {
      db: (name) => {
        selected.push(name);
        return { databaseName: name };
      },
    };
    for (const dbName of [
      'aic_cruzeiro',
      'AIC_CRUZEIRO',
      'admin',
      'local',
      'config',
      'asbuildo.other',
      'asbuildo/',
      'asbuildo_',
      'asbuildo2',
      `asbuildo_${'a'.repeat(64)}`,
    ]) {
      assert.throws(() => resolveAsbuildoDbName(dbName), /Database recusado/);
      await assert.rejects(getAsbuildoDb({ client, dbName }), /Database recusado/);
      await assert.rejects(
        connectAsbuildoMongo({ uri: 'invalid-uri', dbName }),
        /Database recusado/
      );
    }
    assert.deepEqual(selected, []);
    const db = await getAsbuildoDb({ client, dbName: 'asbuildo_test' });
    assert.equal(db.databaseName, 'asbuildo_test');
    assert.deepEqual(selected, ['asbuildo_test']);
  });

  it('compartilha conexão em andamento e limpa cliente que falhou sem rede real', async (t) => {
    let release;
    const waiting = new Promise((resolve) => {
      release = resolve;
    });
    const connect = t.mock.method(MongoClient.prototype, 'connect', async function () {
      await waiting;
      return this;
    });
    const close = t.mock.method(MongoClient.prototype, 'close', async () => {});
    const options = { uri: 'mongodb://127.0.0.1:27017', dbName: 'asbuildo_test' };
    try {
      const first = connectAsbuildoMongo(options);
      const second = connectAsbuildoMongo(options);
      assert.equal(connect.mock.callCount(), 1);
      release();
      assert.equal(await first, await second);
      await closeAsbuildoMongo();
      assert.equal(close.mock.callCount(), 1);
      connect.mock.mockImplementation(async () => {
        throw new Error('Falha simulada');
      });
      await assert.rejects(connectAsbuildoMongo(options), /Falha simulada/);
      assert.equal(close.mock.callCount(), 2);
      connect.mock.mockImplementation(async function () {
        return this;
      });
      await connectAsbuildoMongo(options);
      assert.equal(connect.mock.callCount(), 3);
    } finally {
      await closeAsbuildoMongo();
    }
  });
});
