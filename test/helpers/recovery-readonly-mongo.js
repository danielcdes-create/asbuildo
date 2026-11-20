import { COLLECTIONS } from '../../scripts/mongo-documents.mjs';
import { VALIDATORS, INDEXES } from '../../scripts/ensure-mongo.mjs';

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
      return {
        listIndexes: () => ({ toArray: async () => INDEXES[name] }),
        countDocuments: async (filter) => (filter?.$nor ? 0 : rows[name].length),
        aggregate: () => ({
          toArray: async () => [{ maxBsonBytes: rows[name].length ? 1024 : 0 }],
        }),
        find(filter = {}) {
          let selected = filter.$nor ? [] : rows[name];
          return {
            limit(count) {
              selected = selected.slice(0, count);
              return this;
            },
            toArray: async () => selected,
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
