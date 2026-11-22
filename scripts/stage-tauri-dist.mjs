import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkPrecacheManifest } from './build-pwa.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
await checkPrecacheManifest({ root });
const outDir = join(root, 'dist-tauri');

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const topFiles = ['index.html', 'manifest.webmanifest', 'asbuildo.ico'];
for (const file of topFiles) {
  const src = join(root, file);
  if (existsSync(src)) {
    cpSync(src, join(outDir, file));
  }
}

for (const dir of ['css', 'js', 'assets']) {
  const src = join(root, dir);
  if (existsSync(src)) {
    cpSync(src, join(outDir, dir), { recursive: true });
  }
}

console.log(`[tauri] dist-tauri preparado com sucesso a partir de ${root}`);
