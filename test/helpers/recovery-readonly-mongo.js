import { COLLECTIONS } from '../../scripts/mongo-documents.mjs';
import { VALIDATORS, INDEXES } from '../../scripts/ensure-mongo.mjs';

/**
 * Evaluates the subset of MongoDB `$jsonSchema` used by Asbuildo DDL v7 validators
 * so read-only mock databases catch real schema violations instead of returning `0`.
 * @param {any} value
 * @param {any} schema
 * @returns {boolean}
 */
export function matchesMongoJsonSchema(value, schema) {
  if (!schema || typeof schema !== 'object') return true;
  if (schema.$jsonSchema) return matchesMongoJsonSchema(value, schema.$jsonSchema);

  if (Array.isArray(schema.enum)) {
    const matched = schema.enum.some((item) => Object.is(item, value));
    if (!matched) return false;
  }

  if (schema.bsonType !== undefined) {
    const allowed = Array.isArray(schema.bsonType) ? schema.bsonType : [schema.bsonType];
    const typeOk = allowed.some((bt) => {
      if (bt === 'null') return value === null;
      if (bt === 'bool') return typeof value === 'boolean';
      if (bt === 'string') return typeof value === 'string';
      if (bt === 'date') return value instanceof Date && !Number.isNaN(value.getTime());
      if (bt === 'array') return Array.isArray(value);
      if (bt === 'binData') {
        return (
          value instanceof Uint8Array ||
          Buffer.isBuffer(value) ||
          Boolean(value && typeof value === 'object' && value._bsontype === 'Binary')
        );
      }
      if (bt === 'int' || bt === 'long' || bt === 'double') {
        return typeof value === 'number' && Number.isFinite(value);
      }
      if (bt === 'object') {
        return (
          Boolean(value) &&
          typeof value === 'object' &&
          !Array.isArray(value) &&
          !(value instanceof Date) &&
          !(value instanceof Uint8Array) &&
          value._bsontype !== 'Binary'
        );
      }
      return true;
    });
    if (!typeOk) return false;
  }

  if (typeof value === 'string') {
    if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) return false;
    if (typeof schema.pattern === 'string' && !new RegExp(schema.pattern).test(value)) return false;
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    if (typeof schema.minimum === 'number' && value < schema.minimum) return false;
    if (typeof schema.maximum === 'number' && value > schema.maximum) return false;
    if (typeof schema.multipleOf === 'number' && schema.multipleOf > 0) {
      const ratio = value / schema.multipleOf;
      if (Math.abs(ratio - Math.round(ratio)) > 1e-6) return false;
    }
  }

  if (Array.isArray(value)) {
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) return false;
    if (schema.items && typeof schema.items === 'object') {
      if (!value.every((entry) => matchesMongoJsonSchema(entry, schema.items))) return false;
    }
  }

  if (
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    !(value instanceof Date) &&
    !(value instanceof Uint8Array) &&
    value._bsontype !== 'Binary'
  ) {
    if (Array.isArray(schema.required)) {
      for (const reqKey of schema.required) {
        if (!Object.hasOwn(value, reqKey) || value[reqKey] === undefined) return false;
      }
    }
    const props =
      schema.properties && typeof schema.properties === 'object' ? schema.properties : {};
    for (const [key, propVal] of Object.entries(value)) {
      if (propVal === undefined) continue;
      if (Object.hasOwn(props, key)) {
        if (!matchesMongoJsonSchema(propVal, props[key])) return false;
      } else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
        if (!matchesMongoJsonSchema(propVal, schema.additionalProperties)) return false;
      }
    }
  }

  return true;
}

// Same read-only Mongo API used by auditMongo; no connection or real credentials.
export function recoveryReadonlyDb(data) {
  const mutations = [];
  const rejectMutation = () => {
    mutations.push('write');
    throw new Error('Recovery audit must not write.');
  };
  const rows = Object.fromEntries(
    Object.values(COLLECTIONS).map((name) => [name, data[name] || []])
  );
  return {
    databaseName: 'asbuildo_it_synthetic_recovery',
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
              validator: VALIDATORS[name],
              validationLevel: 'moderate',
              validationAction: 'error',
            },
          },
        ],
      };
    },
    collection(name) {
      const invalidForCollection = () =>
        rows[name].filter((doc) => !matchesMongoJsonSchema(doc, VALIDATORS[name]));
      return {
        listIndexes: () => ({ toArray: async () => INDEXES[name] }),
        countDocuments: async (filter) =>
          filter?.$nor ? invalidForCollection().length : rows[name].length,
        aggregate: () => ({
          toArray: async () => [{ maxBsonBytes: rows[name].length ? 1024 : 0 }],
        }),
        find(filter = {}) {
          let selected = filter.$nor
            ? invalidForCollection()
            : rows[name].filter((doc) =>
                Object.entries(filter).every(([key, value]) => doc[key] === value)
              );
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
