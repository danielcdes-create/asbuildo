/**
 * Fonte agregada do composition root + shell/controllers para testes estruturais (ARCH-01).
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const repoRoot = join(here, '..', '..');

/**
 * @param {string} [root]
 * @returns {string}
 */
export function readAppWiringSource(root = repoRoot) {
  const files = [
    'js/app.js',
    'js/app/createAppContext.js',
    'js/app/sessionHelpers.js',
    'js/app/store.js',
    'js/app/shell/domShell.js',
    'js/app/shell/banners.js',
    'js/app/shell/pwa.js',
    'js/app/shell/scopeControls.js',
    'js/app/shell/photoGalleries.js',
    'js/app/shell/libraryUi.js',
    'js/app/shell/reviewUi.js',
    'js/app/shell/guideHandlers.js',
    'js/app/shell/aiHandlers.js',
    'js/app/adapters/storageAdapter.js',
    'js/app/adapters/networkAdapter.js',
    'js/app/adapters/fileAdapter.js',
    'js/app/controllers/intakeDraftController.js',
    'js/app/controllers/libraryController.js',
    'js/app/controllers/privacyAiController.js',
    'js/app/controllers/guideMeasuresController.js',
    'js/ui/guideView.js',
    'js/ui/intakeView.js',
    'js/ui/reviewView.js',
    'js/ui/recoveryView.js',
    'js/ui/lightboxController.js',
    'js/ui/lightboxView.js',
  ];
  const chunks = [];
  for (const rel of files) {
    const abs = join(root, rel);
    if (!existsSync(abs)) continue;
    chunks.push(`\n/* === ${rel} === */\n` + readFileSync(abs, 'utf8'));
  }
  // qualquer controller/shell extra
  for (const dir of ['js/app/controllers', 'js/app/shell', 'js/app/adapters']) {
    const absDir = join(root, dir);
    if (!existsSync(absDir)) continue;
    for (const name of readdirSync(absDir)) {
      if (!name.endsWith('.js')) continue;
      const rel = `${dir}/${name}`;
      if (files.includes(rel)) continue;
      chunks.push(`\n/* === ${rel} === */\n` + readFileSync(join(root, rel), 'utf8'));
    }
  }
  return chunks.join('\n');
}
