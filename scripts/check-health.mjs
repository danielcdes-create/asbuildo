/**
 * Valida /api/health do dev-server Asbuildo (OPS-01).
 * Uso: node scripts/check-health.mjs [port] [host]
 */
import { validateHealthPayload } from './dev-server.mjs';

const port = Number(process.argv[2] || process.env.PORT || 5173);
const host = String(process.argv[3] || process.env.HOST || '127.0.0.1').trim() || '127.0.0.1';

try {
  const response = await fetch(`http://${host}:${port}/api/health`, {
    headers: { Connection: 'close' },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    console.error(`[check-health] HTTP ${response.status}`);
    process.exit(1);
  }
  const body = await response.json();
  if (!validateHealthPayload(body)) {
    console.error('[check-health] assinatura ou payload inválido:', JSON.stringify(body));
    process.exit(1);
  }
  console.log(`[check-health] OK ${body.app} v${body.version}`);
  process.exit(0);
} catch (error) {
  console.error('[check-health] falha:', error instanceof Error ? error.message : error);
  process.exit(1);
}
