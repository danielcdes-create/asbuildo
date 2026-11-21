/**
 * Cria asbuildo/.env a partir do .env do xsearch-analyzer (uma vez).
 * Não sobrescreve asbuildo/.env se já existir, a menos que --force.
 *
 * Uso explícito (não há descoberta de caminhos pessoais):
 *   node scripts/copy-xai-env-from-xsearch.mjs --source=C:\...\xsearch\.env
 *   XSEARCH_ANALYZER_ENV=/caminho/.env npm run env:from-xsearch
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDotEnv } from '../js/domain/aiConfig.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const dest = path.join(ROOT, '.env');
const force = process.argv.includes('--force');

if (fs.existsSync(dest) && !force) {
  console.log(`[asbuildo] Já existe ${dest}`);
  console.log('[asbuildo] Use --force para sobrescrever, ou edite o arquivo à mão.');
  process.exit(0);
}

const sourceArg = process.argv.find((arg) => arg.startsWith('--source='));
const requestedSource =
  sourceArg?.slice('--source='.length) || process.env.XSEARCH_ANALYZER_ENV || '';
const src = requestedSource ? path.resolve(requestedSource) : null;

if (!src || !fs.existsSync(src) || !fs.statSync(src).isFile()) {
  console.error(
    '[asbuildo] Informe um arquivo existente via --source=... ou XSEARCH_ANALYZER_ENV.'
  );
  console.error(
    '[asbuildo] Alternativa recomendada: copie .env.example para .env e edite XAI_API_KEY.'
  );
  process.exit(1);
}

const parsed = parseDotEnv(fs.readFileSync(src, 'utf8'));
const keys = ['XAI_API_KEY', 'XAI_BASE_URL', 'XAI_MODEL', 'XAI_IMAGE_MODEL', 'GROK_API_KEY'];
const lines = [
  '# Asbuildo — credenciais xAI (local; NÃO commitar)',
  `# Copiado de: ${src}`,
  `# Em: ${new Date().toISOString()}`,
  '# Edite à vontade — o Asbuildo não depende mais do outro projeto em runtime.',
  '',
];
for (const k of keys) {
  if (parsed[k]) lines.push(`${k}=${parsed[k]}`);
}
if (!parsed.XAI_MODEL) {
  lines.push('XAI_MODEL=grok-4.7');
}
if (!parsed.XAI_IMAGE_MODEL) {
  lines.push('XAI_IMAGE_MODEL=grok-imagine-image-2.0');
}
if (!parsed.XAI_API_KEY && !parsed.GROK_API_KEY) {
  console.error(`[asbuildo] ${src} não tem XAI_API_KEY.`);
  process.exit(1);
}

fs.writeFileSync(dest, lines.join('\n') + '\n', { encoding: 'utf8', mode: 0o600 });
console.log(`[asbuildo] Criado ${dest}`);
console.log(`[asbuildo] Fonte: ${src}`);
console.log(
  '[asbuildo] Chaves: ' +
    lines
      .filter((l) => /^[A-Z_]+=/.test(l))
      .map((l) => l.split('=')[0])
      .join(', ')
);
console.log('[asbuildo] Confirme que .env está no .gitignore.');
