import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

/**
 * Redireciona screenshots gerados em testes Playwright para um diretório temporário,
 * evitando modificar arquivos PNG versionados em `artifacts/` ou na raiz durante `npm test`.
 * Para regenerar intencionalmente os artefatos rastreados, defina `ASBUILDO_UPDATE_SCREENSHOTS=1`.
 *
 * @param {string} relativePath
 * @returns {string}
 */
export function testScreenshotPath(relativePath) {
  if (process.env.ASBUILDO_UPDATE_SCREENSHOTS === '1') {
    return relativePath;
  }
  const cleanRel = String(relativePath || 'screenshot.png').replace(/^[/\\]+/, '');
  const target = join(tmpdir(), 'asbuildo-test-screenshots', cleanRel);
  mkdirSync(dirname(target), { recursive: true });
  return target;
}

/**
 * @param {string} relativeDir
 * @returns {string}
 */
export function testScreenshotDir(relativeDir) {
  if (process.env.ASBUILDO_UPDATE_SCREENSHOTS === '1') {
    mkdirSync(relativeDir, { recursive: true });
    return relativeDir;
  }
  const cleanRel = String(relativeDir || 'artifacts').replace(/^[/\\]+/, '');
  const target = join(tmpdir(), 'asbuildo-test-screenshots', cleanRel);
  mkdirSync(target, { recursive: true });
  return target;
}
