import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkPrecacheManifest } from './build-pwa.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
await checkPrecacheManifest({ root });
const outDir = join(root, 'dist-tauri');

mkdirSync(outDir, { recursive: true });

/**
 * Sincroniza um arquivo apenas quando inexistente ou com bytes divergentes,
 * preservando o `mtime` dos arquivos inalterados para não invalidar o cache
 * incremental do `tauri-build` (`cargo:rerun-if-changed`).
 * @param {string} src
 * @param {string} dest
 * @returns {boolean} true se gravou
 */
function syncFileIncremental(src, dest) {
  const srcBuf = readFileSync(src);
  try {
    const st = statSync(dest);
    if (st.isFile() && st.size === srcBuf.byteLength) {
      const dstBuf = readFileSync(dest);
      if (srcBuf.equals(dstBuf)) return false;
    }
  } catch {
    // destino ainda não existe
  }
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, srcBuf);
  return true;
}

/**
 * @param {string} srcDir
 * @param {string} baseDir
 * @param {Set<string>} expectedRelPaths
 * @returns {number}
 */
function syncDirectoryIncremental(srcDir, baseDir, expectedRelPaths) {
  let updated = 0;
  for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = join(srcDir, entry.name);
    if (entry.isDirectory()) {
      updated += syncDirectoryIncremental(srcPath, baseDir, expectedRelPaths);
    } else if (entry.isFile()) {
      const rel = relative(baseDir, srcPath).split('\\').join('/');
      expectedRelPaths.add(rel);
      if (syncFileIncremental(srcPath, join(outDir, rel))) updated += 1;
    }
  }
  return updated;
}

/**
 * Remove entradas obsoletas em `dist-tauri` que não existem mais na árvore fonte.
 * @param {string} currentOutDir
 * @param {Set<string>} expectedRelPaths
 * @returns {number}
 */
function pruneStaleEntries(currentOutDir, expectedRelPaths) {
  let removed = 0;
  for (const entry of readdirSync(currentOutDir, { withFileTypes: true })) {
    const full = join(currentOutDir, entry.name);
    const rel = relative(outDir, full).split('\\').join('/');
    if (entry.isDirectory()) {
      removed += pruneStaleEntries(full, expectedRelPaths);
      if (readdirSync(full).length === 0) {
        rmSync(full, { recursive: true, force: true });
      }
    } else if (!expectedRelPaths.has(rel)) {
      rmSync(full, { force: true });
      removed += 1;
    }
  }
  return removed;
}

const expected = new Set();
let written = 0;

for (const file of ['index.html', 'manifest.webmanifest', 'asbuildo.ico']) {
  const src = join(root, file);
  try {
    if (statSync(src).isFile()) {
      expected.add(file);
      if (syncFileIncremental(src, join(outDir, file))) written += 1;
    }
  } catch {
    // opcional
  }
}

for (const dir of ['css', 'js', 'assets']) {
  const src = join(root, dir);
  try {
    if (statSync(src).isDirectory()) {
      written += syncDirectoryIncremental(src, root, expected);
    }
  } catch {
    // opcional
  }
}

const pruned = pruneStaleEntries(outDir, expected);
console.log(
  `[tauri] dist-tauri sincronizado incrementalmente (${expected.size} ativos, ${written} atualizados, ${pruned} removidos) a partir de ${root}`
);
