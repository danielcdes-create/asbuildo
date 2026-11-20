// Child process isolates the real server's unhandled request exceptions.
import { createAsbuildoServer } from '../../scripts/dev-server.mjs';

const scenario = process.argv[2];
const token = 'recovery-test-synthetic-token';
const store = {
  async readLibrary() {
    if (scenario === 'store-io') throw new Error('SYNTHETIC_STORE_IO_FAILURE');
    return { projects: [], entries: [] };
  },
  async getSession() {
    return { ok: false, status: 404, error: 'Sessão sintética ausente.' };
  },
};
const server = createAsbuildoServer({
  syncToken: token,
  lanMode: false,
  syncLanMode: false,
  syncStore: store,
});
await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', resolve);
});
const origin = `http://127.0.0.1:${server.address().port}`;
const routes = {
  'malformed-session': '/api/sync/sessions/%',
  'malformed-snapshot': '/api/sync/snapshots/%',
  'store-io': '/api/sync/library',
  'valid-missing': '/api/sync/sessions/sess_synthetic_missing',
  unauthorized: '/api/sync/sessions/%',
};
try {
  const response = await fetch(`${origin}${routes[scenario]}`, {
    headers: scenario === 'unauthorized' ? {} : { 'x-asbuildo-sync-token': token },
    signal: AbortSignal.timeout(5_000),
  });
  const body = await response.text();
  const health = await fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(5_000) });
  console.log(JSON.stringify({ status: response.status, body, healthStatus: health.status }));
} finally {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}
